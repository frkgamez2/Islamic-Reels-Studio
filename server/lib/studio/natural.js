// Natural sound recorded in real places (sea, wind, rain, the crowd at the Haram). It is not music. Every recording is listed in
// assets/sound/natural.json with its author, page and licence; the files stay in storage/sound (not in the repository).
import path from 'node:path';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { ROOT } from '../config.js';

export const NATURAL = JSON.parse(readFileSync(path.join(ROOT, 'assets', 'sound', 'natural.json'), 'utf8'));
export function naturalFile(id) {
  const n = NATURAL[id]; if (!n) throw new Error(`Natural sound ${id} is not in the list`);
  const f = path.join(ROOT, 'storage', 'sound', `${id}.${n.ext}`); if (!existsSync(f)) throw new Error(`${id}: get the file from ${n.page} first`);
  if (createHash('sha256').update(readFileSync(f)).digest('hex') !== n.sha256) throw new Error(`${id} is not the recording that was checked`);
  return f;
}
