/* Les pilotes avec la clé RTL-SDR branchée sur cet appareil, sans rien installer (WebUSB : Chrome ou Edge).
   Tourne à part de la page (Worker). La même recherche que la version du Mac (AirScanner, mac/radio.py) :
   la clé saute par morceaux de 2 MHz de 118 à 137 MHz, on vérifie en silence que c'est une voix (AM), puis on la fait entendre. */
"use strict";
const FS = 2400000, MI = 48000, AUDIO = 12000, BLOC = FS / 20, N = 4096, DEC = FS / MI;       // 50 ms par bloc, cases de 586 Hz
const CENTRES = [...Array(9).keys()].map(i => +(119.0125 + 2 * i).toFixed(4)).concat(136.0125);     // le parasite du centre tombe entre deux canaux
const GAINS = [.9, 7.7, 14.4, 20.7, 28, 33.8, 40.2, 49.6];
const NOMS = { 118.7: "Tour d'Orly", 118.85: "Approche d'Orly", 123.875: "Approche d'Orly", 124.45: "Approche d'Orly", 127.75: "Départs d'Orly",
  118.05: "Approche de Paris (Seine)", 120.325: "Approche de Paris (Seine)", 134.3: "Approche de Paris (Seine)", 134.875: "Approche de Paris (Seine)",
  119.425: "Approche de Villacoublay", 128.95: "Tour de Villacoublay", 120.75: "Tour de Toussus-le-Noble", 121.5: "Fréquence de détresse",
  126.5: "Météo d'Orly", 131.35: "Météo d'Orly (anglais)", 127.475: "Météo de Toussus", 127.125: "Météo de Roissy (anglais)", 128.225: "Météo de Roissy" };
const DONNEES = new Set([131.45, 131.525, 131.55, 131.725, 131.825, 136.7, 136.725, 136.75, 136.775, 136.8, 136.825, 136.875, 136.9, 136.925, 136.95, 136.975]);   // données, pas des voix

/* ---------- Traitement du signal ---------- */
const wait = ms => new Promise(r => setTimeout(r, ms));
function cat(l) { let n = 0; for (const x of l) n += x.length; const o = new Float32Array(n); n = 0; for (const x of l) { o.set(x, n); n += x.length; } return o; }
function pct(a, q) { const s = Float64Array.from(a).sort(), i = (s.length - 1) * q / 100, k = Math.floor(i); return k + 1 < s.length ? s[k] + (s[k + 1] - s[k]) * (i - k) : s[k]; }
function lowpass(cut, fs, taps) {
  const h = new Float64Array(taps); let s = 0;
  for (let i = 0; i < taps; i++) { const t = 2 * cut / fs * (i - (taps - 1) / 2); s += h[i] = (t ? Math.sin(Math.PI * t) / (Math.PI * t) : 1) * (.54 - .46 * Math.cos(2 * Math.PI * i / (taps - 1))); }
  return Float32Array.from(h, v => v / s);
}
/* Filtre (symétrique), avec mémoire d'un bloc à l'autre. */
class Fir {
  constructor(h) { this.h = h; this.t = new Float32Array(h.length - 1); }
  push(x) {
    const h = this.h, L = h.length, z = cat([this.t, x]), o = new Float32Array(x.length); this.t = z.slice(z.length - L + 1);
    for (let i = 0; i < o.length; i++) { let s = 0; for (let k = 0; k < L; k++) s += z[i + k] * h[k]; o[i] = s; }
    return o;
  }
}
/* Trois étages : 2,4 MHz vers 48 kHz, puis 12 kHz (l'AM d'un avion tient dans 9 kHz), puis la voix seule (280 à 3400 Hz). */
const TAPS = 201, H1 = lowpass(24e3, FS, TAPS), T2 = 129, H2 = lowpass(4500, MI, T2), GRAVE = lowpass(280, AUDIO, 101), HV = lowpass(3400, AUDIO, 101).map((v, i) => v - GRAVE[i]);
/* Une fréquence, en AM : le filtre est décalé jusqu'au canal, on ne calcule donc qu'un point sur 50. */
class Canal {
  constructor(off) {
    this.w = off / FS; this.n = 0; this.lev = 0; this.v = new Fir(HV);
    this.c = new Float32Array(TAPS); this.s = new Float32Array(TAPS);
    for (let k = 0; k < TAPS; k++) { const a = -2 * Math.PI * this.w * (k - TAPS + 1); this.c[k] = H1[k] * Math.cos(a); this.s[k] = H1[k] * Math.sin(a); }
    this.tr = new Float32Array(TAPS - 1); this.ti = new Float32Array(TAPS - 1); this.ur = new Float32Array(T2 - 1); this.ui = new Float32Array(T2 - 1);
  }
  push(x) {
    const { c, s } = this, re = cat([this.tr, x.re]), im = cat([this.ti, x.im]), m = x.re.length / DEC, a = new Float32Array(T2 - 1 + m), b = new Float32Array(T2 - 1 + m);
    this.tr = re.slice(re.length - TAPS + 1); this.ti = im.slice(im.length - TAPS + 1); a.set(this.ur); b.set(this.ui);
    for (let i = 0, p = 0; i < m; i++, p += DEC) {
      let u = 0, v = 0; for (let k = 0; k < TAPS; k++) { const r = re[p + k], q = im[p + k]; u += r * c[k] - q * s[k]; v += r * s[k] + q * c[k]; }
      const t = -2 * Math.PI * (this.w * (this.n + p) % 1), C = Math.cos(t), S = Math.sin(t); a[T2 - 1 + i] = u * C - v * S; b[T2 - 1 + i] = u * S + v * C;
    }
    this.n += x.re.length; this.ur = a.slice(m); this.ui = b.slice(m);
    const M = m / 4, e = new Float32Array(M); let moy = 0;
    for (let i = 0; i < M; i++) { let u = 0, v = 0; for (let k = 0, p = i * 4; k < T2; k++, p++) { u += a[p] * H2[k]; v += b[p] * H2[k]; } moy += e[i] = Math.hypot(u, v); } moy /= M;
    const l0 = this.lev || moy, l1 = this.lev = .9 * l0 + .1 * moy;                      // le niveau glisse d'un bloc à l'autre : une marche s'entendrait comme un grésillement
    for (let i = 0; i < M; i++) e[i] = Math.min(2.5, e[i] / Math.max(l0 + (l1 - l0) * i / M, 1e-6));      // un craquement reste petit
    return this.v.push(e).map(v => v * .6);
  }
}
const HANN = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (N - 1))), COS = new Float32Array(N / 2), SIN = new Float32Array(N / 2), REV = new Uint16Array(N);
for (let i = 0; i < N / 2; i++) { COS[i] = Math.cos(2 * Math.PI * i / N); SIN[i] = -Math.sin(2 * Math.PI * i / N); }
for (let i = 0; i < N; i++) { let r = 0; for (let b = 1, c = N >> 1; b < N; b <<= 1, c >>= 1) if (i & b) r |= c; REV[i] = r; }
const FR = new Float32Array(N), FI = new Float32Array(N);
function fft() {
  for (let h = 1, st = N >> 1; h < N; h <<= 1, st >>= 1) for (let i = 0; i < N; i += 2 * h) for (let k = 0, w = 0; k < h; k++, w += st) {
    const p = i + k, q = p + h, c = COS[w], s = SIN[w], x = FR[q] * c - FI[q] * s, y = FR[q] * s + FI[q] * c; FR[q] = FR[p] - x; FI[q] = FI[p] - y; FR[p] += x; FI[p] += y; }
}
/* Spectre en dB, au-dessus du souffle local (qui suit les bosses larges de la FM qui déborde). */
function spectre(blocs) {
  const P = new Float64Array(N); let n = 0;
  for (const x of blocs) for (let o = 0; o + N <= x.re.length; o += N, n++) {
    for (let i = 0; i < N; i++) { const j = REV[i], g = HANN[i]; FR[j] = x.re[o + i] * g; FI[j] = x.im[o + i] * g; }
    fft(); for (let i = 0; i < N; i++) P[i ^ N / 2] += FR[i] * FR[i] + FI[i] * FI[i];
  }
  const p = new Float32Array(N), fl = new Float32Array(N), med = [];
  for (let i = 0; i < N; i++) p[i] = 10 * Math.log10(P[i] / n + 1e-9);
  for (let i = 0; i < N; i += 64) med.push(pct(p.subarray(i, i + 64), 50));
  for (let i = 0; i < N; i++) { const t = Math.max(0, Math.min(63, (i - 32) / 64)), k = Math.min(62, Math.floor(t)); fl[i] = med[k] + (med[k + 1] - med[k]) * (t - k); }
  return { p, fl };
}
const moyenne = (a, i, j) => { let s = 0; for (let k = i; k < j; k++) s += a[k]; return s / (j - i); };
/* Porteuses étroites (une voix d'avion a toujours un trait fin au milieu) : [MHz, dB], de la plus forte à la plus faible. */
function porteuses({ p, fl }, centre) {
  const d = p.map((v, i) => v - fl[i]), out = [], ordre = [...d.keys()].filter(k => d[k] >= 14).sort((a, b) => d[b] - d[a]).slice(0, 60);
  for (const k of ordre) {
    const off = (k - N / 2) * FS / N; if (Math.abs(off) > 1.06e6 || Math.abs(off) < 2000) continue;
    const cote = Math.max(moyenne(p, k - 24, k - 13), moyenne(p, k + 14, k + 25)), f = +(Math.round((centre + off / 1e6) * 120) / 120).toFixed(3);      // canaux au pas de 8,33 kHz
    if (p[k] - cote > 9 && f >= 118 && f < 137 && !out.some(g => Math.abs(f - g[0]) < .02)) out.push([f, d[k]]);
  }
  return out;
}

/* Les bulletins météo des aéroports parlent sans arrêt, toujours du même endroit : ils servent de repère pour régler la clé et placer l'antenne. */
const REPERES = [[126.5, "Orly"], [127.125, "Roissy"], [127.475, "Toussus"], [128.225, "Roissy"]], MORCEAUX = [4, 5];
function reperes(s, centre) {
  return REPERES.filter(([f]) => Math.abs(f - centre) < 1.05).map(([f, nom]) => { const k = N / 2 + Math.round((f - centre) * 1e6 * N / FS); let m = -99, i = k; for (let j = k - 5; j <= k + 5; j++) if (s.p[j] - s.fl[j] > m) { m = s.p[j] - s.fl[j]; i = j; }
    return { f, nom, db: s.p[i] - Math.max(moyenne(s.p, i - 24, i - 13), moyenne(s.p, i + 14, i + 25)) > 6 ? m : 0 }; });
}

/* ---------- La recherche ---------- */
/* Écouté en silence : une voix monte et descend, un parasite ou un souffle reste au même niveau. */
class Candidat {
  constructor(f, centre, t) { this.f = f; this.off = (f - centre) * 1e6; this.last = t; this.dem = new Canal(this.off); this.son = []; this.mods = []; }
  force(n) { this.db = this.db ? .9 * this.db + .1 * n : n; }
  niveau({ p, fl }) { const k = N / 2 + Math.round(this.off * N / FS); let m = -99; for (let i = Math.max(0, k - 7); i < Math.min(N, k + 8); i++) m = Math.max(m, p[i] - fl[i]); return m; }
  push(x) { const y = this.dem.push(x), m = moyenne(y, 0, y.length); let s = 0; for (const v of y) s += (v - m) ** 2; this.mods.push(Math.sqrt(s / y.length)); return y; }
  voix() { const m = this.mods.slice(2), h = m.length >= 8 && pct(m, 90); return h > .05 && h > 1.6 * pct(m, 15); }        // sans le démarrage du filtre
  /* La voix au-dessus du souffle, en dB : à force égale, un micro mal modulé reste brouillé. Le souffle se déduit de la force de la porteuse. */
  clarte() { const m = this.mods.slice(2); return 20 * Math.log10(pct(m, 90) / (.6 * 10 ** ((10 - (this.db || 0)) / 20))); }
}
const RELEVE = 1.5, AUTRES = 5, RETARD = 12;                      // pause avant de passer à un autre qui parle (s), voix surveillées en plus, retard accepté sur le direct (s)
const REPONSE = 4, BOUCLE = 20, JETES = 2, VUS = 2;               // attente de la réponse (s), bulletin en boucle (s), blocs jetés après un saut, blocs regardés
class Recherche {
  /* seuil : force en dB sous laquelle on ne s'arrête pas (0 : tout faire entendre). La netteté dépend de l'avion, pas de la fréquence : il vaut aussi quand on reste sur l'une d'elles. */
  constructor(seuil = 0, chaudes = []) { Object.assign(this, { seuil, chaudes, retard: 0, prec: null, pair: 0, i: 0, saut: 0, centre: CENTRES[0], regle: CENTRES[0], jette: JETES, buf: [], cands: new Map(), cur: null, open: false, skip: {}, fails: {}, checked: 0, sweeps: 0, ask: null, reperes: new Map(), faibles: new Map(), heard: new Map(), lock: null, parle: 0, bars: CENTRES.map(() => 0) }); }
  va(c) { this.cands.clear(); this.prec = null; this.centre = this.regle = c; this.jette = JETES; this.buf = []; }
  suivant(t) { if (this.cur) this.skip[this.cur.f] = t + 120; this.lock = this.cur = null; this.open = false; this.bouge(); }
  /* Rester sur une fréquence touchée dans la liste (0 : reprendre la recherche). */
  reste(f) { this.lock = f || null; this.cur = null; this.cands.clear(); this.open = false; this.va(f ? CENTRES[this.pres(f)] : CENTRES[this.i]); }
  pres(f) { let b = 0; CENTRES.forEach((c, i) => { if (Math.abs(c - f) < Math.abs(CENTRES[b] - f)) b = i; }); return b; }
  /* Le tour complet, et un saut sur trois vers les morceaux où l'on a déjà entendu parler, aujourd'hui ou les autres jours (chaudes). */
  bouge() {
    const chaud = [...new Set([...this.heard].filter(h => !h[1].loop).map(h => h[0]).concat(this.chaudes).map(f => this.pres(f)))].sort((a, b) => a - b);
    if (++this.saut % 3 === 0 && chaud.length) return this.va(CENTRES[chaud[this.saut / 3 % chaud.length]]);
    this.i = (this.i + 1) % CENTRES.length; if (!this.i) this.sweeps++; this.va(CENTRES[this.i]);
  }
  prend(c, t) { this.cur = c; this.cands.delete(c.f); this.open = true; c.last = this.parle = t; const h = this.heard.get(c.f) || { n: 0, loop: false }; h.n++; h.at = t; this.heard.set(c.f, h); delete this.fails[c.f]; }
  liste(t) { return [...this.heard].sort((a, b) => a[1].loop - b[1].loop || b[1].n - a[1].n || b[1].at - a[1].at).slice(0, 12).map(([f, h]) => ({ mhz: f, name: NOMS[f], n: h.n, ago: Math.floor(t - h.at), loop: h.loop, db: h.db })); }
  /* Un bloc de signal, l'heure en secondes ; rend le son à faire entendre (voix : de qui), ou null. */
  push(x, t) {
    if (this.ask !== null) { const a = this.ask; this.ask = null; if (a < 0) this.suivant(t); else this.reste(a); }
    if (this.jette) { this.jette--; return null; }
    if (this.lock && !this.cur) this.cur = new Candidat(this.lock, this.centre, t);
    if (this.cur) return this.ecoute(x, t);
    if (this.cands.size) return this.verifie(x, t);
    this.buf.push(x); if (this.buf.length < VUS) return null;
    const sp = spectre(this.buf), pk = porteuses(sp, this.centre);
    for (const r of reperes(sp, this.centre)) { const v = this.reperes.get(r.f); this.reperes.set(r.f, { nom: r.nom, db: v ? v.db + (r.db - v.db) * .5 : r.db }); }
    for (const [f, d] of pk) if (d < this.seuil && !DONNEES.has(f) && !this.fails[f] && !REPERES.some(r => Math.abs(r[0] - f) < .02)) this.faibles.set(f, t); this.bars[CENTRES.indexOf(this.centre)] = Math.round(pk.length ? pk[0][1] : 0);
    for (const [f] of pk.filter(k => k[1] >= this.seuil).slice(0, 6)) if (!DONNEES.has(f) && !(this.skip[f] >= t)) this.cands.set(f, new Candidat(f, this.centre, t));
    if (this.cands.size) { for (const b of this.buf) this.nourrit(b, t); this.buf = []; } else this.bouge();        // rien n'est perdu du début de la phrase
    return null;
  }
  nourrit(x, t) { const s = spectre([x]); for (const [f, c] of this.cands) { const n = c.niveau(s); c.son.push(c.push(x)); if (n > 10) { c.last = t; c.force(n); } else if (t - c.last > .3) this.cands.delete(f); } }
  verifie(x, t) {
    this.nourrit(x, t);
    for (const [f, c] of this.cands) {
      const v = c.voix(); if (v && this.nette(c)) { this.prend(c, t); return this.rattrape(c); }
      if (c.mods.length > 34) v ? this.brouille(c, t) : this.rate(c, t);                         // 1,7 s sans voix
    }
    if (!this.cands.size) this.bouge();
    return null;
  }
  rattrape(c) { const y = cat(c.son); c.son = []; this.voix = c; return y; }
  ecoute(x, t) {
    const c = this.cur, y = c.push(x), h = this.heard.get(c.f), s = spectre([x]); if (c.mods.length > 80) c.mods.shift();
    const n = c.niveau(s), porteuse = n > (this.open ? Math.max(8, this.seuil - 5) : Math.max(11, this.seuil));       // une voix nette peut faiblir un peu sans être coupée
    if (porteuse) { c.force(n); if (h) h.db = Math.round(c.db); if (!this.open) { this.parle = t; if (this.lock && h && t - h.at > REPONSE) h.n++; } this.open = true; c.last = t; if (h) h.at = t; }
    else if (t - c.last > .2) this.open = false;
    if (!this.lock) {
      this.surveille(x, s, t);
      const boucle = this.open && t - this.parle > BOUCLE;        // un pilote ne parle jamais aussi longtemps : bulletin en boucle
      if (boucle) { h.loop = true; this.skip[c.f] = t + 1800; }
      const autre = (boucle || t - c.last > RELEVE) && this.retard < RETARD && [...this.cands.values()].filter(a => a.ok).sort((a, b) => b.db - a.db)[0];
      if (autre) { this.prend(autre, t); return this.rattrape(autre); }
      if (boucle || t - c.last > REPONSE) { this.cur = null; this.open = false; this.bouge(); }
      if (boucle) { this.voix = c; return y; }
    }
    this.voix = c; return this.open && porteuse ? y : null;                       // dès qu'il lâche son micro, il ne reste qu'un « pschht »
  }
  /* La clé reçoit 2 MHz d'un coup : pendant qu'on en écoute un, les autres sont enregistrés, et le plus net prend la suite depuis le début de sa phrase. */
  surveille(x, s, t) {
    for (const [f, c] of this.cands) {
      if (c.fini) { if (t - c.last > 10) this.cands.delete(f); continue; }
      const n = c.niveau(s); c.son.push(c.push(x)); if (c.son.length > 240) c.son.shift();
      if (n > Math.max(10, this.seuil - 5)) { c.last = t; c.force(n); } else if (t - c.last > .3) { if (c.ok) { c.fini = true; c.son.splice(-6); } else this.cands.delete(f); continue; }
      if (!c.ok) { const v = c.voix(); if (v && this.nette(c)) c.ok = true; else if (c.mods.length > 34) v ? this.brouille(c, t) : this.rate(c, t); } else if (c.mods.length > 80) c.mods.shift();
      if (c.ok && (c.dure = (c.dure || 0) + 1) > BOUCLE * 20) { this.skip[f] = t + 1800; this.cands.delete(f); }                // un bulletin en boucle, à côté
    }
    if (++this.pair % 2 === 0 && this.prec) for (const [f, d] of porteuses(s, this.centre)) {
      if (this.cands.size >= AUTRES) break; if (d < this.seuil || DONNEES.has(f) || this.skip[f] >= t || Math.abs(f - this.cur.f) < .02 || [...this.cands.keys()].some(g => Math.abs(f - g) < .02)) continue;
      const c = new Candidat(f, this.centre, t); c.son.push(c.push(this.prec), c.push(x)); this.cands.set(f, c);
    }
    this.prec = x;
  }
  nette(c) { return !this.seuil || c.clarte() >= (this.seuil >= 34 ? 13 : 8); }
  /* Une voix, mais brouillée : on y revient vite, le prochain à parler sera peut-être net. */
  brouille(c, t) { this.faibles.set(c.f, t); this.skip[c.f] = t + 5; this.cands.delete(c.f); }
  /* Pas une voix : ignoré de plus en plus longtemps. */
  rate(c, t) { const n = this.fails[c.f] = (this.fails[c.f] || 0) + 1; this.skip[c.f] = t + Math.min(600, 10 * 2 ** n); this.checked++; this.cands.delete(c.f); }
  antenne() { const l = [...this.reperes.values()].sort((a, b) => b.db - a.db); return l.length ? { nom: l[0].nom, db: Math.round(l[0].db) } : null; }
  state(t) { const c = this.cur; for (const [f, a] of this.faibles) if (t - a > 300) this.faibles.delete(f); return { antenne: this.antenne(), faibles: this.faibles.size, mhz: c && c.f, testing: c ? 0 : this.cands.size, autres: c ? [...this.cands.values()].filter(a => a.ok).length : 0, checked: this.checked, open: !!(c && this.open), lock: this.lock, db: c && c.db ? Math.round(c.db) : null, sweeps: this.sweeps, bars: this.bars, heard: this.liste(t), found: c && (NOMS[c.f] || "Pilote ou contrôleur") }; }
}

/* Un bloc d'avance : on sait que l'émission s'arrête avant d'en faire entendre la fin, donc on l'éteint en douceur. */
class Porte {
  constructor() { this.y = null; this.de = null; }
  push(y, c) {
    const s = this.y, o = s && { son: s, ...this.de }, suite = y && s && this.c === c;
    if (s && !suite) for (let i = 0, n = Math.min(s.length, 600), d = s.length - n; i < n; i++) s[d + i] *= 1 - i / n;
    if (y && !suite) for (let i = 0; i < 120; i++) y[i] *= i / 120;
    this.y = y; this.c = c; this.de = y && { debut: !suite, f: c.f, db: Math.round(c.db || 0), nom: NOMS[c.f] || "Pilote ou contrôleur" }; return o;
  }
}

/* ---------- La clé ---------- */
const OCCUPEE = "Un autre programme utilise la clé. Ferme-le (dans la fenêtre noire du balayage, appuie sur Q), puis réessaie.", MUETTE = "La clé ne répond pas. Débranche-la, rebranche-la, puis réessaie.", PARTIE = "La clé s'est arrêtée. Vérifie qu'elle est bien branchée, puis réessaie.";
class Souci extends Error {}
class Cle {
  constructor(rtl) { this.rtl = rtl; this.q = []; this.reste = new Uint8Array(0); this.vols = new Set(); this.halt = false; this.ko = false; this.sourd = false; this.attend = null; }
  static async ouvre() {
    const d = (await navigator.usb.getDevices()).find(d => d.vendorId === 0x0bda && (d.productId === 0x2838 || d.productId === 0x2832)); if (!d) throw new Souci("Je ne vois plus la clé. Rebranche-la, puis réessaie.");
    let ouverte = false;
    try { await d.open(); ouverte = true; const r = await RTL.RTL2832U.open(d); await r.setSampleRate(FS); return new Cle(r); }
    catch (e) { console.warn("clé :", e, e && e.cause); if (ouverte) await d.close().catch(() => {}); throw new Souci(!ouverte || /claim|another application/i.test(e.message + (e.cause || "")) ? OCCUPEE : MUETTE); }
  }
  async part() { await this.rtl.resetBuffer(); for (let i = 0; i < 8; i++) this.lit(); }
  /* Huit lectures d'avance (un multiple de 512 octets chacune) : la clé ne s'arrête jamais entre deux. */
  lit() { const v = this.rtl.com.getSamples(65536).then(b => { this.vols.delete(v); if (this.halt) return; if (!this.sourd) this.recu(new Uint8Array(b)); this.lit(); }, e => { this.vols.delete(v); if (!this.halt) { console.warn("clé :", e); this.ko = true; this.reveille(); } }); this.vols.add(v); }
  reveille() { const a = this.attend; this.attend = null; if (a) a(); }
  recu(b) {
    const T = BLOC * 2, z = new Uint8Array(this.reste.length + b.length); z.set(this.reste); z.set(b, this.reste.length); let i = 0;
    for (; i + T <= z.length; i += T) this.q.push(z.subarray(i, i + T)); this.reste = z.slice(i); if (this.q.length > 20) this.q.splice(0, this.q.length - 20); if (this.q.length) this.reveille();
  }
  vide() { this.q = []; this.reste = new Uint8Array(0); }
  async frequence(mhz) { this.sourd = true; try { await this.rtl.setCenterFrequency(Math.round(mhz * 1e6)); } finally { this.sourd = false; this.vide(); } }
  async bloc() {
    const fin = Date.now() + 4000;
    while (!this.q.length) { if (this.ko || Date.now() > fin) throw new Souci(PARTIE); if (this.halt) return null; await Promise.race([new Promise(r => { this.attend = r; }), wait(500)]); }
    const u = this.q.shift(), re = new Float32Array(BLOC), im = new Float32Array(BLOC); let a = 0, b = 0, fort = 0;
    for (let i = 0, j = 0; i < BLOC; i++) { const r = re[i] = u[j++] / 127.5 - 1, q = im[i] = u[j++] / 127.5 - 1; a += r; b += q; if (r > .97 || r < -.97) fort++; }
    a /= BLOC; b /= BLOC; for (let i = 0; i < BLOC; i++) { re[i] -= a; im[i] -= b; }
    return { re, im, fort: fort / BLOC };
  }
  async ferme() { this.halt = true; this.reveille(); await Promise.race([Promise.allSettled([...this.vols]), wait(1500)]); await this.rtl.close().catch(() => {}); }
}
/* La meilleure sensibilité : celle où les bulletins météo sortent le mieux du souffle. Trop fort, les émetteurs FM voisins saturent la clé et écrasent les avions. */
async function sensibilite(cle) {
  const L = [];
  for (const g of GAINS) {
    await cle.rtl.setGain(g); let r = [], fort = 0;
    for (const i of MORCEAUX) { await cle.frequence(CENTRES[i]); const b = []; for (let k = 0; k < 4; k++) { const x = await cle.bloc(); if (!x) return; if (k) { b.push(x); fort = Math.max(fort, x.fort); } } r.push(...reperes(spectre(b), CENTRES[i])); }
    const db = r.map(x => x.db).sort((a, b) => b - a).slice(0, 2); if (fort < .003 || !L.length) L.push({ g, note: (db[0] + db[1]) / 2, haut: db[0], r });
  }
  const top = L.reduce((a, b) => b.note > a.note ? b : a);
  if (top.haut >= 14) {                                            // à qualité égale, le réglage le plus bas : il craint moins les émetteurs voisins
    const x = L.find(x => x.note >= top.note - 1), z = L[L.length - 1]; await cle.rtl.setGain(x.g); return { gain: x.g, reperes: x.r, gene: z.g > x.g && z.note < top.note - 6, courbe: L.map(x => x.g + ":" + Math.round(x.haut)).join(" ") };
  }
  return { gain: await souffle(cle), gene: false, courbe: "" };
}
/* Sans repère : celle qui monte plus que le souffle. */
async function souffle(cle) {
  let best = null;
  for (const g of GAINS.slice(1)) {
    await cle.rtl.setGain(g); let q = 0, fort = 0;
    for (const i of [0, 2, 4]) { await cle.frequence(CENTRES[i]); let x; for (let k = 0; k < 3; k++) { x = await cle.bloc(); if (!x) return; } fort = Math.max(fort, x.fort); q += (g - moyenne(spectre([x]).fl, 0, N)) / 3; }
    if (fort > .003) break; if (!best || q > best[0] + 1) best = [q, g];
  }
  const g = best ? best[1] : GAINS[0]; await cle.rtl.setGain(g); return g;
}

let cle = null, rech = null, halt = false, seuil = 0, chaudes = [], demande = 0;
async function tourne() {
  try {
    cle = await Cle.ouvre(); if (halt) return;
    await cle.frequence(CENTRES[0]); await cle.part();
    const reg = await sensibilite(cle), t = () => performance.now() / 1000; if (halt || !reg) return; console.log("pilotes : sensibilité " + reg.gain + " dB, " + reg.courbe);
    rech = new Recherche(seuil, chaudes); for (const r of reg.reperes || []) rech.reperes.set(r.f, r); if (demande) rech.ask = demande; else if (chaudes.length) rech.va(CENTRES[rech.i = rech.pres(chaudes[0])]); const porte = new Porte(); let dit = 0;
    while (!halt) {
      if (rech.regle !== null) { const f = rech.regle; rech.regle = null; await cle.frequence(f); }
      const x = await cle.bloc(); if (!x) break; const y = rech.push(x, t()), o = porte.push(y, rech.voix); if (o) postMessage(o, [o.son.buffer]);
      if (t() - dit > .25) { dit = t(); postMessage({ etat: { ...rech.state(dit), reglage: reg } }); }
    }
  } catch (e) { console.warn("pilotes :", e); if (!halt) postMessage({ err: e instanceof Souci ? e.message : PARTIE }); }
  finally { if (cle) await cle.ferme(); postMessage({ fini: true }); }
}
if (typeof importScripts === "function") {
  importScripts("rtl.min.js");
  onmessage = e => { const m = e.data; if (m.stop) { halt = true; if (cle) { cle.halt = true; cle.reveille(); } } else if ("rester" in m) { demande = m.rester; if (rech) rech.ask = m.rester; } else if (m.chaudes) chaudes = m.chaudes; else if ("retard" in m) { if (rech) rech.retard = m.retard; } else if ("seuil" in m) { seuil = m.seuil; if (rech) rech.seuil = seuil; } else if (m.suivant) { if (rech) rech.ask = -1; } };
  tourne();
} else if (typeof module === "object") module.exports = { sensibilite, reperes, Canal, Recherche, Porte, spectre, porteuses, CENTRES, BLOC, FS };
