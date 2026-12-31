import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { enqueue, claimNext, fail, complete, getJob } from '../server/lib/jobs.js';
import * as auth from '../server/lib/auth.js';
import { getDb } from '../server/lib/db.js';

test('job queue: atomic claim, retry with backoff, permanent failure, completion', () => {
  const id = enqueue('render', { x: 1 }, { maxAttempts: 2 });
  const j = claimNext(['render']);
  assert.equal(j.id, id);
  assert.equal(claimNext(['render']), null, 'a running job is not claimed twice');
  assert.equal(fail(j, new Error('boom')), false);
  const again = getJob(id);
  assert.equal(again.status, 'queued');
  assert.ok(again.run_after > new Date().toISOString(), 'backoff pushes run_after into the future');
  getDb().prepare('UPDATE jobs SET run_after=? WHERE id=?').run(new Date(0).toISOString(), id);
  const j2 = claimNext(['render']);
  assert.equal(fail(j2, new Error('boom again')), true);
  assert.equal(getJob(id).status, 'failed');
  const id2 = enqueue('publish', {});
  const p = claimNext(['publish']);
  complete(p.id, { ok: 1 });
  assert.equal(getJob(id2).status, 'done');
});

test('owner setup needs the one-time code; login and sessions work; wrong password rejected', () => {
  assert.throws(() => auth.createOwner('o@example.com', 'long-password-1', 'wrong'), /setup code/);
  assert.throws(() => auth.createOwner('o@example.com', 'short', 'test-setup-code'), /10 characters/);
  auth.createOwner('o@example.com', 'long-password-1', 'test-setup-code');
  assert.throws(() => auth.createOwner('x@example.com', 'long-password-1', 'test-setup-code'), /already exists/);
  assert.throws(() => auth.login('o@example.com', 'nope'), /Invalid/);
  const s = auth.login('o@example.com', 'long-password-1');
  assert.equal(auth.userForToken(s.token).email, 'o@example.com');
  const row = getDb().prepare('SELECT token_hash FROM sessions').get();
  assert.notEqual(row.token_hash, s.token, 'session tokens are stored hashed');
  auth.logout(s.token);
  assert.equal(auth.userForToken(s.token), null);
});

test('OAuth tokens are encrypted at rest; signed media links expire and resist tampering', () => {
  const enc = auth.encrypt({ access_token: 'secret-token' });
  assert.ok(!enc.includes('secret-token'));
  assert.equal(auth.decrypt(enc).access_token, 'secret-token');
  const url = new URL('http://x' + auth.signMediaPath('renders/a/b.mp4'));
  const rel = decodeURIComponent(url.pathname.replace('/public-media/', ''));
  assert.equal(auth.verifyMediaSignature(rel, url.searchParams.get('exp'), url.searchParams.get('sig')), true);
  assert.equal(auth.verifyMediaSignature('renders/a/other.mp4', url.searchParams.get('exp'), url.searchParams.get('sig')), false);
  assert.equal(auth.verifyMediaSignature(rel, '1', url.searchParams.get('sig')), false);
});
