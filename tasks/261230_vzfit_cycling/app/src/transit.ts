/**
 * Rail stations and bus stops from OpenMapTiles `poi` features that are already loaded
 * for the map (no extra network requests). Used for map labels and the signboard guidance.
 */
import type { RouteData } from './route';

export type TransitKind = 'station' | 'bus';

export interface TransitStop {
  name: string;
  kind: TransitKind;
  detail: string;
  lon: number;
  lat: number;
}

export interface TransitStopAtRoute extends TransitStop {
  /** Distance along the route where the stop is closest (meters). */
  s: number;
  /** Perpendicular distance from the route (meters). */
  lateralM: number;
}

export interface TransitMergeResult {
  stops: TransitStop[];
  added: TransitStop[];
}

export interface RouteBox {
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
}

interface TransitPass {
  /** s and lateral of the closest approach in this pass. */
  s: number;
  lateral: number;
  /** s and index of the most recent qualifying segment (to group consecutive segments). */
  lastSegS: number;
  lastSegIndex: number;
}

export interface TransitGuidance {
  nextStation: { name: string; aheadM: number } | null;
  nextBus: { name: string; aheadM: number } | null;
  nearestStation: { name: string; distanceM: number; ahead: boolean } | null;
  nearestBus: { name: string; distanceM: number; ahead: boolean } | null;
}

/** Map-label corridor limits: stations are useful a bit off the road, bus stops only on it. */
export const TRANSIT_CORRIDOR_M = { station: 350, bus: 70 } as const;

/** Guidance thresholds (meters). */
export const TRANSIT_GUIDE = {
  stationAheadM: 3000,
  stationNearestM: 500,
  busAheadM: 500,
  busNearestM: 300,
  passM: 8,
} as const;

/** Same kind + same name within this radius are duplicate POIs from adjacent tiles / platforms. */
export const TRANSIT_MERGE_M = 150;

/** Minimal shape of a MapLibre querySourceFeatures() / vector feature result. */
export interface TransitFeatureLike {
  properties?: Record<string, unknown> | null;
  geometry?: { type?: string; coordinates?: unknown } | null;
}

type LonLatTuple = [number, number];

const RAD = Math.PI / 180;
const M_PER_LAT = 110540;
const M_PER_LON_EQ = 111320;
/** Consecutive near segments belong to the same pass; farther apart along s means a new pass. */
const MIN_PASS_GAP_M = 120;
const MAX_PASSES_PER_STOP = 6;

const STATION_SUBCLASSES = new Set([
  'station',
  'subway',
  'tram_stop',
  'halt',
  'railway_station',
  'train_station',
]);
const BUS_SUBCLASSES = new Set(['bus_stop', 'bus_station', 'bus_station_platform']);

function isTuple(v: unknown): v is LonLatTuple {
  return (
    Array.isArray(v) &&
    v.length >= 2 &&
    typeof v[0] === 'number' &&
    typeof v[1] === 'number' &&
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1]) &&
    Math.abs(v[0]) <= 180 &&
    Math.abs(v[1]) <= 90
  );
}

function metersBetween(lon1: number, lat1: number, lon2: number, lat2: number, kx: number): number {
  const dx = (lon2 - lon1) * kx;
  const dy = (lat2 - lat1) * M_PER_LAT;
  return Math.hypot(dx, dy);
}

/** Extract named rail stations and bus stops from OpenMapTiles `poi` features. */
export function transitFromFeatures(features: TransitFeatureLike[]): TransitStop[] {
  const out: TransitStop[] = [];
  for (const f of features) {
    const p = f.properties;
    if (!p) continue;
    const name = typeof p.name === 'string' ? p.name.trim() : '';
    if (!name) continue;
    const clazz = typeof p.class === 'string' ? p.class : '';
    const subclass = typeof p.subclass === 'string' ? p.subclass : '';
    let kind: TransitKind | null = null;
    if (clazz === 'railway' || clazz === 'rail' || clazz === 'train') {
      // OpenMapTiles uses class=railway for stations/subways; older tiles may use rail.
      if (subclass === '' || STATION_SUBCLASSES.has(subclass)) kind = 'station';
    } else if (clazz === 'bus') {
      if (subclass === '' || BUS_SUBCLASSES.has(subclass)) kind = 'bus';
    }
    if (!kind) continue;
    const g = f.geometry;
    if (!g || g.type !== 'Point' || !isTuple(g.coordinates)) continue;
    out.push({ name, kind, detail: subclass, lon: g.coordinates[0], lat: g.coordinates[1] });
  }
  return out;
}

/**
 * Merge incoming stops into the accumulated list, bucketed by kind+name so duplicate checks
 * only scan same-name stops. Returns the merged list plus only the newly added stops (which
 * MapView projects incrementally instead of re-projecting the whole accumulated list).
 */
export function addTransitStops(
  existing: TransitStop[],
  incoming: TransitStop[],
  mergeM: number = TRANSIT_MERGE_M,
  maxStops = 4000,
): TransitMergeResult {
  const out = existing.slice();
  if (out.length > maxStops) out.length = maxStops;
  const buckets = new Map<string, TransitStop[]>();
  for (const stop of out) {
    const key = `${stop.kind}|${stop.name}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(stop);
    else buckets.set(key, [stop]);
  }
  const added: TransitStop[] = [];
  for (const stop of incoming) {
    if (out.length >= maxStops) break;
    const key = `${stop.kind}|${stop.name}`;
    const bucket = buckets.get(key);
    const kx = M_PER_LON_EQ * Math.cos(stop.lat * RAD);
    let duplicate = false;
    if (bucket) {
      for (const prev of bucket) {
        if (metersBetween(prev.lon, prev.lat, stop.lon, stop.lat, kx) <= mergeM) {
          duplicate = true;
          break;
        }
      }
    }
    if (duplicate) continue;
    out.push(stop);
    added.push(stop);
    if (bucket) bucket.push(stop);
    else buckets.set(key, [stop]);
  }
  return { stops: out, added };
}

/** Merge incoming stops into an accumulated list (see addTransitStops). Returns a new array. */
export function mergeTransitStops(
  existing: TransitStop[],
  incoming: TransitStop[],
  mergeM: number = TRANSIT_MERGE_M,
  maxStops = 4000,
): TransitStop[] {
  return addTransitStops(existing, incoming, mergeM, maxStops).stops;
}

/** Route bounding box padded by padM (meters), used to discard far-away POIs before merging. */
export function routeBoundingBox(
  route: RouteData,
  padM: number = TRANSIT_CORRIDOR_M.station,
): RouteBox | null {
  const pts = route.points;
  if (pts.length === 0) return null;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const p of pts) {
    if (p.lon < minLon) minLon = p.lon;
    if (p.lon > maxLon) maxLon = p.lon;
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
  }
  const cLat = (minLat + maxLat) / 2;
  const dLat = padM / M_PER_LAT;
  const dLon = padM / (M_PER_LON_EQ * Math.max(0.1, Math.cos(cLat * RAD)));
  return {
    minLon: minLon - dLon,
    maxLon: maxLon + dLon,
    minLat: minLat - dLat,
    maxLat: maxLat + dLat,
  };
}

export function transitInBox(stops: TransitStop[], box: RouteBox | null): TransitStop[] {
  if (!box) return [];
  return stops.filter(
    (s) =>
      s.lon >= box.minLon && s.lon <= box.maxLon && s.lat >= box.minLat && s.lat <= box.maxLat,
  );
}

function compareRouteStops(a: TransitStopAtRoute, b: TransitStopAtRoute): number {
  return a.s - b.s || a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name);
}

/** Merge incrementally projected pass entries into the existing route-stop list, sorted by s. */
export function combineRouteTransit(
  existing: TransitStopAtRoute[],
  added: TransitStopAtRoute[],
  maxStopsOut?: number,
): TransitStopAtRoute[] {
  const out = existing.concat(added);
  out.sort(compareRouteStops);
  if (maxStopsOut !== undefined && out.length > maxStopsOut) out.length = maxStopsOut;
  return out;
}

/** Project stops onto a route; keep stations within the wider corridor and bus stops close to it. */
export function routeTransitStops(
  stops: TransitStop[],
  route: RouteData,
  corridor: { station: number; bus: number } = TRANSIT_CORRIDOR_M,
  maxStopsOut?: number,
): TransitStopAtRoute[] {
  const pts = route.points;
  if (pts.length < 2 || stops.length === 0) return [];
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const p of pts) {
    if (p.lon < minLon) minLon = p.lon;
    if (p.lon > maxLon) maxLon = p.lon;
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
  }
  const cLat = (minLat + maxLat) / 2;
  const kx = M_PER_LON_EQ * Math.cos(cLat * RAD);
  const ky = M_PER_LAT;
  const maxCorridor = Math.max(corridor.station, corridor.bus);
  const dLatPad = maxCorridor / ky;
  const dLonPad = maxCorridor / Math.max(1, kx);
  const out: TransitStopAtRoute[] = [];
  for (const stop of stops) {
    if (
      stop.lon < minLon - dLonPad ||
      stop.lon > maxLon + dLonPad ||
      stop.lat < minLat - dLatPad ||
      stop.lat > maxLat + dLatPad
    ) {
      continue;
    }
    // Work in local meters relative to the stop to keep the numbers small. A route can
    // pass the same stop more than once (round trips, loops); keep the closest approach
    // of each pass so the near-start stop is found for guidance even if the loop returns
    // to it at the very end.
    const limit = stop.kind === 'station' ? corridor.station : corridor.bus;
    const limit2 = limit * limit;
    const passes: TransitPass[] = [];
    let active: TransitPass | null = null;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const ax = (a.lon - stop.lon) * kx;
      const ay = (a.lat - stop.lat) * ky;
      const bx = (b.lon - stop.lon) * kx;
      const by = (b.lat - stop.lat) * ky;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      let t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const px = ax + t * dx;
      const py = ay + t * dy;
      const d2 = px * px + py * py;
      if (d2 > limit2) continue;
      const s = route.cum[i - 1] + t * (route.cum[i] - route.cum[i - 1]);
      const lateral = Math.sqrt(d2);
      if (
        active &&
        (i === active.lastSegIndex + 1 || s - active.lastSegS <= MIN_PASS_GAP_M)
      ) {
        active.lastSegS = s;
        active.lastSegIndex = i;
        if (lateral < active.lateral) {
          active.s = s;
          active.lateral = lateral;
        }
      } else {
        if (active) passes.push(active);
        if (passes.length < MAX_PASSES_PER_STOP) {
          active = { s, lateral, lastSegS: s, lastSegIndex: i };
        } else {
          active = null;
        }
      }
    }
    if (active) passes.push(active);
    for (const pass of passes) {
      out.push({ ...stop, s: pass.s, lateralM: pass.lateral });
    }
  }
  out.sort(compareRouteStops);
  if (maxStopsOut !== undefined && out.length > maxStopsOut) out.length = maxStopsOut;
  return out;
}

/** Next station/bus stop ahead of s, plus the nearest bus stop (ahead or behind). */
export function transitGuidanceAt(
  stops: TransitStopAtRoute[],
  s: number,
  guide: typeof TRANSIT_GUIDE = TRANSIT_GUIDE,
): TransitGuidance {
  let nextStation: TransitGuidance['nextStation'] = null;
  let nextBus: TransitGuidance['nextBus'] = null;
  let nearestStation: TransitGuidance['nearestStation'] = null;
  let nearestBus: TransitGuidance['nearestBus'] = null;
  let nearestStationAbs = Infinity;
  let nearestBusAbs = Infinity;
  for (const stop of stops) {
    const ahead = stop.s - s;
    if (stop.kind === 'station') {
      if (nextStation === null && ahead >= -guide.passM && ahead <= guide.stationAheadM) {
        nextStation = { name: stop.name, aheadM: Math.max(0, ahead) };
      }
      const abs = Math.abs(ahead);
      if (abs < nearestStationAbs) {
        nearestStationAbs = abs;
        nearestStation = { name: stop.name, distanceM: abs, ahead: ahead >= 0 };
      }
    } else {
      if (nextBus === null && ahead >= -guide.passM && ahead <= guide.busAheadM) {
        nextBus = { name: stop.name, aheadM: Math.max(0, ahead) };
      }
      const abs = Math.abs(ahead);
      if (abs < nearestBusAbs) {
        nearestBusAbs = abs;
        nearestBus = { name: stop.name, distanceM: abs, ahead: ahead >= 0 };
      }
    }
  }
  if (nearestStation && nearestStationAbs > guide.stationNearestM) nearestStation = null;
  if (nearestBus && nearestBusAbs > guide.busNearestM) nearestBus = null;
  return { nextStation, nextBus, nearestStation, nearestBus };
}

/** Display helpers: avoid doubling the suffix when the OSM name already ends with 駅 / バス停. */
function stationLabel(name: string): string {
  return name.endsWith('駅') ? name : `${name}駅`;
}

function busStopLabel(name: string): string {
  return name.endsWith('バス停') ? name : `${name} バス停`;
}

function nextStationPhrase(name: string): string {
  return name.endsWith('駅') ? `次の${name}` : `次の${name}駅`;
}

function nextBusPhrase(name: string): string {
  return name.endsWith('バス停') ? `次の${name}` : `次のバス停 ${name}`;
}

export function formatTransitDistance(m: number): string {
  const d = Math.max(0, Number.isFinite(m) ? m : 0);
  if (d < 15) return 'まもなく';
  const rounded10 = Math.round(d / 10) * 10;
  if (rounded10 < 1000) return `${rounded10}m`;
  return `${(d / 1000).toFixed(1)}km`;
}

export function stationGuideText(g: TransitGuidance): string {
  const n = g.nextStation;
  if (n) {
    if (n.aheadM < 20) return `${stationLabel(n.name)} まもなく`;
    return `${nextStationPhrase(n.name)} まで ${formatTransitDistance(n.aheadM)}`;
  }
  const near = g.nearestStation;
  if (!near) return '前方に駅なし';
  if (!near.ahead && near.distanceM <= 40) return `${stationLabel(near.name)} 通過`;
  const suffix = near.ahead ? '' : '（後方）';
  return `最寄り駅 ${stationLabel(near.name)} まで ${formatTransitDistance(near.distanceM)}${suffix}`;
}

export function busGuideText(g: TransitGuidance): string {
  const n = g.nextBus;
  if (n) {
    if (n.aheadM < 20) return `${busStopLabel(n.name)} まもなく`;
    return `${nextBusPhrase(n.name)} まで ${formatTransitDistance(n.aheadM)}`;
  }
  const near = g.nearestBus;
  if (!near) return '近くにバス停なし';
  if (!near.ahead && near.distanceM <= 40) return `${busStopLabel(near.name)} 通過`;
  const suffix = near.ahead ? '' : '（後方）';
  return `最寄りバス停 ${busStopLabel(near.name)} まで ${formatTransitDistance(near.distanceM)}${suffix}`;
}

/** GeoJSON features for the ride map labels (station: "桜山駅", bus: "桜山 バス停"). */
export function transitGeoJson(stops: TransitStopAtRoute[]): {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    geometry: { type: 'Point'; coordinates: [number, number] };
    properties: { name: string; kind: TransitKind; label: string; priority: number };
  }>;
} {
  const seen = new Set<string>();
  const features: Array<{
    type: 'Feature';
    geometry: { type: 'Point'; coordinates: [number, number] };
    properties: { name: string; kind: TransitKind; label: string; priority: number };
  }> = [];
  for (const stop of stops) {
    // A stop visited twice by the route (loop start/end) appears once on the map label.
    const key = `${stop.kind}|${stop.name}|${stop.lon.toFixed(5)},${stop.lat.toFixed(5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [stop.lon, stop.lat] },
      properties: {
        name: stop.name,
        kind: stop.kind,
        label: stop.kind === 'station' ? stationLabel(stop.name) : busStopLabel(stop.name),
        // Stations win collisions over bus stops.
        priority: stop.kind === 'station' ? 0 : 1,
      },
    });
  }
  return { type: 'FeatureCollection', features };
}
