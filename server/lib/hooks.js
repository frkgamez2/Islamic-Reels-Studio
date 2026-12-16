// Elite hook & retention engine.
// Generates ≥10 ORIGINAL hooks across different approaches, scores each on a transparent rubric,
// screens them through the accuracy engine and picks the strongest. Scores are pre-publish
// PREDICTIONS (heuristic, optionally blended with Claude's rating) and are calibrated with the
// owner's real analytics once enough published videos exist. They are never presented as measured.
import { randomUUID } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { getDb, now, parseJson } from './db.js';
import { config } from './config.js';
import { checkOriginalText } from './accuracy.js';
import { getAyahs, getSurah } from './quran.js';
import { aiBackend, chatJson } from './omniroute.js';

export const APPROACHES = ['emotional', 'question', 'struggle', 'curiosity', 'hope', 'reflection', 'passage'];

// Original templates. {s} = surah name. No template quotes or attributes words to Allah/Prophet ﷺ.
const TEMPLATES = {
  patience: {
    emotional: ['Maybe this is the reminder your heart needed today.', 'For the heart that is tired of being strong.'],
    question: ['How long can you hold on? Listen to this.', 'What if this hardship is not the end of your story?'],
    struggle: ['When the weight feels too heavy, listen to this.', 'Waiting for things to get better? This is for you.'],
    curiosity: ['One verse that changes how you see hard times.', 'Listen closely to what comes after the hardship.'],
    hope: ['Hardship never comes alone. Listen.', 'Your relief may be closer than you think.'],
    reflection: ['Pause for a moment. Breathe. Listen.', 'Before you give up, give this one minute.'],
    passage: ['Surah {s} — recited for the heart that is struggling.', 'Listen to Surah {s} when everything feels heavy.'],
  },
  tawakkul: {
    emotional: ['You were never meant to carry everything alone.', 'For the nights you cannot stop worrying.'],
    question: ['Who is taking care of what you cannot control?', 'What would change if you truly let go?'],
    struggle: ['When life feels impossible, remember this.', 'Overthinking about tomorrow? Listen to this first.'],
    curiosity: ['The verse to hold on to when plans fall apart.', 'Listen to this before your next big decision.'],
    hope: ['Your provision is already written. Breathe.', 'What is meant for you will find you.'],
    reflection: ['Do your part. Then listen.', 'Close your eyes and let this settle your heart.'],
    passage: ['Surah {s} — for the heart that needs to trust again.', 'Listen to Surah {s} and let go of the worry.'],
  },
  forgiveness: {
    emotional: ['For the one who thinks they have gone too far.', 'If your past keeps you awake at night, listen.'],
    question: ['Think your mistakes are too big? Listen to this.', 'Is it ever too late to come back?'],
    struggle: ['Ashamed to make dua after what you did? Listen.', 'When guilt makes you feel far away, listen to this.'],
    curiosity: ['One verse for the heart that feels unworthy.', 'Listen to what is said to those who wronged themselves.'],
    hope: ['The door is still open.', 'Your story is not over. Listen.'],
    reflection: ['Take one minute to turn back.', 'Breathe. Listen. Return.'],
    passage: ['Surah {s} — for every heart that wants to return.', 'Listen to Surah {s} tonight.'],
  },
  gratitude: {
    emotional: ['Before you ask for more, look at what you have.', 'For the blessings you stopped noticing.'],
    question: ['When did you last say Alhamdulillah and mean it?', 'What if you already have more than you think?'],
    struggle: ['Feeling like you never have enough? Listen.', 'Comparing your life to others? Listen to this first.'],
    curiosity: ['One habit that changes how you see everything.', 'Listen to what gratitude really unlocks.'],
    hope: ['There is always something to be grateful for.', 'Small blessings are still blessings.'],
    reflection: ['Pause and count three blessings. Then listen.', 'Let this one sink in slowly.'],
    passage: ['Surah {s} — a reminder to be grateful.', 'Listen to Surah {s} with a grateful heart.'],
  },
  dua: {
    emotional: ['Say this when your heart feels tight.', 'For the dua you have been afraid to make.'],
    question: ['Do you make dua like you expect an answer?', 'What would you ask for if you knew you would be heard?'],
    struggle: ['Running out of words in your dua? Learn this.', 'When you do not know what to ask for, ask for this.'],
    curiosity: ['A short dua from the Quran worth memorising today.', 'Learn this dua in under a minute.'],
    hope: ['Never underestimate the power of making dua.', 'Keep asking. Keep hoping.'],
    reflection: ['Say it slowly. Mean every word.', 'Make this your dua today.'],
    passage: ['A dua from Surah {s} to carry with you.', 'From Surah {s}: a dua for every day.'],
  },
  hope: {
    emotional: ['For the nights that feel too long.', 'If you feel forgotten, listen to this.'],
    question: ['What if the answer you are waiting for is on its way?', 'Feeling lost? What if you are being guided back?'],
    struggle: ['When nothing seems to be working, listen.', 'Tired of trying? This is for you.'],
    curiosity: ['One verse that can change the way you see your struggles.', 'Listen until the very end.'],
    hope: ['Morning always comes.', 'Allah sees what you are going through.'],
    reflection: ['Breathe in. Listen. Let it go.', 'Give your heart one quiet minute.'],
    passage: ['Surah {s} — for the heart that needs hope.', 'Listen to Surah {s} when you need relief.'],
  },
};

const EMOTION_WORDS = /\b(heart|tired|heavy|alone|lost|broken|hope|weight|cry|tears|afraid|worry|worrying|ashamed|forgotten|unworthy|struggl\w*|pain|relief|peace|guilt|awake|strong|long)\b/i;
const CURIOSITY_WORDS = /\b(what|why|how|who|this|one verse|listen|until|before|after|what if|secret|closely)\b/i;
const GENERIC = [/^listen to this\.?$/i, /^watch till the end/i, /^you won'?t believe/i, /^must watch/i];
const THEME_WORDS = {
  patience: /\b(patien\w*|hardship|hard|heavy|weight|hold on|wait\w*|struggl\w*|tired|ease|relief|strong)\b/i,
  tawakkul: /\b(trust|rely|worry|control|plans?|provision|tomorrow|carry|let go|decision)\b/i,
  forgiveness: /\b(forgiv\w*|mistakes?|past|return|turn back|too far|guilt|ashamed|door|wronged|unworthy|late)\b/i,
  gratitude: /\b(grate\w*|blessings?|alhamdulillah|enough|thank\w*|have)\b/i,
  dua: /\b(dua|ask|asking|pray\w*|heard|answer|memoris\w*)\b/i,
  hope: /\b(hope|relief|morning|lost|forgotten|guided|answer|struggles?)\b/i,
};

const clamp10 = (x) => Math.max(0, Math.min(10, Math.round(x * 10) / 10));
const words = (s) => s.split(/\s+/).filter(Boolean);
const STOP = new Set('the a an and or of to in for is are was be your you me my it this that with on at from will what who when have has not do does if as by'.split(' '));
const contentWords = (s) => new Set(String(s).toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w)));

/** Learned per-approach performance from the owner's real analytics (null until ≥ 3 videos per approach). */
export function approachCalibration() {
  const rows = getDb().prepare(`SELECT h.approach, AVG(m.retention) ret, AVG(m.views) views, COUNT(DISTINCT p.id) n
    FROM hook_candidates h JOIN publications p ON p.project_id = h.project_id JOIN metrics m ON m.publication_id = p.id
    WHERE h.selected = 1 GROUP BY h.approach`).all();
  const usable = rows.filter((r) => r.n >= 3 && r.ret != null);
  if (usable.length < 2) return null;
  const mean = usable.reduce((s, r) => s + r.ret, 0) / usable.length;
  return Object.fromEntries(usable.map((r) => [r.approach, { delta: (r.ret - mean) * 20, n: r.n, retention: r.ret }]));
}

function previousHooks() {
  return getDb().prepare("SELECT text FROM hook_candidates WHERE selected = 1 ORDER BY id DESC LIMIT 200").all().map((r) => r.text.toLowerCase());
}

/** Transparent scoring rubric — each dimension 0..10. */
export function scoreHook(text, { topic, passageText = '', calibration = null, history = [] } = {}) {
  const w = words(text);
  const n = w.length;
  const lower = text.toLowerCase();
  const reasons = [];
  // curiosity: questions and open loops that the video actually resolves
  let curiosity = 4 + (text.includes('?') ? 3 : 0) + (CURIOSITY_WORDS.test(text) ? 2 : 0) + (/^(what|why|how|who|is|do|when)\b/i.test(text) ? 1 : 0);
  // emotional impact
  let emotion = 3 + (EMOTION_WORDS.test(text) ? 4 : 0) + (/\b(you|your)\b/i.test(text) ? 2 : 0) + (/\bheart\b/i.test(text) ? 1 : 0);
  // clarity: short, plain, readable in ~2 seconds
  let clarity = n <= 6 ? 10 : n <= 10 ? 9 : n <= 12 ? 7 : n <= 14 ? 5 : 2;
  if (/[;:]/.test(text)) clarity -= 1;
  // relevance: theme vocabulary + overlap with the actual verse translation shown in the video
  const theme = THEME_WORDS[topic];
  const overlap = [...contentWords(text)].filter((x) => contentWords(passageText).has(x)).length;
  let relevance = 4 + (theme?.test(text) ? 3 : 0) + Math.min(3, overlap * 1.5);
  if (overlap) reasons.push(`shares ${overlap} key word(s) with the verse translation`);
  // retention: direct address up front, promise that the video delivers, novelty vs past hooks
  const first3 = w.slice(0, 3).join(' ').toLowerCase();
  let retention = 4 + (/\b(you|your|for the|when|if)\b/.test(first3) ? 2 : 0) + (/\blisten\b|\bthis\b/i.test(text) ? 1.5 : 0) + (n <= 10 ? 1.5 : 0);
  if (GENERIC.some((g) => g.test(text.trim()))) { retention -= 4; curiosity -= 3; reasons.push('generic phrasing'); }
  const repeated = history.some((h) => h === lower);
  const similar = !repeated && history.some((h) => { const a = contentWords(h), b = contentWords(lower); const i = [...a].filter((x) => b.has(x)).length; return i >= Math.max(2, Math.min(a.size, b.size) - 1); });
  if (repeated) { retention -= 4; reasons.push('already used before — repetition penalty'); }
  else if (similar) { retention -= 2; reasons.push('very similar to a previous hook'); }
  let approachAdj = 0;
  if (calibration?.approach && calibration.table?.[calibration.approach]) {
    approachAdj = calibration.table[calibration.approach].delta;
    retention += approachAdj;
    reasons.push(`calibrated from ${calibration.table[calibration.approach].n} of your published videos`);
  }
  const scores = { curiosity: clamp10(curiosity), emotion: clamp10(emotion), clarity: clamp10(clarity), relevance: clamp10(relevance), retention: clamp10(retention) };
  const total = Math.round((scores.curiosity * 0.2 + scores.emotion * 0.2 + scores.clarity * 0.15 + scores.relevance * 0.2 + scores.retention * 0.25) * 10) / 10;
  return { scores, total, reasons };
}

function offlineCandidates(topic, surahName) {
  const t = TEMPLATES[topic] || TEMPLATES.hope;
  const out = [];
  for (const approach of APPROACHES) for (const text of t[approach] || []) out.push({ text: text.replace('{s}', surahName), approach });
  return out;
}

function hookSystem() {
  return `You write ORIGINAL opening hooks (shown in the first 1-3 seconds) for respectful Islamic short videos.
Never quote or paraphrase the Quran or hadith, never attribute words to Allah, the Prophet ﷺ or scholars, never state rulings,
no fear/guilt pressure, no clickbait, no promises. Each hook under 12 words, sincere and specific to the passage's meaning.
Use varied approaches: ${APPROACHES.join(', ')} ("passage" may name the surah).`;
}

async function claudeCandidates(topic, context) {
  const client = new Anthropic({ apiKey: config.anthropicKey });
  const schema = { type: 'object', additionalProperties: false, required: ['hooks'], properties: { hooks: { type: 'array', items: {
    type: 'object', additionalProperties: false, required: ['text', 'approach'], properties: { text: { type: 'string' }, approach: { type: 'string', enum: APPROACHES } } } } } };
  const res = await client.beta.messages.create({
    model: config.anthropicModel, max_tokens: 16000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
    system: hookSystem(),
    messages: [{ role: 'user', content: `Topic: ${topic}\nSurah: ${context.surahName}\nVerified translation of the passage (for context only, do not quote it):\n${context.passageText}\n\nWrite 14 hooks.` }],
  });
  if (res.stop_reason === 'refusal') return [];
  return JSON.parse(res.content.filter((b) => b.type === 'text').map((b) => b.text).join('')).hooks;
}

/**
 * Generate, score, screen and rank ≥10 hooks for a passage.
 * @returns {{ setId, candidates, selected, provider, calibrated }}
 */
export async function generateHooks({ topic = 'hope', surah, from, to, projectId = null, min = 10 }) {
  const s = getSurah(surah);
  const ayahs = getAyahs(surah, from, to, { transliteration: false });
  const passageText = ayahs.map((a) => a.translation).join(' ');
  let raw = [], provider = 'offline-library';
  const backend = aiBackend();
  if (backend === 'anthropic') {
    try {
      raw = await claudeCandidates(topic, { surahName: s.name_en, passageText });
      provider = config.anthropicModel;
    } catch { raw = []; }
  } else if (backend === 'omniroute') {
    try {
      const r = await chatJson({
        tier: 'fast', purpose: 'hooks', system: hookSystem(), maxTokens: 3000,
        schemaHint: { type: 'object', properties: { hooks: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, approach: { enum: APPROACHES } } } } } },
        user: `Topic: ${topic}\nSurah: ${s.name_en}\nVerified translation of the passage (for context only, do not quote it):\n${passageText}\n\nWrite 14 hooks.`,
      });
      raw = (r.json.hooks || []).filter((h) => h && typeof h.text === 'string' && APPROACHES.includes(h.approach));
      provider = `omniroute:${r.provider}/${r.model}`;
    } catch { raw = []; }
  }
  // always top up with the curated library so there are at least `min` candidates
  const seen = new Set(raw.map((h) => h.text.toLowerCase()));
  for (const c of offlineCandidates(topic, s.name_en)) if (!seen.has(c.text.toLowerCase())) { raw.push(c); seen.add(c.text.toLowerCase()); }
  const table = approachCalibration();
  const history = previousHooks();
  const setId = randomUUID();
  const candidates = raw.map((c) => {
    const issues = checkOriginalText(c.text, { kind: 'hook' });
    const sc = scoreHook(c.text, { topic, passageText, calibration: table ? { approach: c.approach, table } : null, history });
    const status = issues.some((i) => i.level === 'fail') ? 'blocked' : issues.length ? 'review' : 'ok';
    return { ...c, ...sc, status, issues };
  }).sort((a, b) => (a.status === 'blocked') - (b.status === 'blocked') || b.total - a.total);
  // pick the strongest eligible hook (prefer 'ok' over 'review')
  const selected = candidates.find((c) => c.status === 'ok') || candidates.find((c) => c.status === 'review') || null;
  const ins = getDb().prepare('INSERT INTO hook_candidates (project_id, set_id, text, approach, scores, total, status, selected, provider, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)');
  for (const c of candidates) ins.run(projectId, setId, c.text, c.approach, JSON.stringify({ ...c.scores, reasons: c.reasons }), c.total, c.status, c === selected ? 1 : 0, provider, now());
  return { setId, candidates: candidates.slice(0, Math.max(min, candidates.length)), selected, provider, calibrated: !!table,
    note: table ? 'Retention scores include calibration from your real analytics.' : 'Scores are heuristic predictions — they will be calibrated once enough published videos have analytics.' };
}

export function linkHookSet(setId, projectId) {
  getDb().prepare('UPDATE hook_candidates SET project_id=? WHERE set_id=?').run(projectId, setId);
}

export function selectHook(setId, id) {
  const db = getDb();
  db.prepare('UPDATE hook_candidates SET selected=0 WHERE set_id=?').run(setId);
  db.prepare("UPDATE hook_candidates SET selected=1 WHERE id=? AND set_id=? AND status != 'blocked'").run(id, setId);
}

export function hookSet(setId) {
  return getDb().prepare('SELECT * FROM hook_candidates WHERE set_id=? ORDER BY total DESC').all(setId).map((h) => ({ ...h, scores: parseJson(h.scores, {}) }));
}
