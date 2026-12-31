// Audio pipeline: fetch per-ayah recordings, build passage audio with EXACT verse
// boundaries, analyse quality, and manage word-level timing (imported or human-verified).
import { checkRealVoice } from './realvoice.js';
import { verseJoinIssues } from './joins.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdirSync, existsSync, writeFileSync, readFileSync, statSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { config } from './config.js';
import { getDb, now } from './db.js';
import { getAyahs, getSurah } from './quran.js';
import { getSource, everyayahFolder, mp3quranSource } from './reciters.js';
import { rasmForm } from './arabic.js';
import { httpError } from './auth.js';
import { isUpload, uploadFile } from './recordings.js';

const run = promisify(execFile);
const SR = 48000;

export async function ffprobeDuration(file) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  return Math.round(parseFloat(stdout) * 1000);
}

const pad3 = (n) => String(n).padStart(3, '0');

/** Download (once) a single ayah file from an EveryAyah collection. */
export async function fetchEveryAyah(folder, surah, ayah, { basmala = false } = {}) {
  if (!/^[A-Za-z0-9_\-.]+$/.test(folder)) throw httpError(400, 'Invalid folder');
  const name = basmala ? 'bismillah.mp3' : `${pad3(surah)}${pad3(ayah)}.mp3`;
  const dir = path.join(config.mediaDir, 'everyayah', folder);
  const file = path.join(dir, name);
  if (existsSync(file) && statSync(file).size > 1000) return file;
  mkdirSync(dir, { recursive: true });
  const url = `https://everyayah.com/data/${folder}/${name}`;
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) { lastErr = new Error(`HTTP ${res.status} for ${url}`); if (res.status === 404) break; throw lastErr; }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 1000) throw new Error(`Suspiciously small file from ${url}`);
      writeFileSync(file + '.part', buf);
      renameSync(file + '.part', file);
      return file;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
  // Some EveryAyah folders have no bismillah.mp3: use the same reciter's recitation of 1:1, which IS the Basmala.
  if (basmala && /HTTP 404/.test(lastErr?.message || '')) return fetchEveryAyah(folder, 1, 1);
  throw new Error(`Could not download ${url}: ${lastErr?.message}. Is everyayah.com allowed by the network policy?`);
}

async function download(url, file, minBytes = 1000) {
  if (existsSync(file) && statSync(file).size > minBytes) return file;
  mkdirSync(path.dirname(file), { recursive: true });
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) { lastErr = new Error(`HTTP ${res.status} for ${url}`); if (res.status === 404) break; throw lastErr; }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < minBytes) throw new Error(`Suspiciously small file from ${url}`);
      writeFileSync(file + '.part', buf);
      renameSync(file + '.part', file);
      return file;
    } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt)); }
  }
  throw new Error(`Could not download ${url}: ${lastErr?.message}. Is ${new URL(url).host} allowed by the network policy?`);
}

/** Download (once) a full-surah recording from mp3quran.net. */
export async function fetchMp3QuranSurah(sourceId, surah) {
  const m = mp3quranSource(sourceId);
  getSurah(surah);
  return download(`${m.folder}${pad3(surah)}.mp3`, path.join(config.mediaDir, 'mp3quran', m.slug, `${pad3(surah)}.mp3`), 20_000);
}

/** Decode to 48 kHz stereo PCM WAV and return exact duration (from sample count). An optional
 *  [startMs, endMs] cuts one ayah out of a full-surah recording (decode-accurate seek, 30/60 ms fades). */
async function toWav(input, out, trim) {
  // Trim inside the filter chain, then fade: with output-side -ss/-to the fades ran on the whole surah (areverse
  // reversed all of it), so the ayah's own edges had none and clicked (found by joins.js on mp3quran 94:1-8).
  const fade = trim ? ['-af', `atrim=start=${(trim.startMs / 1000).toFixed(3)}:end=${(trim.endMs / 1000).toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=0.03,areverse,afade=t=in:d=0.06,areverse`] : [];
  await run('ffmpeg', ['-y', '-v', 'error', '-i', input, ...fade, '-ac', '2', '-ar', String(SR), '-c:a', 'pcm_s16le', out]);
  const buf = readFileSync(out);
  const dataIdx = buf.indexOf('data', 12, 'ascii');
  const bytes = buf.readUInt32LE(dataIdx + 4);
  return Math.round((bytes / 4 / SR) * 1000);
}

export async function analyseAudio(file) {
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'volumedetect,ebur128=peak=true', '-f', 'null', '-'], { maxBuffer: 64 * 1024 * 1024 });
  const num = (re) => {
    const m = stderr.match(re);
    return m ? parseFloat(m[1]) : null;
  };
  return {
    meanVolumeDb: num(/mean_volume:\s*(-?[\d.]+) dB/),
    maxVolumeDb: num(/max_volume:\s*(-?[\d.]+) dB/),
    integratedLufs: num(/Integrated loudness:\s*\n\s*I:\s*(-?[\d.]+) LUFS/),
    truePeakDb: num(/True peak:\s*\n\s*Peak:\s*(-?[\d.]+) dBFS/),
  };
}

/**
 * Build the audio for a passage from a per-ayah source. Each verse occupies a known
 * interval because we assemble the file ourselves — the boundaries are exact, not detected.
 */
export async function buildPassageAudio({ sourceId, surah, from, to, includeBasmala = true, gapMs = 450, leadInMs = 1200, tailMs = 1800, continuous = false }) {
  const folder = everyayahFolder(sourceId);
  const mq = folder ? null : mp3quranSource(sourceId);
  const up = isUpload(sourceId);
  if (!folder && !mq && !up) throw httpError(400, 'Passage assembly needs a per-ayah source (EveryAyah-style), a word-timed mp3quran.net source or an uploaded recording with marked ayahs.');
  getSource(sourceId);
  getSurah(surah);
  const segs = [];
  let withBasmala = includeBasmala && from === 1 && surah !== 1 && surah !== 9;
  if (mq || up) {
    // Full-surah file: each ayah is cut at the edges of its own timed words (imported, cited timings),
    // or, for an uploaded recording, at the start and end a person marked by ear.
    const spans = getDb().prepare("SELECT level, ayah, start_ms, end_ms FROM timings WHERE source_id=? AND surah=? AND level IN ('ayah','basmala')").all(sourceId, surah);
    for (let a = from; a <= to; a++)
      if (!spans.some((r) => r.level === 'ayah' && r.ayah === a)) throw httpError(409, `No timings for ${surah}:${a} on this recording — ${up ? 'mark its ayahs' : "import the surah's word timings"} first.`);
    const file = up ? uploadFile(sourceId) : await fetchMp3QuranSurah(sourceId, surah);
    const basm = spans.find((r) => r.level === 'basmala');
    if (withBasmala && !basm) withBasmala = false; // no clearly timed basmala in the reciter's own voice: leave it out rather than guess
    if (withBasmala) segs.push({ kind: 'basmala', surah: 1, ayah: 1, file, trim: { startMs: basm.start_ms, endMs: basm.end_ms } });
    for (let a = from; a <= to; a++) {
      const sp = spans.find((r) => r.level === 'ayah' && r.ayah === a);
      segs.push({ kind: 'ayah', surah, ayah: a, file, trim: { startMs: sp.start_ms, endMs: sp.end_ms } });
    }
  } else {
    if (withBasmala) segs.push({ kind: 'basmala', surah: 1, ayah: 1, file: await fetchEveryAyah(folder, 0, 0, { basmala: true }) });
    for (let a = from; a <= to; a++) segs.push({ kind: 'ayah', surah, ayah: a, file: await fetchEveryAyah(folder, surah, a) });
  }
  const key = createHash('sha1').update(JSON.stringify({ sourceId, folder, surah, from, to, withBasmala, gapMs, leadInMs, tailMs, ...(continuous ? { continuous } : {}),
    trims: segs.map((x) => x.trim || null), v: 5 })).digest('hex').slice(0, 16); // v4: trimmed ayahs get their edge fades (older cached passages clicked); v5: the voice check
  const dir = path.join(config.cacheDir, 'passages', key);
  mkdirSync(dir, { recursive: true });
  const manifestFile = path.join(dir, 'manifest.json');
  if (existsSync(manifestFile)) return JSON.parse(readFileSync(manifestFile, 'utf8'));

  let t = leadInMs;
  const list = [];
  // Consecutive ayahs of one full-surah recording stay one unbroken take: the reciter's own breaths and echo are kept.
  const one = continuous && segs.every((s) => s.trim) ? { startMs: segs[0].trim.startMs, endMs: Math.max(...segs.map((s) => s.trim.endMs)) } : null;
  const silence = async (ms, name) => {
    const f = path.join(dir, name);
    await run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `anullsrc=r=${SR}:cl=stereo`, '-t', String(ms / 1000), '-c:a', 'pcm_s16le', f]);
    return f;
  };
  list.push(await silence(leadInMs, 'lead.wav'));
  const gapFile = await silence(gapMs, 'gap.wav');
  const segments = [];
  if (one) {
    const take = path.join(dir, 'take.wav');
    const dur = await toWav(segs[0].file, take, one);
    list.push(take);
    for (const [i, s] of segs.entries()) {
      const wav = path.join(dir, `seg${i}.wav`); // measured only; the passage uses the unbroken take
      const d = await toWav(s.file, wav, s.trim);
      segments.push({ kind: s.kind, surah: s.surah, ayah: s.ayah, startMs: t + s.trim.startMs - one.startMs, endMs: t + s.trim.startMs - one.startMs + d, durationMs: d,
        file: path.relative(config.storage, s.file), stats: await analyseAudio(wav), boundaryMethod: 'word-timing-edges', boundaryStatus: 'imported' });
    }
    t += dur;
  } else for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const wav = path.join(dir, `seg${i}.wav`);
    const dur = await toWav(s.file, wav, s.trim);
    const stats = await analyseAudio(wav);
    segments.push({ kind: s.kind, surah: s.surah, ayah: s.ayah, startMs: t, endMs: t + dur, durationMs: dur, file: path.relative(config.storage, s.file), stats,
      boundaryMethod: up ? 'human-ayah-marks' : s.trim ? 'word-timing-edges' : 'per-ayah-file', boundaryStatus: s.trim && !up ? 'imported' : 'verified' });
    list.push(wav);
    t += dur;
    if (i < segs.length - 1) {
      list.push(gapFile);
      t += gapMs;
    }
  }
  list.push(await silence(tailMs, 'tail.wav'));
  t += tailMs;
  const concatList = path.join(dir, 'list.txt');
  writeFileSync(concatList, list.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'));
  const out = path.join(dir, 'passage.wav');
  await run('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', concatList, '-c:a', 'pcm_s16le', out]);
  const total = await toWav(out, path.join(dir, 'check.wav'));
  const manifest = { key, sourceId, folder, surah, from, to, withBasmala, audioFile: out, durationMs: total, segments, builtAt: now(),
    checks: verifySegments(segments, total, t) };
  // every ayah edge in the finished file: clicks or pops are reported for a person to hear (never auto-edited)
  const joins = verseJoinIssues(out, segments);
  manifest.checks.issues.push(...joins);
  manifest.checks.joinsChecked = segments.length * 2;
  manifest.voice = checkRealVoice(out);
  writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
  return manifest;
}

/** Sanity checks on verse segments. Anything implausible is flagged for human review. */
export function verifySegments(segments, totalMs, expectedTotalMs) {
  const issues = [];
  for (const s of segments) {
    const words = s.kind === 'basmala' ? 4 : getAyahs(s.surah, s.ayah, s.ayah, { transliteration: false })[0].words.length;
    const perWord = s.durationMs / words;
    if (perWord < 180 || perWord > 4000) issues.push({ level: 'review', ref: `${s.surah}:${s.ayah}`, text: `Duration ${s.durationMs} ms for ${words} words is unusual — confirm the file contains exactly this ayah.` });
    if (s.stats.meanVolumeDb !== null && s.stats.meanVolumeDb < -45) issues.push({ level: 'fail', ref: `${s.surah}:${s.ayah}`, text: 'Segment is nearly silent.' });
    if (s.stats.maxVolumeDb !== null && s.stats.maxVolumeDb >= -0.05) issues.push({ level: 'warn', ref: `${s.surah}:${s.ayah}`, text: 'Possible clipping (peak at 0 dBFS).' });
  }
  if (Math.abs(totalMs - expectedTotalMs) > 25) issues.push({ level: 'fail', text: `Assembled audio length ${totalMs} ms differs from timeline ${expectedTotalMs} ms.` });
  return { ok: !issues.some((i) => i.level === 'fail'), needsReview: issues.some((i) => i.level === 'review'), issues };
}

// ------------------------------------------------------------------ word timings

/**
 * Import word timings in quran-align JSON format:
 * [{ surah, ayah, segments: [[wordStart, wordEnd, startMs, endMs], ...] }]
 * Timestamps are relative to the per-ayah file of the SAME recording.
 */
export function importWordTimings(sourceId, data, { origin, license }) {
  getSource(sourceId);
  if (!Array.isArray(data)) throw httpError(400, 'Expected an array of { surah, ayah, segments }');
  if (!origin || !license) throw httpError(400, 'origin and license are required for imported timing data');
  const db = getDb();
  const ins = db.prepare(`INSERT INTO timings (source_id, surah, ayah, level, word_index, start_ms, end_ms, method, status, confidence, notes)
    VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(source_id, surah, ayah, level, word_index) DO UPDATE SET start_ms=excluded.start_ms,
    end_ms=excluded.end_ms, method=excluded.method, status=excluded.status, notes=excluded.notes`);
  let n = 0;
  const rejected = [];
  db.exec('BEGIN');
  try {
    for (const row of data) {
      const { surah, ayah, segments } = row;
      if (!Number.isInteger(surah) || !Number.isInteger(ayah) || !Array.isArray(segments)) continue;
      let words;
      try {
        words = getAyahs(surah, ayah, ayah, { transliteration: false })[0].words.length;
      } catch {
        rejected.push(`${surah}:${ayah} (no such ayah)`);
        continue;
      }
      let prevEnd = -1;
      for (const [ws, we, s, e] of segments) {
        if (!(ws >= 0 && we > ws && we <= words && e > s && s >= prevEnd - 50)) {
          rejected.push(`${surah}:${ayah} segment [${ws},${we}]`);
          continue;
        }
        prevEnd = e;
        // a segment can cover several words that could not be separated: store it on its first word
        // with the span in notes; the renderer highlights the span together.
        ins.run(sourceId, surah, ayah, 'word', ws, Math.round(s), Math.round(e), `import:${origin}`, 'imported', null,
          JSON.stringify({ span: [ws, we], license }));
        n++;
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return { imported: n, rejected };
}

// ------------------------------------------------------------------ quran-word-align (mp3quran.net) timings
export const VOLTARO = {
  dataset: 'voltarostudio/quran-word-timings-mp3quran',
  base: 'https://huggingface.co/datasets/voltarostudio/quran-word-timings-mp3quran/resolve/main',
  license: 'CC BY 4.0',
  credit: 'Word timings: quran-word-align by Voltaro Studio (CC BY 4.0), on mp3quran.net recordings',
};
const PRE_MS = 60, POST_MS = 160, LOW_CONFIDENCE = 0.5;
const VOLTARO_METHOD = 'import:quran-word-align';

/**
 * Import one surah of quran-word-align timings for an mp3quran.net source.
 * `timings` is the dataset's timings/<reciter>/<surah>.json ({ ayah: [[word, start_ms, end_ms, confidence], ...] });
 * `words` is its hafs-words.json (King Fahd Complex text: { "s:a": [[word, text], ...] });
 * `basmalaWords` are its basmala_words.csv rows for this reciter and surah.
 * An ayah is accepted only if its word list has exactly the Tanzil word count and every word has the same
 * letters as the Tanzil word at that position; the reciter goes through the words once, in order; and the
 * times increase. Anything else is rejected and stays verse-level. No timing is created or adjusted: times
 * are only re-based to the start of the ayah's cut.
 */
export function importMp3QuranTimings(sourceId, surah, timings, words, { basmalaWords = [] } = {}) {
  mp3quranSource(sourceId);
  getSurah(surah);
  if (!timings || typeof timings !== 'object') throw httpError(400, 'timings must be the dataset JSON for one surah');
  const db = getDb();
  const ins = db.prepare(`INSERT INTO timings (source_id, surah, ayah, level, word_index, start_ms, end_ms, method, status, confidence, notes)
    VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(source_id, surah, ayah, level, word_index) DO UPDATE SET start_ms=excluded.start_ms,
    end_ms=excluded.end_ms, method=excluded.method, status=excluded.status, confidence=excluded.confidence, notes=excluded.notes`);
  const ayahNums = Object.keys(timings).map(Number).filter(Number.isInteger).sort((a, b) => a - b);
  const firstStart = (a) => timings[String(a)]?.[0]?.[1];
  const accepted = [], rejected = [];
  let lowConfidence = 0, wordsImported = 0;
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM timings WHERE source_id=? AND surah=? AND method=?').run(sourceId, surah, VOLTARO_METHOD);
    for (const a of ayahNums) {
      let tanzil;
      try { tanzil = getAyahs(surah, a, a, { transliteration: false })[0].words; } catch { rejected.push({ ayah: a, reason: 'no such ayah' }); continue; }
      const rows = timings[String(a)];
      const kf = words?.[`${surah}:${a}`];
      if (!Array.isArray(kf) || kf.length !== tanzil.length) { rejected.push({ ayah: a, reason: `word count ${kf?.length ?? 0} ≠ Tanzil ${tanzil.length}` }); continue; }
      const diff = kf.findIndex(([, t], i) => rasmForm(t) !== rasmForm(tanzil[i].text));
      if (diff >= 0) { rejected.push({ ayah: a, reason: `word ${diff + 1} differs from Tanzil (${kf[diff][1]} / ${tanzil[diff].text})` }); continue; }
      if (!Array.isArray(rows) || rows.length !== tanzil.length || rows.some((r, i) => r[0] !== i + 1)) { rejected.push({ ayah: a, reason: 'reciter repeats or skips words in this ayah' }); continue; }
      if (rows.some((r, i) => !(r[2] > r[1]) || (i && r[1] < rows[i - 1][1]))) { rejected.push({ ayah: a, reason: 'times do not increase' }); continue; }
      const next = firstStart(a + 1);
      const clipStart = Math.max(0, rows[0][1] - PRE_MS);
      const clipEnd = Math.min(rows[rows.length - 1][2] + POST_MS, next ?? Infinity);
      ins.run(sourceId, surah, a, 'ayah', 0, clipStart, clipEnd, VOLTARO_METHOD, 'imported', null, JSON.stringify({ dataset: VOLTARO.dataset, license: VOLTARO.license }));
      for (const [w, st, en, c] of rows) {
        if (c < LOW_CONFIDENCE) lowConfidence++;
        ins.run(sourceId, surah, a, 'word', w - 1, st - clipStart, Math.min(en, clipEnd) - clipStart, VOLTARO_METHOD, 'imported', c,
          JSON.stringify({ span: [w - 1, w], license: VOLTARO.license, dataset: VOLTARO.dataset, tanzilVerified: true }));
        wordsImported++;
      }
      accepted.push(a);
    }
    const b = basmalaWords.filter((r) => Number(r.own_voice) === 1).sort((x, y) => x.word - y.word);
    if (b.length === 4 && b.every((r, i) => Number(r.word) === i + 1) && firstStart(1) !== undefined) {
      const bs = Math.max(0, Number(b[0].start_ms) - PRE_MS), be = Math.min(Number(b[3].end_ms) + POST_MS, firstStart(1) - PRE_MS);
      if (be > bs) ins.run(sourceId, surah, 0, 'basmala', 0, bs, be, VOLTARO_METHOD, 'imported', null, JSON.stringify({ dataset: VOLTARO.dataset, ownVoice: true }));
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return { surah, accepted: accepted.length, rejected, wordsImported, lowConfidence };
}

/** Fetch the dataset's files for one surah from Hugging Face (small JSON/CSV files, cached) and import them. */
export async function importMp3QuranFromDataset(sourceId, surah, { fetchImpl = fetch } = {}) {
  const { slug } = mp3quranSource(sourceId);
  const dir = path.join(config.cacheDir, 'quran-word-align');
  mkdirSync(dir, { recursive: true });
  const cached = async (name, url) => {
    const f = path.join(dir, name);
    if (existsSync(f)) return readFileSync(f, 'utf8');
    const r = await fetchImpl(url);
    if (!r.ok) throw httpError(502, `Could not fetch ${url}: HTTP ${r.status}`);
    const t = await r.text();
    writeFileSync(f, t);
    return t;
  };
  const timings = JSON.parse(await cached(`${slug}-${pad3(surah)}.json`, `${VOLTARO.base}/timings/${slug}/${pad3(surah)}.json`));
  const words = JSON.parse(await cached('hafs-words.json', `${VOLTARO.base}/hafs-words.json`));
  const csv = await cached('basmala_words.csv', `${VOLTARO.base}/basmala_words.csv`);
  const [head, ...lines] = csv.trim().split(/\r?\n/);
  const cols = head.split(',');
  const basmalaWords = lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [cols[i], v])))
    .filter((r) => r.reciter === slug && Number(r.surah) === surah).map((r) => ({ ...r, word: Number(r.word) }));
  return importMp3QuranTimings(sourceId, surah, timings, words, { basmalaWords });
}

/** Human tap-sync: a reviewer listens and marks each word start. Stored as verified. */
export function saveHumanWordTimings(sourceId, surah, ayah, marks, actor) {
  getSource(sourceId);
  const words = getAyahs(surah, ayah, ayah, { transliteration: false })[0].words.length;
  if (!Array.isArray(marks) || marks.length !== words) throw httpError(400, `Expected ${words} word marks for ${surah}:${ayah}, got ${marks?.length}`);
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i];
    if (!(m.endMs > m.startMs) || (i && m.startMs < marks[i - 1].startMs)) throw httpError(400, `Word ${i + 1}: timings must be increasing`);
  }
  const db = getDb();
  const ins = db.prepare(`INSERT INTO timings (source_id, surah, ayah, level, word_index, start_ms, end_ms, method, status, confidence, notes)
    VALUES (?,?,?,'word',?,?,?,'human:tap-sync','verified',1,?) ON CONFLICT(source_id, surah, ayah, level, word_index) DO UPDATE SET
    start_ms=excluded.start_ms, end_ms=excluded.end_ms, method=excluded.method, status=excluded.status, notes=excluded.notes`);
  db.exec('BEGIN');
  marks.forEach((m, i) => ins.run(sourceId, surah, ayah, i, Math.round(m.startMs), Math.round(m.endMs), JSON.stringify({ by: actor, at: now(), span: [i, i + 1] })));
  db.exec('COMMIT');
  return { saved: marks.length };
}

export function confirmImportedTimings(sourceId, surah, ayah, actor) {
  const r = getDb().prepare("UPDATE timings SET status='verified', notes=json_set(COALESCE(notes,'{}'), '$.confirmedBy', ?) WHERE source_id=? AND surah=? AND ayah=? AND level='word'")
    .run(actor, sourceId, surah, ayah);
  return { updated: Number(r.changes) };
}

/** Word timings for an ayah, only if the whole ayah is covered consistently. */
export function wordTimingsFor(sourceId, surah, ayah, wordCount) {
  const rows = getDb().prepare("SELECT * FROM timings WHERE source_id=? AND surah=? AND ayah=? AND level='word' ORDER BY word_index").all(sourceId, surah, ayah);
  if (!rows.length) return { status: 'none', words: [] };
  const covered = new Set();
  const out = [];
  for (const r of rows) {
    const n = JSON.parse(r.notes || '{}');
    const [a, b] = n.span || [r.word_index, r.word_index + 1];
    for (let i = a; i < b; i++) covered.add(i);
    out.push({ from: a, to: b, startMs: r.start_ms, endMs: r.end_ms, method: r.method, status: r.status, confidence: r.confidence });
  }
  const complete = covered.size === wordCount;
  const allVerified = out.every((w) => w.status === 'verified');
  return {
    status: !complete ? 'incomplete' : allVerified ? 'verified' : 'imported',
    words: out,
    coverage: covered.size / wordCount,
  };
}
