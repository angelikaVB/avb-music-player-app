// Transcribe (the user, 2026-11-30: "add a transcriber? to transcribe audio into text and to be able to save and send"):
// the words in a song or a recording, read on this phone or computer itself - nothing is sent anywhere.  The reader
// (Whisper large-v3-turbo, through transformers.js 4.3.2) is fetched once on the first press and kept: the program
// (0.6 MB) and its engine from jsDelivr, the model (566 MB) from Hugging Face.  The program is not shipped in the app:
// GitHub's secret scanner refused the download page with it in (it read a class name as a Mistral key), 2026-11-30.
// In: { cmd: "run", audio: Float32Array (16 kHz mono), language } / { cmd: "stop" }
// Out: { stage: "model", loaded, total } while fetching, { stage: "text", at, total, segments } as it goes,
//      then { done: true, segments: [{ t0, t1, text }], how } or { error }.
import { pipeline, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js";

env.allowLocalModels = false;
const MODEL = "onnx-community/whisper-large-v3-turbo";
const SR = 16000;
let asr = null, how = "", stop = false, busy = false;
const post = m => self.postMessage(m);

self.onmessage = async e => {
  const m = e.data;
  if (m.cmd === "stop") { stop = true; return; }
  if (m.cmd !== "run" || busy) return;
  busy = true; stop = false;
  try {
    if (!asr) await load();
    const segments = await run(m.audio, m.language || null);
    post({ done: true, segments, how, stopped: stop });
  } catch (err) { post({ error: String(err && err.message || err) }); }
  busy = false;
};

async function load() {
  let gpu = false;
  try { gpu = !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch (_) { }
  const files = {};
  const progress_callback = p => {
    if (p.status !== "progress" || !p.total) return;
    files[p.file] = [p.loaded, p.total];
    let loaded = 0, total = 0; for (const [l, t] of Object.values(files)) { loaded += l; total += t; }
    post({ stage: "model", loaded, total });
  };
  // the graphics chip where there is one (fast), else the processor
  const tries = gpu ? [["webgpu", { encoder_model: "q4f16", decoder_model_merged: "q4f16" }], ["wasm", { encoder_model: "q4", decoder_model_merged: "q4" }]]
    : [["wasm", { encoder_model: "q4", decoder_model_merged: "q4" }]];
  let last = null;
  for (const [device, dtype] of tries) {
    try { asr = await pipeline("automatic-speech-recognition", MODEL, { device, dtype, progress_callback }); how = device; return; }
    catch (err) { last = err; }
  }
  throw last;
}

// cut into pieces of at most 30 s (what the reader takes at once), each cut at the quietest tenth of a second
// between 20 and 30 s, so a word is rarely split
function pieces(a) {
  const W = 30 * SR, MIN = 20 * SR, hop = SR / 10, out = [];
  let s = 0;
  while (s < a.length) {
    if (a.length - s <= W) { out.push([s, a.length]); break; }
    let best = s + W, low = Infinity;
    for (let p = s + MIN; p + hop <= s + W; p += hop) {
      let e = 0; for (let i = p; i < p + hop; i++) e += a[i] * a[i];
      if (e < low) { low = e; best = p + hop / 2; }
    }
    out.push([s, best]); s = best;
  }
  return out;
}
const rms = (a, s, e) => { let x = 0; for (let i = s; i < e; i++) x += a[i] * a[i]; return Math.sqrt(x / Math.max(1, e - s)); };

async function run(a, language) {
  const segs = [], ps = pieces(a);
  for (const [s, e] of ps) {
    if (stop) break;
    post({ stage: "text", at: s / SR, total: a.length / SR, segments: segs });
    if (e - s < SR / 2 || rms(a, s, e) < 0.003) continue;            // silence: the reader makes words up there
    const r = await asr(a.subarray(s, e), { return_timestamps: true, task: "transcribe", ...(language ? { language } : {}) });
    const off = s / SR, end = e / SR;
    const parts = r.chunks && r.chunks.length ? r.chunks : [{ timestamp: [0, end - off], text: r.text }];
    for (const c of parts) {
      const text = (c.text || "").trim(); if (!text) continue;
      const t0 = off + (c.timestamp && c.timestamp[0] != null ? c.timestamp[0] : 0);
      const t1 = Math.min(end, off + (c.timestamp && c.timestamp[1] != null ? c.timestamp[1] : end - off));
      segs.push({ t0: +t0.toFixed(2), t1: +Math.max(t0, t1).toFixed(2), text });
    }
  }
  post({ stage: "text", at: a.length / SR, total: a.length / SR, segments: segs });
  return segs;
}
