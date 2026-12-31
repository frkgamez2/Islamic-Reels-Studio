// Live-action player: real photographs and real footage (assets/footage/footage.json), one exact frame at a time.
// A photograph gets a gentle camera move with depth (near things move more than far ones); footage plays as filmed.
import { buildText, updateText } from '/renderer/cinema/text.js';

const clamp = (x) => Math.max(0, Math.min(1, x)), ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, lerp = (a, b, u) => a + (b - a) * u;
const VS = 'attribute vec2 p; varying vec2 v; void main(){ v = p*.5+.5; gl_Position = vec4(p,0.,1.); }';
// Colour: [shadow tint, highlight tint, exposure, contrast, saturation]
const GRADES = {
  night: [[0.80, 0.98, 1.22], [1.03, 1.0, 0.95], 1.0, 1.12, 0.78], grief: [[0.72, 0.95, 1.20], [0.98, 1.0, 1.02], 0.92, 1.18, 0.6],
  dawn: [[0.92, 0.97, 1.10], [1.08, 1.0, 0.86], 1.0, 1.1, 0.92], gold: [[0.98, 0.98, 1.04], [1.07, 1.0, 0.88], 1.02, 1.1, 0.95],
};
GRADES.mono = [[0.96, 0.99, 1.04], [1.02, 1.0, 0.97], 0.95, 1.2, 0.0]; // black and white
const FS = `precision highp float; varying vec2 v; uniform float T, asp, edge;
uniform sampler2D ta, da, tb, db; uniform vec4 ca, cb; uniform vec3 ea, eb; uniform vec4 oa, ob; uniform vec3 sa, ha, ga, sb, hb, gb; uniform float mixAB;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
// c: centre x, y, zoom, picture aspect. e: parallax x, y, amount. o: dust, blur, dim, lens glow
vec3 plate(sampler2D t, sampler2D d, vec4 c, vec3 e, vec4 o, vec3 sh, vec3 hi, vec3 g){
  vec2 s = c.w > asp ? vec2(asp/c.w, 1.) : vec2(1., c.w/asp); vec2 q = c.xy + (v-.5)*s/c.z; vec2 u = q;
  if (e.z > 0.) for (int i = 0; i < 5; i++) u = q - (texture2D(d, u).r - .45)*e.xy*e.z;
  vec3 a = texture2D(t, u, o.y).rgb; if (o.y > 0.) { vec3 b = vec3(0.); for (int i = 0; i < 12; i++) { float k = float(i)*.5236; b += texture2D(t, u + vec2(cos(k), sin(k))*.012*o.y, o.y).rgb; } a = b/12.; }
  vec3 glow = max(texture2D(t, u, 5.).rgb - .45, 0.)*.6 + max(texture2D(t, u, 7.).rgb - .4, 0.)*.6; a = a + glow*o.w*(1.-a);
  a *= g.x; float l = dot(a, vec3(.2126,.7152,.0722)); a = mix(vec3(l), a, g.z); a *= mix(sh, hi, smoothstep(.02,.65,l)); a = clamp(a, 0., 1.); a = mix(a, a*a*(3.-2.*a), clamp((g.y-1.)*3.,0.,1.)); a = pow(a, vec3(1./1.02));
  if (o.x > 0.) for (int k = 0; k < 3; k++) { float fk = float(k), sc = 6. + fk*5.; vec2 p = vec2(v.x*asp, v.y)*sc + vec2(T*(.05+.03*fk) + e.x*20., -T*(.07+.02*fk)); vec2 id = floor(p), f = fract(p)-.5; float r = h(id+fk*17.); vec2 off = vec2(h(id+3.1), h(id+7.7))*.7-.35; float m = smoothstep(.05+.05*r, 0., length(f-off)); a += m*step(.72, r)*(.5+.5*sin(T*(.6+r)+r*40.))*o.x*(.05+.5*smoothstep(.05,.6, texture2D(t,u,4.).g))*vec3(1.,.9,.72); }
  return a*(1.-o.z);
}
void main(){
  vec3 a = plate(ta, da, ca, ea, oa, sa, ha, ga); if (mixAB > 0.) { vec3 b = plate(tb, db, cb, eb, ob, sb, hb, gb); a = sqrt(mix(a*a, b*b, mixAB)); }
  vec2 w = (v-.5)*vec2(1.0,1.12); a *= 1. - .42*smoothstep(.34,.9,length(w)); a *= 1. - .34*smoothstep(.52,.12,v.y);
  a += (h(v*vec2(1080.,1920.)+fract(T)*91.)-.5)*.026; gl_FragColor = vec4(clamp(a,0.,1.)*edge, 1.);
}`;
let film, gl, prog, L = {}, tex = {}, words; const canvas = document.getElementById('c');

const image = async (url) => { const i = new Image(); i.src = url; await i.decode(); return i; };
function texture(img, old) {
  const t = old || gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t;
}
async function init(f) {
  film = f; canvas.width = f.width; canvas.height = f.height; document.documentElement.style.setProperty('--k', f.width / 1080); gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
  const sh = (k, s) => { const o = gl.createShader(k); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(prog, 'p'), 2, gl.FLOAT, false, 0, 0);
  for (const n of ['T', 'asp', 'edge', 'ta', 'da', 'tb', 'db', 'ca', 'cb', 'ea', 'eb', 'oa', 'ob', 'sa', 'ha', 'ga', 'sb', 'hb', 'gb', 'mixAB']) L[n] = gl.getUniformLocation(prog, n);
  ['ta', 'da', 'tb', 'db'].forEach((n, i) => gl.uniform1i(L[n], i)); gl.uniform1f(L.asp, f.width / f.height);
  for (const [id, p] of Object.entries(f.plates)) { tex[id] = { ...p }; if (p.kind === 'photo') { const i = await image(p.url); tex[id].aspect = i.width / i.height; tex[id].t = texture(i); tex[id].d = texture(await image(p.depth)); } }
  words = buildText(f, document.getElementById('text')); return { shots: f.shots.length };
}
async function bind(s, t, k) { // k 0 = first picture, 1 = second
  const p = tex[s.plate], u = clamp((t - s.start + 0.6) / (s.end - s.start + 1.2)), e = lerp(u, ease(u), 0.35), a = s.from || [0.5, 0.5, 1.05], b = s.to || a, n = 'ab'[k]; let tt = p.t;
  if (p.kind === 'clip') { const i = Math.max(1, Math.min(p.frames, 1 + Math.round(((s.clipFrom || 0) + (t - s.start + 0.6) * (s.speed || 1)) * p.fps))), key = `${s.plate}${k}`; if (tex[key]?.i !== i) { const im = await image(p.url.replace('%', String(i).padStart(4, '0'))); tex[key] = { i, t: texture(im, tex[key]?.t), aspect: im.width / im.height }; } tt = tex[key].t; p.aspect = tex[key].aspect; p.d = null; }
  gl.activeTexture(gl.TEXTURE0 + 2 * k); gl.bindTexture(gl.TEXTURE_2D, tt); gl.activeTexture(gl.TEXTURE1 + 2 * k); gl.bindTexture(gl.TEXTURE_2D, p.d || tt);
  const m = s.drift || [0.02, 0.006], g = GRADES[s.grade || 'night'], w = 2 * e - 1, ex = Array.isArray(s.exposure) ? lerp(s.exposure[0], s.exposure[1], ease((t - s.start) / (s.end - s.start))) : s.exposure || 1;
  // the frame never leaves the picture, also not with the depth move
  const z = lerp(a[2], b[2], e), A = film.width / film.height, hw = (p.aspect > A ? A / p.aspect : 1) / z / 2 + (p.d ? Math.abs(m[0]) * 0.55 : 0), hh = (p.aspect > A ? 1 : p.aspect / A) / z / 2 + (p.d ? Math.abs(m[1]) * 0.55 : 0), keep = (c, h) => Math.max(Math.min(h, 0.5), Math.min(1 - Math.min(h, 0.5), c));
  gl.uniform4f(L['c' + n], keep(lerp(a[0], b[0], e), hw), 1 - keep(lerp(a[1], b[1], e), hh), z, p.aspect); gl.uniform3f(L['e' + n], m[0] * w, m[1] * w, p.d ? s.depth ?? 1 : 0); gl.uniform4f(L['o' + n], s.dust || 0, s.blur || 0, s.dim || 0, s.glow ?? 0.5);
  gl.uniform3fv(L['s' + n], g[0]); gl.uniform3fv(L['h' + n], g[1]); gl.uniform3f(L['g' + n], g[2] * ex, g[3], g[4]);
}
async function render(ms) {
  const t = ms / 1000, S = film.shots; let i = S.findIndex((s) => t < s.end); if (i < 0) i = S.length - 1; let m = 0;
  // pictures melt into each other: the change is centred on the cut
  const half = (k) => (S[k]?.melt ?? film.edit.soft) / 2; let A = S[i], B = null;
  if (i + 1 < S.length && t > A.end - half(i + 1)) { B = S[i + 1]; m = ease((t - A.end + half(i + 1)) / (2 * half(i + 1))); } else if (i > 0 && t < A.start + half(i)) { B = A; A = S[i - 1]; m = ease((t - B.start + half(i)) / (2 * half(i))); }
  await bind(A, t, 0); if (B) await bind(B, t, 1); gl.uniform1f(L.mixAB, B ? m : 0); gl.uniform1f(L.T, t);
  const d = film.durationMs / 1000; gl.uniform1f(L.edge, ease((d - t) / 0.9)); gl.viewport(0, 0, film.width, film.height); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.finish(); updateText(words, t); return true;
}
window.__cinema = { init: async (f) => { const r = await init(f); await document.fonts.ready; await Promise.all([...document.fonts].map((q) => q.load().catch(() => 0))); await render(0); return r; }, render };
window.__ready = true;
