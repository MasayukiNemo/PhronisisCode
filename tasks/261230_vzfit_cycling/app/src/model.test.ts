import { describe, expect, it } from 'vitest';
import { MODEL } from './config';
import { advanceSpeed, equilibriumSpeed, powerFromCadence } from './model';

describe('speed model', () => {
  it('power scales with cadence and is capped', () => {
    expect(powerFromCadence(100)).toBeCloseTo(200, 5);
    expect(powerFromCadence(60)).toBeCloseTo(120, 5);
    expect(powerFromCadence(0)).toBe(0);
    expect(powerFromCadence(300)).toBeCloseTo(320, 5);
  });

  it('flat 60rpm lands in 20-28 km/h', () => {
    const kmh = equilibriumSpeed(powerFromCadence(60), 0) * 3.6;
    expect(kmh).toBeGreaterThanOrEqual(20);
    expect(kmh).toBeLessThanOrEqual(28);
  });

  it('5% climb at 100rpm is roughly 15 km/h', () => {
    const kmh = equilibriumSpeed(powerFromCadence(100), 0.05) * 3.6;
    expect(kmh).toBeGreaterThan(12);
    expect(kmh).toBeLessThan(18);
  });

  it('no power means zero equilibrium speed', () => {
    expect(equilibriumSpeed(0, 0)).toBe(0);
  });

  it('speed approaches equilibrium monotonically (virtual inertia)', () => {
    const target = equilibriumSpeed(200, 0);
    let v = 0;
    let prev = 0;
    for (let i = 0; i < 400; i++) {
      const next = advanceSpeed(v, target, MODEL.stepSec);
      expect(next).toBeGreaterThanOrEqual(prev - 1e-12);
      expect(next).toBeLessThanOrEqual(target + 1e-9);
      prev = next;
      v = next;
    }
    expect(v).toBeCloseTo(target, 2);
  });

  it('coasting decays to zero and stops', () => {
    let v = 8;
    for (let i = 0; i < 1000; i++) v = advanceSpeed(v, 0, MODEL.stepSec);
    expect(v).toBeLessThan(0.005);
  });
});
