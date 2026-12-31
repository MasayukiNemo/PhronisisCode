/** Keep in sync with CACHE_NAME in public/sw.js (bump both on cache format changes). */
export const MAP_CACHE_NAME = 'vzfit-map-v2';

const TILE_HOST = 'tiles.openfreemap.org';
const PLANET_META_URL = 'https://tiles.openfreemap.org/planet';
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const DEFAULT_TILE_TEMPLATE =
  'https://tiles.openfreemap.org/planet/20261227_080001_pt/{z}/{x}/{y}.pbf';
const CACHE_ZOOMS = [9, 10, 11, 12, 13, 14];
const FETCH_TIMEOUT_MS = 10000;
// Central Nagoya (about 20km x 17km). At z9-14 this is 159 vector tiles,
// comfortably within OpenFreeMap's offline limits (max 3,000 tiles / 50 MB / 4 parallel).
const BBOX = { west: 136.84, south: 35.07, east: 137.05, north: 35.23 };
const MAX_TILES = 3000;
const MAX_BYTES = 50 * 1024 * 1024;
const CONCURRENCY = 4;
const STATUS_KEY = 'vzfit.mapcache.v1';

export interface MapCacheStatus {
  done: boolean;
  tiles: number;
  bytes: number;
  at: number;
}

function lonToTileX(lon: number, z: number): number {
  return Math.floor(((lon + 180) / 360) * 2 ** z);
}

function latToTileY(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** z);
}

export function nagoyaTileCount(): number {
  let total = 0;
  for (const z of CACHE_ZOOMS) {
    const x0 = lonToTileX(BBOX.west, z);
    const x1 = lonToTileX(BBOX.east, z);
    const y0 = latToTileY(BBOX.north, z);
    const y1 = latToTileY(BBOX.south, z);
    total += (x1 - x0 + 1) * (y1 - y0 + 1);
  }
  return total;
}

function tileUrls(template: string): string[] {
  const urls: string[] = [];
  for (const z of CACHE_ZOOMS) {
    const x0 = lonToTileX(BBOX.west, z);
    const x1 = lonToTileX(BBOX.east, z);
    const y0 = latToTileY(BBOX.north, z);
    const y1 = latToTileY(BBOX.south, z);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        urls.push(
          template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)),
        );
      }
    }
  }
  return urls;
}

export function loadMapCacheStatus(): MapCacheStatus | null {
  try {
    const raw = localStorage.getItem(STATUS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<MapCacheStatus> | null;
    if (!p || typeof p.tiles !== 'number' || typeof p.bytes !== 'number') return null;
    return { done: true, tiles: p.tiles, bytes: p.bytes, at: typeof p.at === 'number' ? p.at : 0 };
  } catch {
    return null;
  }
}

async function fetchWithTimeout(input: RequestInfo | URL): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(input, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Download Nagoya tiles (z9-14) into Cache Storage, respecting OpenFreeMap offline limits. */
export async function precacheNagoya(
  onProgress?: (done: number, total: number, bytes: number) => void,
): Promise<MapCacheStatus> {
  if (typeof caches === 'undefined') throw new Error('このブラウザはキャッシュAPI非対応です');
  const cache = await caches.open(MAP_CACHE_NAME);
  let template = DEFAULT_TILE_TEMPLATE;
  try {
    const metaRes = await fetchWithTimeout(PLANET_META_URL);
    if (metaRes.ok) {
      const meta = (await metaRes.json()) as { tiles?: string[] };
      if (meta.tiles?.[0]) template = meta.tiles[0];
    }
  } catch {
    /* use default template */
  }
  try {
    const styleRes = await fetchWithTimeout(STYLE_URL);
    if (styleRes.ok) await cache.put(STYLE_URL, styleRes.clone());
  } catch {
    /* ignore style prefetch failures */
  }
  const urls = tileUrls(template).slice(0, MAX_TILES);
  let next = 0;
  let done = 0;
  let tiles = 0;
  let bytes = 0;

  const worker = async (): Promise<void> => {
    for (;;) {
      if (bytes >= MAX_BYTES) return;
      const i = next++;
      if (i >= urls.length) return;
      const url = urls[i];
      try {
        const hit = await cache.match(url);
        if (hit) {
          const buf = await hit.arrayBuffer();
          bytes += buf.byteLength;
          tiles++;
        } else {
          const res = await fetchWithTimeout(url);
          if (res.ok) {
            const copy = res.clone();
            const buf = await copy.arrayBuffer();
            if (bytes + buf.byteLength <= MAX_BYTES) {
              await cache.put(url, res);
              bytes += buf.byteLength;
              tiles++;
            }
          }
        }
      } catch {
        /* skip failed tile and continue */
      }
      done++;
      onProgress?.(done, urls.length, bytes);
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, urls.length) }, () => worker()));
  const status: MapCacheStatus = { done: tiles > 0, tiles, bytes, at: Date.now() };
  try {
    localStorage.setItem(STATUS_KEY, JSON.stringify(status));
  } catch {
    /* ignore */
  }
  return status;
}

/** Actual number of cached map tiles in Cache Storage (0 when unavailable). */
export async function cachedMapTileCount(): Promise<number> {
  if (typeof caches === 'undefined') return 0;
  try {
    const cache = await caches.open(MAP_CACHE_NAME);
    const keys = await cache.keys();
    return keys.filter((req) => {
      try {
        return new URL(req.url).hostname === TILE_HOST && req.url.endsWith('.pbf');
      } catch {
        return false;
      }
    }).length;
  } catch {
    return 0;
  }
}
