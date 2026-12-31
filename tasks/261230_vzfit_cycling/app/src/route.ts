import { MODEL } from './config';

export interface TrackPoint {
  lon: number;
  lat: number;
  ele: number;
}

export type RouteSource = 'brouter' | 'seed' | 'scenario' | 'fallback';

export interface RouteData {
  name: string;
  source: RouteSource;
  points: TrackPoint[];
  /** cumulative distance in meters, same length as points */
  cum: number[];
  total: number;
  ascent: number;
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
  const cum: number[] = [0];
  let ascent = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    cum.push(cum[i - 1] + haversine(a.lon, a.lat, b.lon, b.lat));
    ascent += Math.max(0, b.ele - a.ele);
  }
  const total = cum[cum.length - 1];
  if (total < 1) throw new Error('ルートの距離がゼロです');
  return { name, source, points, cum, total, ascent };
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

const LOOP_REVISIT_M = 15;
const START_LOOP_MIN_M = 60;
const END_LOOP_MIN_M = 60;
const END_TOUCH_MIN_PROGRESS_M = 30;
const LOOP_REMAIN_MIN_M = 30;

export interface LoopTrimResult {
  route: RouteData;
  /** Distance removed from the start because the route returned to the start point. */
  startLoopM: number;
  /** Distance removed from the end because the route reached the goal, left, and came back. */
  endLoopM: number;
}

/**
 * Remove "touch and come back" loops at the endpoints:
 *  - a prefix that leaves the start and later comes back within LOOP_REVISIT_M of it,
 *  - a tail after an early pass within LOOP_REVISIT_M of the goal (the route leaves and returns).
 * Typical BRouter artifacts when a one-way street or blocked turn forces a loop back to the clicked point.
 */
export function trimEndpointLoops(route: RouteData): LoopTrimResult {
  let points = route.points;
  let cum = route.cum;
  let total = route.total;
  let startLoopM = 0;
  let endLoopM = 0;

  // Start-return loop: earliest later point that is back at the start.
  const start = points[0];
  for (let i = 1; i < points.length; i++) {
    if (cum[i] < START_LOOP_MIN_M) continue;
    if (total - cum[i] < LOOP_REMAIN_MIN_M) break;
    if (haversine(start.lon, start.lat, points[i].lon, points[i].lat) <= LOOP_REVISIT_M) {
      startLoopM = cum[i];
      points = points.slice(i);
      break;
    }
  }
  if (startLoopM > 0) {
    // Recompute progress on the trimmed points.
    cum = [0];
    for (let i = 1; i < points.length; i++) {
      cum.push(
        cum[i - 1] + haversine(points[i - 1].lon, points[i - 1].lat, points[i].lon, points[i].lat),
      );
    }
    total = cum[cum.length - 1];
  }

  // Early destination touch: first pass near the goal that still has a long tail after it.
  if (points.length >= 3 && total > END_TOUCH_MIN_PROGRESS_M + END_LOOP_MIN_M) {
    const goal = points[points.length - 1];
    for (let i = 1; i < points.length - 1; i++) {
      if (cum[i] < END_TOUCH_MIN_PROGRESS_M) continue;
      const remain = total - cum[i];
      if (remain < END_LOOP_MIN_M) break;
      if (haversine(goal.lon, goal.lat, points[i].lon, points[i].lat) <= LOOP_REVISIT_M) {
        endLoopM = remain;
        points = points.slice(0, i + 1);
        break;
      }
    }
  }

  if (startLoopM === 0 && endLoopM === 0) {
    return { route, startLoopM: 0, endLoopM: 0 };
  }
  const trimmed = buildRoute(points, route.source, route.name);
  return { route: trimmed, startLoopM, endLoopM };
}

export function routeHasElevation(route: RouteData): boolean {
  return route.source !== 'fallback' && route.points.some((p) => p.ele !== 0);
}
