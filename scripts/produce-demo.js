// Produces the first demo video and the first production batch of 5 — all UNPUBLISHED.
// Projects are created and render jobs queued; a running worker (npm run worker, or the
// server with WORKER_INLINE=1) renders them, runs QC and places them in the Review Queue.
//   npm run demo            → queue only
//   npm run demo -- --run   → also render here, in this process (no separate worker needed)
import { randomUUID } from 'node:crypto';
import { getDb, now } from '../server/lib/db.js';
import { seedReciters } from '../server/lib/reciters.js';
import { createProject, requestRender } from '../server/lib/production.js';
import { generateHooks, linkHookSet } from '../server/lib/hooks.js';

seedReciters();
const actor = 'demo-script';

async function make({ title, format, topic, style, quran, hook = false, reflection, batchId, translation = 'en.sahih' }) {
  let hookSet = null, hookSpec;
  if (hook) {
    hookSet = await generateHooks({ topic, surah: quran.surah, from: quran.from, to: quran.to });
    if (hookSet.selected) hookSpec = { text: hookSet.selected.text, approach: hookSet.selected.approach };
  }
  const spec = { topic, style, translation, quran, ...(hookSpec ? { hook: hookSpec } : {}), ...(reflection ? { reflection: { text: reflection, label: 'Reflection' } } : {}) };
  const { project } = createProject({ title, format, spec, batchId }, actor);
  if (hookSet) linkHookSet(hookSet.setId, project.id);
  const r = requestRender(project.id, actor);
  console.log(`queued  ${title.padEnd(48)} ${format.padEnd(26)} job #${r.jobId}${hookSpec ? `  hook: “${hookSpec.text}” (${hookSpec.approach}, ${hookSet.selected.total.toFixed(1)})` : ''}`);
  return project.id;
}

// ---- 1. First demo: Alafasy, Surah Ash-Sharh (94:1–8, complete surah), Arabic + English, ~40 s
await make({
  title: 'DEMO — Surah Ash-Sharh · Mishary Alafasy', format: 'recitation-arabic-english', topic: 'patience', style: 'ocean-dawn',
  quran: { surah: 94, from: 1, to: 8, sourceId: 'everyayah:Alafasy_128kbps', includeBasmala: false },
});

// ---- 2. First production batch (5 videos)
const batchId = randomUUID();
getDb().prepare('INSERT INTO batches (id, title, request, status, created_at) VALUES (?,?,?,?,?)')
  .run(batchId, 'First production batch', JSON.stringify({ request: 'First batch: recitation, patience, trusting Allah, daily dua, forgiveness' }), 'in_production', now());
await make({ batchId, title: 'Cinematic recitation — Surah Al-ʿAsr · Abdul Basit', format: 'recitation-arabic-english', topic: 'remembrance', style: 'night-sky',
  quran: { surah: 103, from: 1, to: 3, sourceId: 'everyayah:Abdul_Basit_Murattal_192kbps' } });
await make({ batchId, title: 'Patience reminder — 2:153 · Alafasy', format: 'recitation-hook', topic: 'patience', style: 'rain-window', hook: true,
  quran: { surah: 2, from: 153, to: 153, sourceId: 'everyayah:Alafasy_128kbps' } });
await make({ batchId, title: 'Trusting Allah — 65:3', format: 'verse-reminder', topic: 'tawakkul', style: 'clouds', hook: true,
  reflection: 'Do your part. Then let your heart rest with the One who never sleeps.', quran: { surah: 65, from: 3, to: 3 } });
await make({ batchId, title: 'Daily Dua — the dua of Musa for ease (20:25–28)', format: 'daily-dua', topic: 'dua', style: 'desert-dawn', hook: true,
  reflection: 'Ask, even when you do not have the words.', quran: { surah: 20, from: 25, to: 28 } });
await make({ batchId, title: 'Forgiveness reminder — 39:53 · Maher Al-Muaiqly', format: 'recitation-reflection', topic: 'forgiveness', style: 'misty-forest',
  reflection: 'Your past is not heavier than His mercy.', quran: { surah: 39, from: 53, to: 53, sourceId: 'everyayah:MaherAlMuaiqly128kbps' } });

if (process.argv.includes('--run')) {
  const { runOnce } = await import('../worker/loop.js');
  while (await runOnce(['render'])) { /* render queue until empty */ }
  console.log('All renders finished — open the Review Queue.');
} else {
  console.log('\nRender jobs queued. A running worker will render them and place them in the Review Queue. Nothing will be published.');
}
