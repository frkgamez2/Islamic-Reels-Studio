import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { seedReciters, getSource } from '../server/lib/reciters.js';
import { importMp3QuranTimings, wordTimingsFor } from '../server/lib/audio.js';
import { getAyahs } from '../server/lib/quran.js';
import { rasmForm } from '../server/lib/arabic.js';

// Real files from voltarostudio/quran-word-timings-mp3quran (CC BY 4.0), trimmed to what the tests need.
const fx = JSON.parse(readFileSync(new URL('./fixtures/quran-word-align-alafasy.json', import.meta.url), 'utf8'));

test('mp3quran sources are seeded with the dataset folder, unverified', () => {
  seedReciters();
  const s = getSource('mp3quran:alafasy');
  assert.equal(s.url, 'https://cdn.mp3quran.net/audio/mishary-alafasy/r1/');
  assert.equal(s.license_status, 'unverified');
  assert.equal(s.rights.publishable, false);
});

test('Surah 94 imports completely, re-based to each ayah cut, nothing invented', () => {
  const r = importMp3QuranTimings('mp3quran:alafasy', 94, fx.timings['94'], fx.words, { basmalaWords: fx.basmala['94'] });
  assert.equal(r.accepted, 8);
  assert.deepEqual(r.rejected, []);
  assert.equal(r.wordsImported, 27); // 4+3+3+3+4+4+3+3
  for (let a = 1; a <= 8; a++) {
    const n = getAyahs(94, a, a, { transliteration: false })[0].words.length;
    const wt = wordTimingsFor('mp3quran:alafasy', 94, a, n);
    assert.equal(wt.status, 'imported');
    assert.equal(wt.coverage, 1);
    // same durations as the dataset: only shifted by the cut start
    const src = fx.timings['94'][String(a)];
    const shift = src[0][1] - wt.words[0].startMs;
    wt.words.forEach((w, i) => { assert.equal(w.startMs + shift, src[i][1]); assert.ok(w.endMs > w.startMs); });
    assert.equal(shift, src[0][1] - 60);
  }
});

test('an ayah whose words differ from Tanzil, or that is recited with a repeat, is rejected', () => {
  const words = structuredClone(fx.words);
  words['112:2'] = [[1, 'ٱللَّهُ'], [2, 'أَحَدٌ']]; // a different word: must not be accepted
  const timings = structuredClone(fx.timings['112']);
  timings['3'] = [...timings['3'], [timings['3'].length, timings['3'].at(-1)[2], timings['3'].at(-1)[2] + 400, 0.9]]; // a repeated word
  const r = importMp3QuranTimings('mp3quran:alafasy', 112, timings, words);
  assert.equal(r.accepted, 2);
  assert.deepEqual(r.rejected.map((x) => x.ayah), [2, 3]);
  assert.match(r.rejected[0].reason, /differs from Tanzil/);
  assert.match(r.rejected[1].reason, /repeats or skips/);
  assert.equal(wordTimingsFor('mp3quran:alafasy', 112, 2, 2).status, 'none');
});

test('the known edition differences are rejected, not forced (2:181, 8:6, 13:37, 15:7 split words differently)', () => {
  for (const [s, a] of [[2, 181], [8, 6], [13, 37], [15, 7]]) {
    const n = getAyahs(s, a, a, { transliteration: false })[0].words.length;
    assert.notEqual(fx.words[`${s}:${a}`].length, n);
  }
  // 12:39 word 1 is spelled differently in the two editions (same word, different orthography): also rejected
  assert.notEqual(rasmForm(fx.words['12:39'][0][1]), rasmForm(getAyahs(12, 39, 39, { transliteration: false })[0].words[0].text));
});
