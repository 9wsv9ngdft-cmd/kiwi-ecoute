/* Le moteur de l'appli Radio en ligne : tout se passe dans le navigateur, le Mac et la clé ne servent pas.
   - FM : le direct officiel de chaque radio sur Internet ;
   - ondes courtes : un KiwiSDR public (port de mac/kiwi.py : cascade de la bande, repérage des voix, « Suivant ») ;
   - relais : un OpenWebRX public près de Paris ;
   - avions : airplanes.live.
   Les récepteurs publics ne parlent qu'en « ws:// », interdit depuis une page https : le Worker (routes /radio/…) fait suivre. */
const Moteur = (() => {
"use strict";
const PASSE = window.__PASSE || "https://wouaf-notifs.6fgbcr2vtp.workers.dev", WSS = PASSE.replace(/^http/, "ws");
const HOME = [48.82, 2.27];                                       // centre d'Issy, comme la version du Mac

/* ---------- Les boutons (à modifier ici) ---------- */
const RF = n => "https://icecast.radiofrance.fr/" + n + "-midfi.mp3";
// id, nom, MHz à Paris, adresses du direct, nom dans l'annuaire radio-browser.info (essayé si les adresses ne répondent plus)
const FM = [
  ["inter", "France Inter", 87.8, [RF("franceinter")], "France Inter"], ["info", "France Info", 105.5, [RF("franceinfo")], "France Info"],
  ["culture", "France Culture", 93.5, [RF("franceculture")], "France Culture"], ["musique", "France Musique", 91.7, [RF("francemusique")], "France Musique"],
  ["fip", "FIP", 105.1, [RF("fip")], "FIP"], ["ici", "Ici Paris", 107.1, [RF("fb1071")], "ici Paris"],
  ["rtl", "RTL", 104.3, ["https://icecast.rtl.fr/rtl-1-44-128", "https://streaming.radio.rtl.fr/rtl-1-44-128"], "RTL"],
  ["europe1", "Europe 1", 104.7, ["https://europe1.lmn.fm/europe1.mp3", "https://ais-live.cloud-services.paris/europe1.mp3"], "Europe 1"],
  ["rmc", "RMC", 103.1, ["https://audio.bfmtv.com/rmcradio_128.mp3"], "RMC"],
  ["nova", "Nova", 101.5, ["https://novazz.ice.infomaniak.ch/novazz-128.mp3"], "Radio Nova"], ["tsf", "TSF Jazz", 89.9, ["https://tsfjazz.ice.infomaniak.ch/tsfjazz-high.mp3"], "TSF Jazz"],
  ["classique", "Classique", 101.1, ["https://radioclassique.ice.infomaniak.ch/radioclassique-high.mp3"], "Radio Classique"],
  ["nostalgie", "Nostalgie", 90.4, ["https://scdn.nrjaudio.fm/adwz2/fr/30601/mp3_128.mp3"], "Nostalgie"],
  ["rfm", "RFM", 103.9, ["https://stream.rfm.fr/rfm.mp3", "https://ais-live.cloud-services.paris/rfm.mp3"], "RFM"],
  ["skyrock", "Skyrock", 96, ["https://icecast.skyrock.net/s/natio_aac_128k"], "Skyrock"],
  ["route", "Autoroute", 107.7, ["https://sanef.ice.infomaniak.ch/sanef1077-idf.mp3"], "Sanef 107.7"] ];
const WORLD = [ ["monde", "Lancer la recherche", null, "S'arrête dès que quelqu'un parle"], ["monde80", "France, le soir", [80], "80 m · le soir et la nuit"],
  ["monde40", "France et Europe", [40], "40 m · le plus animé le jour"], ["monde20", "Monde entier", [20], "20 m · en journée"] ];
// Ondes courtes sur une fréquence fixe : kHz, mode, nom, note, quand (toujours, jour, nuit, midi). Reprises du guide.
const OC = [ [6070, "am", "Channel 292", "Petite radio allemande, musique", "t"], [6085, "am", "Radio Mi Amigo", "Pop et souvenirs des pirates", "t"],
  [8957, "usb", "Météo des aéroports", "Shannon, en anglais, en boucle", "t"], [5505, "usb", "Météo des aéroports (nuit)", "Shannon, la fréquence de nuit", "n"], [13264, "usb", "Météo des aéroports (jour)", "Shannon, la fréquence de jour", "j"],
  [9650, "am", "Radios du monde, 31 m", "Radios internationales", "t"], [7400, "am", "Radios du monde, 41 m", "Le soir, parfois en français", "n"], [6050, "am", "Radios du monde, 49 m", "La bande reine du soir", "n"],
  [11850, "am", "Radios du monde, 25 m", "Asie, Moyen-Orient, Afrique", "j"], [15400, "am", "Radios du monde, 19 m", "Vers l'Afrique, souvent en français", "m"],
  [9955, "am", "WRMI, Floride", "Traverse l'Atlantique la nuit", "n"], [9996, "cw", "Horloge de Moscou", "Des bips de l'heure exacte", "t"], [10000, "am", "Horloge des États-Unis", "Une voix donne l'heure", "n"] ];
// Relais écoutés par le récepteur de F1UBL (Maurepas, Yvelines). « issy » sert aussi au décor.
const RELAIS = [ ["issy", "Issy", 145.325, "F5ZSY · surtout 8 h et 20 h"], ["appel", "Canal d'appel", 145.5, "Où l'on s'appelle avant de changer"], ["paris15", "Paris 15e", 145.3875, "F1ZPX"],
  ["paris16a", "Paris 16e", 145.7, "F1ZSY"], ["mesnil", "Le Mesnil-le-Roi", 145.75, "F5ZEQ"], ["rambouillet", "Rambouillet", 145.6875, "Tout près du récepteur"], ["lilas", "Les Lilas", 430.1, "F1ZUS"], ["iss", "Station spatiale", 145.8, "Quand elle passe au-dessus"] ];
const OWRX = "f1ubl.ddns.net:8073";
// Récepteurs d'ondes courtes, dans l'ordre d'essai (les mêmes que dans le guide et que dans le Worker)
const HOSTS = ["f5nkp.freeboxos.fr:8073", "pi3zvl.proxy.kiwisdr.com:8073", "hb9rlm.ddns.net:8073", "sdr.mimosys.net:8074", "kiwisdr-mg.dyndns.org:8073", "nordheide2.proxy.kiwisdr.com:8073",
  "wildmountain.ham-radio-op.net:8073", "astw.proxy.kiwisdr.com:8073", "f1ubl.ddns.net:80", "kiwisdr.ddnss.de:8073", "i1fqh.proxy.kiwisdr.com:8073", "kiwi.ea2rcf.org:8073", "kiwisdr.g0dub.uk:8073", "argyllsdr.ddns.net:8073", "f1jeksdr1.ddns.net:8073"];
const BANDS = { 80: ["80 m", 3600, 3800, "lsb", 17, 8], 40: ["40 m", 7050, 7200, "lsb", 7, 19], 20: ["20 m", 14112, 14345, "usb", 8, 18] };
const good = (b, h) => { const [, , , , a, z] = BANDS[b]; return a < z ? h >= a && h < z : h >= a || h < z; };
const quand = (w, h) => w === "t" || w === "j" && h >= 8 && h < 18 || w === "n" && (h >= 17 || h < 8) || w === "m" && h >= 10 && h < 16;
const heure = () => +new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).format(new Date());

const P = {};
for (const [id, name, mhz, urls, dir] of FM) P[id] = { id, name, mhz, urls, dir, mode: "fm" };
for (const [id, name, bands, note] of WORLD) P[id] = { id, name, mhz: null, bands, note, mode: "monde" };
for (const [khz, m, name, note, w] of OC) P["oc" + khz] = { id: "oc" + khz, name, mhz: khz / 1000, khz, m, note, w, mode: "oc" };
for (const [id, name, mhz, note] of RELAIS) P[id] = { id, name, mhz, note, mode: "relais" };

/* ---------- Petites aides ---------- */
class Souci extends Error {}
const now = () => performance.now() / 1000, wait = ms => new Promise(r => setTimeout(r, ms));
function pct(a, q) { const s = Float32Array.from(a).sort(), i = (s.length - 1) * q / 100, k = Math.floor(i); return k + 1 < s.length ? s[k] + (s[k + 1] - s[k]) * (i - k) : s[k]; }
function cat(l) { let n = 0; for (const x of l) n += x.length; const o = new Float32Array(n); n = 0; for (const x of l) { o.set(x, n); n += x.length; } return o; }
const tail = (y, n) => y.length > n ? y.slice(y.length - Math.floor(n)) : y;
const mem = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };

/* ---------- La sortie du son ---------- */
let ctx = null, an = null, low = null, at = 0, srcs = new Set();
function reveille() {                                             // à appeler dans le toucher : l'iPhone n'accepte le son qu'à ce moment
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) {}    // sinon l'interrupteur « silencieux » coupe le son
  if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); an = ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = .55; an.connect(ctx.destination);
    low = ctx.createBiquadFilter(); low.type = "lowpass"; low.frequency.value = 4200; low.connect(an); }
  if (ctx.state !== "running") ctx.resume();
}
function silence() { for (const s of srcs) { try { s.stop(); } catch (e) {} } srcs.clear(); at = 0; }
/* Rythme du récepteur (12 kHz) vers celui de l'appareil, sans clic entre les morceaux, volume égalisé. */
class Sortie {
  constructor() { this.pos = 0; this.prev = new Float32Array(1); this.vol = .1; }
  push(y, rate) {
    if (!y.length || !ctx) return 0;
    let e = 0; for (const v of y) e += v * v; e = Math.sqrt(e / y.length);
    this.vol = Math.max(.02, .97 * this.vol + .03 * e);
    const g = Math.min(6, .13 / this.vol), x = cat([this.prev, y]), st = rate / ctx.sampleRate, n = Math.max(0, Math.ceil((x.length - 1 - this.pos) / st));
    if (n) { const b = ctx.createBuffer(1, n, ctx.sampleRate), ch = b.getChannelData(0);
      for (let i = 0; i < n; i++) { const t = this.pos + i * st, k = Math.floor(t), f = t - k; ch[i] = Math.max(-1, Math.min(1, (x[k] + ((x[k + 1] ?? x[k]) - x[k]) * f) * g)); }
      const c = ctx.currentTime; if (at < c + .02) at = c + .3;   // petite réserve contre les coupures
      if (at < c + 6) { const s = ctx.createBufferSource(); s.buffer = b; s.connect(low); s.start(at); srcs.add(s); s.onended = () => srcs.delete(s); at += n / ctx.sampleRate; } }
    this.pos = this.pos + n * st - (x.length - 1); this.prev = x.slice(-1);
    return Math.min(1, e * g);
  }
}

/* ---------- Reconnaître une voix ---------- */
function fft(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let L = 2; L <= n; L <<= 1) { const a = (inv ? 2 : -2) * Math.PI / L, h = L >> 1, c = new Float64Array(h), s = new Float64Array(h); for (let k = 0; k < h; k++) { c[k] = Math.cos(a * k); s[k] = Math.sin(a * k); }
    for (let i = 0; i < n; i += L) for (let k = 0; k < h; k++) { const p = i + k, q = p + h, x = re[q] * c[k] - im[q] * s[k], y = re[q] * s[k] + im[q] * c[k]; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
/* [part du temps où l'on entend une corde vocale, variation de la hauteur] ; marche même un peu à côté de la fréquence */
function voiced(y, rate) {
  const n = y.length; let N = 1; while (N < n) N <<= 1;
  const re = new Float64Array(N), im = new Float64Array(N); re.set(y); fft(re, im); for (let i = N / 2 + 1; i < N; i++) re[i] = im[i] = 0; fft(re, im, true);
  const env = new Float32Array(n); let ref = 0; for (let i = 0; i < n; i++) { env[i] = 2 * Math.hypot(re[i], im[i]); ref += env[i] ** 2; } ref = Math.sqrt(ref / Math.max(1, n)) + 1e-9;
  const L = Math.floor(rate * .064), a = Math.floor(rate / 330), b = Math.floor(rate / 75), pitch = []; let tot = 0;
  for (let i = 0; i < n - L - b; i += L >> 1) {
    tot++; let q = 0; for (let k = 0; k < L + b; k++) q += env[i + k] ** 2; if (Math.sqrt(q / (L + b)) < .25 * ref) continue;
    let m0 = 0; for (let k = 0; k < L; k++) m0 += env[i + k]; m0 /= L; let e0 = 0; for (let k = 0; k < L; k++) e0 += (env[i + k] - m0) ** 2;
    let best = -2, bl = a, lo = 2;
    for (let l = a; l < b; l += 2) { let m = 0, d = 0, e = 0; for (let k = 0; k < L; k++) m += env[i + l + k]; m /= L; for (let k = 0; k < L; k++) { const v = env[i + l + k] - m; d += (env[i + k] - m0) * v; e += v * v; }
      const r = d / (Math.sqrt(e0 * e) + 1e-9); if (r > best) { best = r; bl = l; } if (r < lo) lo = r; }
    if (best > .42 && best - lo > .5) pitch.push(Math.log2(rate / bl));
  }
  return !tot || pitch.length < 4 ? [0, 0] : [pitch.length / tot, pct(pitch, 85) - pct(pitch, 15)];
}
const isVoice = (y, rate) => { const [v, d] = voiced(y, rate); return v > .2 && d > .03 && d < 1.7; };
/* Fréquences (kHz) où une voix en bande latérale semble occuper la bande, de la plus forte à la plus faible. q = pointes de la cascade */
function spots(q, start, width, lo, hi, mode) {
  const med = pct(q, 50), n = q.length, c = new Float64Array(n + 1); for (let i = 0; i < n; i++) c[i + 1] = c[i] + Math.min(q[i] - med, 35);
  const ix = f => Math.max(0, Math.min(n, Math.round((f - start) / width * n)));
  const mean = (a, b) => { if (a > b) [a, b] = [b, a]; const i = ix(a), j = ix(b); return i < n ? (c[Math.max(j, i + 1)] - c[i]) / Math.max(1, j - i) : 0; };
  const s = mode === "lsb" ? -1 : 1, out = [];
  for (let f = Math.ceil(lo * 2) / 2; f <= hi; f += .5) {
    if (s < 0 && f - 2.7 < lo || s > 0 && f + 2.7 > hi) continue;
    const band = [.3, .9, 1.5, 2.1].map(a => mean(f + s * a, f + s * (a + .6))), side = mean(f - s * .2, f - s);
    if ([...band].sort((a, b) => a - b)[1] < 2.5) continue;       // il faut de l'énergie dans au moins trois quarts de la bande
    const m = (band[0] + band[1] + band[2] + band[3]) / 4, score = m + .6 * band[0] - .8 * Math.max(0, side) + (f % 1 ? 0 : .6);
    if (m > 4 && score > 4) out.push([score, f]);
  }
  const keep = []; for (const [, f] of out.sort((a, b) => b[0] - a[0])) if (keep.every(g => Math.abs(f - g) >= 2.5)) keep.push(f);
  return keep;
}

/* ---------- Un KiwiSDR ---------- */
const WHY = { too_busy: "complet", down: "à l'arrêt", badp: "refusé", redirect: "déplacé" };
function ouvre(q) { return new Promise((ok, no) => { const w = new WebSocket(WSS + "/radio/ws?" + new URLSearchParams(q)); w.binaryType = "arraybuffer"; const t = setTimeout(() => { w.close(); no(new Souci("pas de réponse")); }, 8000);
  w.onopen = () => { clearTimeout(t); ok(w); }; w.onclose = w.onerror = () => { clearTimeout(t); no(new Souci("refusé")); }; }); }
let passeOk = null;                                               // le Worker a-t-il les routes /radio ?
async function etat(h) {
  let r; try { r = await fetch(PASSE + "/radio/etat?h=" + encodeURIComponent(h), { signal: AbortSignal.timeout(8000) }); } catch (e) { return null; }
  passeOk = r.status !== 404; return r.ok ? r.text() : null;
}
async function libre(h) {
  const t = await etat(h); if (!t) return null;
  const v = {}; for (const m of t.matchAll(/^(\w+)=(.*?)\r?$/gm)) v[m[1]] = m[2];
  return v.offline !== "yes" && +v.users < +v.users_max ? v : null;
}
class Kiwi {
  constructor(host, ts) { Object.assign(this, { host, ts: ts || String(Date.now() % 1e9), rate: 0, span: 30000, foff: 0, rows: [], zoom: 7, start: 0, since: 1e18, son: null, err: null, dead: false }); }
  _msg(u8, w) {
    for (const p of new TextDecoder().decode(u8.subarray(4)).split(" ")) { const i = p.indexOf("="), k = i < 0 ? p : p.slice(0, i), v = i < 0 ? "" : p.slice(i + 1);
      if (k in WHY && !(k === "badp" && v === "0")) this.fail(WHY[k]);
      else if (k === "audio_rate") w.send("SET AR OK in=" + (+v | 0) + " out=48000");
      else if (k === "sample_rate") this.rate = +v; else if (k === "bandwidth") this.span = v / 1000; else if (k === "freq_offset") this.foff = +v;
      else if (k === "wf_setup") { for (const m of ["SET maxdb=-10 mindb=-110", "SET wf_comp=0", "SET wf_speed=4", "SET interp=13", "SET ident_user=SWL"]) w.send(m); this.wfok = true; if (this.want != null) this._look(); } }
  }
  fail(m) { if (!this.dead) this.err = this.err || m; }
  async open(bande) {
    const s = this.snd = await ouvre({ h: this.host, t: this.ts, s: "son" }); if (this.dead) { s.close(); throw new Souci("arrêté"); }
    s.onclose = s.onerror = () => this.fail("le récepteur a coupé");
    s.onmessage = e => { if (typeof e.data === "string") return; const d = new Uint8Array(e.data), t = String.fromCharCode(d[0], d[1], d[2]);
      if (t === "MSG") return this._msg(d, s); if (t !== "SND" || d[3] & 0x18 || !this.son) return;
      const n = d.length - 10 >> 1, v = new DataView(d.buffer, d.byteOffset + 10), y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = v.getInt16(i * 2) / 32768; this.son(y); };
    s.send("SET auth t=kiwi p="); const t0 = now(); while (!this.rate) { if (this.err) throw new Souci(this.err); if (now() - t0 > 8) throw new Souci("pas de réponse"); await wait(50); }
    for (const m of ["SET squelch=0 max=0", "SET genattn=0", "SET gen=0 mix=-1", "SET ident_user=SWL", "SET compression=0", "SET agc=1 hang=0 thresh=-110 slope=6 decay=1000 manGain=50", "SET keepalive"]) s.send(m);
    if (bande) { const w = this.wf = await ouvre({ h: this.host, t: this.ts, s: "bande" }); if (this.dead) { w.close(); throw new Souci("arrêté"); }
      w.onclose = w.onerror = () => this.fail("la bande a coupé");
      w.onmessage = e => { if (typeof e.data === "string") return; const d = new Uint8Array(e.data);
        if (d[0] === 87) { if (d.length >= 1040 && now() > this.since) { this.rows.push(d.slice(16, 1040)); if (this.rows.length > 61) this.rows.shift(); } } else this._msg(d, w); };
      w.send("SET auth t=kiwi p="); }
    this.tic = setInterval(() => { for (const w of [this.snd, this.wf]) if (w && w.readyState === 1) w.send("SET keepalive"); }, 1000);
  }
  get width() { return this.span / 2 ** this.zoom; }
  look(lo, hi) { this.want = Math.max(0, (lo + hi) / 2 - this.width / 2); this.rows = []; this.since = 1e18; if (this.wfok) this._look(); }
  _look() { this.start = this.want; this.wf.send("SET zoom=" + this.zoom + " start=" + Math.round((this.start - this.foff) / this.span * 2 ** 14 * 1024)); this.rows = []; this.since = now() + .8; }   // les premières lignes sont encore à l'ancienne place
  tune(khz, mode) { const [a, b] = { lsb: [-2700, -250], usb: [250, 2700], am: [-4900, 4900], cw: [300, 700] }[mode]; this.snd.send("SET mod=" + mode + " low_cut=" + a + " high_cut=" + b + " freq=" + (khz - this.foff).toFixed(3)); }
  close() { this.dead = true; this.son = null; clearInterval(this.tic); for (const w of [this.snd, this.wf]) if (w) { w.onclose = w.onerror = w.onmessage = null; try { w.close(1000); } catch (e) {} } }
}

/* ---------- Une écoute sur les ondes courtes : une fréquence fixe, ou la recherche ---------- */
const bad = {};
class Ondes {
  constructor(p) { Object.assign(this, { p, k: null, cur: null, open: false, testing: 0, checked: 0, bars: [], at: null, where: "", halt: false, jump: false, i: 0, skip: {}, fails: {}, out: new Sortie(), level: 0 });
    const h = heure(); this.bands = p.mode === "oc" ? [] : p.bands || [80, 40, 20].sort((a, b) => good(b, h) - good(a, h)); }
  stop() { this.halt = true; if (this.k) this.k.close(); }
  next() { this.jump = true; silence(); }
  async connect() {
    const L = HOSTS.filter(h => !(bad[h] > now()));
    for (let i = 0; i < L.length && !this.halt; i += 4) {        // quatre demandes d'état à la fois, mais une seule écoute
      const g = L.slice(i, i + 4), st = await Promise.all(g.map(libre));
      if (passeOk === false) throw new Souci("Il manque encore le passage vers les récepteurs en ligne. Les radios FM marchent.");
      for (let j = 0; j < g.length && !this.halt; j++) { if (!st[j]) continue;
        const k = this.k = new Kiwi(g[j], st[j].ts);
        try { await k.open(this.p.mode !== "oc"); if (this.halt) return; this.where = (st[j].loc || "").split(",")[0].trim().slice(0, 40);
          const c = (st[j].gps || "").match(/-?\d+(?:\.\d+)?/g); this.at = c && c.length > 1 ? c.slice(0, 2).map(x => Math.round(x * 10) / 10) : null; return; }
        catch (e) { k.close(); bad[g[j]] = now() + 120; } } }
    if (!this.halt) throw new Souci("Aucun récepteur en ligne n'est libre pour l'instant. Réessaie dans quelques minutes.");
  }
  async run() {
    await this.connect();
    while (!this.halt) {
      try { await (this.p.mode === "oc" ? this.fixe() : this.pass()); }
      catch (e) { if (this.halt) return; if (!(e instanceof Souci)) throw e; bad[this.k.host] = now() + 900; this.k.close(); this.k = null; this.cur = null; this.open = false; silence(); await this.connect(); }   // temps d'écoute fini, coupure : récepteur suivant
    }
  }
  check() { if (this.k.err) throw new Souci(this.k.err); }
  async fixe() { const k = this.k; let n = now(); k.son = y => { n = now(); this.level = this.out.push(y, k.rate); }; k.tune(this.p.khz, this.p.m); this.open = true;
    while (!this.halt) { await wait(200); this.check(); if (now() - n > 10) throw new Souci("plus de son"); } }
  async hear(f, mode, secs, first = 0) {                          // en silence, après avoir laissé le réglage arriver
    const k = this.k, t0 = now(), out = []; let n = 0; k.tune(f, mode); k.son = y => { if (now() - t0 > first) { out.push(y); n += y.length; } };
    while (n < secs * k.rate && now() - t0 < first + secs + 3 && !this.halt && !this.jump) { await wait(40); this.check(); } k.son = null; return cat(out);
  }
  async pass() {
    const [, lo, hi, mode] = BANDS[this.bands[this.i % this.bands.length]], k = this.k; this.jump = false; k.look(lo, hi);
    for (let r = this.bands.length > 1 ? 1 : 3; r && !this.halt && !this.jump; r--) {
      const t1 = now(); while (!this.halt && !this.jump) { await wait(100); this.check(); if (k.rows.length >= 12 && now() - t1 > 2.6) break; if (now() - t1 > 14) throw new Souci("pas d'image de la bande"); }
      if (this.halt || this.jump) return;
      const rows = k.rows.slice(), q = new Float32Array(1024), col = new Float32Array(rows.length); for (let i = 0; i < 1024; i++) { rows.forEach((x, j) => { col[j] = x[i]; }); q[i] = pct(col, 85); }   // une voix a des trous : on garde ses pointes
      const med = pct(q, 50), a = Math.max(0, Math.round((lo - k.start) / k.width * 1024)), b = Math.min(1024, Math.round((hi - k.start) / k.width * 1024)); this.bars = Array.from({ length: 73 }, (_, i) => { let m = 0; for (let j = a + Math.floor(i * (b - a) / 73); j < a + (i + 1) * (b - a) / 73; j++) m = Math.max(m, Math.min(40, q[j] - med)); return Math.floor(m); });
      const todo = spots(q, k.start, k.width, lo, hi, mode).filter(f => !(this.skip[f] > now())).slice(0, 14);
      for (let n = 0; n < todo.length; n++) { const f = todo[n]; this.testing = todo.length - n;
        let y = await this.hear(f, mode, 1.5, .55);
        if (n < 3 && !this.fails[f] && !this.halt && !this.jump && !isVoice(y, k.rate)) y = tail(cat([y, await this.hear(f, mode, 1.5)]), 2.4 * k.rate);      // peut-être une pause entre deux phrases
        if (this.halt || this.jump) break;
        if (isVoice(y, k.rate)) { this.testing = 0; await this.stay(f, y); if (this.halt || this.jump) break; }
        else { this.checked++; const c = this.fails[f] = (this.fails[f] || 0) + 1; this.skip[f] = now() + Math.min(600, 8 * 2 ** c); } }
      this.testing = 0;
    }
    if (!this.jump) this.i++;
  }
  async stay(f, y) {
    const k = this.k; let last = now(), l = [y], n = 0; this.cur = f; this.open = true; delete this.fails[f]; this.out = new Sortie(); this.level = this.out.push(y, k.rate);
    k.son = z => { this.level = this.out.push(z, k.rate); l.push(z); n += z.length; };
    while (!this.halt && !this.jump) { await wait(100); this.check();
      if (n > k.rate * .8) { n = 0; const z = tail(cat(l), k.rate * 1.8); l = [z]; this.open = isVoice(z, k.rate); if (this.open) last = now(); }
      if (now() - last > 9) break; }                              // plus personne : on repart chercher
    k.son = null; const s = now() + (this.jump ? 600 : 20); for (const d of [0, -.5, .5, -1, 1]) this.skip[f + d] = s; this.cur = null; this.open = false; this.jump = false; silence();     // « Suivant » : reste sur la même bande
  }
  state() { const f = this.cur, o = this.p.mode === "oc"; return { ready: !!(this.k && this.k.rate && !this.k.err), open: !!this.open, level: this.level, where: this.where, at: this.at, ...(o ? {} : { mhz: f && f / 1000, testing: this.testing, checked: this.checked, bars: this.bars, band: BANDS[this.bands[this.i % this.bands.length]][0], found: f ? "Radioamateurs" : null }) }; }
}

/* ---------- Un relais, par un OpenWebRX public (protocole de jketterl/openwebrx) ---------- */
const IX = [-1, -1, -1, -1, 2, 4, 6, 8], STEPS = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
class Adpcm {
  constructor() { this.si = this.pr = this.ph = this.sy = this.left = 0; this.b = []; }
  nib(v) { const s = STEPS[this.si]; let d = s >> 3; if (v & 1) d += s >> 2; if (v & 2) d += s >> 1; if (v & 4) d += s; this.pr = Math.max(-32768, Math.min(32767, this.pr + (v & 8 ? -d : d))); this.si = Math.max(0, Math.min(88, this.si + IX[v & 7])); return this.pr / 32768; }
  decode(u8) { const o = new Float32Array(u8.length * 2); let n = 0;
    for (const x of u8) { if (this.ph === 0) { this.sy = x === "SYNC".charCodeAt(this.sy) ? this.sy + 1 : 0; if (this.sy === 4) { this.ph = 1; this.b = []; } }
      else if (this.ph === 1) { this.b.push(x); if (this.b.length === 4) { this.si = Math.min(88, this.b[0] | this.b[1] << 8); this.pr = (this.b[2] | this.b[3] << 8) << 16 >> 16; this.left = 1000; this.ph = 2; } }
      else { o[n++] = this.nib(x & 15); o[n++] = this.nib(x >> 4); if (this.left-- === 0) { this.sy = 0; this.ph = 0; } } }
    return o.slice(0, n); }
}
class Relais {
  constructor(p) { Object.assign(this, { p, halt: false, open: false, cfg: {}, prof: null, users: 1, set: false, asked: 0, out: new Sortie(), dec: new Adpcm(), level: 0, floor: 1e9, db: null, l: [], n: 0, voice: 0, err: null, where: "Maurepas" }); }
  stop() { this.halt = true; if (this.w) { this.w.onclose = this.w.onmessage = null; this.w.close(1000); } }
  next() {}
  send(o) { if (this.w.readyState === 1) this.w.send(JSON.stringify(o)); }
  async run() {
    const t = await etat(OWRX); if (this.halt) return;
    if (passeOk === false) throw new Souci("Il manque encore le passage vers les récepteurs en ligne. Les radios FM marchent.");
    if (!t) throw new Souci("Le récepteur de Maurepas ne répond pas. Réessaie plus tard.");
    try { this.info = JSON.parse(t); } catch (e) { this.info = {}; }
    const w = this.w = await ouvre({ h: OWRX }).catch(() => { throw new Souci("Le récepteur de Maurepas est complet ou arrêté."); }); if (this.halt) return w.close();
    w.onclose = () => { this.err = this.err || "Le récepteur de Maurepas a coupé. Réessaie."; }; w.onmessage = e => this.msg(e.data);
    w.send("SERVER DE CLIENT client=radio type=receiver");
    const t0 = now(); while (!this.halt) { await wait(150); if (this.err) throw new Souci(this.err); if (!this.set && now() - t0 > 15) throw new Souci("Le récepteur de Maurepas n'écoute pas cette bande en ce moment."); }
  }
  msg(d) {
    if (typeof d !== "string") { const u = new Uint8Array(d); if (u[0] === 2 && this.set) this.audio(u.subarray(1)); return; }
    if (d.startsWith("CLIENT DE SERVER")) { this.send({ type: "connectionproperties", params: { output_rate: 12000, hd_output_rate: 48000 } }); this.send({ type: "dspcontrol", action: "start" }); return; }
    let m; try { m = JSON.parse(d); } catch (e) { return; }
    if (m.type === "config") { Object.assign(this.cfg, m.value); if ("center_freq" in m.value || "samp_rate" in m.value) this.tune(); }
    else if (m.type === "profiles") { this.prof = m.value; this.tune(); } else if (m.type === "clients") this.users = m.value;
    else if (m.type === "smeter") this.db = 10 * Math.log10(Math.max(1e-15, m.value));
    else if (m.type === "backoff") this.err = "Le récepteur de Maurepas est complet. Réessaie dans quelques minutes."; else if (m.type === "sdr_error") this.err = "Le récepteur de Maurepas est en panne.";
  }
  tune() {
    const c = this.cfg, f = Math.round(this.p.mhz * 1e6), ok = (a, b) => Math.abs(f - a) < b * .47;
    if (c.center_freq && c.samp_rate && ok(c.center_freq, c.samp_rate)) { this.set = true; this.send({ type: "dspcontrol", params: { mod: "nfm", low_cut: -4000, high_cut: 4000, offset_freq: f - c.center_freq, squelch_level: -150 } }); this.send({ type: "dspcontrol", action: "start" }); return; }
    this.set = false; if (!this.prof || !c.center_freq || this.asked) return; this.asked = 1;
    // Changer de bande change aussi celle des autres auditeurs : on ne le fait que si on est seul.
    setTimeout(() => { if (this.halt || this.set) return; if (this.users > 1) { this.err = "Quelqu'un d'autre utilise ce récepteur sur une autre bande. Réessaie plus tard."; return; }
      let id = null; for (const s of this.info.sdrs || []) for (const p of s.profiles || []) if (ok(p.center_freq, p.sample_rate)) { const x = this.prof.find(y => y.name === s.name + " " + p.name) || this.prof.find(y => y.name.endsWith(p.name)); if (x) id = id || x.id; }
      if (!id) { const x = this.prof.find(y => (f < 2e8 ? /14[45]|\b2 ?m\b/i : /43\d|\b70 ?cm\b/i).test(y.name)); id = x && x.id; }
      if (id) this.send({ type: "selectprofile", params: { profile: id } }); else this.err = "Le récepteur de Maurepas n'a pas cette bande."; }, 600);
  }
  audio(u) {
    let y; if (this.cfg.audio_compression === "none") { const n = u.length >> 1, v = new DataView(u.buffer, u.byteOffset); y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = v.getInt16(i * 2, true) / 32768; } else y = this.dec.decode(u);
    if (!y.length) return; this.l.push(y); this.n += y.length;
    if (this.n > 9600) { this.n = 0; const z = tail(cat(this.l), 21600); this.l = [z]; if (isVoice(z, 12000)) this.voice = now(); }
    if (this.db != null) this.floor = Math.min(this.floor + .002, this.db);       // le niveau le plus bas entendu : personne
    this.open = this.db != null && this.db > this.floor + 6 || now() - this.voice < 2.5;
    if (!this.open) y = y.map(() => 0); this.level = this.out.push(y, 12000);
  }
  state() { return { ready: this.set, open: this.open, level: this.level, where: this.where }; }
}

/* ---------- Les radios FM : leur direct sur Internet ---------- */
const faux = { context: { sampleRate: 48000 }, t: () => performance.now() / 1000,          // l'iPhone ne laisse pas lire le son d'un direct : le décor bouge en rythme, sans l'analyser
  getByteFrequencyData(b) { const t = this.t(), p = Math.pow(1 - t * 1.9 % 1, 3); for (let i = 0; i < b.length; i++) { const f = i / 40; b[i] = 255 * Math.max(0, Math.min(1, (.62 + .3 * Math.sin(t * 2.3 + f * 2.1) * Math.sin(t * 1.1 + f * 5.3) + (i < 9 ? .35 * p : 0)) * Math.exp(-f * .16))); } },
  getByteTimeDomainData(b) { const t = this.t(); for (let i = 0; i < b.length; i++) b[i] = 128 + 60 * Math.sin(i * .021 + t * 7) * Math.sin(i * .0063 + t * 2.1) * (.6 + .4 * Math.sin(t * 3.1)); } };
let audio = null;
class Direct {
  constructor(p) { this.p = p; this.halt = false; this.on = false; this.i = 0; this.urls = p.urls.slice(); this.err = null;
    if (!audio) { audio = new Audio(); audio.preload = "none"; }
    audio.onplaying = () => { this.on = true; this.t0 = now(); }; audio.onwaiting = () => { this.on = false; this.t0 = now(); }; audio.onerror = () => { this.ko = true; };
    this.go(); }
  go() { this.on = this.ko = false; this.t0 = now(); audio.src = this.urls[this.i]; audio.play().catch(e => { if (e.name === "NotAllowedError") this.err = "Touche encore une fois le bouton pour lancer le son."; else if (e.name !== "AbortError") this.ko = true; });
    if ("mediaSession" in navigator) { try { navigator.mediaSession.metadata = new MediaMetadata({ title: this.p.name, artist: "Radio", artwork: [{ src: "icon-512.png", sizes: "512x512", type: "image/png" }] }); navigator.mediaSession.setActionHandler("pause", () => api.stop()); navigator.mediaSession.setActionHandler("stop", () => api.stop()); } catch (e) {} } }
  async run() { let dir = false;
    while (!this.halt) { await wait(200); if (this.err) throw new Souci(this.err);
      if (!this.ko && !(!this.on && now() - this.t0 > 14)) continue;
      if (++this.i >= this.urls.length) { if (dir) throw new Souci("Le direct de " + this.p.name + " ne répond pas. Réessaie plus tard."); dir = true; const l = await annuaire(this.p.dir); if (this.halt) return; this.urls.push(...l.filter(u => !this.urls.includes(u))); if (this.i >= this.urls.length) continue; }
      this.go(); } }
  stop() { this.halt = true; if (audio) { audio.onerror = audio.onplaying = audio.onwaiting = null; audio.pause(); audio.removeAttribute("src"); audio.load(); } }
  next() {}
  state() { return { ready: this.on, open: true, level: this.on ? .13 : 0 }; }
}
async function annuaire(nom) {                                    // annuaire libre des radios : l'adresse du moment, si la nôtre a changé
  for (const s of ["de1", "de2", "fi1"]) try { const r = await fetch("https://" + s + ".api.radio-browser.info/json/stations/search?" + new URLSearchParams({ name: nom, countrycode: "FR", hidebroken: "true", order: "votes", reverse: "true", limit: "20", is_https: "true" }), { signal: AbortSignal.timeout(6000) });
    if (r.ok) { const n = nom.toLowerCase(); return (await r.json()).filter(x => x.name.trim().toLowerCase().startsWith(n) && /^https:/.test(x.url_resolved) && !x.hls).slice(0, 3).map(x => x.url_resolved); } } catch (e) {}
  return [];
}

/* ---------- Les avions autour de Paris (airplanes.live, usage non commercial, une demande par seconde au plus) ---------- */
let av = { at: 0, d: null, via: 0 }, rec = mem.get("radio-records", {}), avant = {};
async function avions() {
  if (now() - av.at < 2.6 && av.d) return av.d; av.at = now(); let j = null;
  const essai = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(7000) }); if (!r.ok) throw 0; return r.json(); }, L = ["https://api.airplanes.live/v2/point/" + HOME.join("/") + "/35", PASSE + "/radio/avions"];
  for (let k = 0; k < 2 && !j; k++) try { j = await essai(L[(av.via + k) % 2]); av.via = (av.via + k) % 2; } catch (e) {}
  if (!j) return { planes: [], records: rec, home: HOME, err: "La carte des avions ne répond pas. J'essaie encore." };
  const out = []; for (const a of j.ac || []) { if (a.lat == null || a.seen_pos > 60) continue; const y = (a.lat - HOME[0]) * 111.2, x = (a.lon - HOME[1]) * 111.2 * Math.cos(HOME[0] * Math.PI / 180), g = a.alt_baro === "ground";
    out.push({ hex: a.hex, flight: (a.flight || "").trim(), ground: g, alt: typeof a.alt_baro === "number" ? Math.round(a.alt_baro * .3048) : null, kmh: a.gs != null ? Math.round(a.gs * 1.852) : null, track: a.track ?? a.true_heading, climb: a.baro_rate ?? a.geom_rate, lat: a.lat, lon: a.lon, km: Math.round(Math.hypot(x, y) * 10) / 10, dir: Math.round(Math.atan2(x, y) * 180 / Math.PI + 360) % 360 }); }
  out.sort((a, b) => a.ground - b.ground || a.km - b.km);
  // Records : une mesure isolée peut être fausse, il en faut deux qui se ressemblent
  let ch = false; for (const p of out) { const q = avant[p.hex]; if (!q || p.ground) continue;
    for (const [k, sg, near, max] of [["km", -1, 3, 1e9], ["alt", 1, 500, 16000], ["kmh", 1, 60, 1300]]) { const a = p[k], b = q[k]; if (a == null || b == null || Math.abs(a - b) > near || a > max || k !== "km" && a <= 0 || k === "km" && p.alt == null) continue;
      const v = sg < 0 ? Math.max(a, b) : Math.min(a, b); if (!rec[k] || sg * v > sg * rec[k].v) { rec[k] = { v, flight: p.flight, hex: p.hex, at: Math.round(Date.now() / 1000) }; ch = true; } } }
  avant = Object.fromEntries(out.map(p => [p.hex, p])); if (ch) mem.set("radio-records", rec);
  return av.d = { planes: out, records: rec, home: HOME };
}

/* ---------- Le thermomètre de dehors : le dernier relevé envoyé par l'écran du salon ---------- */
async function meteo() {
  const k = mem.get("radio-cle", ""), r = await fetch(PASSE + "/meteo.json?r=jour", { headers: k ? { "X-Cle": k } : {}, signal: AbortSignal.timeout(9000) });
  if (r.status === 401) return { cle: true, faux: !!k, sensors: [] }; if (!r.ok) throw 0; const d = await r.json(), n = d.now;
  return { sensors: n ? [{ name: "Dehors", t: n.t, hum: n.h, min: d.jour ? d.jour.mn : n.t, max: d.jour ? d.jour.mx : n.t, age: Math.max(0, Date.now() / 1000 - n.at) }] : [] };
}

/* ---------- Commandes ---------- */
let eng = null, cur = null, err = "", lock = null;
async function veille(on) { try { if (on && !lock) { lock = await navigator.wakeLock.request("screen"); lock.onrelease = () => { lock = null; }; } else if (!on && lock) { lock.release(); lock = null; } } catch (e) {} }
const api = {
  P, avions, meteo, HOME, cle: k => mem.set("radio-cle", k),
  boutons() { const h = heure(), g = l => l.map(x => P[x[0]]); return { fm: g(FM), relais: g(RELAIS), monde: WORLD.map(x => ({ ...P[x[0]], good: !!(x[2] && good(x[2][0], h)) })), oc: OC.map(x => P["oc" + x[0]]).filter(p => quand(p.w, h)) }; },
  play(id) {                                                      // toujours appelé dans un toucher
    api.stop(); const p = P[id]; if (!p) return api.state(); cur = p; reveille();
    const e = eng = p.mode === "fm" ? new Direct(p) : p.mode === "relais" ? new Relais(p) : new Ondes(p); if (p.mode !== "fm") veille(true);      // le son des récepteurs s'arrête si l'écran s'éteint
    const fin = m => { e.stop(); if (eng === e) { silence(); eng = cur = null; err = m; veille(false); } };
    e.run().catch(x => { if (!e.halt) fin(x instanceof Souci ? x.message[0].toUpperCase() + x.message.slice(1) : "Petit souci : " + (x && x.message || x)); });
    return api.state();
  },
  stop() { if (eng) eng.stop(); silence(); eng = cur = null; err = ""; veille(false); return api.state(); },
  next() { if (eng) eng.next(); return api.state(); },
  state() { const c = cur; return { id: c && c.id, name: c && c.name, mode: c && c.mode, mhz: c && c.mhz, err, level: 0, ready: false, open: true, ...(eng ? eng.state() : {}) }; },
  analyser: () => cur && cur.mode === "fm" ? faux : an,
  _test: { spots, voiced, isVoice, pct, Adpcm, annuaire }
};
document.addEventListener("visibilitychange", () => { if (!document.hidden && eng) { if (ctx && ctx.state !== "running") ctx.resume(); if (cur.mode !== "fm") veille(true); } });
return api;
})();
