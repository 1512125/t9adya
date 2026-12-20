// Hors ligne : on prend la version en ligne quand il y a du réseau, sinon la copie gardée.
const CACHE = 'qoffa-v1';
const FICHIERS = ['./', 'index.html', 'style.css', 'app.js', 'produits.js', 'icone.svg', 'icone-180.png', 'manifest.webmanifest'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FICHIERS);
    // garde aussi les photos des produits
    const texte = await (await fetch('produits.js')).text();
    const photos = [...texte.matchAll(/^\s*\{.*photo:\s*["'](images\/[^"']+)["']/gm)].map((m) => m[1]);
    await Promise.allSettled(photos.map((p) => cache.add(p)));
  })());
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const reponse = await fetch(e.request, { cache: 'no-cache' });
      if (reponse.ok) cache.put(e.request, reponse.clone());
      return reponse;
    } catch {
      return (await cache.match(e.request, { ignoreSearch: true })) || Response.error();
    }
  })());
});
