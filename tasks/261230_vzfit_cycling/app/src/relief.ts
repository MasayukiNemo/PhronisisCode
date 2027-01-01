import type { MapMode } from './scenery';

/**
 * Experimental terrain relief (hillshade / low-exaggeration 3D terrain).
 * Default is OFF; this module is pure and does not touch existing scenery/quicksave/SW state.
 */
export type ReliefMode = 'off' | 'hillshade' | 'terrain';

export const RELIEF_KEY = 'vzfit.relief.v1';
export const RELIEF_SOURCE = 'relief-dem';
/** Hillshade uses a separate DEM source so it can coexist with 3D terrain cleanly. */
export const RELIEF_SHADE_SOURCE = 'relief-dem-shade';
export const RELIEF_HILLSHADE_LAYER = 'relief-hillshade';
export const RELIEF_TILES_URL =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const RELIEF_TILE_MAXZOOM = 14;
export const RELIEF_EXAGGERATION = 0.5;
export const RELIEF_EXAGGERATION_KEY = 'vzfit.reliefExaggeration.v1';
export const RELIEF_EXAGGERATION_MIN = 0.1;
export const RELIEF_EXAGGERATION_MAX = 1;
export const RELIEF_EXAGGERATION_STEP = 0.05;
export const RELIEF_ATTRIBUTION =
  'Terrain Tiles: Mapzen/Tilezen (AWS Open Data); Data: SRTM/USGS, GMTED2010, ETOPO1';

export type ReliefStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function isReliefMode(v: unknown): v is ReliefMode {
  return v === 'off' || v === 'hillshade' || v === 'terrain';
}

export function isReliefSource(id: string | undefined): boolean {
  return id === RELIEF_SOURCE || id === RELIEF_SHADE_SOURCE;
}

function defaultStorage(): ReliefStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadRelief(storage: ReliefStorage | null = defaultStorage()): ReliefMode {
  if (!storage) return 'off';
  try {
    const v = storage.getItem(RELIEF_KEY);
    return isReliefMode(v) ? v : 'off';
  } catch {
    return 'off';
  }
}

export function saveRelief(mode: ReliefMode, storage: ReliefStorage | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(RELIEF_KEY, mode);
  } catch {
    /* ignore storage errors (private mode / quota) */
  }
}

export function normalizeReliefExaggeration(value: unknown): number {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  if (!Number.isFinite(n)) return RELIEF_EXAGGERATION;
  const clamped = Math.max(RELIEF_EXAGGERATION_MIN, Math.min(RELIEF_EXAGGERATION_MAX, n));
  return Math.round(clamped * 100) / 100;
}

export function loadReliefExaggeration(
  storage: ReliefStorage | null = defaultStorage(),
): number {
  if (!storage) return RELIEF_EXAGGERATION;
  try {
    return normalizeReliefExaggeration(storage.getItem(RELIEF_EXAGGERATION_KEY));
  } catch {
    return RELIEF_EXAGGERATION;
  }
}

export function saveReliefExaggeration(
  value: number,
  storage: ReliefStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(RELIEF_EXAGGERATION_KEY, String(normalizeReliefExaggeration(value)));
  } catch {
    /* ignore storage errors */
  }
}

export interface ReliefContext {
  mapMode: MapMode;
  failed: boolean;
}

export interface ReliefResolution {
  effective: ReliefMode;
  reason: 'scenery' | 'failed' | null;
}

/** Resolve requested relief to the safe effective mode (scenery only, failure latch). */
export function resolveRelief(requested: ReliefMode, ctx: ReliefContext): ReliefResolution {
  if (requested === 'off') return { effective: 'off', reason: null };
  if (ctx.failed) return { effective: 'off', reason: 'failed' };
  if (ctx.mapMode !== 'scenery') return { effective: 'off', reason: 'scenery' };
  return { effective: requested, reason: null };
}

export interface ReliefLayerInfo {
  id?: string;
  type?: string;
}

/** Put hillshade above land/ground layers but below buildings and roads. */
export function pickHillshadeBeforeId(layers: readonly ReliefLayerInfo[]): string | undefined {
  for (const layer of layers) {
    const id = layer.id;
    if (!id) continue;
    if (id.startsWith('building') || id.startsWith('road_') || id.startsWith('bridge_')) {
      return id;
    }
  }
  return undefined;
}

export type ReliefSourceSpec = {
  type: 'raster-dem';
  tiles: string[];
  tileSize: 256;
  encoding: 'terrarium';
  minzoom: number;
  maxzoom: number;
  attribution: string;
};

export function reliefSourceSpec(): ReliefSourceSpec {
  return {
    type: 'raster-dem',
    tiles: [RELIEF_TILES_URL],
    tileSize: 256,
    encoding: 'terrarium',
    minzoom: 0,
    maxzoom: RELIEF_TILE_MAXZOOM,
    attribution: RELIEF_ATTRIBUTION,
  };
}

export type ReliefLayerSpec = {
  id: string;
  type: 'hillshade';
  source: string;
  paint: Record<string, unknown>;
};

export function reliefHillshadeLayerSpec(): ReliefLayerSpec {
  return {
    id: RELIEF_HILLSHADE_LAYER,
    type: 'hillshade',
    source: RELIEF_SHADE_SOURCE,
    paint: {
      'hillshade-exaggeration': 0.85,
      'hillshade-illumination-direction': 315,
      'hillshade-illumination-altitude': 45,
      'hillshade-shadow-color': '#0e1b2b',
      'hillshade-highlight-color': '#fff9ee',
      'hillshade-accent-color': '#5f728c',
    },
  };
}

export interface ReliefTerrain {
  source: string;
  exaggeration: number;
}

/** Minimal MapLibre facade, mirroring SceneryTarget for testability. */
export interface ReliefTarget {
  getLayers(): ReliefLayerInfo[];
  hasSource(id: string): boolean;
  addSource(id: string, spec: ReliefSourceSpec): void;
  removeSource(id: string): void;
  hasLayer(id: string): boolean;
  addLayer(spec: ReliefLayerSpec, beforeId?: string): void;
  removeLayer(id: string): void;
  getTerrain(): ReliefTerrain | null;
  setTerrain(terrain: ReliefTerrain | null): void;
}

export class ReliefController {
  private applied: ReliefMode = 'off';
  private exaggerate = RELIEF_EXAGGERATION;
  private ownsSource = false;
  private ownsLayer = false;

  constructor(private readonly target: ReliefTarget) {}

  get appliedMode(): ReliefMode {
    return this.applied;
  }

  get exaggeration(): number {
    return this.exaggerate;
  }

  /** Update terrain exaggeration; applies live only while terrain is active. */
  setExaggeration(value: number): void {
    const ex = normalizeReliefExaggeration(value);
    if (ex === this.exaggerate) return;
    this.exaggerate = ex;
    if (this.applied === 'terrain' && this.target.getTerrain()?.source === RELIEF_SOURCE) {
      this.target.setTerrain({ source: RELIEF_SOURCE, exaggeration: this.exaggerate });
    }
  }

  apply(mode: ReliefMode): void {
    if (mode === 'off') {
      if (this.applied === 'off' && !this.ownsSource && !this.ownsLayer) return;
      this.clear();
      this.applied = 'off';
      return;
    }
    if (mode === this.applied) return;
    try {
      this.ensureSource(RELIEF_SHADE_SOURCE);
      if (mode === 'hillshade') {
        if (this.target.getTerrain()?.source === RELIEF_SOURCE) this.target.setTerrain(null);
        if (this.target.hasSource(RELIEF_SOURCE)) this.target.removeSource(RELIEF_SOURCE);
        this.ensureHillshadeLayer();
      } else {
        this.ensureSource(RELIEF_SOURCE);
        // Shading is what makes low-exaggeration terrain read as a real ground surface.
        this.ensureHillshadeLayer();
        if (
          this.target.getTerrain()?.source !== RELIEF_SOURCE ||
          this.target.getTerrain()?.exaggeration !== this.exaggerate
        ) {
          this.target.setTerrain({
            source: RELIEF_SOURCE,
            exaggeration: this.exaggerate,
          });
        }
      }
      this.applied = mode;
    } catch (e) {
      try {
        this.clear();
      } catch {
        /* keep original error */
      }
      this.applied = 'off';
      throw e;
    }
  }

  private ensureSource(id: string): void {
    if (!this.target.hasSource(id)) {
      this.target.addSource(id, reliefSourceSpec());
      this.ownsSource = true;
    }
  }

  private ensureHillshadeLayer(): void {
    if (this.target.hasLayer(RELIEF_HILLSHADE_LAYER)) return;
    this.target.addLayer(
      reliefHillshadeLayerSpec(),
      pickHillshadeBeforeId(this.target.getLayers()),
    );
    this.ownsLayer = true;
  }

  private clear(): void {
    const terrain = this.target.getTerrain();
    if (terrain && terrain.source === RELIEF_SOURCE) this.target.setTerrain(null);
    if (this.target.hasLayer(RELIEF_HILLSHADE_LAYER)) {
      this.target.removeLayer(RELIEF_HILLSHADE_LAYER);
    }
    if (this.target.hasSource(RELIEF_SHADE_SOURCE)) {
      this.target.removeSource(RELIEF_SHADE_SOURCE);
    }
    if (this.target.hasSource(RELIEF_SOURCE)) {
      this.target.removeSource(RELIEF_SOURCE);
    }
    this.ownsLayer = false;
    this.ownsSource = false;
  }
}

function reliefTileCoords(lon: number, lat: number, z: number): { x: number; y: number } | null {
  if (
    !Number.isFinite(lon) ||
    !Number.isFinite(lat) ||
    lon < -180 ||
    lon > 180 ||
    lat < -85 ||
    lat > 85
  ) {
    return null;
  }
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const rad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x >= n || y < 0 || y >= n) return null;
  return { x, y };
}

export function reliefTileUrl(lon: number, lat: number, z = RELIEF_TILE_MAXZOOM): string | null {
  if (!Number.isInteger(z) || z < 0 || z > RELIEF_TILE_MAXZOOM) return null;
  const coords = reliefTileCoords(lon, lat, z);
  if (!coords) return null;
  return RELIEF_TILES_URL.replace('{z}', String(z))
    .replace('{x}', String(coords.x))
    .replace('{y}', String(coords.y));
}

/** Probe one DEM tile before enabling relief so failures keep the normal map untouched. */
export async function probeReliefTile(
  lon: number,
  lat: number,
  options: {
    z?: number;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<boolean> {
  const z = Math.max(0, Math.min(RELIEF_TILE_MAXZOOM, Math.floor(options.z ?? RELIEF_TILE_MAXZOOM)));
  const url = reliefTileUrl(lon, lat, z);
  if (!url) return false;
  const fetchFn = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  if (!fetchFn) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 7000);
  try {
    const res = await fetchFn(url, { signal: controller.signal });
    if (!res.ok) return false;
    const ct = (res.headers?.get?.('content-type') ?? '').toLowerCase();
    if (!ct.includes('image/png')) return false;
    const buf = await res.arrayBuffer();
    return buf.byteLength > 0;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
