const CACHE_NAME = 'vzfit-map-v2';
const CACHE_PREFIX = 'vzfit-map-';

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
            if (res && (res.ok || res.type === 'opaque')) {
              resolveCacheWrite(cache.put(req, res.clone()).catch(() => {}));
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
          if (res && (res.ok || res.type === 'opaque')) {
            resolveCacheWrite(cache.put(req, res.clone()).catch(() => {}));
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
