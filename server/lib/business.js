// Analytics (real platform data only) and monetization (actual revenue ledger, no estimates).
import { getDb, now, parseJson, audit } from './db.js';
import { httpError } from './auth.js';

// ------------------------------------------------------------------ analytics
const METRIC_COLS = ['views', 'reach', 'skip_rate', 'avg_watch_s', 'retention', 'completion', 'shares', 'saves', 'comments', 'likes', 'followers_gained'];

export function recordMetrics(rows, source) {
  if (!Array.isArray(rows) || !rows.length) throw httpError(400, 'No metric rows');
  const ins = getDb().prepare(`INSERT INTO metrics (publication_id, platform, remote_id, date, ${METRIC_COLS.join(',')}, source)
    VALUES (?,?,?,?,${METRIC_COLS.map(() => '?').join(',')},?) ON CONFLICT(platform, remote_id, date) DO UPDATE SET
    ${METRIC_COLS.map((c) => `${c}=excluded.${c}`).join(',')}, source=excluded.source`);
  let n = 0;
  for (const r of rows) {
    if (!r.platform || !r.remote_id || !/^\d{4}-\d{2}-\d{2}$/.test(r.date || '')) throw httpError(400, `Row ${n + 1}: platform, remote_id and date (YYYY-MM-DD) are required`);
    const pub = getDb().prepare('SELECT id FROM publications WHERE platform=? AND remote_id=?').get(r.platform, r.remote_id);
    ins.run(pub?.id ?? r.publication_id ?? null, r.platform, r.remote_id, r.date, ...METRIC_COLS.map((c) => (r[c] === '' || r[c] == null ? null : Number(r[c]))), source);
    n++;
  }
  audit('owner', 'metrics.recorded', source, { rows: n });
  return { recorded: n };
}

export function parseCsv(text) {
  const lines = String(text).trim().split(/\r?\n/);
  const head = lines.shift().split(',').map((h) => h.trim().toLowerCase());
  return lines.filter(Boolean).map((l) => {
    const cells = l.split(',').map((c) => c.trim());
    return Object.fromEntries(head.map((h, i) => [h, cells[i]]));
  });
}

/** Pull per-video stats for published YouTube videos (requires connected account with yt-analytics scope). */
export async function syncYouTube({ fetchImpl = fetch, tokenFn }) {
  const pubs = getDb().prepare("SELECT * FROM publications WHERE platform='youtube' AND status='published' AND remote_id IS NOT NULL").all();
  if (!pubs.length) return { synced: 0, note: 'No published YouTube videos yet.' };
  const token = await tokenFn();
  const end = new Date().toISOString().slice(0, 10);
  const rows = [];
  for (const p of pubs) {
    const start = p.published_at.slice(0, 10);
    const q = new URLSearchParams({ ids: 'channel==MINE', startDate: start, endDate: end, dimensions: 'day', filters: `video==${p.remote_id}`,
      metrics: 'views,averageViewDuration,averageViewPercentage,shares,comments,likes,subscribersGained' });
    const res = await fetchImpl(`https://youtubeanalytics.googleapis.com/v2/reports?${q}`, { headers: { authorization: `Bearer ${token}` } });
    const j = await res.json();
    if (!res.ok) throw new Error(`YouTube Analytics ${res.status}: ${JSON.stringify(j).slice(0, 200)}`);
    for (const [day, views, avd, avp, shares, comments, likes, subs] of j.rows || [])
      rows.push({ platform: 'youtube', remote_id: p.remote_id, date: day, views, avg_watch_s: avd, retention: avp / 100, shares, comments, likes, followers_gained: subs });
  }
  if (rows.length) recordMetrics(rows, 'youtube-analytics-api');
  return { synced: rows.length };
}

/** Aggregates per published video joined to its production metadata. */
export function performance() {
  const rows = getDb().prepare(`SELECT m.platform, m.remote_id, SUM(m.views) views, AVG(m.avg_watch_s) avg_watch_s, AVG(m.retention) retention,
      AVG(m.completion) completion, SUM(m.shares) shares, SUM(m.saves) saves, SUM(m.comments) comments, SUM(m.likes) likes,
      SUM(m.followers_gained) followers, p.project_id, pr.title, pr.format, pr.template, pr.spec
    FROM metrics m LEFT JOIN publications p ON p.id = m.publication_id LEFT JOIN projects pr ON pr.id = p.project_id
    GROUP BY m.platform, m.remote_id`).all();
  const videos = rows.map((r) => {
    const spec = parseJson(r.spec, {});
    return { ...r, spec: undefined, topic: spec.topic ?? null, hook: spec.hook?.text ?? null, style: r.template,
      shareRate: r.views ? (r.shares || 0) / r.views : null, saveRate: r.views ? (r.saves || 0) / r.views : null };
  });
  const group = (key) => {
    const m = new Map();
    for (const v of videos) {
      const k = v[key] ?? '—';
      const g = m.get(k) || { key: k, videos: 0, views: 0, shares: 0, saves: 0, retentionSum: 0, retentionN: 0 };
      g.videos++; g.views += v.views || 0; g.shares += v.shares || 0; g.saves += v.saves || 0;
      if (v.retention != null) { g.retentionSum += v.retention; g.retentionN++; }
      m.set(k, g);
    }
    return [...m.values()].map((g) => ({ key: g.key, videos: g.videos, views: g.views, avgViews: Math.round(g.views / g.videos),
      shareRate: g.views ? g.shares / g.views : null, saveRate: g.views ? g.saves / g.views : null,
      avgRetention: g.retentionN ? g.retentionSum / g.retentionN : null })).sort((a, b) => b.avgViews - a.avgViews);
  };
  const totals = videos.reduce((t, v) => ({ views: t.views + (v.views || 0), shares: t.shares + (v.shares || 0), saves: t.saves + (v.saves || 0),
    comments: t.comments + (v.comments || 0), followers: t.followers + (v.followers || 0) }), { views: 0, shares: 0, saves: 0, comments: 0, followers: 0 });
  return { videos, totals, byFormat: group('format'), byTopic: group('topic'), byHook: group('hook'), byStyle: group('style'), recommendations: recommendations(videos) };
}

/** Recommendations are derived only from real data and say so when data is insufficient. */
export function recommendations(videos) {
  const out = [];
  const withViews = videos.filter((v) => v.views > 0);
  if (withViews.length < 5)
    return [{ kind: 'data', text: `Only ${withViews.length} video(s) have analytics. Publish and sync at least 5 before drawing conclusions — no recommendations are invented.` }];
  const byRet = withViews.filter((v) => v.retention != null).sort((a, b) => b.retention - a.retention);
  if (byRet.length >= 3) out.push({ kind: 'retention', text: `Highest retention: "${byRet[0].title}" (${(byRet[0].retention * 100).toFixed(0)}%). Lowest: "${byRet.at(-1).title}" (${(byRet.at(-1).retention * 100).toFixed(0)}%). Compare their openings and length.` });
  const shares = withViews.filter((v) => v.shareRate != null).sort((a, b) => b.shareRate - a.shareRate);
  if (shares[0]) out.push({ kind: 'shares', text: `Most shared per view: "${shares[0].title}" (${(shares[0].shareRate * 100).toFixed(2)}%). Consider a series around its topic${shares[0].topic ? ` (${shares[0].topic})` : ''}.` });
  const hooks = withViews.filter((v) => v.hook).sort((a, b) => b.views - a.views);
  if (hooks.length >= 2) out.push({ kind: 'hooks', text: `Strongest hook so far: "${hooks[0].hook}" (${hooks[0].views.toLocaleString()} views).` });
  return out;
}

// ------------------------------------------------------------------ monetization
// Program facts as last checked; each must be verified in the platform dashboard (they change often).
export const PROGRAMS = [
  { id: 'ypp-fan', platform: 'YouTube', name: 'YouTube Partner Program — fan funding & Shopping tier', canada: 'available',
    requirements: '500 subscribers + 3 public uploads in 90 days + (3,000 public long-form watch hours in 12 months OR 3M public Shorts views in 90 days).',
    revenue: 'Channel memberships, Super Thanks/Chat/Stickers, Shopping — no ad revenue.', checked: '2026-12', source: 'https://support.google.com/youtube/answer/72851' },
  { id: 'ypp-ads', platform: 'YouTube', name: 'YouTube Partner Program — ad revenue (incl. Shorts revenue sharing)', canada: 'available',
    requirements: '1,000 subscribers + (4,000 public watch hours in 12 months OR 10M public Shorts views in 90 days). YouTube has announced Shorts revenue-sharing changes from 2027-02-01 — check YouTube Studio → Earn.',
    revenue: 'Share of Shorts Feed ad revenue + long-form ads.', checked: '2026-12', source: 'https://support.google.com/youtube/answer/72851' },
  { id: 'tiktok-crp', platform: 'TikTok', name: 'TikTok Creator Rewards Program', canada: 'not_listed',
    requirements: 'Official country list (per most current sources: US, UK, DE, JP, KR, FR, MX, BR) does not appear to include Canada. Check TikTok Studio before planning on it.',
    revenue: 'Per-qualified-view rewards for videos over 1 minute.', checked: '2026-12', source: 'TikTok Creator Academy' },
  { id: 'tiktok-other', platform: 'TikTok', name: 'TikTok Subscriptions / LIVE Gifts / Creator Marketplace', canada: 'verify',
    requirements: 'Availability and thresholds vary by region and account — verify in TikTok Studio → Monetization.', revenue: 'Fan support and brand deals.', checked: '2026-12', source: 'TikTok Studio' },
  { id: 'ig', platform: 'Instagram', name: 'Instagram Subscriptions / Gifts / Branded content', canada: 'verify',
    requirements: 'Professional account; eligibility shown in Professional Dashboard → Monetization status. Reels Play bonuses are discontinued.', revenue: 'Fan support and partnerships.', checked: '2026-12', source: 'Instagram Professional Dashboard' },
  { id: 'sponsors', platform: 'Direct', name: 'Ethical brand sponsorships', canada: 'available', requirements: 'Audience + media kit. Disclose paid partnerships (Competition Bureau Canada guidance).', revenue: 'Flat-fee integrations.', checked: '2026-12', source: 'Owner' },
  { id: 'products', platform: 'Direct', name: 'Original Islamic educational digital products', canada: 'available', requirements: 'Original, reviewed content (e.g. dua journals, Quran study planners). Religious accuracy review applies.', revenue: 'Product sales.', checked: '2026-12', source: 'Owner' },
];

const ETHICS = ['No riba/interest-based finance', 'No gambling, alcohol, or adult content', 'No misleading health/wealth claims', 'No religiously offensive products', 'Product actually useful to the audience', 'Paid partnership disclosed'];

export function addRevenue(e, actor) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) throw httpError(400, 'date YYYY-MM-DD required');
  if (!e.source) throw httpError(400, 'source required');
  const cents = Math.round(Number(e.amount) * 100);
  if (!Number.isFinite(cents) || cents <= 0) throw httpError(400, 'amount must be positive');
  const kind = e.kind === 'expense' ? 'expense' : 'income';
  const r = getDb().prepare('INSERT INTO revenue (date, source, platform, amount_cents, currency, kind, notes, evidence, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(e.date, e.source, e.platform ?? null, cents, e.currency || 'CAD', kind, e.notes ?? null, e.evidence ?? null, now());
  audit(actor, `ledger.${kind}`, String(r.lastInsertRowid), { cents });
  return { id: Number(r.lastInsertRowid) };
}

export function deleteRevenue(id, actor) {
  getDb().prepare('DELETE FROM revenue WHERE id=?').run(id);
  audit(actor, 'ledger.deleted', String(id));
}

export function setTarget(month, { revenue, videos }) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw httpError(400, 'month YYYY-MM');
  getDb().prepare('INSERT INTO targets (month, revenue_target_cents, videos_target) VALUES (?,?,?) ON CONFLICT(month) DO UPDATE SET revenue_target_cents=excluded.revenue_target_cents, videos_target=excluded.videos_target')
    .run(month, revenue != null ? Math.round(revenue * 100) : null, videos ?? null);
}

export function monetizationSummary(month = new Date().toISOString().slice(0, 7)) {
  const db = getDb();
  const sum = (kind) => db.prepare("SELECT COALESCE(SUM(amount_cents),0) c FROM revenue WHERE kind=? AND substr(date,1,7)=?").get(kind, month).c;
  const income = sum('income'), expenses = sum('expense');
  const bySource = db.prepare("SELECT source, SUM(amount_cents) cents FROM revenue WHERE kind='income' AND substr(date,1,7)=? GROUP BY source ORDER BY cents DESC").all(month);
  const history = db.prepare("SELECT substr(date,1,7) month, SUM(CASE WHEN kind='income' THEN amount_cents ELSE 0 END) income, SUM(CASE WHEN kind='expense' THEN amount_cents ELSE 0 END) expenses FROM revenue GROUP BY month ORDER BY month DESC LIMIT 12").all();
  const target = db.prepare('SELECT * FROM targets WHERE month=?').get(month);
  // RPM only where real views and real platform revenue exist for the same month
  const rpm = db.prepare(`SELECT r.platform, SUM(r.amount_cents) cents, (SELECT SUM(views) FROM metrics m WHERE m.platform=lower(r.platform) AND substr(m.date,1,7)=?) views
    FROM revenue r WHERE r.kind='income' AND r.platform IS NOT NULL AND substr(r.date,1,7)=? GROUP BY r.platform`).all(month, month)
    .map((x) => ({ platform: x.platform, rpm: x.views ? (x.cents / 100) / (x.views / 1000) : null, views: x.views }));
  const videosPublished = db.prepare("SELECT COUNT(*) n FROM publications WHERE status='published' AND substr(published_at,1,7)=?").get(month).n;
  return {
    month, currency: 'CAD', incomeCents: income, expenseCents: expenses, profitCents: income - expenses, bySource, history, target, rpm, videosPublished,
    entries: db.prepare('SELECT * FROM revenue WHERE substr(date,1,7)=? ORDER BY date DESC').all(month),
    sponsors: db.prepare('SELECT * FROM sponsors ORDER BY updated_at DESC').all().map((s) => ({ ...s, ethics_check: parseJson(s.ethics_check, {}) })),
    affiliates: db.prepare('SELECT * FROM affiliates ORDER BY updated_at DESC').all().map((s) => ({ ...s, ethics_check: parseJson(s.ethics_check, {}) })),
    programs: PROGRAMS, ethicsChecklist: ETHICS,
    note: 'Figures are only what you have recorded or imported. Nothing here is projected or guaranteed.',
  };
}

const STAGES = ['prospect', 'contacted', 'negotiating', 'agreed', 'delivered', 'paid', 'declined'];
export function upsertSponsor(s) {
  if (!s.company) throw httpError(400, 'company required');
  if (s.stage && !STAGES.includes(s.stage)) throw httpError(400, `stage: ${STAGES.join(', ')}`);
  const ethics = s.ethics_check || {};
  if (['agreed', 'delivered', 'paid'].includes(s.stage) && ETHICS.some((e) => !ethics[e])) throw httpError(422, 'Complete the ethics checklist before agreeing to a sponsorship');
  if (s.id) getDb().prepare('UPDATE sponsors SET company=?, contact=?, stage=?, value_cents=?, ethics_check=?, notes=?, updated_at=? WHERE id=?')
    .run(s.company, s.contact ?? null, s.stage ?? 'prospect', s.value != null ? Math.round(s.value * 100) : null, JSON.stringify(ethics), s.notes ?? null, now(), s.id);
  else getDb().prepare('INSERT INTO sponsors (company, contact, stage, value_cents, ethics_check, notes, updated_at) VALUES (?,?,?,?,?,?,?)')
    .run(s.company, s.contact ?? null, s.stage ?? 'prospect', s.value != null ? Math.round(s.value * 100) : null, JSON.stringify(ethics), s.notes ?? null, now());
}

export function upsertAffiliate(a) {
  if (!a.program) throw httpError(400, 'program required');
  const ethics = a.ethics_check || {};
  if (ETHICS.slice(0, 4).some((e) => !ethics[e])) throw httpError(422, 'Affiliate programs must pass the ethics checklist');
  if (a.id) getDb().prepare('UPDATE affiliates SET program=?, url=?, ethics_check=?, clicks=?, conversions=?, revenue_cents=?, notes=?, updated_at=? WHERE id=?')
    .run(a.program, a.url ?? null, JSON.stringify(ethics), a.clicks ?? 0, a.conversions ?? 0, Math.round((a.revenue ?? 0) * 100), a.notes ?? null, now(), a.id);
  else getDb().prepare('INSERT INTO affiliates (program, url, ethics_check, clicks, conversions, revenue_cents, notes, updated_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(a.program, a.url ?? null, JSON.stringify(ethics), a.clicks ?? 0, a.conversions ?? 0, Math.round((a.revenue ?? 0) * 100), a.notes ?? null, now());
}
