interface WakeLockSentinelLike {
  release(): Promise<void>;
  addEventListener?(type: 'release', listener: () => void): void;
  removeEventListener?(type: 'release', listener: () => void): void;
}

interface WakeLockNavigator {
  wakeLock?: {
    request(type: 'screen'): Promise<WakeLockSentinelLike>;
  };
}

/** Keeps the screen awake during a ride (where supported) and re-acquires after tab switches. */
export class ScreenWakeLock {
  private sentinel: WakeLockSentinelLike | null = null;
  private releaseHandler: (() => void) | null = null;
  private active = false;
  /** Invalidates in-flight requests when disabled/re-enabled. */
  private generation = 0;
  private readonly onVisibilityChange = (): void => {
    if (this.active && document.visibilityState === 'visible') void this.acquire();
  };

  constructor() {
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  async enable(): Promise<void> {
    this.active = true;
    this.generation++;
    await this.acquire();
  }

  async disable(): Promise<void> {
    this.active = false;
    this.generation++;
    const sentinel = this.sentinel;
    const handler = this.releaseHandler;
    this.sentinel = null;
    this.releaseHandler = null;
    if (sentinel && handler) sentinel.removeEventListener?.('release', handler);
    try {
      await sentinel?.release();
    } catch {
      /* ignore */
    }
  }

  private async acquire(): Promise<void> {
    if (!this.active || this.sentinel) return;
    const nav = navigator as Navigator & WakeLockNavigator;
    if (!nav.wakeLock) return;
    const gen = this.generation;
    let sentinel: WakeLockSentinelLike;
    try {
      sentinel = await nav.wakeLock.request('screen');
    } catch {
      return;
    }
    if (!this.active || gen !== this.generation || this.sentinel) {
      try {
        await sentinel.release();
      } catch {
        /* ignore */
      }
      return;
    }
    const onRelease = (): void => {
      if (this.sentinel === sentinel) {
        this.sentinel = null;
        this.releaseHandler = null;
      }
    };
    sentinel.addEventListener?.('release', onRelease);
    this.sentinel = sentinel;
    this.releaseHandler = onRelease;
  }
}
