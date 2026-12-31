import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { assertStudioSpec, STUDIO_FORMATS } from '../server/lib/studio/formats.js';
import { MUSIC, musicFile } from '../server/lib/studio/music.js';
import { FOOTAGE, assertFootage } from '../server/lib/studio/footage.js';
import { effect, mixStudio } from '../server/lib/studio/mix.js';
import { hadithPanel, phrases, planStudio, versePanel } from '../server/lib/studio/plan.js';
import { alignWords } from '../server/lib/studio/transcribe.js';
import { applyPlan, checkUntouched, mapTime, pausePlan } from '../server/lib/studio/sheikh.js';
import { getAyahs } from '../server/lib/quran.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../content/studio/${f}`, import.meta.url)));
const shot = { world: 'lake', time: 'dawn', cam: { from: [0, 1, 1], look: [0, 1, 0] } };
const rights = { status: 'authorised', evidence: 'Written permission' };

test('five formats, each with its own editing, words, sound and look', () => {
  assert.deepEqual(Object.keys(STUDIO_FORMATS), ['reminder', 'sheikh', 'story', 'motivation', 'recitation']);
  const made = ['reminder', 'sheikh', 'story', 'motivation'].map((k) => STUDIO_FORMATS[k]);
  assert.equal(new Set(made.map((f) => f.look)).size, 4); assert.equal(new Set(made.map((f) => f.edit.soft)).size, 4);
});

test('every reel in content/studio passes the studio rules', () => { for (const f of readdirSync(new URL('../content/studio/', import.meta.url)).filter((x) => x.endsWith('.json'))) assert.ok(assertStudioSpec(load(f)), f); });

test('music is never allowed with recitation, and only listed free tracks can be used', () => {
  assert.throws(() => assertStudioSpec({ format: 'recitation', music: { track: 'Nostalgic_Piano' } }), /never played under Quran/);
  assert.throws(() => assertStudioSpec({ format: 'reminder', recitation: { reciter: 'x' }, music: { track: 'Nostalgic_Piano' } }), /never played under Quran/);
  assert.throws(() => assertStudioSpec({ format: 'reminder', music: { track: 'A_Famous_Song' } }), /unlicensed/);
  const sources = readFileSync(new URL('../assets/music/SOURCES.md', import.meta.url), 'utf8');
  for (const id of Object.keys(MUSIC)) { assert.ok(existsSync(musicFile(id)), id); assert.ok(sources.includes(`| ${id} | ${MUSIC[id].artist}`), id); }
});

test('a talk needs a name, a source and evidence of permission, and a Sheikh\'s voice is never generated', () => {
  const r = { file: 'a.wav', speaker: 'Name', source: 'Talk', rights };
  assert.ok(assertStudioSpec({ format: 'sheikh', recording: r }));
  assert.throws(() => assertStudioSpec({ format: 'sheikh', recording: { ...r, rights: { status: 'found online' } } }), /permission/);
  assert.throws(() => assertStudioSpec({ format: 'sheikh', recording: { ...r, speaker: '' } }), /name/);
  assert.throws(() => assertStudioSpec({ format: 'sheikh', recording: { ...r, voice: 'ai' } }), /never generated/);
});

test('revered people are never characters; historical stories need sources; Quran text only from the database', () => {
  for (const name of ['Prophet Musa', 'Umar', 'Bilal', 'Angel Jibril', 'Aisha', 'Yunus']) assert.throws(() => assertStudioSpec({ format: 'story', kind: 'fiction', cast: { a: { name } } }), /never depicted/, name);
  assert.throws(() => assertStudioSpec({ format: 'story' }), /fiction or history/); assert.throws(() => assertStudioSpec({ format: 'story', kind: 'history' }), /sources/);
  assert.throws(() => assertStudioSpec({ format: 'reminder', parts: [{ verse: { surah: 1, from: 1, translation: 'mine' } }] }), /verified database/);
});

test('verse panels carry the verified text, translation and reference', () => {
  const v = versePanel({ surah: 94, from: 5, to: 6 }), a = getAyahs(94, 5, 6);
  for (const x of a) { assert.ok(v.arabic.includes(x.text)); assert.ok(v.translation.includes(x.translation)); }
  assert.match(v.ref, /94:5–6/);
});

test('music is silent for as long as Quran text is on screen', () => {
  const p = planStudio(load('with-hardship.json')), [a, b] = p.silent[0], sr = 8000, tone = (n) => Float32Array.from({ length: n }, (_, i) => 0.3 * Math.sin(i / 5));
  const [L] = mixStudio({ seconds: p.seconds, sr, sound: { musicOnlyDb: -16 }, silent: p.silent, music: p.music.map((m) => ({ ...m, pcm: [tone(sr * 30), tone(sr * 30)] })) });
  const peak = (x, y) => L.slice(x * sr, y * sr).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  assert.ok(peak(a - 4, a - 2) > 0.02); assert.ok(peak(a + 0.3, b - 0.05) < peak(a - 4, a - 2) * 0.03, 'music left under the verse');
});

test('music steps back while somebody speaks', () => {
  const sr = 8000, sine = (n, f, g) => Float32Array.from({ length: n }, (_, i) => g * Math.sin(2 * Math.PI * f * i / sr)), voice = [{ at: 2, pcm: sine(2 * sr, 300, 0.0001).map((v, i) => (i % 2 ? 0.05 : -0.05)) }];
  const mix = (withVoice) => mixStudio({ seconds: 8, sr, sound: { underSpeechDb: -20, inGapsDb: -8 }, silent: [], voice, music: withVoice ? [{ at: 0, until: 8, pcm: [sine(8 * sr, 200, 0.3), sine(8 * sr, 200, 0.3)] }] : [] })[0];
  const a = mix(true), b = mix(false), level = (x, y) => { let s = 0; for (let i = x * sr; i < y * sr; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s / ((y - x) * sr)); };
  assert.ok(20 * Math.log10(level(2.8, 3.8) / level(6, 7)) < -9);
});

test('pause editing shortens silence only: no spoken moment is lost, moved or repeated', () => {
  const sr = 8000, x = new Float32Array(sr * 10); for (const [a, b] of [[0.8, 2], [3.6, 5], [5.3, 6], [8.5, 9.2]]) for (let i = a * sr; i < b * sr; i++) x[i] = 0.3 * Math.sin(i / 3);
  for (let i = 0; i < x.length; i++) x[i] += 0.001 * Math.sin(i * 1.7);
  const plan = pausePlan(x, sr), y = applyPlan(x, sr, plan), energy = (z) => z.reduce((s, v) => s + (Math.abs(v) > 0.01 ? v * v : 0), 0);
  assert.deepEqual(checkUntouched(x, sr, plan), { ok: true, order: true, spokenFramesRemoved: 0 }); assert.ok(plan.removed > 3); assert.ok(Math.abs(energy(y) / energy(x) - 1) < 0.001);
  assert.ok(Math.abs(mapTime(plan, 5.3) - mapTime(plan, 5) - 0.3) < 1e-6, 'a short pause is left alone'); assert.ok(mapTime(plan, 3.6) - mapTime(plan, 2) < 0.45);
  assert.equal(checkUntouched(x, sr, { ...plan, spans: [{ from: 1.5, to: 10 }] }).ok, false, 'cutting into speech is caught');
});

test('subtitles keep the script\'s words and the heard timing', () => {
  const heard = [['Every', 0], ['nite,', 0.4], ['somebody', 0.9], ['lit', 1.5], ['lamp', 2]].map(([text, start]) => ({ text, start, end: start + 0.3 })), { words, matched } = alignWords('Every night, somebody lit the lamp', heard);
  assert.equal(words.map((w) => w.text).join(' '), 'Every night, somebody lit the lamp'); assert.equal(words[5].start, 2); assert.ok(words[4].start >= 1.8 && words[4].end <= 2.01); assert.ok(matched >= 0.8);
  const g = phrases(words, 7, 34); assert.ok(g.every((q) => q.map((w) => w.text).join(' ').length <= 34));
});

test('shots cover the film without gaps, and cuts inside a line are clean', () => {
  const { film, silent } = planStudio(load('with-hardship.json')); film.shots.reduce((t, s) => (assert.ok(Math.abs(s.start - t) < 1e-9), s.end), 0);
  const spoken = [{ words: [['One', 0], ['two', 0.8], ['three', 1.6]].map(([text, start]) => ({ text, start, end: start + 0.4 })) }], p = planStudio({ format: 'motivation', parts: [{ text: 'One two three', shots: [shot, { ...shot, at: 'two' }] }] }, spoken);
  assert.equal(p.film.shots[0].out, 'cut'); assert.equal(p.film.shots[1].in, 'cut'); assert.equal(silent.length, 1);
  assert.throws(() => planStudio({ format: 'motivation', parts: [{ text: 'One two three', shots: [shot, { ...shot, at: 'nine' }] }] }, spoken), /not in/);
});

test('every made sound is finite and audible for its whole length', () => {
  for (const kind of ['wind', 'flame', 'chime', 'hit', 'air']) { const x = effect(kind, 48000, 7); assert.ok(x.every(Number.isFinite), kind); assert.ok(Math.abs(x.reduce((m, v) => Math.max(m, Math.abs(v)), 0) - 1) < 1e-6, kind); }
});

test('reminders use human voices only: no instruments, and silence under Quran text', () => {
  const live = load('with-hardship-live.json'); assert.ok(assertStudioSpec(live));
  assert.throws(() => assertStudioSpec({ ...live, music: { track: 'Nostalgic_Piano' } }), /voices only/);
  for (const f of ['with-hardship-live.json', 'the-lamp-live.json', 'the-mountain-live.json', 'sheikh-format-live.json']) for (const m of [load(f).music].flat()) assert.equal(MUSIC[m.track].instrument, 'voices only', f);
});

test('every photograph and clip has an author, a page and a licence for use in a published reel', () => {
  for (const [id, f] of Object.entries(FOOTAGE)) { assert.ok(f.by && /^https:\/\//.test(f.page), id); assert.ok(assertFootage(id)); }
  assert.throws(() => assertFootage('found-on-google'), /no record/);
  assert.throws(() => assertStudioSpec({ format: 'story', kind: 'fiction', plates: { a: 'found-on-google' } }), /no record/);
});

test('a live reel: subtitles change with the picture, each verse has its own silence, the credits name everybody', () => {
  const spec = load('with-hardship-live.json'); let t = 0;
  const spoken = spec.parts.filter((p) => p.text).map((p) => ({ words: p.text.split(' ').map((text) => { const w = { text, start: t, end: t + 0.35 }; t += 0.4; return w; }) })), p = planStudio(spec, spoken);
  const say = p.film.text.filter((x) => x.kind.startsWith('say')).map((x) => x.words.map((w) => w.text).join(' '));
  assert.ok(say.includes('put your forehead on the ground,') && say.includes('and tell Him everything.'));
  assert.equal(p.silent.length, 2); assert.equal(p.film.text.filter((x) => x.kind === 'verse').length, 2);
  assert.match(p.credits.join(' '), /VocalSet.*CC BY 4\.0.*AI voice.*Unsplash/);
  for (const s of p.film.shots) assert.ok(p.film.plates[s.plate], s.plate);
});

test('the sound bag only offers cleared, voices-only tracks that exist', async () => {
  const { MUSIC, musicFile, pickSound, soundBag } = await import('../server/lib/studio/music.js'), { existsSync } = await import('node:fs');
  for (const s of soundBag()) { assert.match(s.link, /^https:\/\/www\.instagram\.com\//); if (!s.track) continue; assert.equal(MUSIC[s.track]?.instrument, 'voices only', s.name); assert.ok(existsSync(musicFile(s.track)), s.track); assert.match(s.link, /^https:\/\/www\.instagram\.com\//); }
  assert.equal(pickSound('sheikh', 'calm').track, 'Low_Light_Voices'); assert.equal(pickSound('quote').favourite, true); assert.throws(() => pickSound('motivation'));
});

test('hadith on screen is an exact piece of the library, with its number, and never passes as checked before a person checked it', () => {
  const ok = { id: 'nawawi_40', arabic: 'كُنْ فِي الدُّنْيَا كَأَنَّك غَرِيبٌ أَوْ عَابِرُ سَبِيلٍ', english: 'Be in this world as though you were a stranger or a wayfarer.', reference: 'Sahih al-Bukhari 6416' };
  const h = hadithPanel(ok); assert.match(h.ref, /ﷺ said\nSahih al-Bukhari 6416/); assert.equal(h.checked, false);
  assert.throws(() => hadithPanel({ ...ok, english: 'Live in this world like a traveller.' }), /exact piece/);
  assert.throws(() => hadithPanel({ ...ok, reference: '' }), /collection and number/);
  assert.throws(() => hadithPanel({ ...ok, id: 'nawawi_999' }), /not in the library/);
});

test('batch 2 plans: Quran is silent, and the speaker name is gone before the ayah', () => {
  const dir = new URL('../content/studio/batch-2/', import.meta.url);
  for (const f of readdirSync(dir)) {
    const spec = JSON.parse(readFileSync(new URL(f, dir), 'utf8')), p = planStudio(spec, spec.recording ? [{ words: [{ text: 'test', start: 0, end: 5 }] }] : null);
    for (const v of p.film.text.filter((x) => x.kind === 'verse' && x.ref.startsWith('Quran'))) {
      assert.ok(p.silent.some(([a, b]) => a <= v.start && b >= v.end), f);
      for (const n of p.film.text.filter((x) => x.kind === 'plate')) assert.ok(n.end <= v.start, f);
    }
  }
});

test('batch 3: an ayah is recited by a listed recording of exactly that ayah, alone; the other reels name the owner\'s sound and carry none', async () => {
  const dir = new URL('../content/studio/batch-3/', import.meta.url), { recitedPart } = await import('../server/lib/studio/recitation.js'), { soundBag } = await import('../server/lib/studio/music.js');
  for (const f of readdirSync(dir)) {
    const spec = JSON.parse(readFileSync(new URL(f, dir), 'utf8')), p = planStudio(spec); assert.equal(p.music.length, 0, f);
    const v = spec.parts.filter((x) => x.verse);
    if (v.length) { assert.ok(v.every((x) => x.recitation), f); assert.equal(p.recited.length, 1, 'one uninterrupted piece'); assert.ok(Math.abs(p.recited[0].to - p.recited[0].from - p.silent.reduce((n, [a, b]) => n + b - a, 0)) < 0.01); }
    else { const s = soundBag().find((x) => x.link === spec.instagram_sound.link); assert.ok(s && !s.quran, f); assert.ok(p.seconds <= s.seconds + 0.01, f); }
    if (v.length) assert.ok(p.silent.length && p.music.length === 0);
  }
  assert.throws(() => recitedPart('minshawi-093', { surah: 94, from: 1 }), /does not hold/); assert.throws(() => recitedPart('someone', { surah: 93, from: 1 }), /not in the list/);
});

test('batch 4: sound from the first frame, the narrator speaks at once, and music is exactly silent under a recited ayah', async () => {
  const dir = new URL('../content/studio/batch-4/', import.meta.url), { mixStudio } = await import('../server/lib/studio/mix.js'), { MUSIC } = await import('../server/lib/studio/music.js');
  const files = readdirSync(dir).filter((f) => f.endsWith('.json')), specs = files.map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'))); assert.equal(specs.length, 6);
  assert.equal(new Set(specs.map((s) => s.music[0].track)).size, 6, 'a different sound for every reel'); assert.equal(specs.filter((s) => s.narrator).length, 3);
  for (const s of specs) {
    assert.ok(s.references.length && !s.lead && MUSIC[s.music[0].track].license === 'CC BY 4.0', s.name); let t = 0;
    const spoken = s.narrator && s.parts.filter((p) => p.text).map((p) => { const floor = t, words = p.text.split(' ').map((text) => ({ text, start: t, end: (t += 0.36) - 0.02 })); return { words, floor }; });
    const p = planStudio(s, spoken || null); assert.equal(p.unchecked.length, 0); assert.equal(p.music[0].at, 0); assert.ok(p.seconds >= 18 && p.seconds < 45, `${s.name} ${p.seconds}`); assert.ok(p.film.shots[0].start === 0);
    assert.ok(p.film.text[0].start <= -0.3, 'the first words are on screen in the first frame');
  }
  const sr = 8000, one = () => new Float32Array(sr * 6).fill(0.1), [L] = mixStudio({ seconds: 6, sr, music: [{ at: 0, until: 6, pcm: [one(), one()] }], silent: [[2, 4]], sound: { underSpeechDb: -7, inGapsDb: -4 } });
  assert.ok(L.slice(2 * sr, 4 * sr).every((x) => x === 0)); assert.ok(Math.abs(L[sr]) > 0.05 && Math.abs(L[Math.round(5 * sr)]) > 0.05);
});

test('batch 5: every reel is made for a sound the owner sent or for the recitation alone, and carries no replacement music', async () => {
  const dir = new URL('../content/studio/batch-5/', import.meta.url), { soundBag } = await import('../server/lib/studio/music.js'), { RECITATIONS } = await import('../server/lib/studio/recitation.js'), { NATURAL } = await import('../server/lib/studio/natural.js');
  const files = readdirSync(dir).filter((f) => f.endsWith('.json')); assert.equal(files.length, 6); const chosen = [], reciters = [];
  for (const f of files) {
    const s = JSON.parse(readFileSync(new URL(f, dir), 'utf8')); assertStudioSpec(s); assert.equal(s.music, undefined, f); let t = 0;
    const verse = s.parts.some((p) => p.verse); assert.equal(!!s.instagramSound, !verse, f);
    if (verse) { // recitation alone: no nasheed, no natural sound, one uninterrupted piece of a recording whose owner allows reuse
      assert.ok(!s.natural && s.parts.every((p) => p.verse && p.recitation)); const p = planStudio(s); assert.equal(p.recited.length, 1); assert.match(RECITATIONS[p.recited[0].id].rights, /own channel.*Creative Commons Attribution/); reciters.push(p.recited[0].reciter);
      assert.ok(p.film.text.some((x) => x.kind === 'title' && /CC BY/.test(x.text)), 'the reciter is credited on screen'); assert.equal(p.natural.length + p.music.length, 0); continue;
    }
    const known = soundBag().find((x) => x.link === s.instagramSound.link); assert.ok(known?.identified && !known.quran, f); assert.equal(known.identified.title, s.instagramSound.title); chosen.push(s.instagramSound.link);
    const say = (x) => ({ text: x, start: t, end: (t += 0.4) - 0.02 }), spoken = s.narrator ? s.parts.map((p) => ({ words: p.text.split(' ').map(say) })) : s.recording ? [{ words: s.recording.words }] : null;
    const p = planStudio(s, spoken); assert.equal(p.film.shots[0].start, 0); assert.ok((s.natural || []).every((n) => NATURAL[n.sound].license)); if (!s.recording) assert.equal(p.natural[0].at, 0, 'sound from the first frame');
  }
  assert.equal(new Set(chosen).size, 4, 'a different sound for every reel'); assert.equal(new Set(reciters).size, 2);
  assert.throws(() => assertStudioSpec({ format: 'reminder', music: { track: 'Far_Voices' }, instagramSound: { link: 'x' }, parts: [] }), /no replacement music/);
  assert.throws(() => assertStudioSpec({ format: 'reminder', natural: [{ sound: 'something' }], parts: [] }), /natural\.json/);
  assert.throws(() => hadithPanel({ id: 'hadeethenc_4318', arabic: 'x', english: 'Allah forgives', reference: 'Muslim' }), /exact piece/);
  for (const f of files) { const s = load('batch-5/' + f); assert.ok(s.narrator || s.recording || s.parts.every((p) => p.recitation), `${f}: every reel needs a voice, a talk or a recitation`); if (!s.narrator) assert.ok(!s.tail, `${f}: no silence after the last word`); }
  const sun = load('batch-5/2-before-the-sun.json'), words = (s) => { let t = 0; return s.parts.map((p) => ({ words: p.text.split(' ').map((x) => ({ text: x, start: t, end: (t += 0.4) - 0.02 })) })); };
  assert.equal(planStudio(sun, words(sun)).film.text.filter((x) => x.kind === 'verse').length, 3, 'the hadith stays on screen in Arabic while it is read');
  const wrong = structuredClone(sun); wrong.parts[1].text = wrong.parts[1].text.replace('sinner', 'person'); assert.throws(() => planStudio(wrong, words(wrong)), /exactly as it is written/);
  const kaaba = load('batch-5/6-the-kaaba.json'); assert.match(kaaba.plate.source, /not live/);
});

test('sound design: listed recordings only, and only quiet slow air near a recitation', async () => {
  const { assertStudioSpec } = await import('../server/lib/studio/formats.js'), { NATURAL } = await import('../server/lib/studio/natural.js'), { MUSIC } = await import('../server/lib/studio/music.js'), { mixStudio } = await import('../server/lib/studio/mix.js'), { readdirSync, readFileSync } = await import('node:fs');
  const dir = new URL('../content/studio/batch-6/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => /^\d/.test(x))) {
    const s = JSON.parse(readFileSync(new URL(f, dir), 'utf8')), verse = s.parts.some((p) => p.verse); assertStudioSpec(s);
    for (const d of s.design) assert.match(NATURAL[d.sound].license, /Mixkit|CC BY|Creative Commons Attribution/, d.sound);
    if (verse) { assert.ok(!s.music, f); assert.throws(() => assertStudioSpec({ ...s, design: [{ sound: 'deep-boom', db: -6 }] }), /too loud or too sudden/); }
    else assert.ok(s.music.length && s.music.every((m) => MUSIC[m.track].instrument === 'voices only'), f);
  }
  assert.throws(() => assertStudioSpec({ format: 'reminder', parts: [], design: [{ sound: 'nowhere' }] }), /no record/);
  const sr = 8000, tone = (n, g) => Float32Array.from({ length: n }, (_, i) => g * Math.sin(i / 3)), at = (x, a) => Math.max(...x.subarray(a, a + 400).map(Math.abs));
  const said = { seconds: 4, sr, sound: {}, voice: [{ at: 2, pcm: tone(sr * 2, 0.1) }] }, [plain] = mixStudio(said), [full] = mixStudio({ ...said, design: [{ at: 0, db: 0, duck: 12, pcm: [tone(sr * 4, 0.5), tone(sr * 4, 0.5)] }] }), L = full.map((v, i) => v - plain[i]);
  assert.ok(at(L, 3 * sr) > 0 && at(L, sr) > 3 * at(L, 3 * sr), 'a sound steps back while somebody speaks');
});

test('the audio plan: no nasheed in two reels, none under a recitation, nothing embedded without permission', async () => {
  const { readFileSync } = await import('node:fs'), { songs, reels } = JSON.parse(readFileSync(new URL('../content/studio/batch-6/placements.json', import.meta.url), 'utf8')), used = Object.values(reels).flatMap((r) => r.nasheed);
  assert.equal(new Set(used.map((n) => n.song)).size, used.length); assert.equal(used.length, Object.keys(songs).length);
  for (const n of used) assert.ok(n.to > n.at && n.songFrom + n.to - n.at <= songs[n.song].seconds, `${n.song} is long enough`);
  for (const k of ['3-al-fatihah', '4-al-kahf-7-8']) assert.ok(reels[k].recitationOnly && !reels[k].nasheed.length);
  assert.ok(!/Jawad/.test(JSON.stringify([songs, reels])));
});

test('Quran reels: six reciters, six surahs, captions cut from the verified text, nothing under the recitation', async () => {
  const { planStudio, versePanel } = await import('../server/lib/studio/plan.js'), { assertStudioSpec } = await import('../server/lib/studio/formats.js'), { RECITATIONS } = await import('../server/lib/studio/recitation.js'), { readdirSync, readFileSync } = await import('node:fs');
  const dir = new URL('../content/studio/batch-8/', import.meta.url), files = readdirSync(dir).sort(), who = new Set(), surahs = new Set(); assert.equal(files.length, 6);
  for (const f of files) {
    const s = JSON.parse(readFileSync(new URL(f, dir), 'utf8')); assertStudioSpec(s); assert.ok(!s.music && !s.natural && !s.instagramSound, f);
    const verses = s.parts.filter((p) => p.verse); assert.ok(verses.length && verses.every((p) => p.recitation), f);
    const ids = new Set(verses.map((p) => p.recitation)); assert.equal(ids.size, 1, f); const r = RECITATIONS[[...ids][0]]; who.add(r.reciter); surahs.add(r.surah); assert.match(r.status, /licensed/);
    if (verses.length === s.parts.length) { const p = planStudio(s, []); assert.ok(p.film.text.filter((x) => x.kind === 'verse').length === verses.length && !p.effects.length, f); }
  }
  assert.equal(who.size, 6); assert.equal(surahs.size, 6);
  for (const r of Object.values(RECITATIONS)) for (const [i, p] of (r.pieces || []).entries()) { assert.ok(p.to > p.from); versePanel({ surah: r.surah, from: p.ayah, words: p.words, english: p.english }); if (i) assert.ok(p.from >= r.pieces[i - 1].to, 'phrases follow the recording'); }
  assert.throws(() => versePanel({ surah: 39, from: 53, words: [1, 4], english: 'never lose hope' }), /not an exact piece/); assert.throws(() => versePanel({ surah: 39, from: 53, words: [1, 40], english: 'Say' }), /has no words/);
  const loud = JSON.parse(readFileSync(new URL('2-before-the-sun.json', dir), 'utf8')); assert.throws(() => planStudio({ ...loud, design: [{ sound: 'deep-boom', at: 3, db: -6, beforeRecitation: true }] }, []), /under the recitation/);
});

test('story reels: every hadith is the published wording, told by the right person, with voice only', () => {
  for (const set of ['batch-9', 'batch-10', 'batch-11']) {
  const dir = new URL(`../content/studio/${set}/`, import.meta.url), files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort(); assert.equal(files.length, set === 'batch-11' ? 3 : 4);
  for (const f of files) {
    const s = JSON.parse(readFileSync(new URL(f, dir), 'utf8')); assertStudioSpec(s); assert.ok(!s.music && !s.natural && !s.instagramSound && !s.design.length, f);
    if (s.format === 'sheikh') { assert.equal(s.recording.rights.status, 'authorised'); assert.ok(s.recording.words.every((w, i, a) => w.end > w.start && (!i || w.start >= a[i - 1].start))); continue; }
    let t = 0; const spoken = s.parts.map((p) => { const words = p.text.split(/\s+/).map((text) => ({ text, start: (t += 0.4), end: t + 0.35 })); t += 0.4; return { words }; });
    const { film } = planStudio(s, spoken), shown = film.text.filter((x) => x.kind === 'verse'), told = s.parts.filter((p) => p.hadith); assert.equal(shown.length, told.length, f); assert.ok(told.length >= 5, f);
    told.forEach((p, i) => { assert.equal(shown[i].ref.startsWith('The Prophet ﷺ said'), !p.hadith.told, f); assert.equal(/^(He said|Then, he|A man asked|One day|No traces|"When is the Hour)/.test(p.hadith.english), !!p.hadith.told, p.hadith.english); });
    const one = structuredClone(s); one.parts.find((p) => p.hadith).hadith.english = 'a stranger came'; assert.throws(() => planStudio(one, spoken), /not an exact piece/);
    if (set !== 'batch-9') { // the approved narrator, and the honorifics said in full
      assert.ok(s.narrator.flow && s.narrator.gentle && /voice2/.test(s.narrator.file)); const said = s.parts.map((p) => p.text).join(' '), own = s.parts.filter((p) => !p.hadith).map((p) => p.text).join(' ');
      assert.equal((said.match(/Prophet Muhammad/g) || []).length, (said.match(/Prophet Muhammad, peace be upon him/g) || []).length); assert.equal((own.match(/Umar/g) || []).length, (own.match(/Umar, radiyallahu anhu/g) || []).length);
    }
  }
  }
});
