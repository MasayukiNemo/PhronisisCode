import { describe, expect, it } from 'vitest';
import {
  bearingDeg,
  buildRoute,
  gradeAt,
  haversine,
  headingAt,
  pointAt,
  sampleAt,
} from './route';

describe('geo helpers', () => {
  it('haversine: 0.01 deg of latitude is about 1112 m', () => {
    const d = haversine(139.7, 35.0, 139.7, 35.01);
    expect(d).toBeGreaterThan(1100);
    expect(d).toBeLessThan(1125);
  });

  it('bearing: north is 0, east is 90', () => {
    expect(bearingDeg(0, 0, 0, 1)).toBeCloseTo(0, 1);
    expect(bearingDeg(0, 0, 1, 0)).toBeCloseTo(90, 1);
  });
});

describe('route', () => {
  const line = buildRoute(
    [
      { lon: 0, lat: 0, ele: 10 },
      { lon: 0, lat: 0.01, ele: 20 },
    ],
    'brouter',
    't',
  );

  it('computes total distance and cumulative distance', () => {
    expect(line.total).toBeGreaterThan(1100);
    expect(line.cum[0]).toBe(0);
    expect(line.cum[1]).toBeCloseTo(line.total, 6);
    expect(line.ascent).toBe(10);
  });

  it('interpolates position and elevation', () => {
    const mid = sampleAt(line, line.total / 2);
    expect(mid.lat).toBeCloseTo(0.005, 3);
    expect(mid.ele).toBeCloseTo(15, 1);
    expect(sampleAt(line, -5).lat).toBeCloseTo(0, 6);
    expect(sampleAt(line, line.total + 100).lat).toBeCloseTo(0.01, 6);
  });

  it('heading points north on a north-going line', () => {
    expect(headingAt(line, 0)).toBeCloseTo(0, 1);
    expect(pointAt(line, 10).heading).toBeCloseTo(0, 1);
  });

  it('grade uses elevation difference over the window', () => {
    const expected = 10 / line.total;
    expect(gradeAt(line, line.total / 2, line.total)).toBeCloseTo(expected, 4);
  });

  it('clamps steep grades to +/-15%', () => {
    const steep = buildRoute(
      [
        { lon: 0, lat: 0, ele: 0 },
        { lon: 0, lat: 0.001, ele: 100 },
      ],
      'brouter',
      'steep',
    );
    expect(gradeAt(steep, steep.total / 2, steep.total)).toBeCloseTo(0.15, 5);
  });

  it('returns zero grade when elevation is marked absent', () => {
    expect(gradeAt(line, line.total / 2, 60, 0.15, false)).toBe(0);
  });
});
