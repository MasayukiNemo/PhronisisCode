import { describe, expect, it } from 'vitest';
import {
  appendRoutePoints,
  bearingDeg,
  buildRoute,
  gradeAt,
  hasStartUturn,
  haversine,
  headingAt,
  pointAt,
  sampleAt,
  sliceRouteWindow,
  truncateRouteAt,
  removeTouchAndReturnLoops,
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

  it('extends a route in place while keeping cumulative distances continuous', () => {
    const r = buildRoute(
      [
        { lon: 0, lat: 0, ele: 0 },
        { lon: 0, lat: 0.01, ele: 10 },
      ],
      'free',
      'free',
    );
    r.openEnded = true;
    const before = r.total;
    const added = appendRoutePoints(r, [
      { lon: 0, lat: 0.01, ele: 10 }, // duplicate seam
      { lon: 0, lat: 0.02, ele: 25 },
    ]);
    expect(added).toBeGreaterThan(1000);
    expect(r.total).toBeCloseTo(before + added, 6);
    expect(r.cum.length).toBe(r.points.length);
    expect(r.cum[1]).toBeCloseTo(before, 6);
    expect(r.cum[r.cum.length - 1]).toBeCloseTo(r.total, 6);
    expect(r.ascent).toBe(25);
    expect(r.openEnded).toBe(true);
    expect(r.revision).toBeGreaterThan(0);
  });

  it('truncates the tail and slices windows without changing the prefix', () => {
    const r = buildRoute(
      [
        { lon: 0, lat: 0, ele: 0 },
        { lon: 0, lat: 0.01, ele: 0 },
        { lon: 0, lat: 0.02, ele: 0 },
        { lon: 0, lat: 0.03, ele: 0 },
      ],
      'free',
      'free',
    );
    r.openEnded = true;
    const sCut = r.cum[1];
    const prefix = r.points.slice(0, 2).map((p) => ({ ...p }));
    const slice = sliceRouteWindow(r, r.cum[1], r.cum[2]);
    expect(slice.total).toBeCloseTo(r.cum[2] - r.cum[1], 4);
    expect(slice.points[0].lat).toBeCloseTo(r.points[1].lat, 5);

    truncateRouteAt(r, sCut);
    expect(r.total).toBeCloseTo(sCut, 6);
    expect(r.points).toEqual(prefix);
    expect(r.cum[r.cum.length - 1]).toBeCloseTo(sCut, 6);
    expect(r.openEnded).toBe(true);
    expect(r.revision).toBeGreaterThan(0);

    // Truncating mid-edge keeps an interpolated point and bumps the revision again.
    const beforeMid = r.revision;
    const mid = (r.cum[0] + r.cum[1]) / 2;
    truncateRouteAt(r, mid);
    expect(r.total).toBeCloseTo(mid, 6);
    expect(r.points.length).toBeGreaterThanOrEqual(2);
    expect(r.revision).toBe((beforeMid ?? 0) + 1);
  });

  it('rejects invalid coordinates and non-finite totals', () => {
    expect(() =>
      buildRoute(
        [
          { lon: Number.NaN, lat: 35.12, ele: 0 },
          { lon: 136.9, lat: 35.13, ele: 0 },
        ],
        'brouter',
        'bad',
      ),
    ).toThrow();
    expect(() =>
      buildRoute(
        [
          { lon: 200, lat: 35.12, ele: 0 },
          { lon: 136.9, lat: 35.13, ele: 0 },
        ],
        'brouter',
        'bad',
      ),
    ).toThrow();
    expect(() =>
      buildRoute(
        [
          { lon: 136.9, lat: 35.12, ele: 0 },
          { lon: 136.9, lat: 35.13, ele: Number.POSITIVE_INFINITY },
        ],
        'brouter',
        'bad',
      ),
    ).toThrow();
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

describe('removeTouchAndReturnLoops', () => {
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
    const res = removeTouchAndReturnLoops(r);
    expect(res.loops).toBe(0);
    expect(res.removedM).toBe(0);
    expect(res.route).toBe(r);
  });

  it('removes a start loop that leaves and comes back to the start', () => {
    const r = route([p(0, 0), p(0, 150), p(150, 150), p(150, 0), p(0, 0), p(-200, 0)]);
    const res = removeTouchAndReturnLoops(r);
    expect(res.loops).toBe(1);
    expect(res.removedM).toBeGreaterThan(500);
    expect(res.removedM).toBeLessThan(700);
    expect(res.route.total).toBeGreaterThan(180);
    expect(res.route.total).toBeLessThan(230);
    expect(res.route.points[res.route.points.length - 1].lon).toBeCloseTo(p(-200, 0).lon, 4);
  });

  it('removes a tail after reaching the goal and coming back to it', () => {
    const r = route([p(0, 0), p(200, 0), p(200, 150), p(50, 150), p(50, 0), p(200, 0)]);
    const res = removeTouchAndReturnLoops(r);
    expect(res.loops).toBe(1);
    expect(res.removedM).toBeGreaterThan(550);
    expect(res.route.total).toBeGreaterThan(180);
    expect(res.route.total).toBeLessThan(230);
  });

  it('removes a mid-route out-and-back spur', () => {
    // 200m east, 100m north spur and back, then 200m more east.
    const r = route([p(0, 0), p(200, 0), p(200, 100), p(200, 0), p(400, 0)]);
    const res = removeTouchAndReturnLoops(r);
    expect(res.loops).toBe(1);
    expect(res.removedM).toBeGreaterThan(170);
    expect(res.removedM).toBeLessThan(230);
    expect(res.route.total).toBeGreaterThan(380);
    expect(res.route.total).toBeLessThan(430);
  });

  it('removes a mid-route block loop returning to the same junction', () => {
    const r = route([
      p(0, 0),
      p(200, 0),
      p(200, 100),
      p(300, 100),
      p(300, 0),
      p(200, 0),
      p(400, 0),
    ]);
    const res = removeTouchAndReturnLoops(r);
    expect(res.loops).toBe(1);
    expect(res.removedM).toBeGreaterThan(370);
    expect(res.removedM).toBeLessThan(430);
    expect(res.route.total).toBeGreaterThan(380);
    expect(res.route.total).toBeLessThan(430);
  });

  it('removes multiple loops in one route', () => {
    const r = route([
      p(0, 0),
      p(100, 0),
      p(100, 80),
      p(100, 0),
      p(300, 0),
      p(300, 80),
      p(300, 0),
      p(400, 0),
    ]);
    const res = removeTouchAndReturnLoops(r);
    expect(res.loops).toBe(2);
    expect(res.removedM).toBeGreaterThan(280);
    expect(res.removedM).toBeLessThan(360);
    expect(res.route.total).toBeGreaterThan(380);
    expect(res.route.total).toBeLessThan(430);
  });

  it('does not trim a pass 16m away (outside the 15m radius)', () => {
    const r = route([p(0, 0), p(200, 0), p(200, 16), p(300, 16), p(300, 100)]);
    const res = removeTouchAndReturnLoops(r);
    expect(res.loops).toBe(0);
    expect(res.route).toBe(r);
  });

  it('does not trim a tiny loop under 30m', () => {
    const r = route([p(0, 0), p(200, 0), p(200, 10), p(200, 0), p(400, 0)]);
    const res = removeTouchAndReturnLoops(r);
    expect(res.loops).toBe(0);
  });

  it('keeps a route that is only a single loop instead of collapsing it to one point', () => {
    const r = route([p(0, 0), p(100, 0), p(100, 100), p(0, 100), p(0, 0)]);
    const res = removeTouchAndReturnLoops(r);
    expect(res.loops).toBe(0);
    expect(res.route).toBe(r);
  });
});
