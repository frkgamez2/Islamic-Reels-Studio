import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { getRef } from '../server/lib/db.js';
import { getAyahs, search, verifyQuote, validateRange, passageAdvice, getBasmala } from '../server/lib/quran.js';
import { tokenizeAyah, findInvalidChars, arabicNumber } from '../server/lib/arabic.js';

test('reference DB is complete and every ayah is cross-verified against an independent copy', () => {
  const db = getRef();
  assert.equal(db.prepare('SELECT COUNT(*) n FROM surahs').get().n, 114);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM ayahs').get().n, 6236);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM ayahs WHERE cross_verified = 1').get().n, 6236);
});

test('ayah text, translation and word tokens come from the DB', () => {
  const [a] = getAyahs(94, 5, 5);
  assert.equal(a.key, '94:5');
  assert.equal(a.words.length, 4);
  assert.match(a.translation, /hardship/i);
  assert.equal(findInvalidChars(a.text).length, 0);
  assert.equal(arabicNumber(5), '٥');
});

test('pause marks attach to the preceding word, never counted as words', () => {
  const words = tokenizeAyah('قَالَ ۖ إِنِّي');
  assert.equal(words.length, 2);
  assert.ok(words[0].pause);
});

test('verifyQuote accepts the exact text and rejects altered Arabic', () => {
  const [a] = getAyahs(94, 6, 6, { transliteration: false });
  assert.equal(verifyQuote(94, 6, 6, a.text).ok, true);
  const ws = a.text.split(' ');
  const altered = [...ws.slice(0, -1), 'عُسْرًا'].join(' ');
  assert.notEqual(altered, a.text);
  const v = verifyQuote(94, 6, 6, altered);
  assert.equal(v.ok, false);
  assert.match(v.reason, /differs/);
});

test('invalid references are rejected instead of guessed', () => {
  assert.throws(() => validateRange(115, 1, 1), /does not exist/);
  assert.throws(() => validateRange(94, 1, 9));
  assert.throws(() => validateRange(94, 5, 3));
});

test('search: by reference, English and Arabic without diacritics', () => {
  assert.equal(search('94:5')[0].key, '94:5');
  assert.ok(search('patient').length > 0);
  assert.ok(search('يسرا').some((a) => a.key === '94:5' || a.key === '94:6'));
});

test('passage advice flags partial surahs for review and recognises complete ones', () => {
  assert.equal(passageAdvice(94, 1, 8)[0].level, 'ok');
  assert.equal(passageAdvice(94, 5, 6)[0].level, 'review');
  assert.equal(getBasmala({}).key, '1:1');
});

test('ayah 1 never shows the Basmala as part of the ayah (except Al-Fatiha); 27:30 keeps it', () => {
  const a = getAyahs(94, 1, 1)[0];
  assert.equal(a.basmalaRemoved, true);
  assert.equal(a.words.length, 4);
  assert.ok(!a.text.includes('ٱلرَّحِيمِ'));
  assert.equal(a.words[0].index, 0);
  assert.equal(getAyahs(95, 1, 1)[0].words.length, 2); // variant spelling بِّسْمِ is handled too
  assert.equal(getAyahs(1, 1, 1)[0].basmalaRemoved, false);
  assert.equal(getAyahs(9, 1, 1)[0].basmalaRemoved, false);
  assert.ok(getAyahs(27, 30, 30)[0].text.includes('بِسْمِ'));
  let n = 0;
  for (let s = 1; s <= 114; s++) if (getAyahs(s, 1, 1)[0].basmalaRemoved) n++;
  assert.equal(n, 112);
});
