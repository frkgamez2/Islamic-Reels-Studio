import test from 'node:test';
import assert from 'node:assert/strict';
import { translationReadingIssues } from '../server/lib/reading.js';

test('translationReadingIssues', async (t) => {
  await t.test('comfortable segment returns nothing', () => {
    const segments = [{ id: 1, startMs: 0, endMs: 2000, translation: 'Hello' }];
    assert.deepEqual(translationReadingIssues(segments), []);
  });

  await t.test('long translation over short ayah flagged with right cps', () => {
    const segments = [{ id: 2, startMs: 0, endMs: 1000, translation: 'a'.repeat(25) }];
    const issues = translationReadingIssues(segments);
    assert.deepEqual(issues, [
      { id: 2, cps: 25, durationMs: 1000, reason: 'too fast to read' }
    ]);
  });

  await t.test('900 ms segment flagged as too brief', () => {
    const segments = [{ id: 3, startMs: 0, endMs: 900, translation: 'Hi' }];
    const issues = translationReadingIssues(segments);
    assert.deepEqual(issues, [
      { id: 3, cps: 2.2, durationMs: 900, reason: 'on screen too briefly' }
    ]);
  });

  await t.test('missing translation ignored', () => {
    const segments = [
      { id: 4, startMs: 0, endMs: 500, translation: '' },
      { id: 5, startMs: 0, endMs: 500, translation: null }
    ];
    assert.deepEqual(translationReadingIssues(segments), []);
  });

  await t.test('custom maxCps respected', () => {
    const segments = [{ id: 6, startMs: 0, endMs: 1000, translation: 'a'.repeat(11) }];
    assert.deepEqual(translationReadingIssues(segments, { maxCps: 10 }), [
      { id: 6, cps: 11, durationMs: 1000, reason: 'too fast to read' }
    ]);
  });
});
