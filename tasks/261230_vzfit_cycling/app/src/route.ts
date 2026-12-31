import { MODEL } from './config';

export interface TrackPoint {
  lon: number;
  lat: number;
  ele: number;
}

export type RouteSource =
  | 'valhalla'
  | 'brouter'
  | 'osrm'
  | 'seed'
  | 'scenario'
  | 'fallback'
  | 'free';

export interface RouteData {
  name: string;
  source: RouteSource;
  points: TrackPoint[];
  /** cumulative distance in meters, same length as points */
  cum: number[];
  total: number;
  ascent: number;
  /** True for intentional round-trip loops (start === end; keep the loop intact). */
  roundTrip?: boolean;
  /** True when elevation was successfully fetched (even if every point is 0 m). */
  elevationFetched?: boolean;
  /** Free ride: the route grows; reaching the current end does not finish the ride. */
  openEnded?: boolean;
  /** Bumped when points/total are mutated in place so derived caches can invalidate. */
  revision?: number;
}

const EARTH_R = 6371008.8;
const RAD = Math.PI / 180;

export interface LonLat {
  lon: number;
  lat: number;
}

export function haversine(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dLat = (lat2 - lat1) * RAD;
  const dLon = (lon2 - lon1) * RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Compass bearing from point 1 to point 2, degrees clockwise from north. */
export function bearingDeg(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const p1 = lat1 * RAD;
  const p2 = lat2 * RAD;
  const dl = (lon2 - lon1) * RAD;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) / RAD) + 360) % 360;
}

export function buildRoute(
  points: TrackPoint[],
  source: RouteSource,
  name: string,
): RouteData {
  if (points.length < 2) throw new Error('ルートの点が足りません');
  for (const p of points) {
    if (
      !Number.isFinite(p.lon) ||
      !Number.isFinite(p.lat) ||
      !Number.isFinite(p.ele) ||
      p.lon < -180 ||
      p.lon > 180 ||
      p.lat < -90 ||
      p.lat > 90
    ) {
      throw new Error('ルートの座標が不正です');
    }
  }
  const cum: number[] = [0];
  let ascent = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const step = haversine(a.lon, a.lat, b.lon, b.lat);
    if (!Number.isFinite(step)) throw new Error('ルートの距離を計算できません');
    cum.push(cum[i - 1] + step);
    ascent += Math.max(0, b.ele - a.ele);
  }
  const total = cum[cum.length - 1];
  if (!Number.isFinite(total) || total < 1) throw new Error('ルートの距離がゼロです');
  if (!Number.isFinite(ascent)) throw new Error('標高差を計算できません');
  return { name, source, points, cum, total, ascent, revision: 0 };
}

function validatePoint(p: TrackPoint): void {
  if (
    !Number.isFinite(p.lon) ||
    !Number.isFinite(p.lat) ||
    !Number.isFinite(p.ele) ||
    p.lon < -180 ||
    p.lon > 180 ||
    p.lat < -90 ||
    p.lat > 90
  ) {
    throw new Error('ルートの座標が不正です');
  }
}

/**
 * Append points to an existing route in place (free ride). Cumulative distances continue from
 * the current tail; a duplicate seam point within 5 cm is ignored. Returns added distance.
 */
export function appendRoutePoints(route: RouteData, newPoints: TrackPoint[]): number {
  if (newPoints.length === 0) return 0;
  for (const p of newPoints) validatePoint(p);
  let start = 0;
  const tail = route.points[route.points.length - 1];
  if (!tail) throw new Error('ルートの点が足りません');
  if (haversine(tail.lon, tail.lat, newPoints[0].lon, newPoints[0].lat) < 0.05) start = 1;
  if (start >= newPoints.length) return 0;
  let prev = tail;
  let cumPrev = route.cum[route.cum.length - 1];
  if (!Number.isFinite(cumPrev)) cumPrev = route.total;
  const steps: Array<{ p: TrackPoint; cum: number; ascent: number; dist: number }> = [];
  let added = 0;
  let ascentAdded = 0;
  for (let i = start; i < newPoints.length; i++) {
    const p = newPoints[i];
    const dist = haversine(prev.lon, prev.lat, p.lon, p.lat);
    if (!Number.isFinite(dist)) throw new Error('ルートの距離を計算できません');
    cumPrev += dist;
    added += dist;
    ascentAdded += Math.max(0, p.ele - prev.ele);
    steps.push({ p, cum: cumPrev, ascent: ascentAdded, dist });
    prev = p;
  }
  for (const step of steps) {
    route.points.push(step.p);
    route.cum.push(step.cum);
  }
  route.total = cumPrev;
  route.ascent += ascentAdded;
  if (added > 0) route.revision = (route.revision ?? 0) + 1;
  return added;
}

/**
 * Truncate the route in place at distance s (used when replanning a free-ride branch ahead
 * of the rider). Points before s are untouched; cumulative distances stay absolute.
 */
export function truncateRouteAt(route: RouteData, s: number): void {
  const target = Math.max(0, Math.min(route.total, Number.isFinite(s) ? s : route.total));
  if (target >= route.total - 1e-9) return;
  let keep = 0;
  while (keep + 1 < route.points.length && route.cum[keep + 1] <= target + 1e-9) keep++;
  const points = route.points.slice(0, keep + 1);
  const cum = route.cum.slice(0, keep + 1);
  if (target > cum[cum.length - 1] + 1e-9) {
    points.push(sampleAt(route, target));
    cum.push(target);
  }
  if (points.length < 2) throw new Error('ルートの点が足りません');
  let ascent = 0;
  for (let i = 1; i < points.length; i++) {
    ascent += Math.max(0, points[i].ele - points[i - 1].ele);
  }
  route.points = points;
  route.cum = cum;
  route.total = target;
  route.ascent = ascent;
  route.revision = (route.revision ?? 0) + 1;
}

/**
 * Build a display-only RouteData for the slice [fromS, toS] of a (possibly growing) route.
 * The returned route's s starts at 0 relative to fromS.
 */
export function sliceRouteWindow(route: RouteData, fromS: number, toS: number): RouteData {
  const from = Math.max(0, Math.min(route.total, Number.isFinite(fromS) ? fromS : 0));
  const to = Math.max(from, Math.min(route.total, Number.isFinite(toS) ? toS : route.total));
  const points: TrackPoint[] = [sampleAt(route, from)];
  for (let i = 0; i < route.points.length; i++) {
    const cs = route.cum[i];
    if (cs > from + 0.05 && cs < to - 0.05) points.push({ ...route.points[i] });
  }
  if (to > from) points.push(sampleAt(route, to));
  if (points.length < 2) {
    // Window too short (e.g. parked start): keep a tiny valid route by sampling forward.
    const end = Math.min(route.total, from + 1);
    points.push(sampleAt(route, end));
  }
  const window = buildRoute(points, route.source, route.name);
  if (route.roundTrip) window.roundTrip = true;
  if (route.elevationFetched !== undefined) window.elevationFetched = route.elevationFetched;
  if (route.openEnded) window.openEnded = true;
  return window;
}

/** Interpolated position at distance s (meters) along the route. */
export function sampleAt(route: RouteData, s: number): TrackPoint {
  const total = route.total;
  const d = Math.max(0, Math.min(total, s));
  const cum = route.cum;
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= d) lo = mid;
    else hi = mid;
  }
  const a = route.points[lo];
  const b = route.points[hi];
  const span = cum[hi] - cum[lo];
  const t = span > 0 ? (d - cum[lo]) / span : 0;
  return {
    lon: a.lon + (b.lon - a.lon) * t,
    lat: a.lat + (b.lat - a.lat) * t,
    ele: a.ele + (b.ele - a.ele) * t,
  };
}

/** Smoothed heading at s, using a short look-ahead (or look-behind near the goal). */
export function headingAt(route: RouteData, s: number, lookaheadM = 8): number {
  let a = Math.max(0, Math.min(route.total, s));
  let b = a + lookaheadM;
  if (b > route.total) {
    b = route.total;
    a = Math.max(0, b - lookaheadM);
  }
  if (b - a < 0.5) return 0;
  const p = sampleAt(route, a);
  const q = sampleAt(route, b);
  if (p.lon === q.lon && p.lat === q.lat) return 0;
  return bearingDeg(p.lon, p.lat, q.lon, q.lat);
}

export interface RoutePoint extends TrackPoint {
  heading: number;
}

export function pointAt(route: RouteData, s: number): RoutePoint {
  const p = sampleAt(route, s);
  return { ...p, heading: headingAt(route, s) };
}

/** Ahead-looking average grade (rise / run), clamped. 0 when elevation is unknown. */
export function gradeAt(
  route: RouteData,
  s: number,
  windowM: number = MODEL.gradeWindowM,
  clamp: number = MODEL.gradeClamp,
  hasElevation = true,
): number {
  if (!hasElevation) return 0;
  const half = windowM / 2;
  const a = Math.max(0, Math.min(route.total, s - half));
  const b = Math.max(0, Math.min(route.total, s + half));
  const run = b - a;
  if (run < 1) return 0;
  const grade = (sampleAt(route, b).ele - sampleAt(route, a).ele) / run;
  return Math.max(-clamp, Math.min(clamp, grade));
}

export interface StartUturnAnalysis {
  uturn: boolean;
  /** Index of the closest approach back toward the start (valid when uturn is true). */
  rejoinIndex: number;
}

/**
 * Shared detector for a start U-turn: the path goes more than awayM from the start
 * and then comes back within returnM of it within maxTravelM.
 */
export function analyzeStartUturn(
  points: TrackPoint[],
  maxTravelM = 200,
  awayM = 35,
  returnM = 25,
): StartUturnAnalysis {
  if (points.length < 3) return { uturn: false, rejoinIndex: -1 };
  const start = points[0];
  let travelled = 0;
  let wentAway = false;
  let bestIdx = -1;
  let bestDist = Infinity;
  let prev = start;
  for (let i = 1; i < points.length; i++) {
    const cur = points[i];
    travelled += haversine(prev.lon, prev.lat, cur.lon, cur.lat);
    prev = cur;
    if (travelled > maxTravelM) break;
    const dStart = haversine(start.lon, start.lat, cur.lon, cur.lat);
    if (dStart > awayM) wentAway = true;
    if (wentAway && dStart < bestDist) {
      bestDist = dStart;
      bestIdx = i;
    }
  }
  const uturn = bestIdx >= 0 && bestDist < returnM;
  return { uturn, rejoinIndex: uturn ? bestIdx : -1 };
}

/**
 * True when the route leaves the start and comes back near it within the first ~200 m
 * (the kind of start U-turn BRouter sometimes produces when snapping the start point).
 */
export function hasStartUturn(points: TrackPoint[], maxTravelM = 200): boolean {
  return analyzeStartUturn(points, maxTravelM).uturn;
}

const LOOP_RADIUS_M = 15;
const MIN_LOOP_M = 30;
const MAX_LOOP_PASSES = 24;
// Spatial hash cell size (~33 m lat / ~36 m lon at Japan): a 3x3 neighborhood always covers
// the 15 m loop radius, turning the all-pairs scan into a near-linear pass.
const LOOP_CELL_LAT = 0.0003;
const LOOP_CELL_LON = 0.0004;

export interface LoopTrimResult {
  route: RouteData;
  /** Total path length removed by closed "go and come back" loops. */
  removedM: number;
  /** Number of loops removed. */
  loops: number;
}

function cumulativeDistances(points: TrackPoint[]): number[] {
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(
      cum[i - 1] + haversine(points[i - 1].lon, points[i - 1].lat, points[i].lon, points[i].lat),
    );
  }
  return cum;
}

/**
 * Remove any "touch and come back" loop along a route: a subpath that leaves a point,
 * makes a detour (>= MIN_LOOP_M) and returns within LOOP_RADIUS_M of that same point
 * (junctions, out-and-back spurs, block loops, start/goal revisits). The loop with the
 * longest detour is removed first, then the route is checked again until clean.
 * This is a display/routing heuristic for BRouter's one-way/turn-restriction detours:
 * the shortcut connects two points at most LOOP_RADIUS_M apart.
 */
export function removeTouchAndReturnLoops(route: RouteData): LoopTrimResult {
  let points = route.points;
  let removedM = 0;
  let loops = 0;
  for (let pass = 0; pass < MAX_LOOP_PASSES; pass++) {
    const n = points.length;
    if (n < 4) break;
    const cum = cumulativeDistances(points);
    const grid = new Map<string, number[]>();
    const cellKey = (p: TrackPoint): string =>
      `${Math.floor(p.lat / LOOP_CELL_LAT)}:${Math.floor(p.lon / LOOP_CELL_LON)}`;
    let bestI = -1;
    let bestJ = -1;
    let bestLen = 0;
    for (let j = 0; j < n; j++) {
      // Add point j-2 so only pairs with j >= i+2 are compared.
      if (j >= 2) {
        const i = j - 2;
        const key = cellKey(points[i]);
        const list = grid.get(key);
        if (list) list.push(i);
        else grid.set(key, [i]);
      }
      if (j < 2) continue;
      const pj = points[j];
      const cy = Math.floor(pj.lat / LOOP_CELL_LAT);
      const cx = Math.floor(pj.lon / LOOP_CELL_LON);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const list = grid.get(`${cy + dy}:${cx + dx}`);
          if (!list) continue;
          for (const i of list) {
            const loopLen = cum[j] - cum[i];
            if (loopLen < MIN_LOOP_M) continue;
            if (
              loopLen < bestLen ||
              (loopLen === bestLen && (bestI >= 0 && (i > bestI || (i === bestI && j >= bestJ))))
            ) {
              continue;
            }
            const pi = points[i];
            if (Math.abs(pj.lat - pi.lat) > 0.0002) continue;
            if (Math.abs(pj.lon - pi.lon) > 0.0003) continue;
            if (haversine(pi.lon, pi.lat, pj.lon, pj.lat) <= LOOP_RADIUS_M) {
              bestI = i;
              bestJ = j;
              bestLen = loopLen;
            }
          }
        }
      }
    }
    if (bestI < 0 || bestJ < 0) break;
    const nextPoints =
      bestJ === n - 1
        ? points.slice(0, bestI + 1)
        : points.slice(0, bestI + 1).concat(points.slice(bestJ));
    // Never collapse the whole route to a single point (e.g. an intentional round trip).
    if (nextPoints.length < 2) break;
    points = nextPoints;
    removedM += bestLen;
    loops++;
  }
  if (loops === 0) return { route, removedM: 0, loops: 0 };
  const trimmed = buildRoute(points, route.source, route.name);
  // Preserve baked route metadata (ascent from scenario JSON, roundTrip, elevation flags).
  trimmed.ascent = route.ascent;
  if (route.roundTrip) trimmed.roundTrip = true;
  if (route.elevationFetched !== undefined) trimmed.elevationFetched = route.elevationFetched;
  return { route: trimmed, removedM, loops };
}

export function routeHasElevation(route: RouteData): boolean {
  return route.source !== 'fallback' && route.points.some((p) => p.ele !== 0);
}
