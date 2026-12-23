/* La Station spatiale : où elle est, et quand elle passe. Orbite de wheretheiss.at (gratuit, sans compte), gardée sur l'appareil ; le calcul se fait ici (satellite.js). */
window.Iss = (() => {
"use strict";
const D = Math.PI / 180, CLE = "radio-iss"; let sat = null, orbite = null, lu = 0, essai = 0, passe = null;
const charge = () => window.satellite ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement("script"); s.src = "satellite.min.js"; s.onload = ok; s.onerror = () => { s.remove(); no(new Error("satellite")); }; document.head.append(s); });
async function pret() {
  if (sat && Date.now() - lu < 12 * 36e5) return true; if (Date.now() - essai < 3e4) return !!sat; essai = Date.now();
  await charge(); let o = null; try { o = JSON.parse(localStorage.getItem(CLE)); } catch (e) {}
  if (!o || Date.now() - o.at > 12 * 36e5) try { const r = await fetch("https://api.wheretheiss.at/v1/satellites/25544/tles", { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw 0; const j = await r.json(); if (!/^1 25544/.test(j.line1) || !/^2 25544/.test(j.line2)) throw 0; o = { at: Date.now(), a: j.line1, b: j.line2 }; try { localStorage.setItem(CLE, JSON.stringify(o)); } catch (e) {} } catch (e) {}
  if (!o || Date.now() - o.at > 6 * 864e5) return false;             // au-delà, l'heure de passage serait fausse
  orbite = o; sat = satellite.twoline2satrec(o.a, o.b); lu = o.at; passe = null; return true;
}
/* Direction, hauteur (degrés), distance (km), et si le soleil l'éclaire */
function vise(t, la, lo) {
  const d = new Date(t), p = sat && satellite.propagate(sat, d); if (!p || !p.position) return null; const e = p.position, g = satellite.gstime(d), l = satellite.ecfToLookAngles({ latitude: la * D, longitude: lo * D, height: .06 }, satellite.eciToEcf(e, g));
  const n = t / 864e5 - 10957.5, M = (357.5291 + .98560028 * n) * D, L = (280.46 + .98564736 * n + 1.915 * Math.sin(M) + .02 * Math.sin(2 * M)) * D, o = 23.44 * D, s = [Math.cos(L), Math.sin(L) * Math.cos(o), Math.sin(L) * Math.sin(o)];
  const k = e.x * s[0] + e.y * s[1] + e.z * s[2], h = Math.hypot(e.x - k * s[0], e.y - k * s[1], e.z - k * s[2]);
  return { az: l.azimuth / D, el: l.elevation / D, km: l.rangeSat, jour: k > 0 || h > 6378, eci: e };
}
/* Les passages des deux prochains jours. « vu » : la Station est au soleil et il fait assez nuit ici, on la voit à l'œil nu */
function passages(la, lo, t0 = Date.now()) {
  const k = la.toFixed(1) + lo.toFixed(1); if (passe && passe.k === k && t0 - passe.t < 6e4) return passe.l; const l = []; let c = null;
  for (let t = t0 - 6e5; t < t0 + 48 * 36e5; t += 15e3) { const v = vise(t, la, lo); if (!v) break;
    if (v.el > 10) { if (!c) c = { de: t, azDe: v.az, max: 0, vu: false }; c.a = t; c.azA = v.az; if (v.el > c.max) { c.max = v.el; c.haut = t; } if (v.jour && Ciel.astres(t, la, lo).soleil.el < -5) { if (!c.vu) { c.vu = true; c.vuDe = t; c.vazDe = v.az; c.vmax = 0; } c.vuA = t; c.vazA = v.az; c.vmax = Math.max(c.vmax, v.el); } }
    else if (c) { if (c.a > t0) l.push(c); c = null; } }
  passe = { k, t: t0, l }; return l;
}
return { pret, vise, passages, get age() { return orbite ? Date.now() - orbite.at : null; } };
})();
