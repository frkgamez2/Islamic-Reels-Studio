// AI Social Media Manager — analysis built ONLY on real analytics stored in the metrics table
// (platform APIs or the owner's own exports). Nothing here estimates or invents numbers:
// when the sample is too small, the output says so instead of drawing a conclusion.
import { randomUUID } from 'node:crypto';
import { aiBackend, chat } from './omniroute.js';
import { getDb, now, parseJson, getSetting, audit } from './db.js';
import { httpError } from './auth.js';
import { config } from './config.js';
import { PLATFORMS } from './publishing.js';

export const MIN = { platformCompare: 3, group: 2, postingTimes: 10, perBucket: 3, recommendations: 5, experimentArm: 3 };


const median = (xs) => {
  const a = xs.filter((x) => x != null && Number.isFinite(x)).sort((p, q) => p - q);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const mean = (xs) => { const a = xs.filter((x) => x != null && Number.isFinite(x)); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null; };
const pct = (x) => (x == null ? '—' : `${(x * 100).toFixed(1)}%`);
const tz = () => getSetting('timezone') || 'America/Toronto';

function localParts(iso) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz(), hour: 'numeric', hourCycle: 'h23', weekday: 'short' });
  const parts = Object.fromEntries(f.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return { hour: Number(parts.hour), weekday: parts.weekday };
}

/**
 * One row per published video with its latest real metrics + how it was produced.
 * YouTube Analytics rows are per-day and summed; API snapshots / CSV exports are lifetime totals (latest wins).
 */
export function videoTable({ since, until } = {}) {
  const db = getDb();
  const pubs = db.prepare(`SELECT p.*, pr.title, pr.format, pr.template, pr.spec, r.qc FROM publications p
    JOIN projects pr ON pr.id = p.project_id LEFT JOIN renders r ON r.id = p.render_id
    WHERE p.status='published' ${since ? 'AND p.published_at >= ?' : ''} ${until ? 'AND p.published_at < ?' : ''}`).all(...[since, until].filter(Boolean));
  const mrows = db.prepare('SELECT * FROM metrics WHERE publication_id=? ORDER BY date');
  const hookRow = db.prepare('SELECT text, approach, total FROM hook_candidates WHERE project_id=? AND selected=1 ORDER BY id DESC LIMIT 1');
  return pubs.map((p) => {
    const ms = mrows.all(p.id);
    const spec = parseJson(p.spec, {});
    const qc = parseJson(p.qc, {});
    const prod = qc.production || {};
    let m = null;
    if (ms.length) {
      const daily = ms.filter((r) => r.source === 'youtube-analytics-api');
      const snap = ms.filter((r) => !daily.includes(r)).at(-1);
      const sum = (k) => (daily.some((r) => r[k] != null) ? daily.reduce((s, r) => s + (r[k] || 0), 0) : null);
      const wavg = (k) => { const v = daily.filter((r) => r[k] != null && r.views); const w = v.reduce((s, r) => s + r.views, 0); return w ? v.reduce((s, r) => s + r[k] * r.views, 0) / w : null; };
      const base = daily.length ? { views: sum('views'), likes: sum('likes'), comments: sum('comments'), shares: sum('shares'), saves: sum('saves'), followers_gained: sum('followers_gained'),
        avg_watch_s: wavg('avg_watch_s'), retention: wavg('retention'), completion: wavg('completion'), skip_rate: wavg('skip_rate'), reach: sum('reach') } : {};
      m = { ...base };
      if (snap) for (const k of ['views', 'likes', 'comments', 'shares', 'saves', 'followers_gained', 'avg_watch_s', 'retention', 'completion', 'skip_rate', 'reach']) if (snap[k] != null) m[k] = snap[k];
    }
    const durationS = prod.durationS ?? qc.media?.durationS ?? null;
    let retention = m?.retention ?? null, retentionSource = retention != null ? 'platform' : null;
    if (retention == null && m?.avg_watch_s != null && durationS) { retention = Math.min(1.5, m.avg_watch_s / durationS); retentionSource = 'avg-watch÷duration'; }
    const interactions = m ? ['likes', 'comments', 'shares', 'saves'].reduce((s, k) => s + (m[k] || 0), 0) : null;
    const hk = hookRow.get(p.project_id);
    const when = p.published_at ? localParts(p.published_at) : {};
    return {
      publicationId: p.id, projectId: p.project_id, platform: p.platform, title: p.title, remoteUrl: p.remote_url, publishedAt: p.published_at,
      hasMetrics: !!m && m.views != null, ...(m || {}), retention, retentionSource,
      engagementRate: m?.views ? interactions / m.views : null, shareRate: m?.views && m.shares != null ? m.shares / m.views : null,
      saveRate: m?.views && m.saves != null ? m.saves / m.views : null, watchTimeS: m?.views && m.avg_watch_s != null ? m.views * m.avg_watch_s : null,
      format: p.format, style: p.template, topic: spec.topic ?? prod.topic ?? null, variant: p.variant,
      hook: spec.hook?.text ?? hk?.text ?? null, hookApproach: spec.hook?.approach ?? hk?.approach ?? prod.hookApproach ?? null, hookScore: hk?.total ?? null,
      durationS, firstRecitationS: prod.firstRecitationS ?? null, hookWords: prod.hookWords ?? (spec.hook?.text ? spec.hook.text.split(/\s+/).length : 0),
      minArabicPx: prod.minArabicPx ?? null, hour: when.hour ?? null, weekday: when.weekday ?? null,
    };
  });
}

function groupBy(videos, key, { minN = MIN.group } = {}) {
  const m = new Map();
  for (const v of videos) { const k = v[key]; if (k == null) continue; (m.get(k) || m.set(k, []).get(k)).push(v); }
  return [...m.entries()].map(([k, vs]) => ({
    key: k, n: vs.length, enough: vs.length >= minN, medianViews: median(vs.map((v) => v.views)), avgRetention: mean(vs.map((v) => v.retention)),
    engagementRate: mean(vs.map((v) => v.engagementRate)), shareRate: mean(vs.map((v) => v.shareRate)), saveRate: mean(vs.map((v) => v.saveRate)),
  })).sort((a, b) => (b.medianViews ?? -1) - (a.medianViews ?? -1));
}

/** Over/under-performers relative to the median of the same platform (platforms are never compared raw). */
function relativePerformance(videos) {
  const out = [];
  for (const [platform, vs] of Object.entries(Object.groupBy(videos, (v) => v.platform))) {
    if (vs.length < MIN.platformCompare) continue;
    const mv = median(vs.map((v) => v.views)), mr = median(vs.map((v) => v.retention));
    for (const v of vs) {
      const viewIdx = mv ? v.views / mv : null, retIdx = mr && v.retention != null ? v.retention / mr : null;
      const score = mean([viewIdx, retIdx].filter((x) => x != null));
      out.push({ ...v, platformMedianViews: mv, viewIndex: viewIdx, retentionIndex: retIdx, score,
        verdict: score == null ? 'unknown' : score >= 1.5 ? 'over' : score <= 0.6 ? 'under' : 'typical' });
    }
  }
  return out;
}

/** Concrete, evidence-backed reasons a video underperformed, from how it was produced vs the winners. */
function diagnose(v, winners, recentTopics) {
  const reasons = [];
  const wFirst = median(winners.map((w) => w.firstRecitationS)), wHook = median(winners.map((w) => w.hookWords)), wDur = median(winners.map((w) => w.durationS));
  if (v.retention != null && v.retention < 0.35) reasons.push({ issue: 'Viewers left early', evidence: `Retention ${pct(v.retention)} (${v.retentionSource}).`, fix: 'Tighten the first 2 seconds: show the strongest line immediately and start recitation sooner.' });
  if (v.skip_rate != null && v.skip_rate > 0.5) reasons.push({ issue: 'Skipped quickly', evidence: `Platform-reported skip rate ${pct(v.skip_rate)}.`, fix: 'Open on movement and the hook text in frame 1; avoid a slow fade-in.' });
  if (v.firstRecitationS != null && wFirst != null && v.firstRecitationS > wFirst + 1.5) reasons.push({ issue: 'Slow opening', evidence: `Recitation starts at ${v.firstRecitationS.toFixed(1)}s vs ${wFirst.toFixed(1)}s in your top videos.`, fix: 'Shorten the hook card or lead-in so the recitation begins earlier.' });
  if (v.hookWords && wHook != null && v.hookWords > Math.max(12, wHook + 4)) reasons.push({ issue: 'Hook too long', evidence: `${v.hookWords} words vs ${wHook} in your top videos.`, fix: 'Cut the hook to one short line (≤ 10 words).' });
  if (v.durationS && wDur && v.durationS > wDur * 1.35 && v.retention != null && v.retention < 0.5) reasons.push({ issue: 'Pacing / length', evidence: `${v.durationS.toFixed(0)}s vs ${wDur.toFixed(0)}s median for winners, with ${pct(v.retention)} retention.`, fix: 'Use fewer verses per reel or a shorter reflection.' });
  if (v.minArabicPx != null && v.minArabicPx < 60) reasons.push({ issue: 'Subtitle size', evidence: `Arabic shrank to ${v.minArabicPx}px to fit a long verse.`, fix: 'Split long verses into separate reels or show Arabic-only for long ayahs.' });
  if (v.topic && recentTopics.filter((t) => t === v.topic).length >= 3) reasons.push({ issue: 'Repetitive topic', evidence: `"${v.topic}" was used ${recentTopics.filter((t) => t === v.topic).length} times in the last ${recentTopics.length} uploads.`, fix: 'Rotate topics — alternate with your best-performing other themes.' });
  if (!reasons.length) reasons.push({ issue: 'No clear production cause', evidence: 'Its hook, opening, length and subtitles match your winners.', fix: 'Likely topic/timing or distribution variance — keep it in the sample before changing course.' });
  return reasons;
}

/** Best posting windows from the owner's own published videos (local time). */
function postingTimes(videos) {
  const withViews = videos.filter((v) => v.views != null && v.hour != null);
  if (withViews.length < MIN.postingTimes) return { enough: false, note: `Need at least ${MIN.postingTimes} published videos with analytics to suggest posting times (have ${withViews.length}).`, windows: [] };
  const buckets = groupBy(withViews.map((v) => ({ ...v, window: `${String(Math.floor(v.hour / 3) * 3).padStart(2, '0')}:00–${String(Math.floor(v.hour / 3) * 3 + 3).padStart(2, '0')}:00` })), 'window', { minN: MIN.perBucket });
  const days = groupBy(withViews, 'weekday', { minN: MIN.perBucket });
  return { enough: true, timezone: tz(), windows: buckets, weekdays: days, best: buckets.find((b) => b.enough) ?? null };
}

function trends() {
  const db = getDb();
  const snaps = db.prepare('SELECT * FROM account_snapshots ORDER BY date').all();
  const byPlatform = Object.groupBy(snaps, (s) => s.platform);
  const followers = Object.entries(byPlatform).map(([platform, rows]) => {
    const last = rows.at(-1);
    const at = (days) => { const cut = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10); return [...rows].reverse().find((r) => r.date <= cut); };
    const w = at(7), mo = at(30);
    return { platform, followers: last.followers, date: last.date, change7d: w ? last.followers - w.followers : null, change30d: mo ? last.followers - mo.followers : null };
  });
  const week = (offset) => {
    const end = new Date(Date.now() - offset * 7 * 864e5), start = new Date(+end - 7 * 864e5);
    const vs = videoTable({ since: start.toISOString(), until: end.toISOString() }).filter((v) => v.hasMetrics);
    return { videos: vs.length, medianViews: median(vs.map((v) => v.views)), avgRetention: mean(vs.map((v) => v.retention)), engagementRate: mean(vs.map((v) => v.engagementRate)) };
  };
  const cur = week(0), prev = week(1);
  let direction = 'insufficient-data';
  if (cur.videos >= 2 && prev.videos >= 2 && cur.medianViews != null && prev.medianViews) {
    const ch = cur.medianViews / prev.medianViews - 1;
    direction = ch > 0.15 ? 'growing' : ch < -0.15 ? 'declining' : 'flat';
  }
  return { followers, thisWeek: cur, lastWeek: prev, direction };
}

/** Full analysis. Every claim carries its sample size; nothing is reported below the minimums. */
export function analyze({ since, until } = {}) {
  const all = videoTable({ since, until });
  const videos = all.filter((v) => v.hasMetrics);
  const published = all.length;
  const dataQuality = Object.keys(PLATFORMS).map((p) => {
    const vs = all.filter((v) => v.platform === p);
    return { platform: p, published: vs.length, withMetrics: vs.filter((v) => v.hasMetrics).length, withRetention: vs.filter((v) => v.retention != null).length, available: PLATFORMS[p].metrics };
  });
  if (!videos.length) {
    return { enough: false, published, videos: [], dataQuality, trends: trends(), working: [], notWorking: [], recommendations: [],
      note: published ? 'Videos are published but no analytics have been synced or imported yet. Sync connected accounts or import a CSV export.' : 'No published videos with analytics yet — the manager only reports on real data, so there is nothing to analyse.' };
  }
  const rel = relativePerformance(videos);
  const winners = rel.filter((v) => v.verdict === 'over');
  const losers = rel.filter((v) => v.verdict === 'under');
  const recentTopics = [...all].sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || '')).slice(0, 6).map((v) => v.topic).filter(Boolean);
  const byApproach = groupBy(videos, 'hookApproach'), byTopic = groupBy(videos, 'topic'), byFormat = groupBy(videos, 'format'), byStyle = groupBy(videos, 'style'), byPlatform = groupBy(videos, 'platform', { minN: 1 });
  const ranked = [...rel].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const hooks = videos.filter((v) => v.hook && v.retention != null).sort((a, b) => b.retention - a.retention);
  const quickSkips = videos.filter((v) => (v.skip_rate != null && v.skip_rate > 0.5) || (v.retention != null && v.retention < 0.3));

  const working = [], notWorking = [], recs = [];
  const goodGroups = (groups, label) => {
    const ok = groups.filter((g) => g.enough && g.medianViews != null);
    if (ok.length < 2) return;
    const [best] = ok, worst = ok.at(-1);
    if (best.medianViews > worst.medianViews * 1.3) {
      working.push({ area: label, finding: `${best.key}`, evidence: `median ${Math.round(best.medianViews)} views, retention ${pct(best.avgRetention)} (n=${best.n})` });
      notWorking.push({ area: label, finding: `${worst.key}`, evidence: `median ${Math.round(worst.medianViews)} views, retention ${pct(worst.avgRetention)} (n=${worst.n})` });
      recs.push({ priority: 2, action: `Make more "${best.key}" ${label.toLowerCase()} and fewer "${worst.key}".`, evidence: `${(best.medianViews / worst.medianViews).toFixed(1)}× median views (n=${best.n} vs ${worst.n}).` });
    }
  };
  goodGroups(byApproach, 'Hook approach');
  goodGroups(byTopic, 'Topic');
  goodGroups(byFormat, 'Format');
  goodGroups(byStyle, 'Visual style');
  for (const v of winners.slice(0, 3)) working.push({ area: 'Video', finding: v.title, evidence: `${v.viewIndex?.toFixed(1)}× ${v.platform} median views${v.retention != null ? `, ${pct(v.retention)} retention` : ''}` });
  const diagnoses = losers.map((v) => ({ publicationId: v.publicationId, title: v.title, platform: v.platform, reasons: diagnose(v, winners.length ? winners : ranked.slice(0, 3), recentTopics) }));
  for (const d of diagnoses) for (const r of d.reasons.slice(0, 2)) notWorking.push({ area: r.issue, finding: d.title, evidence: r.evidence, fix: r.fix });
  // aggregate diagnoses into prioritized recommendations
  const issueCounts = Object.entries(Object.groupBy(diagnoses.flatMap((d) => d.reasons), (r) => r.issue)).filter(([k]) => k !== 'No clear production cause');
  for (const [issue, rs] of issueCounts.sort((a, b) => b[1].length - a[1].length)) recs.push({ priority: rs.length >= 2 ? 1 : 2, action: rs[0].fix, evidence: `${issue} in ${rs.length} underperforming video(s).` });
  const pt = postingTimes(videos);
  if (pt.best) recs.push({ priority: 3, action: `Schedule more posts in ${pt.best.key} (${pt.timezone}).`, evidence: `Median ${Math.round(pt.best.medianViews)} views in that window (n=${pt.best.n}).` });
  const enough = videos.length >= MIN.recommendations;
  return {
    enough, published, analysed: videos.length, note: enough ? null : `Only ${videos.length} video(s) have analytics — patterns below are early signals, not conclusions (need ${MIN.recommendations}+).`,
    totals: totals(videos), byPlatform, byApproach, byTopic, byFormat, byStyle,
    best: ranked.slice(0, 5), worst: ranked.slice(-5).reverse(), hooks: { best: hooks.slice(0, 5), worst: hooks.slice(-5).reverse() },
    quickSkips, overperformers: winners, underperformers: losers, diagnoses, postingTimes: pt, trends: trends(),
    working, notWorking, recommendations: enough ? recs.sort((a, b) => a.priority - b.priority) : recs.map((r) => ({ ...r, tentative: true })), dataQuality,
  };
}

function totals(videos) {
  const s = (k) => videos.reduce((t, v) => t + (v[k] || 0), 0);
  const views = s('views');
  const followers = getDb().prepare('SELECT platform, followers FROM account_snapshots a WHERE date = (SELECT MAX(date) FROM account_snapshots b WHERE b.platform=a.platform)').all();
  return {
    views, likes: s('likes'), comments: s('comments'), shares: s('shares'), saves: s('saves'), followersGained: s('followers_gained'),
    watchTimeHours: videos.some((v) => v.watchTimeS != null) ? s('watchTimeS') / 3600 : null,
    engagementRate: views ? (s('likes') + s('comments') + s('shares') + s('saves')) / views : null, avgRetention: mean(videos.map((v) => v.retention)),
    followers: followers.length ? followers.reduce((t, f) => t + (f.followers || 0), 0) : null, followersByPlatform: followers,
  };
}

/** Compare the platforms for one batch: which platform served each video best, and patterns across the batch. */
export function batchReview(batchId) {
  const ids = new Set(getDb().prepare('SELECT id FROM projects WHERE batch_id=?').all(batchId).map((r) => r.id));
  if (!ids.size) throw httpError(404, 'Batch not found or empty');
  const vs = videoTable().filter((v) => ids.has(v.projectId) && v.hasMetrics);
  if (!vs.length) return { batchId, enough: false, note: 'No analytics for this batch yet.' };
  return { batchId, enough: vs.length >= 4, byPlatform: groupBy(vs, 'platform', { minN: 1 }), byApproach: groupBy(vs, 'hookApproach', { minN: 1 }),
    byTopic: groupBy(vs, 'topic', { minN: 1 }), videos: vs.sort((a, b) => (b.views || 0) - (a.views || 0)) };
}

// ------------------------------------------------------------------ dashboard
export function dashboard() {
  const a = analyze();
  const db = getDb();
  const scheduled = db.prepare("SELECT p.*, pr.title FROM publications p JOIN projects pr ON pr.id=p.project_id WHERE p.status IN ('scheduled','publishing','retrying') ORDER BY scheduled_at").all();
  const errors = db.prepare("SELECT p.*, pr.title FROM publications p JOIN projects pr ON pr.id=p.project_id WHERE p.status IN ('failed','blocked','retrying') OR (p.status='published' AND p.error IS NOT NULL) ORDER BY created_at DESC LIMIT 20").all();
  const recentPublished = db.prepare("SELECT p.*, pr.title FROM publications p JOIN projects pr ON pr.id=p.project_id WHERE p.status='published' ORDER BY published_at DESC LIMIT 20").all();
  const latestReports = db.prepare('SELECT id, kind, period_start, period_end, provider, created_at FROM reports ORDER BY created_at DESC LIMIT 6').all();
  return { analysis: a, scheduled, errors, recentPublished, reports: latestReports, experiments: listExperiments() };
}

// ------------------------------------------------------------------ experiments (test and learn)
export const EXPERIMENT_VARIABLES = {
  hook_approach: { label: 'Hook approach', example: ['question', 'struggle'] },
  duration: { label: 'Length (verses per reel)', example: ['short', 'long'] },
  format: { label: 'Format', example: ['recitation-arabic-english', 'recitation-hook'] },
  style: { label: 'Visual style', example: ['night-sky', 'rain-window'] },
  opening: { label: 'Opening (hook card vs straight into recitation)', example: ['hook-card', 'cold-open'] },
};

export function createExperiment({ name, hypothesis, variable, variants, metric = 'retention' }, actor) {
  if (!EXPERIMENT_VARIABLES[variable]) throw httpError(400, `variable must be one of ${Object.keys(EXPERIMENT_VARIABLES).join(', ')}`);
  if (!Array.isArray(variants) || variants.length < 2) throw httpError(400, 'At least two variants are required');
  if (!['retention', 'views', 'engagementRate', 'shareRate', 'saveRate'].includes(metric)) throw httpError(400, 'Unsupported metric');
  const running = getDb().prepare("SELECT id FROM experiments WHERE variable=? AND status='running'").get(variable);
  if (running) throw httpError(409, 'An experiment on this variable is already running — conclude it first so results stay clean.');
  const id = randomUUID();
  getDb().prepare('INSERT INTO experiments (id, name, hypothesis, variable, variants, metric, status, created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(id, name || `${EXPERIMENT_VARIABLES[variable].label} test`, hypothesis ?? null, variable, JSON.stringify(variants.map(String)), metric, 'running', now());
  audit(actor, 'experiment.created', id, { variable, variants });
  return getExperiment(id);
}

export function getExperiment(id) {
  const e = getDb().prepare('SELECT * FROM experiments WHERE id=?').get(id);
  if (!e) throw httpError(404, 'Experiment not found');
  const assignments = getDb().prepare('SELECT * FROM experiment_assignments WHERE experiment_id=?').all(id);
  return { ...e, variants: parseJson(e.variants, []), result: parseJson(e.result, null), assignments };
}

export function listExperiments() {
  return getDb().prepare('SELECT id FROM experiments ORDER BY created_at DESC').all().map((r) => getExperiment(r.id));
}

/** Balanced assignment: the variant with the fewest projects so far. */
export function nextVariant(experimentId) {
  const e = getExperiment(experimentId);
  if (e.status !== 'running') throw httpError(409, 'Experiment is not running');
  const counts = Object.fromEntries(e.variants.map((v) => [v, 0]));
  for (const a of e.assignments) counts[a.variant] = (counts[a.variant] || 0) + 1;
  return e.variants.reduce((best, v) => (counts[v] < counts[best] ? v : best), e.variants[0]);
}

export function assignVariant(experimentId, projectId, preset) {
  const e = getExperiment(experimentId);
  if (e.status !== 'running') throw httpError(409, 'Experiment is not running');
  const existing = e.assignments.find((a) => a.project_id === projectId);
  if (existing) return existing.variant;
  if (preset && !e.variants.includes(preset)) throw httpError(400, 'Unknown variant');
  const variant = preset || nextVariant(experimentId);
  getDb().prepare('INSERT INTO experiment_assignments (experiment_id, project_id, variant) VALUES (?,?,?)').run(experimentId, projectId, variant);
  return variant;
}

/** Evaluate with real metrics only. Declares a winner only with ≥3 measured videos per arm and a ≥10% relative lead. */
export function evaluateExperiment(id, { conclude = false } = {}, actor = 'owner') {
  const e = getExperiment(id);
  const byProject = Object.groupBy(videoTable().filter((v) => v.hasMetrics), (v) => v.projectId);
  const arms = e.variants.map((variant) => {
    const vs = e.assignments.filter((a) => a.variant === variant).flatMap((a) => byProject[a.project_id] || []);
    const vals = vs.map((v) => v[e.metric]).filter((x) => x != null);
    return { variant, assigned: e.assignments.filter((a) => a.variant === variant).length, measured: vals.length, value: e.metric === 'views' ? median(vals) : mean(vals) };
  });
  const ready = arms.every((a) => a.measured >= MIN.experimentArm);
  let winner = null, verdict;
  if (!ready) verdict = `Not enough data yet — each variant needs ${MIN.experimentArm}+ published videos with ${e.metric} (have ${arms.map((a) => `${a.variant}: ${a.measured}`).join(', ')}).`;
  else {
    const sorted = [...arms].sort((a, b) => b.value - a.value);
    const lead = sorted[1].value ? sorted[0].value / sorted[1].value - 1 : null;
    if (lead != null && lead >= 0.1) { winner = sorted[0].variant; verdict = `"${winner}" leads on ${e.metric} by ${(lead * 100).toFixed(0)}%.`; }
    else verdict = 'No meaningful difference between variants (< 10%).';
  }
  const result = { arms, ready, winner, verdict, evaluatedAt: now() };
  getDb().prepare('UPDATE experiments SET result=?, status=?, concluded_at=? WHERE id=?')
    .run(JSON.stringify(result), conclude ? 'concluded' : e.status, conclude ? now() : e.concluded_at, id);
  if (conclude) audit(actor, 'experiment.concluded', id, { winner });
  return getExperiment(id);
}

// ------------------------------------------------------------------ weekly / monthly reports
export async function generateReport({ kind = 'weekly', end = new Date() } = {}, actor = 'owner') {
  const days = kind === 'monthly' ? 30 : 7;
  const endD = new Date(end), startD = new Date(+endD - days * 864e5);
  const a = analyze({ since: startD.toISOString(), until: endD.toISOString() });
  const all = analyze(); // longer window for patterns
  const nextTopics = (all.byTopic || []).filter((g) => g.enough).slice(0, 3).map((g) => g.key);
  const nextApproaches = (all.byApproach || []).filter((g) => g.enough).slice(0, 2).map((g) => g.key);
  const content = {
    period: { start: startD.toISOString().slice(0, 10), end: endD.toISOString().slice(0, 10), kind },
    dataNote: a.note, totals: a.totals ?? null, trends: a.trends,
    best: (a.best || []).slice(0, 3).map(slim), worst: (a.worst || []).slice(0, 3).map(slim),
    why: a.diagnoses || [], hooksThatWorked: (a.hooks?.best || []).slice(0, 3).map(slim), topicsThatWorked: (a.byTopic || []).filter((g) => g.enough).slice(0, 3),
    working: a.working, notWorking: a.notWorking,
    whatToChange: (a.recommendations || []).slice(0, 5),
    nextWeek: {
      topics: nextTopics.length ? nextTopics : null, hookApproaches: nextApproaches.length ? nextApproaches : null,
      experiments: listExperiments().filter((e) => e.status === 'running').map((e) => e.name),
      note: nextTopics.length ? 'Based on your best-performing topics and hook approaches.' : 'Not enough data to rank topics yet — keep rotating themes and run one experiment at a time.',
    },
    plan: buildPlan(a),
  };
  let narrative = null, provider = 'deterministic';
  const backend = aiBackend();
  if (backend === 'anthropic' && a.analysed) {
    try { narrative = await claudeNarrative(content); provider = config.anthropicModel; } catch { narrative = null; }
  } else if (backend === 'omniroute' && a.analysed) {
    try {
      const r = await chat({ tier: 'coding', purpose: 'report', system: NARRATIVE_SYSTEM, user: JSON.stringify(content), maxTokens: 2000 });
      narrative = r.text.trim() || null;
      provider = `omniroute:${r.provider}/${r.model}`;
    } catch { narrative = null; }
  }
  const id = randomUUID();
  getDb().prepare('INSERT INTO reports (id, kind, period_start, period_end, content, provider, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(id, kind, content.period.start, content.period.end, JSON.stringify({ ...content, narrative }), provider, now());
  audit(actor, 'report.generated', id, { kind });
  return getReport(id);
}

function slim(v) {
  return { title: v.title, platform: v.platform, views: v.views, retention: v.retention, engagementRate: v.engagementRate, hook: v.hook, hookApproach: v.hookApproach, topic: v.topic, url: v.remoteUrl };
}

function buildPlan(a) {
  const plan = [];
  for (const r of (a.recommendations || []).slice(0, 4)) plan.push({ priority: plan.length + 1, step: r.action, why: r.evidence });
  if (!a.analysed) plan.push({ priority: 1, step: 'Connect accounts and sync analytics (or import CSV exports) so the manager has real data.', why: 'No analytics yet.' });
  if (!listExperiments().some((e) => e.status === 'running')) plan.push({ priority: plan.length + 1, step: 'Start one experiment (e.g. hook approach: question vs struggle).', why: 'Testing one variable at a time is how the next batch improves.' });
  plan.push({ priority: plan.length + 1, step: 'Keep every reel accuracy-checked and rights-cleared before scheduling.', why: 'Growth never overrides accuracy.' });
  return plan;
}

const NARRATIVE_SYSTEM = 'You are the social media manager for an Islamic short-video channel. Write a concise, direct weekly report from the JSON facts. Use ONLY numbers present in the facts — never estimate or invent metrics. If data is insufficient, say so plainly. Never suggest fabricating religious content, fear-based hooks, or engagement bait. Plain text, short sections: Summary, What worked, What did not, Why, Next week.';

async function claudeNarrative(content) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic({ apiKey: config.anthropicKey });
  const res = await client.beta.messages.create({
    model: config.anthropicModel, max_tokens: 2000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    output_config: { effort: 'medium' },
    system: NARRATIVE_SYSTEM,
    messages: [{ role: 'user', content: JSON.stringify(content) }],
  });
  if (res.stop_reason === 'refusal') return null;
  return res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim() || null;
}

export function getReport(id) {
  const r = getDb().prepare('SELECT * FROM reports WHERE id=?').get(id);
  if (!r) throw httpError(404, 'Report not found');
  return { ...r, content: parseJson(r.content, {}) };
}

export function listReports() {
  return getDb().prepare('SELECT id, kind, period_start, period_end, provider, created_at FROM reports ORDER BY created_at DESC LIMIT 50').all();
}
