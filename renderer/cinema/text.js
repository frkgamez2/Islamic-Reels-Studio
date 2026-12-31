// On-screen words for each studio format. Quran text always has its own look (gold frame, reference underneath) so it
// can never be mistaken for the studio's own writing.
const $ = (tag, cls, parent, html) => { const e = document.createElement(tag); e.className = cls; if (html !== undefined) e.textContent = html; parent.append(e); return e; };
const clamp = (x) => Math.max(0, Math.min(1, x)), ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };

export function buildText(film, root) {
  root.replaceChildren(); const out = [];
  for (const x of film.text) {
    const el = $('div', `t ${x.kind} ${x.cls || ''}`, root), it = { x, el, w: [] };
    if (x.kind === 'verse') { const p = $('div', 'panel', el); $('div', 'orn', p); it.ar = $('div', 'ar', p, x.arabic); it.tr = $('div', 'tr', p, x.translation); it.ref = $('div', 'ref', p, x.ref); $('div', 'orn', p); it.ar.lang = 'ar'; }
    else if (x.kind === 'plate') { $('div', 'name', el, x.name); $('div', 'src', el, x.source); }
    else if (x.words) for (const w of x.words) { const s = $('span', 'w' + (w.gold ? ' gold' : '') + (w.em ? ' em' : ''), el, w.text); it.w.push({ w, s }); el.append(' '); }
    else { const ws = x.text.split(' '); let on = false; ws.forEach((q, i) => { if (q.startsWith('*')) on = true; const gold = on; if (q.replace(/[.,!?]$/, '').endsWith('*')) on = false; const s = $('span', 'w' + (gold ? ' gold' : ''), el, q.replaceAll('*', '')); it.w.push({ w: { start: x.start + i * (x.step ?? 0.09), text: q }, s }); el.append(' '); }); }
    out.push(it);
  }
  return out;
}
export function updateText(items, t) {
  for (const { x, el, w, ar, tr, ref } of items) {
    const on = t >= x.start && t < x.end; el.style.display = on ? '' : 'none'; if (!on) continue; const tt = t - x.start, out = x.hold ? 1 : ease((x.end - t) / (x.fade ?? 0.25)); el.style.opacity = out;
    if (x.kind === 'verse' && x.quick) { ar.style.opacity = ease(tt / 0.4); ar.style.filter = `blur(${(1 - ease(tt / 0.4)) * 5}px)`; tr.style.opacity = ease((tt - 0.12) / 0.4); ref.style.opacity = 1; continue; }
    if (x.kind === 'verse') { ar.style.opacity = ease(tt / 0.9); ar.style.filter = `blur(${(1 - ease(tt / 0.9)) * 8}px)`; tr.style.opacity = ease((tt - 0.6) / 0.8); ref.style.opacity = ease((tt - 1.0) / 0.8); continue; }
    if (x.kind === 'plate') { el.style.transform = `translateX(${(1 - ease(tt / 0.5)) * -40}px)`; el.style.opacity = Math.min(out, ease(tt / 0.5)); continue; }
    for (const { w: q, s } of w) {
      const k = ease((t - q.start) / (x.kind === 'line' ? 0.55 : x.kind === 'bold' ? 0.16 : 0.12));
      if (x.kind === 'line') { s.style.opacity = k; s.style.filter = k < 1 ? `blur(${(1 - k) * 10}px)` : 'none'; s.style.transform = `translateY(${(1 - k) * 18}px)`; }
      else if (x.kind === 'bold') { s.style.opacity = k; s.style.transform = `scale(${1 + (1 - k) * 0.35})`; }
      else if (x.kind.startsWith('say')) { const e = ease((t - q.start + 0.06) / 0.34); s.style.opacity = e; s.style.filter = e < 1 ? `blur(${(1 - e) * 7}px)` : 'none'; }
      else if (x.kind === 'cap') { s.style.opacity = t < q.start - 0.03 ? 0.0 : 1; s.classList.toggle('now', t >= q.start - 0.03 && t < q.end); }
      else s.style.opacity = k;
    }
  }
}
