// OmniRoute backend: hooks, scripts and usage tracking through an OpenAI-compatible gateway.
// By default a local fake gateway answers. With OMNIROUTE_LIVE=1, OMNIROUTE_LIVE_URL and OMNIROUTE_LIVE_KEY the
// same tests run against a real OmniRoute and real free providers.
import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const LIVE = process.env.OMNIROUTE_LIVE === '1';
const seen = [];
let mode = 'ok';
let server;
if (!LIVE) {
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const b = JSON.parse(body);
      seen.push({ model: b.model, auth: req.headers.authorization });
      if (mode === 'limited') {
        res.writeHead(429, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ error: { message: 'all providers rate limited' } }));
      }
      const wantsHooks = /Write 14 hooks/.test(body);
      const content = wantsHooks
        ? JSON.stringify({ hooks: [{ text: 'For the heart that keeps going when no one sees.', approach: 'emotional' }, { text: 'What if this weight is shaping you?', approach: 'question' }] })
        : JSON.stringify({ hooks: ['Breathe. You are not alone in this.'], reflections: ['Patience is a quiet kind of strength.'], captions: ['A gentle reminder for today.'], titles: ['A Reminder About Patience'], ctas: ['Save this for later.'], series: ['Patience, one day at a time'], verse_refs: ['94:5-6', '999:1'] });
      res.writeHead(200, { 'content-type': 'application/json', 'x-omniroute-provider': 'groq', 'x-omniroute-model': 'openai/gpt-oss-20b', 'x-omniroute-tokens-in': '50', 'x-omniroute-tokens-out': '20' });
      res.end(JSON.stringify({ model: 'x', choices: [{ message: { content } }] }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.OMNIROUTE_BASE_URL = `http://127.0.0.1:${server.address().port}/v1`;
  process.env.OMNIROUTE_API_KEY = 'sk-test-client-key';
} else {
  process.env.OMNIROUTE_BASE_URL = process.env.OMNIROUTE_LIVE_URL;
  process.env.OMNIROUTE_API_KEY = process.env.OMNIROUTE_LIVE_KEY;
}

const { aiBackend, usageSummary } = await import('../server/lib/omniroute.js');
const scripts = await import('../server/lib/scripts.js');
const { generateHooks } = await import('../server/lib/hooks.js');

test.after(() => server?.close());

test('with no Anthropic key, the free OmniRoute gateway is the backend', () => {
  assert.equal(aiBackend(), 'omniroute');
  assert.equal(scripts.aiAvailable(), true);
});

test('scripts come from the coding tier, are screened, and only verified verse references survive', async () => {
  const r = await scripts.generate({ topic: 'patience', count: 2 }, 'test');
  assert.match(r.provider, /^omniroute:[^/]+\/.+/);
  assert.ok(r.hooks.length > 0 && r.reflections.length > 0);
  for (const v of r.verses || []) assert.ok(v.surah >= 1 && v.surah <= 114, 'invented references are dropped');
  if (!LIVE) assert.equal(seen.at(-1).model, 'coding');
  if (!LIVE) assert.equal(seen.at(-1).auth, 'Bearer sk-test-client-key');
  if (LIVE) console.log('[live] scripts', r.provider, JSON.stringify(r.hooks.slice(0, 2)));
});

test('hooks use the fast tier and still go through the accuracy screen', async () => {
  const r = await generateHooks({ topic: 'patience', surah: 94, from: 5, to: 6 });
  assert.match(r.provider, /^omniroute:/);
  assert.ok(r.candidates.length >= 10, 'topped up with the curated library');
  assert.ok(r.candidates.every((c) => ['ok', 'review', 'blocked'].includes(c.status)));
  if (!LIVE) assert.equal(seen.at(-1).model, 'fast');
  if (LIVE) console.log('[live] hooks', r.provider, JSON.stringify(r.candidates.filter((c) => c.status === 'ok').slice(0, 3).map((c) => c.text)));
});

test('every call is tracked with provider, model and tokens', () => {
  const u = usageSummary(1);
  assert.ok(u.calls >= 2 && u.ok >= 2);
  assert.ok(u.byModel.some((m) => m.provider && m.provider !== 'unknown' && m.tokens_in > 0));
  if (LIVE) console.log('[live] usage', JSON.stringify(u.byModel));
});

test('when every provider is rate-limited the owner gets a clear 429 and the failure is logged', { skip: LIVE }, async () => {
  mode = 'limited';
  await assert.rejects(scripts.generate({ topic: 'hope', count: 1 }, 'test'), (e) => e.statusCode === 429);
  mode = 'ok';
  assert.ok(usageSummary(1).recentFailures.some((f) => /429/.test(f.error)));
});
