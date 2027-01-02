import { CSC, MODEL } from './config';
import { CadenceCalculator, parseCscMeasurement } from './csc';
import type { CadenceSource } from './sensors';

export type SensorState = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error';

const REMEMBER_KEY = 'vzfit.cad70.v1';
const BASE_RETRY_MS = 1000;
const MAX_RETRY_MS = 5000;
const MAX_HIDDEN_RETRY_MS = 10000;
const INITIAL_BRIDGE_RETRY_MS = 10000;
const ATTACH_TIMEOUT_MS = 4000;

interface RememberedDevice {
  id: string;
  name: string;
}

function readRememberedDevice(): RememberedDevice | null {
  try {
    const raw = localStorage.getItem(REMEMBER_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<RememberedDevice> | null;
    if (!p || typeof p.id !== 'string') return null;
    return { id: p.id, name: typeof p.name === 'string' ? p.name : '' };
  } catch {
    return null;
  }
}

function writeRememberedDevice(device: BluetoothDevice): void {
  try {
    localStorage.setItem(REMEMBER_KEY, JSON.stringify({ id: device.id, name: device.name ?? '' }));
  } catch {
    /* ignore storage errors */
  }
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * macOS Chrome can leave gatt.connect() pending forever while the sensor sleeps.
 * Bound each GATT await so the retry loop can cancel the pending connect and try again.
 */
function withTimeout<T>(
  promise: Promise<T>,
  label: string,
  timeoutMs = ATTACH_TIMEOUT_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`${label}がタイムアウトしました（${timeoutMs}ms）`);
      err.name = 'TimeoutError';
      reject(err);
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function isPermanentConnectError(e: unknown): boolean {
  return e instanceof DOMException && (e.name === 'SecurityError' || e.name === 'NotFoundError');
}

/**
 * iGPSPORT CAD70 (any standard BLE CSC sensor) over Web Bluetooth.
 * CAD70 has no power switch: it advertises only while awake and sleeps quickly.
 * Once a device was chosen, it is remembered and GATT connection attempts are retried
 * continuously (no chooser) until the sensor is woken by pedaling. A drop while riding
 * also restarts the retry loop automatically.
 */
export class BleCadenceSensor implements CadenceSource {
  readonly label = 'CAD70 (BLE)';
  state: SensorState = 'idle';
  detail = '';
  onState: ((state: SensorState, detail: string) => void) | null = null;

  private device: BluetoothDevice | null = null;
  private knownDevice: BluetoothDevice | null = null;
  private characteristic: BluetoothRemoteGATTCharacteristic | null = null;
  private readonly calc = new CadenceCalculator();
  private lastNotify = 0;
  private lastRpm = 0;
  /** Timestamp/interval of actual crank revolutions (notifications alone must not hold rpm). */
  private lastMoveAt = 0;
  private lastMoveIntervalMs = 0;
  private lastCrankRev: number | null = null;
  private autoReconnect = false;
  private loopToken = 0;
  private remembered: RememberedDevice | null = readRememberedDevice();
  private bridgeEnabled = false;
  private bridgeActive = false;
  private bridgeSensorOk = false;
  private bridgeDisposed = false;
  private bridgeTimer: number | null = null;
  private bridgeRpm = 0;
  private bridgeOwnsState = false;
  private bridgeUrl = 'http://127.0.0.1:8765/cadence';
  private bridgeRetryAllowed = false;

  get connected(): boolean {
    return this.state === 'connected';
  }

  /** True only when the bridge has an actual live CAD70 connection. */
  get usingBridge(): boolean {
    return this.bridgeActive && this.bridgeSensorOk;
  }

  /** Bridge process answered but CAD70 is not connected yet; demo input stays available. */
  get bridgeWaiting(): boolean {
    return this.bridgeActive && !this.bridgeSensorOk;
  }

  /**
   * Poll the optional local bridge (tools/cad70_bridge.py). A running bridge keeps the BLE
   * connection itself, so the app reconnects automatically after reloads without a chooser.
   */
  enableLocalBridge(port = 8765): void {
    if (this.bridgeEnabled) return;
    this.bridgeEnabled = true;
    this.bridgeDisposed = false;
    this.bridgeUrl = `http://127.0.0.1:${port}/cadence`;
    try {
      this.bridgeRetryAllowed = window.localStorage.getItem('vzfit.bridge.v1') === '1';
    } catch {
      this.bridgeRetryAllowed = false;
    }
    const poll = async (): Promise<void> => {
      if (this.bridgeDisposed) return;
      const ok = await this.pollLocalBridge();
      if (this.bridgeDisposed) return;
      if (ok) {
        this.bridgeRetryAllowed = true;
        try {
          window.localStorage.setItem('vzfit.bridge.v1', '1');
        } catch {
          /* ignore storage errors */
        }
        this.bridgeTimer = window.setTimeout(() => void poll(), 800);
      } else if (this.bridgeRetryAllowed) {
        // The bridge was used before but is currently down: keep retrying slowly.
        this.bridgeTimer = window.setTimeout(() => void poll(), 2000);
      } else {
        // First probe failed: keep a low-frequency re-search so starting the bridge later works
        // without reloading the page (avoids noisy 2 s network errors before first use).
        this.bridgeTimer = window.setTimeout(() => void poll(), INITIAL_BRIDGE_RETRY_MS);
      }
    };
    void poll();
  }

  private async pollLocalBridge(): Promise<boolean> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 400);
    try {
      const res = await fetch(this.bridgeUrl, { cache: 'no-store', signal: controller.signal });
      if (!res.ok) throw new Error('bridge');
      const data = (await res.json()) as { rpm?: unknown; sensor?: unknown };
      const rpm = Number(data.rpm);
      const sensorOk = data.sensor === true;
      this.bridgeRpm = sensorOk && Number.isFinite(rpm) ? Math.max(0, Math.min(240, rpm)) : 0;
      this.bridgeSensorOk = sensorOk;
      const detail = sensorOk
        ? 'ローカルブリッジ経由: CAD70 接続中（ペダルを回すとケイデンスが入る）'
        : 'ローカルブリッジ待機中: ペダルを回して CAD70 を起こして';
      this.bridgeActive = true;
      if (sensorOk) {
        // A live bridge sensor takes priority over Web Bluetooth (per README).
        if (!this.bridgeOwnsState || this.state !== 'connected' || this.detail !== detail) {
          this.bridgeOwnsState = true;
          this.setState('connected', detail);
        }
      } else {
        const bleActive = Boolean(this.characteristic) || this.state === 'connecting';
        if (this.bridgeOwnsState || (!bleActive && this.state !== 'connected')) {
          if (bleActive) {
            // Do not clobber an active Web Bluetooth connection/wait with bridge waiting text.
            this.bridgeOwnsState = false;
          } else {
            this.bridgeOwnsState = true;
            if (this.state !== 'idle' || this.detail !== detail) {
              this.setState('idle', detail);
            }
          }
        }
      }
      return true;
    } catch {
      if (this.bridgeActive) {
        this.bridgeActive = false;
        this.bridgeSensorOk = false;
        this.bridgeRpm = 0;
        if (this.bridgeOwnsState) {
          this.bridgeOwnsState = false;
          if (this.characteristic) {
            this.setState(
              'connected',
              `接続済み: ${this.device?.name ?? 'センサー'}（ペダルを回すとケイデンスが入る）`,
            );
          } else {
            this.setState('idle', '未接続（初回はデバイス選択が必要）');
          }
        }
      }
      return false;
    } finally {
      window.clearTimeout(timer);
    }
  }

  get rememberedName(): string {
    return this.remembered?.name || '';
  }

  get hasRememberedDevice(): boolean {
    return this.remembered !== null;
  }

  private setState(state: SensorState, detail: string): void {
    if (this.state === state && this.detail === detail) return;
    this.state = state;
    this.detail = detail;
    this.onState?.(state, detail);
  }

  private async resolveKnownDevice(): Promise<BluetoothDevice | null> {
    if (this.knownDevice) return this.knownDevice;
    if (typeof navigator.bluetooth === 'undefined') return null;
    const bt = navigator.bluetooth as Bluetooth & {
      getDevices?: () => Promise<BluetoothDevice[]>;
    };
    if (typeof bt.getDevices !== 'function' || !this.remembered) return null;
    try {
      const devices = await bt.getDevices();
      const rem = this.remembered;
      const found =
        devices.find((d) => d.id === rem.id) ??
        (rem.name ? devices.find((d) => d.name === rem.name) : undefined);
      if (found) {
        this.knownDevice = found;
        return found;
      }
    } catch {
      /* ignore */
    }
    return null;
  }

  /**
   * Connect-button entry point.
   * - 'waiting': remembered device found -> retry GATT connect in the background until it wakes.
   * - 'pair': no known device -> caller shows the first-time pairing guide.
   * - 'unsupported': Web Bluetooth unavailable.
   */
  async startWait(): Promise<'waiting' | 'pair' | 'unsupported'> {
    if (this.usingBridge) return 'waiting';
    if (typeof navigator.bluetooth === 'undefined') {
      this.setState('error', 'このブラウザはWeb Bluetooth非対応です（Chrome/Edge推奨）');
      return 'unsupported';
    }
    if (this.state === 'connected') return 'waiting';
    if (this.state === 'connecting' && this.autoReconnect) return 'waiting';
    // Reserve the generation before any await so concurrent calls cannot start two loops.
    const token = ++this.loopToken;
    this.autoReconnect = true;
    const device = await this.resolveKnownDevice();
    if (token !== this.loopToken) return 'waiting';
    if (!device) {
      this.autoReconnect = false;
      this.setState('idle', '未接続（初回はデバイス選択が必要）');
      return 'pair';
    }
    this.knownDevice = device;
    void this.reconnectLoop(device, token);
    return 'waiting';
  }

  /** First-time pairing / explicit re-pair via the browser's device chooser. */
  async connect(): Promise<void> {
    if (this.usingBridge) return;
    if (typeof navigator.bluetooth === 'undefined') {
      this.setState('error', 'このブラウザはWeb Bluetooth非対応です（Chrome/Edge推奨）');
      return;
    }
    const token = ++this.loopToken;
    this.autoReconnect = false;
    this.setState('connecting', 'デバイスを選んでください（ペダルを回し続けて起こす）');
    let device: BluetoothDevice;
    try {
      device = await navigator.bluetooth.requestDevice({
        filters: [{ services: [CSC.service] }, { namePrefix: 'CAD70' }],
        optionalServices: [CSC.service],
      });
    } catch (e) {
      if (token !== this.loopToken) return;
      const msg = e instanceof Error ? e.message : String(e);
      const cancelled = /cancel/i.test(msg);
      this.setState(
        cancelled ? 'idle' : 'error',
        cancelled
          ? '未接続（デバイス選択をキャンセル）'
          : `接続失敗: ${msg}（ペダルを回して起こす／他機器の接続を切る）`,
      );
      return;
    }
    if (token !== this.loopToken) return;
    this.knownDevice = device;
    this.autoReconnect = true;
    try {
      await this.attach(device, token);
    } catch (e) {
      if (token !== this.loopToken) return;
      if (isPermanentConnectError(e)) {
        this.autoReconnect = false;
        const msg = e instanceof Error ? e.message : 'エラー';
        this.setState('error', `接続できません: ${msg}。CAD70を選び直してください`);
        return;
      }
      // Selected but not reachable right now (likely asleep again) -> wait for it to wake.
      void this.reconnectLoop(device, token);
    }
  }

  private async reconnectLoop(device: BluetoothDevice, token: number): Promise<void> {
    let attempt = 0;
    while (token === this.loopToken && this.autoReconnect) {
      this.setState(
        'connecting',
        attempt === 0
          ? `待機中: ${device.name || 'CAD70'} を探しています（ペダルを回して起こして）`
          : `待機中: ${device.name || 'CAD70'}（ペダルを回し続けて）`,
      );
      try {
        await this.attach(device, token);
        return;
      } catch (e) {
        if (token !== this.loopToken || !this.autoReconnect) return;
        if (isPermanentConnectError(e)) {
          this.autoReconnect = false;
          const msg = e instanceof Error ? e.message : 'エラー';
          this.setState('error', `再接続できません: ${msg}。デバイスを選び直してください`);
          return;
        }
        attempt++;
        const base = Math.min(MAX_RETRY_MS, BASE_RETRY_MS + (attempt - 1) * 500);
        const delay = document.hidden ? Math.min(MAX_HIDDEN_RETRY_MS, base * 2) : base;
        const reason = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
        console.warn(
          `[ble] reconnect attempt ${attempt} failed (${device.name || 'CAD70'}): ${reason}; retry in ${delay}ms`,
        );
        await sleepMs(delay);
      }
    }
  }

  private cleanupOrphan(device: BluetoothDevice): void {
    if (
      !this.autoReconnect &&
      !this.characteristic &&
      this.state === 'idle' &&
      device.gatt?.connected
    ) {
      try {
        device.gatt.disconnect();
      } catch {
        /* ignore */
      }
    }
  }

  private async attach(device: BluetoothDevice, token: number): Promise<void> {
    let characteristic: BluetoothRemoteGATTCharacteristic | null = null;
    try {
      const server = await withTimeout(Promise.resolve(device.gatt?.connect()), 'GATT接続');
      if (!server) throw new Error('GATT接続に失敗しました');
      if (token !== this.loopToken) {
        this.cleanupOrphan(device);
        return;
      }
      const service = await withTimeout(
        server.getPrimaryService(CSC.service),
        'プライマリサービス取得',
      );
      const ch = await withTimeout(
        service.getCharacteristic(CSC.measurement),
        'キャラクタリスティック取得',
      );
      if (token !== this.loopToken) {
        this.cleanupOrphan(device);
        return;
      }
      characteristic = ch;
      if (this.characteristic && this.characteristic !== ch) {
        this.characteristic.removeEventListener('characteristicvaluechanged', this.onValue);
      }
      this.characteristic = ch;
      ch.addEventListener('characteristicvaluechanged', this.onValue);
      this.resetCadence();
      await withTimeout(ch.startNotifications(), '通知開始');
      if (token !== this.loopToken) {
        if (this.characteristic === ch) {
          ch.removeEventListener('characteristicvaluechanged', this.onValue);
          this.characteristic = null;
        }
        this.cleanupOrphan(device);
        return;
      }
      device.removeEventListener('gattserverdisconnected', this.onDisconnected);
      device.addEventListener('gattserverdisconnected', this.onDisconnected);
      this.device = device;
      this.knownDevice = device;
      this.remembered = { id: device.id, name: device.name ?? '' };
      writeRememberedDevice(device);
      this.setState(
        'connected',
        `接続済み: ${device.name ?? 'センサー'}（ペダルを回すとケイデンスが入る）`,
      );
    } catch (e) {
      if (characteristic && this.characteristic === characteristic) {
        characteristic.removeEventListener('characteristicvaluechanged', this.onValue);
        this.characteristic = null;
      }
      if (token === this.loopToken) {
        // Do not let our own cleanup fire onDisconnected and restart the loop.
        device.removeEventListener('gattserverdisconnected', this.onDisconnected);
        try {
          // Always disconnect (even when connected === false) so a pending connect is cancelled.
          device.gatt?.disconnect();
        } catch {
          /* ignore */
        }
      }
      throw e;
    }
  }

  private resetCadence(): void {
    this.calc.reset();
    this.lastNotify = 0;
    this.lastRpm = 0;
    this.lastMoveAt = 0;
    this.lastMoveIntervalMs = 0;
    this.lastCrankRev = null;
  }

  private readonly onValue = (event: Event): void => {
    const target = event.target as BluetoothRemoteGATTCharacteristic;
    if (!target.value) return;
    const sample = parseCscMeasurement(target.value);
    if (sample.crankRev === undefined || sample.crankTime === undefined) return;
    const now = performance.now();
    if (this.lastNotify > 0 && now - this.lastNotify > MODEL.cadenceTimeoutMs) {
      // Long gap: treat the next sample as a fresh baseline.
      this.resetCadence();
      this.lastMoveAt = now;
    }
    if (this.lastCrankRev !== null && sample.crankRev !== this.lastCrankRev) {
      const interval = now - this.lastMoveAt;
      if (interval > 0 && interval <= MODEL.cadenceTimeoutMs) this.lastMoveIntervalMs = interval;
      this.lastMoveAt = now;
    } else if (this.lastCrankRev === null) {
      this.lastMoveAt = now;
      this.lastMoveIntervalMs = 0;
    }
    this.lastCrankRev = sample.crankRev;
    const rpm = this.calc.push(sample);
    if (rpm !== null) this.lastRpm = rpm;
    this.lastNotify = now;
  };

  private readonly onDisconnected = (): void => {
    if (this.state !== 'connected') return;
    this.characteristic?.removeEventListener('characteristicvaluechanged', this.onValue);
    this.characteristic = null;
    this.resetCadence();
    if (this.autoReconnect && this.knownDevice) {
      const device = this.knownDevice;
      const token = ++this.loopToken;
      void this.reconnectLoop(device, token);
    } else {
      this.setState('disconnected', 'センサーが切断されました');
    }
  };

  read(): number {
    if (this.usingBridge) return this.bridgeRpm;
    if (this.state !== 'connected') return 0;
    if (this.lastNotify === 0 || this.lastMoveAt === 0) return 0;
    const now = performance.now();
    // Silence always times out at 2.5s. If notifications keep arriving without a new crank
    // revolution (CAD70 does this while stopped), expire based on the last revolution interval.
    if (now - this.lastNotify > MODEL.cadenceTimeoutMs) return 0;
    const moveTimeout =
      this.lastMoveIntervalMs > 0
        ? Math.min(MODEL.cadenceTimeoutMs, Math.max(1000, this.lastMoveIntervalMs * 2.2))
        : MODEL.cadenceTimeoutMs;
    if (now - this.lastMoveAt > moveTimeout) return 0;
    return this.lastRpm;
  }

  /** Stop waiting for a sleeping sensor (an established link is left alone). */
  cancelWait(): void {
    this.loopToken++;
    this.autoReconnect = false;
    if (this.state === 'connecting') {
      if (this.characteristic) {
        this.characteristic.removeEventListener('characteristicvaluechanged', this.onValue);
        this.characteristic = null;
      }
      const device = this.knownDevice;
      device?.removeEventListener('gattserverdisconnected', this.onDisconnected);
      try {
        // Cancel even a pending connect (connected === false).
        device?.gatt?.disconnect();
      } catch {
        /* ignore */
      }
      this.setState('idle', '待機をやめました（未接続）');
    }
  }

  disconnect(): void {
    if (this.usingBridge) return;
    this.loopToken++;
    this.autoReconnect = false;
    const device = this.device ?? this.knownDevice;
    try {
      if (this.characteristic) {
        this.characteristic.removeEventListener('characteristicvaluechanged', this.onValue);
        this.characteristic = null;
      }
      this.device = null;
      this.resetCadence();
      if (device) {
        device.removeEventListener('gattserverdisconnected', this.onDisconnected);
        try {
          // Cancel even a pending connect (connected === false).
          device.gatt?.disconnect();
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* ignore disconnect errors */
    } finally {
      this.setState('idle', '未接続');
    }
  }

  dispose(): void {
    this.bridgeDisposed = true;
    if (this.bridgeTimer !== null) {
      window.clearTimeout(this.bridgeTimer);
      this.bridgeTimer = null;
    }
    this.bridgeActive = false;
    this.bridgeSensorOk = false;
    this.bridgeRpm = 0;
    this.bridgeOwnsState = false;
    this.disconnect();
  }
}
