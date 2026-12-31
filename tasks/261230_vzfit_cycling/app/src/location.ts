/** Reverse-geocoding helpers that work on already loaded OpenMapTiles vector features (no extra requests). */
export type LonLatTuple = [number, number];

export interface NamedRoad {
  name: string;
  clazz: string;
  lines: LonLatTuple[][];
  /** Min/max of all points, used to skip far roads without scanning segments. */
  bbox?: { minLon: number; minLat: number; maxLon: number; maxLat: number };
}

export interface NamedPlace {
  name: string;
  clazz: string;
  lon: number;
  lat: number;
}

export interface LocationInfo {
  road: string | null;
  area: string | null;
}

/** Minimal shape of a MapLibre querySourceFeatures() result (kept structural for tests). */
export interface SourceFeatureLike {
  properties?: Record<string, unknown> | null;
  geometry?: { type?: string; coordinates?: unknown } | null;
}

const RAD = Math.PI / 180;
/** Keep the "current road" guess local so a parallel or nearby road is not picked up. */
const ROAD_MAX_DIST_M = 25;
const EXCLUDED_ROAD_CLASSES = new Set(['rail', 'transit', 'ferry']);
const LOCAL_AREA_CLASSES = new Set(['neighbourhood', 'quarter', 'hamlet']);
const LOCAL_AREA_MAX_DIST_M = 1500;
const WARD_CLASS = 'suburb';
const WARD_MAX_DIST_M = 5000;

/** Approximate distance in meters from a point to a line segment (equirectangular, fine at city scale). */
export function pointSegmentMeters(
  lon: number,
  lat: number,
  a: LonLatTuple,
  b: LonLatTuple,
): number {
  const kx = Math.cos(lat * RAD) * 111320;
  const ky = 110540;
  const ax = (a[0] - lon) * kx;
  const ay = (a[1] - lat) * ky;
  const bx = (b[0] - lon) * kx;
  const by = (b[1] - lat) * ky;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

function isTuple(v: unknown): v is LonLatTuple {
  return (
    Array.isArray(v) &&
    v.length >= 2 &&
    typeof v[0] === 'number' &&
    Number.isFinite(v[0]) &&
    typeof v[1] === 'number' &&
    Number.isFinite(v[1])
  );
}

/** Extract named road lines from OpenMapTiles `transportation_name` features. */
export function roadsFromFeatures(features: SourceFeatureLike[]): NamedRoad[] {
  const out: NamedRoad[] = [];
  for (const f of features) {
    const name = f.properties?.name;
    if (typeof name !== 'string' || !name) continue;
    const clazz = typeof f.properties?.class === 'string' ? f.properties.class : '';
    const g = f.geometry;
    if (!g) continue;
    const lines: LonLatTuple[][] = [];
    const addLine = (raw: unknown) => {
      if (!Array.isArray(raw)) return;
      const line: LonLatTuple[] = [];
      for (const pt of raw) if (isTuple(pt)) line.push([pt[0], pt[1]]);
      if (line.length >= 2) lines.push(line);
    };
    if (g.type === 'LineString') addLine(g.coordinates);
    else if (g.type === 'MultiLineString' && Array.isArray(g.coordinates)) {
      for (const line of g.coordinates) addLine(line);
    }
    if (lines.length === 0) continue;
    let minLon = Infinity;
    let minLat = Infinity;
    let maxLon = -Infinity;
    let maxLat = -Infinity;
    for (const line of lines) {
      for (const [lon, lat] of line) {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
    }
    out.push({ name, clazz, lines, bbox: { minLon, minLat, maxLon, maxLat } });
  }
  return out;
}

/** Extract named point places from OpenMapTiles `place` features. */
export function placesFromFeatures(features: SourceFeatureLike[]): NamedPlace[] {
  const out: NamedPlace[] = [];
  for (const f of features) {
    const name = f.properties?.name;
    if (typeof name !== 'string' || !name) continue;
    const clazz = typeof f.properties?.class === 'string' ? f.properties.class : '';
    const g = f.geometry;
    if (!g || g.type !== 'Point' || !isTuple(g.coordinates)) continue;
    out.push({ name, clazz, lon: g.coordinates[0], lat: g.coordinates[1] });
  }
  return out;
}

/** Nearest named road (or named path) within ROAD_MAX_DIST_M of the point. */
export function nearestRoadName(roads: NamedRoad[], lon: number, lat: number): string | null {
  let bestName: string | null = null;
  let bestDist = ROAD_MAX_DIST_M;
  const dLatMax = ROAD_MAX_DIST_M / 110540 + 1e-9;
  const dLonMax = ROAD_MAX_DIST_M / (111320 * Math.max(0.2, Math.cos(lat * RAD))) + 1e-9;
  for (const road of roads) {
    if (!road.name || EXCLUDED_ROAD_CLASSES.has(road.clazz)) continue;
    const b = road.bbox;
    if (
      b &&
      (lat < b.minLat - dLatMax ||
        lat > b.maxLat + dLatMax ||
        lon < b.minLon - dLonMax ||
        lon > b.maxLon + dLonMax)
    ) {
      continue;
    }
    let dist = Infinity;
    for (const line of road.lines) {
      for (let i = 1; i < line.length; i++) {
        const d = pointSegmentMeters(lon, lat, line[i - 1], line[i]);
        if (d < dist) dist = d;
      }
    }
    if (dist < bestDist) {
      bestDist = dist;
      bestName = road.name;
    }
  }
  return bestName;
}

/**
 * Nearest local area name (町丁目) prefixed with its ward (区), e.g. "瑞穂区 田辺通四丁目".
 * Duplicate points from adjacent tiles are collapsed by name.
 */
export function nearestAreaName(places: NamedPlace[], lon: number, lat: number): string | null {
  const nearestLocal = new Map<string, number>();
  const nearestWard = new Map<string, number>();
  const mPerLat = 110540;
  const mPerLon = 111320 * Math.cos(lat * RAD);
  for (const place of places) {
    if (!place.name) continue;
    const dy = (place.lat - lat) * mPerLat;
    if (Math.abs(dy) > WARD_MAX_DIST_M) continue;
    const dx = (place.lon - lon) * mPerLon;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (LOCAL_AREA_CLASSES.has(place.clazz) && dist <= LOCAL_AREA_MAX_DIST_M) {
      // Prefer town-block names (neighbourhood) over broader quarter/hamlet labels when close.
      const penalty = place.clazz === 'neighbourhood' ? 0 : place.clazz === 'quarter' ? 30 : 60;
      const score = dist + penalty;
      const prev = nearestLocal.get(place.name);
      if (prev === undefined || score < prev) nearestLocal.set(place.name, score);
    } else if (place.clazz === WARD_CLASS && dist <= WARD_MAX_DIST_M) {
      const prev = nearestWard.get(place.name);
      if (prev === undefined || dist < prev) nearestWard.set(place.name, dist);
    }
  }
  const pickNearest = (m: Map<string, number>): string | null => {
    let name: string | null = null;
    let best = Infinity;
    for (const [key, dist] of m) {
      if (dist < best) {
        best = dist;
        name = key;
      }
    }
    return name;
  };
  const local = pickNearest(nearestLocal);
  const ward = pickNearest(nearestWard);
  if (local && ward && local !== ward) return `${ward} ${local}`;
  return local ?? ward;
}
