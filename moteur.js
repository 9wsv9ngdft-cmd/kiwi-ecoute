/* Le moteur de l'appli Radio en ligne : tout se passe dans le navigateur, le Mac et la clé ne servent pas.
   - FM : le direct officiel de chaque radio sur Internet ;
   - ondes courtes et moyennes : un KiwiSDR public, le mieux placé du moment (cascade de la bande, repérage des voix, « Suivant », souffle enlevé) ;
   - relais : un OpenWebRX public près de Paris ;
   - avions : airplanes.live ; météo : Open-Meteo, plus le thermomètre de la maison quand il envoie quelque chose.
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
  ["nostalgie", "Nostalgie", 90.4, ["https://streaming.nrjaudio.fm/oug7girb92oc"], "Nostalgie"],
  ["rfm", "RFM", 103.9, ["https://stream.rfm.fr/rfm.mp3", "https://ais-live.cloud-services.paris/rfm.mp3"], "RFM"],
  ["skyrock", "Skyrock", 96, ["https://icecast.skyrock.net/s/natio_aac_128k"], "Skyrock"],
  ["route", "Autoroute", 107.7, ["https://sanef.ice.infomaniak.ch/sanef1077-idf.mp3"], "Sanef 107.7"],
  ["mouv", "Mouv'", 92.1, [RF("mouv")], "Mouv'"], ["rfi", "RFI", 89, ["https://rfiafrique64k.ice.infomaniak.ch/rfimonde-64.mp3"], "RFI Monde"], ["bfm", "BFM Business", 96.4, ["https://audio.bfmtv.com/bfmbusiness_128.mp3"], "BFM Business"],
  ["rtl2", "RTL2", 105.9, ["https://icecast.rtl2.fr/rtl2-1-44-128"], "RTL2"], ["fun", "Fun Radio", 101.9, ["https://icecast.funradio.fr/fun-1-44-128"], "Fun Radio"], ["nrj", "NRJ", 100.3, ["https://streaming.nrjaudio.fm/ou5k6tirv93h"], "NRJ Paris"],
  ["cherie", "Chérie FM", 91.3, ["https://streaming.nrjaudio.fm/ou2n2epw5hs7"], "Chérie FM"], ["europe2", "Europe 2", 103.5, ["https://europe2.lmn.fm/europe2.mp3"], "Europe 2"], ["ouifm", "OUI FM", 102.3, ["https://ouifm.ice.infomaniak.ch/ouifm-high.mp3"], "OUI FM"],
  ["fg", "Radio FG", 98.2, ["https://radiofg.impek.com/fg"], "Radio FG 98.2"], ["latina", "Latina", 99, ["https://start-latina.ice.infomaniak.ch/start-latina-high.mp3"], "Latina"], ["beur", "Beur FM", 106.7, ["https://beurfm.ice.infomaniak.ch/beurfm-high.mp3"], "Beur FM"],
  ["africa", "Africa Radio", 107.5, ["https://african1paris.ice.infomaniak.ch/african1paris-128.mp3"], "Africa Radio Paris"], ["sud", "Sud Radio", 99.9, ["https://live.sudradio.fr/sudradio-mp3-128", "https://ice.creacast.com/sudradio"], "Sud Radio"],
  ["fipjazz", "FIP Jazz", null, [RF("fipjazz")], "FIP Jazz"], ["fiprock", "FIP Rock", null, [RF("fiprock")], "FIP Rock"], ["fipreggae", "FIP Reggae", null, [RF("fipreggae")], "FIP Reggae"], ["fipelectro", "FIP Electro", null, [RF("fipelectro")], "FIP Electro"] ];
const WORLD = [ ["monde", "Lancer la recherche", null, "S'arrête dès que quelqu'un parle"], ["monde80", "France, le soir", ["80"], "80 m · le soir et la nuit"],
  ["monde40", "France et Europe", ["40"], "40 m · le plus animé le jour"], ["monde20", "Monde entier", ["20"], "20 m · en journée"], ["monde17", "Longue distance", ["17"], "17 m · en journée"], ["monde15", "Très longue distance", ["15"], "15 m · quand le soleil est haut"], ["monde10", "Quand ça s'ouvre", ["10"], "10 m · vers midi, par chance"] ];
// Même recherche, mais pour les radios qui émettent loin (ondes courtes) et la nuit d'Europe en ondes moyennes
const DIFF = [ ["mondeoc", "Chercher une radio", null, "Ondes courtes, du monde entier"], ["mondeom", "Ondes moyennes", ["om"], "Angleterre, Espagne… surtout la nuit"] ];
// La recherche faite par un récepteur d'un autre pays : id, nom, fuseau horaire, récepteurs dans l'ordre d'essai (aussi dans RADIO_KIWI du Worker)
const PAYS = [ ["mondeus", "🇺🇸 États-Unis", "America/New_York", ["sdr.k1vl.com:8073", "sigmasdr.ddns.net:8073", "sdr.hfunderground.com:8074"]], ["mondecal", "🇺🇸 Californie", "America/Los_Angeles", ["kiwisdr.kfsdr.com:8076"]],
  ["mondejp", "🇯🇵 Japon", "Asia/Tokyo", ["ja5fp2.proxy.kiwisdr.com:8073", "jk1lot.ham-radio-op.net:8073"]], ["mondeau", "🇦🇺 Australie", "Australia/Adelaide", ["sdr.ironstonerange.com:8075", "kiwisdr.areg.org.au:8074", "22545.proxy.kiwisdr.com:8073", "barossa.servebeer.com:8073"]],
  ["mondenz", "🇳🇿 Nouvelle-Zélande", "Pacific/Auckland", ["sdr.rogerh.co.nz:8073", "zl2p-3.proxy.kiwisdr.com:8073", "zl2aiu.proxy.kiwisdr.com:8073"]], ["mondein", "🇮🇳 Inde", "Asia/Kolkata", ["vu2cpl.ddns.net:8073"]] ];
// Une fréquence fixe : kHz, mode, nom, note, quand (toujours, jour, nuit, midi), « r » si on n'y parle que par moments
const OC = [ [5450, "usb", "Météo des pilotes anglais", "La Royal Air Force, en boucle", "t"], [6070, "am", "Channel 292", "Petite radio allemande, musique", "t"], [6085, "am", "Radio Mi Amigo", "Pop et souvenirs des pirates", "t"],
  [8957, "usb", "Météo des aéroports", "Shannon, en anglais, en boucle", "t"], [5505, "usb", "Météo des aéroports (nuit)", "Shannon, la fréquence de nuit", "n"], [13264, "usb", "Météo des aéroports (jour)", "Shannon, la fréquence de jour", "j"],
  [1089, "am", "talkSPORT", "Le sport à l'anglaise", "t"], [909, "am", "BBC Radio 5 Live", "Infos et sport, Angleterre", "t"], [648, "am", "Radio Caroline", "L'ancienne radio pirate en bateau", "t"], [4625, "usb", "Le buzzer russe", "Un bourdon mystérieux depuis 1982", "n"],
  [8891, "usb", "Avions sur l'Atlantique", "Pilotes et contrôleurs, par moments", "j", "r"], [5598, "usb", "Avions sur l'Atlantique", "Pilotes et contrôleurs, par moments", "n", "r"], [11175, "usb", "Armée américaine", "Messages codés, par moments", "t", "r"],
  [9955, "am", "WRMI, Floride", "Traverse l'Atlantique la nuit", "n"], [9996, "cw", "Horloge de Moscou", "Des bips de l'heure exacte", "t"], [10000, "am", "Horloge des États-Unis", "Une voix donne l'heure", "n"] ];
// Relais écoutés par le récepteur de F1UBL (Maurepas, Yvelines). « issy » sert aussi au décor.
const RELAIS = [ ["issy", "Issy", 145.325, "F5ZSY · surtout 8 h et 20 h"], ["appel", "Canal d'appel", 145.5, "Où l'on s'appelle avant de changer"], ["paris15", "Paris 15e", 145.3875, "F1ZPX"],
  ["paris16a", "Paris 16e", 145.7, "F1ZSY"], ["mesnil", "Le Mesnil-le-Roi", 145.75, "F5ZEQ"], ["rambouillet", "Rambouillet", 145.6875, "Tout près du récepteur"], ["lilas", "Les Lilas", 430.1, "F1ZUS"], ["iss", "Station spatiale", 145.8, "Quand elle passe au-dessus"] ];
const OWRX = "f1ubl.ddns.net:8073";
// Récepteurs d'ondes courtes d'Europe (les mêmes que dans le Worker) ; l'ordre d'essai vient de la qualité que chacun annonce
const HOSTS = ["f5nkp.freeboxos.fr:8073", "hb9rlm.ddns.net:8073", "i1fqh.proxy.kiwisdr.com:8073", "sdr.mimosys.net:8074", "kiwisdr.g0dub.uk:8073", "kiwisdr-mg.dyndns.org:8073", "nordheide2.proxy.kiwisdr.com:8073", "pi3zvl.proxy.kiwisdr.com:8073",
  "wildmountain.ham-radio-op.net:8073", "astw.proxy.kiwisdr.com:8073", "f1ubl.ddns.net:80", "kiwisdr.ddnss.de:8073", "kiwi.ea2rcf.org:8073", "argyllsdr.ddns.net:8073", "f1jeksdr1.ddns.net:8073"];
const LENT = { "f1jeksdr1.ddns.net:8073": 15 };                  // répond souvent trop tard : seulement en dernier
// nom, de, à (kHz), mode, heures locales où ça marche, zoom de la cascade, écart entre deux radios (radiodiffusion seulement)
const BANDS = { 80: ["80 m", 3600, 3800, "lsb", 17, 8, 7], 40: ["40 m", 7050, 7200, "lsb", 7, 19, 7], 20: ["20 m", 14112, 14345, "usb", 8, 18, 7], 17: ["17 m", 18111, 18168, "usb", 9, 17, 7], 15: ["15 m", 21151, 21380, "usb", 10, 16, 7], 10: ["10 m", 28310, 28540, "usb", 11, 16, 7],
  m49: ["49 m", 5900, 6200, "am", 16, 9, 6, 5], m41: ["41 m", 7200, 7450, "am", 16, 9, 6, 5], m31: ["31 m", 9400, 9900, "am", 7, 23, 5, 5], m25: ["25 m", 11600, 12100, "am", 7, 20, 5, 5], m22: ["22 m", 13570, 13870, "am", 8, 18, 6, 5], m19: ["19 m", 15100, 15800, "am", 8, 18, 5, 5], m16: ["16 m", 17480, 17900, "am", 9, 16, 6, 5],
  om: ["ondes moyennes", 531, 1602, "am", 17, 8, 4, 9] };
const HAM = ["40", "80", "20", "17"], RADIO = ["m31", "m25", "m49", "m19", "m41", "m22", "m16"];
const BIPS = [[3573, 3576], [7074, 7077], [14074, 14077], [18100, 18103], [21074, 21077]];     // messages numériques entre ordinateurs (FT8) : des bips, jamais une voix
const NOMS = { 6070: "Channel 292", 3955: "Channel 292", 6085: "Radio Mi Amigo", 648: "Radio Caroline", 693: "BBC Radio 5 Live", 909: "BBC Radio 5 Live", 1053: "talkSPORT", 1089: "talkSPORT", 1107: "talkSPORT", 9955: "WRMI, Floride" };
const good = (b, h) => { const [, , , , a, z] = BANDS[b]; return a < z ? h >= a && h < z : h >= a || h < z; };
const quand = (w, h) => w === "t" || w === "j" && h >= 8 && h < 18 || w === "n" && (h >= 17 || h < 8) || w === "m" && h >= 10 && h < 16;
const heure = z => +new Intl.DateTimeFormat("en-GB", { timeZone: z || "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).format(new Date());

const P = { fax: { id: "fax", name: "Carte météo marine", mhz: null, m: "usb", mode: "fax", bands: ["80"] } };
for (const [id, name, mhz, urls, dir] of FM) P[id] = { id, name, mhz, urls, dir, mode: "fm" };
for (const [id, name, bands, note] of WORLD) P[id] = { id, name, mhz: null, bands, note, mode: "monde", ham: true, all: HAM };
for (const [id, name, bands, note] of DIFF) P[id] = { id, name, mhz: null, bands, note, mode: "monde", all: RADIO };
for (const [id, name, tz, hosts] of PAYS) P[id] = { id, name, mhz: null, bands: null, tz, hosts, mode: "monde", ham: true, all: HAM };
for (const [khz, m, name, note, w, r] of OC) P["oc" + khz] = { id: "oc" + khz, name, mhz: khz / 1000, khz, m, note, w, rare: !!r, mode: "oc" };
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
  constructor(max = 6) { this.max = max; this.pos = 0; this.prev = new Float32Array(1); this.vol = .1; }
  push(y, rate) {
    if (!y.length || !ctx) return 0;
    let e = 0; for (const v of y) e += v * v; e = Math.sqrt(e / y.length);
    this.vol = Math.max(.02, .97 * this.vol + .03 * e);
    const g = Math.min(6, .13 / this.vol), x = cat([this.prev, y]), st = rate / ctx.sampleRate, n = Math.max(0, Math.ceil((x.length - 1 - this.pos) / st));
    if (n) { const b = ctx.createBuffer(1, n, ctx.sampleRate), ch = b.getChannelData(0);
      for (let i = 0; i < n; i++) { const t = this.pos + i * st, k = Math.floor(t), f = t - k; ch[i] = Math.max(-1, Math.min(1, (x[k] + ((x[k + 1] ?? x[k]) - x[k]) * f) * g)); }
      const c = ctx.currentTime; if (at < c + .02) at = c + .3;   // petite réserve contre les coupures
      if (at < c + this.max) { const s = ctx.createBufferSource(); s.buffer = b; s.connect(low); s.start(at); srcs.add(s); s.onended = () => srcs.delete(s); at += n / ctx.sampleRate; } }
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
/* Enlève le souffle : le bruit de fond est suivi fréquence par fréquence (son niveau le plus bas des dernières secondes), puis on baisse ce qui n'en dépasse pas. */
class Net {
  constructor(bas) { this.bas = bas; const N = this.N = 512; this.H = N / 4; this.w = Float64Array.from({ length: N }, (_, i) => Math.sin(Math.PI * (i + .5) / N)); this.buf = new Float32Array(0); this.o = new Float64Array(N); const K = N / 2 + 1;
    this.s = null; this.K = K; this.min = new Float64Array(K).fill(1e9); this.sub = new Float64Array(K).fill(1e9); this.old = []; this.G = new Float64Array(K).fill(1); this.pr = new Float64Array(K); this.t = 0; this.re = new Float64Array(N); this.im = new Float64Array(N); }
  push(y) {
    const { N, H, K, w, re, im } = this, x = cat([this.buf, y]), out = []; let p = 0;
    for (; p + N <= x.length; p += H) {
      for (let i = 0; i < N; i++) { re[i] = x[p + i] * w[i]; im[i] = 0; } fft(re, im);
      const P = new Float64Array(K); for (let k = 0; k < K; k++) P[k] = re[k] * re[k] + im[k] * im[k] + 1e-9;
      if (!this.s) this.s = P.slice(); this.t++;
      const g = new Float64Array(K);
      for (let k = 0; k < K; k++) {
        const a = P[Math.max(0, k - 1)], c = P[Math.min(K - 1, k + 1)], s = this.s[k] = .85 * this.s[k] + .15 * (.25 * a + .5 * P[k] + .25 * c);
        if (s < this.sub[k]) this.sub[k] = s; if (s < this.min[k]) this.min[k] = s;
        const n = this.min[k] * 2.2, post = P[k] / n, xi = Math.max(.003, .96 * this.pr[k] / n + (1 - .96) * Math.max(0, post - 1));
        g[k] = Math.max(this.bas, xi / (1 + xi)); this.pr[k] = g[k] * g[k] * P[k];
      }
      if (this.t % 30 === 0) { this.old.push(this.sub); if (this.old.length > 14) this.old.shift(); this.sub = new Float64Array(K).fill(1e9); for (let k = 0; k < K; k++) { let m = 1e9; for (const o of this.old) if (o[k] < m) m = o[k]; this.min[k] = m; } }
      for (let k = 0; k < K; k++) { const q = (g[Math.max(0, k - 1)] + 2 * g[k] + g[Math.min(K - 1, k + 1)]) / 4; re[k] *= q; im[k] *= q; if (k && k < N / 2) { re[N - k] = re[k]; im[N - k] = -im[k]; } }
      fft(re, im, true); const o = this.o; for (let i = 0; i < N; i++) o[i] += re[i] * w[i] / 2;
      out.push(Float32Array.from(o.subarray(0, H))); o.copyWithin(0, H); o.fill(0, N - H);
    }
    this.buf = x.slice(p); return cat(out);
  }
}
/* 1 = du souffle seul, vers 0 = un vrai programme (voix ou musique) : le souffle est plat, un programme ne l'est jamais */
function plat(y, rate) {
  const N = 512, re = new Float64Array(N), im = new Float64Array(N), a = Math.ceil(300 / rate * N), b = Math.floor(2500 / rate * N), p = new Float64Array(b); if (y.length < N * 4) return 1;
  for (let i = 0; i + N <= y.length; i += N / 2) { for (let k = 0; k < N; k++) { re[k] = y[i + k] * (.5 - .5 * Math.cos(2 * Math.PI * k / N)); im[k] = 0; } fft(re, im); for (let k = a; k < b; k++) p[k] += re[k] * re[k] + im[k] * im[k]; }
  let l = 0, m = 0; for (let k = a; k < b; k++) { l += Math.log(p[k] + 1e-12); m += p[k] + 1e-12; } return Math.exp(l / (b - a)) / (m / (b - a));
}
const isRadio = (y, rate) => plat(y, rate) < .84;
/* Radios (AM) d'une bande : une porteuse bien au-dessus du fond, posée sur la grille des canaux */
function canaux(q, start, width, lo, hi, pas) {
  const n = q.length, med = pct(q, 40), ix = f => Math.max(0, Math.min(n - 1, Math.round((f - start) / width * n))), d = Math.max(1, Math.round(.6 / width * n)), v = [];
  for (let f = Math.ceil(lo / pas) * pas; f <= hi; f += pas) { let m = -99; for (let i = ix(f) - d; i <= ix(f) + d; i++) if (i >= 0 && i < n) m = Math.max(m, q[i] - med); v.push([m, f]); }
  return v.filter(([m], i) => m > 11 && !(v[i - 1] && v[i - 1][0] > m + 6) && !(v[i + 1] && v[i + 1][0] > m + 6)).sort((a, b) => b[0] - a[0]).map(x => x[1]);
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
    if (BIPS.some(([a, b]) => Math.min(b, Math.max(f, f + s * 2.7)) - Math.max(a, Math.min(f, f + s * 2.7)) > .4)) continue;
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
  const n = (v.snr || "").split(","); v.note = (+n[1] || +n[0] || 10) - (LENT[h] || 0) - (+v.users_max - v.users < 2 ? 4 : 0);      // qualité annoncée par le récepteur (rapport signal sur bruit)
  return v.offline !== "yes" && v.ext_api !== "0" && +v.users < +v.users_max ? v : null;      // ext_api=0 : le propriétaire n'accepte que sa propre page
}
class Kiwi {
  constructor(host, ts) { Object.assign(this, { host, ts: ts || String(Date.now() % 1e9), rate: 0, span: 30000, foff: 0, rows: [], zoom: 7, start: 0, net: null, since: 1e18, son: null, err: null, dead: false }); }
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
  look(lo, hi, zoom) { this.zoom = zoom; this.want = Math.max(0, (lo + hi) / 2 - this.width / 2); this.rows = []; this.since = 1e18; if (this.wfok) this._look(); }
  _look() { this.start = this.want; this.wf.send("SET zoom=" + this.zoom + " start=" + Math.round((this.start - this.foff) / this.span * 2 ** 14 * 1024)); this.rows = []; this.since = now() + .8; }   // les premières lignes sont encore à l'ancienne place
  tune(khz, mode) { const [a, b] = { lsb: [-2700, -250], usb: [250, 2700], am: [-4900, 4900], cw: [300, 700] }[mode]; this.snd.send("SET mod=" + mode + " low_cut=" + a + " high_cut=" + b + " freq=" + (khz - this.foff).toFixed(3)); }
  close() { this.dead = true; this.son = null; clearInterval(this.tic); for (const w of [this.snd, this.wf]) if (w) { w.onclose = w.onerror = w.onmessage = null; try { w.close(1000); } catch (e) {} } }
}

/* ---------- Une écoute sur les ondes courtes : une fréquence fixe, ou la recherche ---------- */
const bad = {};
let etats = { at: -1e9, k: "", l: [] };
/* Les récepteurs libres, du meilleur au moins bon. On n'attend pas les retardataires plus de 2,5 s si on en a déjà trois. */
async function classe(hosts) {
  const k = hosts.join(); if (etats.k === k && now() - etats.at < 90 && etats.l.length) return etats.l;
  const l = []; let n = 0; hosts.forEach((h, i) => libre(h).then(v => { if (v) l.push({ h, v, note: v.note - i * .3 }); }).catch(() => {}).finally(() => n++));
  const t0 = now(); while (n < hosts.length && !(l.length >= Math.min(3, hosts.length) && now() - t0 > 2.5)) await wait(60);
  l.sort((a, b) => b.note - a.note); etats = { at: now(), k, l }; return l;
}
class Ondes {
  constructor(p) { Object.assign(this, { p, k: null, cur: null, open: false, testing: 0, checked: 0, bars: [], at: null, where: "", halt: false, jump: false, change: false, i: 0, df: 0, skip: {}, fails: {}, out: new Sortie(), level: 0, cherche: false });
    const h = heure(p.tz); this.bands = p.mode === "oc" ? [] : p.bands || p.all.filter(b => good(b, h)); if (p.mode !== "oc" && !this.bands.length) this.bands = p.all.slice(0, 2); }
  stop() { this.halt = true; if (this.k) this.k.close(); }
  next() { this.jump = true; silence(); }
  autre() { this.change = true; silence(); }
  regle(d) { if (!this.k || !(this.cur || this.p.khz)) return; this.df = Math.max(-.6, Math.min(.6, this.df + d * .05)); this.k.tune((this.cur || this.p.khz) + this.df, this.mode()); }
  mode() { return this.p.mode === "oc" ? this.p.m : BANDS[this.bands[this.i % this.bands.length]][3]; }
  /* Le son qu'on entend : le souffle en moins, sauf si on préfère le son d'origine */
  joue(y) { const am = this.mode() === "am"; if (!this.net) this.net = new Net(am ? .35 : .2); const z = this.mode() === "cw" ? y : this.net.push(y); this.level = this.out.push(mem.get("radio-net", 1) ? z : y, this.k.rate); }
  pose(c) { this.where = (c.v.loc || "").split(",")[0].trim().slice(0, 40); const g = (c.v.gps || "").match(/-?\d+(?:\.\d+)?/g); this.at = g && g.length > 1 ? g.slice(0, 2).map(x => Math.round(x * 10) / 10) : null; }
  async liste() {
    const l = await classe(this.p.hosts || HOSTS); if (passeOk === false) throw new Souci("Il manque encore le passage vers les récepteurs en ligne. Les radios FM marchent.");
    const m = mem.get("radio-mieux", {})[this.p.id]; return l.filter(c => !(bad[c.h] > now())).sort((a, b) => (b.h === m) - (a.h === m));
  }
  async essaie(c) { const k = new Kiwi(c.h, c.v.ts); this.neuf = k; try { await k.open(this.p.mode === "monde"); if (this.halt) { k.close(); return null; } return k; } catch (e) { k.close(); bad[c.h] = now() + 120; return null; } }
  async connect() {
    for (const c of await this.liste()) { if (this.halt) return; const k = await this.essaie(c); if (k) { this.k = k; this.pose(c); return; } }
    if (!this.halt) throw new Souci(this.p.hosts ? "Aucun récepteur de ce pays n'est libre pour l'instant. Essaie un autre pays." : "Aucun récepteur en ligne n'est libre pour l'instant. Réessaie dans quelques minutes.");
  }
  async run() {
    if (this.p.mode === "oc") return this.fixe();
    await this.connect();
    while (!this.halt) {
      try { await this.pass(); if (this.change) throw new Souci("autre"); }
      catch (e) { if (this.halt) return; if (!(e instanceof Souci)) throw e; bad[this.k.host] = now() + 900; this.k.close(); this.k = null; this.cur = null; this.open = this.change = this.jump = false; silence(); await this.connect(); }   // temps d'écoute fini, coupure ou « autre récepteur » : au suivant
    }
  }
  check() { if (this.k.err) throw new Souci(this.k.err); if (this.change) throw new Souci("autre"); }
  /* Fréquence fixe : le premier récepteur joue tout de suite ; s'il n'entend que du souffle, on en essaie d'autres et on garde celui qui entend le mieux */
  async fixe() {
    const rate = (k, y) => { const f = plat(y, k.rate); return isVoice(y, k.rate) ? Math.min(f, .5) : f; };
    while (!this.halt) {
      let mieux = null, n = 0; this.change = false; this.cherche = true; this.k = null; this.open = false;
      for (const c of await this.liste()) {
        if (this.halt) return; if (n >= (this.p.rare ? 1 : 5)) break;
        const k = await this.essaie(c); if (!k) continue; n++; const l = []; let t = now(), last = now();
        if (!mieux) { this.k = k; this.pose(c); this.out = new Sortie(); this.net = null; }
        k.son = y => { last = now(); if (now() - t > .7) l.push(y); if (this.k === k) this.joue(y); }; k.tune(this.p.khz + this.df, this.p.m);
        while (!this.halt && !k.err && now() - t < 2.6) await wait(50); if (this.halt) { k.close(); return; }
        const s = l.length && !k.err ? rate(k, cat(l)) : 1; if (!mieux) mieux = { k, c, s }; else if (s < mieux.s - .04) { mieux.k.close(); mieux = { k, c, s }; silence(); this.out = new Sortie(); this.net = null; this.k = k; this.pose(c); } else k.close();
        if (mieux.s < .72 || this.change) break;
      }
      this.cherche = false; if (!mieux) throw new Souci("Aucun récepteur en ligne n'est libre pour l'instant. Réessaie dans quelques minutes.");
      const k = this.k; if (mieux.s < .84) { const m = mem.get("radio-mieux", {}); m[this.p.id] = mieux.c.h; mem.set("radio-mieux", m); }
      let last = now(), vu = mieux.s < .84 ? now() : -99, l = [], n2 = 0; this.open = mieux.s < .84;
      k.son = y => { last = now(); this.joue(y); l.push(y); n2 += y.length; };
      while (!this.halt && !this.change && !k.err && now() - last < 10) { await wait(100);
        if (n2 > k.rate) { n2 = 0; const z = tail(cat(l), k.rate * 2); l = [z]; if (rate(k, z) < .84) vu = now(); this.open = now() - vu < 6; } }
      if (this.halt) return; bad[k.host] = now() + (this.change ? 300 : 900); const m = mem.get("radio-mieux", {}); if (m[this.p.id] === k.host) { delete m[this.p.id]; mem.set("radio-mieux", m); } k.close(); silence();
    }
  }
  async hear(f, mode, secs, first = 0) {                          // en silence, après avoir laissé le réglage arriver
    const k = this.k, t0 = now(), out = []; let n = 0; k.tune(f, mode); k.son = y => { if (now() - t0 > first) { out.push(y); n += y.length; } };
    while (n < secs * k.rate && now() - t0 < first + secs + 3 && !this.halt && !this.jump) { await wait(40); this.check(); } k.son = null; return cat(out);
  }
  async pass() {
    const [, lo, hi, mode, , , zoom, pas] = BANDS[this.bands[this.i % this.bands.length]], k = this.k, ok = pas ? isRadio : isVoice; this.jump = false; k.tune((lo + hi) / 2, mode); k.look(lo, hi, zoom);      // réglé tout de suite : certains récepteurs coupent au bout de 5 s si on ne demande aucune fréquence
    for (let r = this.bands.length > 1 ? 1 : 3; r && !this.halt && !this.jump; r--) {
      const t1 = now(); while (!this.halt && !this.jump) { await wait(100); this.check(); if (k.rows.length >= 12 && now() - t1 > 2.6) break; if (now() - t1 > 14) throw new Souci("pas d'image de la bande"); }
      if (this.halt || this.jump) return;
      const rows = k.rows.slice(), q = new Float32Array(1024), col = new Float32Array(rows.length); for (let i = 0; i < 1024; i++) { rows.forEach((x, j) => { col[j] = x[i]; }); q[i] = pct(col, 85); }   // une voix a des trous : on garde ses pointes
      const med = pct(q, 50), a = Math.max(0, Math.round((lo - k.start) / k.width * 1024)), b = Math.min(1024, Math.round((hi - k.start) / k.width * 1024)); this.bars = Array.from({ length: 73 }, (_, i) => { let m = 0; for (let j = a + Math.floor(i * (b - a) / 73); j < a + (i + 1) * (b - a) / 73; j++) m = Math.max(m, Math.min(40, q[j] - med)); return Math.floor(m); });
      const todo = (pas ? canaux(q, k.start, k.width, lo, hi, pas) : spots(q, k.start, k.width, lo, hi, mode)).filter(f => !(this.skip[f] > now())).slice(0, 14);
      for (let n = 0; n < todo.length; n++) { const f = todo[n]; this.testing = todo.length - n;
        let y = await this.hear(f, mode, pas ? 1.1 : 1.5, .55);
        if (!pas && n < 3 && !this.fails[f] && !this.halt && !this.jump && !ok(y, k.rate)) y = tail(cat([y, await this.hear(f, mode, 1.5)]), 2.4 * k.rate);      // peut-être une pause entre deux phrases
        if (this.halt || this.jump) break;
        if (ok(y, k.rate)) { this.testing = 0; await this.stay(f, y, ok, pas); if (this.halt || this.jump) break; }
        else { this.checked++; const c = this.fails[f] = (this.fails[f] || 0) + 1; this.skip[f] = now() + Math.min(600, 8 * 2 ** c); } }
      this.testing = 0;
    }
    if (!this.jump) this.i++;
  }
  async stay(f, y, ok, pas) {
    const k = this.k; let last = now(), l = [y], n = 0; this.cur = f; this.df = 0; this.open = true; delete this.fails[f]; this.out = new Sortie(); this.net = null; this.joue(y);
    k.son = z => { this.joue(z); l.push(z); n += z.length; };
    while (!this.halt && !this.jump) { await wait(100); this.check();
      if (n > k.rate * .8) { n = 0; const z = tail(cat(l), k.rate * 1.8); l = [z]; const v = ok(z, k.rate); if (v) last = now(); this.open = v || !!pas && now() - last < 4; }
      if (now() - last > (pas ? 15 : 9)) break; }                 // plus personne : on repart chercher
    k.son = null; const s = now() + (this.jump ? 600 : 20), e = pas ? [0] : [0, -.5, .5, -1, 1]; for (const d of e) this.skip[f + d] = s; this.cur = null; this.open = false; this.jump = false; silence();     // « Suivant » : reste sur la même bande
  }
  state() { const f = this.cur, o = this.p.mode === "oc"; return { ready: !!(this.k && this.k.rate && !this.k.err), open: !!this.open, level: this.level, where: this.where, at: this.at, ham: !!this.p.ham, cherche: this.cherche, blu: /sb$/.test(this.mode()) && !!(f || o), lsb: this.mode() === "lsb", df: this.df, ...(o ? {} : { mhz: f && f / 1000, testing: this.testing, checked: this.checked, bars: this.bars, band: BANDS[this.bands[this.i % this.bands.length]][0], found: f ? this.p.ham ? "Radioamateurs" : NOMS[f] || "Radio du monde" : null }) }; }
}

/* ---------- Les cartes météo marines de Hambourg (fax.js) : on cherche le récepteur qui reçoit le mieux, puis la carte se dessine ---------- */
const FAXF = h => h >= 17 || h < 9 ? [3855, 7880] : [7880, 13882.5, 3855];
class Carte extends Ondes {
  constructor(p) { super(p); this.fax = new Fax(); this.son = false; this.khz = 0; this.perdu = 0; }
  mode() { return "usb"; }
  async essai(c, khz) {                                            // force constante = fax ; souffle = rien
    const k = await this.essaie(c); if (!k) return null; const f = new Fax(), t0 = now(); k.son = y => { if (now() - t0 > .8) f.push(y, k.rate); }; k.tune(khz - 1.9, "usb");
    while (!this.halt && !k.err && now() - t0 < 4.4) await wait(50); if (this.halt || k.err || !f.fs) { k.close(); return null; } return { k, c, khz, s: f.net / (1 - .8 ** Math.max(1, Math.floor((now() - t0 - .8) * 2))) };
  }
  async run() {
    while (!this.halt) {
      let b = null, n = 0; this.cherche = true; this.k = null; this.change = false;
      const l = await this.liste(), F = this.perdu && this.khz ? [this.khz, ...FAXF(heure()).filter(f => f !== this.khz)] : FAXF(heure());
      boucle: for (const khz of F) for (const c of l.slice(0, 6)) { if (this.halt) return; if (bad[c.h] > now()) continue; const e = await this.essai(c, khz); if (!e) continue; n++;
        if (!b || e.s < b.s) { if (b) b.k.close(); b = e; this.pose(c); } else e.k.close(); if (b.s < .28 || n >= 9 && b.s < .4) break boucle; }
      if (this.halt) { if (b) b.k.close(); return; }
      if (!b || b.s > .47) { if (b) b.k.close(); throw new Souci("Aucun récepteur n'entend Hambourg assez bien pour l'instant. Réessaie dans un moment."); }
      const k = this.k = b.k; this.khz = b.khz; this.cherche = false; this.pose(b.c); this.out = new Sortie(); let last = now(), sourd = 0; const m = mem.get("radio-mieux", {}); m[this.p.id] = b.c.h; mem.set("radio-mieux", m);
      k.son = y => { last = now(); this.fax.push(y, k.rate); this.level = this.son ? this.out.push(y, k.rate) * .5 : 0; };
      while (!this.halt && !this.change && !k.err && now() - last < 8 && sourd < 40) { await wait(500); sourd = this.fax.net > .47 ? sourd + .5 : 0; }
      if (this.halt) return; this.perdu++; bad[k.host] = now() + (this.change || sourd >= 40 ? 900 : 20); k.close(); silence(); this.fax.coupe();      // coupure : on reprend ailleurs, la carte continue
    }
  }
  state() { const f = this.fax; return { ready: !!this.k, open: !!this.k, level: this.level, where: this.where, at: this.at, cherche: this.cherche, khz: this.khz, etat: f.etat, lignes: f.rows.length }; }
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
    const t0 = now(); if (Ecrit.oui()) Ecrit.ouvre();
    while (!this.halt) { await wait(150); this.ecrit(); if (this.err) throw new Souci(this.err); if (!this.set && now() - t0 > 15) throw new Souci("Le récepteur de Maurepas n'écoute pas cette bande en ce moment."); }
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
let lieu = null;                                                 // loin d'Issy, « Regarde le ciel » demande les avions du coin, à une dizaine de kilomètres près
function ici(p) { const k = p && Math.hypot((p.la - HOME[0]) * 111.2, (p.lo - HOME[1]) * 73.2) > 30 ? [Math.round(p.la * 10) / 10, Math.round(p.lo * 10) / 10] : null; if (String(k) !== String(lieu)) { lieu = k; av = { at: 0, d: null, via: 0 }; } }
function autour(j, O) {
  const out = []; for (const a of j.ac || []) { if (a.lat == null || a.seen_pos > 60) continue; const y = (a.lat - O[0]) * 111.2, x = (a.lon - O[1]) * 111.2 * Math.cos(O[0] * Math.PI / 180), g = a.alt_baro === "ground";
    out.push({ hex: a.hex, reg: a.r || "", flight: (a.flight || "").trim(), ground: g, alt: typeof a.alt_baro === "number" ? Math.round(a.alt_baro * .3048) : null, kmh: a.gs != null ? Math.round(a.gs * 1.852) : null, track: a.track ?? a.true_heading, climb: a.baro_rate ?? a.geom_rate, vu: a.seen_pos, lat: a.lat, lon: a.lon, km: Math.round(Math.hypot(x, y) * 10) / 10, dir: Math.round(Math.atan2(x, y) * 180 / Math.PI + 360) % 360 }); }
  out.sort((a, b) => a.ground - b.ground || a.km - b.km);
  return out;
}
/* Tous ceux que l'antenne peut entendre : un avion haut dans le ciel porte bien plus loin que la carte. */
let large = { at: 0, l: [] };
async function auLoin() {
  if (now() - large.at < 8) return large.l;
  try { const r = await fetch("https://api.airplanes.live/v2/point/" + HOME.join("/") + "/130", { signal: AbortSignal.timeout(7000) }); if (!r.ok) throw 0; large = { at: now(), l: autour(await r.json(), HOME) }; } catch (e) { return (await avions()).planes; }
  return large.l;
}
async function avions() {
  if (now() - av.at < 2.6 && av.d) return av.d; av.at = now(); let j = null; const O = lieu || HOME;
  const essai = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(7000) }); if (!r.ok) throw 0; return r.json(); }, L = ["https://api.airplanes.live/v2/point/" + O.join("/") + "/35", ...(lieu ? [] : [PASSE + "/radio/avions"])];
  for (let k = 0; k < L.length && !j; k++) try { const i = (av.via + k) % L.length; j = await essai(L[i]); av.via = i; } catch (e) {}
  if (!j) return { planes: [], records: rec, home: O, err: "La carte des avions ne répond pas. J'essaie encore." };
  const out = autour(j, O);
  if (lieu) return av.d = { planes: out, records: rec, home: O, t: Date.now() };
  // Records : une mesure isolée peut être fausse, il en faut deux qui se ressemblent
  let ch = false; for (const p of out) { const q = avant[p.hex]; if (!q || p.ground) continue;
    for (const [k, sg, near, max] of [["km", -1, 3, 1e9], ["alt", 1, 500, 16000], ["kmh", 1, 60, 1300]]) { const a = p[k], b = q[k]; if (a == null || b == null || Math.abs(a - b) > near || a > max || k !== "km" && a <= 0 || k === "km" && p.alt == null) continue;
      const v = sg < 0 ? Math.max(a, b) : Math.min(a, b); if (!rec[k] || sg * v > sg * rec[k].v) { rec[k] = { v, flight: p.flight, hex: p.hex, at: Math.round(Date.now() / 1000) }; ch = true; } } }
  avant = Object.fromEntries(out.map(p => [p.hex, p])); if (ch) mem.set("radio-records", rec);
  return av.d = { planes: out, records: rec, home: HOME, t: Date.now() };
}

/* ---------- Le thermomètre de dehors : le dernier relevé envoyé par l'écran du salon ---------- */
async function lit() { const k = mem.get("radio-cle", ""), r = await fetch(PASSE + "/meteo.json?r=jour", { headers: k ? { "X-Cle": k } : {}, signal: AbortSignal.timeout(9000) }); if (r.status === 401) return { cle: true, faux: !!k }; if (!r.ok) throw 0; return { d: await r.json() }; }
/* Celui que la clé entend, branchée sur cet ordinateur : choisi dans « Autour de toi » (capteurs.html) avec « C'est le mien ». */
function ici433() {
  const c = ((mem.get("capteurs", null) || {}).a || []).find(c => c.moi && c.mesures.t != null); if (!c || Date.now() - c.vu > 864e5) return null;
  const T = c.hist.filter(h => Date.now() - h[0] < 864e5).map(h => h[1]).concat(c.mesures.t); return { name: "Dehors", t: c.mesures.t, hum: c.mesures.h, min: Math.min(...T), max: Math.max(...T), age: Math.max(0, (Date.now() - c.vu) / 1000), low: c.pile };
}
async function meteo() {
  const m = ici433(); let l; try { l = await lit(); } catch (e) { if (m) return { sensors: [m] }; throw e; }
  if (m && (l.cle || !l.d.now || Date.now() / 1000 - l.d.now.at > m.age)) return { sensors: [m] }; if (l.cle) return { ...l, sensors: [] }; const d = l.d, n = d.now;
  return { sensors: n ? [{ name: "Dehors", t: n.t, hum: n.h, min: d.jour ? d.jour.mn : n.t, max: d.jour ? d.jour.mx : n.t, age: Math.max(0, Date.now() / 1000 - n.at) }] : [] };
}

/* ---------- La météo d'Issy par Internet (Open-Meteo, gratuit, sans compte) : ni Mac, ni clé ---------- */
const CIEL = k => k >= 95 ? ["Orage", "⛈️"] : k >= 85 || k >= 71 && k <= 77 ? ["Neige", "🌨️"] : k >= 80 ? ["Averses", "🌦️"] : k === 66 || k === 67 || k === 56 || k === 57 ? ["Pluie verglaçante", "🌧️"] : k >= 61 ? ["Pluie", "🌧️"] : k >= 51 ? ["Bruine", "🌧️"] : k >= 45 ? ["Brouillard", "🌫️"] : k === 3 ? ["Couvert", "☁️"] : k === 2 ? ["Nuageux", "⛅"] : k === 1 ? ["Peu nuageux", "🌤️"] : ["Dégagé", "☀️"];
let pv = { at: -1e9, d: null };
async function previsions() {
  if (pv.d && now() - pv.at < 600) return pv.d;
  try {
    const q = "latitude=" + HOME[0] + "&longitude=" + HOME[1] + "&timezone=Europe%2FParis&forecast_days=6&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day&hourly=temperature_2m,weather_code,precipitation_probability,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,sunrise,sunset";
    const r = await fetch("https://api.open-meteo.com/v1/forecast?" + q, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw 0; const j = await r.json(), c = j.current, H = j.hourly, D = j.daily;
    const i0 = Math.max(0, H.time.findIndex(t => t > c.time)), jour = t => new Date(t + "T12:00").toLocaleDateString("fr-FR", { weekday: "long" }), nuit = (k, d) => !d && k < 2 ? "🌙" : CIEL(k)[1];
    const d = { at: Date.now(), t: c.temperature_2m, res: c.apparent_temperature, hum: c.relative_humidity_2m, code: c.weather_code, nuages: c.cloud_cover, mot: CIEL(c.weather_code)[0], ico: nuit(c.weather_code, c.is_day), vent: c.wind_speed_10m, raf: c.wind_gusts_10m, dir: c.wind_direction_10m, lever: D.sunrise[0].slice(11), coucher: D.sunset[0].slice(11),
      heures: H.time.slice(i0, i0 + 18).map((t, i) => ({ h: +t.slice(11, 13), t: H.temperature_2m[i0 + i], ico: nuit(H.weather_code[i0 + i], H.is_day[i0 + i]), p: H.precipitation_probability[i0 + i] })),
      jours: D.time.map((t, i) => ({ n: i ? i > 1 ? jour(t) : "demain" : "aujourd'hui", ico: CIEL(D.weather_code[i])[1], mot: CIEL(D.weather_code[i])[0], mn: D.temperature_2m_min[i], mx: D.temperature_2m_max[i], p: D.precipitation_probability_max[i], mm: D.precipitation_sum[i] })) };
    pv = { at: now(), d }; mem.set("radio-meteo", d); return d;
  } catch (e) {
    // Open-Meteo ne répond pas à cet appareil : la copie du Worker (moins détaillée), sinon la dernière gardée ici
    try { const x = (await lit()).d.ext; if (x && x.t != null) { const d = { at: Date.now(), t: x.t, code: x.c, nuages: x.c === 3 ? 100 : x.c * 30, mot: CIEL(x.c)[0], ico: CIEL(x.c)[1], vent: x.v, raf: x.raf, dir: x.dir, heures: [], jours: (x.j || []).map(j => ({ n: j.j, ico: CIEL(j.c)[1], mot: CIEL(j.c)[0], mn: j.mn, mx: j.mx, mm: j.pl })) }; pv = { at: now() - 480, d }; return d; } } catch (e) {}
    const g = mem.get("radio-meteo", null); if (g && Date.now() - g.at < 6 * 36e5) return g; throw e;
  }
}

/* ---------- Les pilotes : la clé RTL-SDR branchée sur cet appareil (Chrome ou Edge) ---------- */
P.chercheair = { id: "chercheair", name: "Écouter les pilotes", mhz: null, mode: "air" };
/* Les fréquences nettes chez soi, et à quelle heure : gardées sur l'appareil. */
const Palmares = {
  tout: () => mem.get("radio-palmares", {}),
  note({ f, db, nom }) { if (!(db >= 28) || /^Météo/.test(nom)) return; const T = this.tout(), x = T[f] = T[f] || { n: 0, db: 0, h: {} }, h = new Date().getHours(); x.n++; x.db = Math.round((x.db + (db - x.db) / Math.min(x.n, 20)) * 10) / 10; x.h[h] = (x.h[h] || 0) + 1; x.nom = nom; mem.set("radio-palmares", T); },
  oublie(f) { const T = this.tout(); if (T[f]) { delete T[f]; mem.set("radio-palmares", T); } },
  /* Les meilleures d'abord : souvent entendues, fortes, et à cette heure-ci. */
  liste() { const h = new Date().getHours(), pres = x => [-1, 0, 1].reduce((s, d) => s + (x.h[(h + d + 24) % 24] || 0), 0); return Object.entries(this.tout()).map(([f, x]) => ({ f: +f, n: x.n, db: Math.round(x.db), nom: x.nom, heure: +Object.entries(x.h).sort((a, b) => b[1] - a[1])[0][0], note: (Math.log2(1 + x.n) + 2 * Math.log2(1 + pres(x))) * (x.db - 15) })).sort((a, b) => b.note - a.note); }
};
/* Ce qu'ils disent, écrit par cet ordinateur (voix/voix.js), et l'avion qui parle. Le modèle, 540 Mo, vient une seule fois et reste gardé. */
const Ecrit = {
  w: null, pct: 0, pret: false, err: "", textes: [], k: 0, attend: 0,
  oui: () => !!mem.get("radio-ecrit", 0),
  regle(on) { mem.set("radio-ecrit", on ? 1 : 0); this.err = ""; if (on) this.ouvre(); else { if (this.w) this.w.terminate(); Object.assign(this, { w: null, pret: false, pct: 0, attend: 0 }); this.textes = this.textes.filter(t => t.fait); } },
  ouvre() {
    if (this.w) return; if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    const w = this.w = new Worker("voix/voix.js" + (Ecrit.essai ? "?essai=" + encodeURIComponent(Ecrit.essai) : ""), { type: "module" }), rate = m => { if (this.w !== w) return; w.terminate(); this.w = null; this.pret = false; this.attend = 0; this.textes = this.textes.filter(t => t.fait); this.err = m; };
    w.onmessage = ({ data: m }) => {
      if (this.w !== w) return; if (m.pct != null) this.pct = m.pct; if (m.pret) this.pret = true;
      if (m.err) rate(/quota|storage/i.test(m.err) ? "Il n'y a pas assez de place sur cet ordinateur." : "Je n'ai pas pu charger ce qu'il faut. Vérifie Internet, puis réessaie.");
      if (m.k != null) this.recu(m);
    };
    w.onerror = () => rate("L'écriture ne démarre pas dans ce navigateur.");
  },
  /* Une phrase finie. Si l'ordinateur prend du retard, on saute plutôt que d'écrire des choses trop vieilles. */
  phrase(p) {
    if (!this.oui() || p.n < 12000 || p.n > 12000 * 40 || /^Météo/.test(p.nom)) return; this.ouvre(); if (!this.pret || this.attend > 3) return;
    const t = { k: ++this.k, f: p.f, nom: p.nom, at: Date.now(), fait: false, clair: [], texte: "", avion: null }; this.textes.push(t); if (this.textes.length > 12) this.textes.shift(); this.attend++; const son = cat(p.l).slice(0, 12000 * 29); this.w.postMessage({ k: t.k, son }, [son.buffer]);
  },
  async recu(m) {
    this.attend = Math.max(0, this.attend - 1); const t = this.textes.find(t => t.k === m.k); if (!t) return;
    if (Phrases.creux(m.texte)) { this.textes = this.textes.filter(x => x !== t); return; }
    Object.assign(t, { texte: m.texte, langue: m.langue, ms: m.ms, clair: Phrases.clair(m.texte), fait: true });
    const a = Phrases.qui(m.texte, await auLoin().catch(() => [])); if (a) t.avion = { hex: a.hex, flight: a.flight || a.reg, km: a.km, alt: a.alt };
  },
  state() { return { oui: this.oui(), pret: this.pret, pct: this.pct, err: this.err, textes: this.textes }; }
};
class Pilotes {
  constructor(p) { Object.assign(this, { p, halt: false, w: null, err: null, s: null, veut: 0, phrases: [], niv: [], out: new Sortie(35) }); this.cle = this.choisit(); }        // choisit : tout de suite, dans le toucher
  /* La première fois, le navigateur demande quelle clé ; ensuite il s'en souvient. */
  async choisit() {
    const l = [0x2838, 0x2832].map(productId => ({ vendorId: 0x0bda, productId })), d = (await navigator.usb.getDevices()).find(d => l.some(f => f.vendorId === d.vendorId && f.productId === d.productId));
    if (!d) await navigator.usb.requestDevice({ filters: l }).catch(e => { throw new Souci(e.name === "NotFoundError" ? "Il me faut la clé. Branche-la, touche encore le bouton, clique sur son nom dans la petite fenêtre, puis sur « Se connecter »." : "Le navigateur refuse l'accès à la clé."); });
  }
  async run() {
    await this.cle; if (this.halt) return;
    await Pilotes.libre; if (this.halt) return;                   // la clé se referme encore après une écoute
    const w = this.w = new Worker("pilotes.js"); this.nettete(); this.dit({ chaudes: Palmares.liste().slice(0, 4).map(x => x.f) }); if (this.veut) this.dit({ rester: this.veut });
    let rendue; Pilotes.libre = Promise.race([new Promise(r => { rendue = r; }), wait(5000)]);
    w.onmessage = ({ data: m }) => {
      if (m.fini) { w.terminate(); rendue(); } if (this.halt) return;
      if (m.err) this.err = m.err; if (m.etat) this.s = m.etat;
      if (m.son) this.joue(m);
    };
    w.onerror = () => { this.err = "Je n'arrive pas à démarrer l'écoute. Recharge la page, puis réessaie."; w.terminate(); rendue(); };
    while (!this.halt) { await wait(150); if (this.err) throw new Souci(this.err); }
  }
  /* Une phrase de plus, ou la suite de la dernière. À chaque prise de parole, le souffle est mesuré à neuf : l'un arrive fort, l'autre faible. */
  joue(m) {
    if (m.debut) { this.net = new Net(.12); this.phrases.push({ f: m.f, nom: m.nom, db: m.db, l: [], n: 0 }); Palmares.note(m); this.ecrit(); }
    const p = this.phrases[this.phrases.length - 1]; if (!p) return; const z = this.net.push(m.son), y = mem.get("radio-net", 1) ? z : m.son; p.db = m.db || p.db; p.l.push(y); p.n += y.length; p.vu = now();
    this.sort(p, y, m.debut); this.menage();
  }
  /* Les phrases finies partent à l'écriture : une autre a commencé, ou plus rien n'arrive depuis une seconde. */
  ecrit() { this.phrases.forEach((p, i) => { if (!p.lu && (i < this.phrases.length - 1 || now() - p.vu > 1)) { p.lu = true; Ecrit.phrase(p); } }); }
  /* Vers les haut-parleurs. Le son peut être en retard sur la clé : quand joue chaque phrase est noté, pour afficher le bon nom. */
  sort(p, y, neuf) {
    if (!ctx) return; for (let i = 0; i < y.length; i += 600) { const n = this.out.push(y.subarray(i, i + 600), 12000); if (neuf) { p.t = at - .05; neuf = false; } p.fin = at; this.niv.push([at, n]); }
    this.dit({ retard: Math.max(0, at - ctx.currentTime) });
  }
  /* On garde la dernière demi-minute déjà entendue. */
  menage() { let s = 0; const t = ctx ? ctx.currentTime : 0; for (let i = this.phrases.length - 1; i >= 0; i--) { const p = this.phrases[i]; if (p.fin < t) s += p.n / 12000; if (s > 30 && i < this.phrases.length - 1) { this.phrases.splice(0, i); break; } } this.niv = this.niv.filter(x => x[0] > t - .2); }
  entendue() { const t = ctx ? ctx.currentTime : 0; let k = -1; this.phrases.forEach((p, i) => { if (p.t <= t) k = i; }); return k; }
  /* « Répète » : la phrase en cours ou la dernière ; retouché tout de suite, celle d'avant. Le direct reprend derrière, sans rien perdre. */
  repete() {
    let k = this.entendue(); if (k < 0 || !ctx) return; if (this.phrases[k].re && ctx.currentTime - this.phrases[k].t < 2.5 && k) k--;
    silence(); this.niv = []; for (let i = k; i < this.phrases.length; i++) { const p = this.phrases[i]; p.t = Infinity; p.re = i === k; this.sort(p, cat(p.l), true); }
  }
  nettete() { this.dit({ seuil: [0, 28, 34][api.nettete()] }); }     // en dB au-dessus du souffle
  dit(m) { if (this.w) this.w.postMessage(m); }
  stop() { this.halt = true; this.dit({ stop: 1 }); }
  direct() { silence(); const k = this.entendue(); this.phrases.length = k + 1; this.niv = []; this.dit({ retard: 0 }); }        // on oublie ce qui attendait
  next() { this.direct(); this.dit({ suivant: 1 }); }
  rester(f) { this.direct(); this.veut = f; this.dit({ rester: f }); }
  state() {
    const s = { ...(this.s || {}), ready: !!this.s, level: 0, rejouable: this.entendue() >= 0 }, t = ctx ? ctx.currentTime : 0, p = this.phrases[this.entendue()];
    if (p && t < p.fin) { const n = this.niv.find(x => x[0] >= t); Object.assign(s, { mhz: p.f, found: p.nom, db: p.db, open: true, level: n ? n[1] : .1, re: !!p.re, retard: Math.max(0, at - t) }); }
    else if (s.open) s.open = false;
    return s;
  }
}

/* ---------- Commandes ---------- */
let eng = null, cur = null, err = "", lock = null;
async function veille(on) { try { if (on && !lock) { lock = await navigator.wakeLock.request("screen"); lock.onrelease = () => { lock = null; }; } else if (!on && lock) { lock.release(); lock = null; } } catch (e) {} }
const api = {
  P, avions, lieu: ici, meteo, previsions, HOME, PASSE, cle: k => mem.set("radio-cle", k),
  boutons() { const h = heure(), g = l => l.map(x => P[x[0]]), ouvert = x => ({ ...P[x[0]], good: !!(x[2] && good(x[2][0], h)) }); return { fm: g(FM), relais: g(RELAIS), monde: WORLD.map(ouvert), diff: DIFF.map(ouvert), pays: PAYS.map(x => { const l = heure(x[2]); return { ...P[x[0]], note: "Il est " + l + " h là-bas" }; }), oc: OC.map(x => P["oc" + x[0]]).filter(p => quand(p.w, h)) }; },
  play(id) {                                                      // toujours appelé dans un toucher
    api.stop(); const p = P[id]; if (!p) return api.state(); cur = p; reveille();
    const e = eng = p.mode === "fm" ? new Direct(p) : p.mode === "relais" ? new Relais(p) : p.mode === "fax" ? new Carte(p) : p.mode === "air" ? new Pilotes(p) : new Ondes(p); if (p.mode !== "fm") veille(true);      // le son des récepteurs s'arrête si l'écran s'éteint
    const fin = m => { e.stop(); if (eng === e) { silence(); eng = cur = null; err = m; veille(false); } };
    e.run().catch(x => { if (!e.halt) fin(x instanceof Souci ? x.message[0].toUpperCase() + x.message.slice(1) : "Petit souci : " + (x && x.message || x)); });
    return api.state();
  },
  stop() { if (eng) eng.stop(); silence(); eng = cur = null; err = ""; veille(false); return api.state(); },
  next() { if (eng) eng.next(); return api.state(); },
  rester(f) { if (eng && eng.rester) eng.rester(f); return api.state(); },                  // les pilotes : garder une fréquence (0 : reprendre la recherche)
  autre() { if (eng && eng.autre) eng.autre(); return api.state(); },                       // un autre récepteur
  fax: () => eng && eng.fax || null, entendre(on) { if (eng && eng.fax) { eng.son = on; if (!on) silence(); } },      // la carte en cours, et son sifflement si on veut l'entendre
  regle(d) { if (eng && eng.regle) eng.regle(d); return api.state(); },                     // voix trop aiguë ou trop grave
  repete() { if (eng && eng.repete) eng.repete(); return api.state(); }, palmares: () => Palmares.liste(), ecrire(on) { if (on != null) Ecrit.regle(on); return Ecrit.state(); }, oublie: f => Palmares.oublie(f),
  nettete(n) { if (n != null) { mem.set("radio-nettete", n); if (eng && eng.nettete) eng.nettete(); } return mem.get("radio-nettete", 1); },          // les pilotes : 0 tous, 1 nets, 2 très nets
  souffle(on) { if (on != null) mem.set("radio-net", on ? 1 : 0); return !!mem.get("radio-net", 1); },
  state() { const c = cur; return { id: c && c.id, name: c && c.name, mode: c && c.mode, mhz: c && c.mhz, err, level: 0, ready: false, open: true, ...(eng ? eng.state() : {}) }; },
  analyser: () => cur && cur.mode === "fm" ? faux : an,
  _test: { Ecrit, BANDS, HOSTS, PAYS, Net, plat, isRadio, canaux, spots, voiced, isVoice, pct, Adpcm, annuaire }
};
document.addEventListener("visibilitychange", () => { if (!document.hidden && eng) { if (ctx && ctx.state !== "running") ctx.resume(); if (cur.mode !== "fm") veille(true); } });
return api;
})();
