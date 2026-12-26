/* La clé RTL-SDR et le décodeur rtl_433, à part de la page (Worker). Entrée : { bande: 433 ou 868 } ou { stop }. Sortie : { pret }, { m: ce qu'un appareil a envoyé }, { err }, { fini }. */
"use strict";
importScripts("../rtl.min.js", "rtl433.js");
const BANDES = { 433: [433920000, 250000], 868: [868300000, 1024000] }, LOT = 65536;       // les mêmes réglages que la version Windows du balayage
const OCCUPEE = "Un autre programme utilise la clé. Ferme-le (dans la fenêtre noire du balayage, appuie sur Q), puis réessaie.", MUETTE = "La clé ne répond pas. Débranche-la, rebranche-la, puis réessaie.", PARTIE = "La clé s'est arrêtée. Vérifie qu'elle est bien branchée, puis réessaie.";
class Souci extends Error {}
const wait = ms => new Promise(r => setTimeout(r, ms));
let halt = false, rtl = null, ko = null; const vols = new Set();

async function ouvre(freq, debit) {
  const d = (await navigator.usb.getDevices()).find(d => d.vendorId === 0x0bda && (d.productId === 0x2838 || d.productId === 0x2832)); if (!d) throw new Souci("Je ne vois plus la clé. Rebranche-la, puis réessaie.");
  let ouverte = false;
  try { await d.open(); ouverte = true; rtl = await RTL.RTL2832U.open(d); await rtl.setSampleRate(debit); await rtl.setGain(null); await rtl.setCenterFrequency(freq); await rtl.resetBuffer(); }
  catch (e) { console.warn("clé :", e); if (ouverte && !rtl) await d.close().catch(() => {}); throw new Souci(!ouverte || /claim|another application/i.test(e.message + (e.cause || "")) ? OCCUPEE : MUETTE); }
}
async function tourne(bande) {
  try {
    const [freq, debit] = BANDES[bande], D = await RTL433({ print: l => { try { const m = JSON.parse(l); if (m.model) postMessage({ m }); } catch (e) {} }, printErr: () => {} });
    D._ec_debut(freq, debit); const p = D._malloc(LOT); if (halt) return;
    await ouvre(freq, debit); let vu = Date.now(), dit = false;
    /* Quatre lectures d'avance : la clé ne s'arrête jamais entre deux. */
    const lit = () => { const v = rtl.com.getSamples(LOT).then(b => { vols.delete(v); if (halt) return; vu = Date.now(); lit(); D.HEAPU8.set(new Uint8Array(b), p); D._ec_bloc(p, b.byteLength); if (!dit) { dit = true; postMessage({ pret: true }); } }).catch(e => { vols.delete(v); if (!halt) { console.warn("clé :", e); ko = e; } }); vols.add(v); };
    for (let i = 0; i < 4; i++) lit();
    while (!halt) { await wait(200); if (ko || Date.now() - vu > 4000) throw new Souci(PARTIE); }
  } catch (e) { console.warn("capteurs :", e); if (!halt) postMessage({ err: e instanceof Souci ? e.message : PARTIE }); }
  finally { halt = true; await Promise.race([Promise.allSettled([...vols]), wait(1500)]); if (rtl) await rtl.close().catch(() => {}); postMessage({ fini: true }); }
}
onmessage = ({ data: m }) => { if (m.stop) halt = true; else tourne(m.bande); };
