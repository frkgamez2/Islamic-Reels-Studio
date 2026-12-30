// Genuine recitations a studio reel may use. Only recordings listed in assets/recitation/recitations.json, cut only where an
// ayah begins or ends, and never mixed with music or changed. The files stay in storage/recitation (not in the repository).
import path from 'node:path';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ROOT } from '../config.js';

export const RECITATIONS = JSON.parse(readFileSync(path.join(ROOT, 'assets', 'recitation', 'recitations.json'), 'utf8'));

/** The piece of a recording that holds exactly the ayat shown. */
export function recitedPart(id, { surah, from, to = from, piece }) {
  const r = RECITATIONS[id];
  if (!r) throw new Error(`Recitation ${id} is not in the list`);
  if (piece !== undefined) { // one phrase of an ayah, with its own words (a reciter may stop inside an ayah, or say a phrase again)
    const p = r.pieces?.[piece]; if (r.surah !== surah || p?.ayah !== from || to !== from) throw new Error(`Recitation ${id} has no piece ${piece} in Quran ${surah}:${from}`);
    return { id, reciter: r.reciter, status: r.status, from: p.from, to: p.to, words: p.words, english: p.english };
  }
  if (r.surah !== surah || !r.ayat[from] || !r.ayat[to]) throw new Error(`Recitation ${id} does not hold Quran ${surah}:${from}-${to}`);
  return { id, reciter: r.reciter, status: r.status, from: r.ayat[from][0], to: r.ayat[to][1] };
}

export async function recitationFile(id) {
  const r = RECITATIONS[id], f = path.join(ROOT, 'storage', 'recitation', `${id}.${r.ext || 'mp3'}`);
  if (!existsSync(f)) { const a = await fetch(r.file); if (!a.ok) throw new Error(`${id}: ${a.status}`); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, Buffer.from(await a.arrayBuffer())); }
  if (createHash('sha256').update(readFileSync(f)).digest('hex') !== r.sha256) throw new Error(`${id} is not the recording that was checked`);
  return f;
}
