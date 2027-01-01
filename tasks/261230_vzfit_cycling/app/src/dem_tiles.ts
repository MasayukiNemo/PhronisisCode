/**
 * Direct AWS Terrain Tiles (Terrarium) elevation cache for free-ride relief physics/profile.
 * Only used for free rides started while the relief experiment is enabled.
 */
import type { RoadTileRef } from './free_ride';
import { RELIEF_TILE_MAXZOOM, RELIEF_TILES_URL } from './relief';
import type { RouteData, TrackPoint } from './route';

export const DEM_TILE_Z = RELIEF_TILE_MAXZOOM;
export const DEM_TILE_SIZE = 256;
export const DEM_CACHE_MAX_TILES = 48;
export const DEM_RETRY_MS = 15000;
/** Resample spacing for the free-ride elevation profile so it follows the DEM mesh, not just road vertices. */
export const DEM_PROFILE_STEP_M = 10;

export interface DemTile {
  z: number;
  x: number;
  y: number;
  size: number;
  elevations: Float32Array;
}

export type DemTileLoader = (tile: RoadTileRef) => Promise<DemTile | null>;

export function demTileUrl(tile: RoadTileRef): string {
  return RELIEF_TILES_URL.replace('{z}', String(tile.z))
    .replace('{x}', String(tile.x))
    .replace('{y}', String(tile.y));
}

export function lonLatToDemTile(
  lon: number,
  lat: number,
  z = DEM_TILE_Z,
): RoadTileRef | null {
  if (
    !Number.isFinite(lon) ||
    !Number.isFinite(lat) ||
    lon < -180 ||
    lon > 180 ||
    lat < -85.05112878 ||
    lat > 85.05112878 ||
    !Number.isInteger(z) ||
    z < 0 ||
    z > 22
  ) {
    return null;
  }
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const rad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x >= n || y < 0 || y >= n) {
    return null;
  }
  return { z, x, y };
}

export function demTilesAroundPoint(
  lon: number,
  lat: number,
  radius = 1,
  z = DEM_TILE_Z,
): RoadTileRef[] {
  const center = lonLatToDemTile(lon, lat, z);
  if (!center) return [];
  const n = 2 ** z;
  const r = Math.max(0, Math.min(2, Math.floor(radius)));
  const out: RoadTileRef[] = [];
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const x = ((center.x + dx) % n + n) % n;
      const y = center.y + dy;
      if (y < 0 || y >= n) continue;
      out.push({ z, x, y });
    }
  }
  return out;
}

/** Convert road-tile refs (usually z14) to the covering DEM tile refs at DEM_TILE_Z. */
export function demTilesForRoadTiles(tiles: readonly RoadTileRef[]): RoadTileRef[] {
  const out = new Map<string, RoadTileRef>();
  for (const tile of tiles) {
    if (!tile || !Number.isFinite(tile.z) || !Number.isFinite(tile.x) || !Number.isFinite(tile.y)) {
      continue;
    }
    if (tile.z === DEM_TILE_Z) {
      out.set(`${tile.z}/${tile.x}/${tile.y}`, { z: tile.z, x: tile.x, y: tile.y });
    } else if (tile.z < DEM_TILE_Z) {
      const scale = 2 ** (DEM_TILE_Z - tile.z);
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const x = tile.x * scale + dx;
          const y = tile.y * scale + dy;
          out.set(`${DEM_TILE_Z}/${x}/${y}`, { z: DEM_TILE_Z, x, y });
        }
      }
    } else {
      const shift = tile.z - DEM_TILE_Z;
      const x = Math.floor(tile.x / 2 ** shift);
      const y = Math.floor(tile.y / 2 ** shift);
      out.set(`${DEM_TILE_Z}/${x}/${y}`, { z: DEM_TILE_Z, x, y });
    }
  }
  return Array.from(out.values());
}

/** Decode Terrarium RGBA pixels: R*256 + G + B/256 - 32768 meters. */
export function decodeTerrariumRgba(rgba: Uint8ClampedArray | Uint8Array, size: number): Float32Array {
  const count = Math.min(size * size, Math.floor(rgba.length / 4));
  const out = new Float32Array(size * size);
  for (let i = 0; i < count; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    out[i] = r * 256 + g + b / 256 - 32768;
  }
  return out;
}

export function sampleDemTile(tile: DemTile, lon: number, lat: number): number | null {
  const coord = lonLatToDemTile(lon, lat, tile.z);
  if (!coord || coord.x !== tile.x || coord.y !== tile.y) return null;
  const size = tile.size;
  if (size <= 0 || tile.elevations.length < size * size) return null;
  const n = 2 ** tile.z;
  const fx = ((lon + 180) / 360) * n - tile.x;
  const rad = (lat * Math.PI) / 180;
  const fy =
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n - tile.y;
  if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return null;
  const u = Math.max(0, Math.min(size - 1, fx * size - 0.5));
  const v = Math.max(0, Math.min(size - 1, fy * size - 0.5));
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const x1 = Math.min(size - 1, x0 + 1);
  const y1 = Math.min(size - 1, y0 + 1);
  const tx = u - x0;
  const ty = v - y0;
  const e00 = tile.elevations[y0 * size + x0];
  const e10 = tile.elevations[y0 * size + x1];
  const e01 = tile.elevations[y1 * size + x0];
  const e11 = tile.elevations[y1 * size + x1];
  const top = e00 + (e10 - e00) * tx;
  const bottom = e01 + (e11 - e01) * tx;
  return top + (bottom - top) * ty;
}

async function decodePngBlob(blob: Blob): Promise<Uint8ClampedArray> {
  if (typeof createImageBitmap !== 'function') throw new Error('createImageBitmap unavailable');
  const bitmap = await createImageBitmap(blob);
  try {
    let canvas: HTMLCanvasElement | OffscreenCanvas;
    if (typeof OffscreenCanvas !== 'undefined') {
      canvas = new OffscreenCanvas(DEM_TILE_SIZE, DEM_TILE_SIZE);
    } else {
      const el = document.createElement('canvas');
      el.width = DEM_TILE_SIZE;
      el.height = DEM_TILE_SIZE;
      canvas = el;
    }
    const ctx = canvas.getContext('2d') as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!ctx) throw new Error('2d context unavailable');
    ctx.drawImage(bitmap, 0, 0, DEM_TILE_SIZE, DEM_TILE_SIZE);
    return ctx.getImageData(0, 0, DEM_TILE_SIZE, DEM_TILE_SIZE).data;
  } finally {
    bitmap.close?.();
  }
}

export async function loadDemTileFromNetwork(
  tile: RoadTileRef,
  timeoutMs = 7000,
): Promise<DemTile | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(demTileUrl(tile), { signal: controller.signal });
    if (!res.ok) return null;
    const ct = (res.headers?.get?.('content-type') ?? '').toLowerCase();
    if (ct && !ct.includes('image/png')) return null;
    const blob = await res.blob();
    if (blob.size === 0) return null;
    const rgba = await decodePngBlob(blob);
    const elevations = decodeTerrariumRgba(rgba, DEM_TILE_SIZE);
    return { z: tile.z, x: tile.x, y: tile.y, size: DEM_TILE_SIZE, elevations };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resample a route for the elevation profile with DEM elevations between the existing vertices.
 * OSM road vertices at z14 are sparse, so linear interpolation between vertices misses hills that
 * the 3D terrain shows. Original cumulative distances are preserved (no route/engine change).
 */
export function densifyRouteWithDem(
  route: RouteData,
  elevationAt: (lon: number, lat: number) => number | null,
  stepM = DEM_PROFILE_STEP_M,
): RouteData {
  if (route.points.length < 2 || route.cum.length < 2 || route.total <= 0) return route;
  const step = Number.isFinite(stepM) && stepM >= 1 ? stepM : DEM_PROFILE_STEP_M;
  const points: TrackPoint[] = [{ ...route.points[0] }];
  const cum: number[] = [route.cum[0] ?? 0];
  for (let i = 0; i + 1 < route.points.length; i++) {
    const a = route.points[i];
    const b = route.points[i + 1];
    const ca = route.cum[i] ?? 0;
    const cb = route.cum[i + 1] ?? ca;
    const segLen = Math.max(0, cb - ca);
    const count = Math.max(1, Math.ceil(segLen / step));
    for (let k = 1; k <= count; k++) {
      const t = k / count;
      if (k === count) {
        points.push({ ...b });
        cum.push(cb);
        break;
      }
      const lon = a.lon + (b.lon - a.lon) * t;
      const lat = a.lat + (b.lat - a.lat) * t;
      const sampled = elevationAt(lon, lat);
      const ele =
        sampled !== null && Number.isFinite(sampled)
          ? sampled
          : a.ele + (b.ele - a.ele) * t;
      points.push({ lon, lat, ele });
      cum.push(ca + segLen * t);
    }
  }
  let ascent = 0;
  for (let i = 1; i < points.length; i++) {
    ascent += Math.max(0, points[i].ele - points[i - 1].ele);
  }
  return {
    ...route,
    points,
    cum,
    total: route.total,
    ascent,
    revision: (route.revision ?? 0) + 1,
  };
}

/** Small LRU cache of decoded DEM tiles with a retry backoff for failed tiles. */
export class DemTileCache {
  private readonly tiles = new Map<string, DemTile>();
  private readonly pending = new Map<string, Promise<DemTile | null>>();
  private readonly failedAt = new Map<string, number>();

  constructor(
    private readonly loader: DemTileLoader = (tile) => loadDemTileFromNetwork(tile),
    private readonly maxTiles: number = DEM_CACHE_MAX_TILES,
    private readonly retryMs: number = DEM_RETRY_MS,
    private readonly now: () => number = () => Date.now(),
  ) {}

  async ensureTiles(tiles: readonly RoadTileRef[]): Promise<void> {
    const required = demTilesForRoadTiles(tiles);
    const now = this.now();
    const waits: Promise<unknown>[] = [];
    const jobs: RoadTileRef[] = [];
    for (const tile of required) {
      const key = `${tile.z}/${tile.x}/${tile.y}`;
      if (this.tiles.has(key)) continue;
      const pending = this.pending.get(key);
      if (pending) {
        waits.push(pending);
        continue;
      }
      const failed = this.failedAt.get(key);
      if (failed !== undefined && now - failed < this.retryMs) continue;
      jobs.push(tile);
    }
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < jobs.length) {
        const tile = jobs[next++];
        await this.load(tile);
      }
    };
    for (let i = 0; i < Math.min(4, jobs.length); i++) waits.push(worker());
    await Promise.all(waits);
  }

  /**
   * Wait at most maxWaitMs for the tiles. Loading keeps running in the background after a
   * timeout so the next call can pick up the cached result without blocking the ride.
   */
  async ensureTilesWithin(
    tiles: readonly RoadTileRef[],
    maxWaitMs: number,
  ): Promise<boolean> {
    const required = demTilesForRoadTiles(tiles);
    const allLoaded = (): boolean =>
      required.every((t) => this.tiles.has(`${t.z}/${t.x}/${t.y}`));
    if (allLoaded()) return true;
    if (!(maxWaitMs > 0)) return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const finished = await Promise.race([
        this.ensureTiles(tiles).then(() => true),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => resolve(false), maxWaitMs);
        }),
      ]);
      // Loader failures resolve ensureTiles without throwing, so verify the cache rather
      // than trusting completion.
      return finished && allLoaded();
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  private async load(tile: RoadTileRef): Promise<void> {
    const key = `${tile.z}/${tile.x}/${tile.y}`;
    if (this.tiles.has(key)) return;
    let pending = this.pending.get(key);
    if (!pending) {
      pending = this.loader(tile)
        .then((loaded) => {
          if (!loaded) {
            this.failedAt.set(key, this.now());
            return null;
          }
          this.failedAt.delete(key);
          this.tiles.delete(key);
          this.tiles.set(key, loaded);
          while (this.tiles.size > this.maxTiles) {
            const oldest = this.tiles.keys().next().value as string | undefined;
            if (oldest === undefined) break;
            this.tiles.delete(oldest);
          }
          return loaded;
        })
        .catch(() => {
          this.failedAt.set(key, this.now());
          return null;
        })
        .finally(() => {
          this.pending.delete(key);
        });
      this.pending.set(key, pending);
    }
    await pending;
  }

  elevationAt(lon: number, lat: number): number | null {
    const coord = lonLatToDemTile(lon, lat);
    if (!coord) return null;
    const tile = this.tiles.get(`${coord.z}/${coord.x}/${coord.y}`);
    if (!tile) return null;
    return sampleDemTile(tile, lon, lat);
  }

  clear(): void {
    this.tiles.clear();
    this.pending.clear();
    this.failedAt.clear();
  }
}
