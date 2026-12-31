import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScreenWakeLock } from './wakelock';

class FakeSentinel {
  released = false;
  releaseCalls = 0;
  private listeners: Array<() => void> = [];

  addEventListener(type: string, listener: () => void): void {
    if (type === 'release') this.listeners.push(listener);
  }

  removeEventListener(type: string, listener: () => void): void {
    if (type === 'release') this.listeners = this.listeners.filter((l) => l !== listener);
  }

  async release(): Promise<void> {
    this.releaseCalls++;
    if (this.released) return;
    this.released = true;
    this.emitRelease();
  }

  emitRelease(): void {
    for (const listener of [...this.listeners]) listener();
  }
}

function setup() {
  const docListeners: Record<string, Array<() => void>> = {};
  const documentStub = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener(type: string, fn: () => void) {
      (docListeners[type] ||= []).push(fn);
    },
    emit(type: string) {
      for (const fn of [...(docListeners[type] || [])]) fn();
    },
    setVisibility(state: DocumentVisibilityState) {
      this.visibilityState = state;
      this.emit('visibilitychange');
    },
  };
  vi.stubGlobal('document', documentStub);
  return { documentStub };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('ScreenWakeLock', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('re-acquires the lock after the browser releases it on tab switch', async () => {
    const { documentStub } = setup();
    const sentinels = [new FakeSentinel(), new FakeSentinel()];
    let requests = 0;
    vi.stubGlobal('navigator', {
      wakeLock: {
        request: vi.fn(async () => sentinels[Math.min(requests++, sentinels.length - 1)]),
      },
    });
    const lock = new ScreenWakeLock();
    await lock.enable();
    expect(requests).toBe(1);

    // Browser auto-releases the sentinel when the tab becomes hidden.
    documentStub.setVisibility('hidden');
    await sentinels[0].release();
    documentStub.setVisibility('visible');
    await flushMicrotasks();
    expect(requests).toBe(2);

    await lock.disable();
    expect(sentinels[1].released).toBe(true);
    documentStub.setVisibility('visible');
    await flushMicrotasks();
    expect(requests).toBe(2);
  });

  it('releases a request that resolves after disable (enable/disable race)', async () => {
    setup();
    let resolveRequest!: (sentinel: FakeSentinel) => void;
    const pending = new Promise<FakeSentinel>((resolve) => {
      resolveRequest = resolve;
    });
    vi.stubGlobal('navigator', {
      wakeLock: { request: vi.fn(() => pending) },
    });
    const lock = new ScreenWakeLock();
    const enabling = lock.enable();
    await lock.disable();
    const late = new FakeSentinel();
    resolveRequest(late);
    await enabling;
    await flushMicrotasks();
    expect(late.released).toBe(true);
    expect(late.releaseCalls).toBe(1);
  });

  it('does not request a lock while inactive', async () => {
    const { documentStub } = setup();
    const request = vi.fn();
    vi.stubGlobal('navigator', { wakeLock: { request } });
    const lock = new ScreenWakeLock();
    documentStub.setVisibility('hidden');
    documentStub.setVisibility('visible');
    await flushMicrotasks();
    expect(request).not.toHaveBeenCalled();
    await lock.disable();
  });
});
