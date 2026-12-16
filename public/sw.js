/*
 * Service Worker manual untuk POS Kasir Offline.
 * - Menyimpan app shell & aset statis agar aplikasi tetap bisa dibuka saat offline.
 * - Tidak pernah meng-cache endpoint login, sinkronisasi, atau API sensitif.
 * - Tidak memaksa reload di tengah transaksi; pembaruan diterapkan saat kasir siap.
 */
const CACHE_VERSION = 'pos-kasir-v1';
const APP_SHELL_CACHE = `${CACHE_VERSION}-shell`;
const STATIC_ASSET_CACHE = `${CACHE_VERSION}-assets`;

const PRECACHE_URLS = [
  '/',
  '/kasir',
  '/produk',
  '/manifest.webmanifest',
  '/icon.svg',
  '/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_SHELL_CACHE).then(async (cache) => {
      for (const url of PRECACHE_URLS) {
        try {
          const response = await fetch(url, { cache: 'reload' });
          if (response.ok) {
            await cache.put(url, response);
          }
        } catch {
          // Abaikan URL yang belum tersedia saat dev; akan di-cache saat pertama dibuka
        }
      }
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== APP_SHELL_CACHE && key !== STATIC_ASSET_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function shouldBypassCache(url) {
  const path = url.pathname;
  return (
    path.startsWith('/_serverFn') ||
    path.startsWith('/api/') ||
    path.includes('/auth/') ||
    path.includes('/sync') ||
    url.origin !== self.location.origin
  );
}

function isStaticAsset(url) {
  return (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    /\.(?:js|css|woff2?|png|svg|ico|webp)$/i.test(url.pathname)
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (shouldBypassCache(url)) return;

  // Navigasi halaman: Network-first agar saat online selalu segar, jatuh ke cache saat offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(APP_SHELL_CACHE).then((cache) => {
              cache.put(request, copy);
              cache.put('/kasir', response.clone());
            });
          }
          return response;
        })
        .catch(async () => {
          const cached =
            (await caches.match(request)) ||
            (await caches.match('/kasir')) ||
            (await caches.match('/'));
          if (cached) return cached;
          return new Response(
            '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>POS Kasir Offline</title></head><body style="font-family:system-ui;padding:24px"><h1>Sedang Offline</h1><p>Halaman ini belum tersimpan di perangkat. Buka halaman Kasir saat online minimal sekali agar dapat dipakai tanpa internet.</p></body></html>',
            { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
          );
        }),
    );
    return;
  }

  // Aset statis build & ikon: Cache-first dengan pembaruan latar belakang
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.open(STATIC_ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response.ok) {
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
