// Projects, rendering jobs, review decisions and the publish gate.
import { randomUUID, createHash } from 'node:crypto';
import { mkdirSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { getDb, now, parseJson, audit, getSetting } from './db.js';
import { config } from './config.js';
import { compose, FORMATS } from './compose.js';
import { runQc } from './qc.js';
import { renderVideo, renderStill } from '../../renderer/render.js';
import { enqueue, progress } from './jobs.js';
import { httpError } from './auth.js';
import { validateRange } from './quran.js';
import { getStyle } from './visuals.js';
import { checkOriginalText } from './accuracy.js';
import { getSource, rightsSummary } from './reciters.js';
import { assertPassageTimed } from './recordings.js';
import { assertStory, checkStory, toSrt } from './story.js';

// Renders are cached by spec; the renderer's own code is part of the key so a renderer
// change (layout, legibility, effects) produces fresh videos instead of reusing stale ones.
const RENDERER_DIR = new URL('../../renderer/', import.meta.url);
function rendererVersion() {
  const h = createHash('sha256');
  for (const f of ['scene.html', 'scene.js', 'render.js']) h.update(readFileSync(new URL(f, RENDERER_DIR)));
  return h.digest('hex').slice(0, 12);
}

const run = promisify(execFile);

export function hydrateProject(p) {
  if (!p) return p;
  const render = getDb().prepare('SELECT * FROM renders WHERE project_id=? ORDER BY created_at DESC LIMIT 1').get(p.id);
  const reviews = getDb().prepare('SELECT * FROM reviews WHERE project_id=? ORDER BY id DESC').all(p.id);
  return { ...p, spec: parseJson(p.spec, {}), render: render ? hydrateRender(render) : null, reviews };
}

export function hydrateRender(r) {
  return { ...r, qc: parseJson(r.qc), videoUrl: r.output_path ? `/media/${r.output_path}` : null, posterUrl: r.poster_path ? `/media/${r.poster_path}` : null,
    subtitlesUrl: r.output_path && existsSync(path.join(config.storage, r.output_path.replace(/\.mp4$/, '.srt'))) ? `/media/${r.output_path.replace(/\.mp4$/, '.srt')}` : null,
    stripUrl: r.output_path ? `/media/${r.output_path.replace(/\.mp4$/, '.strip.jpg')}` : null };
}

export function validateSpec(format, spec) {
  if (!FORMATS[format]) throw httpError(400, `Unknown format. Options: ${Object.keys(FORMATS).join(', ')}`);
  if (spec?.style && !getStyle(spec.style)) throw httpError(400, 'Unknown visual style');
  if (FORMATS[format].story) {
    if (!spec?.story) throw httpError(400, 'spec.story { title, blocks } is required');
    return assertStory(spec);
  }
  if (!spec?.quran) throw httpError(400, 'spec.quran { surah, from, to } is required');
  validateRange(spec.quran.surah, spec.quran.from, spec.quran.to);
  if (FORMATS[format].recitation) {
    if (!spec.quran.sourceId) throw httpError(400, 'A recitation source is required for recitation formats');
    getSource(spec.quran.sourceId);
    assertPassageTimed(spec.quran.sourceId, spec.quran);
  }
  const warnings = [];
  for (const k of ['hook', 'reflection']) {
    if (spec[k]?.text) {
      const issues = checkOriginalText(spec[k].text, { kind: k });
      if (issues.some((i) => i.level === 'fail')) throw httpError(422, `The ${k} was blocked by the accuracy engine`, { issues });
      warnings.push(...issues);
    }
  }
  if (spec.ambience && spec.ambience !== 'none' && FORMATS[format].recitation) throw httpError(400, 'No background sound is allowed under Quran recitation');
  return warnings;
}

export function createProject({ title, format, spec, batchId }, actor) {
  const warnings = validateSpec(format, spec);
  const id = randomUUID();
  const t = now();
  getDb().prepare('INSERT INTO projects (id, title, format, template, spec, status, batch_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(id, title || 'Untitled reel', format, spec.style || 'night-sky', JSON.stringify(spec), 'draft', batchId ?? null, t, t);
  audit(actor, 'project.created', id, { format });
  return { project: getProject(id), warnings };
}

export function getProject(id) {
  const p = getDb().prepare('SELECT * FROM projects WHERE id=?').get(id);
  if (!p) throw httpError(404, 'Project not found');
  return hydrateProject(p);
}

export function listProjects({ status, batchId, limit = 100 } = {}) {
  const where = [], args = [];
  if (status) where.push('status = ?'), args.push(status);
  if (batchId) where.push('batch_id = ?'), args.push(batchId);
  return getDb().prepare(`SELECT * FROM projects ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY updated_at DESC LIMIT ?`).all(...args, limit).map(hydrateProject);
}

export function updateProject(id, { title, spec }, actor) {
  const p = getProject(id);
  if (['published', 'scheduled'].includes(p.status)) throw httpError(409, 'Published/scheduled projects cannot be edited');
  const nextSpec = spec ? { ...p.spec, ...spec } : p.spec;
  validateSpec(p.format, nextSpec);
  getDb().prepare("UPDATE projects SET title=?, spec=?, status='draft', updated_at=? WHERE id=?").run(title ?? p.title, JSON.stringify(nextSpec), now(), id);
  audit(actor, 'project.updated', id);
  return getProject(id);
}

function setStatus(id, status) {
  getDb().prepare('UPDATE projects SET status=?, updated_at=? WHERE id=?').run(status, now(), id);
}

export function requestRender(id, actor, { fps } = {}) {
  const p = getProject(id);
  if (['published', 'scheduled'].includes(p.status)) throw httpError(409, 'Already scheduled/published');
  const renderId = randomUUID();
  getDb().prepare('INSERT INTO renders (id, project_id, status, created_at) VALUES (?,?,?,?)').run(renderId, id, 'queued', now());
  setStatus(id, 'rendering');
  const jobId = enqueue('render', { projectId: id, renderId, fps: fps || getSetting('default_fps') || 30 }, { maxAttempts: 2 });
  audit(actor, 'render.requested', id, { renderId, jobId });
  return { renderId, jobId };
}

function fileHash(f) {
  const st = statSync(f);
  return `${st.size}:${st.mtimeMs}`;
}

/** Job handler: compose → render (cached by spec hash) → poster + preview strip → QC. */
export async function renderJob(job) {
  const { projectId, renderId, fps } = job.payload;
  const project = getProject(projectId);
  const db = getDb();
  db.prepare("UPDATE renders SET status='running' WHERE id=?").run(renderId);
  progress(job.id, 0.02, 'Preparing verified text, audio and visuals');
  const composed = await compose(project);
  progress(job.id, 0.08, 'Composed timeline');
  const specHash = createHash('sha256').update(JSON.stringify({ s: composed.sceneSpec, a: composed.audioFile ? fileHash(composed.audioFile) : null, fps, rv: rendererVersion() })).digest('hex').slice(0, 24);
  const relDir = path.join('renders', projectId);
  const dir = path.join(config.storage, relDir);
  mkdirSync(dir, { recursive: true });
  const outRel = path.join(relDir, `${specHash}.mp4`);
  const outFile = path.join(config.storage, outRel);
  const reportFile = outFile.replace(/\.mp4$/, '.render.json');
  let renderResult;
  if (existsSync(outFile) && existsSync(reportFile)) {
    renderResult = JSON.parse(readFileSync(reportFile, 'utf8'));
    progress(job.id, 0.9, 'Reusing cached render (identical spec)');
  } else {
    renderResult = await renderVideo({ spec: composed.sceneSpec, audioFile: composed.audioFile, outFile, fps,
      onProgress: (f, m) => {
        progress(job.id, 0.08 + f * 0.82, m);
        db.prepare('UPDATE renders SET progress=? WHERE id=?').run(f, renderId);
      } });
    writeFileSync(reportFile, JSON.stringify(renderResult));
  }
  if (FORMATS[project.format].story) writeFileSync(outFile.replace(/\.mp4$/, '.srt'), toSrt(composed.sceneSpec));
  // poster: a frame where the main verse is fully visible (a story opens on its title)
  const { segments, cards } = composed.sceneSpec;
  const mid = FORMATS[project.format].story ? cards[0] : segments[Math.min(segments.length - 1, Math.floor(segments.length / 2))];
  const posterRel = outRel.replace(/\.mp4$/, '.poster.jpg');
  if (!existsSync(path.join(config.storage, posterRel))) await renderStill(composed.sceneSpec, Math.round((mid.showFrom + mid.showTo) / 2), path.join(config.storage, posterRel));
  // preview strip: 6 frames across the video, from the actual encoded file
  const strip = outFile.replace(/\.mp4$/, '.strip.jpg');
  if (!existsSync(strip)) {
    const d = composed.sceneSpec.durationMs / 1000;
    await run('ffmpeg', ['-y', '-v', 'error', '-i', outFile, '-vf', `fps=6/${d.toFixed(2)},scale=270:480,tile=6x1`, '-frames:v', '1', '-q:v', '3', strip]);
  }
  progress(job.id, 0.94, 'Running quality control');
  const qc = await runQc({ project, composed, renderResult, outFile });
  qc.sync = composed.sync;
  qc.attribution = composed.attribution;
  qc.style = composed.style;
  qc.production = productionFacts(project, composed, renderResult);
  db.prepare("UPDATE renders SET status='done', progress=1, output_path=?, poster_path=?, spec_hash=?, qc=?, qc_status=?, finished_at=? WHERE id=?")
    .run(outRel, posterRel, specHash, JSON.stringify(qc), qc.status, now(), renderId);
  setStatus(projectId, statusAfterQc(qc));
  audit('worker', 'render.done', projectId, { renderId, qc: qc.status });
  return { renderId, qc: qc.status, output: outRel };
}

/** Facts about how the video was built — the AI manager correlates these with real analytics. */
function productionFacts(project, composed, renderResult) {
  const first = composed.sync?.boundaries?.[0];
  const sizes = (renderResult?.layout?.verses || []).map((v) => v.arSize).filter(Boolean);
  const hook = project.spec.hook?.text || '';
  return {
    durationS: composed.sceneSpec.durationMs / 1000,
    firstRecitationS: first ? first.startMs / 1000 : null,
    hookWords: hook ? hook.split(/\s+/).length : 0,
    hookApproach: project.spec.hook?.approach ?? null,
    minArabicPx: sizes.length ? Math.min(...sizes) : null,
    verses: (composed.ayahs || []).length,
    style: project.template, format: project.format, topic: project.spec.topic ?? null,
  };
}

/** Religious or technical failures send the project back for fixes; rights-only failures stay in
 * review (the owner can document permission and re-run QC) but publishing remains blocked. */
function statusAfterQc(qc) {
  const hard = qc.checks.some((c) => c.blocking && c.status === 'fail' && c.category !== 'rights');
  return hard ? 'qc_failed' : 'in_review';
}

/** Re-run QC on the existing render (e.g. after rights evidence was recorded). No re-render. */
export async function rerunQc(id, actor) {
  const p = getProject(id);
  if (!p.render?.output_path) throw httpError(409, 'No render to check');
  const outFile = path.join(config.storage, p.render.output_path);
  const renderResult = JSON.parse(readFileSync(outFile.replace(/\.mp4$/, '.render.json'), 'utf8'));
  const composed = await compose(p);
  const qc = await runQc({ project: p, composed, renderResult, outFile });
  Object.assign(qc, { sync: composed.sync, attribution: composed.attribution, style: composed.style, production: productionFacts(p, composed, renderResult) });
  getDb().prepare('UPDATE renders SET qc=?, qc_status=? WHERE id=?').run(JSON.stringify(qc), qc.status, p.render.id);
  if (!['approved', 'published', 'scheduled', 'rejected'].includes(p.status)) setStatus(id, statusAfterQc(qc));
  audit(actor, 'qc.rerun', id, { status: qc.status });
  return getProject(id);
}

export function failRender(job, err, permanent) {
  const { projectId, renderId } = job.payload;
  getDb().prepare("UPDATE renders SET status=?, error=? WHERE id=?").run(permanent ? 'failed' : 'queued', String(err?.message || err), renderId);
  if (permanent) setStatus(projectId, 'render_failed');
}

/** Human review decision. Approval is impossible while QC has blocking failures. */
export function review(id, { decision, notes }, actor) {
  const p = getProject(id);
  if (!['approve', 'reject', 'request_changes'].includes(decision)) throw httpError(400, 'decision must be approve | reject | request_changes');
  if (!p.render || p.render.status !== 'done') throw httpError(409, 'Nothing rendered to review yet');
  if (decision === 'approve' && p.render.qc?.publishBlocked)
    throw httpError(409, 'Cannot approve: quality control found blocking issues', { blockers: p.render.qc.blockers });
  getDb().prepare('INSERT INTO reviews (project_id, render_id, decision, notes, reviewer, created_at) VALUES (?,?,?,?,?,?)').run(id, p.render.id, decision, notes ?? null, actor, now());
  setStatus(id, decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'draft');
  audit(actor, `review.${decision}`, id, { notes });
  return getProject(id);
}

/** The single gate every publish path goes through. */
export function publishGate(project, { platform, at = new Date() } = {}) {
  const reasons = [];
  if (!project.render || project.render.status !== 'done') reasons.push('No finished render.');
  if (project.render?.qc?.publishBlocked) reasons.push(...project.render.qc.blockers);
  // QC checked rights at render time; a grant can lapse or not cover this platform, so re-check now.
  const srcId = project.spec?.quran?.sourceId;
  if (srcId && !project.render?.qc?.publishBlocked) {
    const row = getDb().prepare('SELECT * FROM sources WHERE id=?').get(srcId);
    const r = row ? rightsSummary(row, { at, platform }) : null;
    if (!r?.publishable) reasons.push(...(r?.problems ?? ['Recitation source not found.']));
  }
  const approval = project.reviews.find((r) => r.render_id === project.render?.id && r.decision === 'approve');
  const isStory = !!FORMATS[project.format]?.story;
  if ((isStory || getSetting('manual_approval') !== false) && !approval)
    reasons.push(isStory ? 'Stories always need the owner to confirm the narration and its sources.' : 'Not approved by the owner (manual approval is enabled).');
  // a hadith verification can be withdrawn after rendering
  if (isStory) reasons.push(...checkStory(project.spec.story).issues.filter((i) => i.level === 'fail').map((i) => i.text));
  if (project.status === 'rejected') reasons.push('Project was rejected.');
  return { allowed: reasons.length === 0, reasons, approval };
}

/** Thumbnail Studio: render a real 1080×1920 frame of the project (optionally with a cover title card). */
export async function renderThumbnail(id, { tMs, title, label } = {}, actor) {
  const p = getProject(id);
  if (title) {
    const issues = checkOriginalText(String(title), { kind: 'title' });
    if (issues.some((i) => i.level === 'fail')) throw httpError(422, 'Cover title blocked by the accuracy engine', { issues });
  }
  const composed = await compose(p);
  const spec = structuredClone(composed.sceneSpec);
  const t = Math.max(0, Math.min(spec.durationMs - 1, Number(tMs ?? spec.durationMs / 2)));
  if (title) {
    // a cover frame: hide verse text, show only the title card over the scene
    spec.segments = spec.segments.map((s) => ({ ...s, showFrom: -2, showTo: -1 }));
    spec.cards = [{ kind: 'hook', label: label || null, body: String(title), sub: null, showFrom: -1000, fadeInMs: 1, showTo: spec.durationMs + 1000 }];
  }
  spec.fadeInMs = 0;
  const hash = createHash('sha256').update(JSON.stringify({ t, title, label, s: p.spec, rv: rendererVersion() })).digest('hex').slice(0, 16);
  const rel = path.join('renders', id, `thumb-${hash}.jpg`);
  const out = path.join(config.storage, rel);
  if (!existsSync(out)) {
    const r = await renderStill(spec, t, out);
    if (r.errors?.length) throw httpError(500, `Renderer error: ${r.errors[0]}`);
  }
  audit(actor, 'thumbnail.rendered', id, { t, title: !!title });
  return { url: `/media/${rel}`, tMs: t, durationMs: spec.durationMs };
}
