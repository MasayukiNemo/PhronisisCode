/** Pure helpers for the ride minimap (view mode, zoom limits, progress route split). */
import { sampleAt, type RouteData } from './route';

export type MiniMapView = 'route' | 'follow';

export const MINI_ZOOM_MIN = 8;
export const MINI_ZOOM_MAX = 21;
export const MINI_ZOOM_STEP = 0.5;
export const MINI_ROUTE_OFFSET_MIN = -2;
export const MINI_ROUTE_OFFSET_MAX = 4;

export function normalizeMiniView(v: unknown): MiniMapView {
  return v === 'follow' ? 'follow' : 'route';
}

export function clampMiniZoom(z: number, fallback = 15.2): number {
  const n = typeof z === 'number' && Number.isFinite(z) ? z : fallback;
  return Math.max(MINI_ZOOM_MIN, Math.min(MINI_ZOOM_MAX, Math.round(n * 100) / 100));
}

export function clampMiniRouteOffset(v: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 0;
  return Math.max(MINI_ROUTE_OFFSET_MIN, Math.min(MINI_ROUTE_OFFSET_MAX, Math.round(n * 100) / 100));
}

export function stepMiniZoom(current: number, delta: number, fallback = 15.2): number {
  const base = clampMiniZoom(current, fallback);
  const d = typeof delta === 'number' && Number.isFinite(delta) ? delta : 0;
  return clampMiniZoom(base + d, fallback);
}

/** Actual camera zoom for the current view mode (route overview fits the route then adds offset). */
export function miniViewZoom(
  view: MiniMapView,
  followZoom: number,
  fitZoom: number,
  routeOffset: number,
): number {
  if (view === 'follow') return clampMiniZoom(followZoom);
  const base = clampMiniZoom(fitZoom);
  return clampMiniZoom(base + clampMiniRouteOffset(routeOffset), base);
}

export interface SplitRoute {
  /** Route coordinates from the start to the current position s. */
  done: [number, number][];
  /** Route coordinates from the current position s to the goal. */
  remaining: [number, number][];
}

/** Split route coordinates at distance s (interpolating the exact current point). */
export function splitRouteAt(route: RouteData, s: number): SplitRoute {
  const pts = route.points;
  const coords = (): [number, number][] => pts.map((p) => [p.lon, p.lat]);
  const raw = Number.isFinite(s) ? s : 0;
  const d = Math.max(0, Math.min(route.total, raw));
  if (d <= 0) return { done: [], remaining: coords() };
  if (d >= route.total) return { done: coords(), remaining: [] };
  const done: [number, number][] = [];
  let i = 0;
  for (; i < pts.length && route.cum[i] <= d; i++) {
    done.push([pts[i].lon, pts[i].lat]);
  }
  const cur = sampleAt(route, d);
  const curCoord: [number, number] = [cur.lon, cur.lat];
  const lastDone = done[done.length - 1];
  if (!lastDone || lastDone[0] !== curCoord[0] || lastDone[1] !== curCoord[1]) {
    done.push(curCoord);
  }
  const remaining: [number, number][] = [curCoord];
  for (; i < pts.length; i++) {
    remaining.push([pts[i].lon, pts[i].lat]);
  }
  return { done, remaining };
}
