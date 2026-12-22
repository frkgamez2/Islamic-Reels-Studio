// HTTP API (Fastify). Single-owner app: every /api route except auth bootstrap requires a session.
import Fastify from 'fastify';
import { aiBackend, usageSummary } from './lib/omniroute.js';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { existsSync, createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { config, ROOT } from './lib/config.js';
import { getDb, getSetting, setSetting, allSettings, audit, parseJson, now } from './lib/db.js';
import * as auth from './lib/auth.js';
import * as quran from './lib/quran.js';
import * as reciters from './lib/reciters.js';
import * as audio from './lib/audio.js';
import * as recordings from './lib/recordings.js';
import * as visuals from './lib/visuals.js';
import * as accuracy from './lib/accuracy.js';
import * as production from './lib/production.js';
import * as scripts from './lib/scripts.js';
import * as hooks from './lib/hooks.js';
import * as publishing from './lib/publishing.js';
import * as business from './lib/business.js';
import * as manager from './lib/manager.js';
import * as batch from './lib/batch.js';
import * as jobs from './lib/jobs.js';
import { FORMATS } from './lib/compose.js';
import { VOICES } from './lib/narration.js';

const COOKIE = 'irs_session';
const httpError = auth.httpError;
const SETTINGS_KEYS = new Set(['manual_approval', 'auto_publish', 'auto_publish_platforms', 'default_translation', 'default_fps', 'timezone', 'default_source_id', 'channel_name']);

export async function buildApp({ logger = !config.isTest } = {}) {
  const app = Fastify({ logger, bodyLimit: 25 * 1024 * 1024, trustProxy: true });
  await app.register(cookie);
  await app.register(rateLimit, { global: false });

  reciters.seedReciters();

  app.setErrorHandler((err, req, reply) => {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    if (status >= 500) req.log.error(err);
    reply.code(status).send({ error: status >= 500 && !err.statusCode ? 'Internal error' : err.message, ...(err.extra || {}) });
  });

  // ---------------------------------------------------------------- auth
  app.decorateRequest('user', null);
  app.addHook('onRequest', async (req) => {
    req.user = auth.userForToken(req.cookies[COOKIE]);
  });
  const requireUser = async (req) => {
    if (!req.user) throw httpError(401, 'Sign in required');
  };
  const cookieOpts = { path: '/', httpOnly: true, sameSite: 'lax', secure: /^https:/.test(config.publicBaseUrl || '') };
  const actor = (req) => req.user?.email || 'owner';

  app.get('/api/health', async () => ({ ok: true, time: now() }));
  app.get('/api/auth/status', async (req) => {
    const hasOwner = auth.hasOwner();
    if (!hasOwner) app.log.info(`Owner setup code: ${auth.getSetupCode()}`);
    return { hasOwner, user: req.user };
  });
  const limited = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };
  app.post('/api/auth/setup', limited, async (req, reply) => {
    const { email, password, code } = req.body || {};
    auth.createOwner(email, password, code);
    const s = auth.login(email, password);
    reply.setCookie(COOKIE, s.token, { ...cookieOpts, expires: new Date(s.expires) });
    return { user: s.user };
  });
  app.post('/api/auth/login', limited, async (req, reply) => {
    const s = auth.login(req.body?.email, req.body?.password);
    reply.setCookie(COOKIE, s.token, { ...cookieOpts, expires: new Date(s.expires) });
    return { user: s.user };
  });
  app.post('/api/auth/logout', async (req, reply) => {
    auth.logout(req.cookies[COOKIE]);
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });

  // Everything below requires the owner.
  await app.register(async (api) => {
    api.addHook('onRequest', requireUser);
    const id = (req) => req.params.id;

    // ---------------- overview
    api.get('/api/overview', async () => {
      const db = getDb();
      const byStatus = Object.fromEntries(db.prepare('SELECT status, COUNT(*) n FROM projects GROUP BY status').all().map((r) => [r.status, r.n]));
      const a = manager.analyze();
      return {
        projects: byStatus, reviewQueue: (byStatus.in_review || 0), qcFailed: byStatus.qc_failed || 0,
        scheduled: db.prepare("SELECT COUNT(*) n FROM publications WHERE status='scheduled'").get().n,
        published: db.prepare("SELECT COUNT(*) n FROM publications WHERE status='published'").get().n,
        uploadErrors: db.prepare("SELECT COUNT(*) n FROM publications WHERE status IN ('failed','blocked')").get().n,
        jobs: Object.fromEntries(db.prepare('SELECT status, COUNT(*) n FROM jobs GROUP BY status').all().map((r) => [r.status, r.n])),
        activeJobs: jobs.listJobs({ status: 'running', limit: 10 }),
        accounts: publishing.accountStatus().map(({ id: pid, name, status, appConfigured }) => ({ id: pid, name, status, appConfigured })),
        settings: { manual_approval: getSetting('manual_approval'), auto_publish: getSetting('auto_publish') },
        ai: scripts.aiAvailable(), analytics: { enough: a.enough, analysed: a.analysed ?? 0, totals: a.totals ?? null, note: a.note, recommendations: (a.recommendations || []).slice(0, 3) },
        recent: production.listProjects({ limit: 8 }),
        rightsSummary: reciters.listSources({}).reduce((m, s) => ({ ...m, [s.license_status]: (m[s.license_status] || 0) + 1 }), {}),
      };
    });

    // ---------------- Quran reference
    api.get('/api/quran/surahs', async () => quran.listSurahs());
    api.get('/api/quran/editions', async () => quran.listEditions());
    api.get('/api/quran/search', async (req) => quran.search(String(req.query.q || '')));
    api.get('/api/quran/passage', async (req) => {
      const { surah, from, to, translation } = req.query;
      const r = quran.validateRange(surah, from, to || from);
      return { surah: quran.getSurah(surah), ayahs: quran.getAyahs(surah, r.from, r.to, { translation: translation || 'en.sahih' }), advice: quran.passageAdvice(surah, r.from, r.to) };
    });

    // ---------------- reciters & sources (rights)
    api.get('/api/reciters', async (req) => reciters.listReciters(req.query));
    api.get('/api/reciters/:id', async (req) => ({ ...reciters.getReciter(id(req)), sources: reciters.listSources({ reciterId: id(req) }) }));
    api.put('/api/reciters/:id/links', async (req) => { reciters.updateReciterLinks(id(req), req.body?.links || []); return reciters.getReciter(id(req)); });
    api.get('/api/sources', async (req) => reciters.listSources(req.query));
    api.post('/api/sources', async (req) => reciters.createSource(req.body || {}, actor(req)));
    api.get('/api/sources/:id', async (req) => reciters.getSource(id(req)));
    api.put('/api/sources/:id/rights', async (req) => reciters.updateRights(id(req), req.body || {}, actor(req)));
    api.post('/api/sources/:id/permission-request', async (req) => reciters.permissionRequestDraft(id(req), req.body || {}));
    // the audio file is the request body itself, streamed to disk
    api.addContentTypeParser(/^audio\//, { bodyLimit: recordings.MAX_UPLOAD_BYTES }, (req, payload, done) => done(null, payload));
    api.post('/api/recordings', { bodyLimit: recordings.MAX_UPLOAD_BYTES }, async (req) => {
      if (typeof req.body?.pipe !== 'function') throw httpError(400, 'Send the audio file as the request body');
      return recordings.saveRecording(req.body, { reciterId: req.query.reciter, surah: req.query.surah, title: req.query.title }, actor(req));
    });
    api.get('/api/sources/:id/ayah-marks', async (req) => recordings.ayahMarks(id(req)));
    api.put('/api/sources/:id/ayah-marks', async (req) => recordings.saveAyahMarks(id(req), req.body || {}, actor(req)));
    api.get('/api/permissions', async () => reciters.permissionTracker());
    api.get('/api/sources/:id/ayah-audio', async (req) => {
      const folder = reciters.everyayahFolder(id(req));
      if (!folder) throw httpError(409, 'Only per-ayah sources can be tap-synced here');
      const file = await audio.fetchEveryAyah(folder, Number(req.query.surah), Number(req.query.ayah));
      const words = quran.ayahWords(Number(req.query.surah), Number(req.query.ayah));
      const timing = audio.wordTimingsFor(id(req), Number(req.query.surah), Number(req.query.ayah), words.length);
      return { url: `/media/${path.relative(config.storage, file)}`, words, timing };
    });
    api.post('/api/sources/:id/timings/quran-word-align', async (req) => audio.importMp3QuranFromDataset(id(req), Number(req.body?.surah)));
    api.post('/api/sources/:id/timings/import', async (req) => audio.importWordTimings(id(req), req.body?.data, req.body || {}));
    api.put('/api/sources/:id/timings/:surah/:ayah', async (req) => audio.saveHumanWordTimings(id(req), +req.params.surah, +req.params.ayah, req.body?.marks, actor(req)));
    api.post('/api/sources/:id/timings/:surah/:ayah/confirm', async (req) => audio.confirmImportedTimings(id(req), +req.params.surah, +req.params.ayah, actor(req)));

    // ---------------- visuals / formats / themes
    api.get('/api/styles', async () => visuals.listStyles());
    api.get('/api/assets', async (req) => visuals.listAssets(req.query.kind));
    api.get('/api/formats', async () => Object.entries(FORMATS).map(([k, f]) => ({ id: k, ...f })));
    api.get('/api/voices', async () => VOICES);
    api.get('/api/themes', async () => ({ themes: scripts.THEMES, duas: scripts.QURANIC_DUAS }));

    // ---------------- accuracy engine, hadith, adhkar
    api.post('/api/accuracy/check', async (req) => accuracy.checkContent(req.body?.blocks || [], { appDb: getDb() }));
    api.post('/api/accuracy/text', async (req) => ({ issues: accuracy.checkOriginalText(String(req.body?.text || ''), { kind: req.body?.kind || 'reflection' }) }));
    api.get('/api/hadith', async (req) => accuracy.listHadith(req.query).map((h) => ({ ...h, review: accuracy.hadithStatus(getDb(), h.id) })));
    api.get('/api/adhkar', async (req) => accuracy.listAdhkar(req.query).map((d) => ({ ...d, review: accuracy.hadithStatus(getDb(), `adhkar:${d.id}`) })));
    api.put('/api/reviews/religious/:key', async (req) => {
      const { status, collection, number, grade, source, notes } = req.body || {};
      if (!['verified', 'rejected', 'unverified'].includes(status)) throw httpError(400, 'status: verified | rejected | unverified');
      if (status === 'verified' && (!collection || !number || !grade || !source)) throw httpError(400, 'Verification needs collection, number, grading and the source you checked.');
      setSetting(`hadith_review:${req.params.key}`, { status, collection, number, grade, source, notes, by: actor(req), at: now() });
      audit(actor(req), 'religious.reviewed', req.params.key, { status });
      return { ok: true };
    });

    // ---------------- scripts & hooks
    api.post('/api/scripts/generate', async (req) => scripts.generate(req.body || {}, actor(req)));
    api.get('/api/scripts', async () => scripts.listScripts());
    api.post('/api/hooks/generate', async (req) => hooks.generateHooks(req.body || {}));
    api.get('/api/hooks/:id', async (req) => hooks.hookSet(id(req)));
    api.post('/api/hooks/:id/select', async (req) => { hooks.selectHook(id(req), Number(req.body?.candidateId)); return hooks.hookSet(id(req)); });

    // ---------------- projects, renders, QC, review
    api.get('/api/projects', async (req) => production.listProjects({ status: req.query.status, batchId: req.query.batchId, limit: Number(req.query.limit) || 100 }));
    api.post('/api/projects', async (req) => {
      const { hookSetId, render, ...body } = req.body || {};
      const r = production.createProject(body, actor(req));
      if (hookSetId) hooks.linkHookSet(hookSetId, r.project.id);
      if (render) production.requestRender(r.project.id, actor(req));
      return r;
    });
    api.get('/api/projects/:id', async (req) => {
      const p = production.getProject(id(req));
      return { ...p, gate: production.publishGate(p), publications: getDb().prepare('SELECT * FROM publications WHERE project_id=? ORDER BY created_at DESC').all(p.id),
        variants: p.spec.quran || p.spec.story ? Object.fromEntries(Object.keys(publishing.PLATFORMS).map((pl) => [pl, publishing.platformVariant(p, pl)])) : null,
        hooks: getDb().prepare('SELECT * FROM hook_candidates WHERE project_id=? ORDER BY total DESC').all(p.id).map((h) => ({ ...h, scores: parseJson(h.scores, {}) })) };
    });
    api.patch('/api/projects/:id', async (req) => production.updateProject(id(req), req.body || {}, actor(req)));
    api.post('/api/projects/:id/render', async (req) => production.requestRender(id(req), actor(req), req.body || {}));
    api.post('/api/projects/:id/qc', async (req) => production.rerunQc(id(req), actor(req)));
    api.post('/api/projects/:id/thumbnail', async (req) => production.renderThumbnail(id(req), req.body || {}, actor(req)));
    api.post('/api/projects/:id/review', async (req) => production.review(id(req), req.body || {}, actor(req)));

    // ---------------- batches & automation
    api.post('/api/batches/parse', async (req) => batch.parseRequest(req.body?.request));
    api.post('/api/batches', async (req) => batch.createBatch(req.body || {}, actor(req)));
    api.get('/api/batches', async () => batch.listBatches());
    api.get('/api/batches/:id', async (req) => batch.getBatch(id(req)));
    api.get('/api/batches/:id/review', async (req) => manager.batchReview(id(req)));
    api.get('/api/automation', async () => batch.getAutomation());
    api.put('/api/automation', async (req) => batch.setAutomation(req.body || {}, actor(req)));

    // ---------------- jobs
    api.get('/api/jobs', async (req) => jobs.listJobs({ status: req.query.status, limit: Number(req.query.limit) || 50 }));
    api.get('/api/jobs/:id', async (req) => jobs.getJob(Number(id(req))) ?? Promise.reject(httpError(404, 'Job not found')));
    api.post('/api/jobs/:id/retry', async (req) => { jobs.retryJob(Number(id(req))); return jobs.getJob(Number(id(req))); });

    // ---------------- social accounts & publishing
    api.get('/api/social/accounts', async () => publishing.accountStatus().map((a) => ({ ...a, metrics: publishing.PLATFORMS[a.id].metrics })));
    api.get('/api/social/:platform/connect', async (req) => ({ url: publishing.authorizeUrl(req.params.platform) }));
    api.get('/api/social/:platform/callback', async (req, reply) => {
      try {
        const r = await publishing.handleCallback(req.params.platform, req.query);
        return reply.redirect(`/settings?connected=${encodeURIComponent(r.platform)}`);
      } catch (e) {
        return reply.redirect(`/settings?connect_error=${encodeURIComponent(e.message)}`);
      }
    });
    api.delete('/api/social/:platform', async (req) => { publishing.disconnect(req.params.platform); return { ok: true }; });
    api.get('/api/publications', async (req) => publishing.listPublications(req.query));
    api.post('/api/publications', async (req) => publishing.schedule(req.body || {}, actor(req)));
    api.post('/api/publications/:id/cancel', async (req) => { publishing.cancel(id(req), actor(req)); return { ok: true }; });
    api.post('/api/publications/:id/retry', async (req) => publishing.retryPublication(id(req), actor(req)));

    // ---------------- analytics & AI manager
    api.post('/api/analytics/sync', async () => ({ jobId: jobs.enqueue('analytics-sync', {}, { maxAttempts: 2 }) }));
    api.post('/api/analytics/import', async (req) => {
      const { csv, rows, platform } = req.body || {};
      const data = csv ? business.parseCsv(csv) : rows;
      return business.recordMetrics((data || []).map((r) => ({ platform, ...r })), 'csv');
    });
    api.get('/api/analytics/accounts', async () => getDb().prepare('SELECT * FROM account_snapshots ORDER BY date DESC LIMIT 200').all());
    api.post('/api/analytics/accounts', async (req) => {
      const { platform, date, followers } = req.body || {};
      if (!publishing.PLATFORMS[platform] || !/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !(Number(followers) >= 0)) throw httpError(400, 'platform, date (YYYY-MM-DD) and followers required');
      getDb().prepare(`INSERT INTO account_snapshots (platform, date, followers, total_views, source) VALUES (?,?,?,?,?)
        ON CONFLICT(platform, date) DO UPDATE SET followers=excluded.followers, source=excluded.source`).run(platform, date, Number(followers), null, 'manual');
      return { ok: true };
    });
    api.get('/api/manager/dashboard', async () => manager.dashboard());
    api.get('/api/manager/analysis', async (req) => manager.analyze(req.query));
    api.get('/api/manager/videos', async () => manager.videoTable());
    api.get('/api/experiments', async () => manager.listExperiments());
    api.get('/api/experiments/variables', async () => manager.EXPERIMENT_VARIABLES);
    api.post('/api/experiments', async (req) => manager.createExperiment(req.body || {}, actor(req)));
    api.post('/api/experiments/:id/evaluate', async (req) => manager.evaluateExperiment(id(req), req.body || {}, actor(req)));
    api.get('/api/reports', async () => manager.listReports());
    api.post('/api/reports', async (req) => manager.generateReport(req.body || {}, actor(req)));
    api.get('/api/reports/:id', async (req) => manager.getReport(id(req)));

    // ---------------- monetization
    api.get('/api/monetization', async (req) => business.monetizationSummary(req.query.month));
    api.post('/api/revenue', async (req) => business.addRevenue(req.body || {}, actor(req)));
    api.delete('/api/revenue/:id', async (req) => { business.deleteRevenue(Number(id(req)), actor(req)); return { ok: true }; });
    api.put('/api/targets/:month', async (req) => { business.setTarget(req.params.month, req.body || {}); return { ok: true }; });
    api.post('/api/sponsors', async (req) => { business.upsertSponsor(req.body || {}); return { ok: true }; });
    api.post('/api/affiliates', async (req) => { business.upsertAffiliate(req.body || {}); return { ok: true }; });

    // ---------------- settings & audit
    api.get('/api/settings', async () => ({
      settings: allSettings(), ai: { available: scripts.aiAvailable(), backend: aiBackend(), model: aiBackend() === 'anthropic' ? config.anthropicModel : aiBackend() === 'omniroute' ? 'omniroute (fast / coding / strong)' : null, usage: usageSummary(7) },
      env: { PUBLIC_BASE_URL: config.publicBaseUrl || null, tokenEncryption: config.encryptionKey ? 'TOKEN_ENCRYPTION_KEY' : 'storage/secrets/token.key' },
    }));
    api.put('/api/settings', async (req) => {
      const body = req.body || {};
      for (const [k, v] of Object.entries(body)) {
        if (!SETTINGS_KEYS.has(k)) throw httpError(400, `Unknown setting ${k}`);
        if (k === 'auto_publish' && v === true) {
          if (body.confirm !== 'ENABLE AUTO PUBLISH') throw httpError(400, 'Type ENABLE AUTO PUBLISH to confirm automatic publishing.');
          if (!publishing.accountStatus().some((a) => a.status === 'connected')) throw httpError(409, 'Connect at least one platform account before enabling automatic publishing.');
        }
        if (k === 'manual_approval' && v === false && body.confirm !== 'DISABLE MANUAL APPROVAL') throw httpError(400, 'Type DISABLE MANUAL APPROVAL to confirm.');
      }
      for (const [k, v] of Object.entries(body)) if (k !== 'confirm') { setSetting(k, v); audit(actor(req), 'setting.changed', k, { value: v }); }
      return allSettings();
    });
    api.get('/api/audit', async () => getDb().prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 200').all());

    // ---------------- media (owner only)
    api.get('/media/*', async (req, reply) => sendMedia(req, reply, req.params['*']));
  });

  // Signed, time-limited public media links (Instagram must fetch the video from a public URL).
  app.get('/public-media/*', async (req, reply) => {
    const rel = req.params['*'];
    if (!auth.verifyMediaSignature(rel, req.query.exp, req.query.sig)) throw httpError(403, 'Invalid or expired link');
    return sendMedia(req, reply, rel);
  });

  // ---------------------------------------------------------------- web UI
  const dist = path.join(ROOT, 'web', 'dist');
  if (existsSync(dist)) {
    await app.register(fastifyStatic, { root: dist });
    app.setNotFoundHandler((req, reply) => {
      if (req.raw.url.startsWith('/api/') || req.raw.url.startsWith('/media/')) return reply.code(404).send({ error: 'Not found' });
      return reply.type('text/html').sendFile('index.html');
    });
  }
  return app;
}

const TYPES = { '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.flac': 'audio/flac', '.srt': 'application/x-subrip; charset=utf-8', '.json': 'application/json' };

/** Streams a file from storage with HTTP Range support (needed for video seeking on iPhone Safari). */
function sendMedia(req, reply, rel) {
  const file = path.resolve(config.storage, rel);
  if (!file.startsWith(path.resolve(config.storage) + path.sep) || rel.includes('secrets') || /\.sqlite/.test(rel)) throw httpError(403, 'Forbidden');
  if (!existsSync(file) || !statSync(file).isFile()) throw httpError(404, 'Not found');
  const size = statSync(file).size;
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  reply.header('accept-ranges', 'bytes').header('content-type', type).header('cache-control', 'private, max-age=300');
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (range) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    if (!range[1]) end = size - 1;
    if (start >= size || start < 0 || end >= size || start > end) return reply.code(416).header('content-range', `bytes */${size}`).send();
    reply.code(206).header('content-range', `bytes ${start}-${end}/${size}`).header('content-length', end - start + 1);
    return reply.send(createReadStream(file, { start, end }));
  }
  reply.header('content-length', size);
  return reply.send(createReadStream(file));
}
