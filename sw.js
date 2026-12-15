const CACHE_NAME = 'northstar-stem-v2';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './src/styles.css',
  './src/app.js',
  './src/speech.js',
  './src/domain/learning.js',
  './src/domain/storage.js',
  './src/data/chapters.js',
  './src/data/index.js',
  './src/data/math-algebra.js',
  './src/data/math-algebra-ext.js',
  './src/data/math-linear-functions.js',
  './src/data/math-linear-functions-ext.js',
  './src/data/math-geometry-trig.js',
  './src/data/math-geometry-trig-ext.js',
  './src/data/math-number-finance.js',
  './src/data/math-number-finance-ext.js',
  './src/data/math-stats-prob.js',
  './src/data/math-stats-prob-ext.js',
  './src/data/sci-biology.js',
  './src/data/sci-biology-ext.js',
  './src/data/sci-chemistry.js',
  './src/data/sci-chemistry-ext.js',
  './src/data/sci-physics.js',
  './src/data/sci-physics-ext.js',
  './src/data/sci-earth-space.js',
  './src/data/sci-earth-space-ext.js',
  './src/data/sci-inquiry.js',
  './src/data/sci-inquiry-ext.js',
  './src/data/stem-exam-verbs-a.js',
  './src/data/stem-exam-verbs-b.js',
  './src/data/stem-lab-units-a.js',
  './src/data/stem-lab-units-b.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return res;
      });
    })
  );
});
