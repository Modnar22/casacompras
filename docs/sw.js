/* CasaCompras - service worker (PWA offline) */
const CACHE = 'casacompras-v2';
const ASSETS = [
    './',
    './index.html',
    './css/styles.css',
    './js/storage.js',
    './js/sync.js',
    './js/app.js',
    './assets/icon-192.png',
    './assets/icon-512.png',
    './manifest.webmanifest'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE)
            .then(cache => cache.addAll(ASSETS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const url = new URL(event.request.url);
    if (url.origin !== self.location.origin || url.pathname.includes('/api/')) return;

    event.respondWith(
        caches.match(event.request).then(cached => {
            if (cached) return cached;
            return fetch(event.request)
                .then(response => {
                    const copy = response.clone();
                    caches.open(CACHE).then(cache => cache.put(event.request, copy));
                    return response;
                })
                .catch(() => caches.match('./index.html'));
        })
    );
});
