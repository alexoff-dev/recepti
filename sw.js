/* Офлайн работа: приложението и данните се зареждат от мрежата, когато има връзка,
   а без интернет — от кеша. Снимките се кешират при първо отваряне. */
const VER = 'v16';
const CORE = `core-${VER}`, IMG = `img-${VER}`, IMG_MAX = 600;
const PRECACHE = ['./', 'index.html', 'css/app.css', 'js/sweetener.js', 'js/app.js', 'js/products.js', 'js/extras.js', 'js/github.js', 'manifest.webmanifest',
  'data/recipes.json', 'data/gi.json', 'data/products.json', 'data/config.json', 'images/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CORE).then(c => c.addAll(PRECACHE.map(u => new Request(u, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![CORE, IMG].includes(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function networkFirst(req) {
  const c = await caches.open(CORE);
  try {
    // no-cache: пита сървъра има ли промяна, иначе браузърът ползва старите файлове до 10 минути след публикуване
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok) c.put(req, res.clone());
    return res;
  } catch {
    // споделена връзка r/<id> без интернет: отваря се рецептата от кешираното приложение
    const m = req.mode === 'navigate' && new URL(req.url).pathname.match(/\/r\/([a-z0-9-]+)(?:\.html)?$/);
    if (m) return Response.redirect(`${self.registration.scope}#/r/${m[1]}`);
    return (await c.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? c.match('index.html') : Response.error());
  }
}
async function cacheFirst(req) {
  const c = await caches.open(IMG);
  const hit = await c.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res.ok) {
      c.put(req, res.clone());
      c.keys().then(ks => { if (ks.length > IMG_MAX) ks.slice(0, ks.length - IMG_MAX).forEach(k => c.delete(k)); });
    }
    return res;
  } catch { return Response.error(); }
}
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (/\.(jpe?g|png|webp|gif|svg)$/i.test(url.pathname)) e.respondWith(cacheFirst(req));
  else e.respondWith(networkFirst(req));
});
