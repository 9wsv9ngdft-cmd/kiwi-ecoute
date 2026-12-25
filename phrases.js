/* Ce que disent les pilotes, remis en français simple, et l'avion qui parle, retrouvé parmi ceux qui volent autour.
   La radio suit des formules toutes faites : on cherche ces formules dans le texte reconnu, le reste est laissé de côté plutôt que deviné. */
const Phrases = (() => {
  const plat = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/œ/g, "oe").replace(/[’']/g, " ");
  const CHIFFRE = { zero: 0, one: 1, two: 2, three: 3, tree: 3, four: 4, five: 5, fife: 5, six: 6, seven: 7, eight: 8, nine: 9, niner: 9, un: 1, unite: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8, neuf: 9 };
  const DIX = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const LETTRE = { alfa: "A", alpha: "A", bravo: "B", charlie: "C", delta: "D", echo: "E", foxtrot: "F", fox: "F", golf: "G", hotel: "H", india: "I", juliet: "J", juliett: "J", juliette: "J", kilo: "K", lima: "L", mike: "M", november: "N", novembre: "N", oscar: "O", papa: "P", quebec: "Q", romeo: "R", sierra: "S", tango: "T", uniform: "U", uniforme: "U", victor: "V", whiskey: "W", whisky: "W", xray: "X", yankee: "Y", zulu: "Z", zoulou: "Z" };
  /* Le nom des compagnies à la radio (il n'a parfois rien à voir avec celui peint sur l'avion). */
  const CIE = { AFR: "air france|airfrans", HOP: "air hop", TVF: "france soleil", TRA: "transavia", EZY: "easy|easyjet", EJU: "alpine", EZS: "topswiss", CCM: "corsica|air corsica", CRL: "corsair", FBU: "french bee", FWI: "french west|air caraibes", RYR: "ryanair", VLG: "vueling", VOE: "volotea", BAW: "speedbird", SHT: "shuttle", CFE: "flyer", EFW: "griffin", VIR: "virgin", EXS: "channex", EIN: "shamrock", DLH: "lufthansa", CLH: "hansaline", EWG: "eurowings", CFG: "condor", SWR: "swiss", EDW: "edelweiss", AUA: "austrian", KLM: "klm|k l m", BEL: "beeline|b line", LGL: "luxair", IBE: "iberia", IBS: "iberexpress", ANE: "nostrum", AEA: "europa", TAP: "air portugal", PGA: "portugalia", ITY: "itarrow", SAS: "scandinavian", NOZ: "nordic", NSZ: "rednose", FIN: "finnair", BTI: "air baltic", LOT: "lot|pollot", CSA: "csa|c s a", WZZ: "wizzair|wizz air", WMT: "wizzair malta", ROT: "tarom", AEE: "aegean", THY: "turkish", PGT: "sunturk", SXS: "sunexpress", ELY: "elal|el al", MEA: "cedarjet|cedar jet", MSR: "egyptair|egypt air", RAM: "royalair maroc|royal air maroc", DAH: "air algerie", TAR: "tunair", LBT: "nouvelair", UAE: "emirates", ETD: "etihad", QTR: "qatari", SVA: "saudia", KAC: "kuwaiti", GFA: "gulf air", AAL: "american", DAL: "delta", UAL: "united", JBU: "jetblue", ACA: "air canada", TSC: "air transat", WJA: "westjet", SIA: "singapore", CPA: "cathay", ANA: "all nippon", JAL: "japanair|japan air", KAL: "koreanair|korean air", AAR: "asiana", CCA: "air china", CES: "china eastern", CSN: "china southern", CHH: "hainan", AIC: "airindia|air india", ETH: "ethiopian", KQA: "kenya", FDX: "fedex", UPS: "ups|u p s", FPO: "french post", BCS: "eurotrans", DHK: "world express", ABW: "airbridge", CLX: "cargolux", NJE: "fraction", VJT: "vista", ICE: "iceair|ice air", AMC: "air malta", KMM: "malta", ASL: "airserbia|air serbia", CTN: "croatia", BGA: "beluga", FAF: "french air force", CTM: "cotam" };

  /* Le texte en morceaux : les nombres sont remis en chiffres (« one two zero », « deux cent quarante », « 12-34 »), chacun garde ses chiffres tels que dits. */
  function mots(texte) {
    const T = plat(texte).replace(/x[- ]ray/g, "xray").replace(/(\d)[\s\-](?=\d)/g, "$1 ").replace(/(\d)[.,](?=\d)/g, "$1 decimal ").replace(/([a-z])(\d)/g, "$1 $2").replace(/(\d)([a-z])/g, "$1 $2").replace(/[^a-z0-9 ]+/g, " ").replace(/\b(piste|runway) (\d) decimal (\d)\b/g, "$1 $2$3").split(/\s+/).filter(Boolean), L = [];
    const dernier = () => L[L.length - 1], ajoute = c => { const d = dernier(); if (d && d.n != null && !d.clos) { d.n += c; } else L.push({ n: c }); };
    for (let i = 0; i < T.length; i++) {
      const m = T[i], d = dernier(), num = d && d.n != null && !d.clos;
      if (/^\d+$/.test(m)) { ajoute(m); continue; }
      if (m in CHIFFRE) { ajoute("" + CHIFFRE[m]); continue; }
      if (m in DIX) { const u = CHIFFRE[T[i + 1]]; if (DIX[m] >= 20 && u) { ajoute("" + (DIX[m] + u)); i++; } else ajoute("" + DIX[m]); continue; }
      if (/^(decimal|decimale|point|virgule)$/.test(m) && num && /^\d|^(zero|one|two|three|four|five|six|seven|eight|nine|niner)$/.test(T[i + 1] || "") && !/\./.test(d.n)) { d.n += "."; continue; }
      if (/^(hundred|cent|cents)$/.test(m) && num) { d.n = "" + +d.n * 100; d.rond = 100; const v = suite(T, i + 1, 100); if (v) { d.n = "" + (+d.n + v[0]); i += v[1]; } d.clos = true; continue; }
      if (/^(thousand|mille)$/.test(m)) { if (num) d.n = "" + +d.n * 1000; else L.push({ n: "1000" }); const q = dernier(), v = suite(T, i + 1, 1000); if (v) { q.n = "" + (+q.n + v[0]); i += v[1]; } q.clos = true; continue; }
      L.push({ m });
    }
    for (const x of L) if (x.n) { const h = x.n.length / 2; if (h >= 3 && x.n.slice(0, h) === x.n.slice(h)) x.n = x.n.slice(0, h); }       // le nombre répété aussitôt : « zero six zero, zero six zero »
    return L;
  }
  /* Après « thousand » : « five hundred ». Après « hundred », rien : « one hundred two » n'existe pas à la radio. */
  function suite(T, i, rang) { if (rang !== 1000) return null; const c = /^\d$/.test(T[i]) ? +T[i] : CHIFFRE[T[i]]; if (c && /^(hundred|cent|cents)$/.test(T[i + 1] || "")) return [c * 100, 2]; return /^[1-9]00$/.test(T[i] || "") ? [+T[i], 1] : null; }

  const nb = x => Math.round(x).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " "), VENTS = ["nord", "nord-est", "est", "sud-est", "sud", "sud-ouest", "ouest", "nord-ouest"], cote = d => VENTS[Math.round(d / 45) % 8];
  const de = c => /^[eo]/.test(c) ? "d'" + c : "du " + c, vers = c => /^[eo]/.test(c) ? "l'" + c : "le " + c;
  const haut = (n, niveau) => { const m = niveau ? n * 30.48 : n * .3048; return m < 60 || m > 14500 ? null : nb(Math.round(m / (m < 1000 ? 10 : 100)) * (m < 1000 ? 10 : 100)) + " m"; };
  const piste = s => { const m = s.match(/(?:runway|piste) (\d{1,2})(?!\d)(?: (left|right|center|centre|gauche|droite))?/); if (!m || +m[1] < 1 || +m[1] > 36) return ""; const c = { left: " gauche", gauche: " gauche", right: " droite", droite: " droite", center: " centrale", centre: " centrale" }[m[2]] || ""; return ", piste " + m[1].padStart(2, "0") + c; };

  /* Les formules, anglaises puis françaises. Chacune rend une phrase, ou rien si le nombre n'est pas plausible. */
  const NIV = "(?:to |a |au |vers )?(?:(?:the )?(?:flight level|fl|level|niveau)(?: de vol)? (\\d{2,3})(?!\\d)|(?:altitude )?(\\d{3,5}(?= feet| pieds| ft)|\\d{4,5})(?!\\d))", H = (m, k) => m[k] ? haut(+m[k], true) : m[k + 1] ? +m[k + 1] % 100 ? null : haut(+m[k + 1], false) : null;
  const F = [
    ["(?:go around|going around|remet\\w* (?:de|les|des) gaz|remise (?:de|des) gaz)", () => "Remettre les gaz : l'atterrissage est abandonné, l'avion remonte"],
    ["(?:clear(?:ed)?|autorise\\w*)(?: \\w+){0,4}? (?:to land|landing|(?:a l )?at?ter+is+age|a terris+age|atterrir)", (m, s) => "Autorisé à atterrir" + piste(s)],
    ["(?:clear(?:ed)?|autorise\\w*)(?: \\w+){0,4}? (?:for )?(?:take ?off|(?:au )?decollage|decoller)|\\d take ?off", (m, s) => "Autorisé à décoller" + piste(s)],
    ["touch and go|toucher?\\w*", () => "Toucher la piste et repartir aussitôt"],
    ["(?:ready for departure|pret\\w*(?: au| pour le| a)? (?:depart|decollage|decoller))", () => "Prêt à décoller"],
    ["(?:line up|lining up|align\\w+)(?: and wait| et atten\\w+)?", (m, s) => "S'aligner sur la piste et attendre" + piste(s).replace(", piste", " : piste")],
    ["(?:hold short|holding point|point d arr\\w+)", (m, s) => "Rouler jusqu'à l'entrée de la piste et s'arrêter avant" + piste(s).replace(", piste", " : piste")],
    ["(?:push ?back|start ?up|repoussage|mise en route)", () => "Reculer du parking et démarrer les moteurs"],
    ["(?:clear(?:ed)?|autorise\\w*)(?: for)?(?: the| l)? ?(?:\\w+ )?(?:ils|rnp|rnav|visual|vor|localizer)?(?: approach| approche)", (m, s) => "Autorisé à commencer l'approche" + piste(s)],
    ["(?:established|etabli\\w*)", (m, s) => /report established|rappelez etabli/.test(s) ? "Prévenir une fois dans l'axe" + piste(s).replace(", piste", " de la piste") : "Bien dans l'axe" + piste(s).replace(", piste", " de la piste")],
    ["(?:long |short )?final(?:e)? (?:runway|piste) \\d", (m, s) => "En finale, juste avant d'atterrir" + piste(s)],
    ["(?:descend\\w*|descente)(?: \\w+){0,2}? " + NIV, m => { const h = H(m, 1); return h && "Descendre à " + h; }],
    ["(?:climb\\w*|mont(?:ez|e|ons|er|ee))(?: \\w+){0,2}? " + NIV, m => { const h = H(m, 1); return h && "Monter à " + h; }],
    ["(?:maintain\\w*|maintien\\w*|maintenez|stable|leaving|passing|approaching|quitte|passe)(?: \\w+)?? " + NIV, m => { const h = H(m, 1); return h && (/^(leav|pass|quit)/.test(m[0]) ? "Passe à " : /^appro/.test(m[0]) ? "Arrive à " : "Rester à ") + h; }],
    ["(?:turn(?:ing)?|tournez|tourne|virez|a|par la)? ?(left|right|gauche|droite)(?: turn)?(?: to)?(?: au)? ?(?:heading|cap)(?: au)? (\\d{1,3})(?!\\d)", m => +m[2] <= 360 ? "Tourner à " + (/^[lg]/.test(m[1]) ? "gauche" : "droite") + ", vers " + vers(cote(+m[2])) : null],
    ["(?:heading|cap)(?: au)? (\\d{3})(?!\\d)", m => +m[1] <= 360 ? "Voler vers " + vers(cote(+m[1])) : null],
    ["(?:wind|vent)(?: du)? (\\d{3})(?: degres| degrees)?(?: at)? (\\d{1,2})(?: knots| noeuds)?(?!\\d)", m => +m[1] <= 360 ? "Vent " + de(cote(+m[1])) + " à " + nb(+m[2] * 1.852) + " km/h" : null],
    ["(?:wind|vent) calm", () => "Pas de vent"],
    ["(?:speed|vitesse)(?: a| to| of)? (\\d{3})(?!\\d)", m => +m[1] >= 100 && +m[1] <= 400 ? "Vitesse : " + nb(Math.round(+m[1] * .1852) * 10) + " km/h" : null],
    ["(1[123]\\d)\\.(\\d{1,3})", m => +m[1] >= 118 && +m[1] <= 136 ? "Changer de fréquence : " + m[1] + "," + m[2] + " MHz" : null],
    ["(?:squawk\\w*|transpondeur|affichez) (\\d{4})(?!\\d)", m => "Code pour le radar : " + m[1]],
    ["(?:traffic|trafic)", () => "Un autre avion est signalé dans le coin"],
    ["taxi(?:ing)?|roulez|roulage", () => "Rouler au sol"],
    ["(?:say again|repetez|repeter)", () => "Demande de répéter"],
    ["(?:standby|stand by|patientez|attendez)", () => "Patienter"]
  ].map(([r, f]) => [new RegExp("\\b(?:" + r + ")\\b"), f]);
  const POLI = [[/\b(good ?bye|bye|au revoir|bonne journee|bonne soiree|good day)\b/, "Dit au revoir"], [/\b(bonjour|bonsoir|hello|good (?:morning|afternoon|evening))\b/, "Dit bonjour"]];

  /* Un texte qui tourne en rond ou presque vide vient du souffle, pas d'une voix. */
  function creux(texte) { const t = plat(texte).replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean); if (t.length < 2 || /^(thank you|merci|thanks for watching|sous titr\w+.*|you)$/.test(t.join(" "))) return true; return t.length > 14 && new Set(t).size / t.length < .28; }
  function clair(texte) {
    const s = mots(texte).map(x => x.n != null ? x.n : x.m).join(" "), L = []; let pris = s;
    for (const [r, f] of F) { const m = pris.match(r); if (!m) continue; const p = f(m, s); if (!p) continue; L.push([m.index, p]); pris = pris.slice(0, m.index) + "#".repeat(m[0].length) + pris.slice(m.index + m[0].length); }
    L.sort((a, b) => a[0] - b[0]); const out = [...new Set(L.map(x => x[1]))];
    if (!out.length) for (const [r, p] of POLI) if (r.test(s)) out.push(p);
    return out.slice(0, 4);
  }

  /* L'avion : ce que le pilote épelle (« France one two Kilo Mike ») comparé aux indicatifs des avions du coin. */
  const ecart = (a, b) => { let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = c; } return p[b.length]; };
  function suites(texte) {                                         // les suites de chiffres et de lettres dites d'affilée, avec les deux ou trois mots d'avant
    const L = [], T = plat(texte).replace(/x[- ]ray/g, "xray").replace(/([a-z])(\d)/g, "$1 $2").replace(/(\d)([a-z])/g, "$1 $2").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean); let c = null; const avant = [];
    for (let i = 0; i < T.length; i++) {
      const m = T[i]; let v = /^\d+$/.test(m) ? m : m in CHIFFRE ? "" + CHIFFRE[m] : m in LETTRE ? LETTRE[m] : null;
      if (v == null && m in DIX) { const u = CHIFFRE[T[i + 1]]; if (DIX[m] >= 20 && u) { v = "" + (DIX[m] + u); i++; } else v = "" + DIX[m]; }
      if (v != null) { if (!c) L.push(c = { s: "", avant: avant.slice(-4) }); c.s += v; if (m in LETTRE) avant.push(m); } else { c = null; avant.push(m); }
    }
    return L;
  }
  function nomme(code, avant) {                                      // la compagnie a-t-elle été dite juste avant ?
    const a = avant.join(" "), n = avant.length; for (const v of (CIE[code] || "").split("|")) { if (!v) continue; const k = v.split(" ").length, w = v.replace(/ /g, ""); for (let j = Math.max(0, n - k - 1); j < n; j++) for (const l of [k, k + 1, 1]) { const x = avant.slice(j, j + l).join(""); if (x.length > 1 && ecart(x, w) <= (w.length > 8 ? 3 : w.length > 5 ? 2 : w.length > 4 ? 1 : 0)) return 1; } if (a.includes(v)) return 1; } return 0;
  }
  function qui(texte, avions) {
    const S = suites(texte), N = [];
    for (const p of avions) {
      const v = (p.flight || "").toUpperCase(), r = (p.reg || "").toUpperCase().replace("-", ""); let note = 0;
      const m = v.match(/^([A-Z]{3})(\d[A-Z0-9]*)$/);
      if (m && v !== r) {
        const suf = m[2]; for (const { s, avant } of S) {
          const c = nomme(m[1], avant), debut = s.slice(0, suf.length), e = ecart(suf, debut), lettre = /[A-Z]/.test(suf);
          if (c) { if (!e) note = Math.max(note, 6 + suf.length); else if (e === 1 && suf.length >= 3 && s.length >= suf.length - 1) note = Math.max(note, 3 + suf.length * .5); }
          else if (lettre && suf.length >= 3 && s.includes(suf)) note = Math.max(note, 3 + suf.length);
        }
      }
      const im = /^[FGDN]|^(HB|OO|PH|EC|CS|LX|EI|OE|I)/.test(r) && !/\d/.test(r) ? r : v && !/\d/.test(v) && v.length === 5 ? v : "";       // une immatriculation épelée : entière, ou la première et les deux dernières lettres
      if (im) for (const { s } of S) { if (s.includes(im)) note = Math.max(note, 12); else if (im.length === 5 && im[0] === "F" && (s === im[0] + im.slice(-2) || s === im.slice(1))) note = Math.max(note, 6); }
      if (note) N.push([note, p]);
    }
    N.sort((a, b) => b[0] - a[0]); return N.length && N[0][0] >= 4.4 && (N.length < 2 || N[0][0] - N[1][0] >= 1) ? N[0][1] : null;       // deux avions possibles : on ne dit rien plutôt que de se tromper
  }
  return { mots, clair, creux, qui, suites, CIE };
})();
if (typeof module !== "undefined") module.exports = Phrases;
