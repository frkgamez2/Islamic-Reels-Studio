// Islamic Accuracy Engine.
// Every piece of content is a typed block. Quran blocks are verified against the
// cross-verified reference DB; Hadith must come from the human-verified library;
// scholarly/historical claims always need review; original reflections must never
// be attributed to Allah, the Quran, the Prophet ﷺ or scholars.
import { getRef } from './db.js';
import { verifyQuote, getAyahs } from './quran.js';
import { hasArabic } from './arabic.js';

export const BLOCK_TYPES = ['quran', 'hadith', 'dua', 'scholarly', 'history', 'reflection', 'hook', 'cta'];

const ATTRIBUTION_PATTERNS = [
  [/\b(allah|god)\s+(says|said|tells us|promises|has promised|swears)\b/i, 'attributes words to Allah'],
  [/\b(the\s+)?(qur'?an|quran)\s+(says|said|tells|states)\b/i, 'attributes words to the Quran'],
  [/\b(prophet|messenger|rasul|rasulullah|muhammad)\b[^.]{0,40}\b(said|says|taught|told)\b/i, 'attributes words to the Prophet ﷺ'],
  [/\bnarrated\b|\breported by\b|\b(sahih|bukhari|muslim|tirmidhi|abu dawud|nasa'?i|ibn majah)\b/i, 'contains a hadith citation'],
  [/\b(imam|shaykh|sheikh|scholar|ibn\s+\w+)\b[^.]{0,40}\b(said|says|wrote)\b/i, 'attributes words to a scholar'],
  [/[ﷺ]|\(saw\)|\bpbuh\b/i, 'references the Prophet ﷺ'],
];
const RULING_PATTERNS = [/\b(is|are)\s+(haram|halal|fard|obligatory|forbidden|wajib|makruh|sunnah|bid'?ah|shirk|kufr)\b/i, /\bfatwa\b/i, /\bit is (not )?permissible\b/i];
const MANIPULATION_PATTERNS = [
  [/\bshare\b[^.]{0,30}\b(or|else)\b/i, 'share-or-else pressure'],
  [/\b(if you|don'?t)\s+(skip|scroll|ignore)\b/i, 'guilt pressure to keep watching'],
  [/\b(guarantee[ds]?|100%|will definitely|instantly)\b/i, 'false promise / certainty'],
  [/\b(9\d%|most people) (of people )?(will|won'?t|can'?t)\b/i, 'clickbait statistic'],
  [/\b(hell(fire)?|punish(ed|ment)?)\b[^.]{0,40}\b(if you|unless you)\b/i, 'fear-based threat'],
  [/\bsecret\b[^.]{0,20}\b(dua|verse|surah)\b/i, 'clickbait "secret" framing'],
  [/\bmiracle cure\b|\bget rich\b/i, 'misleading promise'],
];

// Viral formats from the reference research (creator-intelligence TECHNIQUES 1.1, 1.2) that are not
// acceptable when the subject is worship or scripture.
const SCRIPTURE = String.raw`(qur'?an|quran|verse|ayah|ayat|surah|hadith|dua|du'a|salah|prayer)`;
const REFERENCE_FORMAT_PATTERNS = [
  [new RegExp(String.raw`\b(fact|real|true|legit)\s+or\s+(hype|fake|myth|false|cap)\b[^.]{0,60}\b${SCRIPTURE}`, 'i'), 'fail', 'a "fact or hype" verdict on scripture or worship'],
  [new RegExp(String.raw`\b${SCRIPTURE}\b[^.]{0,60}\b(fact|real|true|legit)\s+or\s+(hype|fake|myth|false|cap)\b`, 'i'), 'fail', 'a "fact or hype" verdict on scripture or worship'],
  [/\bstop scrolling\b|\bdon'?t scroll\b/i, 'fail', 'scroll-stopping pressure'],
  [/\b(don'?t|never)\s+(pray|recite|read|listen to|make dua|make du'a|fast)\b[^.]{0,50}\bunless\b/i, 'review', 'a "don\'t … unless …" warning about worship, which reads as a ruling'],
  [/\byou(?:'re| are)\s+(?:praying|reciting|reading|doing)\b[^.]{0,30}\bwrong\b/i, 'review', 'telling the viewer their worship is wrong, which reads as a ruling'],
];

/** Narration may not carry the words of Allah, the Quran or a Prophet: those need a verified Quran or Hadith part. */
function checkNarration(text) {
  const issues = ATTRIBUTION_PATTERNS.slice(0, 3).filter(([re]) => re.test(text))
    .map(([, what]) => ({ level: 'fail', code: 'attribution', text: `Narration ${what}. Move those words into a verified Quran or Hadith part.` }));
  if (hasArabic(text.replace(/\uFDFA/g, ''))) issues.push({ level: 'fail', code: 'arabic-in-original', text: 'Arabic text must come from a verified Quran part.' });
  return issues;
}

/** Check original writing (hooks, reflections, captions). */
export function checkOriginalText(text, { kind = 'reflection' } = {}) {
  const issues = [];
  for (const [re, what] of ATTRIBUTION_PATTERNS)
    if (re.test(text)) issues.push({ level: 'fail', code: 'attribution', text: `Original ${kind} ${what}. Original writing must not be attributed to Allah, the Quran, the Prophet ﷺ or scholars — move the quotation into a verified Quran/Hadith block.` });
  for (const re of RULING_PATTERNS)
    if (re.test(text)) issues.push({ level: 'review', code: 'ruling', text: `Original ${kind} appears to state a religious ruling. Rulings must come from qualified scholars with sources — reviewer must confirm or remove.` });
  for (const [re, what] of MANIPULATION_PATTERNS)
    if (re.test(text)) issues.push({ level: 'fail', code: 'manipulation', text: `Original ${kind} uses ${what}. Avoid fear-based or misleading framing.` });
  for (const [re, level, what] of REFERENCE_FORMAT_PATTERNS)
    if (re.test(text)) issues.push({ level, code: 'format', text: `Original ${kind} uses ${what}. Keep hooks reflective and respectful.` });
  if (/["“][^"”]{12,}["”]/.test(text)) issues.push({ level: 'review', code: 'quotation', text: `Original ${kind} contains a quotation — confirm it is not presented as scripture or a saying of the Prophet ﷺ.` });
  if (hasArabic(text)) issues.push({ level: 'review', code: 'arabic-in-original', text: 'Arabic inside original writing — Quran/dua Arabic must come from a verified block.' });
  return issues;
}

export function getHadith(id) {
  return getRef().prepare('SELECT * FROM hadith WHERE id = ?').get(id);
}

export function listHadith({ q, limit = 50 } = {}) {
  const rows = q
    ? getRef().prepare('SELECT * FROM hadith WHERE english LIKE ? OR arabic LIKE ? OR narrator LIKE ? LIMIT ?').all(`%${q}%`, `%${q}%`, `%${q}%`, limit)
    : getRef().prepare('SELECT * FROM hadith LIMIT ?').all(limit);
  return rows;
}

export function listAdhkar({ collection, q, limit = 100 } = {}) {
  const where = [], args = [];
  if (collection) where.push('collection = ?'), args.push(collection);
  if (q) where.push('(english LIKE ? OR arabic LIKE ? OR section LIKE ?)'), args.push(`%${q}%`, `%${q}%`, `%${q}%`);
  return getRef().prepare(`SELECT * FROM adhkar ${where.length ? 'WHERE ' + where.join(' AND ') : ''} LIMIT ?`).all(...args, limit);
}

/**
 * Hadith verification status is held in the app DB (owner's review), overlaying the
 * read-only reference import. A hadith is publishable only after a human records the
 * collection, number, grading and the source used to verify it.
 */
export function hadithStatus(db, id) {
  const r = db.prepare("SELECT value FROM settings WHERE key = ?").get(`hadith_review:${id}`);
  return r ? JSON.parse(r.value) : null;
}

/** Check one content block. Returns { type, status: 'pass'|'review'|'fail', issues, resolved } */
export function checkBlock(block, { appDb } = {}) {
  const issues = [];
  const out = { type: block.type, issues };
  switch (block.type) {
    case 'quran': {
      try {
        const ayahs = getAyahs(block.surah, block.from, block.to ?? block.from, { translation: block.edition || 'en.sahih', transliteration: false });
        if (!ayahs.every((a) => a.crossVerified)) issues.push({ level: 'fail', code: 'unverified-text', text: 'Reference text failed cross-verification.' });
        if (block.arabic) {
          const v = verifyQuote(block.surah, block.from, block.to ?? block.from, block.arabic);
          if (!v.ok) issues.push({ level: 'fail', code: 'arabic-mismatch', text: v.reason });
        }
        if (block.translation) {
          const expected = ayahs.map((a) => a.translation).join(' ');
          if (block.translation.trim() !== expected.trim())
            issues.push({ level: 'fail', code: 'translation-mismatch', text: `Translation does not match ${block.edition || 'en.sahih'} for ${block.surah}:${block.from}${block.to ? '-' + block.to : ''}.` });
        }
        out.resolved = ayahs.map((a) => ({ key: a.key, text: a.text, translation: a.translation }));
      } catch (e) {
        issues.push({ level: 'fail', code: 'bad-reference', text: e.message });
      }
      break;
    }
    case 'hadith': {
      if (!block.hadithId) {
        issues.push({ level: 'fail', code: 'unsourced-hadith', text: 'Hadith text is not linked to the hadith library. Never publish a hadith that is not verified from a primary collection.' });
        break;
      }
      const h = getHadith(block.hadithId);
      if (!h) {
        issues.push({ level: 'fail', code: 'unknown-hadith', text: `Hadith ${block.hadithId} is not in the library.` });
        break;
      }
      const review = appDb ? hadithStatus(appDb, h.id) : null;
      if (!review || review.status !== 'verified')
        issues.push({ level: 'fail', code: 'hadith-unverified', text: 'Blocked: hadith collection reference, grading and source must be verified by a reviewer before publishing.' });
      else if (!review.collection || !review.number || !review.grade || !review.source)
        issues.push({ level: 'fail', code: 'hadith-incomplete', text: 'Verified hadith must record collection, number, grading and verification source.' });
      out.resolved = { ...h, review };
      break;
    }
    case 'dua': {
      if (block.quran) {
        const r = checkBlock({ type: 'quran', ...block.quran }, { appDb });
        issues.push(...r.issues);
        out.resolved = r.resolved;
      } else if (block.adhkarId) {
        const d = getRef().prepare('SELECT * FROM adhkar WHERE id=?').get(block.adhkarId);
        if (!d) issues.push({ level: 'fail', code: 'unknown-dua', text: 'Dua not found in library.' });
        else {
          const review = appDb ? hadithStatus(appDb, `adhkar:${d.id}`) : null;
          if (!review || review.status !== 'verified')
            issues.push({ level: 'fail', code: 'dua-unverified', text: 'Blocked: dua wording, transliteration, source and grading must be verified by a reviewer.' });
          out.resolved = { ...d, review };
        }
      } else issues.push({ level: 'fail', code: 'unsourced-dua', text: 'Dua must come from the Quran or the verified adhkar library.' });
      break;
    }
    case 'scholarly':
      if (!block.attribution || !block.source) issues.push({ level: 'fail', code: 'unsourced-scholarly', text: 'Scholarly explanation needs the scholar/work and a checkable source.' });
      else issues.push({ level: 'review', code: 'scholarly-review', text: 'Scholarly quotations must be checked against the cited work by a reviewer.' });
      break;
    case 'history':
      if (!block.sources?.length) issues.push({ level: 'fail', code: 'unsourced-history', text: 'Historical account needs reliable references.' });
      if (block.disputed && !block.disputedNoted) issues.push({ level: 'fail', code: 'disputed', text: 'Disputed account must be presented with its uncertainty.' });
      if (block.depictsProphet) issues.push({ level: 'fail', code: 'depiction', text: 'Prophets must never be depicted.' });
      issues.push(...checkNarration(block.text || ''));
      issues.push({ level: 'review', code: 'history-review', text: 'Historical narration requires reviewer confirmation.' });
      break;
    case 'reflection':
    case 'hook':
    case 'cta':
      issues.push(...checkOriginalText(block.text || '', { kind: block.type }));
      break;
    default:
      issues.push({ level: 'fail', code: 'unknown-block', text: `Unknown content type "${block.type}".` });
  }
  out.status = issues.some((i) => i.level === 'fail') ? 'fail' : issues.some((i) => i.level === 'review') ? 'review' : 'pass';
  return out;
}

export function checkContent(blocks, opts) {
  const results = blocks.map((b) => checkBlock(b, opts));
  const status = results.some((r) => r.status === 'fail') ? 'fail' : results.some((r) => r.status === 'review') ? 'review' : 'pass';
  return { status, results };
}
