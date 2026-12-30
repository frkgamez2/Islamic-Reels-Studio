/**
 * Is a "recitation" file really a voice? A test tone or other steady synthetic signal must never pass as Quran recitation.
 * A tone puts nearly all of each moment's energy into one steady frequency; a human voice spreads it over many
 * harmonics, breath and consonants. This only catches stand-in audio: it does not identify who is reciting,
 * so a pass is never proof of the reciter (that needs the recording's own evidence and permission).
 */
import { readWavMono } from './joins.js';

const N = 4096;
const window_ = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));

/** Power spectrum of N samples (radix-2, in place). */
function power(x) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0, j = 0; i < N; i++) {
    re[j] = x[i] * window_[i];
    let m = N >> 1;
    while (m >= 1 && j & m) { j ^= m; m >>= 1; }
    j |= m;
  }
  for (let len = 2; len <= N; len <<= 1) {
    const a = (-2 * Math.PI) / len, half = len >> 1;
    for (let k = 0; k < half; k++) {
      const wr = Math.cos(a * k), wi = Math.sin(a * k);
      for (let i = k; i < N; i += len) {
        const q = i + half, tr = re[q] * wr - im[q] * wi, ti = re[q] * wi + im[q] * wr;
        re[q] = re[i] - tr; im[q] = im[i] - ti; re[i] += tr; im[i] += ti;
      }
    }
  }
  return re.subarray(0, N / 2).map((v, i) => v * v + im[i] * im[i]);
}

/** Shares are medians over the audible moments: energy in the strongest partial, and energy outside the four strongest. */
export function voiceEvidence(pcm, sr) {
  const lens = [];
  const step = Math.max(N, Math.floor((pcm.length - N) / 160));
  for (let i = 0; i + N <= pcm.length; i += step) {
    const f = pcm.subarray(i, i + N);
    let e = 0;
    for (const v of f) e += v * v;
    if (Math.sqrt(e / N) < 0.008) continue; // silence between words
    const p = power(f);
    const total = p.reduce((s, v) => s + v, 0) || 1;
    const shares = [];
    for (let k = 0; k < 4; k++) {
      let b = 0;
      for (let j = 1; j < p.length; j++) if (p[j] > p[b]) b = j;
      let s = 0;
      for (let j = Math.max(0, b - 3); j <= Math.min(p.length - 1, b + 3); j++) { s += p[j]; p[j] = 0; }
      shares.push(s / total);
    }
    lens.push({ top: shares[0], rest: 1 - shares.reduce((s, v) => s + v, 0) });
  }
  const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
  return { moments: lens.length, topShare: +median(lens.map((l) => l.top)).toFixed(3), restShare: +median(lens.map((l) => l.rest)).toFixed(4), sampleRate: sr };
}

/** { synthetic, reason, evidence } for an assembled passage. */
export function checkRealVoice(wavFile) {
  const { pcm, sr } = readWavMono(wavFile);
  const evidence = voiceEvidence(pcm, sr);
  const silent = evidence.moments < 3;
  const synthetic = silent || evidence.topShare > 0.9 || evidence.restShare < 0.004;
  return { synthetic, evidence, reason: silent ? 'The recording is silent.' : synthetic ? 'The audio is a steady tone or synthetic signal, not a human voice.' : null };
}
