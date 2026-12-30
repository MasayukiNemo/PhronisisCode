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

export type DemoInputMode = 'idle' | 'tap' | 'hold';

/** Demo source (no BLE sensor):
 *  - Tap ArrowUp or gamepad A in a steady rhythm: cadence = 60 / tap interval (moving average of last 5 taps).
 *  - Hold ArrowUp or gamepad A: continuous pedaling at a fixed target cadence (default 90 rpm).
 *  - Stop: idle; cadence drops to 0 after ~2.3 missed tap intervals (max 4.5 s).
 */
export class KeyboardCadenceSource implements CadenceSource {
  readonly label = 'デモ（↑ / パッドA）';
  private readonly targetHoldRpm: number;
  private keyDown = false;
  private keyDownAt = 0;
  private padDown = false;
  private padDownAt = 0;
  private lastTapAt = 0;
  private tapIntervals: number[] = [];
  private mode: DemoInputMode = 'idle';
  private outputRpm = 0;

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.code !== 'ArrowUp') return;
    e.preventDefault();
    if (e.repeat || this.keyDown) return;
    this.keyDown = true;
    this.keyDownAt = performance.now();
    this.registerTap(this.keyDownAt);
  };
  private readonly onKeyUp = (e: KeyboardEvent) => {
    if (e.code !== 'ArrowUp') return;
    e.preventDefault();
    this.keyDown = false;
  };
  private readonly onBlur = () => {
    this.keyDown = false;
  };

  constructor(targetHoldRpm = 90) {
    this.targetHoldRpm = targetHoldRpm;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  private registerTap(now: number): void {
    if (this.lastTapAt > 0) {
      const interval = now - this.lastTapAt;
      if (interval >= 150 && interval <= 2500) {
        this.tapIntervals.push(interval);
        if (this.tapIntervals.length > 5) this.tapIntervals.shift();
      } else if (interval > 2500) {
        this.tapIntervals = [];
      }
    } else {
      this.tapIntervals = [];
    }
    this.lastTapAt = now;
  }

  get currentMode(): DemoInputMode {
    return this.mode;
  }

  get currentRpm(): number {
    return this.outputRpm;
  }

  get tapRpmEstimate(): number {
    if (this.tapIntervals.length === 0) return 0;
    const avg = this.tapIntervals.reduce((a, b) => a + b, 0) / this.tapIntervals.length;
    return Math.max(20, Math.min(160, (60 * 1000) / avg));
  }

  read(): number {
    const now = performance.now();
    const pad = gamepadPedalPressed(readGamepads());
    if (pad && !this.padDown) {
      this.padDown = true;
      this.padDownAt = now;
      this.registerTap(now);
    } else if (!pad) {
      this.padDown = false;
    }

    const heldSince = this.padDown ? this.padDownAt : this.keyDown ? this.keyDownAt : 0;
    if (heldSince > 0 && now - heldSince >= 600) {
      this.mode = 'hold';
      this.outputRpm = this.targetHoldRpm;
      return this.outputRpm;
    }

    const tapRpm = this.tapRpmEstimate;
    const avg =
      this.tapIntervals.length > 0
        ? this.tapIntervals.reduce((a, b) => a + b, 0) / this.tapIntervals.length
        : 0;
    const windowMs = avg > 0 ? Math.max(1200, Math.min(4500, avg * 2.3)) : 0;
    if (tapRpm > 0 && now - this.lastTapAt <= windowMs) {
      this.mode = 'tap';
      this.outputRpm = tapRpm;
      return this.outputRpm;
    }
    if (now - this.lastTapAt > 4000) this.tapIntervals = [];
    this.mode = 'idle';
    this.outputRpm = 0;
    return 0;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}

