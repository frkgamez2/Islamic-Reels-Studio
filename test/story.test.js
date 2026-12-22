// Story reels: what may be rendered, and that nothing is lost between the plan and the screen.
// Placeholder wording only: no religious or historical claims are made in the fixtures.
import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeRenderedProject } from './helpers.js';
import { getDb, setSetting } from '../server/lib/db.js';
import { compose } from '../server/lib/compose.js';
import { createProject, getProject, publishGate, review } from '../server/lib/production.js';
import { platformVariant } from '../server/lib/publishing.js';
import { listHadith } from '../server/lib/accuracy.js';
import { paginate } from '../server/lib/story.js';

const history = (o = {}) => ({ type: 'history', text: 'Placeholder narration for a test.', sources: ['Example Book, vol. 1, p. 2'], ...o });
const quran = { type: 'quran', surah: 94, from: 5, to: 6 };
const make = (blocks, title = 'A test story') => createProject({ title, format: 'story', spec: { style: 'illustrated-night', story: { title, blocks } } }, 'test').project;
const blocked = (blocks, re, title) => assert.throws(() => make(blocks, title), (e) => e.statusCode === 422 && re.test((e.extra?.issues ?? []).map((i) => i.text).join(' ') || e.message));

test('paginate keeps every word and stays within the card size', () => {
  const text = `${'One short sentence here. '.repeat(20)}${'word '.repeat(90)}end.`;
  const pages = paginate(text);
  assert.equal(pages.join(' '), text.replace(/\s+/g, ' ').trim());
  assert.ok(pages.length > 3 && pages.every((p) => p.length <= 190));
});

test('unsafe or unsourced stories are refused before rendering', () => {
  blocked([], /at least one part/);
  blocked([history()], /needs a title/, ' ');
  blocked([history({ sources: [] })], /reliable references/);
  blocked([history({ disputed: true })], /uncertainty/);
  blocked([history({ depictsProphet: true })], /never be depicted/);
  blocked([history({ text: 'The Prophet once said something to them.' })], /verified Quran or Hadith part/);
  blocked([history({ text: '' })], /no text/);
  blocked([{ type: 'dua', adhkarId: 'x' }], /cannot be "dua"/);
  blocked([{ ...quran, to: 99 }], /Invalid ayah range/);
  blocked([history({ text: 'Placeholder words. '.repeat(400) })], /Split it into parts/);
});

test('a hadith needs its verified grading, which is then shown on every card', async () => {
  const h = listHadith({ limit: 1 })[0];
  const block = { type: 'hadith', hadithId: h.id };
  blocked([block], /Verify this hadith/);
  setSetting(`hadith_review:${h.id}`, { status: 'verified', collection: 'Test Collection', number: '1', grade: 'Test grade', source: 'test' });
  const { sceneSpec } = await compose(make([block]));
  const shown = sceneSpec.cards.filter((c) => c.part === 1);
  assert.equal(shown.map((c) => c.body).join(' '), h.english.replace(/\s+/g, ' ').trim());
  assert.ok(shown.every((c) => c.sub === 'Test Collection 1 · Grading: Test grade'));
});

test('timeline: title, then parts in order without overlap; verses come from the verified text', async () => {
  const c = await compose(make([history({ disputed: true, disputedNoted: true }), quran, { type: 'reflection', text: 'A closing placeholder.' }]));
  const s = c.sceneSpec;
  const all = [...s.cards, ...s.segments].sort((a, b) => a.showFrom - b.showFrom);
  assert.deepEqual(all.map((x) => x.id ?? x.label), ['Islamic story', 'Historical account · scholars differ', '94:5', '94:6', 'Reflection']);
  all.slice(1).forEach((x, i) => assert.ok(x.showFrom >= all[i].showTo));
  assert.ok(s.durationMs > all.at(-1).showTo);
  assert.match(s.cards[1].sub, /Example Book/);
  assert.equal(c.recitation, false);
});

test('publishing a story always needs the owner, even with manual approval off; captions carry the sources', async () => {
  const story = { title: 'A test story', blocks: [history(), quran] };
  const id = await fakeRenderedProject();
  getDb().prepare("UPDATE projects SET format='story', spec=? WHERE id=?").run(JSON.stringify({ style: 'illustrated-night', story }), id);
  setSetting('manual_approval', false);
  assert.match(publishGate(getProject(id)).reasons.join(' '), /owner to confirm/);
  review(id, { decision: 'approve' }, 'owner');
  assert.equal(publishGate(getProject(id)).allowed, true);
  for (const pl of ['youtube', 'instagram', 'facebook']) assert.match(platformVariant(getProject(id), pl).caption, /Example Book[\s\S]*Saheeh International/);
});
