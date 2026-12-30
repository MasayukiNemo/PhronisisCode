import { describe, expect, it } from 'vitest';
import { gamepadPedalPressed } from './sensors';

function fakePad(aPressed: boolean, buttonCount = 4): Gamepad {
  const buttons = Array.from({ length: buttonCount }, (_, i) => ({
    pressed: i === 0 ? aPressed : false,
    touched: false,
    value: i === 0 && aPressed ? 1 : 0,
  }));
  return { buttons } as unknown as Gamepad;
}

describe('gamepadPedalPressed', () => {
  it('is false with no pads', () => {
    expect(gamepadPedalPressed([])).toBe(false);
  });

  it('is false when pads are missing or A is released', () => {
    expect(gamepadPedalPressed([null, undefined, fakePad(false)])).toBe(false);
  });

  it('is true when any pad holds A (button 0)', () => {
    expect(gamepadPedalPressed([null, fakePad(false), fakePad(true)])).toBe(true);
  });

  it('ignores pads with no buttons', () => {
    expect(gamepadPedalPressed([{ buttons: [] } as unknown as Gamepad])).toBe(false);
  });
});
