// Builds data/reference.sqlite — the read-only, verified religious reference DB.
//
// Quran text:   Tanzil Uthmani (via @faha1999/al-quran-database, alquran.cloud export)
// Cross-check:  independent Tanzil DB shipped in the `quran` npm package (qzaidi)
//               → every verse must match after normalising optional presentation
//                 marks, otherwise the build FAILS.
// Translations: Saheeh International (en.sahih), Abdullah Yusuf Ali (en.yusufali)
// Translit.:    Tanzil en.transliteration (via quran-cloud)
// Adhkar/Hadith datasets are imported as UNVERIFIED and require human review.

import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { coreForm, nfc, tokenizeAyah, skeleton, prettyTransliteration } from '../server/lib/arabic.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const nm = (p) => path.join(root, 'node_modules', p);
const require = createRequire(import.meta.url);
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const pkgVersion = (name) => JSON.parse(readFileSync(nm(`${name}/package.json`), 'utf8')).version;

const out = path.join(root, 'data', 'reference.sqlite');
mkdirSync(path.dirname(out), { recursive: true });
if (existsSync(out)) rmSync(out);
const db = new DatabaseSync(out);

db.exec(`
CREATE TABLE provenance (dataset TEXT PRIMARY KEY, package TEXT, version TEXT, license TEXT, file_sha256 TEXT, notes TEXT);
CREATE TABLE surahs (number INTEGER PRIMARY KEY, name_ar TEXT, name_en TEXT, name_translation TEXT, revelation TEXT, ayah_count INTEGER);
CREATE TABLE ayahs (surah INTEGER, ayah INTEGER, global_id INTEGER, text TEXT, text_core TEXT, text_skeleton TEXT,
  word_count INTEGER, page INTEGER, juz INTEGER, sajda INTEGER, cross_verified INTEGER, PRIMARY KEY (surah, ayah));
CREATE TABLE words (surah INTEGER, ayah INTEGER, idx INTEGER, text TEXT, pause TEXT, PRIMARY KEY (surah, ayah, idx));
CREATE TABLE translations (edition TEXT, surah INTEGER, ayah INTEGER, text TEXT, PRIMARY KEY (edition, surah, ayah));
CREATE TABLE editions (id TEXT PRIMARY KEY, name TEXT, translator TEXT, kind TEXT, license_note TEXT, commercial_use TEXT);
CREATE TABLE adhkar (id TEXT PRIMARY KEY, collection TEXT, section TEXT, arabic TEXT, transliteration TEXT, english TEXT,
  source_text TEXT, verification_status TEXT, notes TEXT);
CREATE TABLE hadith (id TEXT PRIMARY KEY, collection TEXT, number TEXT, narrator TEXT, arabic TEXT, english TEXT,
  grade TEXT, grade_source TEXT, verification_status TEXT, verification_source TEXT, notes TEXT);
CREATE VIRTUAL TABLE ayah_fts USING fts5(surah UNINDEXED, ayah UNINDEXED, skeleton, english);
`);

// ---------------------------------------------------------------- Quran text
const faDir = nm('@faha1999/al-quran-database/src/data');
const ayahsMeta = JSON.parse(readFileSync(path.join(faDir, 'ayahs.json'), 'utf8'));
const uthmani = JSON.parse(readFileSync(path.join(faDir, 'ayah-editions/quran-uthmani.json'), 'utf8'));
const sahih = JSON.parse(readFileSync(path.join(faDir, 'ayah-editions/en.sahih.json'), 'utf8'));
const yusuf = JSON.parse(readFileSync(path.join(faDir, 'ayah-editions/en.yusufali.json'), 'utf8'));
const surahsMeta = JSON.parse(readFileSync(path.join(faDir, 'surahs.json'), 'utf8'));
const translit = JSON.parse(readFileSync(nm('quran-cloud/dist/quran_transliteration.json'), 'utf8'));

// independent cross-check source
const qz = new DatabaseSync(nm('quran/data/qurandb'), { readOnly: true });
const qzText = new Map(qz.prepare('SELECT chapter, verse, ar FROM ar').all().map((r) => [`${r.chapter}:${r.verse}`, r.ar]));
const BASMALA_PREFIX = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ';

if (ayahsMeta.length !== 6236 || uthmani.length !== 6236) throw new Error('Quran dataset must contain exactly 6236 ayahs');

const byId = (arr) => new Map(arr.map((x) => [x.ayah_id, x.data]));
const uth = byId(uthmani), sah = byId(sahih), yus = byId(yusuf);

const insSurah = db.prepare('INSERT INTO surahs VALUES (?,?,?,?,?,?)');
const counts = {};
for (const a of ayahsMeta) counts[a.surah_id] = (counts[a.surah_id] || 0) + 1;
for (const s of surahsMeta) {
  const tl = translit[s.number - 1];
  insSurah.run(s.number, nfc(s.name_ar), tl?.transliteration ?? s.name_en, tl?.translation ?? s.name_en_translation, s.type, counts[s.number]);
}

const insAyah = db.prepare('INSERT INTO ayahs VALUES (?,?,?,?,?,?,?,?,?,?,?)');
const insWord = db.prepare('INSERT INTO words VALUES (?,?,?,?,?)');
const insTr = db.prepare('INSERT INTO translations VALUES (?,?,?,?)');
const insFts = db.prepare('INSERT INTO ayah_fts VALUES (?,?,?,?)');
let mismatches = 0, words = 0;
db.exec('BEGIN');
for (const a of ayahsMeta) {
  const s = a.surah_id, v = a.number_in_surah;
  const text = nfc(uth.get(a.id));
  let other = qzText.get(`${s}:${v}`);
  if (v === 1 && s !== 1 && s !== 9 && other.startsWith(BASMALA_PREFIX)) other = other.slice(BASMALA_PREFIX.length);
  const verified = coreForm(text) === coreForm(other);
  if (!verified) mismatches++;
  const toks = tokenizeAyah(text);
  words += toks.length;
  insAyah.run(s, v, a.id, text, coreForm(text), skeleton(text), toks.length, a.page, a.juz_id, a.sajda ? 1 : 0, verified ? 1 : 0);
  for (const w of toks) insWord.run(s, v, w.index, w.text, w.pause);
  insTr.run('en.sahih', s, v, sah.get(a.id));
  insTr.run('en.yusufali', s, v, yus.get(a.id));
  const tl = translit[s - 1]?.verses?.[v - 1]?.transliteration;
  if (tl) insTr.run('en.transliteration', s, v, prettyTransliteration(tl));
  insFts.run(s, v, skeleton(text), sah.get(a.id));
}
db.exec('COMMIT');
if (mismatches) throw new Error(`Cross-verification failed for ${mismatches} ayahs — refusing to build reference DB`);

db.prepare('INSERT INTO editions VALUES (?,?,?,?,?,?)').run('en.sahih', 'Saheeh International', 'Saheeh International (Umm Muhammad et al.)', 'translation',
  'Copyright Dar Abul-Qasim / Al-Muntada Al-Islami. Widely licensed for free non-commercial display. Confirm commercial terms before monetized use.', 'verify');
db.prepare('INSERT INTO editions VALUES (?,?,?,?,?,?)').run('en.yusufali', 'The Holy Qur\'an (Yusuf Ali, 1934 text)', 'Abdullah Yusuf Ali (d. 1953)', 'translation',
  'Original 1934–38 text; author died 1953, public domain in Canada (life+50, pre-2022 term). Later revised editions are NOT public domain.', 'public_domain_ca');
db.prepare('INSERT INTO editions VALUES (?,?,?,?,?,?)').run('en.transliteration', 'Tanzil English transliteration', 'Tanzil Project', 'transliteration',
  'Tanzil.net: free to use with attribution and link to tanzil.net; text must not be modified.', 'attribution');

// ---------------------------------------------------------------- Adhkar & Hadith (UNVERIFIED imports)
const kz = (n) => JSON.parse(readFileSync(nm(`@kazishariar/${n}/data.json`), 'utf8')).data;
const insDh = db.prepare('INSERT INTO adhkar VALUES (?,?,?,?,?,?,?,?,?)');
for (const d of kz('morning-evening-adhkar-data'))
  insDh.run(d.id, 'Morning & Evening Adhkar', null, nfc(d.arabic), d.transliteration, d.english, d.source ?? null, 'unverified',
    'Imported dataset. Transliteration is machine-generated. Wording, source and grading must be checked by a human reviewer before publishing.');
for (const d of kz('hisnul-muslim-data'))
  insDh.run(d.id, 'Hisn al-Muslim', d.section ?? null, nfc(d.arabic), d.transliteration, d.english ?? null, null, 'unverified',
    'Imported dataset. Transliteration is machine-generated. Verify against a printed Hisn al-Muslim edition before publishing.');
const insH = db.prepare('INSERT INTO hadith VALUES (?,?,?,?,?,?,?,?,?,?,?)');
for (const h of kz('nawawi-40-hadith-data'))
  insH.run(h.id, 'Al-Arba\'in an-Nawawiyyah', h.id.replace('nawawi_', ''), h.narrator ?? null, nfc(h.arabic), h.english, null, null, 'unverified', null,
    'Original collection reference (e.g. Bukhari/Muslim number) and grading must be confirmed by a reviewer (e.g. on sunnah.com) before publishing.');

// ---------------------------------------------------------------- provenance
const prov = db.prepare('INSERT INTO provenance VALUES (?,?,?,?,?,?)');
prov.run('quran-uthmani', '@faha1999/al-quran-database', pkgVersion('@faha1999/al-quran-database'), 'Tanzil text: CC BY 3.0 (verbatim, attribution)',
  sha(path.join(faDir, 'ayah-editions/quran-uthmani.json')), `Cross-verified against independent Tanzil DB (npm 'quran' ${pkgVersion('quran')}): 6236/6236 ayahs, ${words} words match.`);
prov.run('en.sahih', '@faha1999/al-quran-database', pkgVersion('@faha1999/al-quran-database'), 'See editions table', sha(path.join(faDir, 'ayah-editions/en.sahih.json')), 'alquran.cloud export');
prov.run('en.yusufali', '@faha1999/al-quran-database', pkgVersion('@faha1999/al-quran-database'), 'Public domain in Canada (original text)', sha(path.join(faDir, 'ayah-editions/en.yusufali.json')), 'alquran.cloud export');
prov.run('en.transliteration', 'quran-cloud', pkgVersion('quran-cloud'), 'Tanzil (attribution)', sha(nm('quran-cloud/dist/quran_transliteration.json')), 'AA→ʿ display conversion applied');
prov.run('adhkar', '@kazishariar/*-data', pkgVersion('@kazishariar/hisnul-muslim-data'), 'CC BY 4.0', null, 'UNVERIFIED — human review required');
prov.run('hadith-nawawi40', '@kazishariar/nawawi-40-hadith-data', pkgVersion('@kazishariar/nawawi-40-hadith-data'), 'CC BY 4.0', null, 'UNVERIFIED — human review required');

db.exec('VACUUM');
db.close();
console.log(`reference.sqlite built: 114 surahs, 6236 ayahs, ${words} words, cross-verified 6236/6236.`);
void require;
