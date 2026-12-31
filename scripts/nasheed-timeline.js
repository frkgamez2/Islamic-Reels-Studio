// Exports a reel from an editing timeline in which every nasheed is its own separate layer.
//   node scripts/nasheed-timeline.js content/studio/nasheed-reviews/REEL.json OUT.mp4
// Writes OUT.mp4 (to watch), OUT.layers.mov (the same picture with every audio layer as its own track, for editing apps) and
// OUT.proof.json (every layer compared with its original file inside the finished video). An existing export is never replaced.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), LIB = path.join(ROOT, 'assets', 'audio', 'nasheed-library');
export const library = () => JSON.parse(readFileSync(path.join(LIB, 'library.json'), 'utf8')).tracks;
const fail = (m) => { throw new Error(m); };

/** The rules: one picture, at least one nasheed, each track downloaded and licence-checked, and never a nasheed with Quran. */
export function assertTimeline(t, tracks = library()) {
  const of = (k) => t.layers.filter((l) => l.type === k);
  if (new Set(t.layers.map((l) => l.id)).size !== t.layers.length) fail('Every layer needs its own name.');
  if (t.layers.some((l) => !['picture', 'film', 'nasheed'].includes(l.type))) fail(of('recitation').length ? 'A nasheed is never played with Quran recitation.' : 'Unknown kind of layer.');
  if (of('picture').length + of('film').length !== 1 || !of('nasheed').length) fail('A timeline needs one picture layer and at least one nasheed layer.');
  for (const l of t.layers) if (!(l.seconds > 0) || l.at < 0 || l.at + l.seconds > t.seconds + 0.001 || l.fadeIn + l.fadeOut > l.seconds) fail(`Layer "${l.id}" does not fit in the reel.`);
  for (const l of of('nasheed')) {
    const s = tracks.find((x) => x.id === l.track) || fail(`${l.track} is not in the nasheed library.`);
    if (s.status !== 'downloaded' || !s.licenceCheck.startsWith('passed')) fail(`${l.track} cannot be used yet: ${s.reason || s.licenceCheck}`);
    if (l.from + l.seconds > s.seconds) fail(`${l.track} is too short for this layer.`);
  }
  return true;
}

/** A smooth camera path through [second, x] points, as an ffmpeg expression (Catmull-Rom). */
export function pathExpr(p) {
  const v = p.map(([t, x], i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); });
  return p.slice(0, -1).reduceRight((rest, [t0, x0], i) => {
    const [t1, x1] = p[i + 1], h = t1 - t0, m0 = v[i] * h, m1 = v[i + 1] * h, u = `((t-${t0})/${h})`;
    return `if(lt(t,${t1}),${x0}+${u}*(${m0}+${u}*(${3 * (x1 - x0) - 2 * m0 - m1}+${u}*(${2 * (x0 - x1) + m0 + m1}))),${rest})`;
  }, String(p.at(-1)[1]));
}

/** Compressor ratio that lowers the nasheed by about `d` dB under a normal voice (about 12 dB over the threshold). */
export const duckRatio = (d) => Math.round(120 / Math.max(1, 12 - d)) / 10;
const ff = (a, opt = {}) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { maxBuffer: 1 << 28, ...opt });
const pcm = (file, from, seconds, map = '0:a:0') => { const b = ff(['-ss', String(from), '-t', String(seconds), '-i', file, '-map', map, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-']); return new Float32Array(b.buffer, b.byteOffset, b.length >> 2); };
/** How alike two recordings are (1 = the same), allowing a few milliseconds of encoder delay. */
export function likeness(a, b) {
  let best = 0; const n = Math.min(a.length, b.length) - 1200;
  for (let lag = -600; lag <= 600; lag++) { let s = 0, x = 0, y = 0; for (let i = 600; i < n; i += 3) { const p = a[i], q = b[i + lag]; s += p * q; x += p * p; y += q * q; } best = Math.max(best, s / (Math.sqrt(x * y) || 1)); }
  return best;
}

/** Loudness (LUFS) of a piece of a recording. */
const loudness = (file, from, seconds) => { const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-ss', String(from), '-t', String(seconds), '-i', file, '-vn', '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 }).stderr; return Number(r.slice(r.lastIndexOf('Summary:')).match(/I:\s+(-?[\d.]+)/)?.[1] ?? fail('loudness could not be measured')); };

export async function exportTimeline(t, out, { tracks = library(), folder = LIB } = {}) {
  assertTimeline(t, tracks);
  const base = out.replace(/\.mp4$/, ''), files = [out, `${base}.layers.mov`, `${base}.proof.json`]; for (const f of files) if (existsSync(f)) fail(`${f} already exists; use a new name.`);
  const pic = t.layers.find((l) => l.type !== 'nasheed'), film = pic.type === 'film', sounds = t.layers.filter((l) => l.type === 'nasheed'), dir = mkdtempSync(path.join(tmpdir(), 'timeline-'));
  const cache = path.join(ROOT, 'storage', 'footage', 'clips'), src = film ? path.resolve(ROOT, pic.file) : path.join(cache, path.basename(new URL(pic.file).pathname)); mkdirSync(cache, { recursive: true });
  if (!existsSync(src)) { if (film) fail(`${pic.file} is missing; it is in the private backup.`); const r = await fetch(pic.file); if (!r.ok) fail(`picture: ${r.status}`); writeFileSync(src, Buffer.from(await r.arrayBuffer())); }
  try {
    const stems = sounds.map((l) => {
      const s = tracks.find((x) => x.id === l.track), f = path.join(folder, s.file), w = path.join(dir, `${l.id}.wav`), gain = l.lufs === undefined ? l.volumeDb : l.lufs - loudness(f, l.from, l.seconds);
      if (createHash('sha256').update(readFileSync(f)).digest('hex') !== s.sha256) fail(`${s.file} is not the file that was downloaded.`);
      const duck = film && l.duckDb;
      ff(['-ss', String(l.from), '-t', String(l.seconds), '-i', f, ...(duck ? ['-i', src] : []), '-filter_complex', `[0:a]volume=${gain}dB,afade=t=in:d=${l.fadeIn}:curve=hsin,afade=t=out:st=${l.seconds - l.fadeOut}:d=${l.fadeOut}:curve=hsin,adelay=${Math.round(l.at * 1000)}:all=1,apad=whole_dur=${t.seconds},aresample=48000,aformat=channel_layouts=stereo[n]${duck ? `;[1:a]aresample=48000,aformat=channel_layouts=stereo,highpass=f=200,lowpass=f=4000[v];[n][v]sidechaincompress=threshold=0.03:ratio=${duckRatio(l.duckDb)}:attack=60:release=450:knee=4[o]` : ';[n]anull[o]'}`, '-map', '[o]', '-t', String(t.seconds), '-ar', '48000', '-ac', '2', w]); return w;
    });
    const k = 1920 / 1080, x = film ? '' : pathExpr(pic.frameX), video = path.join(dir, 'picture.mp4'); if (film) { const own = path.join(dir, 'film.wav'); ff(['-i', src, '-map', '0:v', '-c', 'copy', video]); ff(['-i', src, '-vn', '-af', `apad=whole_dur=${t.seconds}`, '-t', String(t.seconds), '-ar', '48000', '-ac', '2', own]); stems.unshift(own); }
    else ff(['-ss', String(pic.from), '-t', String(pic.seconds), '-i', src, '-an', '-vf', `scale=-2:1920:flags=lanczos,format=yuv444p,crop=1080:1920:'${k}*(${x})':0,unsharp=5:5:0.6,eq=contrast=1.05:saturation=1.08,fade=t=in:d=${pic.fadeIn},fade=t=out:st=${pic.seconds - pic.fadeOut}:d=${pic.fadeOut},format=yuv420p`, '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-movflags', '+faststart', video]);
    const inp = stems.flatMap((s) => ['-i', s]), aac = ['-c:a', 'aac', '-b:a', '256k'];
    ff(['-i', video, ...inp, '-filter_complex', `${stems.map((_, i) => `[${i + 1}:a]`).join('')}amix=inputs=${stems.length}:normalize=0,alimiter=limit=0.84:level=0[a]`, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', ...aac, '-movflags', '+faststart', out]);
    ff(['-i', video, ...inp, '-map', '0:v', ...stems.flatMap((_, i) => ['-map', `${i + 1}:a`]), ...[...(film ? [{ id: 'reel sound', track: 'voice and effects' }] : []), ...sounds].flatMap((l, i) => [`-metadata:s:a:${i}`, `handler_name=${l.id}: ${l.track}`]), '-c:v', 'copy', ...aac, files[1]]);
    const proof = sounds.map((l, i) => {
      const f = path.join(folder, tracks.find((s) => s.id === l.track).file), a = l.at + l.fadeIn + 0.5, n = Math.min(6, l.seconds - l.fadeIn - l.fadeOut - 1), from = l.from + l.fadeIn + 0.5, want = pcm(f, from, n), r = (v) => Math.round(v * 1000) / 1000;
      return { layer: l.id, track: l.track, inFinishedVideo: r(likeness(want, pcm(out, a, n))), inItsOwnTrack: r(likeness(want, pcm(files[1], a, n, `0:a:${i + (film ? 1 : 0)}`))), wrongPlaceForComparison: r(likeness(pcm(f, from + 20 + n > tracks.find((s) => s.id === l.track).seconds ? Math.max(0, from - 7) : from + 20, n), pcm(out, a, n))) };
    });
    if (film) proof.unshift({ layer: 'reel sound', unchanged: Math.round(likeness(pcm(src, 1, 6), pcm(files[1], 1, 6)) * 1000) / 1000 });
    writeFileSync(files[2], `${JSON.stringify(proof, null, 1)}\n`); if (proof.some((p) => (p.inItsOwnTrack ?? p.unchanged) < 0.85)) fail('A layer does not match its original file.');
    return proof;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) exportTimeline(JSON.parse(readFileSync(process.argv[2], 'utf8')), process.argv[3]).then((p) => console.log(JSON.stringify(p))).catch((e) => { console.error(e.message); process.exit(1); });
