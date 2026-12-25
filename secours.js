/* Plus d'Internet : la page passe toute seule sur la Radio du Mac (l'antenne), par le Wi-Fi de la maison.
   Une page https n'a pas le droit d'interroger le Mac en http : on ne peut pas savoir s'il est allumé, seulement aller sur sa page.
   Le nom du Mac reste sur cet appareil, jamais dans ce dépôt public. */
window.Secours = (() => {
"use strict";
const $ = i => document.getElementById(i), CLE = "radio-mac", ATTENTE = 6, wait = ms => new Promise(r => setTimeout(r, ms));
const lire = () => { try { return localStorage.getItem(CLE) || ""; } catch (e) { return ""; } };
const adresse = () => { const n = lire(); return n && "http://" + (n.includes(".") ? n : n + ".local") + ":8090/"; };
const propre = t => t.trim().replace(/^https?:\/\//i, "").replace(/[:/].*$/, "").replace(/[\s_]+/g, "-").replace(/[^\w.-]/g, "").slice(0, 80);
let coupe = false, refus = false, cours = false, compte = 0;

/* HEAD : ne passe pas par la copie hors connexion (sw.js), donc une réponse vient forcément d'Internet. Deux adresses : une panne de l'une ne suffit pas. */
async function internet() {
  if (navigator.onLine === false) return false;
  const essai = u => fetch(u + "?" + Date.now(), { method: "HEAD", mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(5000) });
  try { await Promise.any([essai("manifest.webmanifest"), essai(Moteur.PASSE + "/radio/etat")]); return true; } catch (e) { return false; }
}
function montre(a, b, aller) { $("sa").textContent = a; $("sb").textContent = b; $("sg").hidden = !aller; $("sn").textContent = aller ? "Rester ici" : "D'accord"; $("sec").hidden = false; }
function cache() { clearInterval(compte); compte = 0; $("sec").hidden = true; }
function va() { cache(); refus = true; Ciel.ferme(); Moteur.stop(); location.href = adresse(); }      // refus : au retour sur cette page, on ne repart pas en boucle
async function regarde() {
  if (cours || document.hidden || Moteur.state().mode === "air") return; cours = true;                  // les pilotes n'ont pas besoin d'Internet : on ne les coupe pas
  try {
    let ok = await internet(); if (!ok) { await wait(2500); ok = await internet(); }                   // une seconde chance : un tunnel, un changement d'antenne
    if (ok) { if (coupe) cache(); coupe = refus = false; return; }
    if (coupe || refus || document.hidden) return; coupe = true;
    if (navigator.onLine === false) return montre("Pas de réseau", "Ni Wi-Fi ni 4G. La Radio revient dès que le réseau revient.", false);
    if (!adresse()) return montre("Plus d'Internet", "Pour passer sur ton antenne, écris le nom du Mac en bas de l'onglet Radio.", false);
    let n = ATTENTE; const dit = () => montre("Plus d'Internet", "Je passe sur ton antenne, par le Mac, dans " + n + " s.", true); dit();
    compte = setInterval(() => { if (document.hidden) return; if (--n > 0) dit(); else va(); }, 1000);
  } finally { cours = false; }
}
$("sg").onclick = va; $("sn").onclick = () => { refus = true; cache(); };
function texte() { const a = adresse(); if (!navigator.usb) $("pz").textContent = a ? "À la maison, sur le Wi-Fi, Mac allumé et clé branchée." : "Il me faut d'abord le nom du Mac : touche le bouton, écris-le, puis « Garder ».";  $("mi").value = lire(); $("mz").textContent = a ? "La Radio passe toute seule sur ton antenne : " + a + " Il faut être sur le Wi-Fi de la maison, le Mac allumé et la clé branchée." : "Écris une fois le nom du Mac. Si Internet tombe, la Radio passera toute seule sur ton antenne, par le Wi-Fi de la maison."; }
/* Les pilotes : Chrome et Edge commandent la clé branchée sur l'appareil (Pilotes, moteur.js). Ailleurs (Safari, iPhone), le bouton ouvre la page du Mac. */
function pilotes() { const a = adresse(); if (!a) { $("mz").scrollIntoView({ block: "center" }); $("mi").focus(); return; } refus = true; Ciel.ferme(); Moteur.stop(); location.href = a + "#pilotes"; }
if (!navigator.usb) $("pil").onclick = pilotes;
$("mf").onsubmit = e => { e.preventDefault(); const n = propre($("mi").value); try { n ? localStorage.setItem(CLE, n) : localStorage.removeItem(CLE); } catch (e) {} $("mi").blur(); texte(); };
texte(); setTimeout(regarde, 1500); setInterval(regarde, 20000);
for (const n of ["online", "offline"]) addEventListener(n, () => { if (n === "offline") coupe = false; setTimeout(regarde, 500); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) setTimeout(regarde, 800); });
return { regarde, adresse, propre };
})();
