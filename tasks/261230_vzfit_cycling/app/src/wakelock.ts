interface WakeLockSentinelLike {
  release(): Promise<void>;
}

interface WakeLockNavigator {
  wakeLock?: {
    request(type: 'screen'): Promise<WakeLockSentinelLike>;
  };
}

/** Keeps the screen awake during a ride (where supported) and re-acquires after tab switches. */
export class ScreenWakeLock {
  private sentinel: WakeLockSentinelLike | null = null;
  private active = false;
  private readonly onVisibilityChange = (): void => {
    if (this.active && document.visibilityState === 'visible') void this.acquire();
  };

  constructor() {
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  async enable(): Promise<void> {
    this.active = true;
    await this.acquire();
  }

  async disable(): Promise<void> {
    this.active = false;
    try {
      await this.sentinel?.release();
    } catch {
      /* ignore */
    }
    this.sentinel = null;
  }

  private async acquire(): Promise<void> {
    if (!this.active || this.sentinel) return;
    const nav = navigator as Navigator & WakeLockNavigator;
    if (!nav.wakeLock) return;
    try {
      this.sentinel = await nav.wakeLock.request('screen');
    } catch {
      this.sentinel = null;
    }
  }
}
