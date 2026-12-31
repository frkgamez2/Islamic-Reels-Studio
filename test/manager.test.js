import { fakeRenderedProject } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { getDb, now } from '../server/lib/db.js';
import { analyze, createExperiment, assignVariant, evaluateExperiment, generateReport } from '../server/lib/manager.js';
import { recordMetrics } from '../server/lib/business.js';
import { parseRequest } from '../server/lib/batch.js';

test('with no analytics the manager says so instead of guessing', () => {
  const a = analyze();
  assert.equal(a.enough, false);
  assert.match(a.note, /No published videos/);
  assert.deepEqual(a.recommendations, []);
});

async function published({ platform, views, retention, approach, topic, shares = 0, saves = 0, firstRecitationS = 1.5, hookWords = 8 }) {
  const id = await fakeRenderedProject({ qc: { production: { durationS: 30, firstRecitationS, hookWords, minArabicPx: 84 } }, spec: { topic, hook: { text: `Hook ${approach} ${Math.random()}`, approach } } });
  const pid = `pub-${id}`;
  const remote = `rm-${id}`;
  getDb().prepare("INSERT INTO publications (id, project_id, render_id, platform, status, scheduled_at, published_at, remote_id, caption, hashtags, authorized_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(pid, id, `r-${id}`, platform, 'published', now(), new Date(Date.now() - 3 * 864e5).toISOString(), remote, '', '[]', 'owner', now());
  recordMetrics([{ platform, remote_id: remote, date: new Date().toISOString().slice(0, 10), views, retention, likes: Math.round(views / 20), comments: 2, shares, saves }], 'csv');
  return id;
}

test('real metrics → over/under-performers, approach comparison, diagnoses, WHAT’S WORKING / NOT', async () => {
  const exp = createExperiment({ variable: 'hook_approach', variants: ['question', 'struggle'] }, 'test');
  for (let i = 0; i < 4; i++) assignVariant(exp.id, await published({ platform: 'youtube', views: 5000 + i * 100, retention: 0.72, approach: 'question', topic: 'patience', shares: 80 }), 'question');
  for (let i = 0; i < 4; i++) assignVariant(exp.id, await published({ platform: 'youtube', views: 900 + i * 50, retention: 0.28, approach: 'struggle', topic: 'gratitude', firstRecitationS: 5.2, hookWords: 18 }), 'struggle');
  const a = analyze();
  assert.equal(a.enough, true);
  assert.equal(a.analysed, 8);
  assert.ok(a.overperformers.length >= 1 && a.underperformers.length >= 1);
  assert.equal(a.byApproach[0].key, 'question');
  assert.ok(a.working.some((w) => w.area === 'Hook approach' && w.finding === 'question'));
  assert.ok(a.notWorking.some((w) => w.area === 'Slow opening'));
  assert.ok(a.diagnoses.every((d) => d.reasons.some((r) => r.issue === 'Hook too long')));
  assert.ok(a.recommendations.length > 0);
  assert.equal(a.postingTimes.enough, false, 'posting times need ≥10 videos');
  const e = evaluateExperiment(exp.id, { conclude: true });
  assert.equal(e.result.winner, 'question');
  assert.equal(e.status, 'concluded');
});

test('weekly report is stored with best/worst, reasons and a prioritized plan', async () => {
  const r = await generateReport({ kind: 'weekly' }, 'test');
  assert.equal(r.kind, 'weekly');
  assert.ok(r.content.best.length > 0);
  assert.ok(r.content.plan.length > 0);
  assert.equal(r.provider, 'deterministic');
});

test('plain-language batch requests are parsed with stated assumptions', () => {
  const p = parseRequest('Make 5 videos today about gratitude');
  assert.equal(p.count, 5);
  assert.equal(p.topic, 'gratitude');
  assert.deepEqual(p.assumptions, []);
  const q = parseRequest('make some videos');
  assert.equal(q.topic, 'hope');
  assert.ok(q.assumptions.length >= 2);
  assert.equal(parseRequest('Make 50 videos about patience').count, 12);
});
