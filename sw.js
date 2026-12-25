// Lightweight offline Service Worker for Learn Hub
const CACHE_NAME = 'learn-hub-v21';

const CORE_ASSETS = [
    '/',
    '/index.html',
    '/css/hub.css?v=10',
    '/js/site-common.js?v=10',
    '/js/site-common.js?v=11',
    '/js/site-common.js?v=20',
    '/morse/',
    '/morse/index.html',
    '/morse/css/styles.css?v=20',
    '/morse/js/morse-data.js?v=10',
    '/morse/js/morse-data.js?v=11',
    '/morse/js/audio.js?v=21',
    '/morse/js/storage.js?v=10',
    '/morse/js/i18n.js?v=10',
    '/morse/js/i18n.js?v=11',
    '/morse/js/i18n.js?v=15',
    '/morse/js/i18n.js?v=17',
    '/morse/js/i18n.js?v=18',
    '/morse/js/i18n.js?v=19',
    '/morse/js/app.js?v=21',
    '/ham-guide/',
    '/ham-guide/index.html',
    '/ham-guide/css/styles.css?v=11',
    '/cw-defense/',
    '/cw-defense/index.html',
    '/cw-defense/css/styles.css?v=20',
    '/cw-defense/js/game-engine.js?v=15',
    '/cw-defense/js/sfx.js?v=15',
    '/cw-defense/js/renderer.js?v=15',
    '/cw-defense/js/app.js?v=21',
    '/signal/',
    '/signal/index.html',
    '/signal/css/styles.css?v=20',
    '/signal/js/morse-codec.js?v=17',
    '/signal/js/dispatch-crypto.js?v=17',
    '/signal/js/wav-encoder.js?v=17',
    '/signal/js/app.js?v=21',
    '/keyer/',
    '/keyer/index.html',
    '/keyer/css/styles.css?v=20',
    '/keyer/js/keyer-engine.js?v=18',
    '/keyer/js/oscilloscope.js?v=19',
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
