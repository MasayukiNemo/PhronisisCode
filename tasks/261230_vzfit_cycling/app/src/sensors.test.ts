import { afterEach, describe, expect, it, vi } from 'vitest';
import { gamepadPedalPressed, KeyboardCadenceSource, pressedButtonIndices } from './sensors';

function fakePad(
  pressedIndex: number | null,
  mapping = 'standard',
  buttonCount = 4,
): Gamepad {
  const buttons = Array.from({ length: buttonCount }, (_, i) => ({
    pressed: i === pressedIndex,
    touched: i === pressedIndex,
    value: i === pressedIndex ? 1 : 0,
  }));
  return { mapping, buttons } as unknown as Gamepad;
}

describe('gamepadPedalPressed', () => {
  it('is false with no pads', () => {
    expect(gamepadPedalPressed([])).toBe(false);
  });

  it('is false when pads are missing or A is released', () => {
    expect(gamepadPedalPressed([null, undefined, fakePad(null)])).toBe(false);
  });

  it('is true when any standard pad holds A (button 0)', () => {
    expect(gamepadPedalPressed([null, fakePad(null), fakePad(0)])).toBe(true);
  });

  it('ignores X/Y/B on a standard pad', () => {
    expect(gamepadPedalPressed([fakePad(1), fakePad(2), fakePad(3)])).toBe(false);
  });

  it('non-standard pad: any face button (0..3) works', () => {
    expect(gamepadPedalPressed([fakePad(2, '')])).toBe(true);
    expect(gamepadPedalPressed([fakePad(4, '')])).toBe(false);
  });

  it('ignores pads with no buttons', () => {
    expect(gamepadPedalPressed([{ mapping: 'standard', buttons: [] } as unknown as Gamepad])).toBe(
      false,
    );
  });
});

describe('pressedButtonIndices', () => {
  it('lists pressed button indices', () => {
    const base = fakePad(0);
    const buttons = [...base.buttons];
    buttons[2] = { pressed: true, touched: true, value: 1 } as GamepadButton;
    const pad = { mapping: base.mapping, buttons } as unknown as Gamepad;
    expect(pressedButtonIndices(pad)).toEqual([0, 2]);
  });
});

function fakeWindow() {
  const listeners: Record<string, Array<(e: unknown) => void>> = {};
  return {
    addEventListener(type: string, fn: (e: unknown) => void) {
      (listeners[type] ||= []).push(fn);
    },
    removeEventListener(type: string, fn: (e: unknown) => void) {
      listeners[type] = (listeners[type] || []).filter((f) => f !== fn);
    },
    dispatch(type: string, ev: unknown = {}) {
      for (const fn of listeners[type] || []) fn(ev);
    },
  };
}

describe('KeyboardCadenceSource', () => {
  let now = 0;
  let win: ReturnType<typeof fakeWindow>;

  function key(
    type: 'keydown' | 'keyup',
    repeat = false,
    target: unknown = null,
    onPrevent?: () => void,
  ) {
    win.dispatch(type, {
      code: 'ArrowUp',
      repeat,
      target,
      preventDefault: () => onPrevent?.(),
    });
  }

  function setup(pads: ArrayLike<Gamepad | null> = []) {
    vi.stubGlobal('window', win);
    vi.stubGlobal('navigator', { getGamepads: () => pads });
    return new KeyboardCadenceSource(90);
  }

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('taps at a steady rhythm estimate cadence from the interval', () => {
    now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    win = fakeWindow();
    const source = setup();
    for (let i = 0; i < 5; i++) {
      key('keydown');
      now += 60;
      key('keyup');
      now += 440; // 500ms period -> 120 rpm
    }
    now -= 500;
    expect(source.read()).toBeCloseTo(120, 0);
    expect(source.currentMode).toBe('tap');
    // Taps stop -> idle after the timeout window.
    now += 1500;
    expect(source.read()).toBe(0);
    expect(source.currentMode).toBe('idle');
    source.dispose();
  });

  it('ignores ArrowUp when an input/textarea/select/contenteditable has focus', () => {
    now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    win = fakeWindow();
    const source = setup();
    const editable = {
      closest: (selector: string) =>
        selector.includes('input') ? { tagName: 'INPUT' } : null,
    };
    let prevented = false;
    key('keydown', false, editable, () => {
      prevented = true;
    });
    expect(prevented).toBe(false);
    now += 500;
    expect(source.read()).toBe(0);
    // Outside editable controls ArrowUp still drives the demo source as before.
    key('keydown', false, { closest: () => null }, () => {
      prevented = true;
    });
    expect(prevented).toBe(true);
    key('keyup', false, { closest: () => null });
    source.dispose();
  });

  it('does not leak stale tap rpm after a short hold is released', () => {
    now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    win = fakeWindow();
    const source = setup();
    for (let i = 0; i < 4; i++) {
      key('keydown');
      now += 60;
      key('keyup');
      now += 440; // 500ms taps -> 120 rpm
    }
    // Press again and hold long enough to become hold mode, then release.
    key('keydown');
    now += 700;
    expect(source.read()).toBe(90);
    key('keyup');
    now += 50;
    expect(source.read()).toBe(0);
    expect(source.currentMode).toBe('idle');
    source.dispose();
  });

  it('uses a 2.3x interval window capped at 4.5 s and clamps rpm', () => {
    now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    win = fakeWindow();
    const source = setup();
    // 200ms period -> 300rpm clamped to 160.
    for (let i = 0; i < 4; i++) {
      key('keydown');
      now += 50;
      key('keyup');
      now += 150;
    }
    now -= 200;
    expect(source.read()).toBe(160);
    // Very slow taps (3000ms apart) reset the interval history.
    now += 3000;
    key('keydown');
    now += 50;
    key('keyup');
    expect(source.read()).toBe(0);
    source.dispose();
  });

  it('holds at 90 rpm after 600 ms and releases via blur', () => {
    now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    win = fakeWindow();
    const source = setup();
    key('keydown');
    now = 1300;
    expect(source.read()).toBe(0); // no interval yet, not held long enough
    now = 1650;
    expect(source.read()).toBe(90);
    expect(source.currentMode).toBe('hold');
    win.dispatch('blur');
    expect(source.read()).toBe(0);
    expect(source.currentMode).toBe('idle');
    source.dispose();
  });

  it('polls navigator.getGamepads at most every 50ms', () => {
    now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    let calls = 0;
    win = fakeWindow();
    vi.stubGlobal('window', win);
    vi.stubGlobal('navigator', {
      getGamepads: () => {
        calls++;
        return [];
      },
    });
    const source = new KeyboardCadenceSource(90);
    source.read();
    source.read();
    source.read();
    expect(calls).toBe(1);
    now += 60;
    source.read();
    expect(calls).toBe(2);
    source.dispose();
  });

  it('supports gamepad A button tap and hold', () => {
    now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    win = fakeWindow();
    const pad = fakePad(null);
    const buttons = pad.buttons as unknown as Array<{ pressed: boolean; value: number }>;
    const source = setup([pad]);
    buttons[0].pressed = true;
    expect(source.read()).toBe(0); // rising edge only registers the first tap
    now = 1700;
    expect(source.read()).toBe(90);
    expect(source.currentMode).toBe('hold');
    buttons[0].pressed = false;
    now = 1800;
    expect(source.read()).toBe(0);
    source.dispose();
  });
});
