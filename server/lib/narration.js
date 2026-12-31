// Narration for story reels: a synthetic voice reads the owner's own narration only. It never reads the Quran or a
// hadith, and it is always disclosed. Voices are the engine's stock voices; no real person is cloned or imitated.
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { config } from './config.js';
import { readWavMono } from './joins.js';
import { httpError } from './auth.js';
import { speechParts } from './pronounce.js';

const run = promisify(execFile);
export const SR = 48000;
export const VOICES = [
  { id: 'af_heart', name: 'Heart', about: 'American, female' },
  { id: 'am_fenrir', name: 'Fenrir', about: 'American, male' },
  { id: 'am_michael', name: 'Michael', about: 'American, male' },
  { id: 'af_bella', name: 'Bella', about: 'American, female' },
  { id: 'bf_emma', name: 'Emma', about: 'British, female' },
  { id: 'bm_george', name: 'George', about: 'British, male' },
];
export const PACES = { calm: 0.88, natural: 0.96 };
export const NARRATION_CREDIT = 'Narration: AI voice (Kokoro)';
export const sampleText = 'Take a quiet moment. This is how your story will sound.';

export function assertNarration(n) {
  if (!n?.voice) return;
  if (!VOICES.some((v) => v.id === n.voice)) throw httpError(400, 'Unknown narration voice');
  if (n.pace && !PACES[n.pace]) throw httpError(400, 'Unknown narration pace');
}

/** What the voice says for a text: the same words, with honorifics spoken and letters the engine cannot read made plain. */
export function spokenText(text) {
  return String(text)
    .replace(/\uFDFA/g, ', peace and blessings be upon him,')
    .replace(/\((?:[ʿ‘'`]?alayhi(?:s| as-| al-)? ?sal[āa]m|pbuh)\)/gi, ', peace be upon him,')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ʿʾ]/g, '')
    .replace(/\s+,/g, ',').replace(/,\s*([.,;:!?])/g, '$1').replace(/\s+/g, ' ').trim();
}

function synthesise(job) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--no-warnings', fileURLToPath(new URL('../../worker/tts.js', import.meta.url))], { stdio: ['pipe', 'ignore', 'pipe'], env: { ...process.env, NODE_USE_ENV_PROXY: '1' } });
    let err = '';
    child.stderr.on('data', (d) => { if (err.length < 4000) err += d; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) return resolve();
      const why = /Cannot find (package|module)/.test(err) ? 'the voice engine is not installed (npm install)' : err.match(/TTS: ([^\n]*)/)?.[1] || `exit ${code}`;
      return reject(httpError(503, `Narration could not be made: ${why}. Nothing was rendered; choose "No voice" to render without it.`));
    });
    child.stdin.end(JSON.stringify(job));
  });
}

/** Speak each text once (cached). Returns Map(text → { file, ms }) with 48 kHz mono clips, silence trimmed. */
export async function narrate(texts, { voice, pace = 'calm' }) {
  assertNarration({ voice, pace });
  const speed = PACES[pace];
  const dir = path.join(config.cacheDir, 'narration');
  mkdirSync(dir, { recursive: true });
  const items = [...new Set(texts)].map((text) => {
    const parts = speechParts(spokenText(text));
    const key = createHash('sha1').update(JSON.stringify({ parts, voice, speed, v: 2 })).digest('hex').slice(0, 20);
    return { text, parts, file: path.join(dir, `${key}.wav`), raw: path.join(dir, `${key}.${process.pid}.raw.wav`) };
  });
  const todo = items.filter((x) => !existsSync(x.file));
  if (todo.length) {
    try {
      await synthesise({ cacheDir: path.join(config.cacheDir, 'models'), voice, speed, lines: todo.map((x) => ({ parts: x.parts, out: x.raw })) });
      for (const x of todo) {
        // rumble out, padding trimmed at both ends, gentle levelling; the edges are faded so no phrase clicks
        const trim = 'silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.04';
        await run('ffmpeg', ['-y', '-v', 'error', '-i', x.raw, '-af', `highpass=f=70,${trim},afade=t=in:d=0.01,areverse,${trim},afade=t=in:d=0.04,areverse,acompressor=threshold=-20dB:ratio=2.2:attack=12:release=180:makeup=1.6`,
          '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_s16le', '-f', 'wav', `${x.file}.part`]);
        renameSync(`${x.file}.part`, x.file);
      }
    } finally {
      for (const x of todo) rmSync(x.raw, { force: true });
    }
  }
  return new Map(items.map((x) => {
    const { pcm } = readWavMono(x.file);
    if (pcm.length < SR * 0.15) throw httpError(500, `The voice produced no speech for: "${x.text.slice(0, 60)}"`);
    return [x.text, { file: x.file, ms: Math.round((pcm.length / SR) * 1000) }];
  }));
}

/** 16-bit PCM WAV from equal-length channels. */
export function writeWav(file, channels, sr = SR) {
  const n = channels[0].length, c = channels.length;
  const buf = Buffer.alloc(44 + n * c * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * c * 2, 4); buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(c, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * c * 2, 28); buf.writeUInt16LE(c * 2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * c * 2, 40);
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, channels[k][i])) * 32767), 44 + (i * c + k) * 2);
  writeFileSync(file, buf);
}
