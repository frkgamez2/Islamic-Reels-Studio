// Real pictures for live-action reels. Every photograph and clip is listed in assets/footage/footage.json with its author,
// page and licence; nothing else can be used. The files themselves stay in storage/footage (not in the repository, because
// the licences allow use inside a video but not handing out the stock files).
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { ROOT, config } from '../config.js';

const run = promisify(execFile), DIR = path.join(ROOT, 'storage', 'footage');
export const FOOTAGE = JSON.parse(readFileSync(path.join(ROOT, 'assets', 'footage', 'footage.json'), 'utf8'));
const ALLOWED = ['Unsplash License', 'Mixkit Stock Video Free License', 'Pixabay Content License', 'Creative Commons Attribution (YouTube)'];

export function assertFootage(id) {
  const f = FOOTAGE[id];
  if (!f) throw Object.assign(new Error(`"${id}" is not in assets/footage/footage.json, so there is no record that it may be used.`), { status: 422 });
  if (!ALLOWED.includes(f.license) || !f.page) throw Object.assign(new Error(`"${id}" has no licence that allows it in a published reel.`), { status: 422 });
  return f;
}
/** names → footage ids of a reel, as the player needs them */
export const plates = (map) => Object.fromEntries(Object.entries(map).map(([name, id]) => { const f = assertFootage(id), d = `/footage/${id}`; return [name, f.kind === 'photo' ? { kind: 'photo', url: `${d}/picture.jpg`, depth: `${d}/depth.png` } : { kind: 'clip', url: `${d}/%.jpg`, fps: 24, frames: Math.floor(f.seconds * 24) }]; }));
export const footageCredit = (ids) => { const by = (k) => [...new Set(ids.map((id) => FOOTAGE[id]).filter((f) => f.kind === k).map((f) => f.by))]; const p = by('photo'), c = by('clip'); return [p.length && `Photographs: ${p.join(', ')} (Unsplash)`, c.length && `Footage: ${c.join(', ')}`].filter(Boolean).join('. '); };

/** Files a reel needs, made once: the picture, its depth (Depth Anything V2 Small, Apache-2.0, on this machine), or the clip's frames. */
export async function prepareFootage(ids) {
  let depth;
  for (const id of new Set(ids)) {
    const f = assertFootage(id), d = path.join(DIR, id); mkdirSync(d, { recursive: true }); const src = path.join(d, f.kind === 'photo' ? 'picture.jpg' : 'source.mp4');
    if (!existsSync(src)) {
      if (f.kind === 'photo' && !process.env.UNSPLASH_ACCESS_KEY) throw new Error('UNSPLASH_ACCESS_KEY is needed to download the photographs.'); const h = { Authorization: `Client-ID ${process.env.UNSPLASH_ACCESS_KEY}` };
      const url = f.kind === 'photo' ? `${(await (await fetch(`https://api.unsplash.com/photos/${f.id}`, { headers: h })).json()).urls.raw}&w=1600&fm=jpg&q=90` : f.file; if (f.kind === 'photo') await fetch(`https://api.unsplash.com/photos/${f.id}/download`, { headers: h });
      const r = await fetch(url); if (!r.ok) throw new Error(`${id}: ${r.status}`); writeFileSync(src, Buffer.from(await r.arrayBuffer()));
    }
    if (f.kind === 'photo' && !existsSync(path.join(d, 'depth.png'))) {
      if (!depth) { const { pipeline, env } = await import('@huggingface/transformers'); env.cacheDir = path.join(config.cacheDir, 'models'); depth = await pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small', { dtype: 'fp32' }); }
      const r = await depth(src), raw = path.join(d, 'raw.png'); await r.depth.save(raw); await run('ffmpeg', ['-y', '-v', 'error', '-i', raw, '-vf', 'scale=800:-2,dilation,dilation,gblur=sigma=3.5', '-pix_fmt', 'gray', path.join(d, 'depth.png')]);
    }
    if (f.kind === 'clip' && readdirSync(d).filter((x) => x.endsWith('.jpg')).length < f.seconds * 24) await run('ffmpeg', ['-y', '-v', 'error', '-ss', String(f.from || 0), '-t', String(f.seconds / (f.slow || 1) + 0.2), '-i', src, '-vf', `${f.slow ? `setpts=${f.slow}*PTS,` : ''}fps=24,crop=min(iw\\,ih*0.72):ih:(iw-ow)*${f.crop ?? 0.5}:0,scale=-2:1920:flags=lanczos,unsharp=5:5:0.4`, '-q:v', '2', path.join(d, '%04d.jpg')], { maxBuffer: 1 << 24 });
  }
}
