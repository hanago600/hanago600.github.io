// Lightweight offline Service Worker for Learn Hub
const CACHE_NAME = 'learn-hub-v29';

const CORE_ASSETS = [
    '/',
    '/index.html',
    '/404.html',
    '/css/themes.css?v=24',
    '/css/hub.css?v=22',
    '/js/site-common.js?v=24',
    '/morse/',
    '/morse/index.html',
    '/morse/css/styles.css?v=29',
    '/morse/js/morse-data.js?v=11',
    '/morse/js/curriculum.js?v=27',
    '/morse/js/audio.js?v=25',
    '/morse/js/storage.js?v=25',
    '/morse/js/i18n.js?v=28',
    '/morse/js/app.js?v=29',
    '/ham-guide/',
    '/ham-guide/index.html',
    '/ham-guide/css/styles.css?v=22',
    '/cw-defense/',
    '/cw-defense/index.html',
    '/cw-defense/css/styles.css?v=22',
    '/cw-defense/js/game-engine.js?v=15',
    '/cw-defense/js/sfx.js?v=15',
    '/cw-defense/js/renderer.js?v=22',
    '/cw-defense/js/app.js?v=21',
    '/signal/',
    '/signal/index.html',
    '/signal/css/styles.css?v=22',
    '/signal/js/morse-codec.js?v=17',
    '/signal/js/dispatch-crypto.js?v=17',
    '/signal/js/wav-encoder.js?v=17',
    '/signal/js/app.js?v=21',
    '/keyer/',
    '/keyer/index.html',
    '/keyer/css/styles.css?v=22',
    '/keyer/js/keyer-engine.js?v=18',
    '/keyer/js/oscilloscope.js?v=22',
    '/keyer/js/app.js?v=21',
    '/site.webmanifest',
    '/assets/favicon-48.png',
    '/assets/icon-192.png',
    '/assets/icon-512.png'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(CORE_ASSETS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    if (event.request.method !== 'GET') return;

    const url = new URL(event.request.url);
    if (url.origin !== self.location.origin) return;

    // Network-first for HTML navigations so updates propagate promptly; cache fallback offline
    if (event.request.mode === 'navigate') {
        event.respondWith(
            fetch(event.request)
                .then((response) => {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
                    return response;
                })
                .catch(() => caches.match(event.request).then((res) => res || caches.match('/index.html')))
        );
        return;
    }

    // Stale-while-revalidate for static local assets
    event.respondWith(
        caches.match(event.request).then((cached) => {
            const networkFetch = fetch(event.request)
                .then((response) => {
                    if (response && response.status === 200) {
                        const copy = response.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
                    }
                    return response;
                })
                .catch(() => cached);

            return cached || networkFetch;
        })
    );
});
