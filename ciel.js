/* « Regarde le ciel » : on lève l'iPhone, les avions s'affichent là où ils sont vraiment, avec le soleil, la lune, le vent et les grands repères.
   Boussole + inclinaison du téléphone + position (gardée sur le téléphone). Pas de 3D : des étiquettes posées sur l'image de la caméra. */
window.Ciel = (() => {
"use strict";
const D = Math.PI / 180, mod = (a, n) => (a % n + n) % n, ecart = (a, b) => mod(a - b + 180, 360) - 180;
const LONG = 62;                                                 // champ de la caméra de l'iPhone en vidéo, dans la longueur (degrés)
const LOIN = 45;                                                 // km : au-delà, on ne montre plus l'avion
const REPERES = [["Tour Eiffel", 48.8584, 2.2945], ["Tour Montparnasse", 48.8421, 2.3219], ["La Défense", 48.8926, 2.2361], ["Sacré-Cœur", 48.8867, 2.3431], ["Stade de France", 48.9245, 2.3602],
  ["Versailles", 48.8049, 2.1204], ["Aéroport d'Orly", 48.7262, 2.3652], ["Aéroport de Roissy", 49.0097, 2.5479]];
const VENTS = ["nord", "nord-est", "est", "sud-est", "sud", "sud-ouest", "ouest", "nord-ouest"];

/* ---------- Le ciel calculé ici ---------- */
function astres(t, la, lo) {
  const d = t / 864e5 - 10957.5, e = 23.4397 * D, s = x => Math.sin(x * D), M = 357.5291 + .98560028 * d, L = M + 1.9148 * s(M) + .02 * s(2 * M) + .0003 * s(3 * M) + 282.9372;
  const m = 134.963 + 13.064993 * d, l = 218.316 + 13.176396 * d + 6.289 * s(m), b = 5.128 * s(93.272 + 13.22935 * d);
  const lieu = (l, b, par) => { l *= D; b *= D; const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)), dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
    const H = (280.16 + 360.9856235 * d + lo) * D - ra, f = la * D, h = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H));
    return { az: mod(Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(f) - Math.tan(dec) * Math.cos(f)) / D + 180, 360), el: h / D - par * Math.cos(h) }; };
  return { soleil: lieu(L, 0, 0), lune: { ...lieu(l, b, .95), phase: mod(l - L, 360) } };
}
/* Où est cet avion, vu d'ici : direction, hauteur au-dessus de l'horizon, distance. Il avance entre deux positions reçues. */
function vise(p, ici, t) {
  const s = Math.min(40, Math.max(0, (t - p.recu) / 1000 + (p.vu || 0))), v = (p.kmh || 0) / 3600 * s, c = Math.cos(ici.la * D);
  const e = (p.lon - ici.lo) * 111.32 * c + v * Math.sin((p.track || 0) * D), n = (p.lat - ici.la) * 111.2 + v * Math.cos((p.track || 0) * D), km = Math.hypot(e, n);
  const z = (p.alt + (p.climb || 0) * .3048 / 60 * s - ici.h) / 1000 - km * km / 14600;                 // rondeur de la Terre et réfraction
  return { az: mod(Math.atan2(e, n) / D, 360), el: Math.atan2(z, km) / D, km: Math.hypot(km, z) };
}

/* ---------- Où regarde le téléphone ---------- */
const pose = { X: [1, 0, 0], Y: [0, 0, 1], Z: [0, -1, 0], off: 0, main: 0, cale: 0, vu: 0, capteur: false, yaw: 0, pitch: 12, vague: false };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norme = a => { const k = Math.hypot(...a) || 1; return a.map(x => x / k); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function axes(a, b, g) { a *= D; b *= D; g *= D; const [sa, ca, sb, cb, sg, cg] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(g), Math.cos(g)];
  return { X: [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg], Y: [-sa * cb, ca * cb, sb], Z: [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg] }; }
function capte(e) {
  if (e.alpha == null || e.beta == null) return; const n = axes(e.alpha, e.beta, e.gamma), un = !pose.capteur, k = un ? 1 : .4; pose.capteur = true;
  const Z = norme(pose.Z.map((x, i) => x + (n.Z[i] - x) * k)), Y0 = pose.Y.map((x, i) => x + (n.Y[i] - x) * k), X = norme(cross(Y0, Z)); pose.Z = Z; pose.X = X; pose.Y = cross(Z, X);
  // La boussole dit où pointe le haut du téléphone. Tenu presque droit, ce haut ne pointe plus nulle part et la boussole peut se retourner : on ne la croit que penchée, le gyroscope fait le reste.
  let cap = e.webkitCompassHeading; if (cap == null || cap < 0) { if (e.type !== "deviceorientationabsolute" && !e.absolute) return; pose.off = 0; pose.cale = 99; return; }
  pose.vague = e.webkitCompassAccuracy < 0 || e.webkitCompassAccuracy > 35; const plat = Math.hypot(n.Y[0], n.Y[1]), o = cap - Math.atan2(n.Y[0], n.Y[1]) / D, sur = plat > .42;
  if (!pose.cale) { pose.off = o; if (sur && e.beta < 80) pose.cale = 1; return; }
  if (!sur) return; let d = ecart(o, pose.off); if (Math.abs(d) > 90 && e.beta > 70) d = ecart(d + 180, 0);
  pose.off += d * (pose.cale < 25 ? .15 : .02); pose.cale++;
}
function aLaMain() { const y = pose.yaw * D, p = pose.pitch * D, f = [Math.sin(y) * Math.cos(p), Math.cos(y) * Math.cos(p), Math.sin(p)]; pose.X = [Math.cos(y), -Math.sin(y), 0]; pose.Y = cross(pose.X, f); pose.Z = f.map(x => -x); }
/* Un point du ciel, vu dans l'écran : à droite, en haut, devant */
function voit(az, el, ang) { const a = (az - (pose.capteur ? pose.off + pose.main : 0)) * D, c = Math.cos(el * D), v = [Math.sin(a) * c, Math.cos(a) * c, Math.sin(el * D)], x = dot(v, pose.X), y = dot(v, pose.Y), s = Math.sin(ang * D), k = Math.cos(ang * D);
  return [x * k - y * s, x * s + y * k, -dot(v, pose.Z)]; }

/* ---------- L'écran ---------- */
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
let box = null, vid, champ, hor, bas, b1, b2, fl, info, camB, flux = null, o = null, ici = null, L = [], E = new Map(), fixes = [], choisi = null, raf = 0, tic = 0, geo = null, W = 0, H = 0, foc = 1, cam = true, dit = 0, txt = 0, bas3 = false, iss = null, issT = 0, repos = 0, dors = 0;
function construit() {
  box = el("div"); box.id = "ciel"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Regarde le ciel"); box.hidden = true;
  vid = el("video"); vid.muted = vid.playsInline = true; vid.setAttribute("playsinline", ""); champ = el("div", "champ"); hor = el("div", "hor");
  info = el("div", "info"); const x = el("button", "x", "Fermer"); camB = el("button", "cb", "Sans caméra"); bas = el("div", "bas"); fl = el("i", "fl"); fl.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2l8 18-8-5-8 5z"/></svg>'; const t = el("div"); t.setAttribute("role", "status"); b1 = el("b"); b2 = el("span"); t.append(b1, b2); bas.append(fl, t);
  champ.append(hor); box.append(vid, champ, info, x, camB, bas); document.body.append(box); x.onclick = ferme; camB.onclick = () => { cam = !cam; cam ? camera() : coupe(); };
  let dn = null, dv = null;
  box.addEventListener("pointerdown", e => { if (e.target.closest("button:not(.av)")) return; dn = [e.clientX, e.clientY]; dv = dn; });
  box.addEventListener("pointermove", e => { if (!dv) return; const dx = e.clientX - dv[0], dy = e.clientY - dv[1]; if (Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) < 9) return; dv = [e.clientX, e.clientY]; if (pose.capteur) pose.main += dx / foc / D; else { pose.yaw = mod(pose.yaw - dx / foc / D, 360); pose.pitch = Math.max(-30, Math.min(88, pose.pitch + dy / foc / D)); aLaMain(); } });
  for (const n of ["pointerup", "pointercancel"]) box.addEventListener(n, e => { if (n === "pointerup" && dn && Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) < 9) { const a = e.target.closest(".av"); choisi = a ? a.dataset.hex : null; txt = 0; } dn = dv = null; });
  addEventListener("keydown", e => { if (!box.hidden && e.key === "Escape") ferme(); });
}
function taille() { W = box.clientWidth; H = box.clientHeight; const vw = vid.videoWidth || 0, vh = vid.videoHeight || 0, k = flux && vw ? Math.max(W / vw, H / vh) * Math.max(vw, vh) : Math.max(W, H); foc = k / 2 / Math.tan(LONG / 2 * D); }
async function camera() {
  camB.textContent = "Sans caméra"; if (flux) return; const moi = o;
  try { const f = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
    if (!cam || o !== moi || flux) { f.getTracks().forEach(t => t.stop()); return; } flux = f; vid.srcObject = f; vid.onloadedmetadata = taille; await vid.play().catch(() => {}); box.classList.add("film"); taille(); }
  catch (e) { cam = false; camB.textContent = "Avec caméra"; }
}
function coupe(dodo) { if (!dodo) camB.textContent = "Avec caméra"; if (flux) flux.getTracks().forEach(t => t.stop()); flux = null; vid.srcObject = null; box.classList.remove("film"); taille(); }
/* Téléphone levé : le vrai ciel. Baissé, pour reposer les bras : la caméra s'efface et la vue s'envole au-dessus de Paris. Et l'inverse. */
const regard = ang => { const f = pose.Z.map(x => -x), u = Math.hypot(f[0], f[1]) > .35 ? f : pose.Y; return { el: Math.asin(Math.max(-1, Math.min(1, f[2]))) / D, az: mod(Math.atan2(u[0], u[1]) / D + (pose.capteur ? pose.off + pose.main : 0), 360) }; };
function bascule(b, r, net) {
  bas3 = b; box.classList.toggle("repos", b); clearTimeout(repos); clearTimeout(dors); txt = 0; const s = o.scene;
  if (b) { s.montre(true); s.sol({ az: r.az, el: Math.max(4, r.el) }, true); if (net) s.sol(null); else repos = setTimeout(() => o && bas3 && s.sol(null), 250); dors = setTimeout(() => bas3 && flux && coupe(true), 20000); }      // au bout de 20 s, la caméra dort
  else { s.suit(null); s.sol({ az: r.az, el: 10 }); if (cam) camera(); repos = setTimeout(() => o && !bas3 && s.montre(false), 1300); }
}
/* Une étiquette fixe : astre, vent, repère, point cardinal */
function fixe(c, x, az, h) { const e = el("div", "fx " + c, x); champ.append(e); const f = { e, az, el: h }; fixes.push(f); return f; }
function decor() {
  for (const f of fixes) f.e.remove(); fixes = []; const a = astres(Date.now(), ici.la, ici.lo), m = o.meteo();
  ["N", "NE", "E", "SE", "S", "SO", "O", "NO"].forEach((n, i) => fixe("card", n, i * 45, 0));
  if (a.soleil.el > -1) fixe("astre", "☀️ Soleil", a.soleil.az, a.soleil.el); if (a.lune.el > 0) fixe("astre", ["🌑", "🌒", "🌓", "🌔", "🌕", "🌖", "🌗", "🌘"][Math.round(a.lune.phase / 45) % 8] + " Lune", a.lune.az, a.lune.el);
  iss = null; if (o.iss) { iss = fixe("astre", "🛰️ Station spatiale", 0, -89); }
  if (m && m.vent >= 4) fixe("vent", "💨 Le vent vient d'ici", m.dir, 5);
  for (const [n, la, lo] of REPERES) { const v = vise({ lat: la, lon: lo, alt: 0, recu: 0, vu: 0 }, { ...ici, h: 0 }, 0); if (v.km > .4 && v.km < 40) fixe("rep", n + " · " + (v.km < 10 ? v.km.toFixed(1).replace(".", ",") : Math.round(v.km)) + " km", v.az, -4); }
  info.textContent = m ? m.ico + " " + Math.round(m.t) + "° · " + m.mot + " · vent " + Math.round(m.vent) + " km/h" : "";
}
async function avions() { const moi = o; try { const d = await o.avions(); if (o !== moi) return; o.err = d.err; if (!d.err) { const t = Date.now(); L = d.planes.filter(p => !p.ground && p.alt != null).map(p => ({ ...p, recu: d.t || t })); o.scene.avions(d); } } catch (e) { if (o === moi) o.err = "Les avions ne répondent pas. J'essaie encore."; } }
const nb = x => x.toLocaleString("fr-FR"), qui = p => (p.flag ? p.flag + " " : "") + (p.flight || "Avion " + p.hex), dist = k => (k < 10 ? k.toFixed(1).replace(".", ",") : Math.round(k)) + " km";
function image() {
  raf = requestAnimationFrame(image); if (document.hidden) return;
  const ang = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0, t = Date.now(), ecran = (az, h) => { const c = voit(az, h, ang); return c[2] > .08 ? [W / 2 + foc * c[0] / c[2], H / 2 - foc * c[1] / c[2], c] : [-1e4, 0, c]; };
  const r = regard(ang); if (o.scene.ok && pose.capteur) { if (!bas3 && r.el < (o.vole ? -10 : 0)) bascule(true, r, !o.vole); else if (bas3 && r.el > 3) bascule(false, r); o.vole = true; if (bas3) o.scene.cap(r.az); }
  if (iss && t - issT > 100) { issT = t; const v = o.iss(t, ici.la, ici.lo); iss.az = v ? v.az : 0; iss.el = v && v.el > 0 ? v.el : -89; const x = v ? "🛰️ Station spatiale · " + nb(Math.round(v.km / 10) * 10) + " km" : ""; if (iss.e.textContent !== x) iss.e.textContent = x; }
  for (const f of fixes) { const [x, y] = ecran(f.az, f.el); f.e.style.transform = x > -200 && x < W + 200 && y > -60 && y < H + 60 ? `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-50%)` : "translate3d(-999px,0,0)"; }
  // L'horizon : une droite, d'après la verticale vue dans l'écran
  { const u = voit(0, 90, ang), r = Math.hypot(u[0], u[1]) || 1e-6, q = -u[2] * foc / r; hor.style.transform = r < .05 ? "translate3d(0,-9999px,0)" : `translate3d(${(W / 2 + u[0] / r * q).toFixed(1)}px,${(H / 2 - u[1] / r * q).toFixed(1)}px,0) rotate(${Math.atan2(u[0], u[1]).toFixed(4)}rad)`; }
  const V = []; for (const p of L) { const v = vise(p, ici, t); if (v.km < LOIN && v.el > .3) V.push({ p, v }); } V.sort((a, b) => a.v.km - b.v.km); const mis = [], vus = new Set(); let dedans = 0, cible = null;
  V.slice(0, 26).forEach(q => { const { p, v } = q, [x, y, c] = ecran(v.az, v.el), vis = x > -40 && x < W + 40 && y > -40 && y < H + 40; q.c = c; q.vis = vis; vus.add(p.hex); let e = E.get(p.hex);
    if (!e) { const b = el("button", "av"); b.dataset.hex = p.hex; const ic = el("i"); ic.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 1.5c-1 0-1.6 1.2-1.6 2.6v4.6L2 14v2l8.4-2.4v4.6L8 20v1.6l4-1.1 4 1.1V20l-2.4-1.8v-4.6L22 16v-2l-8.4-5.3V4.1c0-1.4-.6-2.6-1.6-2.6z"/></svg>'; const ch = el("span", "ch"), n = el("b"), s = el("small"); ch.append(n, s); b.append(ic, ch); champ.append(b); e = { b, ic, ch, n, s, dy: 0, at: 0 }; E.set(p.hex, e); }
    if (!vis) { e.b.style.transform = "translate3d(-999px,0,0)"; return; } dedans++;
    const k = Math.max(.55, Math.min(1.7, 1.75 - Math.log2(1 + v.km) * .22)), w = ecran(...(w => [w.az, w.el])(vise(p, ici, t + 4000))), plein = dedans <= 7 || p.hex === choisi;
    if (Math.hypot(w[0] - x, w[1] - y) > .3) e.a = Math.atan2(w[0] - x, y - w[1]); e.b.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`; e.ic.style.transform = `scale(${k.toFixed(2)}) rotate(${(e.a || 0).toFixed(3)}rad)`;
    if (t - e.at > 900) { e.at = t; e.n.textContent = qui(p); e.s.textContent = nb(Math.round(p.alt / 50) * 50) + " m · " + dist(v.km); e.b.classList.toggle("on", p.hex === choisi); e.b.setAttribute("aria-label", qui(p) + ", " + dist(v.km)); }
    if (plein !== e.plein) { e.plein = plein; e.ch.style.display = plein ? "" : "none"; }
    if (plein) { let dy = 22; for (let n = 0; n < 6; n++) { const g = mis.find(m => Math.abs(m[0] - x) < 128 && Math.abs(m[1] - (y + dy)) < 46); if (!g) break; dy = g[1] + 47 - y; } mis.push([x, y + dy]); e.dy += (dy - e.dy) * (e.dy ? .15 : 1); e.ch.style.transform = `translate(-50%,${e.dy.toFixed(1)}px)`; } });
  for (const [h, e] of E) if (!vus.has(h)) { e.b.remove(); E.delete(h); }
  if (choisi && !vus.has(choisi)) choisi = null; cible = choisi ? V.find(q => q.p.hex === choisi) : V[0];
  const loin = !bas3 && cible && !cible.vis && (choisi || !dedans); fl.style.opacity = loin ? 1 : 0; if (loin) fl.style.transform = `rotate(${Math.atan2(cible.c[0], cible.c[1]).toFixed(3)}rad)`;
  if (t - txt > 500) { txt = t; let a, b; const sol = voit(0, 90, ang)[2] < -.75;
    if (choisi) { const { p, v } = cible; a = qui(p) + (p.cie ? " · " + p.cie : ""); b = [p.cc ? o.pays(p.cc) : "", nb(Math.max(0, p.alt)) + " m de haut", p.kmh ? p.kmh + " km/h" : "", p.climb > 300 ? "monte" : p.climb < -300 ? "descend" : "", dist(v.km)].filter(Boolean).join(" · "); }
    else if (o.err && !V.length) { a = "Avions"; b = o.err; }
    else if (bas3) { a = V.length ? V.length + (V.length > 1 ? " avions autour de toi" : " avion autour de toi") : "Je cherche les avions…"; b = "Lève ton iPhone pour les voir dans le vrai ciel."; }
    else if (pose.capteur && sol) { a = "Lève ton iPhone vers le ciel"; b = V.length ? V.length + (V.length > 1 ? " avions autour de toi." : " avion autour de toi.") : "Je cherche les avions…"; }
    else if (pose.vague) { a = "La boussole est perdue"; b = "Dessine un 8 en l'air avec l'iPhone, loin du métal."; }
    else if (!V.length) { a = o.err === undefined ? "Aucun avion autour de toi" : "Je cherche les avions…"; b = "Regarde le soleil, la lune et le vent en attendant."; }
    else if (loin) { a = "Le plus proche est par là"; b = qui(cible.p) + " · " + dist(cible.v.km); }
    else { a = dedans + (dedans > 1 ? " avions devant toi" : " avion devant toi"); b = !pose.capteur ? "Sans la boussole : glisse le doigt pour tourner la vue." : t - dit < 14000 ? "Un décalage ? Glisse le doigt pour recaler." : "Touche un avion pour en savoir plus."; }
    if (b1.textContent !== a) b1.textContent = a; if (b2.textContent !== b) b2.textContent = b; }
}
/* À appeler dans un toucher : l'iPhone ne donne la boussole qu'à ce moment-là */
function ouvre(opt) {
  if (!box) construit(); o = { err: null, ...opt }; box.hidden = false; document.documentElement.classList.add("ciel"); ici = { la: o.home[0], lo: o.home[1], h: 60 }; L = []; choisi = null; cam = true; dit = Date.now(); txt = 0;
  bas3 = false; box.classList.remove("repos"); Object.assign(pose, { off: 0, main: 0, cale: 0, capteur: false, vague: false }); aLaMain(); taille(); decor(); const moi = o;
  const branche = () => { if (o !== moi) return; addEventListener("deviceorientation", capte); if ("ondeviceorientationabsolute" in window) addEventListener("deviceorientationabsolute", capte); }, DO = window.DeviceOrientationEvent;
  const droit = DO && DO.requestPermission ? DO.requestPermission().then(r => { if (r === "granted") branche(); }).catch(() => {}) : Promise.resolve(branche());
  droit.then(() => o === moi && camera()).then(() => { if (o !== moi || !navigator.geolocation) return; geo = navigator.geolocation.watchPosition(p => { if (o !== moi) return; const c = p.coords, neuf = !ici.gps; ici = { la: c.latitude, lo: c.longitude, h: c.altitude ?? 60, gps: true }; o.lieu(ici); if (neuf) { decor(); avions(); } }, () => {}, { enableHighAccuracy: true, maximumAge: 6e4, timeout: 2e4 }); });
  avions(); tic = setInterval(avions, 3000); o.t2 = setInterval(decor, 30000); addEventListener("resize", taille); cancelAnimationFrame(raf); image();
}
function ferme() {
  if (!o) return; const f = o; o = null; clearTimeout(repos); clearTimeout(dors); f.scene.sol(null); f.scene.cap(null); f.scene.suit(null); cancelAnimationFrame(raf); clearInterval(tic); clearInterval(f.t2); if (geo != null) navigator.geolocation.clearWatch(geo); geo = null; coupe(); removeEventListener("deviceorientation", capte); removeEventListener("deviceorientationabsolute", capte); removeEventListener("resize", taille);
  for (const e of E.values()) e.b.remove(); E.clear(); box.hidden = true; document.documentElement.classList.remove("ciel"); f.lieu(null); f.fini();
}
return { ouvre, ferme, astres, choisit(h) { choisi = h; txt = 0; }, _test: { astres, vise, axes, capte, voit, pose, ecart, aLaMain } };
})();
