// Sheikh clips: one continuous passage of an authorised talk. The only edit allowed is making long silences shorter.
// Words are never removed, reordered or joined from different places, so the meaning cannot change.
const HOP = 0.01;

/** Loudness per 10 ms and the level below which the recording is silence (set from its own noise and speech). */
function envelope(pcm, sr) {
  const h = Math.round(sr * HOP), e = new Float32Array(Math.floor(pcm.length / h));
  for (let i = 0; i < e.length; i++) { let s = 0; for (let k = i * h; k < (i + 1) * h; k++) s += pcm[k] * pcm[k]; e[i] = Math.sqrt(s / h); }
  const q = [...e].sort((a, b) => a - b), noise = q[Math.floor(q.length * 0.05)], speech = q[Math.floor(q.length * 0.9)];
  return { e, gate: Math.max(noise * 2.5, speech * 0.045) };
}

/**
 * Where to shorten silences. Returns kept spans [{ from, to }] in seconds of the original, in order.
 * keep: length a long pause is cut down to. The 120 ms next to speech is always left alone, so no breath or consonant is clipped.
 */
export function pausePlan(pcm, sr, { longer = 0.65, keep = 0.4, edge = 0.12 } = {}) {
  const { e, gate } = envelope(pcm, sr), spans = [], total = pcm.length / sr; let i = 0, at = 0;
  while (i < e.length) {
    if (e[i] >= gate) { i++; continue; }
    let j = i; while (j < e.length && e[j] < gate) j++;
    const a = i * HOP, b = Math.min(total, j * HOP), len = b - a, first = i === 0, last = j >= e.length;
    if (first || last ? len > edge * 2 : len > longer) {
      const half = Math.max(edge, keep / 2), cutA = first ? 0 : a + half, cutB = last ? total : b - half;
      if (cutB > cutA) { if (cutA > at) spans.push({ from: at, to: cutA }); at = cutB; }
    }
    i = j;
  }
  if (at < total) spans.push({ from: at, to: total });
  return { spans, gate, removed: total - spans.reduce((s, x) => s + x.to - x.from, 0), total };
}

/** Proof for the reviewer: nothing louder than silence was cut, and the order is untouched. */
export function checkUntouched(pcm, sr, plan) {
  const { e } = envelope(pcm, sr); let at = 0, order = true, spoken = 0;
  const gap = (a, b) => { for (let i = Math.ceil(a / HOP); i < Math.floor(b / HOP); i++) if (e[i] >= plan.gate) spoken++; };
  for (const s of plan.spans) { if (s.from < at - 1e-6) order = false; gap(at, s.from); at = s.to; } gap(at, plan.total);
  return { ok: order && spoken === 0, order, spokenFramesRemoved: spoken };
}

export function applyPlan(pcm, sr, plan) {
  const f = Math.round(sr * 0.006), out = new Float32Array(plan.spans.reduce((n, s) => n + Math.round(s.to * sr) - Math.round(s.from * sr), 0)); let o = 0;
  for (const s of plan.spans) { const a = Math.round(s.from * sr), n = Math.round(s.to * sr) - a; for (let i = 0; i < n; i++) out[o + i] = (pcm[a + i] ?? 0) * Math.min(1, i / f, (n - i) / f); o += n; }
  return out;
}

/** A moment of the original recording → the same moment of the shortened clip. */
export function mapTime(plan, t) { let o = 0; for (const s of plan.spans) { if (t < s.from) return o; if (t <= s.to) return o + t - s.from; o += s.to - s.from; } return o; }
