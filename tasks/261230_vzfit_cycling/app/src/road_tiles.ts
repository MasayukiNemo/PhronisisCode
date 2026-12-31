/**
 * Direct OpenFreeMap vector-tile loader for free-ride main roads. The map viewport at high ride
 * zoom only keeps a few tiles loaded, so the free ride explicitly prefetches the 3x3 z14 tile
 * ring around the rider (through the same Service Worker cache) and decodes `transportation`.
 */
import { PbfReader } from 'pbf';
import { VectorTile } from '@mapbox/vector-tile';
import { FREE_RIDE } from './config';
import type { RoadFeatureLike } from './free_ride';

export function roadTileUrl(template: string, z: number, x: number, y: number): string {
  return template
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
}

function normalize(v: unknown): string {
  return typeof v === 'string' ? v.trim().toLowerCase() : '';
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
  timeoutMs = 6000,
): Promise<RoadFeatureLike[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(roadTileUrl(template, z, x, y), { signal: controller.signal });
    if (!res.ok) throw new Error(`road tile HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    return decodeRoadTile(buf, z, x, y, true);
  } finally {
    clearTimeout(timer);
  }
}
