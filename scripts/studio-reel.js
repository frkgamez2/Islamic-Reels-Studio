// Makes a studio reel from its spec, on this machine, at no cost. Nothing is published.
//   node scripts/studio-reel.js content/studio/the-lamp.json out.mp4            full quality
//   node scripts/studio-reel.js content/studio/the-lamp.json out.mp4 --draft    small, fast draft
//   node scripts/studio-reel.js content/studio/the-lamp.json dir --stills       one picture per shot
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { config } from '../server/lib/config.js';
import { readWavMono } from '../server/lib/joins.js';
import { writeWav } from '../server/lib/narration.js';
import { planStudio } from '../server/lib/studio/plan.js';
import { assertStudioSpec } from '../server/lib/studio/formats.js';
import { mixStudio } from '../server/lib/studio/mix.js';
import { prepareFootage } from '../server/lib/studio/footage.js';
import { musicFile } from '../server/lib/studio/music.js';
import { naturalFile } from '../server/lib/studio/natural.js';
import { recitationFile } from '../server/lib/studio/recitation.js';
import { narratorTake, pcm16k, takeFile } from '../server/lib/studio/voice.js';
import { alignWords, transcribe } from '../server/lib/studio/transcribe.js';
import { applyPlan, checkUntouched, mapTime, pausePlan } from '../server/lib/studio/sheikh.js';
import { mux, renderPicture, renderStills } from '../renderer/cinema/render.js';

const run = promisify(execFile), [specFile, out, ...flags] = process.argv.slice(2), has = (f) => flags.includes(f), opt = (f) => flags[flags.indexOf(f) + 1];
const spec = JSON.parse(readFileSync(specFile, 'utf8')), profile = assertStudioSpec(spec);
const cached = async (file, make) => { if (!existsSync(file)) { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(await make())); } return JSON.parse(readFileSync(file, 'utf8')); };

let take = null, spoken = null; const report = {};
if (spec.narrator) {
  const v = { ...spec.narrator, take: spec.narrator.take || spec.parts.filter((p) => p.text).map((p) => p.text).join(' ') }; take = await narratorTake(v);
  const heard = await cached(takeFile(v).replace(/\.wav$/, '.words.json'), async () => transcribe(await pcm16k(takeFile(v))));
  const { words, matched } = alignWords(v.take, heard); report.wordsRecognised = +matched.toFixed(3); fitToVoice(words, take);
  if (v.pause) { const p = pausePlan(take.pcm, take.sr, { longer: v.pause + 0.02, keep: v.pause, edge: 0.1 }), c = checkUntouched(take.pcm, take.sr, p); if (!c.ok) throw new Error('Shortening the pauses would have touched speech'); take = { sr: take.sr, pcm: applyPlan(take.pcm, take.sr, p) }; for (const w of words) { w.start = mapTime(p, w.start); w.end = mapTime(p, w.end); } report.pausesShortenedBy = +p.removed.toFixed(2); }
  let i = 0;
  spoken = spec.parts.filter((p) => p.text).map((p) => { const n = p.text.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).length, floor = i ? words[i - 1].end + 0.01 : 0, ws = words.slice(i, i += n); return { words: ws, floor }; });
} else if (spec.format === 'sheikh') {
  const r = spec.recording, wav = path.join(config.cacheDir, 'studio', `${path.basename(r.file)}.48k.wav`); mkdirSync(path.dirname(wav), { recursive: true });
  await run('ffmpeg', ['-y', '-v', 'error', ...(r.from !== undefined ? ['-ss', String(r.from), '-to', String(r.to)] : []), '-i', path.resolve(path.dirname(specFile), r.file), '-ac', '1', '-ar', '48000', wav]);
  const raw = readWavMono(wav), plan = pausePlan(raw.pcm, raw.sr), check = checkUntouched(raw.pcm, raw.sr, plan); if (!check.ok) throw new Error('The pause edit would have touched speech; nothing was made.');
  take = { sr: raw.sr, pcm: applyPlan(raw.pcm, raw.sr, plan) }; const w = r.words || (await transcribe(await pcm16k(wav))).map((x) => ({ ...x })); if (!r.words) report.subtitles = 'DRAFT: a person must check them against the recording';
  const ws = w.map((x) => ({ text: x.text, start: mapTime(plan, x.start), end: mapTime(plan, x.end) })); spoken = [{ words: ws }]; report.pauses = { removedSeconds: +plan.removed.toFixed(2), of: +plan.total.toFixed(2), ...check };
}
/** Recognisers count the pause before a word as part of it: move each word onto the voice itself. */
function fitToVoice(words, { pcm, sr }) {
  const h = Math.round(sr * 0.01), e = []; for (let i = 0; i + h <= pcm.length; i += h) { let s = 0; for (let k = i; k < i + h; k++) s += pcm[k] ** 2; e.push(Math.sqrt(s / h)); }
  const top = [...e].sort((a, b) => a - b)[Math.floor(e.length * 0.95)], on = (t) => (e[Math.max(0, Math.min(e.length - 1, Math.round(t * 100)))] || 0) > top * 0.07;
  words.forEach((w, i) => { let a = w.start, b = w.end; while (!on(a) && a < b - 0.08) a += 0.01; while (!on(b) && b > a + 0.08) b -= 0.01; if (b <= a) b = a + 0.1; const next = words[i + 1]?.start ?? pcm.length / sr; while (on(b) && b < next - 0.01 && b < w.end + 0.25) b += 0.01; w.start = a; w.end = b; });
}

const plan = planStudio(spec, spoken, has('--draft') ? { width: 360, height: 640, fps: 12 } : {});
report.seconds = +plan.seconds.toFixed(2); report.shots = plan.film.shots.length; report.averageShot = +(plan.seconds / plan.film.shots.length).toFixed(2); report.credits = plan.credits;
if (spec.plates && !has('--sound')) await prepareFootage(Object.values(spec.plates));
if (has('--stills')) {
  plan.film.width = 540; plan.film.height = 960; const s = plan.film.shots, idx = flags.includes('--only') ? opt('--only').split(',').map(Number) : s.map((_, i) => i), at = opt('--at') && has('--at') ? +opt('--at') : 0.6;
  const r = await renderStills(plan.film, idx.map((i) => s[i].start + at * (s[i].end - s[i].start)), out); console.log(JSON.stringify({ ...report, errors: r.errors.slice(0, 5), starts: s.map((x) => +x.start.toFixed(2)) })); process.exit(0);
}
const pcm = async (file, from, seconds, filter) => { const { stdout } = await run('ffmpeg', ['-v', 'error', '-ss', String(from), '-t', String(seconds), '-i', file, ...(filter ? ['-af', filter] : []), '-ac', '2', '-ar', '48000', '-f', 'f32le', '-'], { encoding: 'buffer', maxBuffer: 1 << 28 }), x = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length)), n = x.length >> 1, L = new Float32Array(n), R = new Float32Array(n); for (let i = 0; i < n; i++) { L[i] = x[2 * i]; R[i] = x[2 * i + 1]; } return [L, R]; };
const music = await Promise.all([...plan.music, ...plan.natural].map(async (m) => ({ ...m, pcm: await pcm(m.sound ? naturalFile(m.sound) : musicFile(m.track), m.from ?? 0, m.until - m.at + 1) })));
// slow: play slower and deeper; far: only the low part, as through rock; echo: the sound rings in a cave
const shape = (d) => ['aresample=48000', d.slow && `asetrate=${Math.round(48000 * d.slow)},aresample=48000`, d.high && `highpass=f=${d.high}`, d.far && `lowpass=f=${d.far},lowpass=f=${d.far}`, d.echo && 'apad=pad_dur=1.6,aecho=0.9:0.8:90|210|390|640:0.42|0.3|0.2|0.12'].filter(Boolean).join(',');
const design = await Promise.all(plan.design.map(async (d) => ({ ...d, pcm: await pcm(naturalFile(d.sound), d.from ?? 0, (d.seconds ?? 6) * (d.slow ?? 1), shape(d)) })));
const voice = plan.cuts.map((c) => { const a = Math.round(c.from * take.sr), b = Math.round(c.to * take.sr), x = take.pcm.slice(a, b), f = 380; for (let i = 0; i < f; i++) { x[i] *= i / f; x[x.length - 1 - i] *= i / f; } return { at: c.at, pcm: x }; });
const recited = [];
for (const r of plan.recited) { // the recording exactly as it is; only the first and last few milliseconds are softened
  const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', await recitationFile(r.id), '-ss', String(r.from), '-t', String(r.to - r.from), '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'], { encoding: 'buffer', maxBuffer: 1 << 28 }), x = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length - stdout.length % 4)), f = 960;
  const power = (a) => { let s = 0, n = 0; for (const v of a) if (Math.abs(v) > 0.003) { s += v * v; n++; } return Math.sqrt(s / Math.max(1, n)); }, gain = voice.length ? power(voice[0].pcm) / power(x) : 1; // one even volume, so it is as loud as the narrator; nothing else changes
  for (let i = 0; i < x.length; i++) x[i] *= gain;
  // the last recitation dies away with its own echo (0.3 s) instead of stopping dead
  const last = r === plan.recited.at(-1) ? 14400 : f; for (let i = 0; i < f; i++) x[i] *= i / f; for (let i = 0; i < last; i++) x[x.length - 1 - i] *= i / last;
  recited.push({ at: r.at, pcm: x });
}
voice.push(...recited);
const wav = `${out}.wav`; writeWav(wav, mixStudio({ seconds: plan.seconds, voice, music, effects: plan.effects, silent: plan.silent, design, sound: { ...profile.sound, ...(spec.sound || {}) } }));
writeFileSync(`${out}.film.json`, JSON.stringify(plan.film)); if (has('--sound')) { console.log(JSON.stringify(report)); process.exit(0); }
const pic = `${out}.picture.mp4`; if (!has('--reuse')) { const r = await renderPicture(plan.film, pic, { pages: +(process.env.STUDIO_PAGES || 3) }); report.errors = r.errors.slice(0, 5); }
await mux(pic, wav, out); console.log(JSON.stringify(report));
