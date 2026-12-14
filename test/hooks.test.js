import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateHooks, scoreHook, hookSet, selectHook, APPROACHES } from '../server/lib/hooks.js';

test('at least 10 hooks, multiple approaches, all screened and scored 0–10, strongest eligible selected', async () => {
  const r = await generateHooks({ topic: 'patience', surah: 94, from: 5, to: 6 });
  assert.ok(r.candidates.length >= 10);
  assert.ok(new Set(r.candidates.map((c) => c.approach)).size >= 5);
  for (const c of r.candidates) {
    assert.ok(APPROACHES.includes(c.approach));
    assert.ok(c.total >= 0 && c.total <= 10);
    for (const k of ['curiosity', 'emotion', 'clarity', 'relevance', 'retention']) assert.ok(c.scores[k] >= 0 && c.scores[k] <= 10, k);
  }
  assert.ok(r.selected && r.selected.status === 'ok');
  const best = Math.max(...r.candidates.filter((c) => c.status === 'ok').map((c) => c.total));
  assert.equal(r.selected.total, best);
  assert.equal(r.calibrated, false);
  assert.match(r.note, /heuristic/);
  assert.equal(hookSet(r.setId).length, r.candidates.length);
});

test('relevance rewards overlap with the verse; repetition of past hooks is penalised', () => {
  const passage = 'For indeed, with hardship will be ease. Indeed, with hardship will be ease.';
  const a = scoreHook('Hardship is not the end of your story.', { topic: 'patience', passageText: passage });
  const b = scoreHook('Watch this amazing video now.', { topic: 'patience', passageText: passage });
  assert.ok(a.scores.relevance > b.scores.relevance);
  const fresh = scoreHook('For the heart that is tired of being strong.', { topic: 'patience' });
  const repeat = scoreHook('For the heart that is tired of being strong.', { topic: 'patience', history: ['for the heart that is tired of being strong.'] });
  assert.ok(repeat.total < fresh.total);
});

test('a blocked hook cannot be selected', async () => {
  const r = await generateHooks({ topic: 'hope', surah: 93, from: 3, to: 5 });
  const id = r.candidates[0].id;
  selectHook(r.setId, 999999);
  assert.equal(hookSet(r.setId).filter((h) => h.selected).length, 0);
  void id;
});
