// Video renderer: Chromium renders deterministic frames of renderer/scene.html,
// ffmpeg encodes H.264 1080x1920. Work is split across several browser pages in parallel.
import http from 'node:http';
import { createReadStream, existsSync, statSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { chromium } from 'playwright';
import { config, ROOT } from '../server/lib/config.js';

const run = promisify(execFile);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.woff2': 'font/woff2', '.woff': 'font/woff', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json' };

function startAssetServer() {
  const roots = [
    ['/renderer/', path.join(ROOT, 'renderer')],
    ['/fonts/', path.join(ROOT, 'node_modules', '@fontsource')],
    ['/media/', config.storage],
  ];
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    for (const [prefix, dir] of roots) {
      if (!url.startsWith(prefix)) continue;
      const file = path.resolve(dir, '.' + url.slice(prefix.length - 1));
      if (!file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) break;
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'max-age=3600' });
      return createReadStream(file).pipe(res);
    }
    res.writeHead(404).end();
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function openScene(browser, base, spec) {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${base}/renderer/scene.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__sceneReady === true);
  const layout = await page.evaluate((s) => window.__scene.init(s), spec);
  return { page, layout, errors };
}

/** Render a single still frame (poster / preview). */
export async function renderStill(spec, tMs, outFile) {
  const server = await startAssetServer();
  const browser = await chromium.launch();
  try {
    const { page, layout, errors } = await openScene(browser, `http://127.0.0.1:${server.address().port}`, spec);
    await page.evaluate((t) => window.__scene.render(t), tMs);
    mkdirSync(path.dirname(outFile), { recursive: true });
    await page.screenshot({ path: outFile, type: outFile.endsWith('.png') ? 'png' : 'jpeg', ...(outFile.endsWith('.png') ? {} : { quality: 92 }) });
    return { layout, errors };
  } finally {
    await browser.close();
    server.close();
  }
}

function encoder(outFile, fps) {
  const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-profile:v', 'high', '-level', '4.2', '-pix_fmt', 'yuv420p',
    '-g', String(fps * 2), '-r', String(fps), '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', outFile]);
  let err = '';
  ff.stderr.on('data', (d) => (err += d));
  const done = new Promise((res, rej) => ff.on('close', (code) => (code === 0 ? res() : rej(new Error(`ffmpeg encode failed: ${err}`)))));
  return { stdin: ff.stdin, done };
}

const write = (stream, buf) => new Promise((res, rej) => (stream.write(buf, (e) => (e ? rej(e) : res())) ));

/** Two-pass linear loudness normalisation (keeps the recitation's natural dynamics). */
async function normaliseAudio(input, output, { targetLufs = -14, truePeak = -1.5 } = {}) {
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', input, '-af', `loudnorm=I=${targetLufs}:TP=${truePeak}:LRA=11:print_format=json`, '-f', 'null', '-'], { maxBuffer: 32 << 20 });
  const m = JSON.parse(stderr.slice(stderr.lastIndexOf('{'), stderr.lastIndexOf('}') + 1));
  const af = `loudnorm=I=${targetLufs}:TP=${truePeak}:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
  await run('ffmpeg', ['-y', '-v', 'error', '-i', input, '-af', af, '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', output]);
  return { measuredInputLufs: +m.input_i, measuredInputTp: +m.input_tp };
}

/**
 * Render a full video.
 * @param {object} o.spec scene spec (see server/lib/compose.js)
 * @param {string|null} o.audioFile WAV/MP3 to mux (null → silent track)
 */
export async function renderVideo({ spec, audioFile, outFile, fps = 30, pages = config.renderConcurrency, onProgress = () => {} }) {
  const work = path.join(path.dirname(outFile), path.basename(outFile, '.mp4') + '.work');
  mkdirSync(work, { recursive: true });
  const totalFrames = Math.ceil((spec.durationMs / 1000) * fps);
  const server = await startAssetServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--disable-gpu-vsync', '--font-render-hinting=none'] });
  const started = Date.now();
  let done = 0, layout, errors = [];
  try {
    const n = Math.max(1, Math.min(pages, Math.ceil(totalFrames / 60)));
    const per = Math.ceil(totalFrames / n);
    const parts = [];
    await Promise.all(Array.from({ length: n }, async (_, k) => {
      const from = k * per, to = Math.min(totalFrames, from + per);
      if (from >= to) return;
      const scene = await openScene(browser, base, spec);
      if (k === 0) layout = scene.layout;
      const part = path.join(work, `part${String(k).padStart(2, '0')}.mp4`);
      parts[k] = part;
      const enc = encoder(part, fps);
      for (let f = from; f < to; f++) {
        await scene.page.evaluate((t) => window.__scene.render(t), (f * 1000) / fps);
        const buf = await scene.page.screenshot({ type: 'jpeg', quality: 94 });
        await write(enc.stdin, buf);
        done++;
        if (done % 15 === 0) onProgress(done / totalFrames * 0.92, `Rendering frames ${done}/${totalFrames}`);
      }
      enc.stdin.end();
      await enc.done;
      errors.push(...scene.errors);
      await scene.page.close();
    }));
    onProgress(0.93, 'Encoding audio');
    const list = path.join(work, 'parts.txt');
    writeFileSync(list, parts.filter(Boolean).map((p) => `file '${p}'`).join('\n'));
    const video = path.join(work, 'video.mp4');
    await run('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', video]);
    let audioInfo = null;
    const norm = path.join(work, 'audio.wav');
    if (audioFile) {
      audioInfo = await normaliseAudio(audioFile, norm, { targetLufs: spec.targetLufs });
    } else {
      await run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', String(spec.durationMs / 1000), norm]);
    }
    onProgress(0.97, 'Muxing');
    await run('ffmpeg', ['-y', '-v', 'error', '-i', video, '-i', norm, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy',
      '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-t', String(spec.durationMs / 1000), '-movflags', '+faststart', outFile]);
    rmSync(work, { recursive: true, force: true });
    onProgress(1, 'Done');
    return { frames: totalFrames, fps, layout, errors, audio: audioInfo, renderSeconds: (Date.now() - started) / 1000 };
  } finally {
    await browser.close();
    server.close();
  }
}
