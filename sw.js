// Service worker ENSIO : l'appli démarre et fonctionne hors ligne.
// Change le numéro de version à chaque mise à jour des fichiers pour que les téléphones la récupèrent.
const CACHE = 'ensio-v26';
const ASSETS = ['./', './index.html', './photo.html', './mp.html', './ro.html', './debourse.html', './app.js', './mp.js', './ro.js', './pdf.js','./common.js','./forms.css','./po.html','./po.js','./otst.html','./otst.js','./xlsx.full.min.js', './logo-ensio.jpg',
  './manifest.webmanifest', './icon.svg', './icon-ensio.svg'];

self.addEventListener('install', e => {
  // Chaque fichier est mis en cache séparément : un fichier absent ne bloque plus la mise à jour.
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(ASSETS.map(f => c.add(f).catch(() => {})))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;                       // les envois ne passent jamais par le cache
  if (new URL(e.request.url).origin !== self.location.origin) return;
  // Réseau d'abord (pour recevoir les mises à jour), cache si hors ligne.
  e.respondWith(
    // no-cache : on redemande toujours la dernière version au serveur (GitHub garde sinon l'ancienne ~10 min).
    fetch(e.request.url, { cache: 'no-cache' }).then(resp => {
      if (resp.ok) { const copy = resp.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return resp;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
