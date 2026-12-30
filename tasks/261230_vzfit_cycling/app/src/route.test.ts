import { describe, expect, it } from 'vitest';
import {
  bearingDeg,
  buildRoute,
  gradeAt,
  hasStartUturn,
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

describe('hasStartUturn', () => {
  // First points of the real BRouter route from the GSI address point: north 48m then U-turn south.
  const uturn = [
    [136.946948, 35.124515, 23.75],
    [136.946792, 35.124932, 24.25],
    [136.9468, 35.124943, 24.25],
    [136.946771, 35.12493, 24.25],
    [136.946976, 35.124373, 23.75],
    [136.946998, 35.124343, 23.75],
    [136.947024, 35.12433, 23.75],
    [136.947027, 35.124323, 23.75],
    [136.947039, 35.124293, 23.5],
    [136.946936, 35.124272, 23.5],
  ].map(([lon, lat, ele]) => ({ lon, lat, ele }));

  const clean = [
    [136.946766, 35.124491, 23.25],
    [136.946613, 35.124906, 23.5],
    [136.946546, 35.124898, 23.25],
    [136.945744, 35.124794, 18.25],
  ].map(([lon, lat, ele]) => ({ lon, lat, ele }));

  it('detects the U-turn returned for the GSI address start', () => {
    expect(hasStartUturn(uturn)).toBe(true);
  });

  it('does not flag a route that continues away from the start', () => {
    expect(hasStartUturn(clean)).toBe(false);
  });

  it('needs at least three points', () => {
    expect(hasStartUturn(clean.slice(0, 2))).toBe(false);
  });
});
