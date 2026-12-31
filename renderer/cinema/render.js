// Renders a studio film (server/lib/studio/plan.js) to MP4 or stills. Same approach as renderer/render.js: Chromium draws
// exact frames, several pages share the work, ffmpeg encodes H.264.
import http from 'node:http';
import path from 'node:path';
import { createReadStream, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { ROOT } from '../../server/lib/config.js';

const run = promisify(execFile);
const ROOTS = [['/renderer/', path.join(ROOT, 'renderer')], ['/fonts/', path.join(ROOT, 'node_modules', '@fontsource')], ['/three/', path.join(ROOT, 'node_modules', 'three')], ['/footage/', path.join(ROOT, 'storage', 'footage')]];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png' };

function serve() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    for (const [prefix, dir] of ROOTS) {
      if (!url.startsWith(prefix)) continue;
      const file = path.resolve(dir, '.' + url.slice(prefix.length - 1));
      if (!file.startsWith(dir + path.sep) || !existsSync(file) || !statSync(file).isFile()) break;
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
      return createReadStream(file).pipe(res);
    }
    res.writeHead(404).end();
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

async function open(film) {
  const server = await serve(), browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--font-render-hinting=none', '--ignore-gpu-blocklist'] });
  const errors = [];
  const page = async () => {
    const p = await browser.newPage({ viewport: { width: film.width, height: film.height }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => m.type() === 'error' && !/favicon/.test(m.text() + m.location().url) && errors.push(m.text()));
    await p.goto(`http://127.0.0.1:${server.address().port}/renderer/${film.plates ? 'live' : 'cinema'}/index.html`); await p.waitForFunction(() => window.__ready === true); p.setDefaultTimeout(180_000);
    await p.evaluate((f) => window.__cinema.init(f), film); return p;
  };
  return { page, errors, close: async () => { await browser.close(); server.close(); } };
}

export async function renderStills(film, times, dir, { pages = 3 } = {}) {
  mkdirSync(dir, { recursive: true }); const o = await open(film), files = [];
  try {
    await Promise.all(Array.from({ length: Math.min(pages, times.length) }, async (_, k) => { const p = await o.page(); for (let i = k; i < times.length; i += pages) { await p.evaluate((ms) => window.__cinema.render(ms), times[i] * 1000); files[i] = path.join(dir, `still_${times[i].toFixed(2)}.jpg`); await p.screenshot({ path: files[i], type: 'jpeg', quality: 92 }); } }));
    return { files, errors: o.errors };
  } finally { await o.close(); }
}

/** Picture only. `range` = [from, to) frames, so a changed shot can be rendered again without the rest. */
export async function renderPicture(film, outFile, { pages = 3, range = null, onProgress = () => {} } = {}) {
  const fps = film.fps, total = Math.ceil(film.durationMs / 1000 * fps), [a, b] = range || [0, total], work = `${outFile}.work`; mkdirSync(work, { recursive: true });
  const o = await open(film), chunk = Math.max(24, Math.ceil((b - a) / (pages * 4))), jobs = []; for (let f = a; f < b; f += chunk) jobs.push([f, Math.min(b, f + chunk)]); let next = 0, done = 0;
  try {
    await Promise.all(Array.from({ length: pages }, async () => {
      const p = await o.page();
      while (next < jobs.length) {
        const j = next++, [f0, f1] = jobs[j], ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', path.join(work, `${String(j).padStart(4, '0')}.mp4`)]);
        const end = new Promise((ok, no) => ff.on('close', (c) => (c ? no(new Error(`ffmpeg ${c}`)) : ok())));
        for (let f = f0; f < f1; f++) { await p.evaluate((ms) => window.__cinema.render(ms), f * 1000 / fps); const buf = await p.screenshot({ type: 'jpeg', quality: 95 }); if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r)); onProgress(++done / (b - a)); }
        ff.stdin.end(); await end;
      }
    }));
    const list = path.join(work, 'list.txt'); writeFileSync(list, jobs.map((_, j) => `file '${path.resolve(work, `${String(j).padStart(4, '0')}.mp4`)}'`).join('\n'));
    await run('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', outFile]); rmSync(work, { recursive: true, force: true });
    return { frames: b - a, errors: o.errors };
  } finally { await o.close(); }
}

export async function mux(picture, audio, outFile, { targetLufs = -14 } = {}) {
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', audio, '-af', `loudnorm=I=${targetLufs}:TP=-1.5:LRA=11:print_format=json`, '-f', 'null', '-'], { maxBuffer: 1 << 25 }), m = JSON.parse(stderr.slice(stderr.lastIndexOf('{'), stderr.lastIndexOf('}') + 1));
  if (!Number.isFinite(+m.input_i)) return void await run('ffmpeg', ['-y', '-v', 'error', '-i', picture, '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-shortest', outFile]); // a silent reel: its sound is added inside Instagram
  await run('ffmpeg', ['-y', '-v', 'error', '-i', picture, '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', `loudnorm=I=${targetLufs}:TP=-1.5:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`, '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', outFile]);
}
