import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { assertTimeline, exportTimeline, library, likeness, pathExpr } from '../scripts/nasheed-timeline.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const reel = () => JSON.parse(read('content/studio/nasheed-reviews/madinah-aerial.json'));

test('the nasheed is its own layer; missing or unchecked tracks and Quran recitation are refused', () => {
  const here = library().map((t) => ({ ...t, status: 'downloaded', licenceCheck: 'passed', seconds: 90 }));
  assert.ok(assertTimeline(reel(), here));
  const change = (f, tracks = here) => () => { const t = reel(); f(t.layers); assertTimeline(t, tracks); };
  assert.throws(change((l) => { l[1].track = '04-hidaya'; }, library()), /cannot be used yet: Owner unknown/);
  for (const f of readdirSync(new URL('../content/studio/nasheed-reviews/', import.meta.url)).filter((x) => x !== 'assignments.json')) assert.ok(assertTimeline(JSON.parse(read(`content/studio/nasheed-reviews/${f}`)), here), f);
  assert.throws(change((l) => { l[1].track = 'something-else'; }), /not in the nasheed library/);
  assert.throws(change((l) => { l.push({ id: 'quran', type: 'recitation', at: 0, seconds: 5 }); }), /never played with Quran/);
  assert.throws(change((l) => { l[1].seconds = 30; }), /does not fit/);
});

test('every library track has its source and a written licence, and audio stays out of the public repository', () => {
  const md = read('assets/audio/nasheed-library/LICENSES.md'), ids = library().map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const t of library()) { assert.ok(md.includes(t.id) && md.includes(t.source), t.id); if (t.status === 'downloaded') assert.ok(md.includes(t.sha256) && t.licenceUrl); else assert.ok(t.reason, t.id); }
  assert.match(read('assets/audio/nasheed-library/.gitignore'), /^\*\.mp3$/m);
});

test('the proof tells the right recording from another one, and the camera path is smooth and exact', () => {
  const tone = (f) => Float32Array.from({ length: 9000 }, (_, i) => Math.sin(i * f) + Math.sin(i * f * 1.37)), a = tone(0.05);
  assert.ok(likeness(a, a.map((v) => v * 0.4)) > 0.99); assert.ok(likeness(a, tone(0.083)) < 0.3);
  const at = (t) => new Function('t', 'If', 'lt', `return ${pathExpr([[0, 10], [2, 30], [5, 90]]).replaceAll('if(', 'If(')}`)(t, (c, x, y) => (c ? x : y), (x, y) => x < y);
  assert.equal(at(0), 10); assert.equal(Math.round(at(2)), 30); assert.equal(at(5), 90); assert.ok(Math.abs(at(1.99) - at(2.01)) < 1);
});

test('a nasheed added to a finished reel: the reel itself stays the same, the nasheed is separate and steps back for the voice', async () => {
  const d = mkdtempSync(path.join(tmpdir(), 'nasheed-test-')), run = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
  try {
    const film = path.join(d, 'film.mp4'), song = path.join(d, 'song.mp3'), out = path.join(d, 'out.mp4');
    run('-f', 'lavfi', '-i', 'color=black:s=108x192:r=25:d=16', '-f', 'lavfi', '-i', "aevalsrc='if(lt(t,8),0.4*sin(2*PI*(700+300*sin(5*t))*t),0)':d=16:s=48000", '-c:v', 'libx264', '-c:a', 'aac', film);
    run('-f', 'lavfi', '-i', "aevalsrc='0.2*sin(2*PI*(220+t*3)*t)':d=40:s=48000", song);
    const tracks = [{ id: 's', status: 'downloaded', licenceCheck: 'passed', seconds: 40, file: 'song.mp3', sha256: createHash('sha256').update(readFileSync(song)).digest('hex') }];
    const t = { seconds: 16, layers: [{ id: 'film', type: 'film', file: film, at: 0, seconds: 16, fadeIn: 0, fadeOut: 0 }, { id: 'nasheed', type: 'nasheed', track: 's', at: 0, from: 0, seconds: 16, lufs: -20, duckDb: 6, fadeIn: 0.5, fadeOut: 1 }] };
    const [own, nasheed] = await exportTimeline(t, out, { tracks, folder: d }); assert.ok(own.unchanged > 0.95); assert.ok(nasheed.inItsOwnTrack > 0.9 && nasheed.wrongPlaceForComparison < 0.3);
    const level = (a) => { const b = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(a), '-t', '2', '-i', path.join(d, 'out.layers.mov'), '-map', '0:a:1', '-ac', '1', '-f', 'f32le', '-']), f = new Float32Array(b.buffer, b.byteOffset, b.length >> 2); return 10 * Math.log10(f.reduce((s, v) => s + v * v, 0) / f.length); };
    const back = level(11) - level(4); assert.ok(back > 3 && back < 11, `${back}`);
    await assert.rejects(exportTimeline(t, out, { tracks, folder: d }), /already exists/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
