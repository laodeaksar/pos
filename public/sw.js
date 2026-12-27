/*
 * Service Worker manual untuk POS Kasir Offline.
 * - Menyimpan app shell, aset statis build, dan font resmi agar aplikasi siap offline.
 * - Tidak pernah meng-cache endpoint login, sinkronisasi, server function, atau data sensitif.
 * - Tidak memaksa reload di tengah transaksi; pembaruan diterapkan hanya saat kasir siap.
 */
const CACHE_VERSION = 'pos-kasir-v10';
const APP_SHELL_CACHE = `${CACHE_VERSION}-shell`;
const STATIC_ASSET_CACHE = `${CACHE_VERSION}-assets`;
const FONT_CACHE = `${CACHE_VERSION}-fonts`;

const ACTIVE_CACHES = new Set([APP_SHELL_CACHE, STATIC_ASSET_CACHE, FONT_CACHE]);
const FONT_ORIGINS = new Set(['https://fonts.googleapis.com', 'https://fonts.gstatic.com']);

const PRECACHE_URLS = [
  '/login',
  '/kasir',
  '/produk',
  '/riwayat',
  '/laporan',
  '/pengaturan',
  '/manifest.webmanifest',
  '/icon.svg',
  '/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/splash-light.png',
  '/icons/splash-dark.png',
];

function isCacheableFontOrigin(url) {
  return FONT_ORIGINS.has(url.origin);
}

function shouldBypassCache(url) {
  if (isCacheableFontOrigin(url)) return false;
  const path = url.pathname;
  return (
    path.startsWith('/_serverFn') ||
    path.startsWith('/api/') ||
    path.includes('/auth/') ||
    path.includes('/sync') ||
    path.startsWith('/@vite') ||
    path.startsWith('/@react-refresh') ||
    url.origin !== self.location.origin
  );
}

function isStaticAsset(url) {
  return (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    /\.(?:js|mjs|css|woff2?|wasm|png|svg|ico|webp)$/i.test(url.pathname)
  );
}

async function cacheUrlsSafely(cacheName, urls) {
  const cache = await caches.open(cacheName);
  let cachedCount = 0;

  for (const rawUrl of urls) {
    try {
      const parsed = new URL(rawUrl, self.location.origin);
      if (shouldBypassCache(parsed)) continue;
      const response = await fetch(parsed.href, { cache: 'reload' });
      if (response.ok && !response.redirected) {
        await cache.put(parsed.href, response);
        cachedCount += 1;
      }
    } catch {
      // Abaikan URL yang sementara tidak dapat diunduh
    }
  }

  return cachedCount;
}

async function precacheBuildAssets() {
  try {
    const response = await fetch('/precache-manifest.json', { cache: 'reload' });
    if (!response.ok) return 0;
    const urls = await response.json();
    if (!Array.isArray(urls)) return 0;
    return cacheUrlsSafely(STATIC_ASSET_CACHE, urls);
  } catch {
    return 0;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([cacheUrlsSafely(APP_SHELL_CACHE, PRECACHE_URLS), precacheBuildAssets()]),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !ACTIVE_CACHES.has(key))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'PRECACHE_ASSETS' && Array.isArray(data.urls)) {
    const port = event.ports && event.ports[0];
    event.waitUntil(
      (async () => {
        const fontUrls = [];
        const assetUrls = [];
        for (const rawUrl of data.urls) {
          try {
            const parsed = new URL(rawUrl, self.location.origin);
            if (isCacheableFontOrigin(parsed)) {
              fontUrls.push(parsed.href);
            } else {
              assetUrls.push(parsed.href);
            }
          } catch {
            // Abaikan URL tidak valid
          }
        }
        const shellCount = await cacheUrlsSafely(APP_SHELL_CACHE, PRECACHE_URLS);
        const assetCount =
          (await cacheUrlsSafely(STATIC_ASSET_CACHE, assetUrls)) + (await precacheBuildAssets());
        const fontCount = await cacheUrlsSafely(FONT_CACHE, fontUrls);
        if (port) {
          port.postMessage({
            ok: true,
            cacheVersion: CACHE_VERSION,
            cachedCount: shellCount + assetCount + fontCount,
          });
        }
      })(),
    );
    return;
  }

  if (data.type === 'GET_SW_STATUS') {
    const port = event.ports && event.ports[0];
    if (port) {
      port.postMessage({
        ok: true,
        cacheVersion: CACHE_VERSION,
      });
    }
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (shouldBypassCache(url)) return;

  // Font Google (Geist & Geist Mono): Cache-first di ruang cache khusus font
  if (isCacheableFontOrigin(url)) {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (cache) => {
        const cached = await cache.match(request, { ignoreVary: true });
        if (cached) return cached;
        try {
          const response = await fetch(request);
          if (response.ok || response.type === 'opaque') {
            cache.put(request, response.clone());
          }
          return response;
        } catch {
          return new Response('', { status: 504 });
        }
      }),
    );
    return;
  }

  // Navigasi halaman: Network-first saat online, jatuh ke app shell cache saat offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && !response.redirected) {
            const copy = response.clone();
            caches.open(APP_SHELL_CACHE).then((cache) => {
              cache.put(request, copy);
              if (url.pathname === '/kasir') {
                cache.put('/kasir', response.clone());
              }
            });
          }
          return response;
        })
        .catch(async () => {
          const cached =
            (await caches.match(request, { ignoreSearch: true })) ||
            (await caches.match('/kasir')) ||
            (await caches.match('/login'));
          if (cached) return cached;
          return new Response(
            '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>POS Kasir Offline</title></head><body style="font-family:system-ui;padding:24px;line-height:1.5"><h1>Mode Offline</h1><p>Halaman ini belum tersimpan di perangkat. Sambungkan internet sekali lalu buka layar Kasir agar aplikasi siap digunakan tanpa internet.</p></body></html>',
            { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
          );
        }),
    );
    return;
  }

  // Aset statis build, CSS, font lokal, dan ikon: Cache-first dengan pembaruan latar belakang
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.open(STATIC_ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request, { ignoreVary: true });
        const networkPromise = fetch(request)
          .then((response) => {
            if (response.ok && !response.redirected) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => undefined);

        return cached || (await networkPromise) || new Response('', { status: 504 });
      }),
    );
  }
});
