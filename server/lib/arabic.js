// Arabic / Quran text utilities.
// These functions never *generate* Quran text — they only normalize and compare
// text that comes from the verified reference database.

const MARK = '[\\u0610-\\u061A\\u064B-\\u065F\\u0670\\u06D6-\\u06ED]';
// Tanzil "me_quran tanween differentiation" marks (small high/low meem after tanween).
const TANWEEN_VARIANT = new RegExp(`(${MARK}*[\\u064B-\\u064D]${MARK}*?)[\\u06E2\\u06ED]`, 'gu');
// Stand-alone waqf (pause) marks, sajda sign, rub-el-hizb.
const PAUSE_TOKEN = /^[ۖ-ۜ۞۩]+$/u;
const HARAKAT = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/gu;

export function nfc(s) {
  return (s ?? '').normalize('NFC');
}

/** Remove optional Tanzil tanween-differentiation marks (presentation only). */
export function stripTanweenVariants(s) {
  return nfc(s).replace(TANWEEN_VARIANT, '$1');
}

export function isPauseToken(tok) {
  return PAUSE_TOKEN.test(tok);
}

/**
 * Split an ayah into display words. Pause marks are attached to the preceding
 * word (they are not recited words), matching the word indexing used by the
 * Tanzil text and quran-align style timing files.
 */
export function tokenizeAyah(text) {
  const toks = stripTanweenVariants(text).split(/\s+/u).filter(Boolean);
  const words = [];
  for (const t of toks) {
    if (isPauseToken(t) && words.length) words[words.length - 1].pause = (words[words.length - 1].pause || '') + t;
    else if (!isPauseToken(t)) words.push({ text: t, pause: '' });
  }
  return words.map((w, i) => ({ index: i, text: w.text, pause: w.pause }));
}

/** Canonical comparison form: NFC, no tanween variants, no pause marks, single spaces. */
export function coreForm(text) {
  return tokenizeAyah(text).map((w) => w.text).join(' ');
}

/** Skeleton form (no diacritics) used only for *searching*, never for verification. */
export function skeleton(text) {
  return nfc(text)
    .replace(HARAKAT, '')
    .replace(/[ٱ]/gu, 'ا') // alef wasla -> alef
    .replace(/[آأإ]/gu, 'ا')
    .replace(/ى/gu, 'ي')
    .replace(/ة/gu, 'ه')
    .replace(/[ۖ-ۭ]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

/** Letters only (rasm): no marks, small letters, tatweel, spaces or section signs; hamza seats, alef forms,
 *  ya/alef maqsura and ta marbuta unified. Used ONLY to confirm that an external word list (e.g. a timing
 *  dataset built on another edition of the mushaf) refers to the same word as the Tanzil text — never for
 *  display, and never to accept a different word. */
export function rasmForm(text) {
  return nfc(text)
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u08D3-\u08FF]/gu, '')
    .replace(/[\u0671\u0622\u0623\u0625\u0627]/gu, 'ا').replace(/\u0624/gu, 'و').replace(/[\u0626\u06CC\u0649\u064A]/gu, 'ي')
    .replace(/\u0621/gu, '').replace(/[\u0629\u06C1]/gu, 'ه').replace(/\s+/gu, '');
}

export function hasArabic(s) {
  return /[؀-ۿ]/u.test(s ?? '');
}

/** Detect characters that should never appear in rendered Quran text. */
export function findInvalidChars(text) {
  const bad = [];
  for (const ch of nfc(text)) {
    const cp = ch.codePointAt(0);
    const ok =
      (cp >= 0x0600 && cp <= 0x06ff) || // Arabic
      (cp >= 0x08a0 && cp <= 0x08ff) || // Arabic Extended-A
      cp === 0x20 || cp === 0x200c || cp === 0x200d;
    if (!ok) bad.push({ char: ch, codePoint: 'U+' + cp.toString(16).toUpperCase().padStart(4, '0') });
  }
  return bad;
}

/** Tanzil "AA" = ʿayn transliteration convention → readable form. */
export function prettyTransliteration(s) {
  return (s ?? '')
    .replace(/AA/g, 'ʿ')
    .replace(/\s+/g, ' ')
    .trim();
}

const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
export function arabicNumber(n) {
  return String(n).replace(/\d/g, (d) => AR_DIGITS[+d]);
}
