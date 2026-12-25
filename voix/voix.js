/* Écrit ce que disent les pilotes, sur cet ordinateur : aucun son ne part sur Internet, seuls les modèles en viennent, une fois.
   Deux modèles Whisper : le général reconnaît la langue et écrit le français ; l'autre, entraîné sur de vraies radios d'avions (ATCO2, TU Delft), écrit l'anglais.
   transformers.js 4.3.2 et onnxruntime-web : Apache 2.0 et MIT. */
const LIB = "@huggingface/transformers@4.3.2/dist/transformers.min.js", EMPREINTE = "8b5a3171f8876bab2b1820a7d65eb87628e3d30bb5ea85b9dd398e76eb34decb";
/* La bibliothèque vient d'un site public, à une version fixée. Elle n'est lancée que si son empreinte est la bonne, puis elle est gardée. */
async function bibliotheque() {
  const garde = await caches.open("voix-1").catch(() => null), bon = async b => [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map(x => x.toString(16).padStart(2, "0")).join("") === EMPREINTE;
  for (const u of [null, "https://cdn.jsdelivr.net/npm/" + LIB, "https://unpkg.com/" + LIB]) try {
    const r = u ? await fetch(u) : garde && await garde.match(LIB); if (!r || !r.ok) continue; const b = await r.arrayBuffer(); if (!await bon(b)) continue;
    if (u && garde) await garde.put(LIB, new Response(b)).catch(() => {});
    return await import(URL.createObjectURL(new Blob([b], { type: "text/javascript" })));
  } catch (e) {}
  throw new Error("bibliothèque introuvable");
}
let AutoTokenizer, AutoProcessor, WhisperForConditionalGeneration, Tensor, env, coeurs = 1;

const FR = ["onnx-community/whisper-small", "36050c46d777d46dc4b5f43f6d90574fc38f8732"], EN = ["Japb62/whisper-atc-small-onnx", "ad565af9243aa0761a187515d8cfaccbd4082c49"], TOTAL = 538e6;
async function prepare() {
  ({ AutoTokenizer, AutoProcessor, WhisperForConditionalGeneration, Tensor, env } = await bibliotheque());
  const essai = new URL(location.href).searchParams.get("essai"), wasm = env.backends.onnx.wasm;
  env.allowLocalModels = false; if (essai) { env.remoteHost = essai; env.remotePathTemplate = "{model}/"; }      // « essai » : les modèles servis par la machine qui teste
  wasm.wasmPaths = new URL("./", location.href).href; wasm.numThreads = coeurs = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) >> 1)) : 1;       // la moitié du processeur : l'écoute et l'affichage gardent le reste
}

const recus = {}; let pct = -1;
function avance(e) { if (e.status !== "progress") return; recus[e.name + e.file] = e.loaded; const p = Math.min(99, Math.floor(Object.values(recus).reduce((a, b) => a + b, 0) / TOTAL * 100)); if (p !== pct) postMessage({ pct: pct = p }); }
async function ouvre([m, revision]) { const o = { revision, progress_callback: avance }; return { t: await AutoTokenizer.from_pretrained(m, o), p: await AutoProcessor.from_pretrained(m, o), m: await WhisperForConditionalGeneration.from_pretrained(m, { ...o, dtype: "q8", device: "wasm" }) }; }

/* 12 kHz vers 16 kHz : trois échantillons en donnent quatre. Le son est ensuite mis au même niveau pour tous. */
function monte(x) { const n = Math.floor(x.length * 4 / 3), y = new Float32Array(n); let c = 1e-4; for (let i = 0; i < n; i++) { const t = i * .75, k = t | 0, f = t - k, a = x[k - 1] || 0, b = x[k], d = x[k + 1] || 0, e = x[k + 2] || 0; y[i] = b + .5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a))); c = Math.max(c, Math.abs(y[i])); } for (let i = 0; i < n; i++) y[i] *= .7 / c; return y; }

const pret = (async () => { await prepare(); const fr = await ouvre(FR), en = await ouvre(EN); const id = c => Number(fr.t.encode("<|" + c + "|>", { add_special_tokens: false })[0]); return { fr, en, id: { debut: id("startoftranscript"), fr: id("fr"), en: id("en") } }; })();
async function langue({ fr, id }, f) { const { logits } = await fr.m({ ...f, decoder_input_ids: new Tensor("int64", [BigInt(id.debut)], [1, 1]) }); return logits.data[id.fr] - logits.data[id.en] > 2.5 ? "fr" : "en"; }
async function ecrit(o, f, plus) { return o.t.batch_decode(await o.m.generate({ ...f, max_new_tokens: 110, ...plus }), { skip_special_tokens: true })[0].trim(); }

let file = Promise.resolve();
onmessage = ({ data: { k, son } }) => { file = file.then(async () => {
  try { const M = await pret, y = monte(son), t0 = performance.now(), f = await M.fr.p(y), l = await langue(M, f); postMessage({ k, langue: l, texte: l === "fr" ? await ecrit(M.fr, f, { language: "fr", task: "transcribe" }) : await ecrit(M.en, await M.en.p(y)), ms: Math.round(performance.now() - t0) }); }
  catch (e) { postMessage({ k, texte: "", souci: String(e && e.message || e) }); } }); };
pret.then(() => postMessage({ pret: true, coeurs }), e => postMessage({ err: String(e && e.message || e) }));
