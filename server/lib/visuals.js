// Visual style library. Backgrounds are CC0 photographic panoramas from Poly Haven
// (real photographs, no AI imagery) animated with a virtual camera, plus procedural
// atmosphere layers (rain on glass, drifting mist, twinkling stars, light rays, grain).
// Owner-supplied licensed video footage can be used instead (kind: 'video'), and flat illustrated
// silhouette looks are drawn procedurally in the renderer (kind: 'illustrated').
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdirSync, existsSync, writeFileSync, renameSync, statSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { getDb, now, parseJson } from './db.js';

const run = promisify(execFile);

// cam: yaw sweep in degrees over the clip, pitch (deg, + = look up), zoom (1 = 47° hFOV crop)
export const VISUAL_STYLES = [
  { id: 'night-sky', name: 'Stars & Night Sky', hdri: 'rogland_clear_night', alt: ['satara_night_no_lamps', 'qwantani_night'],
    cam: { yaw: [0, 9], pitch: 14, yawCenter: 180, zoom: [1.06, 1.0] }, effects: ['stars', 'mist', 'grain', 'vignette'], grade: { brightness: 1.05, contrast: 1.08, saturate: 1.05 }, mood: ['peaceful', 'reflective'] },
  { id: 'ocean-dawn', name: 'Ocean at Dawn', hdri: 'blouberg_sunrise_2', alt: ['umhlanga_sunrise', 'secluded_beach'],
    cam: { yaw: [-4, 6], pitch: 7, yawCenter: 190, zoom: [1.0, 1.08] }, effects: ['rays', 'mist', 'grain', 'vignette'], grade: { brightness: 1.0, contrast: 1.05, saturate: 1.08 }, mood: ['hopeful', 'peaceful'] },
  { id: 'mountain-valley', name: 'Mountains & Valleys', hdri: 'drakensberg_solitary_mountain', alt: ['fouriesburg_mountain_cloudy', 'alps_field'],
    cam: { yaw: [6, -4], pitch: 4, yawCenter: 250, zoom: [1.08, 1.0] }, effects: ['clouds', 'rays', 'grain', 'vignette'], grade: { brightness: 1.0, contrast: 1.07, saturate: 1.0 }, mood: ['powerful', 'awe'] },
  { id: 'rain-window', name: 'Rain on the Window', hdri: 'blouberg_sunrise_2', alt: ['misty_farm_road'],
    cam: { yaw: [0, 3], pitch: 4, yawCenter: 160, zoom: [1.04, 1.0] }, effects: ['rain-glass', 'grain', 'vignette'], grade: { brightness: 0.92, contrast: 1.05, saturate: 0.85 }, mood: ['emotional', 'reflective'] },
  { id: 'waterfall', name: 'Waterfall & Forest', hdri: 'crystal_falls', alt: ['sterkspruit_falls'],
    cam: { yaw: [-3, 3], pitch: 8, yawCenter: 50, zoom: [1.0, 1.07] }, effects: ['mist', 'rays', 'grain', 'vignette'], grade: { brightness: 1.0, contrast: 1.05, saturate: 1.05 }, mood: ['peaceful'] },
  { id: 'clouds', name: 'Clouds Across the Sky', hdri: 'belfast_sunset_puresky', alt: ['kloofendal_48d_partly_cloudy_puresky'],
    cam: { yaw: [0, 14], pitch: 8, yawCenter: 268, zoom: [1.0, 1.04] }, effects: ['clouds', 'rays', 'grain', 'vignette'], grade: { brightness: 1.0, contrast: 1.04, saturate: 1.05 }, mood: ['hopeful', 'peaceful'] },
  { id: 'desert-dawn', name: 'Desert Dawn', hdri: 'klippad_sunrise_2', alt: ['goegap'],
    cam: { yaw: [-5, 4], pitch: 4, yawCenter: 212, zoom: [1.06, 1.0] }, effects: ['rays', 'mist', 'grain', 'vignette'], grade: { brightness: 1.0, contrast: 1.06, saturate: 1.02 }, mood: ['reflective', 'awe'] },
  { id: 'misty-forest', name: 'Misty Pines', hdri: 'misty_pines', alt: ['kloofendal_misty_morning'],
    cam: { yaw: [3, -3], pitch: 3, yawCenter: 160, zoom: [1.0, 1.06] }, effects: ['mist', 'rays', 'grain', 'vignette'], grade: { brightness: 0.98, contrast: 1.06, saturate: 0.92 }, mood: ['emotional', 'peaceful'] },
  // Illustrated looks: flat layered silhouettes drawn procedurally (no download, no people or animals).
  { id: 'illustrated-dusk', name: 'Illustrated: Dusk', kind: 'illustrated', effects: ['grain', 'vignette'], mood: ['reflective', 'peaceful'],
    palette: { sky: ['#1d1638', '#4b2a5a', '#a4506a', '#e8875e', '#f6c27a'], orb: { x: 0.34, y: 0.6, r: 70, color: '#ffe2a8', glow: 'rgba(255,190,120,0.55)', rise: 40 },
      layers: ['#6b3a5c', '#4a2648', '#2e1733', '#170b1d'], haze: 'rgba(40,16,40,0.22)', mosqueLayer: 1 } },
  { id: 'illustrated-night', name: 'Illustrated: Crescent Night', kind: 'illustrated', effects: ['grain', 'vignette'], mood: ['peaceful', 'reflective'],
    palette: { sky: ['#050a1f', '#0d1b3d', '#1d3566', '#3d5a8a'], stars: true, orb: { x: 0.76, y: 0.31, r: 52, color: '#f4ecd0', glow: 'rgba(200,210,255,0.35)', crescent: true, rise: 0 },
      layers: ['#1f3358', '#162643', '#0d1830', '#060c1a'], haze: 'rgba(10,20,45,0.25)', mosqueLayer: 2 } },
  { id: 'illustrated-ember', name: 'Illustrated: Ember Desert', kind: 'illustrated', effects: ['grain', 'vignette'], mood: ['powerful', 'awe'],
    palette: { sky: ['#3a1208', '#8a2c10', '#d2561c', '#f39a3c', '#fbd38a'], orb: { x: 0.5, y: 0.62, r: 95, color: '#fff0c8', glow: 'rgba(255,170,80,0.6)', rise: 60 },
      layers: ['#b8521f', '#8a3714', '#5c220b', '#2e1005'], haze: 'rgba(80,25,5,0.2)', mosqueLayer: 2 } },
  { id: 'illustrated-dawn', name: 'Illustrated: Dawn Hills', kind: 'illustrated', effects: ['mist', 'grain', 'vignette'], mood: ['hopeful', 'peaceful'],
    palette: { sky: ['#14324a', '#2f6077', '#7fa7a8', '#e6c6a0', '#f7dfba'], orb: { x: 0.62, y: 0.64, r: 64, color: '#fff3d6', glow: 'rgba(255,220,170,0.5)', rise: 50 },
      layers: ['#5c8582', '#3d625f', '#26423f', '#122421'], haze: 'rgba(20,45,45,0.22)', mosqueLayer: 1 } },
  { id: 'makkah-madinah', name: 'Makkah & Madinah (licensed footage only)', kind: 'video', requiresLicensedFootage: true, effects: ['grain', 'vignette'],
    note: 'No footage is bundled. Upload footage you filmed yourself or licensed (with evidence) to enable this style.' },
];

export function listStyles() {
  const assets = new Map(getDb().prepare("SELECT * FROM assets WHERE kind='panorama'").all().map((a) => [a.provider_id, a]));
  return VISUAL_STYLES.map((s) => ({ ...s, ready: s.kind === 'illustrated' ? true : s.kind === 'video' ? false : assets.has(s.hdri) || (s.alt || []).some((a) => assets.has(a)) }));
}

export function getStyle(id) {
  return VISUAL_STYLES.find((s) => s.id === id);
}

/** Download a CC0 panorama from Poly Haven and prepare a horizon band + soft (blurred) version. */
export async function fetchPanorama(id) {
  const existing = getDb().prepare("SELECT * FROM assets WHERE kind='panorama' AND provider_id=?").get(id);
  if (existing && existsSync(path.join(config.storage, existing.local_path))) return hydrate(existing);
  const info = await (await fetch(`https://api.polyhaven.com/info/${encodeURIComponent(id)}`)).json();
  const files = await (await fetch(`https://api.polyhaven.com/files/${encodeURIComponent(id)}`)).json();
  const url = files?.tonemapped?.url;
  if (!url) throw new Error(`Poly Haven asset ${id} has no tonemapped JPG`);
  const dir = path.join(config.cacheDir, 'bg');
  mkdirSync(dir, { recursive: true });
  const raw = path.join(dir, `${id}.full.jpg`);
  if (!existsSync(raw) || statSync(raw).size !== files.tonemapped.size) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Download failed ${res.status} ${url}`);
    writeFileSync(raw + '.part', Buffer.from(await res.arrayBuffer()));
    renameSync(raw + '.part', raw);
  }
  const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', raw]);
  const [w, h] = stdout.trim().split(',').map(Number);
  // Horizon band: equirectangular horizon is at h/2. Keep 22%–80% of the height so a 1920px-tall crop needs no upscaling (8K source).
  const y0 = Math.round(h * 0.22), bandH = Math.round(h * 0.58);
  const band = path.join(dir, `${id}.band.jpg`);
  const soft = path.join(dir, `${id}.soft.jpg`);
  await run('ffmpeg', ['-y', '-v', 'error', '-i', raw, '-vf', `crop=${w}:${bandH}:0:${y0}`, '-q:v', '2', band]);
  await run('ffmpeg', ['-y', '-v', 'error', '-i', band, '-vf', `scale=${Math.round(w / 4)}:-2,gblur=sigma=9`, '-q:v', '3', soft]);
  const authors = Object.keys(info.authors || {});
  const meta = { width: w, bandHeight: bandH, bandY0: y0, fullHeight: h, soft: path.relative(config.storage, soft), md5: files.tonemapped.md5, categories: info.categories };
  getDb().prepare(`INSERT OR REPLACE INTO assets (id, kind, title, provider, provider_id, url, license, author, local_path, tags, meta, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(`polyhaven:${id}`, 'panorama', info.name, 'polyhaven', id, `https://polyhaven.com/a/${id}`, 'CC0',
    authors.join(', '), path.relative(config.storage, band), JSON.stringify(info.tags || []), JSON.stringify(meta), now());
  return hydrate(getDb().prepare("SELECT * FROM assets WHERE id=?").get(`polyhaven:${id}`));
}

function hydrate(a) {
  return { ...a, tags: parseJson(a.tags, []), meta: parseJson(a.meta, {}) };
}

export async function ensureStyleAssets(styleId) {
  const s = getStyle(styleId);
  if (!s) throw new Error(`Unknown style ${styleId}`);
  if (s.kind === 'video') throw new Error(s.note);
  if (s.kind === 'illustrated') {
    return { style: s, asset: { id: `procedural:${s.id}`, title: s.name.replace(/^Illustrated: /, ''), author: 'Islamic Reels Studio (original procedural illustration)', license: 'Original', url: null, local_path: null, meta: {} } };
  }
  const tried = [];
  for (const id of [s.hdri, ...(s.alt || [])]) {
    try {
      return { style: s, asset: await fetchPanorama(id) };
    } catch (e) {
      tried.push(`${id}: ${e.message}`);
    }
  }
  throw new Error(`No background available for ${styleId}: ${tried.join('; ')}`);
}

export function listAssets(kind) {
  const rows = kind ? getDb().prepare('SELECT * FROM assets WHERE kind=? ORDER BY created_at DESC').all(kind) : getDb().prepare('SELECT * FROM assets ORDER BY created_at DESC').all();
  return rows.map(hydrate);
}
