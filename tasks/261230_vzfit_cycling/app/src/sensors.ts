import { CSC, MODEL } from './config';
import { CadenceCalculator, parseCscMeasurement } from './csc';

export interface CadenceSource {
  readonly label: string;
  read(): number;
  dispose(): void;
}

function readGamepads(): ArrayLike<Gamepad | null> {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return [];
  }
  return navigator.getGamepads();
}

/** True while the pedal button is held on any connected gamepad.
 * Standard mapping: A = button 0. Non-standard pads: any face button (0..3). */
export function gamepadPedalPressed(pads: ArrayLike<Gamepad | null | undefined>): boolean {
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i];
    if (!pad || pad.buttons.length === 0) continue;
    if (pad.mapping === 'standard') {
      if (pad.buttons[0]?.pressed) return true;
    } else if ([0, 1, 2, 3].some((n) => pad.buttons[n]?.pressed)) {
      return true;
    }
  }
  return false;
}

export function pressedButtonIndices(pad: Gamepad): number[] {
  const out: number[] = [];
  for (let i = 0; i < pad.buttons.length; i++) {
    if (pad.buttons[i]?.pressed) out.push(i);
  }
  return out;
}

export function connectedGamepads(): Gamepad[] {
  return Array.from(readGamepads()).filter((p): p is Gamepad => p !== null && p !== undefined);
}

/** Demo source: hold ArrowUp or gamepad A to pedal at a fixed target cadence. */
export class KeyboardCadenceSource implements CadenceSource {
  readonly label = 'デモ（↑ / パッドA）';
  private pressed = false;
  private readonly targetRpm: number;
  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'ArrowUp') {
      e.preventDefault();
      this.pressed = true;
    }
  };
  private readonly onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'ArrowUp') {
      e.preventDefault();
      this.pressed = false;
    }
  };
  private readonly onBlur = () => {
    this.pressed = false;
  };

  constructor(targetRpm = 90) {
    this.targetRpm = targetRpm;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  read(): number {
    return this.pressed || gamepadPedalPressed(readGamepads()) ? this.targetRpm : 0;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}

export type SensorState = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error';

/** iGPSPORT CAD70 (and any standard BLE CSC sensor) over Web Bluetooth. */
export class BleCadenceSensor implements CadenceSource {
  readonly label = 'CAD70 (BLE)';
  state: SensorState = 'idle';
  detail = '';
  onState: ((state: SensorState, detail: string) => void) | null = null;

  private device: BluetoothDevice | null = null;
  private characteristic: BluetoothRemoteGATTCharacteristic | null = null;
  private readonly calc = new CadenceCalculator();
  private lastNotify = 0;
  private lastRpm = 0;

  get connected(): boolean {
    return this.state === 'connected';
  }

  private setState(state: SensorState, detail: string): void {
    this.state = state;
    this.detail = detail;
    this.onState?.(state, detail);
  }

  async connect(): Promise<void> {
    if (typeof navigator.bluetooth === 'undefined') {
      this.setState('error', 'このブラウザはWeb Bluetooth非対応です（Chrome/Edge推奨）');
      return;
    }
    this.setState('connecting', 'センサーを選択してください...');
    try {
      const device = await navigator.bluetooth.requestDevice({
        filters: [{ services: [CSC.service] }],
        optionalServices: [CSC.service],
      });
      this.device = device;
      device.addEventListener('gattserverdisconnected', this.onDisconnected);
      const server = await device.gatt?.connect();
      if (!server) throw new Error('GATT接続に失敗しました');
      const service = await server.getPrimaryService(CSC.service);
      const characteristic = await service.getCharacteristic(CSC.measurement);
      this.characteristic = characteristic;
      characteristic.addEventListener('characteristicvaluechanged', this.onValue);
      this.calc.reset();
      this.lastNotify = 0;
      this.lastRpm = 0;
      await characteristic.startNotifications();
      this.setState('connected', `接続済み: ${device.name ?? 'センサー'}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const cancelled = /cancel/i.test(msg);
      this.characteristic = null;
      this.setState(
        cancelled ? 'idle' : 'error',
        cancelled ? '未接続（選択がキャンセルされました）' : `接続失敗: ${msg}`,
      );
    }
  }

  private readonly onValue = (event: Event): void => {
    const target = event.target as BluetoothRemoteGATTCharacteristic;
    if (!target.value) return;
    const sample = parseCscMeasurement(target.value);
    if (sample.crankRev === undefined || sample.crankTime === undefined) return;
    const now = performance.now();
    if (this.lastNotify > 0 && now - this.lastNotify > MODEL.cadenceTimeoutMs) {
      this.calc.reset();
    }
    const rpm = this.calc.push(sample);
    if (rpm !== null) this.lastRpm = rpm;
    this.lastNotify = now;
  };

  private readonly onDisconnected = (): void => {
    this.characteristic = null;
    this.lastRpm = 0;
    this.setState('disconnected', 'センサーが切断されました');
  };

  read(): number {
    if (this.state !== 'connected') return 0;
    if (this.lastNotify === 0) return 0;
    if (performance.now() - this.lastNotify > MODEL.cadenceTimeoutMs) return 0;
    return this.lastRpm;
  }

  disconnect(): void {
    const device = this.device;
    this.characteristic?.removeEventListener('characteristicvaluechanged', this.onValue);
    this.characteristic = null;
    this.device = null;
    this.lastRpm = 0;
    this.lastNotify = 0;
    this.calc.reset();
    if (device) {
      device.removeEventListener('gattserverdisconnected', this.onDisconnected);
      if (device.gatt?.connected) device.gatt.disconnect();
    }
    this.setState('idle', '未接続');
  }

  dispose(): void {
    this.disconnect();
  }
}
