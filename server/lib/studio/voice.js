// The studio's narrator for stories and motivation. A voice designed from a written description (Qwen3-TTS VoiceDesign,
// Apache-2.0, open weights, runs on this machine) performs the whole script in one take; nobody real is copied. It never
// reads the Quran or a hadith and never stands in for a Sheikh. Without that model the stock narrator (Kokoro) is used.
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdirSync } from 'node:fs';
import { config, ROOT } from '../config.js';
import { readWavMono } from '../joins.js';
import { narrate, writeWav } from '../narration.js';

const run = promisify(execFile);
export const VOICE_CREDIT = 'Narration: AI voice';
const PY = `
import json, sys, torch, soundfile as sf
from qwen_tts import Qwen3TTSModel
j = json.load(sys.stdin); m = Qwen3TTSModel.from_pretrained(j["model"], device_map="cpu", dtype=torch.bfloat16, attn_implementation="sdpa")
torch.manual_seed(j["seed"]); w, sr = m.generate_voice_design(text=j["take"], instruct=j["voice"], language="English", max_new_tokens=1400); sf.write(j["out"], w[0], sr)
`;
export const takeFile = (v) => v.file ? path.join(ROOT, v.file) : path.join(config.cacheDir, 'narration', `take-${createHash('sha1').update(JSON.stringify([v.design, v.take, v.seed ?? 7])).digest('hex').slice(0, 20)}.wav`);

/** One recorded take of the full script: { pcm, sr } at 48 kHz mono, cleaned and gently levelled. */
export async function narratorTake(v) {
  const file = takeFile(v); mkdirSync(path.dirname(file), { recursive: true });
  if (!existsSync(file)) {
    const python = process.env.STUDIO_VOICE_PYTHON, model = process.env.STUDIO_VOICE_MODEL;
    if (python && model) await new Promise((ok, no) => { const p = spawn(python, ['-c', PY], { stdio: ['pipe', 'ignore', 'pipe'] }); let e = ''; p.stderr.on('data', (d) => (e = (e + d).slice(-600))); p.on('error', no); p.on('close', (c) => (c ? no(new Error(`narrator failed: ${e}`)) : ok())); p.stdin.end(JSON.stringify({ model, voice: v.design, take: v.take, seed: v.seed ?? 7, out: file })); });
    else { // stock narrator, sentence by sentence, with a breath between them
      const s = v.take.match(/[^.!?]+[.!?]+/g).map((x) => x.trim()), clips = await narrate(s, { voice: v.fallback || 'bm_george', pace: 'calm' }), parts = s.map((x) => readWavMono(clips.get(x).file).pcm), gap = 0.35 * 48000, out = new Float32Array(parts.reduce((n, p) => n + p.length + gap, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length + gap; } writeWav(file, [out]);
    }
  }
  const clean = file.replace(/\.wav$/, v.gentle ? '.gentle.48k.wav' : '.48k.wav');
  if (v.gentle && !existsSync(clean)) await run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-af', 'afade=t=in:d=0.07:curve=hsin,highpass=f=60,equalizer=f=6800:t=q:w=1.5:g=-2.5', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', clean]); // no compressor: the voice keeps its own soft dynamics
  if (!existsSync(clean)) await run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-af', 'highpass=f=65,equalizer=f=240:t=q:w=1:g=-1.2,equalizer=f=3600:t=q:w=1:g=1.4,acompressor=threshold=-22dB:ratio=2.2:attack=12:release=160:makeup=1.6,alimiter=limit=0.8:level=false', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', clean]);
  return readWavMono(clean);
}
export async function pcm16k(file) { const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], { encoding: 'buffer', maxBuffer: 1 << 28 }); return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length)); }
