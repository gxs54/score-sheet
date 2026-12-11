// Offline support: the whole app is cached on first visit, so it opens in a gym with no
// Wi-Fi. Bump VERSION on every release; the new files are fetched in the background and
// used from the next launch. Game data is not here — it lives in localStorage.
const VERSION = 'score-sheet-v1.2.0';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/ui.js', 'js/store.js', 'js/rules.js', 'js/engine.js', 'js/print.js', 'js/demo.js',
  'js/screens/setup.js', 'js/screens/live.js', 'js/screens/end.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  // cache: 'reload' skips the browser's HTTP cache. GitHub Pages lets browsers keep files for
  // 10 minutes, so without it a release installed in that window would cache the OLD files
  // under the new version and the iPad would stay on the old code.
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(req, { ignoreSearch: true });
    // Background refresh asks the server each time (a cheap 304 when nothing changed).
    const fresh = req.mode === 'navigate' ? new Request(req.url, { cache: 'no-cache' }) : new Request(req, { cache: 'no-cache' });
    const net = fetch(fresh).then(res => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    return hit || (await net) || cache.match('index.html');
  }));
});
