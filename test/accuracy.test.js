import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { getDb } from '../server/lib/db.js';
import { checkOriginalText, checkContent } from '../server/lib/accuracy.js';

const levels = (t, kind) => checkOriginalText(t, { kind }).map((i) => i.level);

test('original writing that attributes words to Allah, the Quran or the Prophet ﷺ is blocked', () => {
  for (const t of ['Allah says you will be rich.', 'The Prophet ﷺ said: smile.', 'The Quran says never give up.', 'Narrated by Bukhari: be kind.']) {
    assert.ok(levels(t, 'hook').includes('fail'), t);
  }
});

test('fear-based / manipulative hooks are blocked; rulings go to review; gentle reflections pass', () => {
  assert.ok(levels('Share this or you will be punished!', 'hook').includes('fail'));
  assert.ok(levels('Music is haram for everyone.', 'reflection').some((l) => l === 'review' || l === 'fail'));
  assert.deepEqual(levels('Maybe this is the reminder your heart needed today.', 'hook'), []);
});

test('content blocks: quran verified by reference, unsourced hadith/history fail, depiction fails', () => {
  const r = checkContent([
    { type: 'quran', surah: 94, from: 5, to: 6 },
    { type: 'hadith', text: 'Some saying' },
    { type: 'history', text: 'A story', sources: [] },
    { type: 'history', text: 'A story', sources: ['Ibn Kathir, Qasas'], depictsProphet: true },
    { type: 'scholarly', text: 'x' },
  ], { appDb: getDb() });
  assert.deepEqual(r.results.map((x) => x.status), ['pass', 'fail', 'fail', 'fail', 'fail']);
  assert.equal(r.status, 'fail');
});

test('a quran block with a wrong translation fails', () => {
  const r = checkContent([{ type: 'quran', surah: 94, from: 5, translation: 'With hardship comes nothing.' }], { appDb: getDb() });
  assert.equal(r.status, 'fail');
});

test('library hadith stays in review until a human records collection, number, grading and source', () => {
  const block = [{ type: 'hadith', hadithId: 'nawawi_1' }];
  assert.equal(checkContent(block, { appDb: getDb() }).status, 'review');
  getDb().prepare('INSERT INTO settings (key, value) VALUES (?,?)').run('hadith_review:nawawi_1',
    JSON.stringify({ status: 'verified', collection: 'Sahih al-Bukhari', number: '1', grade: 'Sahih', source: 'printed edition' }));
  assert.equal(checkContent(block, { appDb: getDb() }).status, 'pass');
});

test('reference viral formats are screened when applied to worship or scripture', () => {
  const codes = (t) => checkOriginalText(t, { kind: 'hook' }).filter((i) => i.code === 'format').map((i) => i.level);
  assert.deepEqual(codes('Fact or hype: this verse cures anxiety?'), ['fail']);
  assert.deepEqual(codes('This dua — real or fake?'), ['fail']);
  assert.deepEqual(codes('Stop scrolling and listen to Surah Ar-Rahman.'), ['fail']);
  assert.deepEqual(codes("Don't recite Al-Kahf this Friday unless you know this."), ['review']);
  assert.deepEqual(codes("You're praying it all wrong."), ['review']);
  // the respectful alternatives from the knowledge base pass
  assert.deepEqual(codes('Before you recite Al-Kahf this Friday, know this.'), []);
  assert.deepEqual(codes('Pause for a moment. Breathe. Listen.'), []);
});
