// Garde l'app disponible hors connexion (la page, l'icône, les polices).
const CACHE = "kiwi-v12";
const FILES = ["./", "./index.html", "./guide.html", "./moteur.js", "./mac/pays.js", "./mac/three.min.js", "./mac/world.js", "./mac/scene.js", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (u.origin !== location.origin && !u.hostname.endsWith("fonts.googleapis.com") && !u.hostname.endsWith("fonts.gstatic.com")) return;
  // Réseau d'abord, pour avoir toujours la dernière version ; sinon la copie gardée.
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
