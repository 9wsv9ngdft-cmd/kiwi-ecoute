/* Cartes météo marines (fax) : le son du récepteur devient une image, ligne par ligne.
   120 lignes par minute, noir à 1500 Hz, blanc à 2300 Hz ; 300 battements par seconde annoncent une carte, 450 la terminent. Rien d'autre que du calcul : pas de page ici. */
(g => {
"use strict";
const W = 1200, MOITIE = W >> 1;                                  // points gardés par ligne (la norme en compte 1809)
class Fax {
  constructor() { this.rows = []; this.off = 0; this.sur = 0; this.etat = "attente"; this.neuf = 0; this.fs = 0; this.ton = [0, 0]; this.plat = 0; this.cale = []; this.serie = 0; this.recolle = false; this.net = 0; }
  regle(fs) {
    this.fs = fs; this.P = fs / 2; const n = 23; this.h = Float64Array.from({ length: n }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * (i + 1) / (n + 1))); const s = this.h.reduce((a, b) => a + b); this.h = this.h.map(x => x / s);
    this.I = new Float64Array(n); this.Q = new Float64Array(n); this.k = 0; this.ph = 0; this.t = 0; this.li = this.lq = 0; this.sum = new Float64Array(W); this.cnt = new Uint16Array(W); this.lin = new Float64Array(Math.ceil(this.P) + 1); this.m = 0; this.e1 = this.e2 = 0;
  }
  /* Une coupure du récepteur : la suite n'est plus en phase, on la recollera à ce qui précède. Trop peu de lignes pour s'y repérer : on repart de zéro */
  coupe() { this.fs = 0; const ok = this.rows.length >= (this.sur ? 60 : 150); this.recolle = this.etat === "carte" && ok; if (this.etat === "carte" && !ok) { this.rows = []; this.off = this.sur = 0; this.dec = this.joint = 0; } }
  push(y, fs) {
    if (fs !== this.fs) this.regle(fs); const { h, I, Q } = this, n = h.length, w = 2 * Math.PI * 1900 / fs, g = fs / 2 / Math.PI / 800;
    for (let j = 0; j < y.length; j++) {
      I[this.k] = y[j] * Math.cos(this.ph); Q[this.k] = -y[j] * Math.sin(this.ph); this.ph += w; if (this.ph > 6.283185307179586) this.ph -= 6.283185307179586;
      let a = 0, b = 0; for (let i = 0, k = this.k; i < n; i++) { a += h[i] * I[k]; b += h[i] * Q[k]; if (--k < 0) k = n - 1; } if (++this.k === n) this.k = 0;
      const f = Math.atan2(b * this.li - a * this.lq, a * this.li + b * this.lq) * g + .5, p = f < 0 ? 0 : f > 1 ? 1 : f, e = Math.sqrt(a * a + b * b); this.li = a; this.lq = b; this.e1 += e; this.e2 += e * e;
      const c = Math.min(W - 1, this.t / this.P * W | 0); this.sum[c] += p; this.cnt[c]++; this.lin[this.m++] = p;
      if (++this.t >= this.P) { this.t -= this.P; this.ligne(); this.m = 0; }
    }
  }
  /* Régularité de la force du signal : un fax a une force constante, le souffle non. 0 = parfait, au-dessus de .4 = rien d'utilisable */
  bruit(m) { const a = this.e1 / m, v = this.e2 / m - a * a; this.e1 = this.e2 = 0; return Math.sqrt(Math.max(0, v)) / (a || 1); }
  battement(hz) { let s = 0, c = 0, m = 0, e = 0; const n = this.m, w = 2 * Math.PI * hz / this.fs; for (let i = 0; i < n; i++) m += this.lin[i]; m /= n; for (let i = 0; i < n; i++) { const x = this.lin[i] - m; s += x * Math.sin(w * i); c += x * Math.cos(w * i); e += x * x; } return e / n < .02 ? 0 : 2 * (s * s + c * c) / (n * e); }
  ligne() {
    const r = new Uint8Array(W); let l = 0; for (let i = 0; i < W; i++) { if (this.cnt[i]) l = this.sum[i] / this.cnt[i] * 255; r[i] = l; } this.sum.fill(0); this.cnt.fill(0); this.net += (this.bruit(this.m) - this.net) * .2;
    const a = this.battement(300) > .45, z = this.battement(450) > .45; this.ton[0] = a ? this.ton[0] + 1 : 0; this.ton[1] = z ? this.ton[1] + 1 : 0;
    if (this.ton[0] >= 4) { if (this.etat !== "debut") { this.fin(); this.etat = "debut"; this.rows = []; this.neuf++; this.off = this.sur = 0; this.cale = []; this.serie = 0; } return; }
    if (this.ton[1] >= 4) { if (this.etat === "carte") { this.rows.length = Math.max(0, this.rows.length - 3); this.fin(); } this.etat = "attente"; return; }
    if (a || z) return;
    let m = 0, d = 0; for (let i = 0; i < W; i++) m += r[i]; m /= W; for (let i = 0; i < W; i++) d += Math.abs(r[i] - m); d /= W;
    if (this.etat === "debut") {                                  // calage : une ligne unie avec un seul trait court, qui marque le bord de la feuille
      const p = this.trait(r); if (p != null) { this.cale.push(p); this.serie = 0; return; }
      if (++this.serie < 3 && !this.cale.length) return; this.etat = "carte"; if (this.cale.length > 3) { this.off = this.milieu(this.cale); this.sur = 2; }
    }
    // Entre deux cartes, l'émetteur envoie du blanc (ou du noir) : on ne dessine rien
    this.plat = d < 5 ? this.plat + 1 : 0;
    if (this.etat === "attente") { if (d < 5 || this.net > .42) return; if (++this.serie < 6) return; this.etat = "carte"; this.serie = 0; this.rows = []; this.neuf++; this.off = this.sur = 0; }
    if (this.plat > 90) { this.rows.length = Math.max(0, this.rows.length - 90); this.fin(); this.etat = "attente"; this.serie = this.plat = 0; return; }
    if (this.recolle) { this.recolle = false; this.dec = 0; this.bon = this.sur ? this.off : this.marge(this.rows) ?? this.off; this.joint = this.rows.length; }
    this.rows.push(this.dec ? tourne(r, this.dec) : r); if (this.joint) this.affine(); else if (!this.sur && this.rows.length >= 40 && this.rows.length % 20 === 0) this.bord();
    if (this.rows.length > 2600) this.fin();
  }
  fin() { this.dec = this.joint = 0; this.recolle = false; if (this.rows.length > 150 && this.finie) this.finie(this); if (this.etat === "carte") { this.etat = "attente"; this.serie = 0; } }
  trait(r) { let n = 0; for (let i = 0; i < W; i++) n += r[i] > 128; const blanc = n < W / 2, k = blanc ? n : W - n; if (k < W * .02 || k > W * .12) return null; let s = 0, c = 0; for (let i = 0; i < W; i++) if (r[i] > 128 === blanc) { s += Math.sin(i / W * 2 * Math.PI); c += Math.cos(i / W * 2 * Math.PI); } return Math.hypot(s, c) / k < .9 ? null : (Math.atan2(s, c) / 2 / Math.PI * W + W) % W; }
  milieu(l) { let s = 0, c = 0; for (const p of l) { s += Math.sin(p / W * 2 * Math.PI); c += Math.cos(p / W * 2 * Math.PI); } return Math.round((Math.atan2(s, c) / 2 / Math.PI * W + W) % W); }
  /* La marge est la bande de colonnes toujours blanches, arrêtée par le cadre noir : elle dit où est le bord de la feuille */
  marge(R) {
    const q = Math.ceil(R.length / 400), L = R.filter((_, i) => i % q === 0), v = new Float64Array(W); for (let i = 0; i < W; i++) { let a = 0, b = 0; for (const r of L) { a += r[i]; b += r[i] * r[i]; } a /= L.length; v[i] = a < 200 ? 99 : Math.sqrt(Math.max(0, b / L.length - a * a)); }
    let best = 0, at = 0, n = 0; for (let i = 0; i < 2 * W; i++) { if (v[i % W] < 12) { if (++n > best && n <= W) { best = n; at = i; } } else n = 0; }
    return best > W * .025 && best < W * .5 ? Math.round(at - best / 2 + W) % W : null;
  }
  bord() { const m = this.marge(this.rows); if (m != null) this.off = m; }
  /* Après une coupure : on cherche dans le nouveau morceau la même marge, avec le même cadre noir de chaque côté */
  affine() {
    const n = this.rows.length - this.joint; if (n !== 60 && n !== 120 && n !== 200) return; const a = this.profil(this.rows.slice(0, this.joint)), b = this.profil(this.rows.slice(this.joint)), c = this.bon; let best = 1e18, k = 0;
    for (let d = 0; d < W; d++) { let s = 0; for (let i = -80; i <= 80; i++) { const x = (c + i + W) % W, y = (x + d) % W; s += Math.abs(a[0][x] - b[0][y]) + Math.abs(a[1][x] - b[1][y]); } if (s < best) { best = s; k = d; } }
    if (k) { for (let i = this.joint; i < this.rows.length; i++) this.rows[i] = tourne(this.rows[i], k); this.dec = (this.dec + k) % W; } if (n === 200) this.joint = 0;
  }
  profil(l) { const m = new Float64Array(W), v = new Float64Array(W), q = Math.ceil(l.length / 300); for (let i = 0; i < W; i++) { let a = 0, b = 0, n = 0; for (let j = 0; j < l.length; j += q) { const x = l[j][i]; a += x; b += x * x; n++; } a /= n; m[i] = a; v[i] = Math.min(60, Math.sqrt(Math.max(0, b / n - a * a))); } return [m, v]; }
}
function tourne(r, k) { const o = new Uint8Array(W); for (let i = 0; i < W; i++) o[i] = r[(i + k) % W]; return o; }

/* Programme de Hambourg-Pinneberg, heures universelles (d'après la liste mondiale de la NOAA, 2024). */
const PROG = [["0430", "Pression, Atlantique et Europe"], ["0512", "Prévision à 36 h"], ["0525", "Pression, temps et glaces"], ["0651", "Altitude 5 500 m, 12 et 24 h"], ["0704", "Altitude 1 500 m, 12 et 24 h"], ["0717", "Prévision à 36 h"], ["0730", "Prévision à 48 h"], ["0743", "Prévision à 60 h"], ["0804", "Prévision à 84 h"], ["0817", "Prévision à 108 h"],
  ["0830", "Vagues et vent à 24 h"], ["0842", "Vagues et vent à 48 h"], ["0854", "Vagues et vent à 72 h"], ["0906", "Vagues et vent à 96 h"], ["0930", "Altitude 5 500 m, 36 et 48 h"], ["0945", "Température de la mer du Nord"], ["1007", "Glaces de la Baltique"], ["1029", "Vagues à 48 h, Atlantique"], ["1050", "Pression, Atlantique et Europe"], ["1111", "Altitude 1 500 m, 36 et 48 h"], ["1123", "Altitude 5 500 m, 60 et 72 h"], ["1135", "Altitude 1 500 m, 60 et 72 h"],
  ["1236", "Pression, Atlantique et Europe"], ["1256", "Prévision à 36 h"], ["1308", "Prévision à 48 h"], ["1320", "Prévision à 60 h"], ["1332", "Prévision à 84 h"], ["1344", "Prévision à 108 h"], ["1356", "Pression, Atlantique et Europe"], ["1425", "Programme des cartes, page 1"], ["1445", "Programme des cartes, page 2"], ["1508", "Glaces, Atlantique nord-ouest"], ["1520", "Glaces de la Baltique"], ["1540", "Glaces de l'Arctique"], ["1636", "Pression, Atlantique et Europe"],
  ["1800", "Pression, temps et glaces"], ["1834", "Prévision à 36 h"], ["1847", "Prévision à 48 h"], ["1900", "Prévision à 84 h"], ["1913", "Vagues et vent à 24 h"], ["1926", "Vagues et vent à 48 h"], ["1939", "Vagues et vent à 72 h"], ["2100", "Glaces, Atlantique nord-ouest"], ["2115", "Glaces de la Baltique"], ["2136", "Vagues à 48 h, Atlantique"], ["2200", "Pression, Atlantique et Europe"]];
/* La carte en cours et la suivante, en heure de l'appareil */
Fax.programme = (t = Date.now()) => {
  const L = []; for (const j of [-1, 0, 1]) { const d = new Date(t + j * 864e5); for (const [h, nom] of PROG) L.push({ nom, at: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), +h.slice(0, 2), +h.slice(2)) }); }
  const i = L.findIndex(x => x.at > t), p = L[i - 1]; return { prochaine: L[i], cours: t - p.at < Math.min(L[i].at - p.at, 20 * 6e4) ? p : null };
};
Fax.W = W; g.Fax = Fax; if (typeof module !== "undefined") module.exports = Fax;
})(typeof window !== "undefined" ? window : globalThis);
