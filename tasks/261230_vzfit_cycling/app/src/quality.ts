/** Map canvas resolution presets. UI overlays stay sharp because only the WebGL canvas is scaled. */
export type MapQuality = 'high' | 'standard' | 'light';

export const MAP_QUALITY_KEY = 'vzfit.mapQuality.v1';

export type QualityStorage = Pick<Storage, 'getItem' | 'setItem'>;

const CAPS: Record<MapQuality, number> = {
  high: 2,
  standard: 1,
  light: 0.75,
};

export function isMapQuality(v: unknown): v is MapQuality {
  return v === 'high' || v === 'standard' || v === 'light';
}

function defaultStorage(): QualityStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadMapQuality(storage: QualityStorage | null = defaultStorage()): MapQuality {
  if (!storage) return 'light';
  try {
    const v = storage.getItem(MAP_QUALITY_KEY);
    return isMapQuality(v) ? v : 'light';
  } catch {
    return 'light';
  }
}

export function saveMapQuality(
  quality: MapQuality,
  storage: QualityStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(MAP_QUALITY_KEY, quality);
  } catch {
    /* ignore storage errors */
  }
}

/** Canvas pixel ratio for a quality preset: capped devicePixelRatio (high 2 / standard 1 / light 0.75). */
export function pixelRatioForQuality(quality: MapQuality, devicePixelRatio: number): number {
  const dpr =
    Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(dpr, CAPS[quality]);
}

/** Liberty layers kept while riding; everything else (labels, tunnels, minor fills, footpaths, ramps, most bridge variants...) is hidden. */
const RIDE_KEEP_LAYERS = new Set([
  'background',
  'park',
  'landuse_residential',
  'landcover_wood',
  'landcover_grass',
  'water',
  'waterway_river',
  'building',
  'building-3d',
  'road_minor',
  'road_minor_casing',
  'road_secondary_tertiary',
  'road_secondary_tertiary_casing',
  'road_trunk_primary',
  'road_trunk_primary_casing',
  'road_motorway',
  'road_motorway_casing',
  'bridge_street',
  'bridge_street_casing',
  'bridge_secondary_tertiary',
  'bridge_secondary_tertiary_casing',
  'bridge_trunk_primary',
  'bridge_trunk_primary_casing',
  'bridge_motorway',
  'bridge_motorway_casing',
]);

/**
 * Ride-only culling: keep the street-level base look (ground, greens, water, buildings,
 * main roads, bridges, our route) and hide all labels and secondary style layers.
 * Rendering ~30 instead of ~110 style layers roughly halves MapLibre's per-frame draw cost.
 * Custom layers we add (route-*, ride-transit-*) are always kept.
 */
export function isRideCulledLayer(layer: { id?: unknown; type?: unknown }): boolean {
  if (typeof layer.id !== 'string') return false;
  // Custom ride overlays (planned route, transit labels) stay even when they are symbols.
  if (layer.id.startsWith('route-') || layer.id.startsWith('ride-transit-')) return false;
  // Experimental relief layers are user-toggled and must survive ride culling.
  if (layer.id.startsWith('relief-')) return false;
  if (layer.type === 'symbol') return true;
  return !RIDE_KEEP_LAYERS.has(layer.id);
}

/** Ride render cadence. 30fps is the default; 20/15/10 are for CPU-constrained machines. */
export type RideFps = 60 | 30 | 20 | 15 | 10;
export const RIDE_FPS_KEY = 'vzfit.rideFps.v1';
const RIDE_FPS_VALUES: readonly number[] = [60, 30, 20, 15, 10];

export function isRideFps(v: unknown): v is RideFps {
  return typeof v === 'number' && RIDE_FPS_VALUES.includes(v);
}

export function loadRideFps(storage: QualityStorage | null = defaultStorage()): RideFps {
  if (!storage) return 30;
  try {
    const raw = storage.getItem(RIDE_FPS_KEY);
    const n = raw === null ? NaN : Number(raw);
    return isRideFps(n) ? n : 30;
  } catch {
    return 30;
  }
}

export function saveRideFps(
  fps: RideFps,
  storage: QualityStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(RIDE_FPS_KEY, String(fps));
  } catch {
    /* ignore storage errors */
  }
}
