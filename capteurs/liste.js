/* La liste des appareils entendus par la clé : ce que rtl_433 décode, rangé et mis en français. Rien ne quitte cet appareil ; les numéros des pneus (donc des voitures) ne sont pas gardés. */
class Liste {
  constructor(g) { this.a = new Map(); this.s = {}; this.pneus = new Set(); this.rang = 0; if (g && g.a) { for (const c of g.a) { this.a.set(c.k, c); this.rang = Math.max(this.rang, c.rang + 1); } this.s = g.s || {}; } }
  garde() { return { a: [...this.a.values()].filter(c => c.genre !== "Pneu"), s: this.s }; }
  vide() { this.a.clear(); this.s = {}; this.pneus.clear(); this.rang = 0; }
  static genre(m) {
    const n = m.model; if (m.type === "TPMS" || /TPMS|Tire/i.test(n)) return "Pneu";
    if (m.wind_avg_km_h != null || m.wind_avg_m_s != null || m.rain_mm != null) return "Station météo"; if (/Pool|Piscine|TS-FT002|Inkbird|IBS-P0/i.test(n)) return "Piscine ou cuve";
    if (/Smoke|KD101|Fire/i.test(n)) return "Détecteur de fumée"; if (m.power_W != null || m.energy_kWh != null || /Efergy|CurrentCost|Energy|M-Bus/i.test(n)) return "Compteur"; if (/Bell|Chime/i.test(n)) return "Sonnette";
    if (/Somfy/i.test(n)) return "Volet ou store"; if (/Remote|EV1527|PT2262|SC226|HCS200|Keeloq|Nice|KeyFob|Secplus|Waveman|Proove|Nexa|Akhan/i.test(n)) return "Télécommande";
    if (/Security|Door|Motion|PIR|Alarm|Contact|Visonic|DSC|Honeywell/i.test(n)) return "Alarme ou détecteur"; return m.temperature_C != null || m.temperature_F != null ? "Thermomètre" : "Autre appareil";
  }
  static mesures(m) {
    const f = (x, d) => (+x).toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }), o = [], t = m.temperature_C != null ? +m.temperature_C : m.temperature_F != null ? (m.temperature_F - 32) / 1.8 : null;
    const v = m.wind_avg_km_h != null ? +m.wind_avg_km_h : m.wind_avg_m_s != null ? m.wind_avg_m_s * 3.6 : null;
    if (v != null) o.push("vent " + f(v, 0) + " km/h"); if (m.rain_mm != null) o.push("pluie " + f(m.rain_mm, 1) + " mm"); if (m.pressure_hPa != null) o.push(f(m.pressure_hPa, 0) + " hPa"); if (m.power_W != null) o.push(f(m.power_W, 0) + " W");
    return { t: t != null && t > -50 && t < 100 ? Math.round(t * 10) / 10 : null, h: m.humidity != null && m.humidity <= 100 ? +m.humidity : null, autres: o };
  }
  /* Un envoi reçu. Rend la clé de l'appareil, ou null si c'est la répétition du même envoi. */
  recoit(m, ant, bande, t) {
    const genre = Liste.genre(m), pneu = genre === "Pneu", k = bande + "/" + (pneu ? "pneus" : [m.model, m.id ?? "", m.channel ?? ""].join("/")), db = m.snr != null ? +m.snr : 0; let c = this.a.get(k);
    if (!c) this.a.set(k, c = { k, bande, genre, modele: pneu ? "" : m.model, num: pneu ? "" : m.id ?? "", nom: "", moi: false, rang: this.rang++, db, fois: 0, vu: 0, hist: [], mesures: { t: null, h: null, autres: [] } });
    if (pneu) this.pneus.add(m.model + m.id); const redit = t - c.vu < 3000 && !(pneu && c.mesures.n !== this.pneus.size); c.vu = t;
    if (pneu) { const n = this.pneus.size; c.mesures = { t: null, h: null, n, autres: [n + (n > 1 ? " pneus différents" : " pneu") + " depuis l'ouverture"] }; c.modele = "voitures qui passent ou garées"; }
    else { const x = Liste.mesures(m); c.mesures = { t: x.t ?? c.mesures.t, h: x.h ?? c.mesures.h, autres: x.autres.length ? x.autres : c.mesures.autres }; if (m.battery_ok != null) c.pile = +m.battery_ok === 0; }
    if (redit) return null;
    c.fois++; c.db = c.fois > 1 ? c.db + (db - c.db) * .35 : db;
    if (c.mesures.t != null) { const H = c.hist, d = H[H.length - 1]; if (!d || t - d[0] > 3e5) H.push([t, c.mesures.t]); while (H.length && t - H[0][0] > 1728e5) H.shift(); }
    const s = this.essai(ant, bande), q = s.a[k] = s.a[k] || [0, 0]; q[0]++; q[1] += (db - q[1]) / q[0]; return k;
  }
  essai(ant, bande) { const k = bande + "/" + ant; return this.s[k] = this.s[k] || { s: 0, a: {} }; }
  ecoute(ant, bande, s) { if (s > 0 && s < 30) this.essai(ant, bande).s += s; }
  compare(bande) { return Object.entries(this.s).filter(([k, x]) => k.startsWith(bande + "/") && x.s > 5).map(([k, x]) => { const v = Object.values(x.a); return { nom: k.slice(4), n: v.length, db: v.length ? v.reduce((a, q) => a + q[1], 0) / v.length : 0, s: x.s }; }).sort((a, b) => b.n - a.n || b.db - a.db); }
  /* Un seul thermomètre « à moi » : c'est lui que montre l'onglet Météo de Kiwi écoute. */
  mien(k) { for (const c of this.a.values()) c.moi = c.k === k && !c.moi; }
  liste(bande) { return [...this.a.values()].filter(c => c.bande === bande).sort((a, b) => b.moi - a.moi || !!b.nom - !!a.nom || (b.mesures.t != null) - (a.mesures.t != null) || a.rang - b.rang); }
  csv(bande) { const q = v => '"' + String(v ?? "").replace(/"/g, '""').replace(/^[=+@]/, "'$&") + '"', n = v => v == null ? "" : String(v).replace(".", ","); return [["nom", "genre", "modele", "numero", "temperature", "humidite", "autres", "pile faible", "signal dB", "fois", "vu"], ...this.liste(bande).map(c => [c.nom, c.genre, c.modele, c.num, n(c.mesures.t), n(c.mesures.h), c.mesures.autres.join(", "), c.pile ? "oui" : "", Math.round(c.db), c.fois, new Date(c.vu).toLocaleString("fr-FR")])].map(l => l.map(q).join(";")).join("\r\n"); }
}
if (typeof module !== "undefined") module.exports = Liste;
