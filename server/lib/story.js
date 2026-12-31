// Story reels: turns the parts planned on the Islamic Stories page into timed cards and verified verses.
// It writes and shortens nothing: long parts continue on the next card, and every part names its source on screen.
import { checkBlock, checkOriginalText } from './accuracy.js';
import { getDb } from './db.js';
import { getAyahs, getEdition, getSurah } from './quran.js';
import { readMs, verseSegment } from './compose.js';
import { httpError } from './auth.js';
import { assertNarration } from './narration.js';
import { VISUAL_STYLES, getStyle } from './visuals.js';

export const STORY_TYPES = ['history', 'quran', 'hadith', 'scholarly', 'reflection'];
export const MAX_STORY_MS = 180_000;
const CARD_CHARS = 190, GAP_MS = 250;
const VOICED = new Set(['history', 'scholarly', 'reflection']); // never the Quran or a hadith
const SENTENCE = /(?<=[.!?]["”’)]?) /;
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Split a text into cards at sentence ends (or at a pause, then between words, when one sentence is too long). Loses nothing. */
export function paginate(text, max = CARD_CHARS) {
  const pages = [];
  let cur = '';
  const push = (piece) => {
    if (cur && cur.length + 1 + piece.length > max) { pages.push(cur); cur = ''; }
    cur = cur ? `${cur} ${piece}` : piece;
  };
  for (const s of clean(text).split(SENTENCE)) {
    if (s.length <= max) push(s);
    else for (const c of s.split(/(?<=[,;:—]) /)) if (c.length <= max) push(c); else for (const w of c.split(' ')) push(w);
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
    if (r.type === 'hadith' && r.issues.some((i) => i.code === 'hadith-unverified'))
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

/** The phrases a voice reads in this story. */
export const voicedPhrases = (spec) => storyTimeline(spec).cards.flatMap((c) => (c.voiced ? c.body.split(SENTENCE) : []));

/**
 * Timed cards and verse segments. Without `speech` they are paced by reading time; with it (phrase → { ms }) each
 * voiced card lasts exactly as long as its narration, and its phrases carry the times the subtitles follow.
 */
export function storyTimeline(spec, speech = null) {
  const timed = (body, from, fallback) => {
    if (!speech) return { ms: fallback };
    let t = from + 450;
    const phrases = body.split(SENTENCE).map((text) => {
      const p = { text, startMs: t, endMs: t + speech.get(text).ms };
      t = p.endMs + 340;
      return p;
    });
    return { ms: Math.max(2400, t - 340 + 650 - from), phrases };
  };
  const { story } = spec;
  const translation = spec.translation || 'en.sahih';
  const cards = [], segments = [];
  let t = 120;
  const { ms: titleMs, phrases: titlePhrases } = timed(clean(story.title), t, Math.max(3200, readMs(story.title, 150)));
  cards.push({ kind: 'hook', part: 0, voiced: true, ...(titlePhrases ? { phrases: titlePhrases } : {}), label: 'Islamic story', body: clean(story.title), sub: null, showFrom: t, fadeInMs: 280, showTo: t + titleMs });
  t += titleMs + GAP_MS;
  const headerFrom = t;
  story.blocks.forEach((b, i) => {
    if (b.type === 'quran') {
      const surahName = getSurah(Number(b.surah)).name_en;
      for (const a of verses(b, translation)) {
        const d = Math.max(5200, readMs(a.translation, 120) + a.words.length * 250);
        segments.push({ ...verseSegment(a, { surahName }), part: i + 1, startMs: t, endMs: t + d, showFrom: t, showTo: t + d });
        t += d + GAP_MS;
      }
      return;
    }
    const p = storyPart(b);
    const voiced = VOICED.has(b.type);
    for (const body of paginate(p.text)) {
      const { ms: d, phrases } = voiced ? timed(body, t, readMs(body, 150)) : { ms: readMs(body, 150) };
      cards.push({ kind: 'story', part: i + 1, voiced, ...(phrases ? { phrases } : {}), label: p.label, body, sub: p.source, showFrom: t, showTo: t + d });
      t += d + GAP_MS;
    }
  });
  return { cards, segments, headerFrom, durationMs: t + 700, ayahs: segments.length ? storyAyahs(spec) : [], edition: segments.length ? getEdition(translation) : null };
}

/** Refuse a story before rendering, with the reason for each part. */
export function assertStory(spec) {
  const r = checkStory(spec.story);
  if (r.status === 'fail') throw httpError(422, 'The story was blocked by the accuracy engine', { issues: r.issues.filter((i) => i.level === 'fail') });
  assertNarration(spec.narration);
  if (spec.ambience && !AMBIENCES.includes(spec.ambience)) throw httpError(400, 'Unknown ambient sound');
  for (const id of spec.story.blocks.map((b) => b.style).filter(Boolean)) if (!getStyle(id) || getStyle(id).kind === 'video') throw httpError(400, 'Unknown scene for a story part');
  const { durationMs } = storyTimeline(spec);
  if (durationMs > MAX_STORY_MS) throw httpError(422, `This story needs ${Math.round(durationMs / 1000)} s to read. Split it into parts of up to ${MAX_STORY_MS / 1000} s.`);
  return r.issues;
}

export const AMBIENCES = ['none', 'rain', 'ocean', 'wind'];
const MAX_SCENES = 4, MIN_SCENE_MS = 4000;
// Landscapes only, chosen by what a card talks about. They set a mood: they never claim to show the real place.
const SCENE_WORDS = [
  [/\b(rain|storm|tears?|wept|weep|grief|sorrow)\b/i, ['rain-window', 'illustrated-dusk']],
  [/\b(sea|seas|ocean|ship|boat|waves?|whale|shore)\b/i, ['ocean-dawn', 'illustrated-dawn']],
  [/\b(desert|caravans?|camels?|sands?|journey(ed)?|travell?(ed|ing|ers?)?)\b/i, ['desert-dawn', 'illustrated-ember']],
  [/\b(mountains?|cave|hills?|valleys?)\b/i, ['mountain-valley', 'illustrated-dawn']],
  [/\b(nights?|stars?|moon|dark(ness|est)?|swallowed|depths)\b/i, ['night-sky', 'illustrated-night']],
  [/\b(springs?|wells?|rivers?|water)\b/i, ['waterfall', 'illustrated-dawn']],
  [/\b(trees?|gardens?|palms?|forest)\b/i, ['misty-forest', 'illustrated-dawn']],
  [/\b(sun|morning|dawn|sunrise|hopes?|relief|ease)\b/i, ['clouds', 'illustrated-dawn']],
];

/**
 * Which look is on screen when: [{ style, from }], the first from 0. A part's own choice wins; in 'auto' the words
 * choose, then the next unused look. A verse never triggers a change by itself, so nothing cuts across it.
 */
export function planScenes(spec, { cards, segments }) {
  const base = spec.style || 'night-sky';
  const family = getStyle(base).kind === 'illustrated' ? 1 : 0; // photographs and illustrations are never mixed automatically
  const pool = VISUAL_STYLES.filter((s) => (family ? s.kind === 'illustrated' : !s.kind)).map((s) => s.id);
  const scenes = [{ style: base, from: 0 }];
  let part = 0;
  // narrated cards can change scene on the phrase that calls for it
  const beats = [...cards.flatMap((c) => (c.phrases ?? [{ text: c.body, startMs: c.showFrom }]).map((p, i) => ({ part: c.part, body: p.text, showFrom: i ? p.startMs : c.showFrom }))), ...segments];
  for (const x of beats.sort((a, b) => a.showFrom - b.showFrom)) {
    if (!x.part) continue;
    const cur = scenes.at(-1).style, used = new Set(scenes.map((s) => s.style)), own = spec.story.blocks[x.part - 1].style;
    let want = own || cur;
    if (!own && spec.scenes === 'auto' && x.body) {
      const hit = SCENE_WORDS.find(([re]) => re.test(x.body))?.[1][family];
      want = hit ?? (x.part !== part && part ? pool.find((id) => !used.has(id)) : null) ?? cur;
    }
    if (want !== cur && (own || x.showFrom - scenes.at(-1).from >= MIN_SCENE_MS) && (own || used.has(want) || used.size < MAX_SCENES)) scenes.push({ style: want, from: Math.max(0, x.showFrom - 500) });
    part = x.part;
  }
  return scenes;
}

/** Subtitle file (SRT): narration phrase by phrase, other cards and verses for as long as they are shown. */
export function toSrt({ cards, segments }) {
  const ts = (ms) => new Date(ms).toISOString().slice(11, 23).replace('.', ',');
  const rows = [...cards.flatMap((c) => c.phrases ?? [{ text: c.sub && !c.voiced ? `${c.body}\n${c.sub}` : c.body, startMs: c.showFrom, endMs: c.showTo }]),
    ...segments.map((s) => ({ text: `${s.translation}\n(${s.refLabel})`, startMs: s.showFrom, endMs: s.showTo }))].sort((a, b) => a.startMs - b.startMs);
  return rows.map((r, i) => `${i + 1}\n${ts(r.startMs)} --> ${ts(r.endMs)}\n${r.text}\n`).join('\n');
}
