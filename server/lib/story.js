// Story reels: turns the parts planned on the Islamic Stories page into timed cards and verified verses.
// It writes and shortens nothing: long parts continue on the next card, and every part names its source on screen.
import { checkBlock, checkOriginalText } from './accuracy.js';
import { getDb } from './db.js';
import { getAyahs, getEdition, getSurah } from './quran.js';
import { readMs, verseSegment } from './compose.js';
import { httpError } from './auth.js';

export const STORY_TYPES = ['history', 'quran', 'hadith', 'scholarly', 'reflection'];
export const MAX_STORY_MS = 180_000;
const CARD_CHARS = 190, GAP_MS = 250;
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Split a text into cards at sentence ends (or between words when one sentence is too long). Loses nothing. */
export function paginate(text, max = CARD_CHARS) {
  const pages = [];
  let cur = '';
  const push = (piece) => {
    if (cur && cur.length + 1 + piece.length > max) { pages.push(cur); cur = ''; }
    cur = cur ? `${cur} ${piece}` : piece;
  };
  for (const s of clean(text).split(/(?<=[.!?]["”’)]?) /)) {
    if (s.length <= max) push(s);
    else for (const w of s.split(' ')) push(w);
  }
  if (cur) pages.push(cur);
  return pages;
}

/** Accuracy results per part. Stricter than planning: a hadith must already be verified, because its grading is shown. */
export function checkStory(story) {
  const title = clean(story?.title);
  const blocks = Array.isArray(story?.blocks) ? story.blocks : [];
  const titleIssues = title ? checkOriginalText(title, { kind: 'title' }) : [{ level: 'fail', code: 'no-title', text: 'The story needs a title.' }];
  if (title.length > 90) titleIssues.push({ level: 'fail', code: 'long-title', text: 'Keep the title under 90 characters.' });
  const results = blocks.map((b) => {
    if (!STORY_TYPES.includes(b?.type)) return { type: b?.type, status: 'fail', issues: [{ level: 'fail', code: 'story-type', text: `A story part cannot be "${b?.type}".` }] };
    const r = checkBlock(b, { appDb: getDb() });
    if (r.type === 'hadith' && r.status === 'review')
      r.issues = [{ level: 'fail', code: 'hadith-unverified', text: 'Verify this hadith in the Hadith Library first: its collection, number and grading are shown on screen.' }];
    if (!['quran', 'hadith'].includes(b.type) && !clean(b.text)) r.issues.push({ level: 'fail', code: 'empty', text: 'This part has no text.' });
    r.status = r.issues.some((i) => i.level === 'fail') ? 'fail' : r.issues.length ? 'review' : 'pass';
    return r;
  });
  const issues = [...titleIssues, ...(blocks.length ? [] : [{ level: 'fail', code: 'empty', text: 'Add at least one part.' }]),
    ...results.flatMap((r, i) => r.issues.map((x) => ({ ...x, part: i + 1, text: `Part ${i + 1}: ${x.text}` })))];
  return { status: issues.some((i) => i.level === 'fail') ? 'fail' : issues.length ? 'review' : 'pass', titleIssues, results, issues };
}

const verses = (b, translation) => getAyahs(Number(b.surah), Number(b.from), Number(b.to ?? b.from), { translation, transliteration: false });
export const storyAyahs = (spec) => spec.story.blocks.filter((b) => b.type === 'quran').flatMap((b) => verses(b, spec.translation || 'en.sahih'));
export const storyRefs = (story) => story.blocks.filter((b) => b.type === 'quran').map((b) => `${b.surah}:${b.from}${Number(b.to ?? b.from) > Number(b.from) ? '–' + b.to : ''}`);

/** The words, label and source line of a non-Quran part, exactly as they must appear. */
export function storyPart(b) {
  if (b.type === 'hadith') {
    const { resolved } = checkBlock(b, { appDb: getDb() });
    const v = resolved?.review;
    return { text: clean(resolved?.english), label: 'Hadith', source: v ? `${v.collection} ${v.number} · Grading: ${v.grade}` : null };
  }
  if (b.type === 'scholarly') return { text: clean(b.text), label: 'Scholarly explanation', source: `${clean(b.attribution)} · ${clean(b.source)}` };
  if (b.type === 'history') return { text: clean(b.text), label: b.disputed ? 'Historical account · scholars differ' : 'Historical account', source: `Source: ${b.sources.map(clean).join('; ')}` };
  return { text: clean(b.text), label: 'Reflection', source: null };
}

/** Source lines for captions, without repeats. */
export const storyCitations = (story) => [...new Set(story.blocks.filter((b) => b.type !== 'quran').map((b) => storyPart(b).source).filter(Boolean))];

/** Timed cards and verse segments, paced by reading time. */
export function storyTimeline(spec) {
  const { story } = spec;
  const translation = spec.translation || 'en.sahih';
  const cards = [], segments = [];
  let t = 120;
  const titleMs = Math.max(3200, readMs(story.title, 150));
  cards.push({ kind: 'hook', part: 0, label: 'Islamic story', body: clean(story.title), sub: null, showFrom: t, fadeInMs: 280, showTo: t + titleMs });
  t += titleMs + GAP_MS;
  const headerFrom = t;
  story.blocks.forEach((b, i) => {
    if (b.type === 'quran') {
      const surahName = getSurah(Number(b.surah)).name_en;
      for (const a of verses(b, translation)) {
        const d = Math.max(5200, readMs(a.translation, 120) + a.words.length * 250);
        segments.push({ ...verseSegment(a, { surahName }), startMs: t, endMs: t + d, showFrom: t, showTo: t + d });
        t += d + GAP_MS;
      }
      return;
    }
    const p = storyPart(b);
    for (const body of paginate(p.text)) {
      const d = readMs(body, 150);
      cards.push({ kind: 'story', part: i + 1, label: p.label, body, sub: p.source, showFrom: t, showTo: t + d });
      t += d + GAP_MS;
    }
  });
  return { cards, segments, headerFrom, durationMs: t + 700, ayahs: segments.length ? storyAyahs(spec) : [], edition: segments.length ? getEdition(translation) : null };
}

/** Refuse a story before rendering, with the reason for each part. */
export function assertStory(spec) {
  const r = checkStory(spec.story);
  if (r.status === 'fail') throw httpError(422, 'The story was blocked by the accuracy engine', { issues: r.issues.filter((i) => i.level === 'fail') });
  const { durationMs } = storyTimeline(spec);
  if (durationMs > MAX_STORY_MS) throw httpError(422, `This story needs ${Math.round(durationMs / 1000)} s to read. Split it into parts of up to ${MAX_STORY_MS / 1000} s.`);
  return r.issues;
}
