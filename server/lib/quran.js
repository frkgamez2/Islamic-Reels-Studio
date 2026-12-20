// Read-only access to the verified Quran reference DB.
import { getRef } from './db.js';
import { skeleton, coreForm, tokenizeAyah, nfc, arabicNumber } from './arabic.js';
import { httpError } from './auth.js';

export const BASMALA = { surah: 1, ayah: 1 }; // the Basmala text is taken from 1:1, never typed by hand

export function listSurahs() {
  return getRef().prepare('SELECT * FROM surahs ORDER BY number').all();
}

export function getSurah(n) {
  const s = getRef().prepare('SELECT * FROM surahs WHERE number = ?').get(Number(n));
  if (!s) throw httpError(404, `Surah ${n} does not exist`);
  return s;
}

export function validateRange(surah, from, to) {
  const s = getSurah(surah);
  from = Number(from);
  to = Number(to ?? from);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from || to > s.ayah_count)
    throw httpError(400, `Invalid ayah range ${surah}:${from}-${to} (Surah ${s.name_en} has ${s.ayah_count} ayahs)`);
  return { surah: s, from, to };
}

export function getAyahs(surah, from, to, { translation = 'en.sahih', transliteration = true } = {}) {
  const r = validateRange(surah, from, to);
  const ref = getRef();
  const rows = ref.prepare('SELECT * FROM ayahs WHERE surah = ? AND ayah BETWEEN ? AND ? ORDER BY ayah').all(r.surah.number, r.from, r.to);
  const tr = ref.prepare('SELECT text FROM translations WHERE edition = ? AND surah = ? AND ayah = ?');
  const words = ref.prepare('SELECT idx, text, pause FROM words WHERE surah = ? AND ayah = ? ORDER BY idx');
  return rows.map((a) => {
    let ws = words.all(a.surah, a.ayah).map((w) => ({ index: w.idx, text: w.text, pause: w.pause }));
    let text = a.text;
    const stripped = leadingBasmalaWords(a.surah, a.ayah, ws);
    if (stripped) {
      ws = ws.slice(stripped).map((w, i) => ({ ...w, index: i }));
      text = ws.map((w) => w.text + (w.pause ? ' ' + w.pause : '')).join(' ');
    }
    return {
    surah: a.surah,
    ayah: a.ayah,
    key: `${a.surah}:${a.ayah}`,
    text,
    basmalaRemoved: !!stripped,
    words: ws,
    translation: tr.get(translation, a.surah, a.ayah)?.text ?? null,
    translationEdition: translation,
    transliteration: transliteration ? tr.get('en.transliteration', a.surah, a.ayah)?.text ?? null : null,
    page: a.page,
    juz: a.juz,
    sajda: !!a.sajda,
    crossVerified: !!a.cross_verified,
    ayahNumberAr: arabicNumber(a.ayah),
    };
  });
}

// The bundled Uthmani export (alquran.cloud format) prefixes the Basmala to ayah 1 of every surah except
// Al-Fatiha (where it IS ayah 1) and At-Tawbah (which has none). The Basmala is not part of those ayat:
// the translation and transliteration of e.g. 94:1 do not contain it, and the recitation of ayah 1 does
// not either. Return how many leading words to drop (0 when the ayah does not start with it).
const BASMALA_SKELETON = ['بسم', 'الله', 'الرحمن', 'الرحيم'];
const basmalaSkel = (w) => w.normalize('NFC').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '').replace(/[ٱأإآ]/g, 'ا');
export function leadingBasmalaWords(surah, ayah, ws) {
  if (ayah !== 1 || surah === 1 || surah === 9 || ws.length <= 4) return 0;
  return BASMALA_SKELETON.every((b, i) => basmalaSkel(ws[i].text) === b) ? 4 : 0;
}

export function getBasmala(opts) {
  const [b] = getAyahs(1, 1, 1, opts);
  return { ...b, isBasmala: true };
}

export function getEdition(id) {
  return getRef().prepare('SELECT * FROM editions WHERE id = ?').get(id);
}

export function listEditions() {
  return getRef().prepare('SELECT * FROM editions').all();
}

/** Search by Arabic (diacritic-insensitive) or English words. */
export function search(q, limit = 30) {
  q = String(q || '').trim();
  if (!q) return [];
  const ref = getRef();
  const ref1 = q.match(/^(\d{1,3})\s*[:.]\s*(\d{1,3})$/);
  if (ref1) {
    try {
      return getAyahs(+ref1[1], +ref1[2], +ref1[2]);
    } catch {
      return [];
    }
  }
  const isAr = /[؀-ۿ]/.test(q);
  const terms = (isAr ? skeleton(q) : q.toLowerCase())
    .split(/\s+/).filter(Boolean).map((t) => `"${t.replace(/"/g, '')}"`).join(' ');
  if (!terms) return [];
  const col = isAr ? 'skeleton' : 'english';
  const hits = ref.prepare(`SELECT surah, ayah FROM ayah_fts WHERE ${col} MATCH ? LIMIT ?`).all(terms, limit);
  return hits.map((h) => getAyahs(h.surah, h.ayah, h.ayah)[0]);
}

/**
 * Verify that a piece of Arabic text is an exact Quran quotation of the given reference.
 * Returns { ok, reason, expected } — used by the accuracy engine and QC.
 */
export function verifyQuote(surah, from, to, arabic) {
  let ayahs;
  try {
    ayahs = getAyahs(surah, from, to, { transliteration: false });
  } catch (e) {
    return { ok: false, reason: e.message };
  }
  const expected = ayahs.map((a) => coreForm(a.text)).join(' ');
  const got = coreForm(nfc(arabic).replace(/[۝﴾﴿()]|[٠-٩]+/gu, ' '));
  if (got === expected) return { ok: true, expected };
  const ew = expected.split(' '), gw = got.split(' ');
  const firstDiff = ew.findIndex((w, i) => w !== gw[i]);
  return { ok: false, reason: `Arabic differs from verified text at word ${firstDiff + 1} ("${gw[firstDiff] ?? '∅'}" vs "${ew[firstDiff]}")`, expected };
}

export function ayahWords(surah, ayah) {
  return tokenizeAyah(getAyahs(surah, ayah, ayah, { transliteration: false })[0].text);
}

/**
 * Is this passage a "complete, meaningful" selection? We cannot judge meaning
 * automatically, so we apply conservative structural rules and flag the rest for review.
 */
export function passageAdvice(surah, from, to) {
  const { surah: s } = validateRange(surah, from, to);
  const notes = [];
  if (from === 1 && to === s.ayah_count) notes.push({ level: 'ok', text: 'Complete surah.' });
  else notes.push({ level: 'review', text: 'Partial surah: a reviewer must confirm the excerpt does not change the meaning (context before/after).' });
  const ayahs = getAyahs(surah, from, to, { transliteration: false });
  const last = ayahs[ayahs.length - 1];
  if (/[,;:\-—]\s*$/.test(last.translation || '')) notes.push({ level: 'warn', text: `Translation of ${last.key} ends mid-sentence — the thought likely continues in the next ayah.` });
  if (ayahs.some((a) => a.sajda)) notes.push({ level: 'info', text: 'Passage contains an ayah of prostration (sajdah).' });
  return notes;
}
