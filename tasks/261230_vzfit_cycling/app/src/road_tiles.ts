/**
 * Direct OpenFreeMap vector-tile loader for free-ride main roads. The map viewport at high ride
 * zoom only keeps a few tiles loaded, so the free ride explicitly prefetches the 3x3 tile ring
 * around the rider (through the same Service Worker cache) and decodes `transportation`.
 * Tile zoom follows the style source maxzoom (currently z14 for OpenFreeMap Liberty).
 */
import { PbfReader } from 'pbf';
import { VectorTile } from '@mapbox/vector-tile';
import { FREE_RIDE } from './config';
import type { RoadFeatureLike } from './free_ride';

export class RoadTileHttpError extends Error {
  readonly status: number;
  readonly retryAfterMs?: number;

  constructor(status: number, retryAfterMs?: number) {
    super(`road tile HTTP ${status}`);
    this.name = 'RoadTileHttpError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

export function roadTileUrl(template: string, z: number, x: number, y: number): string {
  return template
    .replaceAll('{z}', String(z))
    .replaceAll('{x}', String(x))
    .replaceAll('{y}', String(y));
}

function normalize(v: unknown): string {
  return typeof v === 'string' ? v.trim().toLowerCase() : '';
}

/** Accept common vector-tile / protobuf content types; reject HTML/JSON captive-portal pages. */
export function isVectorTileContentType(value: string | null | undefined): boolean {
  if (!value || !value.trim()) return true;
  const ct = value.toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) {
    return false;
  }
  return (
    ct.includes('application/vnd.mapbox-vector-tile') ||
    ct.includes('application/x-protobuf') ||
    ct.includes('application/protobuf') ||
    ct.includes('application/octet-stream') ||
    ct.includes('application/x-gzip') ||
    ct.includes('application/gzip')
  );
}

/** Remove a broken tile response from any app map cache so the next request hits the network. */
export async function removeCachedRoadTile(url: string): Promise<void> {
  const cacheStorage = typeof caches !== 'undefined' ? caches : undefined;
  if (!cacheStorage) return;
  try {
    const names = await cacheStorage.keys();
    await Promise.all(
      names
        .filter((name) => name.startsWith('vzfit-map-'))
        .map(async (name) => {
          const cache = await cacheStorage.open(name);
          await cache.delete(url);
        }),
    );
  } catch {
    /* Cache API can be unavailable (private mode etc.) */
  }
}

export function decodeRoadTile(
  data: ArrayBuffer | Uint8Array,
  z: number,
  x: number,
  y: number,
  strict = false,
): RoadFeatureLike[] {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let tile: VectorTile;
  try {
    tile = new VectorTile(new PbfReader(bytes));
  } catch (e) {
    if (strict) throw e;
    return [];
  }
  const layer = tile.layers['transportation'];
  if (!layer) return [];
  const out: RoadFeatureLike[] = [];
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i);
    if (f.type !== 2) continue; // LineString / MultiLineString only
    const props = f.properties as Record<string, unknown>;
    if (!FREE_RIDE.allowedClasses.includes(normalize(props.class))) continue;
    try {
      const gj = f.toGeoJSON(x, y, z) as {
        geometry?: { type?: string; coordinates?: unknown } | null;
      };
      if (!gj?.geometry) continue;
      out.push({
        id: f.id,
        properties: props,
        geometry: gj.geometry,
        tile: { z, x, y },
      });
    } catch {
      /* skip malformed feature */
    }
  }
  return out;
}

export async function fetchRoadTile(
  template: string,
  z: number,
  x: number,
  y: number,
  timeoutMs: number = FREE_RIDE.tileFetchTimeoutMs,
): Promise<RoadFeatureLike[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const url = roadTileUrl(template, z, x, y);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      let retryAfterMs: number | undefined;
      if (res.status === 429) {
        const header = res.headers?.get?.('retry-after');
        const seconds = header ? Number(header) : NaN;
        if (Number.isFinite(seconds) && seconds >= 0) retryAfterMs = seconds * 1000;
      }
      throw new RoadTileHttpError(res.status, retryAfterMs);
    }
    const contentType = res.headers?.get?.('content-type') ?? null;
    if (!isVectorTileContentType(contentType)) {
      await removeCachedRoadTile(url);
      throw new Error(`road tile invalid content-type: ${contentType}`);
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0) {
      await removeCachedRoadTile(url);
      throw new Error('road tile empty body');
    }
    try {
      return decodeRoadTile(buf, z, x, y, true);
    } catch (e) {
      await removeCachedRoadTile(url);
      throw e;
    }
  } finally {
    clearTimeout(timer);
  }
}
