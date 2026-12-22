// Uploaded recordings: upload → mark ayahs → passage cut at the marks; rights stay closed until documented.
import { TMP } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { buildApp } from '../server/app.js';
import { buildPassageAudio } from '../server/lib/audio.js';
import { createProject } from '../server/lib/production.js';

const app = await buildApp({ logger: false });
const login = await app.inject({ method: 'POST', url: '/api/auth/setup', payload: { email: 'owner@example.com', password: 'long-password-1', code: 'test-setup-code' } });
const cookie = `irs_session=${login.cookies.find((c) => c.name === 'irs_session').value}`;
const call = (method, url, payload, headers = {}) => app.inject({ method, url, payload, headers: { cookie, ...headers } });
const upload = (body, q = 'reciter=islamsobhi&surah=94') => call('POST', `/api/recordings?${q}`, body, { 'content-type': 'audio/upload' });
// a tone stands in for the recording: 12 s, MP3
const mp3 = path.join(TMP, 'in.mp3');
execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=220:d=12', '-q:a', '5', mp3]);
let src;

test('upload: needs sign-in, a reciter and real audio; leaves no files behind on failure', async () => {
  assert.equal((await app.inject({ method: 'POST', url: '/api/recordings?surah=94', payload: 'x', headers: { 'content-type': 'audio/upload' } })).statusCode, 401);
  assert.equal((await upload(readFileSync(mp3), 'surah=94')).statusCode, 400);
  assert.equal((await upload(Buffer.from('not audio at all'))).statusCode, 400);
  const playlist = `#EXTM3U\n#EXTINF:12,\nfile://${mp3}\n#EXT-X-ENDLIST\n`;
  assert.equal((await upload(Buffer.from(playlist))).statusCode, 400, 'a playlist must not open other files');
  assert.deepEqual(readdirSync(path.join(TMP, 'media/uploads')), []);
  const r = await upload(readFileSync(mp3));
  assert.equal(r.statusCode, 200, r.body);
  src = r.json();
  assert.ok(Math.abs(src.duration_ms - 12000) < 100);
  assert.equal(src.rights.publishable, false);
});

test('ayah marks: ordered, inside the recording, no overlaps', async () => {
  const url = `/api/sources/${encodeURIComponent(src.id)}/ayah-marks`;
  const put = async (from, marks) => (await call('PUT', url, { from, marks })).statusCode;
  assert.equal(await put(5, [{ startMs: 1000, endMs: 900 }]), 400);
  assert.equal(await put(5, [{ startMs: 1000, endMs: 4000 }, { startMs: 3900, endMs: 6000 }]), 400);
  assert.equal(await put(5, [{ startMs: 1000, endMs: 99000 }]), 400);
  assert.equal(await put(8, [{ startMs: 1000, endMs: 3000 }, { startMs: 4000, endMs: 6000 }]), 400, 'surah 94 has 8 ayahs');
  assert.equal(await put(5, [{ startMs: 1000, endMs: 4000 }, { startMs: 4500, endMs: 8000 }]), 200);
  assert.equal(await put(7, [{ startMs: 7000, endMs: 9000 }]), 409, 'overlaps ayah 6');
  const d = (await call('GET', url)).json();
  assert.deepEqual(d.marks.map((m) => m.ayah), [5, 6]);
  assert.equal((await call('GET', d.url)).headers['content-type'], 'audio/flac');
});

test('passage is cut at the marks, with clean joins', async () => {
  const m = await buildPassageAudio({ sourceId: src.id, surah: 94, from: 5, to: 6 });
  assert.deepEqual(m.segments.map((s) => s.durationMs), [3000, 3500]);
  assert.ok(m.segments.every((s) => s.boundaryMethod === 'human-ayah-marks' && s.boundaryStatus === 'verified'));
  assert.deepEqual(m.checks.issues.filter((i) => /click|pop/.test(i.text)), []);
});

test('unmarked ayahs and the wrong surah are refused before rendering', () => {
  const spec = (surah, from, to) => ({ title: 'x', format: 'recitation-arabic-english', spec: { quran: { surah, from, to, sourceId: src.id } } });
  assert.throws(() => createProject(spec(94, 5, 7), 'test'), /94:7 not timed/);
  assert.throws(() => createProject(spec(93, 5, 6), 'test'), /surah 94, not 93/);
  assert.ok(createProject(spec(94, 5, 6), 'test').project.id);
});

test('batches never pick an uploaded recording by themselves, even when it is rights-cleared', async () => {
  const r = await call('PUT', `/api/sources/${encodeURIComponent(src.id)}/rights`, { license_status: 'permission_documented', edit_allowed: 'yes', repost_allowed: 'yes', rights_evidence: 'test evidence' });
  assert.equal(r.json().rights.publishable, true);
  const { planBatch } = await import('../server/lib/batch.js');
  for (const reciterId of [null, 'islamsobhi', 'alafasy']) assert.match((await planBatch({ topic: 'hope', count: 1, reciterId })).sourceId, /^everyayah:/);
});

test.after(() => app.close());
