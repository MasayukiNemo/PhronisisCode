/**
 * Quick save / quick load of a ride in progress: route geometry, ride progress (s, speed,
 * elapsed, max speed, averages), camera, current development setting and display settings.
 * Stored as one versioned JSON blob in localStorage.
 */
import { CAM_LIMITS, DEVELOPMENT, MODEL } from './config';
import { normalizeDevelopment } from './development';
import type { RideEngineState } from './engine';
import { isMapQuality, isRideFps, type MapQuality, type RideFps } from './quality';
import { buildRoute, type RouteData, type RouteSource, type TrackPoint } from './route';
import { isMapMode, type MapMode } from './scenery';

export const QUICK_SAVE_KEY = 'vzfit.quickSave.v1';
export const QUICK_SAVE_VERSION = 1;
export const QUICK_SAVE_MAX_POINTS = 30000;

export interface QuickSaveCam {
  pitch: number;
  zoom: number;
  lookAhead: number;
  topPad: number;
  building: number;
}

export interface QuickSave {
  version: typeof QUICK_SAVE_VERSION;
  savedAt: number;
  name: string;
  source: RouteSource;
  ascent: number;
  roundTrip: boolean;
  points: TrackPoint[];
  ride: RideEngineState;
  cam: QuickSaveCam;
  activePreset: number | null;
  developmentM: number;
  mapMode: MapMode;
  mapQuality: MapQuality;
  rideFps: RideFps;
}

export interface QuickSaveInput {
  route: RouteData;
  ride: RideEngineState;
  cam: QuickSaveCam;
  activePreset: number | null;
  developmentM: number;
  mapMode: MapMode;
  mapQuality: MapQuality;
  rideFps: RideFps;
}

export type QuickSaveStorage = Pick<Storage, 'getItem' | 'setItem'>;

const SOURCES: readonly RouteSource[] = ['valhalla', 'brouter', 'osrm', 'seed', 'scenario', 'fallback', 'free'];

function defaultStorage(): QuickSaveStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function num(v: unknown, fallback: number, lo: number, hi: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(lo, Math.min(hi, n));
}

function normalizeBuilding(v: unknown): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 1;
  if (n <= 0) return 0;
  if (n < 1) return 0.35;
  return 1;
}

function sanitizeActivePreset(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 3 ? v : null;
}

function sanitizeCam(raw: unknown): QuickSaveCam {
  const c = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    pitch: num(c.pitch, 88, CAM_LIMITS.pitch.min, CAM_LIMITS.pitch.max),
    zoom: num(c.zoom, 24.7, CAM_LIMITS.zoom.min, CAM_LIMITS.zoom.max),
    lookAhead: num(c.lookAhead, 13, CAM_LIMITS.lookAhead.min, CAM_LIMITS.lookAhead.max),
    topPad: num(c.topPad, 250, CAM_LIMITS.topPad.min, CAM_LIMITS.topPad.max),
    building: normalizeBuilding(c.building),
  };
}

function roundPoints(points: TrackPoint[]): TrackPoint[] {
  return points.map((p) => ({
    lon: Math.round(p.lon * 1e6) / 1e6,
    lat: Math.round(p.lat * 1e6) / 1e6,
    ele: Math.round(p.ele * 10) / 10,
  }));
}

/** Build the serializable snapshot for the current ride state. */
export function makeQuickSave(input: QuickSaveInput, now = Date.now()): QuickSave {
  const { route, ride } = input;
  if (route.openEnded || route.source === 'free') {
    throw new Error('フリー走行はクイック保存できません');
  }
  if (route.points.length > QUICK_SAVE_MAX_POINTS) {
    throw new RangeError(`ルートの点が多すぎます（最大${QUICK_SAVE_MAX_POINTS}点）`);
  }
  return {
    version: QUICK_SAVE_VERSION,
    savedAt: now,
    name: route.name || 'クイック保存ルート',
    source: route.source,
    ascent: Math.max(0, Number.isFinite(route.ascent) ? route.ascent : 0),
    roundTrip: route.roundTrip === true,
    points: roundPoints(route.points),
    ride: {
      s: Math.max(0, Math.min(route.total, Number.isFinite(ride.s) ? ride.s : 0)),
      v: num(ride.v, 0, 0, MODEL.maxEqSpeedMps),
      cadence: num(ride.cadence, 0, 0, 240),
      elapsed: num(ride.elapsed, 0, 0, 1e9),
      maxV: num(ride.maxV, 0, 0, MODEL.maxEqSpeedMps),
      cadenceSum: num(ride.cadenceSum, 0, 0, 1e12),
    },
    cam: sanitizeCam(input.cam),
    activePreset: sanitizeActivePreset(input.activePreset),
    developmentM: normalizeDevelopment(input.developmentM),
    mapMode: isMapMode(input.mapMode) ? input.mapMode : 'simple',
    mapQuality: isMapQuality(input.mapQuality) ? input.mapQuality : 'light',
    rideFps: isRideFps(input.rideFps) ? input.rideFps : 30,
  };
}

/** Parse and validate a stored quick save. Returns null for anything malformed. */
export function parseQuickSave(raw: string | null): QuickSave | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (d.version !== QUICK_SAVE_VERSION) return null;

  if (!Array.isArray(d.points) || d.points.length > QUICK_SAVE_MAX_POINTS) return null;
  const rawPoints = d.points;
  if (rawPoints.length < 2) return null;
  const points: TrackPoint[] = [];
  for (const rp of rawPoints) {
    if (!rp || typeof rp !== 'object') return null;
    const p = rp as Record<string, unknown>;
    const lon = p.lon;
    const lat = p.lat;
    if (typeof lon !== 'number' || !Number.isFinite(lon) || Math.abs(lon) > 180) return null;
    if (typeof lat !== 'number' || !Number.isFinite(lat) || Math.abs(lat) > 90) return null;
    const ele = num(p.ele, 0, -10000, 10000);
    points.push({ lon, lat, ele });
  }
  const source: RouteSource = SOURCES.includes(d.source as RouteSource)
    ? (d.source as RouteSource)
    : 'fallback';
  const name = typeof d.name === 'string' && d.name.trim() ? d.name.slice(0, 200) : 'クイック保存ルート';
  let probe: RouteData;
  try {
    probe = buildRoute(points, source, name);
  } catch {
    return null;
  }
  const total = probe.total;

  const rideRaw = d.ride && typeof d.ride === 'object' ? (d.ride as Record<string, unknown>) : {};
  const s = num(rideRaw.s, 0, 0, total);
  // At the model's speed cap (maxEqSpeedMps = 90km/h), s cannot be covered in less time.
  const elapsed = num(rideRaw.elapsed, s / MODEL.maxEqSpeedMps, s / MODEL.maxEqSpeedMps, 1e9);
  const ride: RideEngineState = {
    s,
    v: num(rideRaw.v, 0, 0, MODEL.maxEqSpeedMps),
    cadence: num(rideRaw.cadence, 0, 0, 240),
    elapsed,
    maxV: num(rideRaw.maxV, 0, 0, MODEL.maxEqSpeedMps),
    // Average cadence cannot exceed the 0–240rpm input range.
    cadenceSum: num(rideRaw.cadenceSum, 0, 0, 240 * elapsed),
  };
  ride.maxV = Math.max(ride.maxV, ride.v);

  const ascentRaw = typeof d.ascent === 'number' && Number.isFinite(d.ascent) && d.ascent >= 0
    ? d.ascent
    : probe.ascent;
  const savedAt = typeof d.savedAt === 'number' && Number.isFinite(d.savedAt) && d.savedAt > 0
    ? d.savedAt
    : Date.now();

  return {
    version: QUICK_SAVE_VERSION,
    savedAt,
    name,
    source,
    ascent: ascentRaw,
    roundTrip: d.roundTrip === true,
    points,
    ride,
    cam: sanitizeCam(d.cam),
    activePreset: sanitizeActivePreset(d.activePreset),
    developmentM: normalizeDevelopment(d.developmentM ?? DEVELOPMENT.defaultM),
    mapMode: isMapMode(d.mapMode) ? d.mapMode : 'simple',
    mapQuality: isMapQuality(d.mapQuality) ? d.mapQuality : 'light',
    rideFps: isRideFps(d.rideFps) ? d.rideFps : 30,
  };
}

export function loadQuickSave(storage: QuickSaveStorage | null = defaultStorage()): QuickSave | null {
  if (!storage) return null;
  try {
    return parseQuickSave(storage.getItem(QUICK_SAVE_KEY));
  } catch {
    return null;
  }
}

export function saveQuickSave(
  save: QuickSave,
  storage: QuickSaveStorage | null = defaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(QUICK_SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

/** Rebuild the rideable route from a validated quick save. */
export function quickSaveToRoute(save: QuickSave): RouteData {
  const route = buildRoute(
    save.points.map((p) => ({ lon: p.lon, lat: p.lat, ele: p.ele })),
    save.source,
    save.name,
  );
  route.ascent = save.ascent;
  if (save.roundTrip) route.roundTrip = true;
  return route;
}

/** One-line summary for the setup button ("名前 ・ 1.2km地点 ・ 02:15"). */
export function quickSaveSummary(save: QuickSave): string {
  const km = (save.ride.s / 1000).toFixed(2);
  const sec = Math.max(0, Math.floor(save.ride.elapsed));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const time = h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  const name = save.name.length > 28 ? `${save.name.slice(0, 27)}…` : save.name;
  return `${name} ・ ${km}km地点 ・ ${time}`;
}
