import { describe, expect, it } from 'vitest';
import {
  clampMiniRouteOffset,
  clampMiniZoom,
  miniViewZoom,
  MINI_ZOOM_MAX,
  MINI_ZOOM_MIN,
  normalizeMiniView,
  splitRouteAt,
  stepMiniZoom,
} from './minimap_model';
import { buildRoute } from './route';

function lineRoute() {
  return buildRoute(
    [
      { lon: 136.9, lat: 35.12, ele: 0 },
      { lon: 136.9, lat: 35.122, ele: 0 }, // ~222m
      { lon: 136.902, lat: 35.122, ele: 0 },
      { lon: 136.902, lat: 35.12, ele: 0 },
    ],
    'scenario',
    'line',
  );
}

function lengthOf(coords: [number, number][]): number {
  let d = 0;
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1];
    const b = coords[i];
    d += Math.hypot((b[0] - a[0]) * 91_000, (b[1] - a[1]) * 111_000);
  }
  return d;
}

describe('minimap model', () => {
  it('normalizes view modes (route default, follow only when explicit)', () => {
    expect(normalizeMiniView('follow')).toBe('follow');
    expect(normalizeMiniView('route')).toBe('route');
    expect(normalizeMiniView('x')).toBe('route');
    expect(normalizeMiniView(undefined)).toBe('route');
  });

  it('clamps zoom to 8..21 and steps by delta', () => {
    expect(MINI_ZOOM_MIN).toBe(8);
    expect(MINI_ZOOM_MAX).toBe(21);
    expect(clampMiniZoom(15.24)).toBe(15.24);
    expect(clampMiniZoom(2)).toBe(8);
    expect(clampMiniZoom(99)).toBe(21);
    expect(clampMiniZoom(Number.NaN)).toBe(15.2);
    expect(clampMiniZoom(Number.NaN, 16)).toBe(16);
    expect(stepMiniZoom(20.8, 0.5)).toBe(21);
    expect(stepMiniZoom(8.2, -0.5)).toBe(8);
    expect(stepMiniZoom(15.2, 0.5)).toBe(15.7);
    expect(stepMiniZoom(15.2, Number.NaN)).toBe(15.2);
  });

  it('clamps route overview offset and computes view zoom', () => {
    expect(clampMiniRouteOffset(-9)).toBe(-2);
    expect(clampMiniRouteOffset(9)).toBe(4);
    expect(clampMiniRouteOffset(Number.NaN)).toBe(0);
    expect(miniViewZoom('follow', 16, 11, 3)).toBe(16);
    expect(miniViewZoom('route', 16, 11, 0)).toBe(11);
    expect(miniViewZoom('route', 16, 11, 1.5)).toBe(12.5);
    expect(miniViewZoom('route', 16, 11, -2)).toBe(9);
    // Clamped to camera limits even if fit is extreme.
    expect(miniViewZoom('route', 16, 20.5, 4)).toBe(21);
    expect(miniViewZoom('route', 16, 8.5, -2)).toBe(8);
  });

  it('splits the route into done/remaining at s with the interpolated current point', () => {
    const route = lineRoute();
    const start = splitRouteAt(route, 0);
    expect(start.done).toEqual([]);
    expect(start.remaining.length).toBe(route.points.length);

    const end = splitRouteAt(route, route.total);
    expect(end.done.length).toBe(route.points.length);
    expect(end.remaining).toEqual([]);

    const halfS = route.total / 2;
    const mid = splitRouteAt(route, halfS);
    expect(mid.done.length).toBeGreaterThanOrEqual(2);
    expect(mid.remaining.length).toBeGreaterThanOrEqual(2);
    // Done ends and remaining starts at the same interpolated point.
    expect(mid.done[mid.done.length - 1]).toEqual(mid.remaining[0]);
    // Combined approximate lengths cover the whole route (crude equirectangular vs haversine).
    expect(Math.abs(lengthOf(mid.done) + lengthOf(mid.remaining) - route.total)).toBeLessThan(2);
    // Out-of-range s is clamped.
    expect(splitRouteAt(route, -50).done).toEqual([]);
    expect(splitRouteAt(route, 1e9).remaining).toEqual([]);
    expect(splitRouteAt(route, Number.NaN).done).toEqual([]);
  });

  it('splits exactly at a route vertex without duplicating it', () => {
    const route = lineRoute();
    const s1 = route.cum[1];
    const atVertex = splitRouteAt(route, s1);
    expect(atVertex.done[atVertex.done.length - 1]).toEqual([136.9, 35.122]);
    expect(atVertex.remaining[0]).toEqual([136.9, 35.122]);
    expect(atVertex.remaining[1]).toEqual([136.902, 35.122]);
  });
});
