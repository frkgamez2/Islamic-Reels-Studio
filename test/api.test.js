import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../server/app.js';

const app = await buildApp({ logger: false });
let cookie = '';

test('every API route requires a session', async () => {
  for (const url of ['/api/overview', '/api/projects', '/api/settings', '/media/renders/x.mp4', '/api/manager/dashboard']) {
    assert.equal((await app.inject({ url })).statusCode, 401, url);
  }
});

test('owner setup and login set an httpOnly session cookie', async () => {
  const r = await app.inject({ method: 'POST', url: '/api/auth/setup', payload: { email: 'owner@example.com', password: 'long-password-1', code: 'test-setup-code' } });
  assert.equal(r.statusCode, 200);
  const c = r.cookies.find((x) => x.name === 'irs_session');
  assert.ok(c.httpOnly);
  cookie = `irs_session=${c.value}`;
  assert.equal((await app.inject({ url: '/api/overview', headers: { cookie } })).statusCode, 200);
});

test('dangerous settings need typed confirmation; auto-publish needs a connected account', async () => {
  let r = await app.inject({ method: 'PUT', url: '/api/settings', headers: { cookie }, payload: { auto_publish: true } });
  assert.equal(r.statusCode, 400);
  r = await app.inject({ method: 'PUT', url: '/api/settings', headers: { cookie }, payload: { auto_publish: true, confirm: 'ENABLE AUTO PUBLISH' } });
  assert.equal(r.statusCode, 409);
  r = await app.inject({ method: 'PUT', url: '/api/settings', headers: { cookie }, payload: { manual_approval: false } });
  assert.equal(r.statusCode, 400);
  r = await app.inject({ method: 'PUT', url: '/api/settings', headers: { cookie }, payload: { not_a_setting: 1 } });
  assert.equal(r.statusCode, 400);
});

test('media cannot escape storage; public media needs a valid signature', async () => {
  const r1 = await app.inject({ url: '/media/../package.json', headers: { cookie } });
  assert.ok(!r1.body.includes('"dependencies"'), 'package.json must never be served');
  const r2 = await app.inject({ url: '/media/..%2F..%2Fpackage.json', headers: { cookie } });
  assert.ok([403, 404].includes(r2.statusCode));
  assert.equal((await app.inject({ url: '/media/secrets/token.key', headers: { cookie } })).statusCode, 403);
  assert.equal((await app.inject({ url: '/public-media/renders/x.mp4?exp=9999999999&sig=bad' })).statusCode, 403);
});

test('core read endpoints respond', async () => {
  for (const url of ['/api/reciters', '/api/quran/search?q=94:5', '/api/formats', '/api/styles', '/api/social/accounts', '/api/monetization', '/api/experiments', '/api/automation']) {
    assert.equal((await app.inject({ url, headers: { cookie } })).statusCode, 200, url);
  }
});

test.after(() => app.close());
