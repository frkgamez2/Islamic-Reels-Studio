// Batch production + automation center.
// "Make 5 videos today about gratitude" → a plan of projects (verified verses, scored hooks,
// rotated styles/formats, optional experiment arms) → renders → QC → REVIEW QUEUE.
// Nothing here publishes: every video still needs QC + the owner's approval before scheduling.
import { randomUUID } from 'node:crypto';
import { getDb, now, getSetting, setSetting, audit, parseJson } from './db.js';
import { httpError } from './auth.js';
import { THEMES, QURANIC_DUAS, parseRef, reflectionsFor } from './scripts.js';
import { generateHooks, linkHookSet } from './hooks.js';
import { createProject, requestRender, listProjects } from './production.js';
import { listStyles } from './visuals.js';
import { RECITERS, getSource } from './reciters.js';
import { getAyahs } from './quran.js';
import { getExperiment, assignVariant } from './manager.js';

const TOPIC_WORDS = {
  gratitude: /gratitude|grateful|thank|shukr|alhamdulillah/i, patience: /patien|sabr|hardship|struggl/i, tawakkul: /trust|tawakkul|reli(?:ance|ant)/i,
  forgiveness: /forgiv|istighfar|mercy|repent|tawbah/i, dua: /\bduas?\b|supplicat/i, hope: /hope|relief|ease|anxi|sad/i, remembrance: /dhikr|remembr/i,
};
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const MAX_PER_BATCH = 12;
const RECITATION_MAX_WORDS = 48; // keeps recitation reels ≈ 30–60 s

/** Parse a plain-language request. Returns what was understood and what was assumed. */
export function parseRequest(text) {
  const t = String(text || '');
  const num = t.match(/\b(\d{1,2})\b/)?.[1] ?? Object.entries(NUMBER_WORDS).find(([w]) => new RegExp(`\\b${w}\\b`, 'i').test(t))?.[1];
  const count = Math.min(MAX_PER_BATCH, Math.max(1, Number(num) || 3));
  const topic = Object.entries(TOPIC_WORDS).find(([, re]) => re.test(t))?.[0] ?? null;
  const reciter = RECITERS.find((r) => r.name.split(/\s+/).some((part) => part.length > 4 && new RegExp(`\\b${part.replace(/[^\w-]/g, '')}\\b`, 'i').test(t)));
  const formats = /recitation|recite|sheikh|qari/i.test(t) ? 'recitation' : /\bduas?\b/i.test(t) ? 'dua' : /reminder|text/i.test(t) ? 'reminder' : 'mixed';
  const when = /tomorrow/i.test(t) ? 'tomorrow' : /this week|weekly/i.test(t) ? 'this-week' : 'today';
  const assumptions = [];
  if (!num) assumptions.push(`No count given — making ${count}.`);
  if (!topic) assumptions.push('No recognised topic — using "hope". Topics: ' + Object.keys(THEMES).join(', ') + '.');
  if (num && Number(num) > MAX_PER_BATCH) assumptions.push(`Capped at ${MAX_PER_BATCH} per batch.`);
  return { count, topic: topic || 'hope', reciterId: reciter?.id ?? null, formats, when, assumptions };
}

function recentlyUsedRefs(days = 30) {
  const since = new Date(Date.now() - days * 864e5).toISOString();
  return new Set(getDb().prepare('SELECT spec FROM projects WHERE created_at >= ?').all(since)
    .map((r) => parseJson(r.spec, {}).quran).filter(Boolean).map((q) => `${q.surah}:${q.from}-${q.to}`));
}

// Uploaded recordings cover one surah, so a batch never picks them by itself.
function defaultSourceId(reciterId) {
  const preferred = getSetting('default_source_id');
  const db = getDb();
  if (reciterId) {
    const s = db.prepare("SELECT id FROM sources WHERE reciter_id=? AND provider IN ('everyayah','mp3quran') ORDER BY (license_status IN ('permission_documented','licensed','public_domain','owner_original')) DESC, provider='everyayah' DESC LIMIT 1").get(reciterId);
    if (s) return s.id;
  }
  if (preferred) return preferred;
  return db.prepare("SELECT id FROM sources WHERE provider IN ('everyayah','mp3quran') ORDER BY (license_status IN ('permission_documented','licensed','public_domain','owner_original')) DESC, id = 'everyayah:Alafasy_128kbps' DESC LIMIT 1").get()?.id ?? null;
}

/** Candidate passages for a topic: verified refs from the theme list, short enough for a reel. */
function passagesFor(topic, { recitation }) {
  const refs = topic === 'dua' ? QURANIC_DUAS.map((d) => d.ref) : THEMES[topic]?.verses ?? THEMES.hope.verses;
  return refs.map((ref) => {
    const r = parseRef(ref);
    const words = getAyahs(r.surah, r.from, r.to, { transliteration: false }).reduce((n, a) => n + a.words.length, 0);
    return { ref, ...r, words };
  }).filter((p) => !recitation || p.words <= RECITATION_MAX_WORDS);
}

const MIXED = ['recitation-hook', 'recitation-reflection', 'verse-reminder', 'recitation-arabic-english'];

/** Build (but do not create) the plan for a batch. */
export async function planBatch({ topic = 'hope', count = 3, formats = 'mixed', reciterId = null, sourceId = null, experimentId = null, styles = null } = {}) {
  if (!THEMES[topic]) throw httpError(400, `Unknown topic. Options: ${Object.keys(THEMES).join(', ')}`);
  count = Math.min(MAX_PER_BATCH, Math.max(1, Number(count) || 1));
  const readyStyles = (styles || listStyles().filter((s) => s.ready).map((s) => s.id));
  if (!readyStyles.length) throw httpError(409, 'No visual styles are downloaded yet — run npm run assets:fetch.');
  const src = sourceId || defaultSourceId(reciterId);
  const recent = recentlyUsedRefs();
  const exp = experimentId ? getExperiment(experimentId) : null;
  const reflections = reflectionsFor(topic);
  const plan = [];
  const assignedLocal = {};
  for (let i = 0; i < count; i++) {
    let format = formats === 'recitation' ? MIXED[i % 2] : formats === 'dua' || topic === 'dua' ? 'daily-dua' : formats === 'reminder' ? 'verse-reminder' : MIXED[i % MIXED.length];
    if (format.startsWith('recitation') && !src) format = 'verse-reminder';
    let style = readyStyles[i % readyStyles.length];
    let variant = null;
    if (exp) {
      // balanced across what is already assigned + what this plan has assigned so far
      variant = nextVariantLocal(exp, assignedLocal);
      assignedLocal[variant] = (assignedLocal[variant] || 0) + 1;
      if (exp.variable === 'style' && readyStyles.includes(variant)) style = variant;
      if (exp.variable === 'format') format = variant;
      if (exp.variable === 'opening') format = variant === 'cold-open' ? 'recitation-arabic-english' : 'recitation-hook';
    }
    const recitation = format.startsWith('recitation');
    let pool = passagesFor(topic, { recitation });
    if (exp?.variable === 'duration') pool = pool.filter((p) => (variant === 'short' ? p.to - p.from === 0 || p.words <= 20 : p.words > 20)) .concat(pool);
    if (!pool.length) pool = passagesFor('hope', { recitation });
    const used = new Set(plan.map((p) => p.ref));
    const passage = pool.find((p) => !used.has(p.ref) && !recent.has(`${p.surah}:${p.from}-${p.to}`)) || pool.find((p) => !used.has(p.ref)) || pool[i % pool.length];
    const hooks = await generateHooks({ topic, surah: passage.surah, from: passage.from, to: passage.to });
    let hook = hooks.selected;
    if (exp?.variable === 'hook_approach') hook = hooks.candidates.find((c) => c.approach === variant && c.status === 'ok') || hook;
    const dua = topic === 'dua' || format === 'daily-dua' ? QURANIC_DUAS.find((d) => d.ref === passage.ref) : null;
    const spec = {
      topic, style, translation: getSetting('default_translation') || 'en.sahih',
      quran: { surah: passage.surah, from: passage.from, to: passage.to, ...(recitation ? { sourceId: src } : {}) },
      hook: hook ? { text: hook.text, approach: hook.approach, label: dua ? 'Daily dua' : null } : undefined,
      reflection: { text: reflections[i % reflections.length], label: 'Reflection' },
      ...(recitation ? {} : { ambience: style === 'rain-window' ? 'rain' : style === 'ocean-dawn' ? 'ocean' : 'none' }),
    };
    plan.push({ ref: passage.ref, format, style, title: dua ? `Daily Dua — ${dua.title}` : `${THEMES[topic].label} · ${passage.ref}`, spec, hookSetId: hooks.setId, hookScore: hook?.total ?? null, variant, experimentId: exp?.id ?? null });
  }
  return { topic, count, sourceId: src, plan };
}

function nextVariantLocal(exp, local) {
  const counts = Object.fromEntries(exp.variants.map((v) => [v, 0]));
  for (const a of exp.assignments) counts[a.variant]++;
  for (const [v, n] of Object.entries(local)) counts[v] += n;
  return exp.variants.reduce((best, v) => (counts[v] < counts[best] ? v : best), exp.variants[0]);
}


/** Create the projects for a plan and queue their renders. Everything lands in the review queue. */
export async function createBatch({ request, topic, count, formats, reciterId, sourceId, experimentId, title, styles = null, render = true }, actor) {
  const parsed = request ? parseRequest(request) : null;
  const params = { topic: topic ?? parsed?.topic ?? 'hope', count: count ?? parsed?.count ?? 3, formats: formats ?? parsed?.formats ?? 'mixed',
    reciterId: reciterId ?? parsed?.reciterId ?? null, sourceId, experimentId, styles };
  if (params.sourceId) getSource(params.sourceId);
  const { plan, sourceId: src } = await planBatch(params);
  const batchId = randomUUID();
  getDb().prepare('INSERT INTO batches (id, title, request, status, created_at) VALUES (?,?,?,?,?)')
    .run(batchId, title || request || `${params.count} × ${THEMES[params.topic].label}`, JSON.stringify({ request: request ?? null, ...params, sourceId: src, assumptions: parsed?.assumptions ?? [] }), 'in_production', now());
  const created = [];
  for (const item of plan) {
    const { project, warnings } = createProject({ title: item.title, format: item.format, spec: item.spec, batchId }, actor);
    linkHookSet(item.hookSetId, project.id);
    if (item.experimentId) assignVariant(item.experimentId, project.id, item.variant);
    const r = render ? requestRender(project.id, actor) : null;
    created.push({ projectId: project.id, title: item.title, format: item.format, style: item.style, ref: item.ref, variant: item.variant, warnings, renderJob: r?.jobId ?? null });
  }
  audit(actor, 'batch.created', batchId, { count: created.length, topic: params.topic });
  return { batchId, assumptions: parsed?.assumptions ?? [], parsed, items: created,
    note: 'Videos are rendering. Each goes through QC and then waits in the Review Queue — nothing is published without your approval.' };
}

export function listBatches() {
  return getDb().prepare('SELECT * FROM batches ORDER BY created_at DESC LIMIT 50').all().map((b) => {
    const projects = listProjects({ batchId: b.id });
    const counts = projects.reduce((m, p) => ({ ...m, [p.status]: (m[p.status] || 0) + 1 }), {});
    return { ...b, request: parseJson(b.request, {}), counts, total: projects.length };
  });
}

export function getBatch(id) {
  const b = getDb().prepare('SELECT * FROM batches WHERE id=?').get(id);
  if (!b) throw httpError(404, 'Batch not found');
  return { ...b, request: parseJson(b.request, {}), projects: listProjects({ batchId: id }) };
}

// ------------------------------------------------------------------ automation plans
const CADENCE_MS = { daily: 864e5, weekly: 7 * 864e5, monthly: 30 * 864e5 };

export function getAutomation() {
  return getSetting('automation') || { enabled: false, cadence: 'daily', perRun: 3, topics: ['patience', 'tawakkul', 'forgiveness', 'gratitude', 'dua', 'hope'], formats: 'mixed', lastRunAt: null, nextTopicIndex: 0 };
}

export function setAutomation(patch, actor) {
  const cur = getAutomation();
  const next = { ...cur, ...patch };
  if (!CADENCE_MS[next.cadence]) throw httpError(400, 'cadence must be daily, weekly or monthly');
  next.perRun = Math.min(MAX_PER_BATCH, Math.max(1, Number(next.perRun) || 1));
  next.topics = (next.topics || []).filter((t) => THEMES[t]);
  if (!next.topics.length) throw httpError(400, 'Choose at least one topic');
  setSetting('automation', next);
  audit(actor, 'automation.updated', null, next);
  return next;
}

/** Called by the worker. Produces a batch when the plan is due. Never publishes. */
export async function automationTick(at = new Date()) {
  const a = getAutomation();
  if (!a.enabled) return { ran: false, reason: 'disabled' };
  if (a.lastRunAt && +at - +new Date(a.lastRunAt) < CADENCE_MS[a.cadence]) return { ran: false, reason: 'not due' };
  const topic = a.topics[(a.nextTopicIndex || 0) % a.topics.length];
  const res = await createBatch({ topic, count: a.perRun, formats: a.formats, title: `Automation · ${a.cadence} · ${THEMES[topic].label}` }, 'automation');
  setSetting('automation', { ...a, lastRunAt: at.toISOString(), nextTopicIndex: (a.nextTopicIndex || 0) + 1 });
  return { ran: true, batchId: res.batchId, topic };
}
