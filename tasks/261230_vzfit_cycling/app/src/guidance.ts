import { bearingDeg, haversine, sampleAt, type RouteData } from './route';

export type CueKind =
  | 'left'
  | 'right'
  | 'slight-left'
  | 'slight-right'
  | 'sharp-left'
  | 'sharp-right';

export interface RouteCue {
  /** Distance along the route to the turn (meters). */
  s: number;
  /** Signed heading change in degrees: positive = right, negative = left. */
  deltaDeg: number;
  kind: CueKind;
}

export interface ActiveCue {
  index: number;
  cue: RouteCue;
  distanceM: number;
}

const SCAN_STEP_M = 2;
/** Short window so smooth curves (e.g. R30) do not register as intersections. */
const WINDOW_M = 8;
const TURN_THRESHOLD_DEG = 40;
const SHARP_DEG = 140;
const SLIGHT_DEG = 55;
const MIN_CUE_S = 25;
const END_MARGIN_M = 20;
const GROUP_GAP_M = 4;
const MERGE_CUE_M = 12;
/** A turn stays "current" for this many meters after its center so the banner does not flicker. */
const POST_PASS_M = 4;

/** How far ahead the intersection guide starts showing. */
export const CUE_LOOKAHEAD_M = 250;
/** Show "まもなくゴール" when the remaining distance is within this. */
export const GOAL_NOTICE_M = 120;

/** Normalize an angle difference to (-180, 180]. */
export function normalizeDeg(delta: number): number {
  let d = (((delta + 180) % 360) + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

const COMPASS_16 = [
  '北',
  '北北東',
  '北東',
  '東北東',
  '東',
  '東南東',
  '南東',
  '南南東',
  '南',
  '南南西',
  '南西',
  '西南西',
  '西',
  '西北西',
  '北西',
  '北北西',
] as const;

/** 16-point Japanese compass label for a bearing in degrees clockwise from north. */
export function compassLabel(deg: number): string {
  const norm = ((deg % 360) + 360) % 360;
  return COMPASS_16[Math.round(norm / 22.5) % 16];
}

export function classifyTurn(deltaDeg: number): CueKind | null {
  const abs = Math.abs(deltaDeg);
  if (abs < TURN_THRESHOLD_DEG) return null;
  const side = deltaDeg > 0 ? 'right' : 'left';
  if (abs >= SHARP_DEG) return `sharp-${side}`;
  if (abs < SLIGHT_DEG) return `slight-${side}`;
  return side;
}

function segmentHeading(route: RouteData, fromS: number, toS: number): number | null {
  const a = sampleAt(route, Math.max(0, Math.min(route.total, fromS)));
  const b = sampleAt(route, Math.max(0, Math.min(route.total, toS)));
  if (haversine(a.lon, a.lat, b.lon, b.lat) < 0.5) return null;
  return bearingDeg(a.lon, a.lat, b.lon, b.lat);
}

/**
 * Derive turn cues from the route geometry so scenarios, BRouter routes and history
 * entries all get the same guidance without extra data. Turns under ~40 degrees
 * (gentle bends) are ignored; nearby changes are merged into one maneuver.
 */
export function buildRouteCues(route: RouteData): RouteCue[] {
  const total = route.total;
  if (total < MIN_CUE_S + END_MARGIN_M + WINDOW_M * 2) return [];
  interface Candidate {
    s: number;
    delta: number;
  }
  const candidates: Candidate[] = [];
  const start = WINDOW_M;
  const end = total - WINDOW_M;
  for (let s = start; s <= end; s += SCAN_STEP_M) {
    const hIn = segmentHeading(route, s - WINDOW_M, s);
    const hOut = segmentHeading(route, s, s + WINDOW_M);
    if (hIn === null || hOut === null) continue;
    const delta = normalizeDeg(hOut - hIn);
    if (Math.abs(delta) >= TURN_THRESHOLD_DEG) candidates.push({ s, delta });
  }
  // Group contiguous angles into one maneuver and keep its strongest sample.
  const grouped: Candidate[] = [];
  let groupEnd = -1;
  let groupBest: Candidate | null = null;
  const flush = () => {
    if (groupBest) grouped.push(groupBest);
    groupBest = null;
    groupEnd = -1;
  };
  for (const c of candidates) {
    if (groupBest && c.s - groupEnd <= GROUP_GAP_M) {
      groupEnd = c.s;
      if (Math.abs(c.delta) > Math.abs(groupBest.delta)) groupBest = c;
    } else {
      flush();
      groupEnd = c.s;
      groupBest = c;
    }
  }
  flush();

  const cues: RouteCue[] = [];
  for (const c of grouped) {
    if (c.s < MIN_CUE_S || total - c.s < END_MARGIN_M) continue;
    const kind = classifyTurn(c.delta);
    if (!kind) continue;
    const cue: RouteCue = { s: c.s, deltaDeg: Math.round(c.delta), kind };
    const prev = cues[cues.length - 1];
    // Only collapse same-direction duplicates; consecutive opposite turns (staircase
    // intersections) must both be announced. A single corner is already one group.
    if (prev && cue.s - prev.s < MERGE_CUE_M && Math.sign(cue.deltaDeg) === Math.sign(prev.deltaDeg)) {
      if (Math.abs(cue.deltaDeg) > Math.abs(prev.deltaDeg)) cues[cues.length - 1] = cue;
    } else {
      cues.push(cue);
    }
  }
  return cues;
}

/** The next turn within lookaheadM, or null when none is close / all have been passed. */
export function activeCue(
  cues: RouteCue[],
  s: number,
  lookaheadM: number = CUE_LOOKAHEAD_M,
): ActiveCue | null {
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    if (cue.s < s - POST_PASS_M) continue;
    const distanceM = Math.max(0, cue.s - s);
    if (distanceM > lookaheadM) return null;
    return { index: i, cue, distanceM };
  }
  return null;
}

export function cueInstruction(kind: CueKind): string {
  switch (kind) {
    case 'left':
      return '左折';
    case 'right':
      return '右折';
    case 'slight-left':
      return '斜め左';
    case 'slight-right':
      return '斜め右';
    case 'sharp-left':
      return '急な左折';
    case 'sharp-right':
      return '急な右折';
  }
}

/** "まもなく" under 20m, then 10m steps under 100m and 50m steps beyond. */
export function formatCueDistance(distM: number): string {
  if (distM < 20) return 'まもなく';
  const rounded =
    distM >= 100 ? Math.round(distM / 50) * 50 : Math.max(10, Math.round(distM / 10) * 10);
  return `${rounded}m先`;
}

export function cueSide(kind: CueKind): 'left' | 'right' {
  return kind.endsWith('left') ? 'left' : 'right';
}

/** Name of the road to show as "turn onto": only when it differs from the road before the turn. */
export function turnOntoRoad(beforeRoad: string | null, afterRoad: string | null): string | null {
  return afterRoad && afterRoad !== beforeRoad ? afterRoad : null;
}
