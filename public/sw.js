/* Daftari Ledger service worker — offline app shell.
   Navigations are network-first so a newly deployed fix shows on the next
   refresh instead of one load later; hashed assets stay cache-first with a
   background refresh, and the cached index keeps the installed app opening
   without a network. */
const CACHE = 'daftari-ledger-v3';
const APP_SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const network = fetch(request)
    .then((response) => {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
      }
      return response;
    })
    .catch(async () => (await caches.match(request, { ignoreSearch: request.mode === 'navigate' })) || caches.match('./index.html'));

  if (request.mode === 'navigate') {
    // Fresh page first; the cache is only the offline fallback.
    event.respondWith(network);
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => cached || network),
  );
});
