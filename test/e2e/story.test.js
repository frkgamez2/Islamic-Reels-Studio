// Real render of a story reel (illustrated style: no downloads). Placeholder wording only.
import { TMP } from '../helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync } from 'node:fs';
import path from 'node:path';
import { createProject, requestRender, renderJob, getProject, publishGate } from '../../server/lib/production.js';
import { claimNext } from '../../server/lib/jobs.js';

test('a story renders to a valid MP4 that passes QC and waits for the owner', { timeout: 300_000 }, async () => {
  const story = { title: 'A placeholder story title', blocks: [
    { type: 'history', text: 'This placeholder narration fills the card so that the layout is tested with a realistic amount of text. It makes no historical claim, and it ends here.', sources: ['Example Book of History, volume 1, page 23', 'Second Example Source, page 4'], disputed: true, disputedNoted: true },
    { type: 'quran', surah: 94, from: 5, to: 5 }] };
  const { project } = createProject({ title: story.title, format: 'story', spec: { style: 'illustrated-night', story } }, 'test');
  requestRender(project.id, 'test');
  await renderJob(claimNext(['render']));
  const p = getProject(project.id);
  if (process.env.KEEP) copyFileSync(path.join(TMP, p.render.output_path), process.env.KEEP);
  assert.deepEqual(p.render.qc.checks.filter((c) => c.status === 'fail'), []);
  assert.ok(p.render.qc.checks.some((c) => c.name === 'Every part shown in full with its source' && c.status === 'pass'));
  assert.equal(p.status, 'in_review');
  assert.equal(publishGate(p).allowed, false);
});
