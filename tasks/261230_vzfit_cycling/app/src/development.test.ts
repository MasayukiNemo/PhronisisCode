import { describe, expect, it } from 'vitest';
import { DEVELOPMENT } from './config';
import {
  DEVELOPMENT_KEY,
  flatSpeedKmh,
  loadDevelopment,
  normalizeDevelopment,
  saveDevelopment,
  type DevelopmentStorage,
} from './development';

function fakeStorage(initial: Record<string, string> = {}): DevelopmentStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe('development (meters per pedal revolution)', () => {
  it('defaults to 5.6 m/rev and reads stored values', () => {
    expect(DEVELOPMENT_KEY).toBe('vzfit.development.v1');
    expect(DEVELOPMENT.defaultM).toBe(5.6);
    expect(loadDevelopment(null)).toBe(5.6);
    expect(loadDevelopment(fakeStorage())).toBe(5.6);
    expect(loadDevelopment(fakeStorage({ [DEVELOPMENT_KEY]: '' }))).toBe(5.6);
    expect(loadDevelopment(fakeStorage({ [DEVELOPMENT_KEY]: '7.2' }))).toBe(7.2);
  });

  it('clamps to 1.5..15.0 and rounds to 0.1', () => {
    expect(normalizeDevelopment(0)).toBe(1.5);
    expect(normalizeDevelopment(-5)).toBe(1.5);
    expect(normalizeDevelopment(100)).toBe(15);
    expect(normalizeDevelopment(6.04)).toBe(6);
    expect(normalizeDevelopment(6.06)).toBe(6.1);
    expect(normalizeDevelopment('abc')).toBe(5.6);
    expect(normalizeDevelopment('7.25')).toBe(7.3);
  });

  it('persists normalized values and ignores storage failures', () => {
    const storage = fakeStorage();
    saveDevelopment(8.04, storage);
    expect(storage.data[DEVELOPMENT_KEY]).toBe('8');
    expect(loadDevelopment(storage)).toBe(8);
    const throwing: DevelopmentStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadDevelopment(throwing)).toBe(5.6);
    expect(() => saveDevelopment(7, throwing)).not.toThrow();
  });

  it('computes flat speed as cadence / 60 * development * 3.6', () => {
    expect(flatSpeedKmh(60, 5.6)).toBeCloseTo(20.16, 5);
    expect(flatSpeedKmh(60, 5.6)).toBeGreaterThanOrEqual(20);
    expect(flatSpeedKmh(90, 5.6)).toBeCloseTo(30.24, 5);
    expect(flatSpeedKmh(0, 5.6)).toBe(0);
  });
});
