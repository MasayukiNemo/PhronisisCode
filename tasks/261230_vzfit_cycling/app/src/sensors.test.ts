import { describe, expect, it } from 'vitest';
import { gamepadPedalPressed, pressedButtonIndices } from './sensors';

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
