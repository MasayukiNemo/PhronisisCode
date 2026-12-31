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
  if (!storage) return 'standard';
  try {
    const v = storage.getItem(MAP_QUALITY_KEY);
    return isMapQuality(v) ? v : 'standard';
  } catch {
    return 'standard';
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

/**
 * Style layers that can be hidden during a ride without changing the street-level view.
 * Rendering ~60 extra style layers costs more than the pixels on integrated GPUs, so
 * labels, tunnels, boundaries, airfields, rail hatching and absent landcover are culled
 * until the rider returns to the overview map.
 */
export function isRideCulledLayer(layer: { id?: unknown; type?: unknown }): boolean {
  if (typeof layer.id !== 'string') return false;
  if (layer.type === 'symbol') return true;
  const id = layer.id;
  return (
    id.startsWith('tunnel_') ||
    id.startsWith('boundary_') ||
    id.startsWith('aeroway_') ||
    id.endsWith('_rail_hatching') ||
    id === 'waterway_tunnel' ||
    id === 'landcover_ice' ||
    id === 'landcover_wetland'
  );
}
