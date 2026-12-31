import { ROUTING } from './config';
import {
  analyzeStartUturn,
  buildRoute,
  hasStartUturn,
  haversine,
  removeTouchAndReturnLoops,
  type LonLat,
  type RouteData,
  type TrackPoint,
} from './route';

export class RoutingError extends Error {}

const FETCH_TIMEOUT_MS = 20000;
const MIN_ROUTE_DISTANCE_M = 5;

function isAbortError(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'AbortError';
}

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

/**
 * Fetch + handler (including reading the response body) with an overall timeout and optional
 * caller abort signal. The timer and abort listener stay active until the handler finishes.
 */
async function fetchJsonWithTimeout<T>(
  url: string,
  handler: (res: Response) => Promise<T>,
  signal?: AbortSignal,
  timeoutMs = FETCH_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(
    () => controller.abort(new DOMException('timeout', 'TimeoutError')),
    timeoutMs,
  );
  try {
    const res = await fetch(url, { signal: controller.signal });
    return await handler(res);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function fetchBrouterRoute(
  start: LonLat,
  end: LonLat,
  signal?: AbortSignal,
): Promise<RouteData> {
  // Keep commas and '|' literal: BRouter's HTTP API expects the raw lonlat list.
  const lonlats =
    `${start.lon.toFixed(6)},${start.lat.toFixed(6)}|` +
    `${end.lon.toFixed(6)},${end.lat.toFixed(6)}`;
  const url =
    `${ROUTING.brouterUrl}?lonlats=${lonlats}` +
    `&profile=${ROUTING.profile}&alternativeidx=0&format=geojson`;
  let json: unknown;
  try {
    json = await fetchJsonWithTimeout(
      url,
      async (res) => {
        if (!res.ok) throw new RoutingError(`BRouter HTTP ${res.status}`);
        try {
          return (await res.json()) as unknown;
        } catch {
          throw new RoutingError('BRouter の応答を解釈できません');
        }
      },
      signal,
    );
  } catch (e) {
    if (isAbortError(e)) throw e;
    if (e instanceof RoutingError) throw e;
    if (e instanceof DOMException && e.name === 'TimeoutError') {
      throw new RoutingError('BRouter が応答しません（タイムアウト）');
    }
    throw new RoutingError('BRouter に接続できません');
  }
  const payload = json as {
    features?: Array<{ geometry?: { coordinates?: unknown }; properties?: Record<string, unknown> }>;
  };
  const feature = payload.features?.[0];
  if (!feature?.geometry) throw new RoutingError('BRouter からルートが返りませんでした');
  const points = parseElevation(feature.geometry.coordinates);
  const route = buildRoute(points, 'brouter', 'BRouter ルート');
  const ascend = Number(feature.properties?.['filtered ascend']);
  if (Number.isFinite(ascend)) route.ascent = Math.round(ascend);
  return route;
}

async function fetchOsrmRoute(start: LonLat, end: LonLat, signal?: AbortSignal): Promise<RouteData> {
  const coords =
    `${start.lon.toFixed(6)},${start.lat.toFixed(6)};` + `${end.lon.toFixed(6)},${end.lat.toFixed(6)}`;
  const url =
    `${ROUTING.osrmBikeUrl}/${coords}` +
    '?overview=full&geometries=geojson&alternatives=false&steps=false';
  let json: unknown;
  try {
    json = await fetchJsonWithTimeout(
      url,
      async (res) => {
        if (!res.ok) throw new RoutingError(`OSRM HTTP ${res.status}`);
        try {
          return (await res.json()) as unknown;
        } catch {
          throw new RoutingError('OSRM の応答を解釈できません');
        }
      },
      signal,
    );
  } catch (e) {
    if (isAbortError(e)) throw e;
    if (e instanceof RoutingError) throw e;
    if (e instanceof DOMException && e.name === 'TimeoutError') {
      throw new RoutingError('OSRM が応答しません（タイムアウト）');
    }
    throw new RoutingError('OSRM に接続できません');
  }
  const route = (
    json as {
      code?: string;
      routes?: Array<{ geometry?: { coordinates?: unknown }; distance?: number }>;
    }
  ).routes?.[0];
  if (!route?.geometry?.coordinates) throw new RoutingError('OSRM からルートが返りませんでした');
  const points = parseElevation(route.geometry.coordinates);
  return buildRoute(points, 'osrm', 'OSRM 自転車ルート');
}

/** Try BRouter first; when it is unavailable (403/429/timeout/5xx) fall back to FOSSGIS OSRM bike. */
async function fetchCyclingRoute(
  start: LonLat,
  end: LonLat,
  signal?: AbortSignal,
): Promise<RouteData> {
  try {
    return await fetchBrouterRoute(start, end, signal);
  } catch (e) {
    if (isAbortError(e)) throw e;
    const brouterErr = e instanceof Error ? e.message : 'BRouter に接続できません';
    try {
      return await fetchOsrmRoute(start, end, signal);
    } catch (e2) {
      if (isAbortError(e2)) throw e2;
      const osrmErr = e2 instanceof Error ? e2.message : 'OSRM に接続できません';
      throw new RoutingError(`${brouterErr}／${osrmErr}`);
    }
  }
}

/** Last-resort route: a straight line (no elevation, no roads). Requires distinct points. */
function straightRoute(start: LonLat, end: LonLat): RouteData {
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
  /** null when the request is invalid (e.g. start and end too close). */
  route: RouteData | null;
  warning?: string;
  error?: string;
  /** Set when the start point was nudged so the route does not begin with a U-turn. */
  adjustedStart?: LonLat;
}

/** Points along the U-turn route (near where it rejoins the start) to retry as the start. */
function startUturnCandidates(points: TrackPoint[]): TrackPoint[] {
  const analysis = analyzeStartUturn(points);
  if (!analysis.uturn || analysis.rejoinIndex < 0) return [];
  const cum: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(
      cum[i - 1] + haversine(points[i - 1].lon, points[i - 1].lat, points[i].lon, points[i].lat),
    );
  }
  const out: TrackPoint[] = [];
  const base = cum[analysis.rejoinIndex];
  for (const extra of [0, 10, 22]) {
    let idx = analysis.rejoinIndex;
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
  signal?: AbortSignal,
): Promise<RouteResult | null> {
  for (const cand of startUturnCandidates(original.points)) {
    try {
      const route = await fetchCyclingRoute(cand, end, signal);
      if (hasStartUturn(route.points)) continue;
      if (route.total > original.total * 1.15 + 50) continue;
      const adjustedStart: LonLat = { lon: route.points[0].lon, lat: route.points[0].lat };
      const moved = haversine(start.lon, start.lat, adjustedStart.lon, adjustedStart.lat);
      return {
        route,
        adjustedStart,
        warning: `始点がUターンしない位置へ自動調整されました（約${Math.round(moved)}m移動）`,
      };
    } catch (e) {
      if (isAbortError(e)) throw e;
      /* try the next candidate */
    }
  }
  return null;
}

function formatLoopDistance(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(1)}km` : `${Math.round(m)}m`;
}

/** Remove touch-and-return loops anywhere on the route and describe what was removed. */
function applyEndpointTrim(route: RouteData): { route: RouteData; warning?: string } {
  const trimmed = removeTouchAndReturnLoops(route);
  if (trimmed.loops === 0) return { route };
  const where = trimmed.loops === 1 ? '1か所' : `${trimmed.loops}か所`;
  return {
    route: trimmed.route,
    warning: `行って戻るループ（${where}・約${formatLoopDistance(trimmed.removedM)}）を除いて表示しています`,
  };
}

export async function routeBetween(
  start: LonLat,
  end: LonLat,
  signal?: AbortSignal,
): Promise<RouteResult> {
  if (haversine(start.lon, start.lat, end.lon, end.lat) < MIN_ROUTE_DISTANCE_M) {
    return { route: null, error: '始点と終点が近すぎます（5m以上離して指定してください）' };
  }
  let first: RouteData;
  try {
    first = await fetchCyclingRoute(start, end, signal);
  } catch (e) {
    if (isAbortError(e)) throw e;
    const reason = e instanceof Error ? e.message : 'ルート生成に失敗しました';
    return {
      route: straightRoute(start, end),
      warning: `${reason}。直線の簡易コースを表示しています（坂なし）`,
    };
  }
  // BRouter can leave the road and loop back (one-way/turn detours). Strip such loops first.
  const trimmedFirst = applyEndpointTrim(first);
  first = trimmedFirst.route;
  const fallbackNote =
    first.source === 'osrm'
      ? 'BRouterの代わりにOSRMの自転車ルートを表示しています（標高データなし）'
      : undefined;
  const trimWarning = [fallbackNote, trimmedFirst.warning].filter(Boolean).join(' / ') || undefined;

  if (hasStartUturn(first.points)) {
    const fixed = await tryAdjustStart(start, end, first, signal);
    if (fixed && fixed.route) {
      const trimmedFixed = applyEndpointTrim(fixed.route);
      const fixedNote =
        fixed.route.source === 'osrm'
          ? 'BRouterの代わりにOSRMの自転車ルートを表示しています（標高データなし）'
          : undefined;
      const warnings = [trimWarning, fixedNote, trimmedFixed.warning, fixed.warning].filter(
        (w): w is string => Boolean(w),
      );
      return {
        ...fixed,
        route: trimmedFixed.route,
        warning: warnings.length > 0 ? warnings.join(' / ') : undefined,
      };
    }
    const warning = [trimWarning, '始点がUターン気味です（自動調整できませんでした）']
      .filter(Boolean)
      .join(' / ');
    return { route: first, warning };
  }
  return trimWarning ? { route: first, warning: trimWarning } : { route: first };
}

interface SeedFeature {
  properties?: { name?: string; ascent?: number; trackLength?: number };
  geometry?: { coordinates?: unknown };
}

export async function loadStaticRoute(
  url: string,
  source: 'scenario' | 'seed',
  signal?: AbortSignal,
): Promise<RouteData> {
  let json: SeedFeature & { features?: SeedFeature[] };
  try {
    json = await fetchJsonWithTimeout(
      url,
      async (res) => {
        if (!res.ok) throw new RoutingError(`コースを読み込めません (${res.status})`);
        return (await res.json()) as SeedFeature & { features?: SeedFeature[] };
      },
      signal,
    );
  } catch (e) {
    if (isAbortError(e)) throw e;
    if (e instanceof RoutingError) throw e;
    if (e instanceof DOMException && e.name === 'TimeoutError') {
      throw new RoutingError('コースの読み込みがタイムアウトしました');
    }
    throw new RoutingError('コースを読み込めません');
  }
  const feature: SeedFeature = json.features?.[0] ?? json;
  const points = parseElevation(feature.geometry?.coordinates);
  const route = buildRoute(points, source, feature.properties?.name ?? 'シナリオコース');
  const ascend = Number(feature.properties?.ascent);
  if (Number.isFinite(ascend)) route.ascent = ascend;
  // Safety net for older baked/hand-edited routes: never show touch-and-return loops.
  const trimmed = removeTouchAndReturnLoops(route);
  return trimmed.loops > 0 ? trimmed.route : route;
}
