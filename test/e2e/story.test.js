// Real renders of the two sample stories: voice, sound, scenes, subtitles, QC. Needs ffmpeg and Chromium, and network
// access for the voice model and Poly Haven unless storage/cache already holds them.
import { TMP } from '../helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../server/lib/config.js';
import { createProject, requestRender, renderJob, getProject, publishGate } from '../../server/lib/production.js';
import { claimNext } from '../../server/lib/jobs.js';
import { CAVE, YUNUS } from '../fixtures/stories.js';

for (const d of ['cache/bg', 'cache/models', 'cache/narration']) {
  const src = path.join(ROOT, 'storage', d);
  if (existsSync(src)) { mkdirSync(path.join(TMP, 'cache'), { recursive: true }); symlinkSync(src, path.join(TMP, d)); }
}

for (const [name, sample] of [['yunus', YUNUS], ['cave', CAVE]]) test(`${name}: a narrated story passes QC and waits for the owner`, { timeout: 400_000 }, async () => {
  const { project } = createProject(sample, 'test');
  requestRender(project.id, 'test');
  await renderJob(claimNext(['render']));
  const p = getProject(project.id), qc = p.render.qc;
  const file = path.join(TMP, p.render.output_path);
  if (process.env.KEEP) for (const x of ['.mp4', '.srt']) copyFileSync(file.replace(/\.mp4$/, x), path.join(process.env.KEEP, name + x));
  assert.deepEqual(qc.checks.filter((c) => c.status === 'fail'), []);
  for (const n of ['Every part shown in full with its source', 'AI voice reads only the narration', 'Loudness & peaks', 'Text cards fit the screen'])
    assert.equal(qc.checks.find((c) => c.name === n)?.status, 'pass', `${n}: ${qc.checks.find((c) => c.name === n)?.detail}`);
  assert.match(readFileSync(path.join(TMP, 'renders', project.id, path.basename(p.render.subtitlesUrl)), 'utf8'), /-->/);
  assert.equal(p.status, 'in_review');
  assert.equal(publishGate(p).allowed, false);
});
