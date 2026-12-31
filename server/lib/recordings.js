// Authorized recordings uploaded by the owner (one surah or part of one), with ayah boundaries marked by ear.
// Uploading never grants rights: the source starts "unverified" and publishing stays blocked until evidence is recorded.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createWriteStream, existsSync, mkdirSync, rmSync } from 'node:fs';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { config } from './config.js';
import { audit, getDb, now } from './db.js';
import { getSurah, validateRange } from './quran.js';
import { createSource, getReciter, getSource } from './reciters.js';
import { httpError } from './auth.js';

const run = promisify(execFile);
export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;
const MAX_DURATION_S = 3 * 3600;
// Only plain audio containers, read from the local file: a playlist disguised as audio cannot open other files or URLs.
const SAFE_INPUT = ['-protocol_whitelist', 'file', '-format_whitelist', 'mp3,wav,mov,ogg,flac,aac,matroska'];
const METHOD = 'human:ayah-marks';

export const isUpload = (sourceId) => String(sourceId).startsWith('upload:');

/** The stored recording file of an uploaded source. */
export function uploadFile(sourceId) {
  const s = getSource(sourceId);
  const file = path.join(config.storage, s.local_path || '');
  if (!isUpload(sourceId) || !s.local_path || !existsSync(file)) throw httpError(404, 'The uploaded recording file is missing');
  return file;
}

/** Save an uploaded recording. It is stored as 48 kHz FLAC (lossless), so the times marked in the browser are the
 *  times ffmpeg cuts at (seeking in a variable-bitrate MP3 is not exact). */
export async function saveRecording(stream, { reciterId, surah, title }, actor, { maxBytes = MAX_UPLOAD_BYTES } = {}) {
  if (!reciterId) throw httpError(400, 'Choose the reciter: the name is shown on every video');
  const reciter = getReciter(reciterId);
  const s = getSurah(Number(surah));
  const id = randomUUID();
  const rel = path.join('media', 'uploads', `${id}.flac`);
  const out = path.join(config.storage, rel), raw = `${out}.part`;
  mkdirSync(path.dirname(out), { recursive: true });
  let size = 0;
  const limit = new Transform({ transform(chunk, _enc, cb) {
    size += chunk.length;
    cb(size > maxBytes ? httpError(413, `The file is larger than ${Math.round(maxBytes / 1048576)} MB`) : null, chunk);
  } });
  try {
    await pipeline(stream, limit, createWriteStream(raw));
    let durationMs;
    try {
      await run('ffmpeg', ['-y', '-v', 'error', ...SAFE_INPUT, '-i', raw, '-map', '0:a:0', '-map_metadata', '-1', '-t', String(MAX_DURATION_S), '-ac', '2', '-ar', '48000', '-sample_fmt', 's16', '-f', 'flac', out]);
      const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out]);
      durationMs = Math.round(parseFloat(stdout) * 1000);
    } catch { /* reported below */ }
    if (!(durationMs >= 1000)) throw httpError(400, 'This file is not a readable audio recording (MP3, M4A, WAV, FLAC or OGG)');
    return createSource({ id: `upload:${id}`, kind: 'collection', provider: 'upload', reciter_id: reciter.id, surah: s.number,
      title: String(title || '').trim().slice(0, 200) || `${reciter.name} — ${s.name_en} (uploaded recording)`,
      local_path: rel, duration_ms: durationMs, tags: ['uploaded'],
      notes: 'Uploaded by the owner. Record the rights holder\'s permission before publishing.' }, actor);
  } catch (e) {
    rmSync(out, { force: true });
    throw e;
  } finally {
    rmSync(raw, { force: true });
  }
}

/** Ayahs marked so far, for the marking tool. */
export function ayahMarks(sourceId) {
  const s = getSource(sourceId);
  return { url: `/media/${path.relative(config.storage, uploadFile(sourceId))}`, surah: s.surah, ayahCount: getSurah(s.surah).ayah_count, durationMs: s.duration_ms,
    marks: getDb().prepare("SELECT ayah, start_ms startMs, end_ms endMs FROM timings WHERE source_id=? AND surah=? AND level='ayah' ORDER BY ayah").all(sourceId, s.surah) };
}

/** Save ayah start/end times that a person marked by ear: consecutive ayahs, in order, never overlapping. */
export function saveAyahMarks(sourceId, { from, marks }, actor) {
  const s = getSource(sourceId);
  if (!isUpload(sourceId)) throw httpError(409, 'Only uploaded recordings are marked by ayah');
  if (!Array.isArray(marks) || !marks.length) throw httpError(400, 'Mark at least one ayah');
  const r = validateRange(s.surah, from, Number(from) + marks.length - 1);
  const rows = marks.map((m, i) => ({ ayah: r.from + i, start: Math.round(m?.startMs), end: Math.round(m?.endMs) }));
  rows.forEach((m, i) => {
    if (!(m.start >= 0 && m.end - m.start >= 300 && m.end <= s.duration_ms + 50)) throw httpError(400, `Ayah ${m.ayah}: the end must come after the start, inside the recording`);
    if (i && m.start < rows[i - 1].end) throw httpError(400, `Ayah ${m.ayah} starts before ayah ${m.ayah - 1} ends`);
  });
  const db = getDb();
  const others = db.prepare("SELECT ayah, start_ms s, end_ms e FROM timings WHERE source_id=? AND surah=? AND level='ayah' AND (ayah<? OR ayah>?)").all(sourceId, s.surah, r.from, r.to);
  const first = rows[0], last = rows[rows.length - 1];
  const clash = others.find((o) => (o.ayah < r.from ? o.e > first.start : o.s < last.end));
  if (clash) throw httpError(409, `These times overlap ayah ${clash.ayah}, which is already marked`);
  const ins = db.prepare(`INSERT INTO timings (source_id, surah, ayah, level, word_index, start_ms, end_ms, method, status, confidence, notes)
    VALUES (?,?,?,'ayah',0,?,?,?,'verified',1,?) ON CONFLICT(source_id, surah, ayah, level, word_index) DO UPDATE SET start_ms=excluded.start_ms,
    end_ms=excluded.end_ms, method=excluded.method, status=excluded.status, notes=excluded.notes`);
  db.exec('BEGIN');
  try {
    for (const m of rows) ins.run(sourceId, s.surah, m.ayah, m.start, m.end, METHOD, JSON.stringify({ by: actor, at: now() }));
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  audit(actor, 'recording.ayahs_marked', sourceId, { surah: s.surah, from: r.from, to: r.to });
  return ayahMarks(sourceId);
}

/** Recordings that hold a whole surah can only be used for ayahs whose start and end are known: say so up front. */
export function assertPassageTimed(sourceId, { surah, from, to }) {
  if (!isUpload(sourceId) && !String(sourceId).startsWith('mp3quran:')) return;
  const s = getSource(sourceId);
  if (isUpload(sourceId) && s.surah !== Number(surah)) throw httpError(409, `This recording is surah ${s.surah}, not ${surah}`);
  const have = new Set(getDb().prepare("SELECT ayah FROM timings WHERE source_id=? AND surah=? AND level='ayah'").all(sourceId, Number(surah)).map((r) => r.ayah));
  const missing = [];
  for (let a = Number(from); a <= Number(to); a++) if (!have.has(a)) missing.push(a);
  if (missing.length) throw httpError(409, `${surah}:${missing.join(', ')} not timed on this recording yet. Open Quran Recitations → the reciter and ${isUpload(sourceId) ? 'mark the ayahs' : 'import the word timings for this surah'} first.`);
}
