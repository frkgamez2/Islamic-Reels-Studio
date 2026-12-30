// Word timings from speech, on this machine: Whisper base (MIT) through transformers.js. Free, no key, nothing uploaded.
// For a Sheikh's talk the result is only a draft: a person must check every subtitle against the recording.
import path from 'node:path';
import { config } from '../config.js';

let asr;
/** pcm: mono Float32Array at 16 kHz → [{ text, start, end }] */
export async function transcribe(pcm) {
  if (!asr) {
    const { pipeline, env } = await import('@huggingface/transformers');
    env.cacheDir = path.join(config.cacheDir, 'models');
    asr = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-base_timestamped', { dtype: 'fp32' });
  }
  const r = await asr(pcm, { return_timestamps: 'word', chunk_length_s: 30, stride_length_s: 5, language: 'en' });
  return r.chunks.map((c) => ({ text: c.text.trim(), start: c.timestamp[0], end: c.timestamp[1] ?? c.timestamp[0] + 0.3 })).filter((w) => w.text);
}

const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
/** The script's own words with the heard timings: aligned word by word, gaps filled evenly. */
export function alignWords(script, heard) {
  const want = script.split(/\s+/).filter((w) => norm(w)), A = want.map(norm), B = heard.map((h) => norm(h.text)), n = A.length, m = B.length;
  const near = (a, b) => (a === b ? 0 : a && b && (a.startsWith(b) || b.startsWith(a) || (a[0] === b[0] && Math.abs(a.length - b.length) < 3)) ? 0.5 : 1);
  const D = Array.from({ length: n + 1 }, (_, i) => Float64Array.from({ length: m + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j - 1] + near(A[i - 1], B[j - 1]), D[i - 1][j] + 1, D[i][j - 1] + 1);
  const hit = Array(n).fill(null); let i = n, j = m, matched = 0;
  while (i && j) { if (D[i][j] === D[i - 1][j - 1] + near(A[i - 1], B[j - 1])) { i--; j--; if (near(A[i], B[j]) < 1) { hit[i] = heard[j]; matched++; } } else if (D[i][j] === D[i - 1][j] + 1) i--; else j--; }
  const out = want.map((text, k) => ({ text, start: hit[k]?.start ?? null, end: hit[k]?.end ?? null }));
  for (let k = 0; k < n; k++) if (out[k].start === null) { let e = k; while (e < n && out[e].start === null) e++; const a = k ? out[k - 1].end : heard[0]?.start ?? 0, b = e < n ? out[e].start : heard.at(-1)?.end ?? a + 0.3; for (let q = k; q < e; q++) { out[q].start = a + (b - a) * (q - k) / (e - k); out[q].end = a + (b - a) * (q - k + 1) / (e - k); } k = e; }
  return { words: out, matched: matched / Math.max(1, n) };
}
