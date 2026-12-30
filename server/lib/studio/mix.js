// Sound for the studio's cinematic formats: voice first, licensed music that steps back whenever somebody speaks, and a
// few made sounds (wind, a flame, a soft chime). While Quran text is on screen the music is silent.
const db = (x) => 10 ** (x / 20);
const rms = (a) => { let s = 0, n = 0; for (const x of a) if (Math.abs(x) > 1e-4) { s += x * x; n++; } return Math.sqrt(s / Math.max(1, n)); };

export function effect(kind, sr, seconds = 3) {
  const n = Math.round(sr * seconds), x = new Float32Array(n); let seed = 11, a = 0, b = 0; const noise = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x3fffffff - 1; };
  for (let i = 0; i < n; i++) {
    const t = i / sr, env = Math.min(1, t / 0.4, (seconds - t) / 0.6);
    if (kind === 'wind') { const c = 0.05 + 0.025 * Math.sin(t * 1.9) + 0.015 * Math.sin(t * 4.7); // always above zero, or the filter runs away
      a += (noise() - a) * c; b += (a - b) * 0.35; x[i] = b * env * (0.75 + 0.25 * Math.sin(t * 2.7)); }
    else if (kind === 'flame') { const u = t; a += (noise() - a) * 0.12; x[i] = a * (Math.exp(-u * 7) * Math.min(1, u / 0.03) + 0.06 * Math.exp(-u)); }
    else if (kind === 'chime') { x[i] = [[1, 1, 2.2], [2, 0.35, 3.6], [3.01, 0.18, 6]].reduce((s, [m, g, d]) => s + g * Math.sin(2 * Math.PI * 440 * m * t) * Math.exp(-t * d), 0) * Math.min(1, t / 0.006); }
    else if (kind === 'hit') { x[i] = (Math.sin(2 * Math.PI * (42 * t + 3 * (1 - Math.exp(-t * 16)))) * Math.exp(-t * 2.6) + 0.12 * noise() * Math.exp(-t * 30)) * Math.min(1, t / 0.004); }
    else if (kind === 'air') { const e = Math.sin(Math.PI * Math.min(1, t / 1.2)) ** 2; a += (noise() - a) * (0.03 + 0.12 * e); x[i] = a * e; }
    else throw new Error(`unknown effect ${kind}`);
  }
  const p = x.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-6); for (let i = 0; i < n; i++) x[i] /= p; return x;
}

/**
 * voice: [{ at, pcm }]; design: [{ at, seconds, pcm: [L, R], db, in, out, duck, pan }]; music: [{ at, until, pcm: [L, R], gain }]; effects: [{ at, kind, level, seconds }]; silent: [[from, to]] (seconds)
 */
export function mixStudio({ seconds, voice = [], music = [], effects = [], silent = [], design = [], sound, sr = 48000 }) {
  const n = Math.round(seconds * sr), L = new Float32Array(n), R = new Float32Array(n), say = new Uint8Array(n), hush = new Uint8Array(n);
  let level = 0; for (const v of voice) { const s = Math.round(v.at * sr); level += rms(v.pcm) / voice.length; for (let i = 0; i < v.pcm.length && s + i < n; i++) { L[s + i] += v.pcm[i]; R[s + i] += v.pcm[i]; } const h = Math.round(sr * 0.02); let near = -1e9; for (let i = 0; i < v.pcm.length; i += h) { let m = 0; for (let k = i; k < Math.min(v.pcm.length, i + h); k++) m = Math.max(m, Math.abs(v.pcm[k])); if (m > 0.02) near = i; if (i - near < sr * 0.35) say.fill(1, Math.max(0, s + i - Math.round(sr * 0.15)), Math.min(n, s + i + h)); } }
  if (!voice.length) level = 0.12;
  for (const [a, b] of silent) hush.fill(1, Math.max(0, Math.round((a - 0.9) * sr)), Math.min(n, Math.round(b * sr)));
  const pure = new Uint8Array(n); for (const [a, b] of silent) pure.fill(1, Math.max(0, Math.round(a * sr)), Math.min(n, Math.round(b * sr))); // here the music is exactly zero, not just quiet
  const under = db(sound.underSpeechDb ?? -15), open = db(sound.inGapsDb ?? sound.musicOnlyDb ?? -9), alone = !voice.length;
  music.forEach((m, k) => {
    const unit = level / (rms(m.pcm[0]) || 1) * db(m.gain || 0) * (alone ? 1 / open : 1), s = Math.round(m.at * sr), e = Math.min(n, Math.round(m.until * sr)), x = Math.round(sr * (k ? 0.5 : 0.05)), tail = Math.round(sr * 0.9); let g = !k && s <= 0 && !hush[0] ? (say[0] ? under : open) : 0; // a reel opens at full strength, never with a swell
    const down = 1 - Math.exp(-1 / (0.09 * sr)), up = 1 - Math.exp(-1 / (0.5 * sr)), quiet = 1 - Math.exp(-1 / (0.15 * sr));
    for (let i = s; i < e && i - s < m.pcm[0].length; i++) { const want = hush[i] ? 0 : say[i] ? under : open; g = pure[i] ? 0 : g + (want - g) * (hush[i] ? quiet : want < g ? down : up); const edge = Math.min(1, (i - s) / x, (e - i) / tail); L[i] += m.pcm[0][i - s] * unit * g * edge; R[i] += m.pcm[1][i - s] * unit * g * edge; }
  });
  for (const f of effects) { const x = effect(f.kind, sr, f.seconds || 3), s = Math.round(f.at * sr), g = level * db(f.level ?? -12) * 4; for (let i = 0; i < x.length && s + i < n; i++) { if (s + i < 0) continue; L[s + i] += x[i] * g; R[s + i] += x[Math.max(0, i - 30)] * g; } }
  // Sound design: real recordings placed on the picture. db is the loudest moment of the sound against the voice; `duck` is how far it steps back while somebody speaks.
  for (const d of design) {
    const [l, r] = d.pcm, w = Math.round(sr * 0.1), s = Math.round(d.at * sr), len = Math.min(l.length, Math.round((d.seconds ?? l.length / sr) * sr), n - s); let top = 1e-6;
    for (let i = 0; i + w <= l.length; i += w) top = Math.max(top, rms(l.subarray(i, i + w)), rms(r.subarray(i, i + w)));
    const g = level * db(d.db ?? -12) / top, a = Math.max(1, Math.round((d.in ?? 0.01) * sr)), b = Math.max(1, Math.round((d.out ?? 0.15) * sr)), low = db(-(d.duck ?? 0)), p = d.pan ?? 0, k = 1 - Math.exp(-1 / (0.25 * sr)); let q = 1;
    for (let i = 0; i < len; i++) { if (s + i < 0) continue; q += ((say[s + i] ? low : 1) - q) * k; const e = g * q * Math.min(1, i / a, (len - i) / b); L[s + i] += l[i] * e * Math.min(1, 1 - p); R[s + i] += r[i] * e * Math.min(1, 1 + p); }
  }
  return [L, R];
}
