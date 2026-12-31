// Companion carousel for a passage: one ayah per slide with a visible slide counter, a cover naming the
// passage, and a closing slide with the sources. The layout follows the carousel references (DgP9J2aE5H6,
// DgNd6ydkU1I, Dgxk0t1k1R7). Every Arabic word comes from the bundled, cross-verified Quran text
// (getAyahs, Basmala separated exactly as in the reels) and every translation line from the named edition.
// Nothing is typed by hand, summarised or paraphrased, and there is no call to action.
import { getAyahs, getEdition, getSurah, validateRange } from './quran.js';

export const MAX_CAROUSEL_AYAHS = 9; // Instagram allows 10 slides with the cover; keep the sources slide

export function carouselSlides(surah, from, to, { translation = 'en.sahih' } = {}) {
  const r = validateRange(surah, from, to);
  if (r.to - r.from + 1 > MAX_CAROUSEL_AYAHS) {
    const e = new Error(`A carousel holds at most ${MAX_CAROUSEL_AYAHS} ayahs (asked for ${r.to - r.from + 1})`);
    e.status = 400;
    throw e;
  }
  const s = getSurah(r.surah.number);
  const ayahs = getAyahs(s.number, r.from, r.to, { translation, transliteration: false });
  const ed = getEdition(translation);
  const range = r.from === r.to ? `${s.number}:${r.from}` : `${s.number}:${r.from}–${r.to}`;
  const slides = [
    { kind: 'cover', titleAr: s.name_ar, title: `Surah ${s.name_en}`, subtitle: s.name_translation, ref: range },
    ...ayahs.map((a) => ({ kind: 'ayah', arabic: a.text, translation: a.translation, ref: `${s.name_en} ${a.key}`,
      ayahNumberAr: a.ayahNumberAr, crossVerified: a.crossVerified })),
    { kind: 'sources', lines: [
      'Arabic text: Tanzil Uthmani, tanzil.net (CC BY 3.0), cross-verified',
      ed ? `Translation: ${ed.name}` : `Translation: ${translation}`,
      'Please verify with a qualified scholar before sharing commentary.',
    ], license: ed?.license_note ?? null },
  ];
  return slides.map((sl, i) => ({ ...sl, index: i + 1, total: slides.length }));
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** One 1080×1350 slide as HTML. fontBase is where the @fontsource folders are served from. */
export function slideHtml(sl, fontBase = '/fonts') {
  const fonts = `
  @font-face { font-family: 'Amiri Quran'; src: url('${fontBase}/amiri-quran/files/amiri-quran-arabic-400-normal.woff2') format('woff2'); }
  @font-face { font-family: 'Cormorant'; src: url('${fontBase}/cormorant-garamond/files/cormorant-garamond-latin-500-normal.woff2') format('woff2'); font-weight: 500; }
  @font-face { font-family: 'Inter'; src: url('${fontBase}/inter/files/inter-latin-600-normal.woff2') format('woff2'); font-weight: 600; }`;
  let body;
  if (sl.kind === 'cover') {
    body = `<div class="c"><div class="ar big">${esc(sl.titleAr)}</div><div class="t">${esc(sl.title)}</div>
      <div class="s">${esc(sl.subtitle)} · ${esc(sl.ref)}</div><div class="sw">Swipe →</div></div>`;
  } else if (sl.kind === 'ayah') {
    const long = sl.arabic.length > 220;
    body = `<div class="c"><div class="ar${long ? ' long' : ''}" dir="rtl" lang="ar">${esc(sl.arabic)} <span class="n">﴿${esc(sl.ayahNumberAr)}﴾</span></div>
      ${sl.translation ? `<div class="tr">${esc(sl.translation)}</div>` : ''}<div class="ref">${esc(sl.ref)}</div></div>`;
  } else {
    body = `<div class="c src">${sl.lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>`;
  }
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fonts}
  html,body{margin:0;width:1080px;height:1350px;overflow:hidden}
  body{background:radial-gradient(120% 80% at 50% 0%,#1d2b3a 0%,#0c141d 60%,#070b10 100%);color:#f4efe4;font-family:'Cormorant',serif}
  .cnt{position:absolute;top:56px;right:56px;font:600 30px Inter,sans-serif;padding:12px 26px;border-radius:40px;background:rgba(255,255,255,.1)}
  .c{position:absolute;inset:150px 90px 120px;display:flex;flex-direction:column;justify-content:center;gap:44px;text-align:center}
  .ar{font-family:'Amiri Quran',serif;font-size:72px;line-height:1.9}
  .ar.long{font-size:56px}.ar.big{font-size:120px}.n{color:#d8b25a}
  .t{font-size:84px}.s{font-size:44px;opacity:.8}.sw{font:600 30px Inter,sans-serif;color:#d8b25a;margin-top:60px}
  .tr{font-size:46px;line-height:1.35;font-style:normal;opacity:.92}.ref{font:600 30px Inter,sans-serif;color:#d8b25a;letter-spacing:2px}
  .src{font:600 34px Inter,sans-serif;gap:28px;opacity:.9}
  </style></head><body><div class="cnt">${sl.index}/${sl.total}</div>${body}</body></html>`;
}
