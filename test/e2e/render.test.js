// Real render: compose → Chromium frames → H.264 → loudness → QC. Needs ffmpeg, Chromium and
// network access to api.polyhaven.com + everyayah.com (or a warm storage/ cache, which is reused).
import { TMP } from '../helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../server/lib/config.js';
import { seedReciters } from '../../server/lib/reciters.js';
import { createProject, requestRender, renderJob, getProject, publishGate } from '../../server/lib/production.js';
import { claimNext } from '../../server/lib/jobs.js';

// reuse downloaded panoramas / recitation files if present
for (const [from, to] of [['storage/cache/bg', 'cache/bg'], ['storage/media/everyayah', 'media/everyayah']]) {
  const src = path.join(ROOT, from);
  if (existsSync(src)) { mkdirSync(path.dirname(path.join(TMP, to)), { recursive: true }); symlinkSync(src, path.join(TMP, to)); }
}

test('recitation reel renders to a valid 1080×1920 H.264 MP4 and passes religious, sync, subtitle and technical QC', { timeout: 600_000 }, async () => {
  seedReciters();
  const { project } = createProject({ title: 'E2E 94:5-6', format: 'recitation-arabic-english',
    spec: { topic: 'patience', style: 'night-sky', quran: { surah: 94, from: 5, to: 6, sourceId: 'everyayah:Alafasy_128kbps' } } }, 'test');
  requestRender(project.id, 'test');
  const job = claimNext(['render']);
  await renderJob(job);
  const p = getProject(project.id);
  const qc = p.render.qc;
  assert.equal(qc.media.width, 1080);
  assert.equal(qc.media.height, 1920);
  assert.equal(qc.media.fps, 30);
  const byCat = (c) => qc.checks.filter((x) => x.category === c);
  for (const cat of ['religious', 'sync', 'subtitles', 'technical', 'audio']) {
    const bad = byCat(cat).filter((x) => x.status === 'fail');
    assert.deepEqual(bad.map((x) => x.name), [], `${cat} checks failed: ${bad.map((x) => JSON.stringify(x)).join(" | ")}`);
  }
  // the EveryAyah recording has no documented permission → rights block publishing (correct)
  assert.equal(qc.publishBlocked, true);
  assert.ok(qc.checks.some((c) => c.category === 'rights' && c.status === 'fail'));
  assert.equal(p.status, 'in_review');
  assert.equal(publishGate(p).allowed, false);
  assert.ok(existsSync(path.join(TMP, p.render.output_path)));
});
