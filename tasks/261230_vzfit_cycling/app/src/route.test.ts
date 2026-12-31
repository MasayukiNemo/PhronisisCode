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
  trimEndpointLoops,
  type TrackPoint,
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

describe('trimEndpointLoops', () => {
  const LAT0 = 35.12;
  const LON0 = 136.94;
  const M_PER_LAT = 111320;
  const M_PER_LON = M_PER_LAT * Math.cos((LAT0 * Math.PI) / 180);
  function p(eastM: number, northM: number): TrackPoint {
    return { lon: LON0 + eastM / M_PER_LON, lat: LAT0 + northM / M_PER_LAT, ele: 0 };
  }
  function route(points: TrackPoint[]) {
    return buildRoute(points, 'brouter', 't');
  }

  it('leaves a normal route untouched', () => {
    const r = route([p(0, 0), p(100, 0), p(200, 0)]);
    const res = trimEndpointLoops(r);
    expect(res.startLoopM).toBe(0);
    expect(res.endLoopM).toBe(0);
    expect(res.route).toBe(r);
  });

  it('removes a prefix that leaves the start and comes back to it', () => {
    // 150m square loop back to the start, then 200m west to the goal.
    const r = route([p(0, 0), p(0, 150), p(150, 150), p(150, 0), p(0, 0), p(-200, 0)]);
    const res = trimEndpointLoops(r);
    expect(res.startLoopM).toBeGreaterThan(500);
    expect(res.startLoopM).toBeLessThan(700);
    expect(res.endLoopM).toBe(0);
    expect(res.route.total).toBeGreaterThan(180);
    expect(res.route.total).toBeLessThan(230);
    expect(res.route.points[0].lon).toBeCloseTo(LON0, 4);
    expect(res.route.points[res.route.points.length - 1].lon).toBeCloseTo(p(-200, 0).lon, 4);
  });

  it('removes a tail after the route first touches the goal and then leaves and returns', () => {
    // 200m to goal, then a 600m loop that comes back to the goal.
    const r = route([
      p(0, 0),
      p(200, 0),
      p(200, 150),
      p(50, 150),
      p(50, 0),
      p(200, 0),
    ]);
    const res = trimEndpointLoops(r);
    expect(res.startLoopM).toBe(0);
    expect(res.endLoopM).toBeGreaterThan(550);
    expect(res.route.total).toBeGreaterThan(180);
    expect(res.route.total).toBeLessThan(230);
  });

  it('does not trim an early pass that is 40m away from the goal', () => {
    const r = route([p(0, 0), p(200, 40), p(400, 40), p(400, -100), p(200, 0)]);
    const res = trimEndpointLoops(r);
    expect(res.startLoopM).toBe(0);
    expect(res.endLoopM).toBe(0);
  });

  it('does not trim a tiny loop back near the goal under 60m', () => {
    const r = route([p(0, 0), p(200, 0), p(200, 20), p(200, 0)]);
    const res = trimEndpointLoops(r);
    expect(res.endLoopM).toBe(0);
  });

  it('does not trim a return to the start before 60m of progress', () => {
    const r = route([p(0, 0), p(0, 20), p(0, 0), p(-200, 0)]);
    const res = trimEndpointLoops(r);
    expect(res.startLoopM).toBe(0);
  });
});
