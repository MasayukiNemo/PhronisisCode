import { describe, expect, it } from 'vitest';
import { MODEL } from './config';
import { advanceSpeed, equilibriumSpeed, equilibriumSpeedWithDevelopment, powerFromCadence } from './model';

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

  it('development model moves exactly cadence/60 * development on flat ground', () => {
    const kmh60 = equilibriumSpeedWithDevelopment(60, 0, 5.6) * 3.6;
    const kmh90 = equilibriumSpeedWithDevelopment(90, 0, 5.6) * 3.6;
    expect(kmh60).toBeCloseTo(20.16, 4);
    expect(kmh60).toBeGreaterThanOrEqual(20);
    expect(kmh60).toBeLessThanOrEqual(28);
    expect(kmh90).toBeCloseTo(30.24, 4);
    expect(equilibriumSpeedWithDevelopment(90, 0, 8)).toBeCloseTo(
      equilibriumSpeedWithDevelopment(90, 0, 4) * 2,
      6,
    );
    expect(equilibriumSpeedWithDevelopment(0, 0, 5.6)).toBe(0);
    expect(equilibriumSpeedWithDevelopment(90, 0, 0)).toBe(0);
  });

  it('development model keeps slopes slower uphill and faster downhill', () => {
    const flat = equilibriumSpeedWithDevelopment(90, 0, 5.6);
    const up = equilibriumSpeedWithDevelopment(90, 0.05, 5.6);
    const down = equilibriumSpeedWithDevelopment(90, -0.03, 5.6);
    expect(up).toBeGreaterThan(0);
    expect(up).toBeLessThan(flat * 0.8);
    expect(down).toBeGreaterThan(flat);
    expect(equilibriumSpeedWithDevelopment(240, 0, 15)).toBeLessThanOrEqual(MODEL.maxEqSpeedMps);
  });

  it('softens uphill slowdown with uphillGradeExponent (sqrt) but leaves flat/downhill unchanged', () => {
    const cad = 80;
    const dev = 5.6;
    const flatSpeed = (cad / 60) * dev;
    const power = powerFromCadence(cad);
    const flatEq = equilibriumSpeed(power, 0);
    const rawUpRatio = equilibriumSpeed(power, 0.03) / flatEq;
    const rawDownRatio = equilibriumSpeed(power, -0.03) / flatEq;
    expect(MODEL.uphillGradeExponent).toBeGreaterThan(0);
    expect(MODEL.uphillGradeExponent).toBeLessThan(1);
    // Uphill factor = raw power-model ratio ^ exponent (0.5 = square root).
    expect(equilibriumSpeedWithDevelopment(cad, 0.03, dev)).toBeCloseTo(
      flatSpeed * Math.pow(rawUpRatio, MODEL.uphillGradeExponent),
      6,
    );
    // 80rpm / 3% is now ~20 km/h instead of the raw model's ~15.5 km/h.
    const upKmh = equilibriumSpeedWithDevelopment(cad, 0.03, dev) * 3.6;
    expect(upKmh).toBeGreaterThan(19);
    expect(upKmh).toBeLessThan(22);
    expect(upKmh).toBeGreaterThan(flatSpeed * rawUpRatio * 3.6 + 3);
    // Downhill keeps the raw power-model boost.
    expect(equilibriumSpeedWithDevelopment(cad, -0.03, dev)).toBeCloseTo(
      flatSpeed * rawDownRatio,
      6,
    );
    expect(equilibriumSpeedWithDevelopment(cad, 0, dev)).toBeCloseTo(flatSpeed, 6);
  });
});
