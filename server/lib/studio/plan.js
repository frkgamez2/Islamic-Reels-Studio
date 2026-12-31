// Turns a studio spec into a timed film (pictures, words, sound). Pure planning: nothing is drawn or recorded here.
import { arabicNumber } from '../arabic.js';
import { getHadith } from '../accuracy.js';
import { getAyahs, getEdition, getSurah } from '../quran.js';
import { assertStudioSpec } from './formats.js';
import { footageCredit, plates } from './footage.js';
import { musicCredit } from './music.js';
import { hadithSource } from './hadith.js';
import { NATURAL } from './natural.js';
import { recitedPart } from './recitation.js';

// the translator's blessing after the Prophet's name is said the way the owner asked for: "peace be upon him"
const blessing = (s) => s.replace(/\(may Allah['’]s peace and blessings be upon him\)/g, 'peace be upon him');
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Quran text for the screen, only from the verified database. */
export function versePanel({ surah, from, to = from, edition = 'en.sahih', words, english }) {
  const a = getAyahs(surah, from, to, { translation: edition, transliteration: false });
  if (!a.length || !a.every((x) => x.crossVerified)) throw new Error(`Quran ${surah}:${from} is not verified`);
  const s = getSurah(surah);
  if (words) { // a phrase: whole words of the verified Arabic, and an exact piece of the verified translation
    const w = []; for (const x of a[0].text.replace(/^۞\s*/, '').split(/\s+/)) if (/[\u0621-\u064a\u0671]/.test(x)) w.push(x); else w[w.length - 1] += x; /* a pause mark sits on its word */
    if (to !== from || !(words[0] >= 1 && words[1] >= words[0] && words[1] <= w.length)) throw new Error(`Quran ${surah}:${from} has no words ${words}`);
    if (!english || !a[0].translation.includes(english)) throw new Error(`The English for ${surah}:${from} words ${words} is not an exact piece of the translation`);
    return { arabic: w.slice(words[0] - 1, words[1]).join(' ') + (words[1] === w.length ? ` ${arabicNumber(from)}` : ''), translation: english, ref: `${s.name_en ?? s.nameEn ?? ''} ${surah}:${from} · ${getEdition(edition)?.name ?? edition}` };
  }
  return { arabic: a.map((x) => `${x.text} ${arabicNumber(x.ayah)}`).join(' '), translation: a.map((x) => x.translation).join(' '), ref: `Quran ${surah}:${from}${to > from ? `–${to}` : ''} · ${s.name_en ?? s.nameEn ?? ''}\n${getEdition(edition)?.name ?? edition}` };
}

/** Hadith text for the screen: an exact, continuous piece of the library's Arabic and English, with its collection number. */
export function hadithPanel({ id, arabic, english, reference, told }) { // told: words of the companion who tells it, not of the Prophet ﷺ
  const h = hadithSource(id) ?? getHadith(id), flat = (x) => x.replace(/\s+/g, ' ').trim();
  if (!h) throw new Error(`Hadith ${id} is not in the library`);
  if (!reference) throw new Error(`Hadith ${id} needs its collection and number`);
  if (!arabic || !flat(h.arabic).includes(flat(arabic)) || !english || !flat(h.english).includes(flat(english))) throw new Error(`The words shown for ${id} are not an exact piece of the library text`);
  return { arabic: flat(arabic), translation: `“${flat(english).replace(/^./, (c) => c.toUpperCase()).replace(/[,;]$/, '.')}”`, ref: told ? reference : `The Prophet ﷺ said\n${reference}`, checked: h.verification_status === 'verified' };
}

/**
 * parts: [{ text, shots, gap } | { verse, seconds, shots } | { text, seconds, shots }] in order.
 * spoken: for narrated formats, one entry per spoken part: [{ words: [{ text, start, end }] }] with times inside the take.
 * Returns { film, cuts: [{ at, from, to }] (pieces of the take), silent, seconds }.
 */
export function planStudio(spec, spoken = null, { width = 1080, height = 1920, fps = 24 } = {}) {
  const profile = assertStudioSpec(spec), shots = [], text = [], cuts = [], silent = [], effects = [], unchecked = [], recited = []; let t = spec.lead ?? 0, k = 0;
  for (const p of spec.parts) {
    const start = t; let words = null, end;
    if (p.verse) { const r = p.recitation && recitedPart(p.recitation, p.verse), phrase = p.verse.piece !== undefined; if (phrase && !r) throw new Error('A phrase of an ayah needs its recitation'); const v = versePanel(phrase ? { ...p.verse, words: r.words, english: r.english } : p.verse); end = start + (r ? r.to - r.from : p.seconds); if (r) { const l = recited.at(-1); if (l && l.id === r.id && Math.abs(l.to - r.from) < 1e-6) l.to = r.to; else recited.push({ at: start, ...r }); } text.push({ kind: 'verse', cls: p.cls || (v.arabic.length > 95 ? 'long' : ''), ...(phrase ? { quick: true } : {}), start: start + (phrase ? 0.05 : 0.35), end: end - (p.last ? 0 : phrase ? 0.04 : 0.15), hold: p.last, ...v }); silent.push([start, end]); }
    else if (p.hadith && !(spoken && p.text)) { const { checked, ...h } = hadithPanel(p.hadith); if (!checked) unchecked.push(p.hadith.reference); end = start + p.seconds; text.push({ kind: 'verse', cls: `hadith ${p.cls || ''}`, start: start + (p.hush ? 0.7 : 0.35), end: end - 0.15, ...h }); if (p.hush) silent.push([start, start + p.hush]); }
    else if (spoken && (p.text || p.recorded)) {
      const s = spoken[k++], w0 = s.words[0].start, next = spoken[k]?.words[0]?.start, flow = spec.narrator?.flow, a = Math.max(flow ? 0 : s.floor ?? 0, w0 - 0.07), z = flow && next ? Math.max(a + 0.2, next - 0.07) : s.words.at(-1).end + (flow ? 0.35 : 0.12); // flow: the take is left whole, with its own breaths and pauses
      cuts.push({ at: start, from: a, to: z }); words = s.words.map((w) => ({ ...w, start: start + w.start - a, end: start + w.end - a })); end = start + (z - a) + (flow ? p.hold ?? 0 : p.gap ?? 0.12);
      if (p.hadith) { const { checked, translation, ...h } = hadithPanel(p.hadith), q = norm(blessing(translation)); if (!norm(blessing(p.text)).endsWith(q) || !/^((the)?prophet(muhammad)?peacebeuponhimsaid)?$/.test(norm(blessing(p.text)).slice(0, -q.length))) throw new Error('The voice must read the hadith exactly as it is written'); if (!checked) unchecked.push(p.hadith.reference); text.push({ kind: 'verse', cls: `hadith ${p.cls || ''}`, start: start + 0.05, end: end - 0.1, ...h, translation: '' }); }
      const em = new Set((p.stress || []).map(norm)); words.forEach((w) => { w.em = em.has(norm(w.text)); });
      if (spec.captions === 'punch') for (const g of phrases(words, 3, 15)) text.push({ kind: 'punch', start: g[0].start - 0.04, end: Math.min(end, g.until ?? g.at(-1).end + 0.35), fade: 0.08, words: g });
      else if (spec.captions === 'mid') for (const g of phrases(words, spec.captionWords ?? 6, spec.captionChars ?? 25)) text.push({ kind: 'mid', start: g[0].start - 0.05, end: Math.min(end, g.until ?? g.at(-1).end + 0.45), fade: 0.1, words: g });
      else if (profile.text === 'bold') for (const g of phrases(words, 4, 20)) text.push({ kind: 'bold', start: g[0].start - 0.04, end: g.until ?? end, fade: 0.1, words: g });
      else if (profile.text === 'line') for (const g of phrases(words, spec.captionWords ?? 7, spec.captionChars ?? 34, new Set(p.shots.map((x) => x.at && norm(String(x.at)))))) text.push({ kind: 'say' + (p.place ? ` ${p.place}` : ''), start: g[0].start - 0.08, end: Math.min(end, g.until ?? g.at(-1).end + 0.7), fade: 0.22, words: g });
      else for (const g of phrases(words, 7, 34)) text.push({ kind: 'cap', start: g[0].start - 0.05, end: Math.min(end, g.until ?? g.at(-1).end + 0.45), fade: 0.12, words: g });
    } else { end = start + p.seconds; if (p.text || p.card) text.push({ kind: 'line' + (p.low ? ' low' : ''), cls: p.cls, start: start + (p.after ?? 0.15), end: end - 0.1, fade: 0.45, step: p.step ?? 0.16, text: p.text || p.card }); }
    // shots of this part, cut on the word they belong to; clean cuts inside a line, soft ones between lines
    const at = p.shots.map((s, i) => { if (!i) return start; if (typeof s.at === 'number') return start + s.at * (p.recorded ? end - start : 1); /* a recorded talk: a share of its length */ const w = words?.find((x, n) => norm(x.text) === norm(s.at) && n > 0); if (!w) throw new Error(`shot word "${s.at}" is not in "${p.text}"`); return w.start - 0.05; });
    p.shots.forEach((s, i) => { const { at: _, sound = [], ...rest } = s, a = at[i], b = at[i + 1] ?? end; if (b - a < 0.6) throw new Error(`shot ${i} of "${p.text || 'verse'}" lasts only ${(b - a).toFixed(2)} s`); shots.push({ start: a, end: b, ...(i ? { in: 'cut' } : {}), ...(i < p.shots.length - 1 ? { out: 'cut' } : {}), ...rest }); for (const [kind, off = 0, level = -12, seconds] of sound) effects.push({ at: a + off, kind, level, seconds }); });
    t = end;
  }
  const seconds = t + (spec.tail ?? 0.3); shots.at(-1).end = seconds; for (const x of text) if (x.hold) x.end = seconds; if (spec.parts.at(-1).verse) silent.at(-1)[1] = seconds;
  for (const d of spec.design || []) if ((d.db ?? 0) > -22) for (const [a, b] of silent) if (d.at < b && d.at + (d.seconds ?? 6) + (d.echo ? 1.6 : 0) > a) throw new Error(`"${d.sound}" would be heard under the recitation`);
  const music = [spec.music || []].flat(), cue = music.map((m) => ({ ...m, at: m.part === undefined ? m.at ?? 0 : startOf(spec, shots, m.part) + (m.offset ?? 0) }));
  cue.forEach((m, i) => { m.until = cue[i + 1] ? cue[i + 1].at + 0.9 : seconds; });
  if (spec.sheet !== undefined) text.unshift({ kind: 'sheet', start: 0, end: startOf(spec, shots, spec.sheet) + 0.9, fade: 0.9, text: '' }); // a plain written page; it lifts once this part has begun, so the words on it leave first
  if (spec.title) text.push({ kind: 'title', start: spec.titlePart ? startOf(spec, shots, spec.titlePart) + 0.1 : 0.1, end: Math.min(spec.titleSeconds ?? 3.4, seconds), text: spec.title, step: 0 });
  for (const [i, x] of (spec.titles || []).entries()) text.push({ kind: 'title', start: startOf(spec, shots, x.part) + 0.1, end: x.seconds ? startOf(spec, shots, x.part) + x.seconds : spec.titles[i + 1] ? startOf(spec, shots, spec.titles[i + 1].part) : seconds, text: x.text, step: 0, ...(x.cls ? { cls: x.cls } : {}) }); // one credit after another
  if (spec.plate) { const n = spec.parts.findLastIndex((p) => p.recorded), more = n >= 0 && n < spec.parts.length - 1; for (const { fromShot, untilShot, ...pl } of [spec.plate].flat()) text.push({ kind: 'plate', start: fromShot ? shots[fromShot].start + 0.4 : 0.4, end: more ? startOf(spec, shots, n + 1) : untilShot ? shots[untilShot].start : seconds, ...pl }); } // the speaker's name never stays over Quran text or our own words
  const first = text.find((x) => x.words?.length || x.kind === 'line'); // the opening words are already there on the first frame
  if (spec.openNow && first && first.start < 0.4) { if (first.words) first.words = first.words.map((w, i) => i ? w : { ...w, start: Math.min(w.start, -0.3) }); first.start = first.words ? -0.3 : -1.6; }
  const natural = [spec.natural || []].flat().map((m, i, all) => ({ ...m, at: m.at ?? (m.part ? startOf(spec, shots, m.part) : 0), next: all[i + 1] })).map(({ next, ...m }) => ({ ...m, until: next ? (next.at ?? startOf(spec, shots, next.part)) + 0.9 : seconds }));
  const film = { format: spec.format, width, height, fps, durationMs: Math.round(seconds * 1000), cast: spec.cast || {}, edit: profile.edit, shots, text, ...(spec.plates ? { plates: plates(spec.plates) } : {}) };
  const seen = spec.plates && footageCredit(Object.values(spec.plates));
  return { film, cuts, silent, recited, effects, unchecked, music: cue, natural, design: spec.design || [], seconds, credits: [(natural.length || spec.design?.length) && `Natural sound: ${[...new Set([...natural, ...(spec.design || [])].map((m) => NATURAL[m.sound].by))].join(', ')}`, music.length && musicCredit(music.map((m) => m.track)), spoken && spec.format !== 'sheikh' && 'Narration: AI voice', recited.length && `Recitation: ${recited[0].reciter}`, seen, spec.kind === 'fiction' && 'An original fictional story'].filter(Boolean) };
}
const startOf = (spec, shots, part) => shots[spec.parts.slice(0, part).reduce((n, p) => n + p.shots.length, 0)].start;

/** Subtitle groups: break at sentence ends first, then by length, never leaving one word alone. */
export function phrases(words, maxWords, maxChars, breaks = new Set()) {
  const out = []; let g = [];
  const flush = () => { if (g.length) out.push(g); g = []; };
  // a name and its blessing stay together: "Prophet Muhammad, peace be upon him," is one caption
  const at = words.map((w) => norm(w.text)), starts = new Set(), inside = new Map(), said = [['prophet', 'muhammad', 'peace', 'be', 'upon', 'him'], ['peace', 'be', 'upon', 'him'], ['radiyallahu', 'anhu']];
  for (let i = 0; i < words.length; i++) for (const p of said) if (!inside.has(words[i]) && p.every((x, k) => at[i + k] === x)) { starts.add(words[i]); p.forEach((_, k) => inside.set(words[i + k], k === p.length - 1 ? 'last' : k ? 'mid' : 'first')); }
  for (const w of words) {
    const b = inside.get(w); if (b) { if (b === 'first' && g.length > 1 && at[words.indexOf(w)] !== 'radiyallahu') flush(); g.push(w); if (b === 'last' && at[words.indexOf(w)] === 'him') flush(); continue; }
    if (breaks.has(norm(w.text)) && g.length > 1) flush(); const len = g.reduce((n, x) => n + x.text.length + 1, 0) + w.text.length; if (g.length && (g.length >= maxWords || len > maxChars)) flush(); g.push(w); if (/[.!?,:]["”’]?$/.test(w.text) && (/[.!?]/.test(w.text) || g.length > 3)) flush(); }
  flush(); for (let i = out.length - 1; i > 0; i--) if (out[i].length === 1 && !/[.!?]["”’]?$/.test(out[i - 1].at(-1).text)) { if (out[i - 1].length > 2) out[i].unshift(out[i - 1].pop()); }
  out.forEach((q, i) => { if (out[i + 1]) q.until = out[i + 1][0].start - 0.05; }); return out;
}
