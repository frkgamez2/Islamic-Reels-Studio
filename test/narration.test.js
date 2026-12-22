// Narration, sound and scenes for story reels, without running the voice engine.
import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spokenText } from '../server/lib/narration.js';
import { speechParts } from '../server/lib/pronounce.js';
import { mixStory } from '../server/lib/soundmix.js';
import { checkStory, planScenes, storyTimeline, toSrt, voicedPhrases } from '../server/lib/story.js';
import { createProject } from '../server/lib/production.js';
import { listHadith } from '../server/lib/accuracy.js';
import { setSetting } from '../server/lib/db.js';
import { CAVE, YUNUS } from './fixtures/stories.js';

const speech = { get: (text) => ({ ms: 60 * text.length, file: 'x.wav' }) };
const energy = (a, from, to) => Math.sqrt(a.slice(from, to).reduce((s, x) => s + x * x, 0) / (to - from));

test('the sample stories pass the accuracy engine', () => {
  for (const s of [YUNUS, CAVE]) assert.notEqual(checkStory(s.spec.story).status, 'fail');
});

test('spoken text says honorifics and drops marks the engine cannot read', () => {
  assert.equal(spokenText('The Prophet ﷺ waited.'), 'The Prophet, peace and blessings be upon him, waited.');
  assert.equal(spokenText('Ayyūb (ʿalayhi as-salām).'), 'Ayyub, peace be upon him.');
});

test('Islamic names use listed pronunciations; everything else stays text', () => {
  assert.deepEqual(speechParts("Musa's staff, by Allah."), [{ ipa: 'mˈuːsɑːz' }, ' staff, by ', { ipa: 'əlˈɑː' }, '.']);
  assert.deepEqual(speechParts('An Alison and a hudson.'), ['An Alison and a hudson.']);
  assert.deepEqual(speechParts('A surah.'), ['A ', { ipa: 'sˈuːɹə' }, '.']);
});

test('the voice reads the title and narration only: never a verse or a hadith', () => {
  const h = listHadith({ limit: 1 })[0];
  setSetting(`hadith_review:${h.id}`, { status: 'verified', collection: 'Test', number: '1', grade: 'Test', source: 'test' });
  const spec = structuredClone(YUNUS.spec);
  spec.story.blocks.push({ type: 'hadith', hadithId: h.id });
  assert.deepEqual(voicedPhrases(spec), ['Prophet Yunus and the great fish', 'Prophet Yunus boarded a laden ship.', 'Lots were drawn, and he was among the losers.', 'Then the fish swallowed him.',
    'He was cast onto the open shore, unwell, and a gourd vine was made to grow over him.', 'Even in the darkest night, hope is never lost.']);
  const t = storyTimeline(spec, speech);
  assert.ok(t.cards.filter((c) => c.part === 5).every((c) => !c.phrases));
});

test('subtitles follow the voice: in order, inside their card, never over a verse', () => {
  const t = storyTimeline(YUNUS.spec, speech);
  let last = 0;
  for (const c of t.cards) for (const p of c.phrases) {
    assert.ok(p.startMs >= last && p.startMs >= c.showFrom && p.endMs <= c.showTo);
    assert.ok(t.segments.every((s) => p.endMs <= s.showFrom || p.startMs >= s.showTo));
    last = p.endMs;
  }
  const srt = toSrt(t);
  assert.match(srt, /^1\n00:00:00,570 --> 00:00:0\d,\d{3}\nProphet Yunus and the great fish\n/);
  assert.match(srt, /\(.+ · 21:88\)/);
});

test('scenes: words choose, verses never cut, looks stay in one family, an own choice wins', () => {
  const plan = (s) => planScenes(s, storyTimeline(s, speech));
  const yunus = plan(YUNUS.spec);
  assert.deepEqual(yunus.map((x) => x.style), ['ocean-dawn', 'night-sky', 'ocean-dawn', 'night-sky']);
  for (const v of storyTimeline(YUNUS.spec, speech).segments) assert.ok(yunus.every((x) => x.from <= v.showFrom || x.from >= v.showTo - 500));
  const cave = plan(CAVE.spec);
  assert.ok(cave.length > 1 && cave.every((x) => x.style.startsWith('illustrated')));
  assert.deepEqual(plan({ ...YUNUS.spec, scenes: 'single' }).map((x) => x.style), ['ocean-dawn']);
  const own = structuredClone(YUNUS.spec);
  own.story.blocks[1].style = 'clouds';
  assert.ok(plan(own).some((x) => x.style === 'clouds'));
});

test('mix: the bed makes room for the voice and verses are completely silent', () => {
  const sr = 8000, tone = (n, a) => Float32Array.from({ length: n }, (_, i) => a * Math.sin(i * 0.3));
  const [L] = mixStory({ durationMs: 20000, sr, bed: tone(sr * 3, 0.3), cues: [9000, 14500], quiet: [[14000, 18000]], clips: [{ startMs: 5000, pcm: tone(sr * 2, 0.2) }] });
  const [bedOnly] = mixStory({ durationMs: 20000, sr, bed: tone(sr * 3, 0.3), clips: [{ startMs: 5000, pcm: new Float32Array(sr * 2) }, { startMs: 30000, pcm: tone(sr, 0.2) }] });
  assert.ok(energy(L, 5.5 * sr, 6.5 * sr) > 5 * energy(L, 3 * sr, 4 * sr), 'voice well above the bed');
  assert.ok(energy(bedOnly, 6 * sr, 6.8 * sr) < 0.6 * energy(bedOnly, 3 * sr, 4 * sr), 'bed dips under the voice');
  assert.ok(energy(L, 16 * sr, 18 * sr) < 1e-3, 'silent under the verse');
  assert.ok(L.every((x) => Math.abs(x) <= 1));
});

test('unknown voices, sounds and scenes are refused', () => {
  const bad = (patch, re) => assert.throws(() => createProject({ ...YUNUS, spec: { ...structuredClone(YUNUS.spec), ...patch } }, 'test'), re);
  bad({ narration: { voice: 'someone_real' } }, /Unknown narration voice/);
  bad({ ambience: 'music' }, /Unknown ambient sound/);
  bad({ story: { ...YUNUS.spec.story, blocks: [{ ...YUNUS.spec.story.blocks[0], style: 'makkah-madinah' }] } }, /Unknown scene/);
});
