import { ROUTING } from './config';
import {
  analyzeStartUturn,
  buildRoute,
  hasStartUturn,
  haversine,
  removeTouchAndReturnLoops,
  routeHasElevation,
  type LonLat,
  type RouteData,
  type TrackPoint,
} from './route';

export class RoutingError extends Error {}

const FETCH_TIMEOUT_MS = 10000;
/** Whole-route budget so routing (including fallbacks and U-turn retries) finishes within 10 s. */
export const ROUTE_TOTAL_BUDGET_MS = 9500;
const PROVIDER_BUDGET_MS = {
  valhalla: 4500,
  brouter: 2500,
  osrm: 2500,
} as const;
const MIN_ROUTE_DISTANCE_M = 5;
const HEIGHT_CHUNK_POINTS = 2000;

function errorName(e: unknown): string {
  return typeof e === 'object' && e !== null && 'name' in e
    ? String((e as { name?: unknown }).name)
    : '';
}

function isAbortError(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'AbortError';
}

/** Caller cancel (AbortController) must propagate; request timeouts stay fallback-able. */
function isCallerAbort(e: unknown, signal?: AbortSignal): boolean {
  return Boolean(signal?.aborted) || isAbortError(e);
}

function isTimeoutError(e: unknown): boolean {
  return errorName(e) === 'TimeoutError';
}

function parseElevation(coords: unknown): TrackPoint[] {
  if (!Array.isArray(coords)) throw new RoutingError('ルート座標がありません');
  const points: TrackPoint[] = [];
  for (const c of coords) {
    if (!Array.isArray(c) || c.length < 2) continue;
    const lon = Number(c[0]);
    const lat = Number(c[1]);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    if (lon < -180 || lon > 180 || lat < -90 || lat > 90) continue;
    const rawEle = Number(c[2]);
    const ele = Number.isFinite(rawEle) ? Math.max(-10000, Math.min(10000, rawEle)) : 0;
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
  init?: RequestInit,
): Promise<T> {
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  if (timeoutMs <= 0) {
    throw new DOMException('timeout', 'TimeoutError');
  }
  const timer = setTimeout(
    () => controller.abort(new DOMException('timeout', 'TimeoutError')),
    timeoutMs,
  );
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    return await handler(res);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/** Decode Valhalla's polyline6 shape into lon/lat points (precision 1e-6). */
export function decodePolyline6(shape: string): TrackPoint[] {
  const out: TrackPoint[] = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  const next = (): number | null => {
    if (index >= shape.length) return null;
    let result = 0;
    let shift = 0;
    let byte = 0;
    do {
      if (index >= shape.length) return null;
      byte = shape.charCodeAt(index++) - 63;
      if (byte < 0) return null;
      if (shift > 30) return null;
      result += (byte & 0x1f) * 2 ** shift;
      shift += 5;
    } while (byte >= 0x20);
    return result % 2 === 1 ? Math.floor(result / 2) * -1 - 1 : Math.floor(result / 2);
  };
  while (index < shape.length) {
    const dLat = next();
    if (dLat === null) break;
    const dLon = next();
    if (dLon === null) break;
    lat += dLat;
    lon += dLon;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) break;
    const latDeg = lat / 1e6;
    const lonDeg = lon / 1e6;
    if (latDeg < -90 || latDeg > 90 || lonDeg < -180 || lonDeg > 180) continue;
    out.push({ lon: lonDeg, lat: latDeg, ele: 0 });
  }
  return out;
}

async function fetchValhallaHeights(
  points: TrackPoint[],
  signal?: AbortSignal,
  deadline = Date.now() + FETCH_TIMEOUT_MS,
): Promise<number[] | null> {
  const heights: number[] = [];
  for (let start = 0; start < points.length; start += HEIGHT_CHUNK_POINTS) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const chunk = points.slice(start, start + HEIGHT_CHUNK_POINTS);
    const body = { shape: chunk.map((p) => ({ lat: p.lat, lon: p.lon })) };
    let json: unknown;
    try {
      json = await fetchJsonWithTimeout(
        ROUTING.valhallaHeightUrl,
        async (res) => {
          if (!res.ok) throw new RoutingError(`Valhalla height HTTP ${res.status}`);
          try {
            return (await res.json()) as unknown;
          } catch {
            throw new RoutingError('Valhalla の標高応答を解釈できません');
          }
        },
        signal,
        Math.min(FETCH_TIMEOUT_MS, remaining),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      );
    } catch (e) {
      if (isCallerAbort(e, signal)) throw e;
      // Keep elevation already fetched for earlier chunks.
      break;
    }
    const arr = (json as { height?: unknown }).height;
    if (!Array.isArray(arr) || arr.length !== chunk.length) break;
    for (const h of arr) heights.push(typeof h === 'number' && Number.isFinite(h) ? h : 0);
  }
  return heights.length > 0 ? heights : null;
}

/**
 * Preferred router: Valhalla bicycle with use_roads=0.9 / use_living_streets=0.1
 * (prefers wider through-roads and avoids narrow-alley zig-zags). Elevation comes from
 * Valhalla's height endpoint.
 */
export async function fetchValhallaRoute(
  start: LonLat,
  end: LonLat,
  signal?: AbortSignal,
  deadline = Date.now() + FETCH_TIMEOUT_MS,
): Promise<RouteData> {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new RoutingError('Valhalla が応答しません（タイムアウト）');
  const body = {
    locations: [
      { lat: start.lat, lon: start.lon },
      { lat: end.lat, lon: end.lon },
    ],
    costing: 'bicycle',
    costing_options: {
      bicycle: {
        use_roads: ROUTING.valhallaUseRoads,
        use_living_streets: ROUTING.valhallaUseLivingStreets,
      },
    },
    directions_options: { units: 'kilometers' },
  };
  let json: unknown;
  try {
    json = await fetchJsonWithTimeout(
      ROUTING.valhallaUrl,
      async (res) => {
        if (!res.ok) throw new RoutingError(`Valhalla HTTP ${res.status}`);
        try {
          return (await res.json()) as unknown;
        } catch {
          throw new RoutingError('Valhalla の応答を解釈できません');
        }
      },
      signal,
      Math.min(FETCH_TIMEOUT_MS, remaining),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
  } catch (e) {
    if (isCallerAbort(e, signal)) throw e;
    if (e instanceof RoutingError) throw e;
    if (isTimeoutError(e)) {
      throw new RoutingError('Valhalla が応答しません（タイムアウト）');
    }
    throw new RoutingError('Valhalla に接続できません');
  }
  const shape = (
    json as { trip?: { legs?: Array<{ shape?: unknown }> } }
  ).trip?.legs?.[0]?.shape;
  if (typeof shape !== 'string' || shape.length === 0) {
    throw new RoutingError('Valhalla からルートが返りませんでした');
  }
  let points = decodePolyline6(shape);
  if (points.length < 2) throw new RoutingError('Valhalla のルート座標が足りません');
  const heights = await fetchValhallaHeights(points, signal, deadline);
  if (heights) {
    points = points.map((p, i) => ({ ...p, ele: heights[i] ?? 0 }));
  }
  const route = buildRoute(points, 'valhalla', 'Valhalla 自転車ルート');
  route.elevationFetched = heights !== null;
  return route;
}

export async function fetchBrouterRoute(
  start: LonLat,
  end: LonLat,
  signal?: AbortSignal,
  deadline = Date.now() + FETCH_TIMEOUT_MS,
): Promise<RouteData> {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new RoutingError('BRouter が応答しません（タイムアウト）');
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
      Math.min(FETCH_TIMEOUT_MS, remaining),
    );
  } catch (e) {
    if (isCallerAbort(e, signal)) throw e;
    if (e instanceof RoutingError) throw e;
    if (isTimeoutError(e)) {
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

async function fetchOsrmRoute(
  start: LonLat,
  end: LonLat,
  signal?: AbortSignal,
  deadline = Date.now() + FETCH_TIMEOUT_MS,
): Promise<RouteData> {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new RoutingError('OSRM が応答しません（タイムアウト）');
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
      Math.min(FETCH_TIMEOUT_MS, remaining),
    );
  } catch (e) {
    if (isCallerAbort(e, signal)) throw e;
    if (e instanceof RoutingError) throw e;
    if (isTimeoutError(e)) {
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

/** Try Valhalla first; fall back to BRouter and then FOSSGIS OSRM bike within the total budget. */
async function fetchCyclingRoute(
  start: LonLat,
  end: LonLat,
  signal?: AbortSignal,
  deadline = Date.now() + ROUTE_TOTAL_BUDGET_MS,
): Promise<RouteData> {
  const errors: string[] = [];
  const stages: Array<{
    label: string;
    budgetMs: number;
    fetchRoute: (
      s: LonLat,
      e: LonLat,
      sig?: AbortSignal,
      stageDeadline?: number,
    ) => Promise<RouteData>;
  }> = [
    { label: 'Valhalla に接続できません', budgetMs: PROVIDER_BUDGET_MS.valhalla, fetchRoute: fetchValhallaRoute },
    { label: 'BRouter に接続できません', budgetMs: PROVIDER_BUDGET_MS.brouter, fetchRoute: fetchBrouterRoute },
    { label: 'OSRM に接続できません', budgetMs: PROVIDER_BUDGET_MS.osrm, fetchRoute: fetchOsrmRoute },
  ];
  for (const stage of stages) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      errors.push('ルート検索の時間予算を超えました');
      break;
    }
    const stageDeadline = Date.now() + Math.min(stage.budgetMs, remaining);
    try {
      return await stage.fetchRoute(start, end, signal, stageDeadline);
    } catch (e) {
      if (isCallerAbort(e, signal)) throw e;
      errors.push(e instanceof Error ? e.message : stage.label);
    }
  }
  throw new RoutingError(errors.join('／'));
}

function fallbackNotice(route: RouteData): string | undefined {
  if (route.source === 'brouter') return 'Valhallaの代わりにBRouterの自転車ルートを表示しています';
  if (route.source === 'osrm') {
    return 'Valhalla/BRouterの代わりにOSRMの自転車ルートを表示しています（標高データなし）';
  }
  const elevationMissing =
    route.elevationFetched === false ||
    (route.elevationFetched === undefined && !routeHasElevation(route));
  if (route.source === 'valhalla' && elevationMissing) {
    return 'Valhallaの標高データを取得できず、坂なしのコースを表示しています';
  }
  return undefined;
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
  deadline = Date.now() + ROUTE_TOTAL_BUDGET_MS,
): Promise<RouteResult | null> {
  for (const cand of startUturnCandidates(original.points)) {
    if (deadline - Date.now() <= 0) break;
    try {
      const route = await fetchCyclingRoute(cand, end, signal, deadline);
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
      if (isCallerAbort(e, signal)) throw e;
      /* try the next candidate while budget remains */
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
  const deadline = Date.now() + ROUTE_TOTAL_BUDGET_MS;
  let first: RouteData;
  try {
    first = await fetchCyclingRoute(start, end, signal, deadline);
  } catch (e) {
    if (isCallerAbort(e, signal)) throw e;
    const reason = e instanceof Error ? e.message : 'ルート生成に失敗しました';
    return {
      route: straightRoute(start, end),
      warning: `${reason}。直線の簡易コースを表示しています（坂なし）`,
    };
  }
  // BRouter can leave the road and loop back (one-way/turn detours). Strip such loops first.
  const trimmedFirst = applyEndpointTrim(first);
  first = trimmedFirst.route;
  const fallbackNote = fallbackNotice(first);
  const trimWarning = [fallbackNote, trimmedFirst.warning].filter(Boolean).join(' / ') || undefined;

  if (hasStartUturn(first.points)) {
    const fixed = await tryAdjustStart(start, end, first, signal, deadline);
    if (fixed && fixed.route) {
      const trimmedFixed = applyEndpointTrim(fixed.route);
      const fixedNote = fallbackNotice(fixed.route);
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
  properties?: { name?: string; ascent?: number; trackLength?: number; roundTrip?: boolean };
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
  if (feature.properties?.roundTrip === true) {
    // Intentional round-trip scenario (outbound + different return road): keep the loop.
    route.roundTrip = true;
    return route;
  }
  // Safety net for older baked/hand-edited routes: never show touch-and-return loops.
  const trimmed = removeTouchAndReturnLoops(route);
  return trimmed.loops > 0 ? trimmed.route : route;
}
