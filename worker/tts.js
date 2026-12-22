// Local Kokoro-82M speech (Apache-2.0, no provider calls). Runs as a short-lived child process: the engine changes
// process-wide error handling and holds about 1 GB, which must not stay in the server or the render worker.
// stdin: { cacheDir, voice, speed, lines: [{ parts: [string | { ipa }], out }] }. Writes 32-bit float mono WAV files.
import { KokoroTTS } from 'kokoro-js';
import { env } from '@huggingface/transformers';

let raw = '';
for await (const chunk of process.stdin) raw += chunk;
const { cacheDir, voice, speed, lines } = JSON.parse(raw);
env.cacheDir = cacheDir;
try {
  const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'fp32', device: 'cpu' });
  const speak = tts.generate_from_ids.bind(tts), tokenizer = tts.tokenizer;
  // the engine's own text → phoneme step, without speaking
  const phonemes = async (text) => {
    if (!/[\p{L}\p{N}]/u.test(text)) return text;
    let got = '';
    tts.tokenizer = (p) => { got = p; return { input_ids: null }; };
    tts.generate_from_ids = async () => null;
    await tts.generate(text.trim(), { voice, speed });
    return `${/^\s/.test(text) ? ' ' : ''}${got.trim()}${/\s$/.test(text) ? ' ' : ''}`;
  };
  for (const { parts, out } of lines) {
    let all = '';
    for (const p of parts) all += typeof p === 'string' ? await phonemes(p) : p.ipa;
    const { input_ids } = tokenizer(all.trim(), { truncation: false });
    if (input_ids.dims.at(-1) > 510) throw new Error('a phrase is too long to speak');
    await (await speak(input_ids, { voice, speed })).save(out);
  }
  process.exit(0);
} catch (e) {
  process.stderr.write(`TTS: ${String(e?.message || e).slice(0, 400)}`); // the engine's own crash output is megabytes long
  process.exit(1);
}
