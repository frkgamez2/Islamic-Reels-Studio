import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { config } from '../server/lib/config.js';
import { mp3quranSource, seedReciters, updateRights } from '../server/lib/reciters.js';
import { importMp3QuranFromDataset, importMp3QuranTimings } from '../server/lib/audio.js';
import { compose } from '../server/lib/compose.js';
import { voiceEvidence, checkRealVoice } from '../server/lib/realvoice.js';
import { runQc } from '../server/lib/qc.js';

const fx = JSON.parse(readFileSync(new URL('./fixtures/quran-word-align-alafasy.json', import.meta.url), 'utf8'));
const ID = 'mp3quran:alafasy', SR = 48000;

/** A stand-in "surah" at the real file's length: a stepping test tone, or a voice-like signal (many harmonics, vibrato, breath). */
function standIn(voiceLike) {
  const n = SR * 44, pcm = Buffer.alloc(n * 2);
  let ph = 0, seed = 7;
  for (let i = 0; i < n; i++) {
    const t = i / SR, f = voiceLike ? 150 * (1 + 0.03 * Math.sin(2 * Math.PI * 5.5 * t)) * (1 + 0.2 * Math.sin(t)) : [262, 330, 392][Math.floor(t) % 3];
    ph += (2 * Math.PI * f) / SR;
    seed = (seed * 16807) % 2147483647;
    let x = Math.sin(ph);
    if (voiceLike) { for (let h = 2; h <= 14; h++) x += Math.sin(h * ph) / h ** 0.7; x = x / 3 + 0.05 * (seed / 1073741823 - 1); }
    pcm.writeInt16LE(Math.round(8000 * x), i * 2);
  }
  const dir = path.join(config.mediaDir, 'mp3quran', mp3quranSource(ID).slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 's.pcm'), pcm);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 's16le', '-ar', String(SR), '-ac', '1', '-i', path.join(dir, 's.pcm'), '-b:a', '128k', path.join(dir, '094.mp3')]);
}
const project = (quran = {}, extra = {}) => ({ id: 'p1', format: 'recitation-arabic-english',
  spec: { topic: 'hope', style: 'illustrated-night', quran: { surah: 94, from: 5, to: 6, sourceId: ID, ...quran }, ...extra } });

seedReciters();
importMp3QuranTimings(ID, 94, fx.timings['94'], fx.words, { basmalaWords: fx.basmala['94'] });

test('a test tone is never credited as a recitation, and QC blocks it', async () => {
  standIn(false);
  const p = project();
  const c = await compose(p);
  assert.equal(c.sync.voice.synthetic, true);
  assert.match(c.sceneSpec.header.reciter, /NOT A RECITATION/);
  assert.equal(c.attribution.reciter, null);
  assert.doesNotMatch(JSON.stringify(c.sceneSpec), /Alafasy/);
  const out = path.join(config.storage, 'tone.mp4');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=108x192:d=1', '-i', c.audioFile, '-t', '1', '-c:v', 'libx264', out]);
  const r = { x: 100, y: 500, w: 800, h: 300 };
  const layout = { verses: c.sceneSpec.segments.map((s) => ({ id: s.id, arSize: 90, overflow: false, direction: 'rtl', arRect: r, boxRect: r })), cards: [], footerRect: null, dotsRect: null, trRects: [],
    fontsLoaded: { amiriQuran: true } };
  const qc = await runQc({ project: p, composed: c, renderResult: { layout, errors: [] }, outFile: out });
  assert.equal(qc.checks.find((x) => x.name.startsWith('Real recitation')).status, 'fail');
  assert.equal(qc.publishBlocked, true);
  assert.equal(qc.religiousFail, true);
});

test('a real-sounding recording is a nameless private preview until its rights are recorded', async () => {
  standIn(true);
  // another ayah range: the passage cache is keyed by range
  let c = await compose(project({ from: 1, to: 4 }));
  assert.equal(c.sync.voice.synthetic, false);
  assert.match(c.sceneSpec.header.reciter, /Private preview/);
  assert.equal(c.attribution.reciter, null);
  updateRights(ID, { license_status: 'permission_documented', edit_allowed: 'yes', repost_allowed: 'yes', rights_evidence: 'test letter' }, 'test');
  c = await compose(project({ from: 1, to: 4 }));
  assert.equal(c.sceneSpec.header.reciter, 'Recited by Mishary Rashid Alafasy');
  assert.equal(c.attribution.reciter, 'Mishary Rashid Alafasy');
});

test('one unbroken take: word times still match the recording, and scenes follow the ayahs', async () => {
  const c = await compose(project({ from: 1, to: 3, continuous: true }, { layout: 'bold', scenes: [{ at: 'basmala', style: 'illustrated-night' }, { at: 2, style: 'illustrated-dawn' }] }));
  const src = fx.timings['94'], segs = c.sceneSpec.segments.filter((s) => s.kind === 'ayah');
  const shift = segs[0].wordTimings[0].startMs - src['1'][0][1];
  segs.forEach((s, i) => s.wordTimings.forEach((w, k) => assert.ok(Math.abs(w.startMs - src[String(i + 1)][k][1] - shift) <= 2)));
  assert.equal(c.sceneSpec.scenes.length, 2);
  assert.equal(c.sceneSpec.scenes[1].from, segs[1].startMs - 500);
  await assert.rejects(compose(project({ from: 1, to: 3 }, { scenes: [{ at: 7, style: 'illustrated-dawn' }] })), /No ayah 7/);
});

test('silence is not a recitation either', () => {
  assert.equal(voiceEvidence(new Float64Array(SR), SR).moments, 0);
  const f = path.join(config.storage, 'quiet.wav');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '2', '-c:a', 'pcm_s16le', f]);
  assert.equal(checkRealVoice(f).synthetic, true);
});

test('the published timing files use Windows line endings: the Basmala is still found', async () => {
  const csv = 'reciter,surah,word,start_ms,end_ms,confidence,own_voice\r\n' + [[1, 240, 880], [2, 880, 1760], [3, 1760, 3080], [4, 3080, 6600]].map((w) => `alafasy,94,${w.join(',')},0.9,1`).join('\r\n') + '\r\n';
  const body = (u) => (u.endsWith('.csv') ? csv : JSON.stringify(u.includes('hafs') ? fx.words : fx.timings['94']));
  await importMp3QuranFromDataset(ID, 94, { fetchImpl: async (u) => ({ ok: true, text: async () => body(u) }) });
  const { getDb } = await import('../server/lib/db.js');
  assert.ok(getDb().prepare("SELECT 1 FROM timings WHERE source_id=? AND surah=94 AND level='basmala'").get(ID));
});
