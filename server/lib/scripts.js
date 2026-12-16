// AI Script & Hook Studio.
// - With ANTHROPIC_API_KEY: Claude writes ORIGINAL hooks/reflections/captions (structured JSON).
// - Without a key: a curated offline library of original writing is used.
// In both cases: every line goes through the accuracy engine, and any Quran content is
// resolved from the verified reference DB by reference — model output is never used as scripture.
import { randomUUID } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { aiBackend, chatJson } from './omniroute.js';
import { config } from './config.js';
import { getDb, now, parseJson, audit } from './db.js';
import { checkOriginalText } from './accuracy.js';
import { getAyahs, validateRange } from './quran.js';
import { httpError } from './auth.js';

// Editorial verse suggestions per theme (references only; text always comes from the DB).
// Relevance is an editorial judgement and is shown to the reviewer as such.
export const THEMES = {
  patience: { label: 'Patience (Sabr)', verses: ['94:5-6', '2:153', '2:155-157', '11:115', '39:10'] },
  tawakkul: { label: 'Trusting Allah (Tawakkul)', verses: ['65:3', '9:129', '3:173', '29:69'] },
  forgiveness: { label: 'Forgiveness & Hope', verses: ['39:53', '4:110', '3:135', '71:10'] },
  gratitude: { label: 'Gratitude (Shukr)', verses: ['14:7', '2:152', '93:3-5', '16:18', '55:13', '31:12'] },
  dua: { label: 'Dua', verses: ['2:186', '40:60', '20:25-28', '2:201', '3:8', '7:23', '25:74', '28:24'] },
  hope: { label: 'Hope & Relief', verses: ['12:87', '93:3-5', '94:5-6', '13:28'] },
  remembrance: { label: 'Remembrance (Dhikr)', verses: ['13:28', '2:152'] },
};

// Quranic duas (complete verses) usable for the Daily Dua template.
export const QURANIC_DUAS = [
  { ref: '20:25-28', title: 'The dua of Musa (ʿalayhi as-salām) for ease' },
  { ref: '2:201', title: 'Good in this world and the Hereafter' },
  { ref: '3:8', title: 'Steadfast hearts after guidance' },
  { ref: '7:23', title: 'The dua of Adam and Hawwa for forgiveness' },
  { ref: '25:74', title: 'Comfort of the eyes in family' },
  { ref: '28:24', title: 'In need of whatever good You send' },
  { ref: '14:40', title: 'Establishing prayer' },
];

// Original writing (studio-authored). These are reflections, not quotations.
const LIBRARY = {
  patience: {
    hooks: ['Maybe this is the reminder your heart needed today.', 'When the weight feels too heavy, listen to this.', 'If you are tired of waiting, this is for you.', 'Hardship is not the end of your story.'],
    reflections: ['Ease does not wait at the end of hardship. It walks beside it.', 'Patience is not silence. It is holding on to Allah while the storm passes.', 'What feels like a delay may be a door being prepared for you.'],
  },
  tawakkul: {
    hooks: ['When life feels impossible, remember this.', 'You were never meant to carry everything alone.', 'Before you worry about tomorrow, hear this.'],
    reflections: ['Do your part. Then let your heart rest with the One who never sleeps.', 'Trust is not knowing how it ends. It is knowing Who is in control.', 'Your plans are small next to His mercy.'],
  },
  forgiveness: {
    hooks: ['No matter how far you have gone, listen to this.', 'Think your mistakes are too big? Hear this.', 'One verse for the heart that feels unworthy.'],
    reflections: ['The door of returning is still open. Walk through it today.', 'Your past is not heavier than His mercy.', 'Turning back is never too late while there is breath in you.'],
  },
  gratitude: {
    hooks: ['Before you ask for more, look at what you have.', 'One habit that changes how you see everything.'],
    reflections: ['Gratitude turns what we have into enough.', 'Count the blessings you stopped noticing.'],
  },
  dua: {
    hooks: ['Never underestimate the power of making dua.', 'A short dua to carry with you today.', 'Say this when your heart feels tight.'],
    reflections: ['Ask, even when you do not have the words. He knows what your heart means.', 'Make dua like someone who believes it will be answered.'],
  },
  hope: {
    hooks: ['One verse that can change the way you see your struggles.', 'For the nights that feel too long.'],
    reflections: ['Night always gives way to morning.', 'Hope is not wishful thinking. It is trust that Allah sees you.'],
  },
  remembrance: {
    hooks: ['Restless? Your heart may be looking for this.'],
    reflections: ['A heart that remembers Allah is never truly alone.'],
  },
};

const CTA = ['Save this for the days you need it.', 'Share this with someone who needs it today.', 'Follow for daily Quran reminders.'];
const HASHTAGS = {
  base: ['#Quran', '#Islam', '#IslamicReminder', '#Muslim', '#QuranRecitation'],
  patience: ['#Sabr', '#Patience'], tawakkul: ['#Tawakkul', '#TrustAllah'], forgiveness: ['#Forgiveness', '#Istighfar'],
  gratitude: ['#Gratitude', '#Alhamdulillah'], dua: ['#Dua', '#Supplication'], hope: ['#Hope'], remembrance: ['#Dhikr'],
};

export function parseRef(ref) {
  const m = String(ref).match(/^(\d{1,3}):(\d{1,3})(?:-(\d{1,3}))?$/);
  if (!m) throw httpError(400, `Bad reference "${ref}" (use 94:5 or 94:5-6)`);
  const r = { surah: +m[1], from: +m[2], to: +(m[3] ?? m[2]) };
  validateRange(r.surah, r.from, r.to);
  return r;
}

function resolveVerses(refs) {
  return refs.map((ref) => {
    const r = parseRef(ref);
    const ayahs = getAyahs(r.surah, r.from, r.to);
    return { ref, ...r, arabic: ayahs.map((a) => a.text).join(' '), translation: ayahs.map((a) => a.translation).join(' '), editorial: true };
  });
}

function screen(items, kind) {
  return items.map((text) => {
    const issues = checkOriginalText(text, { kind });
    return { text, kind, status: issues.some((i) => i.level === 'fail') ? 'blocked' : issues.length ? 'review' : 'ok', issues };
  });
}

function offline(topic, count) {
  const lib = LIBRARY[topic] || LIBRARY.hope;
  const pick = (arr) => arr.slice(0, count);
  return {
    hooks: pick(lib.hooks),
    reflections: pick(lib.reflections),
    captions: pick(lib.reflections).map((r) => `${r}\n\n${CTA[0]}`),
    titles: pick(lib.hooks).map((h) => h.replace(/\.$/, '')),
    ctas: CTA,
    series: [`30 days of ${THEMES[topic]?.label ?? topic}`, `${THEMES[topic]?.label ?? topic}: one verse a day`],
  };
}

const SYSTEM = `You write ORIGINAL short-form copy for an Islamic reminders channel (YouTube Shorts, TikTok, Instagram Reels).
Rules — follow strictly:
- Write only original reflections, hooks, captions and titles. Never quote or paraphrase the Quran or hadith, and never attribute words to Allah, the Quran, the Prophet Muhammad ﷺ, companions or scholars.
- Never state religious rulings (halal/haram/obligatory, fatwas) or make promises about rewards or outcomes.
- No fear-based or guilt-based pressure, no "share or else", no clickbait statistics, no exaggeration.
- Tone: sincere, gentle, hopeful, respectful. Plain modern English. Hooks under 14 words. Reflections under 22 words.
- You may suggest Quran verse REFERENCES (surah:ayah or surah:from-to) that relate to the topic; the studio fetches verified text itself. Only suggest references you are confident about.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['hooks', 'reflections', 'captions', 'titles', 'ctas', 'series', 'verse_refs'],
  properties: {
    hooks: { type: 'array', items: { type: 'string' } },
    reflections: { type: 'array', items: { type: 'string' } },
    captions: { type: 'array', items: { type: 'string' } },
    titles: { type: 'array', items: { type: 'string' } },
    ctas: { type: 'array', items: { type: 'string' } },
    series: { type: 'array', items: { type: 'string' } },
    verse_refs: { type: 'array', items: { type: 'string' } },
  },
};

export function aiAvailable() {
  return aiBackend() !== null;
}

async function viaOmniRoute(topic, count, brief) {
  const r = await chatJson({
    tier: 'coding', purpose: 'scripts', system: SYSTEM, schemaHint: SCHEMA, maxTokens: 6000,
    user: `Topic: ${topic}\nGive ${count} options for each list.${brief ? `\nBrief from the owner: ${brief}` : ''}`,
  });
  // keep only the expected string lists, whatever else the model sent
  const out = {};
  for (const k of SCHEMA.required) out[k] = Array.isArray(r.json[k]) ? r.json[k].filter((x) => typeof x === 'string') : [];
  return { raw: out, provider: `omniroute:${r.provider}/${r.model}` };
}

async function viaClaude(topic, count, brief) {
  const client = new Anthropic({ apiKey: config.anthropicKey });
  const res = await client.beta.messages.create({
    model: config.anthropicModel,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: 'user', content: `Topic: ${topic}\nGive ${count} options for each list.${brief ? `\nBrief from the owner: ${brief}` : ''}` }],
  });
  if (res.stop_reason === 'refusal') throw httpError(502, 'The model declined this request');
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return JSON.parse(text);
}

export async function generate({ topic = 'patience', count = 4, brief } = {}, actor) {
  count = Math.max(1, Math.min(10, Number(count) || 4));
  let raw, provider;
  const backend = aiBackend();
  if (backend === 'omniroute') {
    try {
      ({ raw, provider } = await viaOmniRoute(topic, count, brief));
    } catch (e) {
      if (e.status === 401) throw httpError(502, 'OmniRoute rejected the client key (check OMNIROUTE_API_KEY)');
      if (e.status === 429) throw httpError(429, 'Every free model is rate-limited right now — retry shortly');
      throw httpError(502, `OmniRoute error: ${e.message}`);
    }
  } else if (backend === 'anthropic') {
    try {
      raw = await viaClaude(topic, count, brief);
      provider = config.anthropicModel;
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw httpError(502, 'Anthropic API key was rejected');
      if (e instanceof Anthropic.RateLimitError) throw httpError(429, 'Anthropic rate limit — retry shortly');
      if (e instanceof Anthropic.APIError) throw httpError(502, `Anthropic API error ${e.status}: ${e.message}`);
      throw e;
    }
  } else {
    raw = offline(topic, count);
    provider = 'offline-library';
  }
  // verse suggestions: model refs are validated; invalid refs are dropped, text comes from the DB
  const refs = [...new Set([...(raw.verse_refs || []), ...(THEMES[topic]?.verses || [])])];
  const verses = [];
  for (const ref of refs) {
    try {
      verses.push(...resolveVerses([ref]));
    } catch { /* invalid or hallucinated reference: drop */ }
  }
  const result = {
    topic,
    provider,
    hooks: screen(raw.hooks || [], 'hook'),
    reflections: screen(raw.reflections || [], 'reflection'),
    captions: screen(raw.captions || [], 'caption'),
    titles: screen(raw.titles || [], 'title'),
    ctas: screen(raw.ctas || [], 'cta'),
    series: raw.series || [],
    verses: verses.slice(0, 8),
    hashtags: [...HASHTAGS.base, ...(HASHTAGS[topic] || [])],
    note: 'Hooks, reflections and captions are ORIGINAL writing — they are never shown as Quran or hadith. Verse suggestions are editorial; confirm relevance before use.',
  };
  const id = randomUUID();
  getDb().prepare('INSERT INTO scripts (id, kind, topic, content, provider, accuracy, status, created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(id, 'pack', topic, JSON.stringify(result), provider, null, 'draft', now());
  audit(actor, 'scripts.generated', id, { topic, provider });
  return { id, ...result };
}

export function listScripts(limit = 30) {
  return getDb().prepare('SELECT * FROM scripts ORDER BY created_at DESC LIMIT ?').all(limit).map((s) => ({ ...s, content: parseJson(s.content) }));
}

export function captionFor(project, { platform } = {}) {
  const spec = project.spec;
  const a = getAyahs(spec.quran.surah, spec.quran.from, spec.quran.to);
  const surah = `${a[0].key}${a.length > 1 ? '–' + a[a.length - 1].ayah : ''}`;
  const lines = [];
  if (spec.hook?.text) lines.push(spec.hook.text);
  lines.push(`Surah ${project.render?.qc?.attribution?.surahName ?? ''}${surah}`.replace('Surah ', 'Quran '));
  if (project.render?.qc?.attribution?.reciter) lines.push(`Recitation: ${project.render.qc.attribution.reciter} (source: ${project.render.qc.attribution.source})`);
  lines.push(`Translation: ${spec.translation === 'en.yusufali' ? 'Abdullah Yusuf Ali' : 'Saheeh International'}`);
  const topic = spec.topic || 'hope';
  const tags = [...HASHTAGS.base, ...(HASHTAGS[topic] || [])];
  if (platform === 'youtube') tags.unshift('#Shorts');
  return { caption: lines.join('\n'), hashtags: tags.slice(0, platform === 'instagram' ? 12 : 8) };
}

/** Original reflections (studio-authored) for a theme — used by batch production when no AI key is set. */
export function reflectionsFor(topic) {
  return (LIBRARY[topic] || LIBRARY.hope).reflections.slice();
}
