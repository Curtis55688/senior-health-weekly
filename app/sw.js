/* 銀髮樂活健康誌 — Service Worker（離線快取）
   策略：App 外殼與本週內容先快取，離線（捷運、醫院）也能閱讀聆聽 */

const CACHE = 'lhz-v1';

const PRECACHE = [
  './',
  'index.html',
  'css/style.css',
  'js/app.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'data/weeks.json',
  'data/2026-W27/a01.json',
  'data/2026-W27/a02.json',
  'data/2026-W27/a03.json',
  'data/2026-W27/a04.json',
  'data/2026-W27/a05.json',
  'data/2026-W27/a06.json',
  'data/2026-W27/a07.json',
  'data/2026-W27/a08.json',
  'data/2026-W27/a09.json',
  'data/2026-W27/a10.json'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

/* 資料檔：先用快取（快），背景更新；其他：快取優先 */
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(
    caches.match(e.request).then(cached => {
      const fetched = fetch(e.request).then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
        }
        return res;
      }).catch(() => cached);
      return cached || fetched;
    })
  );
});
