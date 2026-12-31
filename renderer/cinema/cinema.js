// Cinematic scene player: renders any frame of a "studio film" (server/lib/studio/plan.js) deterministically.
import * as THREE from '/three/build/three.module.js';
import { EffectComposer } from '/three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '/three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '/three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '/three/examples/jsm/postprocessing/OutputPass.js';
import { BUILD, TIMES, V, buildSky, clamp, ease, lerp } from './worlds.js';
import { Person } from './people.js';
import { buildText, updateText } from './text.js';

let film, renderer, scene, camera, composer, bloom, sky, sun, hemi, lamp, fill, worlds = {}, people = {}, words;
const canvas = document.getElementById('c'), veil = document.getElementById('veil');

function init(f) {
  film = f; const w = f.width, h = f.height; document.documentElement.style.setProperty('--k', w / 1080); document.body.className = `f-${f.format}`;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true }); renderer.setPixelRatio(1); renderer.setSize(w, h, false); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  scene = new THREE.Scene(); scene.fog = new THREE.Fog('#000', 10, 200); camera = new THREE.PerspectiveCamera(40, w / h, 0.05, 1200); sky = buildSky(scene);
  sun = new THREE.DirectionalLight('#fff', 2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; scene.add(sun, sun.target); hemi = new THREE.HemisphereLight('#fff', '#333', 1); scene.add(hemi); lamp = new THREE.PointLight('#ffa14d', 0, 26, 1.7); lamp.castShadow = true; lamp.shadow.mapSize.set(512, 512); lamp.shadow.bias = -0.004; scene.add(lamp); fill = new THREE.PointLight('#ffd9b0', 0, 14, 1.6); scene.add(fill);
  for (const n of new Set(f.shots.map((s) => s.world))) worlds[n] = BUILD[n](scene);
  for (const [id, p] of Object.entries(f.cast || {})) people[id] = new Person(p, scene);
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 }); composer = new EffectComposer(renderer, rt); composer.addPass(new RenderPass(scene, camera)); bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.35, 0.6, 0.95); composer.addPass(bloom); composer.addPass(new OutputPass());
  words = buildText(f, document.getElementById('text')); return { shots: f.shots.length };
}

function render(ms) {
  const t = ms / 1000, i = Math.max(0, film.shots.findIndex((s) => t < s.end)), s = film.shots[t >= film.shots.at(-1).end ? film.shots.length - 1 : i], tt = t - s.start, d = s.end - s.start, u = clamp(tt / d), W = worlds[s.world], off = W.off || 0, T = TIMES[s.time], state = { ...(s.set || {}), time: s.time, tt };
  for (const [n, w] of Object.entries(worlds)) w.g.visible = n === s.world; if (s.set?.lampTo !== undefined) state.lamp = lerp(s.set.lamp ?? 0, s.set.lampTo, ease((tt - (s.set.lampAt || 0)) / (s.set.lampFor || 0.6))); if (s.set?.lightsTo !== undefined) state.lights = lerp(s.set.lights ?? 1, s.set.lightsTo, ease(u));
  // camera: a slow, smooth move; heights are above the ground of the place
  const c = s.cam, e = c.linear ? u : lerp(u, ease(u), 0.5), P = c.from.map((v, k) => lerp(v, (c.to || c.from)[k], e)), Q = c.look.map((v, k) => lerp(v, (c.lookTo || c.look)[k], e)); const gy = (p) => (c.abs ? 0 : W.ground(p[0], p[2]));
  camera.position.set(off + P[0], P[1] + gy(P), P[2]); camera.position.x += Math.sin(t * 0.7) * 0.012; camera.position.y += Math.sin(t * 0.9 + 1) * 0.01; camera.fov = lerp(c.fov || 38, c.fovTo || c.fov || 38, e); camera.updateProjectionMatrix(); const look = V(off + Q[0], Q[1] + gy(Q), Q[2]); camera.lookAt(look); camera.updateMatrixWorld();
  sky.set(T, camera.position); scene.fog.color.set(T.fog); scene.fog.near = T.far * 0.16; scene.fog.far = T.far * (s.set?.haze || 1); renderer.toneMappingExposure = T.exp * (s.exposure || 1);
  const f = V(look.x, look.y, look.z), span = c.span || clamp(camera.position.distanceTo(look) * 1.7, 5, 60); sun.color.set(T.col); sun.intensity = T.I; sun.target.position.copy(f); const sd = V(...T.sun).normalize(); if (sd.y < 0.3) { sd.y = 0.3; sd.normalize(); } sun.position.copy(f).addScaledVector(sd, 120); const sc = sun.shadow.camera; sc.left = sc.bottom = -span; sc.right = sc.top = span; sc.near = 1; sc.far = 260; sc.updateProjectionMatrix(); sun.shadow.bias = -0.00006 * span; sun.shadow.normalBias = 0.02 + span * 0.006; hemi.color.set(T.hs); hemi.groundColor.set(T.hg); hemi.intensity = T.hI;
  for (const [id, p] of Object.entries(people)) { const a = (s.actors || []).find((q) => q.id === id); p.root.visible = !!a; if (a) p.update({ ...a, wind: a.wind ?? (s.set?.wind || 0) }, t, tt, d, W.ground, off, camera.position); }
  W.update(t, state, camera.position);
  let L = null, k = state.lamp ?? 1; for (const a of s.actors || []) if (a.hold === 'lamp') { L = V(); people[a.id].lamp.g.getWorldPosition(L); k = 1; } else if (a.hold === 'flame') { L = V(); people[a.id].flame.getWorldPosition(L); k = 1; } if (!L && W.lampAt) L = W.lampAt; if (!L && s.light) L = V(off + s.light[0], s.light[1], s.light[2]); lamp.visible = !!L && k > 0.01 && s.time !== 'day'; if (L) { lamp.position.copy(L); lamp.intensity = (s.lampPower || 26) * k * (1 + 0.05 * Math.sin(t * 13) + 0.04 * Math.sin(t * 21)); }
  fill.position.copy(camera.position).add(V(0.6, 0.7, 0)); fill.intensity = s.fill ?? (s.time === 'day' ? 2 : 3.2); bloom.strength = s.bloom ?? 0.35;
  composer.render();
  // cuts: a clean cut by default; "soft" shots blur and fade in and out
  const soft = film.edit.soft, a = s.in === 'cut' ? 1 : ease(tt / soft), b = s.out === 'cut' ? 1 : ease((d - tt) / soft), v = Math.min(a, b); canvas.style.filter = v < 0.999 ? `blur(${(1 - v) * 14 * film.width / 1080}px)` : 'none'; veil.style.opacity = Math.max(1 - v * 1.0, 0) * (film.edit.dip ?? 0.85);
  const edge = Math.min(ease(t / 0.25 + 0.4), ease((film.durationMs / 1000 - t) / 0.7)); veil.style.opacity = Math.max(+veil.style.opacity, 1 - edge); updateText(words, t, s); return true;
}
window.__cinema = { init: async (f) => { const r = init(f); await document.fonts.ready; await Promise.all([...document.fonts].map((q) => q.load().catch(() => 0))); render(0); return r; }, render };
window.__ready = true;
