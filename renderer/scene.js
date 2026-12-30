// Deterministic scene renderer. window.__scene.init(spec) then window.__scene.render(tMs)
// draws exactly the frame for time t — no wall-clock animation, so parallel renders
// and re-renders are bit-for-bit consistent.

const W = 1080, H = 1920;
const canvas = document.getElementById('bg');
const mainCtx = canvas.getContext('2d', { alpha: false });
let ctx = mainCtx; // backdrops draw here; during a crossfade the incoming one is drawn off screen first
let spec, img, soft, noise, grains = [], stars = [], drops = [], sliders = [], refr, refrCtx;
let scenes = [], cur, fadeCanvas, motes = [];
const CROSSFADE = 1200;
let verseEls = [], cardEls = [], dotEls = [], headerEl, footerEl;

// ---------------------------------------------------------------- helpers
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const easeInOut = (t) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1));
const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
/** opacity for a window [a,b] with fade in/out durations */
function windowAlpha(t, a, b, fin = 450, fout = 450) {
  if (t < a || t > b) return 0;
  return Math.min(fin ? easeOut((t - a) / fin) : 1, fout ? easeOut((b - t) / fout) : 1);
}
function loadImage(src) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('image failed: ' + src));
    i.src = src;
  });
}
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// ---------------------------------------------------------------- procedural textures
function makeNoise(size, seed) {
  // tileable fBm value noise
  const rnd = mulberry32(seed);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const out = g.createImageData(size, size);
  const octaves = [8, 16, 32, 64];
  const grids = octaves.map((n) => Array.from({ length: n * n }, () => rnd()));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = 0, amp = 0.55, tot = 0;
    octaves.forEach((n, oi) => {
      const fx = (x / size) * n, fy = (y / size) * n;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const sx = fx - x0, sy = fy - y0;
      const gv = (i, j) => grids[oi][((j % n) + n) % n * n + (((i % n) + n) % n)];
      const u = sx * sx * (3 - 2 * sx), w = sy * sy * (3 - 2 * sy);
      const a = lerp(gv(x0, y0), gv(x0 + 1, y0), u), b = lerp(gv(x0, y0 + 1), gv(x0 + 1, y0 + 1), u);
      v += lerp(a, b, w) * amp; tot += amp; amp *= 0.5;
    });
    v = clamp((v / tot - 0.42) * 2.1, 0, 1);
    const i = (y * size + x) * 4;
    out.data[i] = out.data[i + 1] = out.data[i + 2] = 255;
    out.data[i + 3] = Math.round(v * 255);
  }
  g.putImageData(out, 0, 0);
  return c;
}
function makeGrain(seed) {
  const rnd = mulberry32(seed);
  const c = document.createElement('canvas');
  c.width = 540; c.height = 960;
  const g = c.getContext('2d');
  const d = g.createImageData(540, 960);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = 128 + (rnd() - 0.5) * 120;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  return c;
}

// ---------------------------------------------------------------- camera
function camera(t) {
  const b = spec.bg, cam = b.cam, p = easeInOut((t - cur.from) / (cur.to - cur.from));
  const pxPerDeg = b.width / 360;
  const zoom = lerp(cam.zoom[0], cam.zoom[1], p);
  const yaw = (cam.yawCenter || 0) + lerp(cam.yaw[0], cam.yaw[1], p);
  const ch = H / zoom, cw = W / zoom;
  const horizonY = b.fullHeight / 2 - b.bandY0;
  let cy = horizonY - (cam.pitch || 0) * pxPerDeg;
  cy = clamp(cy, ch / 2, b.bandHeight - ch / 2);
  let cx = (((yaw / 360) * b.width) % b.width + b.width) % b.width;
  return { sx: cx - cw / 2, sy: cy - ch / 2, sw: cw, sh: ch };
}
function drawWrapped(g, image, scale, v, dx, dy, dw, dh) {
  // draw a horizontally-wrapping source rectangle (equirectangular panorama)
  const iw = image.width;
  let sx = ((v.sx * scale) % iw + iw) % iw;
  const sy = v.sy * scale, sw = v.sw * scale, sh = v.sh * scale;
  if (sx + sw <= iw) return g.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
  const w1 = iw - sx, f = w1 / sw;
  g.drawImage(image, sx, sy, w1, sh, dx, dy, dw * f, dh);
  g.drawImage(image, 0, sy, sw - w1, sh, dx + dw * f, dy, dw * (1 - f), dh);
}

// ---------------------------------------------------------------- illustrated looks
// Flat, layered silhouette landscapes (sky gradient, sun or crescent, ridges, a distant mosque).
// Every layer is drawn once into its own canvas; render() only shifts them for parallax.
let illus = null;
function ridgeCanvas(width, base, amp, seed, color, mosque) {
  const rnd = mulberry32(seed);
  const waves = Array.from({ length: 5 }, (_, i) => ({ f: (0.6 + rnd() * 1.4) * (i + 1), ph: rnd() * 6.283, a: amp / (i + 1.3) }));
  const c = document.createElement('canvas');
  c.width = width; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.beginPath(); g.moveTo(0, H);
  for (let x = 0; x <= width; x += 6) {
    const u = x / width * 6.283;
    let y = base;
    for (const w of waves) y -= w.a * Math.sin(u * w.f + w.ph);
    g.lineTo(x, y);
  }
  g.lineTo(width, H); g.closePath(); g.fill();
  if (mosque) {
    // simple mosque outline standing on the ridge: hall, main dome, two minarets
    const mx = width * mosque.x, s = mosque.scale;
    let gy = base; for (const w of waves) gy -= w.a * Math.sin(mx / width * 6.283 * w.f + w.ph);
    gy += 6 * s;
    const hallW = 150 * s, hallH = 52 * s;
    g.fillRect(mx - hallW / 2, gy - hallH, hallW, hallH + 40);
    g.beginPath(); g.ellipse(mx, gy - hallH, 52 * s, 62 * s, 0, Math.PI, 0); g.fill();
    g.fillRect(mx - 2 * s, gy - hallH - 84 * s, 4 * s, 24 * s);
    for (const side of [-1, 1]) {
      const x = mx + side * (hallW / 2 + 16 * s);
      g.fillRect(x - 7 * s, gy - 190 * s, 14 * s, 190 * s + 40);
      g.fillRect(x - 10 * s, gy - 150 * s, 20 * s, 6 * s);
      g.beginPath(); g.moveTo(x - 8 * s, gy - 190 * s); g.lineTo(x, gy - 222 * s); g.lineTo(x + 8 * s, gy - 190 * s); g.fill();
    }
    for (const side of [-1, 1]) {
      g.beginPath(); g.ellipse(mx + side * 50 * s, gy - hallH, 20 * s, 24 * s, 0, Math.PI, 0); g.fill();
    }
  }
  return c;
}
function initIllustrated(rnd) {
  const pal = spec.bg.palette;
  const width = Math.round(W * 1.35);
  const layers = pal.layers.map((color, i) => ridgeCanvas(width, H * (0.6 + i * 0.09), H * (0.05 - i * 0.008), 101 + i * 37 + (spec.seed || 0) % 997, color,
    !spec.scenes && i === (pal.mosqueLayer ?? 1) ? /* a story may be set long before mosques: leave it out */ { x: 0.56, scale: 1.05 - i * 0.12 } : null));
  let orb = null;
  if (pal.orb) {
    orb = document.createElement('canvas'); orb.width = orb.height = 520;
    const g = orb.getContext('2d'), r = pal.orb.r;
    const glow = g.createRadialGradient(260, 260, r * 0.6, 260, 260, 255);
    glow.addColorStop(0, pal.orb.glow); glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glow; g.fillRect(0, 0, 520, 520);
    g.fillStyle = pal.orb.color; g.beginPath(); g.arc(260, 260, r, 0, 6.283); g.fill();
    if (pal.orb.crescent) {
      g.globalCompositeOperation = 'destination-out';
      g.beginPath(); g.arc(260 + r * 0.42, 260 - r * 0.18, r * 0.88, 0, 6.283); g.fill();
    }
  }
  const pts = pal.stars ? Array.from({ length: 180 }, () => ({ x: rnd() * W, y: rnd() * H * 0.5, r: 0.6 + rnd() * 1.4, a: 0.3 + rnd() * 0.6, f: 0.5 + rnd() * 2, ph: rnd() * 6.28 })) : [];
  illus = { layers, orb, pts, width };
}
function drawIllustrated(t) {
  const pal = spec.bg.palette, p = easeInOut((t - cur.from) / (cur.to - cur.from));
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.78);
  pal.sky.forEach((c, i) => sky.addColorStop(i / (pal.sky.length - 1), c));
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const s of illus.pts) {
    ctx.globalAlpha = s.a * (0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t / 1000 * s.f + s.ph))) * (1 - s.y / (H * 0.5));
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.283); ctx.fill();
  }
  ctx.restore();
  if (illus.orb) {
    const o = pal.orb;
    ctx.drawImage(illus.orb, W * o.x - 260, H * o.y - 260 - p * o.rise);
  }
  illus.layers.forEach((c, i) => {
    const drift = (illus.width - W) * (0.15 + p * (0.25 + i * 0.22));
    ctx.drawImage(c, -drift, 0);
    // atmospheric haze between layers
    if (i < illus.layers.length - 1) {
      const hz = ctx.createLinearGradient(0, H * (0.5 + i * 0.09), 0, H);
      hz.addColorStop(0, 'rgba(0,0,0,0)'); hz.addColorStop(1, pal.haze);
      ctx.fillStyle = hz; ctx.fillRect(0, H * (0.5 + i * 0.09), W, H);
    }
  });
}

// ---------------------------------------------------------------- effects
function drawStars(t, v) {
  const pxPerDeg = spec.bg.width / 360;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const s of stars) {
    const x = ((s.x - v.sx) % spec.bg.width + spec.bg.width) % spec.bg.width * (W / v.sw);
    if (x < -4 || x > W + 4) continue;
    const y = (s.y - v.sy) * (H / v.sh);
    if (y < 0 || y > H * 0.55) continue;
    const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t / 1000 * s.f + s.ph));
    ctx.globalAlpha = s.a * tw * (1 - y / (H * 0.55));
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x, y, s.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  void pxPerDeg;
}
function drawNoiseLayer(t, speed, scale, alpha, y0, y1, comp = 'screen') {
  const size = noise.width * scale;
  const off = ((t / 1000) * speed) % size;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = comp;
  ctx.beginPath(); ctx.rect(0, y0, W, y1 - y0); ctx.clip();
  for (let x = -off - size; x < W + size; x += size)
    for (let y = y0 - size * 0.25; y < y1; y += size) ctx.drawImage(noise, x, y, size, size);
  ctx.restore();
  // feather edges of the band
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  void g;
}
function drawRays(t) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const ox = spec.bg.raysX ?? 820, oy = -120;
  for (let i = 0; i < 6; i++) {
    const ang = Math.PI * (0.58 + i * 0.055) + Math.sin(t / 5200 + i) * 0.012;
    const len = 2300, spread = 0.022 + (i % 3) * 0.008;
    const a = 0.045 + 0.03 * (0.5 + 0.5 * Math.sin(t / 3100 + i * 1.7));
    const g = ctx.createLinearGradient(ox, oy, ox + Math.cos(ang) * len, oy + Math.sin(ang) * len);
    g.addColorStop(0, `rgba(255,236,196,${a})`);
    g.addColorStop(1, 'rgba(255,236,196,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + Math.cos(ang - spread) * len, oy + Math.sin(ang - spread) * len);
    ctx.lineTo(ox + Math.cos(ang + spread) * len, oy + Math.sin(ang + spread) * len);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
function drawRainGlass(t, v) {
  // refraction source: the sharp scene, inverted (a droplet acts as a tiny lens)
  refrCtx.save();
  refrCtx.translate(refr.width, refr.height);
  refrCtx.scale(-1, -1);
  drawWrapped(refrCtx, img, 1, v, 0, 0, refr.width, refr.height);
  refrCtx.restore();
  const k = refr.width / W;
  const drop = (x, y, r, alpha, stretch = 1) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * stretch, 0, 0, Math.PI * 2); ctx.clip();
    const sw = r * 5 * k, sh = r * 5 * k * stretch;
    ctx.drawImage(refr, (W - x) * k - sw / 2, (H - y) * k - sh / 2, sw, sh, x - r, y - r * stretch, 2 * r, 2 * r * stretch);
    const rim = ctx.createRadialGradient(x - r * 0.25, y - r * 0.3 * stretch, r * 0.1, x, y, r * 1.05);
    rim.addColorStop(0, 'rgba(255,255,255,0.28)');
    rim.addColorStop(0.35, 'rgba(255,255,255,0)');
    rim.addColorStop(0.85, 'rgba(0,0,0,0)');
    rim.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = rim; ctx.fillRect(x - r, y - r * stretch, 2 * r, 2 * r * stretch);
    ctx.restore();
  };
  for (const d of drops) {
    const age = t - d.t0;
    if (age < 0) continue;
    const a = clamp(age / 600, 0, 1) * (d.life ? clamp((d.t0 + d.life - t) / 800, 0, 1) : 1);
    if (a > 0) drop(d.x, d.y, d.r, a);
  }
  for (const s of sliders) {
    const age = (t - s.t0) / 1000;
    if (age < 0) continue;
    const y = s.y0 + s.v * Math.pow(age, 1.35) * 140;
    if (y > H + 60) continue;
    const x = s.x + Math.sin(age * s.wf + s.ph) * 6;
    for (let k2 = 1; k2 <= 7; k2++) {
      const ty = y - k2 * s.r * 1.6;
      if (ty < s.y0) break;
      drop(x + Math.sin((age - k2 * 0.08) * s.wf + s.ph) * 6, ty, s.r * (0.42 - k2 * 0.04), 0.85);
    }
    drop(x, y, s.r, 1, 1.25);
  }
}
// Average luminance (0–1) of a horizontal band of the current frame, sampled on a tiny canvas.
const probe = document.createElement('canvas'); probe.width = 18; probe.height = 32;
const pctx = probe.getContext('2d', { willReadFrequently: true });
function bandLuma(y0, y1) {
  pctx.drawImage(canvas, 0, 0, probe.width, probe.height);
  const r0 = Math.floor(y0 * probe.height), r1 = Math.ceil(y1 * probe.height);
  const d = pctx.getImageData(0, r0, probe.width, r1 - r0).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  return sum / (d.length / 4) / 255;
}
function drawGrade() {
  // Adaptive legibility: bright skies/mist behind the header or the credits get a deeper scrim,
  // so the Surah name, reciter credit and attributions stay readable on any background.
  const extraTop = Math.min(0.4, Math.max(0, (bandLuma(0, 0.24) - 0.32) * 1.1));
  const extraBot = Math.min(0.4, Math.max(0, (bandLuma(0.76, 0.94) - 0.28) * 1.1));
  if (extraTop > 0) {
    const g = ctx.createLinearGradient(0, 0, 0, H * 0.3);
    g.addColorStop(0, `rgba(0,0,0,${extraTop})`); g.addColorStop(0.7, `rgba(0,0,0,${extraTop * 0.75})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.3);
  }
  if (extraBot > 0) {
    const g = ctx.createLinearGradient(0, H * 0.7, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.35, `rgba(0,0,0,${extraBot * 0.8})`); g.addColorStop(1, `rgba(0,0,0,${extraBot})`);
    ctx.fillStyle = g; ctx.fillRect(0, H * 0.7, W, H * 0.3);
  }
  // legibility scrim behind text, then vignette. The bold layout has large, shadowed letters: it needs less, so the light in the picture stays.
  ctx.save(); ctx.globalAlpha = spec.layout === 'bold' ? 0.5 : 1;
  const s = ctx.createLinearGradient(0, 0, 0, H);
  s.addColorStop(0, 'rgba(0,0,0,0.42)');
  s.addColorStop(0.18, 'rgba(0,0,0,0.12)');
  s.addColorStop(0.32, 'rgba(0,0,0,0.20)');
  s.addColorStop(0.55, 'rgba(0,0,0,0.38)');
  s.addColorStop(0.8, 'rgba(0,0,0,0.34)');
  s.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = s; ctx.fillRect(0, 0, W, H);
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, H * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

// ---------------------------------------------------------------- text layout
function fitText(node, maxH, sizes) {
  for (const s of sizes) {
    node.style.fontSize = s + 'px';
    if (node.scrollHeight <= maxH) return s;
  }
  return sizes[sizes.length - 1];
}

function buildVerse(seg) {
  const box = el('div', 'verse' + (seg.kind === 'basmala' ? ' basmala' : ''));
  const ar = el('div', 'ar' + (seg.wordTimings ? ' wbw' : ''));
  const spans = [];
  seg.words.forEach((w, i) => {
    // a pause mark belongs above the end of its word: joined, it can never wrap onto the next line
    const s = el('span', 'w', w.text + (w.pause || ''));
    spans.push(s);
    ar.appendChild(s);
    if (i < seg.words.length - 1) ar.appendChild(document.createTextNode(' '));
  });
  if (seg.ayahNumAr) {
    ar.appendChild(document.createTextNode(' '));
    ar.appendChild(el('span', 'num', '۝' + seg.ayahNumAr));
  }
  box.appendChild(ar);
  let tr, tl;
  if (spec.show.translation && seg.translation) box.appendChild((tr = el('div', 'tr', seg.translation.replace(/(\w)-(?=\w)/g, '$1\u2060-\u2060')) /* never split Guardian-Lord over two lines */));
  if (spec.show.transliteration && seg.transliteration) box.appendChild((tl = el('div', 'tl', seg.transliteration)));
  if (seg.refLabel) box.appendChild(el('div', 'ref', seg.refLabel));
  document.getElementById('main').appendChild(box);
  // auto-fit: Arabic first (priority), then translation
  const bold = spec.layout === 'bold';
  const arMax = bold ? 560 : spec.show.translation ? 440 : 720;
  const arSize = fitText(ar, arMax, [...(bold ? (seg.kind === 'basmala' ? [118, 108] : [210, 190, 172, 156, 142, 130, 118, 108]) : []), 96, 90, 84, 78, 72, 66, 60, 56, 52, 48]);
  if (tr) fitText(tr, 280, [...(bold ? [60, 55] : []), 50, 46, 42, 39, 36, 33, 30]);
  box.style.visibility = 'hidden';
  box.style.opacity = 0;
  const overflow = box.scrollHeight > (bold ? (seg.kind === 'basmala' ? 560 : 880) : 840) || ar.scrollHeight > arMax || ar.scrollWidth > box.clientWidth;
  return { seg, box, ar, spans, arSize, overflow };
}

function buildCard(c) {
  const box = el('div', 'card' + (c.kind === 'story' ? ' story' : '') + (c.place === 'top' ? ' top' : ''));
  if (c.label) box.appendChild(el('div', 'label', c.label));
  const body = el('div', 'body', c.phrases ? null : c.body);
  // narrated cards: one span per spoken phrase, lit while it is being said
  const spans = (c.phrases ?? []).map((p, i) => {
    if (i) body.appendChild(document.createTextNode(' '));
    return body.appendChild(el('span', 'ph', p.text));
  });
  box.appendChild(body);
  if (c.sub) box.appendChild(el('div', 'sub', c.sub));
  document.getElementById('main').appendChild(box);
  fitText(body, c.place === 'top' ? 300 : 460, [...(c.place === 'top' ? [92, 84, 76] : []), 64, 58, 54, 50, 46, 42]);
  const height = box.lastElementChild.getBoundingClientRect().bottom - box.firstElementChild.getBoundingClientRect().top;
  box.style.opacity = 0;
  return { c, box, spans, overflow: height > 640 || box.scrollWidth > box.clientWidth };
}

// ---------------------------------------------------------------- API
async function init(s) {
  spec = s;
  const rnd = mulberry32(spec.seed || 7);
  noise = makeNoise(256, 11);
  grains = [makeGrain(1), makeGrain(2), makeGrain(3)];
  const list = spec.scenes ?? [{ from: 0, bg: spec.bg }];
  for (let i = 0; i < list.length; i++) {
    const state = await initBackdrop(list[i].bg, rnd);
    // each backdrop keeps moving until the next one has fully covered it
    scenes.push({ ...state, from: list[i].from, to: i + 1 < list.length ? list[i + 1].from + CROSSFADE : spec.durationMs });
  }
  if (scenes.length > 1) { fadeCanvas = document.createElement('canvas'); fadeCanvas.width = W; fadeCanvas.height = H; }
  document.body.classList.toggle('story-reel', !!spec.scenes && spec.layout !== 'bold');
  document.body.classList.toggle('bold', spec.layout === 'bold');
  if (spec.scenes) motes = Array.from({ length: 34 }, () => ({ x: rnd() * W, y: rnd() * H, r: 1.2 + rnd() * 3.2, vx: 4 + rnd() * 12, vy: -(3 + rnd() * 9), ph: rnd() * 6.28, a: 0.05 + rnd() * 0.16 }));
  await document.fonts.ready;
  await Promise.all([
    document.fonts.load('84px "Amiri Quran"', 'بِسْمِ'),
    document.fonts.load('700 50px Amiri', 'سورة'),
    document.fonts.load('500 46px Cormorant'),
    document.fonts.load('italic 500 46px Cormorant'),
    document.fonts.load('500 22px Inter'),
    document.fonts.load('italic 400 27px Inter'),
  ]);

  // header
  headerEl = document.getElementById('header');
  if (spec.header) {
    if (spec.header.surahAr) headerEl.appendChild(el('div', 'surah', spec.header.surahAr));
    if (spec.header.meta) headerEl.appendChild(el('div', 'meta', spec.header.meta));
    const o = el('div', 'ornament'); o.append(el('i'), el('b'), el('i')); headerEl.appendChild(o);
    if (spec.header.reciter) headerEl.appendChild(el('div', 'reciter', spec.header.reciter));
  }
  footerEl = document.getElementById('footer');
  (spec.footer || []).forEach((l) => footerEl.appendChild(el('div', null, l)));
  verseEls = spec.segments.map(buildVerse);
  cardEls = (spec.cards || []).map(buildCard);
  const dots = document.getElementById('dots');
  const ayahSegs = spec.segments.filter((x) => x.kind === 'ayah');
  if (spec.dots !== false && ayahSegs.length > 1 && ayahSegs.length <= 20) dotEls = ayahSegs.map((sg) => { const d = el('span'); dots.appendChild(d); return { sg, d }; });

  // layout report used by QC (overflow, RTL direction, glyph coverage)
  return {
    verses: verseEls.map((v) => ({
      id: v.seg.id, arSize: v.arSize, overflow: v.overflow, direction: getComputedStyle(v.ar).direction,
      arRect: rect(v.ar), boxRect: rect(v.box),
      wordCount: v.spans.length, fontFamily: getComputedStyle(v.ar).fontFamily,
    })),
    cards: cardEls.map((x, i) => ({ id: `${x.c.kind} ${i + 1}`, overflow: x.overflow })),
    // credits and progress dots: must stay visible above the platform's caption/button overlay
    footerRect: footerEl && footerEl.childElementCount ? rect(footerEl) : null,
    dotsRect: dotEls.length ? (() => { // the visible dots, not their full-width row
      const rs = dotEls.map(({ d }) => d.getBoundingClientRect());
      const x = Math.min(...rs.map((r) => r.left)), y = Math.min(...rs.map((r) => r.top));
      return { x: Math.round(x), y: Math.round(y), w: Math.round(Math.max(...rs.map((r) => r.right)) - x), h: Math.round(Math.max(...rs.map((r) => r.bottom)) - y) };
    })() : null,
    trRects: verseEls.map((v) => { const t = v.box.querySelector('.tr'); return t ? rect(t) : null; }).filter(Boolean),
    fontsLoaded: {
      amiriQuran: document.fonts.check('84px "Amiri Quran"', 'بِسْمِ'),
      cormorant: document.fonts.check('500 46px Cormorant', 'A'),
      inter: document.fonts.check('500 22px Inter', 'A'),
    },
  };
}
/** Load one backdrop and return everything its drawing functions need. */
async function initBackdrop(bg, rnd) {
  spec.bg = bg; img = soft = refr = refrCtx = null; stars = []; drops = []; sliders = []; illus = null;
  if (spec.bg.kind === 'panorama') {
    img = await loadImage(spec.bg.band);
    if (spec.bg.effects.includes('rain-glass')) soft = await loadImage(spec.bg.soft);
  }
  if (spec.bg.kind === 'illustrated') initIllustrated(rnd);
  if (spec.bg.kind === 'panorama') for (let i = 0; i < 320; i++) stars.push({ x: rnd() * spec.bg.width, y: rnd() * spec.bg.bandHeight * 0.6, r: 0.6 + rnd() * 1.3, a: 0.25 + rnd() * 0.5, f: 0.6 + rnd() * 2.2, ph: rnd() * 6.28 });
  if (spec.bg.effects.includes('rain-glass')) {
    refr = document.createElement('canvas'); refr.width = 270; refr.height = 480;
    refrCtx = refr.getContext('2d');
    for (let i = 0; i < 230; i++) {
      const r = rnd() < 0.8 ? 4 + rnd() * 9 : 13 + rnd() * 14;
      drops.push({ x: rnd() * W, y: rnd() * H, r, t0: rnd() * spec.durationMs * 0.9 - 2500, life: rnd() < 0.3 ? 4000 + rnd() * 8000 : 0 });
    }
    for (let i = 0; i < Math.round(spec.durationMs / 2600); i++)
      sliders.push({ x: 40 + rnd() * (W - 80), y0: rnd() * H * 0.6, v: 0.8 + rnd() * 1.6, r: 9 + rnd() * 7, t0: rnd() * spec.durationMs, wf: 1 + rnd() * 2, ph: rnd() * 6 });
  }
  return { bg, img, soft, stars, drops, sliders, refr, refrCtx, illus };
}

function rect(n) {
  const r = n.getBoundingClientRect();
  return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
}

/** Draw one backdrop at time t into the current context. */
function drawBackdrop(scene, t) {
  cur = scene;
  ({ img, soft, stars, drops, sliders, refr, refrCtx, illus } = scene);
  spec.bg = scene.bg;
  const push = spec.scenes && spec.bg.kind === 'illustrated'; // slow push-in; panoramas have their own camera
  if (push) { const z = 1 + 0.07 * easeInOut((t - cur.from) / (cur.to - cur.from)); ctx.save(); ctx.translate(W / 2, H * 0.58); ctx.scale(z, z); ctx.translate(-W / 2, -H * 0.58); }
  const v = spec.bg.kind === 'panorama' ? camera(t) : null;
  if (v) {
    if (spec.bg.effects.includes('rain-glass')) drawWrapped(ctx, soft, soft.width / img.width, v, 0, 0, W, H);
    else drawWrapped(ctx, img, 1, v, 0, 0, W, H);
  } else if (spec.bg.kind === 'illustrated') {
    drawIllustrated(t);
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d1b2a'); g.addColorStop(1, '#03060b');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  const fx = spec.bg.effects;
  if (fx.includes('stars') && v) drawStars(t, v);
  if (fx.includes('clouds')) drawNoiseLayer(t, 16, 5.5, 0.16, 0, H * 0.5);
  if (fx.includes('mist')) drawNoiseLayer(t, 9, 4.2, 0.12, H * 0.45, H);
  if (fx.includes('rays')) drawRays(t);
  if (fx.includes('rain-glass') && v) drawRainGlass(t, v);
  if (push) ctx.restore();
}
const gradeOf = (bg) => bg.grade ?? { brightness: 1, contrast: 1, saturate: 1 };

function render(t) {
  let k = scenes.length - 1;
  while (k > 0 && t < scenes[k].from) k--;
  const mix = k > 0 ? easeInOut((t - scenes[k].from) / CROSSFADE) : 1;
  let grade = gradeOf(scenes[k].bg);
  if (mix < 1) {
    const g0 = gradeOf(scenes[k - 1].bg);
    grade = { brightness: lerp(g0.brightness, grade.brightness, mix), contrast: lerp(g0.contrast, grade.contrast, mix), saturate: lerp(g0.saturate, grade.saturate, mix) };
    drawBackdrop(scenes[k - 1], t);
    ctx = fadeCanvas.getContext('2d', { alpha: false });
    drawBackdrop(scenes[k], t);
    ctx = mainCtx;
    ctx.globalAlpha = mix; ctx.drawImage(fadeCanvas, 0, 0); ctx.globalAlpha = 1;
  } else drawBackdrop(scenes[k], t);
  const css = `brightness(${grade.brightness}) contrast(${grade.contrast}) saturate(${grade.saturate})`;
  canvas.style.filter = css === 'brightness(1) contrast(1) saturate(1)' ? '' : css;
  // drifting dust in the light: depth for story reels
  for (const m of motes) {
    const x = (((m.x + (m.vx * t) / 1000 + 14 * Math.sin(t / 2600 + m.ph)) % W) + W) % W, y = (((m.y + (m.vy * t) / 1000) % H) + H) % H;
    ctx.fillStyle = `rgba(255,240,214,${(m.a * (0.6 + 0.4 * Math.sin(t / 900 + m.ph))).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(x, y, m.r, 0, 6.283); ctx.fill();
  }
  const fx = spec.bg.effects;
  drawGrade();
  if (fx.includes('grain')) {
    ctx.save(); ctx.globalAlpha = 0.05; ctx.globalCompositeOperation = 'overlay';
    ctx.drawImage(grains[Math.floor(t / (1000 / 24)) % grains.length], 0, 0, W, H);
    ctx.restore();
  }
  // global fade in/out from black
  const fadeIn = spec.fadeInMs ?? 900;
  const fade = Math.min(fadeIn > 0 ? easeOut(t / fadeIn) : 1, easeOut((spec.durationMs - t) / 900));
  if (fade < 1) { ctx.fillStyle = `rgba(0,0,0,${1 - fade})`; ctx.fillRect(0, 0, W, H); }

  // header
  if (spec.header) headerEl.style.opacity = windowAlpha(t, spec.header.showFrom ?? 300, spec.header.showTo ?? spec.durationMs, 1200, 900);
  footerEl.style.opacity = windowAlpha(t, spec.footerFrom ?? 600, spec.durationMs, 1200, 900) * 0.95;

  // verses
  for (const ve of verseEls) {
    const a = windowAlpha(t, ve.seg.showFrom, ve.seg.showTo, 520, 420);
    ve.box.style.visibility = a > 0 ? 'visible' : 'hidden';
    ve.box.style.opacity = a.toFixed(3);
    ve.box.style.transform = `translateY(${((1 - a) * 22).toFixed(2)}px)`;
    ve.box.style.filter = a < 1 ? `blur(${((1 - a) * 5).toFixed(2)}px)` : 'none';
    if (a > 0 && ve.seg.wordTimings) {
      const local = t;
      ve.spans.forEach((s, i) => {
        const wt = ve.seg.wordTimings.find((w) => i >= w.from && i < w.to);
        let cls = 'w';
        if (wt) {
          if (local >= wt.endMs) cls += ' past';
          else if (local >= wt.startMs) cls += ' now';
        } else if (local >= ve.seg.endMs) cls += ' past';
        if (s.className !== cls) s.className = cls;
        if (spec.layout === 'bold' && wt) {
          // the light passes from word to word: half lit as the reciter begins the word, settling to white after it
          const on = clamp((local - wt.startMs + 80) / 120, 0, 1), off = clamp((local - wt.endMs) / 260, 0, 1);
          const g = on * (1 - off), a = lerp(0.62, 1, on);
          s.style.color = `rgba(255,${Math.round(lerp(250, 208, g))},${Math.round(lerp(240, 104, g))},${a.toFixed(3)})`;
          s.style.textShadow = `0 0 ${Math.round(34 * g)}px rgba(255,196,84,${(0.8 * g).toFixed(3)}), 0 3px 5px rgba(0,0,0,.7), 0 0 46px rgba(0,0,0,.6)`;
        }
      });
    }
  }
  for (const ce of cardEls) {
    ce.spans.forEach((s, i) => { const p = ce.c.phrases[i], cls = t >= p.endMs ? 'ph past' : t >= p.startMs ? 'ph now' : 'ph'; if (s.className !== cls) s.className = cls; });
    const a = windowAlpha(t, ce.c.showFrom, ce.c.showTo, ce.c.fadeInMs ?? 700, 600);
    ce.box.style.opacity = a.toFixed(3);
    ce.box.style.transform = `translateY(${((1 - a) * 16).toFixed(2)}px)`;
  }
  for (const { sg, d } of dotEls) d.className = t >= sg.showFrom && t < sg.showTo ? 'on' : '';
  return true;
}

window.__scene = { init, render };
window.__sceneReady = true;
