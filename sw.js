// Garde l'app disponible hors connexion (la page, l'icône, les polices).
const CACHE = "kiwi-v23";
const FILES = ["./", "./index.html", "./guide.html", "./capteurs.html", "./capteurs.webmanifest", "./capteurs/capteurs.js", "./capteurs/liste.js", "./capteurs/rtl433.js", "./capteurs/rtl433.wasm", "./capteurs/icone-192.png", "./capteurs/icone-512.png", "./moteur.js", "./pilotes.js", "./phrases.js", "./rtl.min.js", "./ciel.js", "./fax.js", "./iss.js", "./satellite.min.js", "./secours.js", "./mac/pays.js", "./mac/three.min.js", "./mac/world.js", "./mac/scene.js", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("kiwi-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
/* Dans Chrome et Edge sur ordinateur, ces en-têtes laissent l'écriture des pilotes utiliser plusieurs cœurs du processeur (GitHub Pages ne sait pas les envoyer). */
const ORDI = !!(self.navigator.userAgentData && !self.navigator.userAgentData.mobile);
function coeurs(r) { if (!ORDI || !r || r.type === "opaque" || r.type === "error" || !r.body) return r; const h = new Headers(r.headers); h.set("Cross-Origin-Opener-Policy", "same-origin"); h.set("Cross-Origin-Embedder-Policy", "credentialless"); h.set("Cross-Origin-Resource-Policy", "cross-origin"); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); }
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (u.origin !== location.origin && !u.hostname.endsWith("fonts.googleapis.com") && !u.hostname.endsWith("fonts.gstatic.com")) return;
  // Réseau d'abord, pour avoir toujours la dernière version ; sinon la copie gardée. Un Wi-Fi sans Internet peut ne jamais répondre : au bout de 4 s, la copie aussi.
  const net = fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); } return r; }), garde = () => caches.match(e.request, { ignoreSearch: e.request.mode === "navigate" });
  e.respondWith(Promise.race([net, new Promise((ok, no) => setTimeout(no, 4000))]).catch(async () => await garde() || net).then(r => u.origin === location.origin ? coeurs(r) : r));
});
