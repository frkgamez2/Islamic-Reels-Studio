// Regenerate the short voice samples played on the Islamic Stories page: node scripts/voice-samples.js
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../server/lib/config.js';
import { VOICES, narrate, sampleText } from '../server/lib/narration.js';

const dir = path.join(ROOT, 'web/public/voices');
mkdirSync(dir, { recursive: true });
for (const { id } of VOICES) {
  const { file, ms } = (await narrate([sampleText], { voice: id })).get(sampleText);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', file, '-af', 'loudnorm=I=-16:TP=-1.5', '-ar', '44100', '-b:a', '64k', path.join(dir, `${id}.mp3`)]);
  console.log(id, ms, 'ms');
}
