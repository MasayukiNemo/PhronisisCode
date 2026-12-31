const CACHE_NAME = 'vzfit-map-v3';
const CACHE_PREFIX = 'vzfit-map-';
const MAX_CACHE_ENTRIES = 3000;
let planetVersion = '';

function isVectorTileResponse(res) {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct) return true;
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

function isJsonResponse(res) {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return !ct.includes('text/html');
}

function canCache(url, res, isStyleOrMeta) {
  if (!res || !(res.ok || res.type === 'opaque')) return false;
  if (res.type === 'opaque') return true;
  return isStyleOrMeta ? isJsonResponse(res) : isVectorTileResponse(res);
}

function planetPrefix(url) {
  const match = /^\/planet\/([^/]+)\//.exec(url.pathname);
  return match ? `/planet/${match[1]}/` : '';
}

async function pruneCache(cache) {
  const keys = await cache.keys();
  const excess = keys.length - MAX_CACHE_ENTRIES;
  if (excess <= 0) return;
  await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
}

async function dropOldPlanetVersions(cache, url) {
  const prefix = planetPrefix(url);
  if (!prefix) return;
  if (planetVersion === prefix) return;
  planetVersion = prefix;
  const keys = await cache.keys();
  await Promise.all(
    keys
      .filter((key) => {
        try {
          const keyUrl = new URL(key.url);
          return (
            keyUrl.hostname === 'tiles.openfreemap.org' &&
            keyUrl.pathname.startsWith('/planet/') &&
            !keyUrl.pathname.startsWith(prefix)
          );
        } catch {
          return false;
        }
      })
      .map((key) => cache.delete(key)),
  );
}

async function storeResponse(cache, req, url, res, isStyleOrMeta) {
  try {
    await cache.put(req, res.clone());
    if (!isStyleOrMeta) await dropOldPlanetVersions(cache, url);
    await pruneCache(cache);
  } catch {
    /* quota or Cache API errors must not break the response */
  }
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

// Tiles/glyphs/sprites: cache-first for offline use. Style/planet metadata: network-first so
// updated styles are picked up online while the cached copy still works offline.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (url.hostname !== 'tiles.openfreemap.org') return;
  const isStyleOrMeta = url.pathname.startsWith('/styles/') || url.pathname === '/planet';

  // Keep the worker alive for cache writes started asynchronously inside respondWith.
  let resolveCacheWrite;
  const cacheWriteDone = new Promise((resolve) => {
    resolveCacheWrite = resolve;
  });
  event.waitUntil(cacheWriteDone);

  event.respondWith(
    (async () => {
      try {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(req, { ignoreVary: true });
        if (isStyleOrMeta) {
          try {
            const res = await fetch(req);
            if (canCache(url, res, true)) {
              resolveCacheWrite(storeResponse(cache, req, url, res, true));
            } else {
              resolveCacheWrite();
            }
            return res;
          } catch (err) {
            resolveCacheWrite();
            if (cached) return cached;
            const fallback = await cache.match(req, { ignoreSearch: true });
            if (fallback) return fallback;
            throw err;
          }
        }
        if (cached) {
          resolveCacheWrite();
          return cached;
        }
        try {
          const res = await fetch(req);
          if (canCache(url, res, false)) {
            resolveCacheWrite(storeResponse(cache, req, url, res, false));
          } else {
            resolveCacheWrite();
          }
          return res;
        } catch (err) {
          resolveCacheWrite();
          const fallback = await cache.match(req, { ignoreSearch: true });
          if (fallback) return fallback;
          throw err;
        }
      } catch (err) {
        resolveCacheWrite();
        throw err;
      }
    })(),
  );
});
