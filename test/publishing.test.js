import { fakeRenderedProject, mockFetch } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { getDb, now, setSetting } from '../server/lib/db.js';
import { encrypt } from '../server/lib/auth.js';
import { review } from '../server/lib/production.js';
import { schedule, publishJob, getPublication, platformVariant, retryPublication, autoPublishTick, accountStatus, markPublishFailed } from '../server/lib/publishing.js';
import { getProject } from '../server/lib/production.js';
import { seedReciters, updateRights } from '../server/lib/reciters.js';

// These fixtures stand for reels whose recitation permission was documented (QC passed);
// the gate now re-checks the source itself, so record that grant.
test.before(() => {
  seedReciters();
  updateRights('everyayah:Alafasy_128kbps', { license_status: 'permission_documented', edit_allowed: 'yes', repost_allowed: 'yes', rights_evidence: 'Test fixture grant' }, 'test');
});

const connect = (platform, meta = {}) => getDb().prepare(`INSERT OR REPLACE INTO social_accounts (platform, status, account_name, token_enc, scopes, expires_at, meta, updated_at) VALUES (?,?,?,?,?,?,?,?)`)
  .run(platform, 'connected', 'Test', encrypt({ access_token: 'tok' }), null, null, JSON.stringify(meta), now());

test('no account connected → scheduling is refused with a clear message', async () => {
  const id = await fakeRenderedProject();
  review(id, { decision: 'approve' }, 'test');
  assert.throws(() => schedule({ projectId: id, platform: 'youtube' }, 'owner'), /not connected/);
  assert.equal(accountStatus().find((a) => a.id === 'facebook').status, 'not_connected');
});

test('unapproved project cannot be scheduled even with a connected account', async () => {
  connect('youtube');
  const id = await fakeRenderedProject();
  assert.throws(() => schedule({ projectId: id, platform: 'youtube' }, 'owner'), /blocked/);
});

test('YouTube: schedule → upload via official resumable API → published; duplicates prevented', async () => {
  connect('youtube');
  const id = await fakeRenderedProject();
  review(id, { decision: 'approve' }, 'test');
  const pub = schedule({ projectId: id, platform: 'youtube' }, 'owner');
  assert.match(pub.hashtags.join(' '), /#Shorts/);
  assert.throws(() => schedule({ projectId: id, platform: 'youtube' }, 'owner'), /duplicate post prevented/);
  const f = mockFetch([
    ['upload/youtube/v3/videos?uploadType=resumable', () => ({ headers: { location: 'https://upload.example/session' } })],
    ['upload.example/session', () => ({ json: { id: 'yt123', status: { privacyStatus: 'private' } } })],
  ]);
  await publishJob({ payload: { publicationId: pub.id } }, { fetchImpl: f });
  const after = getPublication(pub.id);
  assert.equal(after.status, 'published');
  assert.equal(after.remote_id, 'yt123');
  assert.match(after.error, /privacy private/, 'platform privacy restriction is reported, not hidden');
});

test('Facebook Reels: start → upload → finish with the Page token', async () => {
  connect('facebook', { pageId: 'page1' });
  const id = await fakeRenderedProject();
  review(id, { decision: 'approve' }, 'test');
  const pub = schedule({ projectId: id, platform: 'facebook' }, 'owner');
  const f = mockFetch([
    [/page1\/video_reels/, (u, init) => (String(init.body).includes('upload_phase=start') ? { json: { video_id: 'v9', upload_url: 'https://rupload.facebook.com/x' } } : { json: { success: true } })],
    ['rupload.facebook.com', () => ({ json: { success: true } })],
  ]);
  await publishJob({ payload: { publicationId: pub.id } }, { fetchImpl: f });
  assert.equal(getPublication(pub.id).status, 'published');
  assert.equal(f.calls.length, 3);
});

test('gate is re-checked at upload time: a revoked approval blocks the post', async () => {
  connect('youtube');
  const id = await fakeRenderedProject();
  review(id, { decision: 'approve' }, 'test');
  const pub = schedule({ projectId: id, platform: 'youtube' }, 'owner');
  getDb().prepare('DELETE FROM reviews WHERE project_id=?').run(id);
  await assert.rejects(publishJob({ payload: { publicationId: pub.id } }, { fetchImpl: mockFetch([]) }), /gate closed/);
  assert.equal(getPublication(pub.id).status, 'blocked');
});

test('failed upload → marked failed → retry re-queues it', async () => {
  connect('tiktok');
  const id = await fakeRenderedProject();
  review(id, { decision: 'approve' }, 'test');
  const pub = schedule({ projectId: id, platform: 'tiktok' }, 'owner');
  const f = mockFetch([[/creator_info/, () => ({ status: 500, json: {} })], [/video\/init/, () => ({ json: { error: { code: 'spam_risk', message: 'rate' } } })]]);
  await assert.rejects(publishJob({ payload: { publicationId: pub.id } }, { fetchImpl: f }));
  markPublishFailed({ payload: { publicationId: pub.id } }, new Error('spam_risk'));
  assert.equal(getPublication(pub.id).status, 'failed');
  assert.equal(retryPublication(pub.id, 'owner').status, 'scheduled');
});

test('each platform gets its own title/caption/hashtag strategy', async () => {
  const p = getProject(await fakeRenderedProject());
  const v = Object.fromEntries(['youtube', 'tiktok', 'instagram', 'facebook'].map((pl) => [pl, platformVariant(p, pl)]));
  assert.ok(v.youtube.hashtags.includes('#Shorts'));
  assert.ok(!v.tiktok.hashtags.includes('#Shorts'));
  assert.ok(v.instagram.hashtags.length > v.facebook.hashtags.length);
  assert.notEqual(v.instagram.caption, v.facebook.caption);
  assert.match(v.youtube.caption, /Recitation: Mishary Rashid Alafasy/);
});

test('automatic publishing is OFF by default and does nothing until explicitly enabled', async () => {
  assert.equal(autoPublishTick().ran, false);
  setSetting('auto_publish', true);
  setSetting('auto_publish_platforms', ['instagram']);
  assert.equal(autoPublishTick().ran, false, 'platform not connected → nothing happens');
  setSetting('auto_publish', false);
});
