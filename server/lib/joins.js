/**
 * Clicks and pops at verse joins in an assembled passage (passage.wav): each ayah's start and end, where a
 * recording meets the silence between verses. Same method as Shorts-Studio cutcheck.py and YouTube-Production
 * cut-qc.ts (idea from video-use's self-check; creator-intelligence IG-RESEARCH.md). Each join is judged
 * against the same recording a little before and after it, so a strong reciter does not raise false alarms.
 * Read-only: the recitation is never altered; a fault is reported for a person to listen to.
 */
import { readFileSync } from 'node:fs';

const CLICK_RATIO = 3, CLICK_MIN = 0.02, POP_RATIO = 4, POP_MIN = 0.01;

/** 16-bit PCM WAV → mono float samples and the sample rate. */
export function readWavMono(file) {
  const buf = readFileSync(file);
  const fmt = buf.indexOf('fmt ', 12, 'ascii');
  const channels = buf.readUInt16LE(fmt + 10);
  const sr = buf.readUInt32LE(fmt + 12);
  const bits = buf.readUInt16LE(fmt + 22);
  if (bits !== 16) throw new Error(`expected 16-bit PCM, got ${bits}-bit`);
  const data = buf.indexOf('data', fmt, 'ascii');
  const bytes = buf.readUInt32LE(data + 4);
  const n = Math.floor(Math.min(bytes, buf.length - data - 8) / (2 * channels));
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let c = 0; c < channels; c++) s += buf.readInt16LE(data + 8 + (i * channels + c) * 2);
    out[i] = s / channels / 32768;
  }
  return { pcm: out, sr };
}

function blocks(x, from, to, size, f) {
  const out = [];
  for (let i = Math.max(0, from); i + size <= Math.min(x.length, to); i += size) out.push(f(x.subarray(i, i + size)));
  return out;
}
const peak = (a) => a.reduce((m, v) => (v > m ? v : m), 0);
const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / (a.length || 1));
const percentile = (v, p) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * (s.length - 1) + 0.5))] : 0; };

function movingAverage(x, k) {
  const out = new Float64Array(x.length);
  let acc = 0;
  const h = Math.floor(k / 2);
  for (let i = 0; i < x.length + h; i++) {
    if (i < x.length) acc += x[i];
    if (i - k >= 0) acc -= x[i - k];
    if (i - h >= 0 && i - h < x.length) out[i - h] = acc / k;
  }
  return out;
}

/** Faults at the given times (ms): [{ atMs, kind: 'click'|'pop', score }]. */
export function joinFaults(pcm, sr, timesMs) {
  if (pcm.length < sr / 10 || !timesMs.length) return [];
  const d = new Float64Array(pcm.length);
  for (let i = 1; i < pcm.length; i++) d[i] = Math.abs(pcm[i] - pcm[i - 1]);
  const k = Math.max(1, Math.floor(sr * 0.004));
  const lp = movingAverage(movingAverage(pcm, k), k);
  const ms = Math.floor(sr / 1000);
  const out = [];
  for (const t of timesMs) {
    const c = Math.round((t / 1000) * sr);
    if (c < 30 * ms || c > pcm.length - 30 * ms) continue;
    const lo = c - 250 * ms, hi = c + 250 * ms;
    const centre = peak(d.subarray(c - 4 * ms, c + 4 * ms));
    const ref = [...blocks(d, lo, c - 20 * ms, 2 * ms, peak), ...blocks(d, c + 20 * ms, hi, 2 * ms, peak)];
    if (ref.length) {
      const score = centre / (percentile(ref, 95) + 1e-4);
      if (score > CLICK_RATIO && centre > CLICK_MIN) { out.push({ atMs: t, kind: 'click', score: Math.round(score * 10) / 10 }); continue; }
    }
    const lc = rms(lp.subarray(c - 12 * ms, c + 12 * ms));
    const lref = [...blocks(lp, lo, c - 30 * ms, 12 * ms, rms), ...blocks(lp, c + 30 * ms, hi, 12 * ms, rms)];
    if (lref.length) {
      const score = lc / (percentile(lref, 50) + 1e-4);
      if (score > POP_RATIO && lc > POP_MIN) out.push({ atMs: t, kind: 'pop', score: Math.round(score * 10) / 10 });
    }
  }
  return out;
}

/** Review issues for every ayah join of an assembled passage (format of verifySegments' issues). */
export function verseJoinIssues(wavFile, segments) {
  const { pcm, sr } = readWavMono(wavFile);
  const at = segments.flatMap((s) => [s.startMs, s.endMs]);
  const ref = (t) => segments.find((s) => s.startMs === t || s.endMs === t);
  return joinFaults(pcm, sr, at).map((f) => {
    const s = ref(f.atMs);
    const where = s ? `${s.kind === 'basmala' ? 'basmala' : `${s.surah}:${s.ayah}`} ${f.atMs === s.startMs ? 'start' : 'end'}` : `${f.atMs} ms`;
    return { level: 'warn', ref: s ? `${s.surah}:${s.ayah}` : undefined, text: `Audio ${f.kind} at the ${where} (${(f.atMs / 1000).toFixed(2)} s): listen before publishing.` };
  });
}
