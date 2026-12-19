const CACHE_NAME = 'mygame-update-v23-network-first';
const ASSETS = [
  './',
  './index.html',
  './levels.js',
  './game.js',
  './manifest.json',
  './icon.svg'
];

// Install: simpan aset inti ke cache dan langsung aktifkan tanpa menunggu tab ditutup
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

// Activate: hapus semua cache versi lama & langsung ambil alih kontrol halaman
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Fetch: Network-First untuk file aplikasi lokal agar HTML & JS selalu sinkron, fallback ke cache saat offline
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // Jangan pernah intercept download file APK atau request API Google Apps Script
  if (
    url.pathname === '/download-apk' ||
    url.pathname === '/MyGame.apk' ||
    url.hostname.includes('script.google.com') ||
    url.hostname.includes('googleusercontent.com') ||
    url.hostname.includes('github.com')
  ) {
    return;
  }

  // Navigasi: utamakan jaringan, fallback ke index.html di cache
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // File lokal aplikasi (JS, HTML, SVG, JSON): Network-First agar tidak pernah mismatch versi
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match(event.request, { ignoreSearch: true }))
    );
    return;
  }

  // Aset CDN eksternal (Tailwind/Font): Cache-First + update di latar belakang
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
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
