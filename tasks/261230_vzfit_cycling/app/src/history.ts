import { buildRoute, removeTouchAndReturnLoops, type LonLat, type RouteData, type RouteSource, type TrackPoint } from './route';
import { haversine } from './route';

export interface HistoryEntry {
  id: string;
  savedAt: number;
  start: LonLat;
  end: LonLat;
  name: string;
  source: RouteSource;
  ascent: number;
  points: TrackPoint[];
  /** Intentional round-trip loop: do not trim the start/end loop on restore. */
  roundTrip?: boolean;
}

export interface HistoryInput {
  route: RouteData;
  start: LonLat;
  end: LonLat;
}

export const MAX_HISTORY = 10;
export const HISTORY_MAX_POINTS = 30000;
const MAX_NAME_LENGTH = 200;
const MAX_ELE_M = 10000;
const MAX_ASCENT_M = 1_000_000;
const KEY = 'vzfit.history.v1';

function pointClose(a: LonLat, b: LonLat): boolean {
  return Math.abs(a.lon - b.lon) < 0.0001 && Math.abs(a.lat - b.lat) < 0.0001;
}

export function toHistoryEntry(input: HistoryInput, now = Date.now()): HistoryEntry {
  const { route, start, end } = input;
  if (route.openEnded || route.source === 'free') {
    throw new Error('フリー走行は履歴に保存できません');
  }
  if (route.points.length > HISTORY_MAX_POINTS) {
    throw new Error('履歴に保存できる点数を超えています');
  }
  return {
    id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    savedAt: now,
    start: { lon: start.lon, lat: start.lat },
    end: { lon: end.lon, lat: end.lat },
    name: route.name.slice(0, MAX_NAME_LENGTH),
    source: route.source,
    ascent: Math.max(0, Math.min(MAX_ASCENT_M, route.ascent)),
    ...(route.roundTrip ? { roundTrip: true } : {}),
    points: route.points.map((p) => ({
      lon: Number(p.lon.toFixed(6)),
      lat: Number(p.lat.toFixed(6)),
      ele: Number(Math.max(-MAX_ELE_M, Math.min(MAX_ELE_M, p.ele)).toFixed(2)),
    })),
  };
}

/** Add the route to the front, dedupe by start/end, cap at MAX_HISTORY. */
export function upsertHistory(
  list: HistoryEntry[],
  input: HistoryInput,
  now = Date.now(),
): HistoryEntry[] {
  const entry = toHistoryEntry(input, now);
  const rest = list.filter(
    (e) => !(pointClose(e.start, entry.start) && pointClose(e.end, entry.end)),
  );
  return [entry, ...rest].slice(0, MAX_HISTORY);
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isLonLat(v: unknown): v is LonLat {
  if (!v || typeof v !== 'object') return false;
  const p = v as LonLat;
  return (
    isNum(p.lon) &&
    isNum(p.lat) &&
    p.lon >= -180 &&
    p.lon <= 180 &&
    p.lat >= -90 &&
    p.lat <= 90
  );
}

function isRouteSource(v: unknown): v is RouteSource {
  return (
    v === 'valhalla' ||
    v === 'brouter' ||
    v === 'osrm' ||
    v === 'seed' ||
    v === 'scenario' ||
    v === 'fallback' ||
    v === 'free'
  );
}

export function parseHistory(raw: string | null): HistoryEntry[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: HistoryEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const e = item as Partial<HistoryEntry>;
      if (
        typeof e.id !== 'string' ||
        !isNum(e.savedAt) ||
        !isLonLat(e.start) ||
        !isLonLat(e.end) ||
        typeof e.name !== 'string' ||
        !isRouteSource(e.source) ||
        !isNum(e.ascent) ||
        e.ascent < 0 ||
        e.ascent > MAX_ASCENT_M ||
        !Array.isArray(e.points) ||
        e.points.length > HISTORY_MAX_POINTS
      ) {
        continue;
      }
      const points: TrackPoint[] = [];
      for (const rawPoint of e.points) {
        if (!rawPoint || typeof rawPoint !== 'object') continue;
        const p = rawPoint as Partial<TrackPoint>;
        if (!isNum(p.lon) || !isNum(p.lat)) continue;
        if (p.lon < -180 || p.lon > 180 || p.lat < -90 || p.lat > 90) continue;
        const ele = isNum(p.ele) ? Math.max(-MAX_ELE_M, Math.min(MAX_ELE_M, p.ele)) : 0;
        points.push({ lon: p.lon, lat: p.lat, ele });
      }
      if (points.length < 2) continue;
      out.push({
        id: e.id,
        savedAt: e.savedAt,
        start: { lon: e.start.lon, lat: e.start.lat },
        end: { lon: e.end.lon, lat: e.end.lat },
        name: e.name.slice(0, MAX_NAME_LENGTH),
        source: e.source,
        ascent: e.ascent,
        ...(e.roundTrip === true ? { roundTrip: true } : {}),
        points,
      });
    }
    return out.slice(0, MAX_HISTORY);
  } catch {
    return [];
  }
}

export function entryToRoute(entry: HistoryEntry): RouteData {
  const route = buildRoute(entry.points, entry.source, entry.name);
  route.ascent = entry.ascent;
  if (entry.roundTrip) {
    route.roundTrip = true;
    return route;
  }
  const trimmed = removeTouchAndReturnLoops(route);
  return trimmed.loops > 0 ? trimmed.route : route;
}

export function historyDistanceM(entry: HistoryEntry): number {
  let total = 0;
  for (let i = 1; i < entry.points.length; i++) {
    total += haversine(
      entry.points[i - 1].lon,
      entry.points[i - 1].lat,
      entry.points[i].lon,
      entry.points[i].lat,
    );
  }
  return total;
}

export function loadHistory(): HistoryEntry[] {
  try {
    return parseHistory(localStorage.getItem(KEY));
  } catch {
    return [];
  }
}

/**
 * Persist the history. On quota errors the oldest entries are dropped until it fits.
 * Returns the list actually stored, or null when nothing could be stored.
 */
export function saveHistory(list: HistoryEntry[]): HistoryEntry[] | null {
  let items = list.slice();
  for (;;) {
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
      return items;
    } catch {
      if (items.length === 0) return null;
      items = items.slice(0, items.length - 1);
    }
  }
}
