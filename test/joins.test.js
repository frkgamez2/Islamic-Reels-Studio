// Verse-join check: clicks and pops at ayah edges of an assembled passage (server/lib/joins.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { joinFaults, readWavMono, verseJoinIssues } from '../server/lib/joins.js';

const SR = 48000;
const tone = (n, amp = 0.3, f = 220) => Float64Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / SR));

function wav(samples) {
  const buf = Buffer.alloc(44 + samples.length * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples.length * 4, 4); buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(samples.length * 4, 40);
  samples.forEach((v, i) => { const s = Math.round(v * 32767); buf.writeInt16LE(s, 44 + i * 4); buf.writeInt16LE(s, 46 + i * 4); });
  const f = path.join(mkdtempSync(path.join(tmpdir(), 'joins-')), 'p.wav');
  writeFileSync(f, buf);
  return f;
}

// recitation stand-in: 1 s of tone that stops mid-cycle (abrupt) or fades out (clean), then 0.5 s of silence
function passage(fadeOut) {
  const a = tone(SR + 37);
  if (fadeOut) for (let i = 0; i < 0.06 * SR; i++) a[a.length - 1 - i] *= i / (0.06 * SR);
  return Float64Array.from([...a, ...new Float64Array(SR / 2)]);
}

test('an ayah that stops abruptly into the silence clicks; a faded one does not', () => {
  const endMs = ((SR + 37) / SR) * 1000;
  assert.deepEqual(joinFaults(passage(false), SR, [endMs]).map((f) => f.kind), ['click']);
  assert.deepEqual(joinFaults(passage(true), SR, [endMs]), []);
});

test('reads 16-bit stereo WAV as mono and reports issues with the verse reference', () => {
  const samples = passage(false);
  const f = wav(samples);
  const { pcm, sr } = readWavMono(f);
  assert.equal(sr, SR);
  assert.equal(pcm.length, samples.length);
  const endMs = Math.round(((SR + 37) / SR) * 1000);
  const issues = verseJoinIssues(f, [{ kind: 'ayah', surah: 94, ayah: 1, startMs: 40, endMs }]);
  assert.equal(issues.length, 1);
  assert.match(issues[0].text, /click at the 94:1 end/);
  assert.equal(issues[0].level, 'warn');
});
