// Bump VERSION with every release: installed phones only fetch new files when this changes.
const VERSION = 'bullcue-6';
const FILES = ['/', '/styles.css', '/js/app.js', '/js/prompter.js', '/js/remote.js', '/js/store.js', '/js/importer.js', '/js/backup.js',
  '/vendor/pdf.min.mjs', '/vendor/pdf.worker.min.mjs',
  '/fonts/archivo-latin.woff2', '/fonts/archivo-latin-ext.woff2', '/fonts/archivo-vietnamese.woff2',
  '/manifest.webmanifest', '/icons/icon-192.png', '/icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
