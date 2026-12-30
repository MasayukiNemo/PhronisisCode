import { describe, expect, it } from 'vitest';
import { CadenceCalculator, parseCscMeasurement } from './csc';

describe('CSC measurement parse', () => {
  it('parses a real CAD70 crank-only sample (flags 0x02)', () => {
    const s = parseCscMeasurement(new Uint8Array([0x02, 0x5c, 0x00, 0x42, 0xba]));
    expect(s.crankRev).toBe(92);
    expect(s.crankTime).toBe(0xba42);
    expect(s.wheelRev).toBeUndefined();
  });

  it('parses wheel + crank (flags 0x03), little endian', () => {
    const bytes = new Uint8Array(11);
    const v = new DataView(bytes.buffer);
    v.setUint8(0, 0x03);
    v.setUint32(1, 0x01020304, true);
    v.setUint16(5, 500, true);
    v.setUint16(7, 10, true);
    v.setUint16(9, 2048, true);
    const s = parseCscMeasurement(bytes);
    expect(s).toEqual({ wheelRev: 0x01020304, wheelTime: 500, crankRev: 10, crankTime: 2048 });
  });

  it('handles short frames without throwing', () => {
    expect(parseCscMeasurement(new Uint8Array([]))).toEqual({});
    expect(parseCscMeasurement(new Uint8Array([0x02, 0x01]))).toEqual({});
  });
});

describe('cadence calculator', () => {
  it('returns null on the first sample, then rpm from deltas', () => {
    const c = new CadenceCalculator();
    expect(c.push({ crankRev: 10, crankTime: 1000 })).toBeNull();
    expect(c.push({ crankRev: 11, crankTime: 2024 })).toBeCloseTo(60, 5);
  });

  it('handles 16-bit wraps on both rev and time', () => {
    const c = new CadenceCalculator();
    c.push({ crankRev: 65535, crankTime: 65000 });
    const rpm = c.push({ crankRev: 1, crankTime: 400 });
    const dTime = 400 - 65000 + 0x10000;
    expect(rpm).toBeCloseTo((2 / (dTime / 1024)) * 60, 5);
  });

  it('returns null when time did not advance', () => {
    const c = new CadenceCalculator();
    c.push({ crankRev: 1, crankTime: 100 });
    expect(c.push({ crankRev: 1, crankTime: 100 })).toBeNull();
  });

  it('returns 0 when revolutions did not advance', () => {
    const c = new CadenceCalculator();
    c.push({ crankRev: 5, crankTime: 100 });
    expect(c.push({ crankRev: 5, crankTime: 2024 })).toBe(0);
  });

  it('treats backward pedaling (half-range wrap) as 0 rpm, not 240', () => {
    const c = new CadenceCalculator();
    c.push({ crankRev: 100, crankTime: 1000 });
    expect(c.push({ crankRev: 99, crankTime: 2024 })).toBe(0);
  });
});
