import { ROUTING } from './config';
import {
  buildRoute,
  hasStartUturn,
  haversine,
  type LonLat,
  type RouteData,
  type TrackPoint,
} from './route';

export class RoutingError extends Error {}

function parseElevation(coords: unknown): TrackPoint[] {
  if (!Array.isArray(coords)) throw new RoutingError('ルート座標がありません');
  const points: TrackPoint[] = [];
  for (const c of coords) {
    if (!Array.isArray(c) || c.length < 2) continue;
    const lon = Number(c[0]);
    const lat = Number(c[1]);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    const ele = Number.isFinite(Number(c[2])) ? Number(c[2]) : 0;
    points.push({ lon, lat, ele });
  }
  if (points.length < 2) throw new RoutingError('ルートの点が足りません');
  return points;
}

export async function fetchBrouterRoute(start: LonLat, end: LonLat): Promise<RouteData> {
  const lonlats = `${start.lon.toFixed(6)},${start.lat.toFixed(6)}|${end.lon.toFixed(6)},${end.lat.toFixed(6)}`;
  const url =
    `${ROUTING.brouterUrl}?lonlats=${lonlats}&profile=${ROUTING.profile}` +
    `&alternativeidx=0&format=geojson`;
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new RoutingError('BRouter に接続できません');
  }
  if (!res.ok) throw new RoutingError(`BRouter HTTP ${res.status}`);
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new RoutingError('BRouter の応答を解釈できません');
  }
  const feature = (json as { features?: Array<{ geometry?: { coordinates?: unknown }; properties?: Record<string, unknown> }> }).features?.[0];
  if (!feature?.geometry) throw new RoutingError('BRouter からルートが返りませんでした');
  const points = parseElevation(feature.geometry.coordinates);
  const route = buildRoute(points, 'brouter', 'BRouter ルート');
  const ascend = Number(feature.properties?.['filtered ascend']);
  if (Number.isFinite(ascend)) route.ascent = Math.round(ascend);
  return route;
}

/** Last-resort route: a straight line (no elevation, no roads). */
export function straightRoute(start: LonLat, end: LonLat): RouteData {
  const points: TrackPoint[] = [];
  const n = 64;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    points.push({
      lon: start.lon + (end.lon - start.lon) * t,
      lat: start.lat + (end.lat - start.lat) * t,
      ele: 0,
    });
  }
  return buildRoute(points, 'fallback', '簡易コース（直線・坂なし）');
}

export interface RouteResult {
  route: RouteData;
  warning?: string;
  /** Set when the start point was nudged so the route does not begin with a U-turn. */
  adjustedStart?: LonLat;
}

/** Points along the U-turn route (near where it rejoins the start) to retry as the start. */
function startUturnCandidates(points: TrackPoint[]): TrackPoint[] {
  const start = points[0];
  let travelled = 0;
  let wentAway = false;
  let bestIdx = -1;
  let bestDist = Infinity;
  const cum: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    travelled += haversine(points[i - 1].lon, points[i - 1].lat, points[i].lon, points[i].lat);
    cum.push(travelled);
    if (travelled > 300) break;
    const dStart = haversine(start.lon, start.lat, points[i].lon, points[i].lat);
    if (dStart > 35) wentAway = true;
    if (wentAway && dStart < bestDist) {
      bestDist = dStart;
      bestIdx = i;
    }
  }
  if (bestIdx < 0 || bestDist > 40) return [];
  const out: TrackPoint[] = [];
  const base = cum[bestIdx];
  for (const extra of [0, 10, 22]) {
    let idx = bestIdx;
    while (idx < points.length - 1 && cum[idx] < base + extra) idx++;
    const p = points[idx];
    if (!out.some((q) => q.lon === p.lon && q.lat === p.lat)) out.push(p);
  }
  return out;
}

async function tryAdjustStart(
  start: LonLat,
  end: LonLat,
  original: RouteData,
): Promise<RouteResult | null> {
  for (const cand of startUturnCandidates(original.points)) {
    try {
      const route = await fetchBrouterRoute(cand, end);
      if (hasStartUturn(route.points)) continue;
      if (route.total > original.total * 1.15 + 50) continue;
      const adjustedStart: LonLat = { lon: route.points[0].lon, lat: route.points[0].lat };
      const moved = haversine(start.lon, start.lat, adjustedStart.lon, adjustedStart.lat);
      return {
        route,
        adjustedStart,
        warning: `始点がUターンしない位置へ自動調整されました（約${Math.round(moved)}m移動）`,
      };
    } catch {
      /* try the next candidate */
    }
  }
  return null;
}

export async function routeBetween(start: LonLat, end: LonLat): Promise<RouteResult> {
  let first: RouteData;
  try {
    first = await fetchBrouterRoute(start, end);
  } catch (e) {
    const reason = e instanceof Error ? e.message : 'ルート生成に失敗しました';
    return {
      route: straightRoute(start, end),
      warning: `${reason}。直線の簡易コースを表示しています（坂なし）`,
    };
  }
  if (hasStartUturn(first.points)) {
    const fixed = await tryAdjustStart(start, end, first);
    if (fixed) return fixed;
  }
  return { route: first };
}

interface SeedFeature {
  properties?: { name?: string; ascent?: number; trackLength?: number };
  geometry?: { coordinates?: unknown };
}

export async function loadSeedRoute(): Promise<RouteData> {
  const res = await fetch(ROUTING.seedUrl);
  if (!res.ok) throw new RoutingError(`サンプルコースを読み込めません (${res.status})`);
  const json = (await res.json()) as SeedFeature & { features?: SeedFeature[] };
  const feature: SeedFeature = json.features?.[0] ?? json;
  const points = parseElevation(feature.geometry?.coordinates);
  const route = buildRoute(points, 'seed', feature.properties?.name ?? 'サンプルコース');
  const ascend = Number(feature.properties?.ascent);
  if (Number.isFinite(ascend)) route.ascent = ascend;
  return route;
}
