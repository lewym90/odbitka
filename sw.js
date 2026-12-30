const V = 'odbitka-9';
const CORE = ['./', 'style.css', 'app.js', 'printer.js', 'imaging.js', 'manifest.webmanifest', 'icons/192.png', 'vendor/pdf.min.js', 'vendor/pdf.worker.min.js', 'vendor/qrcode.js', 'vendor/pako_deflate.min.js', 'vendor/onest-latin-wght-normal.woff2', 'vendor/onest-latin-ext-wght-normal.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('odbitka-') && x !== V).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (u.origin !== location.origin) return;
  if (e.request.method === 'POST' && u.pathname.endsWith('/share')) return e.respondWith((async () => {
    const c = await caches.open('shared'); let i = 0;
    for (const f of (await e.request.formData()).getAll('files')) await c.put(`shared-${i++}`, new Response(f, { headers: { 'content-type': f.type, 'x-name': encodeURIComponent(f.name) } }));
    return Response.redirect('./?shared', 303);
  })());
  if (e.request.method !== 'GET') return;
  // Najpierw świeża wersja z sieci, bez internetu zapisana kopia.
  e.respondWith((async () => {
    const c = await caches.open(V), big = u.pathname.includes('/vendor/');
    if (big) { const hit = await c.match(e.request, { ignoreSearch: true }); if (hit) return hit; }
    try { const r = await fetch(e.request, { cache: 'no-cache' }); if (r.ok) c.put(e.request, r.clone()); return r; }
    catch { return await c.match(e.request, { ignoreSearch: true }) || Response.error(); }
  })());
});
