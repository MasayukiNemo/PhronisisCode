import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BleCadenceSensor } from './ble';

interface FakeOptions {
  failConnects?: number;
  permanent?: boolean;
}

function makeDevice(opts: FakeOptions = {}) {
  let connectCalls = 0;
  const deviceListeners: Record<string, Array<() => void>> = {};
  const charListeners: Record<string, Array<(e: unknown) => void>> = {};
  const characteristic = {
    value: null as DataView | null,
    addEventListener(type: string, fn: (e: unknown) => void) {
      (charListeners[type] ||= []).push(fn);
    },
    removeEventListener(type: string, fn: (e: unknown) => void) {
      charListeners[type] = (charListeners[type] || []).filter((f) => f !== fn);
    },
    async startNotifications() {},
    emit(dv: DataView) {
      this.value = dv;
      for (const fn of [...(charListeners.characteristicvaluechanged || [])]) fn({ target: this });
    },
  };
  const server = { getPrimaryService: async () => ({ getCharacteristic: async () => characteristic }) };
  const device = {
    id: 'fake-cad70',
    name: 'CAD70',
    characteristic,
    gatt: {
      connected: false,
      async connect() {
        connectCalls++;
        if (opts.permanent) throw new DOMException('denied', 'SecurityError');
        if (opts.failConnects && connectCalls <= opts.failConnects) {
          throw new Error('not advertising');
        }
        this.connected = true;
        return server;
      },
      disconnect() {
        if (!this.connected) return;
        this.connected = false;
        for (const fn of [...(deviceListeners.gattserverdisconnected || [])]) fn();
      },
    },
    addEventListener(type: string, fn: () => void) {
      (deviceListeners[type] ||= []).push(fn);
    },
    removeEventListener(type: string, fn: () => void) {
      deviceListeners[type] = (deviceListeners[type] || []).filter((f) => f !== fn);
    },
    emitDisconnect() {
      for (const fn of [...(deviceListeners.gattserverdisconnected || [])]) fn();
    },
    connectCalls: () => connectCalls,
  };
  return device;
}

function cscNotification(rev: number, time: number): DataView {
  const buf = new ArrayBuffer(5);
  const dv = new DataView(buf);
  dv.setUint8(0, 0x02);
  dv.setUint16(1, rev, true);
  dv.setUint16(3, time, true);
  return dv;
}

function setup(opts: FakeOptions & { noKnownDevice?: boolean; requestDeviceError?: unknown } = {}) {
  const store = new Map<string, string>();
  if (!opts.noKnownDevice) {
    store.set('vzfit.cad70.v1', JSON.stringify({ id: 'fake-cad70', name: 'CAD70' }));
  }
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  };
  vi.stubGlobal('localStorage', storage);
  const device = makeDevice(opts);
  const bluetooth = {
    getDevices: vi.fn(async () => (opts.noKnownDevice ? [] : [device])),
    requestDevice: vi.fn(async () => {
      if (opts.requestDeviceError) throw opts.requestDeviceError;
      return device;
    }),
  };
  vi.stubGlobal('navigator', { bluetooth });
  vi.stubGlobal('document', { hidden: false });
  const sensor = new BleCadenceSensor();
  const states: string[] = [];
  sensor.onState = (state) => states.push(state);
  return { sensor, device, bluetooth, store, states };
}

describe('BleCadenceSensor reconnect loop', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('retries with backoff 1s then 1.5s and connects on the 3rd attempt', async () => {
    const { sensor, device } = setup({ failConnects: 2 });
    const mode = await sensor.startWait();
    expect(mode).toBe('waiting');
    await vi.advanceTimersByTimeAsync(0);
    expect(device.connectCalls()).toBe(1);
    expect(sensor.state).toBe('connecting');
    await vi.advanceTimersByTimeAsync(999);
    expect(device.connectCalls()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(device.connectCalls()).toBe(2);
    await vi.advanceTimersByTimeAsync(1499);
    expect(device.connectCalls()).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(device.connectCalls()).toBe(3);
    expect(sensor.state).toBe('connected');
    expect(sensor.connected).toBe(true);
  });

  it('stops on a permanent error instead of looping forever', async () => {
    const { sensor, device, states } = setup({ permanent: true });
    await sensor.startWait();
    await vi.advanceTimersByTimeAsync(0);
    expect(device.connectCalls()).toBe(1);
    expect(sensor.state).toBe('error');
    expect(states.at(-1)).toBe('error');
    await vi.advanceTimersByTimeAsync(10000);
    expect(device.connectCalls()).toBe(1);
  });

  it('cancelWait stops an endless waiting loop', async () => {
    const { sensor, device } = setup({ failConnects: 99 });
    await sensor.startWait();
    await vi.advanceTimersByTimeAsync(0);
    expect(device.connectCalls()).toBe(1);
    sensor.cancelWait();
    expect(sensor.state).toBe('idle');
    await vi.advanceTimersByTimeAsync(10000);
    expect(device.connectCalls()).toBe(1);
    expect(sensor.state).toBe('idle');
  });

  it('doubles the backoff delay while the tab is hidden', async () => {
    const { sensor, device } = setup({ failConnects: 99 });
    vi.stubGlobal('document', { hidden: true });
    await sensor.startWait();
    await vi.advanceTimersByTimeAsync(0);
    expect(device.connectCalls()).toBe(1);
    await vi.advanceTimersByTimeAsync(1999);
    expect(device.connectCalls()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(device.connectCalls()).toBe(2);
    sensor.cancelWait();
  });

  it('auto-reconnects after a drop while connected', async () => {
    const { sensor, device } = setup();
    await sensor.startWait();
    await vi.advanceTimersByTimeAsync(0);
    expect(sensor.state).toBe('connected');
    expect(device.connectCalls()).toBe(1);
    device.emitDisconnect();
    expect(sensor.state).toBe('connecting');
    await vi.advanceTimersByTimeAsync(0);
    expect(sensor.state).toBe('connected');
    expect(device.connectCalls()).toBe(2);
  });

  it('computes cadence from CSC notifications and times out after 2.5 s', async () => {
    const { sensor, device } = setup();
    await sensor.startWait();
    await vi.advanceTimersByTimeAsync(0);
    expect(sensor.state).toBe('connected');
    device.characteristic.emit(cscNotification(10, 1000));
    await vi.advanceTimersByTimeAsync(1000);
    device.characteristic.emit(cscNotification(11, 2024)); // 1 rev in 1 s -> 60 rpm
    expect(sensor.read()).toBeCloseTo(60, 5);
    await vi.advanceTimersByTimeAsync(2100); // within 2.2x the 1 s revolution interval
    expect(sensor.read()).toBeCloseTo(60, 5);
    await vi.advanceTimersByTimeAsync(200); // 2.3 s since last crank movement -> stale
    expect(sensor.read()).toBe(0);
  });

  it('goes to 0 rpm when notifications continue without new crank revolutions', async () => {
    const { sensor, device } = setup();
    await sensor.startWait();
    await vi.advanceTimersByTimeAsync(0);
    device.characteristic.emit(cscNotification(10, 1000));
    await vi.advanceTimersByTimeAsync(1000);
    device.characteristic.emit(cscNotification(11, 2024)); // 60 rpm
    expect(sensor.read()).toBeCloseTo(60, 5);
    // CAD70 keeps notifying while stopped, but crank rev/time stay unchanged.
    for (let i = 0; i < 5; i++) {
      await vi.advanceTimersByTimeAsync(500);
      device.characteristic.emit(cscNotification(11, 2024));
    }
    expect(sensor.read()).toBe(0);
    // Pedaling again recovers cadence.
    await vi.advanceTimersByTimeAsync(500);
    device.characteristic.emit(cscNotification(12, 3048));
    expect(sensor.read()).toBeGreaterThan(0);
  });

  it('remembers the device and treats a cancelled chooser as idle', async () => {
    const cancelled = setup({
      noKnownDevice: true,
      requestDeviceError: new DOMException(
        'User cancelled the requestDevice() chooser.',
        'NotFoundError',
      ),
    });
    await cancelled.sensor.connect();
    expect(cancelled.sensor.state).toBe('idle');
    expect(cancelled.sensor.detail).toContain('キャンセル');

    const ok = setup({ noKnownDevice: true });
    await ok.sensor.connect();
    expect(ok.sensor.state).toBe('connected');
    expect(ok.store.get('vzfit.cad70.v1')).toContain('fake-cad70');
  });

  it('uses the local bridge cadence automatically when it answers', async () => {
    vi.useRealTimers();
    const timers = {
      setTimeout: (fn: () => void, ms: number) => globalThis.setTimeout(fn, ms),
      clearTimeout: (id: number) => globalThis.clearTimeout(id),
    };
    vi.stubGlobal('window', timers);
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) => ({
      ok: true,
      json: async () => ({ ok: true, sensor: true, rpm: 72 }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const sensor = new BleCadenceSensor();
    const states: string[] = [];
    sensor.onState = (state, detail) => states.push(`${state}:${detail}`);
    sensor.enableLocalBridge();
    await new Promise((r) => setTimeout(r, 0));
    expect(sensor.usingBridge).toBe(true);
    expect(sensor.state).toBe('connected');
    expect(sensor.read()).toBe(72);
    expect(states.at(-1)).toContain('ローカルブリッジ経由');
    expect(String(fetchMock.mock.calls[0][0])).toBe('http://127.0.0.1:8765/cadence');
    sensor.dispose();
  });

  it('keeps demo fallback available while the bridge is waiting for the sensor', async () => {
    vi.useFakeTimers();
    const timers = {
      localStorage: {
        getItem: () => null,
        setItem: () => {},
      },
      setTimeout: (fn: () => void, ms: number) => globalThis.setTimeout(fn, ms),
      clearTimeout: (id: number) => globalThis.clearTimeout(id),
    };
    vi.stubGlobal('window', timers);
    let sensorOk = false;
    let rpm = 0;
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true, sensor: sensorOk, rpm }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const sensor = new BleCadenceSensor();
    sensor.enableLocalBridge();
    await vi.advanceTimersByTimeAsync(0);
    expect(sensor.bridgeWaiting).toBe(true);
    expect(sensor.usingBridge).toBe(false);
    expect(sensor.connected).toBe(false);
    expect(sensor.read()).toBe(0);

    sensorOk = true;
    rpm = 64;
    await vi.advanceTimersByTimeAsync(800);
    expect(sensor.bridgeWaiting).toBe(false);
    expect(sensor.usingBridge).toBe(true);
    expect(sensor.connected).toBe(true);
    expect(sensor.read()).toBe(64);

    sensorOk = false;
    rpm = 0;
    await vi.advanceTimersByTimeAsync(800);
    expect(sensor.bridgeWaiting).toBe(true);
    expect(sensor.connected).toBe(false);
    expect(sensor.read()).toBe(0);
    sensor.dispose();
  });

  it('re-searches a bridge that starts after the first probe fails', async () => {
    vi.useFakeTimers();
    const timers = {
      localStorage: { getItem: () => null, setItem: () => {} },
      setTimeout: (fn: () => void, ms: number) => globalThis.setTimeout(fn, ms),
      clearTimeout: (id: number) => globalThis.clearTimeout(id),
    };
    vi.stubGlobal('window', timers);
    let up = false;
    const fetchMock = vi.fn(async () => {
      if (!up) throw new Error('connection refused');
      return { ok: true, json: async () => ({ ok: true, sensor: true, rpm: 55 }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    const sensor = new BleCadenceSensor();
    sensor.enableLocalBridge();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sensor.usingBridge).toBe(false);
    await vi.advanceTimersByTimeAsync(9999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    up = true;
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sensor.usingBridge).toBe(true);
    expect(sensor.read()).toBe(55);
    sensor.dispose();
  });

  it('disconnect stops reconnection and returns to idle', async () => {
    const { sensor, device } = setup();
    await sensor.startWait();
    await vi.advanceTimersByTimeAsync(0);
    expect(sensor.state).toBe('connected');
    sensor.disconnect();
    expect(sensor.state).toBe('idle');
    await vi.advanceTimersByTimeAsync(5000);
    expect(device.connectCalls()).toBe(1);
    expect(sensor.state).toBe('idle');
  });
});
