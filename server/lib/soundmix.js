// Sound for story reels: narration, an original ambient bed that makes room for the voice, and soft air at scene
// changes. No music. While a verse is on screen everything is silent.
const db = (x) => 10 ** (x / 20);
const rms = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / Math.max(1, a.length));
const BED_UNDER_VOICE_DB = -24, BED_IN_GAPS_DB = -16, CUE_DB = -17;

/**
 * @param {object} o clips [{ startMs, pcm }] (mono), bed (mono pcm, any length) | null, cues [ms], quiet [[fromMs, toMs]]
 * @returns {Float32Array[]} stereo
 */
export function mixStory({ durationMs, clips = [], bed = null, cues = [], quiet = [], sr = 48000 }) {
  const n = Math.round((durationMs / 1000) * sr);
  const at = (ms) => Math.round((ms / 1000) * sr);
  const L = new Float32Array(n), R = new Float32Array(n), speaking = new Uint8Array(n);
  for (const c of clips) {
    const s = at(c.startMs);
    for (let i = 0; i < c.pcm.length && s + i < n; i++) { L[s + i] += c.pcm[i]; R[s + i] += c.pcm[i]; }
    speaking.fill(1, Math.max(0, s - at(120)), Math.min(n, s + c.pcm.length + at(120)));
  }
  const voiceLevel = clips.length ? clips.reduce((s, c) => s + rms(c.pcm), 0) / clips.length : 0.12;
  const hush = new Uint8Array(n);
  for (const [a, b] of quiet) hush.fill(1, Math.max(0, at(a)), Math.min(n, at(b)));
  if (bed?.length) {
    const unit = voiceLevel / (rms(bed) || 1);
    const under = unit * db(BED_UNDER_VOICE_DB), open = unit * db(BED_IN_GAPS_DB);
    const k = 1 - Math.exp(-1 / (0.28 * sr)); // smooth level changes, about 0.3 s
    const shift = Math.floor(bed.length * 0.37); // the same sound, elsewhere in time, on the other side: width without phase tricks
    let g = 0;
    for (let i = 0; i < n; i++) {
      const left = Math.min(1, i / (1.5 * sr), (n - i) / (1.8 * sr));
      g += ((hush[i] ? 0 : speaking[i] ? under : open) - g) * k;
      L[i] += bed[i % bed.length] * g * left;
      R[i] += bed[(i + shift) % bed.length] * g * left;
    }
  }
  // a breath of filtered noise that swells into each scene change
  for (const cue of cues) {
    const len = at(1500), s = at(cue) - at(700);
    let seed = 7 + Math.round(cue), l1 = 0, l2 = 0, r1 = 0, r2 = 0;
    const noise = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x3fffffff - 1; };
    const peak = voiceLevel * db(CUE_DB) * 14; // the filter below takes most of the noise's level away
    for (let i = 0; i < len; i++) {
      const env = Math.sin((Math.PI * i) / len) ** 2, a = 0.012 + 0.05 * env;
      l1 += (noise() - l1) * a; l2 += (l1 - l2) * a; r1 += (noise() - r1) * a; r2 += (r1 - r2) * a;
      const j = s + i;
      if (j < 0 || j >= n || hush[j]) continue;
      L[j] += l2 * env * peak; R[j] += r2 * env * peak;
    }
  }
  return [L, R];
}
