// Social publishing through OFFICIAL APIs + OAuth only (never passwords).
// Nothing is published unless: QC passed, the owner approved the exact render,
// the platform account is connected, and the owner explicitly scheduled it
// (or enabled automatic publishing in Settings for that platform).
import { NARRATION_CREDIT } from './narration.js';
import { storyCitations, storyRefs } from './story.js';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { getDb, now, parseJson, audit, getSetting } from './db.js';
import { encrypt, decrypt, httpError, signMediaPath } from './auth.js';
import { getProject, publishGate } from './production.js';
import { enqueue } from './jobs.js';
import { getSurah } from './quran.js';

export const PLATFORMS = {
  youtube: {
    name: 'YouTube Shorts',
    configured: () => !!(config.google.clientId && config.google.clientSecret),
    env: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
    requirements: [
      'Google Cloud project with the YouTube Data API v3 and YouTube Analytics API enabled.',
      'OAuth consent screen + OAuth client (Web) with redirect URI <PUBLIC_BASE_URL>/api/social/youtube/callback.',
      'Until the API project passes Google\'s audit, videos uploaded through it are locked to PRIVATE.',
      'A Short is a vertical video ≤ 3 minutes; #Shorts in the title/description is optional.',
    ],
    scopes: ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/yt-analytics.readonly'],
  },
  tiktok: {
    name: 'TikTok',
    configured: () => !!(config.tiktok.clientKey && config.tiktok.clientSecret),
    env: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'],
    requirements: [
      'TikTok for Developers app with Login Kit + Content Posting API (scopes video.publish, video.upload, user.info.basic).',
      'Unaudited apps can only post with privacy SELF_ONLY (private). Public posting requires TikTok\'s app audit.',
      'Redirect URI <PUBLIC_BASE_URL>/api/social/tiktok/callback must be registered (HTTPS).',
    ],
    scopes: ['user.info.basic', 'video.publish', 'video.upload'],
  },
  instagram: {
    name: 'Instagram Reels',
    configured: () => !!(config.meta.appId && config.meta.appSecret),
    env: ['META_APP_ID', 'META_APP_SECRET', 'PUBLIC_BASE_URL'],
    requirements: [
      'Instagram Professional (Business or Creator) account.',
      'Meta app using "Instagram API with Instagram Login" with instagram_business_basic + instagram_business_content_publish (Advanced Access needs App Review).',
      'Reels are fetched by Meta from a PUBLIC HTTPS URL — set PUBLIC_BASE_URL so /media/... is reachable from the internet.',
      'Content Publishing API limit: 100 API-published posts per 24 hours.',
    ],
    scopes: ['instagram_business_basic', 'instagram_business_content_publish', 'instagram_business_manage_insights'],
    metrics: 'Views, reach, likes, comments, shares, saves, average watch time (ig_reels_avg_watch_time). No per-second retention curve.',
  },
  facebook: {
    name: 'Facebook Reels',
    configured: () => !!(config.meta.appId && config.meta.appSecret),
    env: ['META_APP_ID', 'META_APP_SECRET'],
    requirements: [
      'A Facebook Page you manage (Reels are published to Pages through the API, not personal profiles).',
      'Meta app with Facebook Login: pages_show_list, pages_read_engagement, pages_manage_posts (+ read_insights). Public use requires App Review.',
      'Reels must be 3–90 seconds, 9:16, at least 540×960.',
      'Redirect URI <PUBLIC_BASE_URL>/api/social/facebook/callback.',
    ],
    scopes: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'read_insights'],
    metrics: 'Plays, average time watched, reactions, comments, shares (video_insights). Saves are not exposed.',
  },
};
PLATFORMS.youtube.metrics = 'Views, average view duration, average % viewed, likes, comments, shares, subscribers gained (YouTube Analytics API). Saves are not exposed.';
PLATFORMS.tiktok.metrics = 'Views, likes, comments, shares via Display API video.query (needs video.list scope). Watch time, retention and saves are NOT exposed by the public API — enter them from TikTok Studio exports.';
PLATFORMS.tiktok.scopes.push('video.list');

const redirect = (p) => `${config.publicBaseUrl}/api/social/${p}/callback`;

export function accountStatus() {
  const rows = new Map(getDb().prepare('SELECT * FROM social_accounts').all().map((r) => [r.platform, r]));
  return Object.entries(PLATFORMS).map(([id, p]) => {
    const r = rows.get(id);
    return {
      id, name: p.name, appConfigured: p.configured(), missingEnv: p.env.filter((e) => !process.env[e]),
      status: r?.status ?? 'not_connected', account: r?.account_name ?? null, expiresAt: r?.expires_at ?? null,
      requirements: p.requirements, scopes: p.scopes, meta: parseJson(r?.meta, {}),
    };
  });
}

// ------------------------------------------------------------------ OAuth
const pendingStates = new Map(); // state -> { platform, verifier, at }

export function authorizeUrl(platform) {
  const p = PLATFORMS[platform];
  if (!p) throw httpError(404, 'Unknown platform');
  if (!p.configured()) throw httpError(409, `${p.name} is not configured. Set ${p.env.join(', ')} in the server environment.`);
  if (!config.publicBaseUrl) throw httpError(409, 'Set PUBLIC_BASE_URL so the platform can redirect back after authorisation.');
  const state = randomBytes(16).toString('hex');
  const verifier = randomBytes(32).toString('base64url');
  pendingStates.set(state, { platform, verifier, at: Date.now() });
  if (platform === 'youtube') {
    const q = new URLSearchParams({ client_id: config.google.clientId, redirect_uri: redirect('youtube'), response_type: 'code', scope: p.scopes.join(' '),
      access_type: 'offline', prompt: 'consent', state, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
    return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
  }
  if (platform === 'tiktok') {
    const q = new URLSearchParams({ client_key: config.tiktok.clientKey, redirect_uri: redirect('tiktok'), response_type: 'code', scope: p.scopes.join(','), state,
      code_challenge: createHash('sha256').update(verifier).digest('hex'), code_challenge_method: 'S256' });
    return `https://www.tiktok.com/v2/auth/authorize/?${q}`;
  }
  if (platform === 'facebook') {
    const q = new URLSearchParams({ client_id: config.meta.appId, redirect_uri: redirect('facebook'), response_type: 'code', scope: p.scopes.join(','), state });
    return `https://www.facebook.com/v23.0/dialog/oauth?${q}`;
  }
  const q = new URLSearchParams({ client_id: config.meta.appId, redirect_uri: redirect('instagram'), response_type: 'code', scope: p.scopes.join(','), state });
  return `https://www.instagram.com/oauth/authorize?${q}`;
}

async function postForm(fetchImpl, url, body) {
  const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(`Token exchange failed (${res.status}): ${JSON.stringify(json).slice(0, 300)}`);
  return json;
}

export async function handleCallback(platform, { code, state, error }, { fetchImpl = fetch } = {}) {
  const pend = pendingStates.get(state);
  pendingStates.delete(state);
  if (error) throw httpError(400, `Authorisation was declined: ${error}`);
  if (!pend || pend.platform !== platform || Date.now() - pend.at > 15 * 60e3) throw httpError(400, 'Invalid or expired OAuth state');
  let tok, account = null, meta = {};
  if (platform === 'youtube') {
    tok = await postForm(fetchImpl, 'https://oauth2.googleapis.com/token', { code, client_id: config.google.clientId, client_secret: config.google.clientSecret,
      redirect_uri: redirect('youtube'), grant_type: 'authorization_code', code_verifier: pend.verifier });
    const ch = await (await fetchImpl('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { authorization: `Bearer ${tok.access_token}` } })).json();
    account = ch.items?.[0]?.snippet?.title ?? null;
    meta.channelId = ch.items?.[0]?.id;
  } else if (platform === 'tiktok') {
    tok = await postForm(fetchImpl, 'https://open.tiktokapis.com/v2/oauth/token/', { client_key: config.tiktok.clientKey, client_secret: config.tiktok.clientSecret,
      code, grant_type: 'authorization_code', redirect_uri: redirect('tiktok'), code_verifier: pend.verifier });
    meta.openId = tok.open_id;
  } else if (platform === 'facebook') {
    const q = new URLSearchParams({ client_id: config.meta.appId, client_secret: config.meta.appSecret, redirect_uri: redirect('facebook'), code });
    const ut = await (await fetchImpl(`https://graph.facebook.com/v23.0/oauth/access_token?${q}`)).json();
    if (!ut.access_token) throw new Error(`Facebook token exchange failed: ${JSON.stringify(ut).slice(0, 300)}`);
    const pages = await (await fetchImpl(`https://graph.facebook.com/v23.0/me/accounts?fields=id,name,access_token&access_token=${ut.access_token}`)).json();
    const page = pages.data?.[0];
    if (!page) throw httpError(409, 'No Facebook Page found on this account. Reels publishing needs a Page you manage.');
    tok = { access_token: page.access_token, user_token: ut.access_token };
    account = page.name;
    meta.pageId = page.id;
  } else {
    tok = await postForm(fetchImpl, 'https://api.instagram.com/oauth/access_token', { client_id: config.meta.appId, client_secret: config.meta.appSecret,
      grant_type: 'authorization_code', redirect_uri: redirect('instagram'), code });
    meta.igUserId = tok.user_id;
  }
  const expires = tok.expires_in ? new Date(Date.now() + tok.expires_in * 1000).toISOString() : null;
  getDb().prepare(`INSERT INTO social_accounts (platform, status, account_name, token_enc, scopes, expires_at, meta, updated_at) VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(platform) DO UPDATE SET status=excluded.status, account_name=excluded.account_name, token_enc=excluded.token_enc, scopes=excluded.scopes,
    expires_at=excluded.expires_at, meta=excluded.meta, updated_at=excluded.updated_at`).run(platform, 'connected', account, encrypt(tok), tok.scope ?? null, expires, JSON.stringify(meta), now());
  audit('owner', 'social.connected', platform);
  return { platform, account };
}

export function disconnect(platform) {
  getDb().prepare('DELETE FROM social_accounts WHERE platform=?').run(platform);
  audit('owner', 'social.disconnected', platform);
}

async function accessToken(platform, fetchImpl) {
  const r = getDb().prepare('SELECT * FROM social_accounts WHERE platform=?').get(platform);
  if (!r || r.status !== 'connected') throw Object.assign(new Error(`${PLATFORMS[platform].name} is not connected`), { permanent: true });
  let tok = decrypt(r.token_enc);
  if (r.expires_at && r.expires_at < new Date(Date.now() + 120e3).toISOString() && tok.refresh_token) {
    const fresh = platform === 'youtube'
      ? await postForm(fetchImpl, 'https://oauth2.googleapis.com/token', { client_id: config.google.clientId, client_secret: config.google.clientSecret, refresh_token: tok.refresh_token, grant_type: 'refresh_token' })
      : await postForm(fetchImpl, 'https://open.tiktokapis.com/v2/oauth/token/', { client_key: config.tiktok.clientKey, client_secret: config.tiktok.clientSecret, refresh_token: tok.refresh_token, grant_type: 'refresh_token' });
    tok = { ...tok, ...fresh };
    getDb().prepare('UPDATE social_accounts SET token_enc=?, expires_at=?, updated_at=? WHERE platform=?')
      .run(encrypt(tok), fresh.expires_in ? new Date(Date.now() + fresh.expires_in * 1000).toISOString() : null, now(), platform);
  }
  return { token: tok.access_token, meta: parseJson(r.meta, {}) };
}

// ------------------------------------------------------------------ scheduling
export function schedule({ projectId, platform, scheduledAt, caption, hashtags }, actor) {
  if (!PLATFORMS[platform]) throw httpError(400, 'Unknown platform');
  const project = getProject(projectId);
  const gate = publishGate(project, { platform });
  if (!gate.allowed) throw httpError(409, 'Publishing is blocked', { reasons: gate.reasons });
  const acct = getDb().prepare('SELECT status FROM social_accounts WHERE platform=?').get(platform);
  if (acct?.status !== 'connected') throw httpError(409, `${PLATFORMS[platform].name} is not connected. Connect it in Settings → Accounts first.`);
  if (platform === 'instagram' && !/^https:\/\//.test(config.publicBaseUrl)) throw httpError(409, 'Instagram needs PUBLIC_BASE_URL (https) so Meta can fetch the video.');
  if (platform === 'facebook' && project.render.qc?.media?.durationS > 90) throw httpError(409, 'Facebook Reels must be 90 seconds or shorter.');
  const when = scheduledAt ? new Date(scheduledAt) : new Date();
  if (Number.isNaN(+when)) throw httpError(400, 'Invalid scheduledAt');
  // duplicate-post prevention: same project already live/queued on this platform
  const dupe = getDb().prepare(`SELECT id, status FROM publications WHERE project_id=? AND platform=? AND status NOT IN ('cancelled','failed','blocked')`).get(projectId, platform);
  if (dupe) throw httpError(409, `Already ${dupe.status} on ${PLATFORMS[platform].name} — duplicate post prevented.`, { publicationId: dupe.id });
  const v = platformVariant(project, platform);
  const id = randomUUID();
  getDb().prepare(`INSERT INTO publications (id, project_id, render_id, platform, status, scheduled_at, caption, hashtags, authorized_by, created_at, title)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, projectId, project.render.id, platform, 'scheduled', when.toISOString(), caption ?? v.caption,
    JSON.stringify(hashtags ?? v.hashtags), actor, now(), v.title);
  getDb().prepare("UPDATE projects SET status='scheduled', updated_at=? WHERE id=?").run(now(), projectId);
  enqueue('publish', { publicationId: id }, { runAfter: when.toISOString(), maxAttempts: 4 });
  audit(actor, 'publish.scheduled', projectId, { platform, at: when.toISOString() });
  return getPublication(id);
}

export function cancel(id, actor) {
  const p = getPublication(id);
  if (p.status !== 'scheduled') throw httpError(409, 'Only scheduled publications can be cancelled');
  getDb().prepare("UPDATE publications SET status='cancelled' WHERE id=?").run(id);
  getDb().prepare("UPDATE projects SET status='approved', updated_at=? WHERE id=?").run(now(), p.project_id);
  audit(actor, 'publish.cancelled', p.project_id, { id });
}

export function getPublication(id) {
  const p = getDb().prepare('SELECT * FROM publications WHERE id=?').get(id);
  if (!p) throw httpError(404, 'Publication not found');
  return { ...p, hashtags: parseJson(p.hashtags, []) };
}

export function listPublications({ status } = {}) {
  const rows = status ? getDb().prepare('SELECT * FROM publications WHERE status=? ORDER BY scheduled_at DESC').all(status)
    : getDb().prepare('SELECT * FROM publications ORDER BY COALESCE(scheduled_at, created_at) DESC').all();
  return rows.map((p) => ({ ...p, hashtags: parseJson(p.hashtags, []), project: safeTitle(p.project_id) }));
}
function safeTitle(id) {
  return getDb().prepare('SELECT title, format FROM projects WHERE id=?').get(id) ?? null;
}

// ------------------------------------------------------------------ uploaders
async function uploadYouTube({ file, title, description, tags }, fetchImpl) {
  const { token } = await accessToken('youtube', fetchImpl);
  const size = statSync(file).size;
  const init = await fetchImpl('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-length': String(size), 'x-upload-content-type': 'video/mp4' },
    body: JSON.stringify({ snippet: { title: title.slice(0, 100), description, tags, categoryId: '27' }, status: { privacyStatus: 'public', selfDeclaredMadeForKids: false } }),
  });
  if (!init.ok) throw new Error(`YouTube init failed ${init.status}: ${(await init.text()).slice(0, 300)}`);
  const loc = init.headers.get('location');
  const up = await fetchImpl(loc, { method: 'PUT', headers: { 'content-type': 'video/mp4', 'content-length': String(size) }, body: readFileSync(file) });
  const json = await up.json();
  if (!up.ok) throw new Error(`YouTube upload failed ${up.status}: ${JSON.stringify(json).slice(0, 300)}`);
  return { remoteId: json.id, remoteUrl: `https://www.youtube.com/shorts/${json.id}`, privacy: json.status?.privacyStatus };
}

async function uploadTikTok({ file, title }, fetchImpl) {
  const { token } = await accessToken('tiktok', fetchImpl);
  const auth = { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=UTF-8' };
  const info = await (await fetchImpl('https://open.tiktokapis.com/v2/post/publish/creator_info/query/', { method: 'POST', headers: auth })).json();
  const options = info?.data?.privacy_level_options || ['SELF_ONLY'];
  const privacy = options.includes('PUBLIC_TO_EVERYONE') ? 'PUBLIC_TO_EVERYONE' : 'SELF_ONLY';
  const size = statSync(file).size;
  const init = await (await fetchImpl('https://open.tiktokapis.com/v2/post/publish/video/init/', {
    method: 'POST', headers: auth,
    body: JSON.stringify({ post_info: { title: title.slice(0, 2200), privacy_level: privacy, disable_duet: false, disable_stitch: false, disable_comment: false },
      source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: size, total_chunk_count: 1 } }),
  })).json();
  if (init.error?.code && init.error.code !== 'ok') throw new Error(`TikTok init failed: ${init.error.code} ${init.error.message}`);
  const put = await fetchImpl(init.data.upload_url, { method: 'PUT', headers: { 'content-type': 'video/mp4', 'content-range': `bytes 0-${size - 1}/${size}` }, body: readFileSync(file) });
  if (!put.ok) throw new Error(`TikTok upload failed ${put.status}`);
  return { remoteId: init.data.publish_id, remoteUrl: null, privacy };
}

async function uploadInstagram({ file, caption }, fetchImpl) {
  const { token, meta } = await accessToken('instagram', fetchImpl);
  const videoUrl = `${config.publicBaseUrl}${signMediaPath(path.relative(config.storage, file))}`;
  const base = `https://graph.instagram.com/v23.0/${meta.igUserId}`;
  const c = await (await fetchImpl(`${base}/media`, { method: 'POST', body: new URLSearchParams({ media_type: 'REELS', video_url: videoUrl, caption, access_token: token }) })).json();
  if (!c.id) throw new Error(`Instagram container failed: ${JSON.stringify(c).slice(0, 300)}`);
  for (let i = 0; i < 30; i++) {
    const s = await (await fetchImpl(`https://graph.instagram.com/v23.0/${c.id}?fields=status_code&access_token=${token}`)).json();
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR') throw new Error('Instagram processing failed');
    await new Promise((r) => setTimeout(r, config.isTest ? 1 : 5000));
  }
  const p = await (await fetchImpl(`${base}/media_publish`, { method: 'POST', body: new URLSearchParams({ creation_id: c.id, access_token: token }) })).json();
  if (!p.id) throw new Error(`Instagram publish failed: ${JSON.stringify(p).slice(0, 300)}`);
  return { remoteId: p.id, remoteUrl: null };
}

async function uploadFacebook({ file, caption }, fetchImpl) {
  const { token, meta } = await accessToken('facebook', fetchImpl);
  const base = `https://graph.facebook.com/v23.0/${meta.pageId}/video_reels`;
  const start = await (await fetchImpl(base, { method: 'POST', body: new URLSearchParams({ upload_phase: 'start', access_token: token }) })).json();
  if (!start.video_id) throw new Error(`Facebook start failed: ${JSON.stringify(start).slice(0, 300)}`);
  const size = statSync(file).size;
  const up = await fetchImpl(start.upload_url || `https://rupload.facebook.com/video-upload/v23.0/${start.video_id}`, {
    method: 'POST', headers: { authorization: `OAuth ${token}`, offset: '0', file_size: String(size) }, body: readFileSync(file) });
  if (!up.ok) throw new Error(`Facebook upload failed ${up.status}`);
  const fin = await (await fetchImpl(base, { method: 'POST', body: new URLSearchParams({ upload_phase: 'finish', video_id: start.video_id, video_state: 'PUBLISHED', description: caption, access_token: token }) })).json();
  if (!fin.success) throw new Error(`Facebook finish failed: ${JSON.stringify(fin).slice(0, 300)}`);
  return { remoteId: start.video_id, remoteUrl: `https://www.facebook.com/reel/${start.video_id}` };
}

const UPLOADERS = { youtube: uploadYouTube, tiktok: uploadTikTok, instagram: uploadInstagram, facebook: uploadFacebook };

/** Job handler. Re-checks the gate at publish time — approval can be revoked until the last moment. */
export async function publishJob(job, { fetchImpl = fetch } = {}) {
  const pub = getPublication(job.payload.publicationId);
  if (pub.status !== 'scheduled' && pub.status !== 'retrying') return { skipped: pub.status };
  const project = getProject(pub.project_id);
  const gate = publishGate(project, { platform: pub.platform });
  if (!gate.allowed || project.render.id !== pub.render_id) {
    getDb().prepare("UPDATE publications SET status='blocked', error=? WHERE id=?").run(gate.reasons.join(' ') || 'Render changed after scheduling', pub.id);
    throw Object.assign(new Error('Publish gate closed: ' + gate.reasons.join(' ')), { permanent: true });
  }
  const isAuto = pub.authorized_by === 'auto-publisher';
  if (isAuto && (!getSetting('auto_publish') || !(getSetting('auto_publish_platforms') || []).includes(pub.platform)))
    throw Object.assign(new Error('Automatic publishing is disabled'), { permanent: true });
  getDb().prepare("UPDATE publications SET status='publishing', attempts=attempts+1 WHERE id=?").run(pub.id);
  const file = path.join(config.storage, project.render.output_path);
  const text = `${pub.caption}\n\n${pub.hashtags.join(' ')}`;
  try {
    const r = await UPLOADERS[pub.platform]({ file, title: pub.title || project.spec.hook?.text || project.title, description: text, caption: text, tags: pub.hashtags.map((h) => h.replace('#', '')) }, fetchImpl);
    getDb().prepare("UPDATE publications SET status='published', published_at=?, remote_id=?, remote_url=?, error=? WHERE id=?")
      .run(now(), r.remoteId, r.remoteUrl, r.privacy && r.privacy !== 'public' && r.privacy !== 'PUBLIC_TO_EVERYONE' ? `Posted with privacy ${r.privacy} (platform restriction)` : null, pub.id);
    getDb().prepare("UPDATE projects SET status='published', updated_at=? WHERE id=?").run(now(), project.id);
    audit('worker', 'publish.done', project.id, { platform: pub.platform, remoteId: r.remoteId });
    return r;
  } catch (e) {
    getDb().prepare("UPDATE publications SET status='retrying', error=? WHERE id=?").run(String(e.message).slice(0, 1000), pub.id);
    throw e;
  }
}

export function markPublishFailed(job, err) {
  getDb().prepare("UPDATE publications SET status='failed', error=? WHERE id=?").run(String(err?.message || err).slice(0, 1000), job.payload.publicationId);
}


/** Failed-upload recovery: re-queue a failed or blocked publication after the cause is fixed. */
export function retryPublication(id, actor) {
  const p = getPublication(id);
  if (!['failed', 'retrying', 'blocked'].includes(p.status)) throw httpError(409, `Cannot retry a ${p.status} publication`);
  if (p.remote_id) throw httpError(409, 'This upload already reached the platform — check it there before retrying (duplicate prevention).');
  const gate = publishGate(getProject(p.project_id));
  if (!gate.allowed) throw httpError(409, 'Publishing is blocked', { reasons: gate.reasons });
  getDb().prepare("UPDATE publications SET status='scheduled', error=NULL, scheduled_at=? WHERE id=?").run(now(), id);
  enqueue('publish', { publicationId: id }, { maxAttempts: 4 });
  audit(actor, 'publish.retry', p.project_id, { id });
  return getPublication(id);
}

// ------------------------------------------------------------------ platform-specific post variants
const TAGS = {
  base: ['#Quran', '#Islam', '#IslamicReminder', '#Muslim'], recitation: ['#QuranRecitation', '#Tilawah'],
  patience: ['#Sabr', '#Patience'], tawakkul: ['#Tawakkul', '#TrustAllah'], forgiveness: ['#Forgiveness', '#Istighfar'],
  gratitude: ['#Gratitude', '#Alhamdulillah'], dua: ['#Dua'], hope: ['#Hope'], remembrance: ['#Dhikr'],
};

const translationCredit = (spec) => `Translation: ${spec.translation === 'en.yusufali' ? 'Abdullah Yusuf Ali' : 'Saheeh International'}`;

/** Different title/caption/hashtag strategy per platform — never one post copied everywhere. */
export function platformVariant(project, platform) {
  const spec = project.spec;
  const q = spec.quran;
  const ref = q ? `${q.surah}:${q.from}${q.to > q.from ? '–' + q.to : ''}` : '';
  let surahName = '';
  try { if (q) surahName = getSurah(q.surah).name_en; } catch { /* reference DB missing */ }
  const reciter = project.render?.qc?.attribution?.reciter;
  const source = project.render?.qc?.attribution?.source;
  const { story } = spec;
  const hook = spec.hook?.text || story?.title || project.title;
  const topicTags = TAGS[spec.topic] || TAGS.hope;
  const isRec = /^recitation/.test(project.format);
  const tags = [...topicTags, ...TAGS.base, ...(isRec ? TAGS.recitation : [])];
  const credits = story ? [...storyCitations(story), ...(storyRefs(story).length ? [translationCredit(spec)] : []), ...(spec.narration?.voice ? [NARRATION_CREDIT] : [])] : [reciter && `Recitation: ${reciter}${source ? ` (source: ${source})` : ''}`,
    translationCredit(spec)].filter(Boolean);
  const verseLine = story ? (storyRefs(story).length ? `Quran ${storyRefs(story).join(', ')}` : 'Islamic story') : q ? `Quran ${surahName ? surahName + ' ' : ''}${ref}` : '';
  switch (platform) {
    case 'youtube': return { // searchable title, fuller description, #Shorts
      title: `${hook.replace(/[.!]$/, '')} | ${verseLine}`.slice(0, 95),
      caption: [hook, '', verseLine, ...credits, '', spec.reflection?.text || ''].filter((x) => x !== undefined).join('\n').trim(),
      hashtags: ['#Shorts', ...tags].slice(0, 6) };
    case 'tiktok': return { // short, conversational, few hashtags
      title: hook, caption: `${hook} 🤍 ${verseLine}`, hashtags: tags.slice(0, 4) };
    case 'instagram': return { // caption with line breaks + save prompt, more hashtags in a block
      title: hook, caption: [hook, '', verseLine, ...credits, '', 'Save this for the days you need it.'].join('\n'), hashtags: tags.slice(0, 10) };
    case 'facebook': return { // conversational, minimal hashtags, invite to share
      title: hook, caption: [hook, verseLine, ...credits, 'Share this with someone who needs it today.'].join('\n'), hashtags: tags.slice(0, 3) };
    default: return { title: hook, caption: hook, hashtags: tags.slice(0, 5) };
  }
}

// ------------------------------------------------------------------ platform analytics sync

/** Pull real metrics + follower counts from every connected platform. Returns per-platform results and limitations. */
export async function syncAnalytics({ fetchImpl = fetch } = {}) {
  const { recordMetrics, syncYouTube } = await import('./business.js');
  const out = {};
  const today = new Date().toISOString().slice(0, 10);
  const snap = getDb().prepare(`INSERT INTO account_snapshots (platform, date, followers, total_views, source) VALUES (?,?,?,?,?)
    ON CONFLICT(platform, date) DO UPDATE SET followers=excluded.followers, total_views=excluded.total_views, source=excluded.source`);
  for (const a of accountStatus()) {
    if (a.status !== 'connected') { out[a.id] = { status: 'not_connected' }; continue; }
    try {
      const { token, meta } = await accessToken(a.id, fetchImpl);
      const pubs = getDb().prepare("SELECT * FROM publications WHERE platform=? AND status='published' AND remote_id IS NOT NULL").all(a.id);
      const rows = [];
      if (a.id === 'youtube') {
        out.youtube = await syncYouTube({ fetchImpl, tokenFn: async () => token });
        const ch = await (await fetchImpl('https://www.googleapis.com/youtube/v3/channels?part=statistics&mine=true', { headers: { authorization: `Bearer ${token}` } })).json();
        const st = ch.items?.[0]?.statistics;
        if (st) snap.run('youtube', today, +st.subscriberCount, +st.viewCount, 'youtube-data-api');
        continue;
      }
      if (a.id === 'instagram') {
        for (const p of pubs) {
          const j = await (await fetchImpl(`https://graph.instagram.com/v23.0/${p.remote_id}/insights?metric=views,reach,likes,comments,shares,saved,ig_reels_avg_watch_time&access_token=${token}`)).json();
          const m = Object.fromEntries((j.data || []).map((d) => [d.name, d.values?.[0]?.value]));
          rows.push({ platform: 'instagram', remote_id: p.remote_id, date: today, views: m.views, reach: m.reach, likes: m.likes, comments: m.comments, shares: m.shares, saves: m.saved,
            avg_watch_s: m.ig_reels_avg_watch_time != null ? m.ig_reels_avg_watch_time / 1000 : null });
        }
        const me = await (await fetchImpl(`https://graph.instagram.com/v23.0/me?fields=followers_count&access_token=${token}`)).json();
        if (me.followers_count != null) snap.run('instagram', today, me.followers_count, null, 'instagram-graph-api');
      }
      if (a.id === 'facebook') {
        for (const p of pubs) {
          const j = await (await fetchImpl(`https://graph.facebook.com/v23.0/${p.remote_id}/video_insights?metric=blue_reels_play_count,post_video_avg_time_watched,post_video_social_actions&access_token=${token}`)).json();
          const m = Object.fromEntries((j.data || []).map((d) => [d.name, d.values?.[0]?.value]));
          const social = m.post_video_social_actions || {};
          rows.push({ platform: 'facebook', remote_id: p.remote_id, date: today, views: m.blue_reels_play_count, avg_watch_s: m.post_video_avg_time_watched != null ? m.post_video_avg_time_watched / 1000 : null,
            comments: social.COMMENT ?? null, shares: social.SHARE ?? null });
        }
        const pg = await (await fetchImpl(`https://graph.facebook.com/v23.0/${meta.pageId}?fields=followers_count&access_token=${token}`)).json();
        if (pg.followers_count != null) snap.run('facebook', today, pg.followers_count, null, 'facebook-graph-api');
      }
      if (a.id === 'tiktok') {
        const ids = pubs.map((p) => p.remote_id);
        if (ids.length) {
          const j = await (await fetchImpl('https://open.tiktokapis.com/v2/video/query/?fields=id,view_count,like_count,comment_count,share_count', {
            method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ filters: { video_ids: ids.slice(0, 20) } }) })).json();
          for (const v of j.data?.videos || []) rows.push({ platform: 'tiktok', remote_id: v.id, date: today, views: v.view_count, likes: v.like_count, comments: v.comment_count, shares: v.share_count });
        }
        const u = await (await fetchImpl('https://open.tiktokapis.com/v2/user/info/?fields=follower_count', { headers: { authorization: `Bearer ${token}` } })).json();
        if (u.data?.user?.follower_count != null) snap.run('tiktok', today, u.data.user.follower_count, null, 'tiktok-display-api');
      }
      if (rows.length) recordMetrics(rows, `${a.id}-api`);
      out[a.id] = { synced: rows.length, limitation: PLATFORMS[a.id].metrics };
    } catch (e) {
      out[a.id] = { error: e.message };
    }
  }
  return out;
}

// ------------------------------------------------------------------ automatic publishing (OFF by default)
/**
 * Runs in the worker. Only acts when the owner enabled auto_publish AND listed platforms in
 * auto_publish_platforms. Each post still passes the full publish gate (QC, rights, approval
 * unless the owner explicitly disabled manual approval) at schedule time and again at upload time.
 */
export function autoPublishTick({ dailyLimit = Number(getSetting('auto_publish_daily_limit')) || 3 } = {}) {
  if (getSetting('auto_publish') !== true) return { ran: false, reason: 'Automatic publishing is off' };
  const connected = new Set(accountStatus().filter((a) => a.status === 'connected').map((a) => a.id));
  const platforms = (getSetting('auto_publish_platforms') || []).filter((p) => connected.has(p));
  if (!platforms.length) return { ran: false, reason: 'No connected platform is enabled for automatic publishing' };
  const statuses = getSetting('manual_approval') === false ? "('approved','in_review')" : "('approved')";
  const projects = getDb().prepare(`SELECT id FROM projects WHERE status IN ${statuses} ORDER BY updated_at`).all();
  const today = new Date().toISOString().slice(0, 10);
  const scheduled = [];
  for (const platform of platforms) {
    let used = getDb().prepare("SELECT COUNT(*) n FROM publications WHERE platform=? AND authorized_by='auto-publisher' AND substr(scheduled_at,1,10)=? AND status NOT IN ('cancelled')").get(platform, today).n;
    for (const { id } of projects) {
      if (used >= dailyLimit) break;
      try {
        const gate = publishGate(getProject(id));
        if (!gate.allowed) continue;
        scheduled.push(schedule({ projectId: id, platform, scheduledAt: new Date(Date.now() + 60e3).toISOString() }, 'auto-publisher'));
        used++;
      } catch { /* duplicate or blocked: skip */ }
    }
  }
  return { ran: true, scheduled: scheduled.length };
}
