// Downloads the CC0 panoramas for every visual style (idempotent, cached).
import { getDb, closeDbs } from '../server/lib/db.js';
import { VISUAL_STYLES, ensureStyleAssets } from '../server/lib/visuals.js';

getDb();
const only = process.argv.slice(2);
for (const s of VISUAL_STYLES) {
  if (s.kind === 'video' || (only.length && !only.includes(s.id))) continue;
  try {
    const { asset } = await ensureStyleAssets(s.id);
    console.log(`✓ ${s.id.padEnd(16)} ${asset.provider_id} (${asset.meta.width}px, CC0 by ${asset.author})`);
  } catch (e) {
    console.error(`✗ ${s.id}: ${e.message}`);
    process.exitCode = 1;
  }
}
closeDbs();
