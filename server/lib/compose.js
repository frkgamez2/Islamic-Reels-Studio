// Turns a project spec into a renderable scene spec + audio, using ONLY verified data:
// Quran text/translation from the reference DB, verse boundaries from the audio assembly,
// word timings only when imported from a cited source or human-verified.
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { config } from './config.js';
import { getAyahs, getBasmala, getSurah, getEdition } from './quran.js';
import { buildPassageAudio, wordTimingsFor, VOLTARO } from './audio.js';
import { getSource, getReciter } from './reciters.js';
import { ensureStyleAssets } from './visuals.js';
import { arabicNumber } from './arabic.js';
import { storyTimeline } from './story.js';

const run = promisify(execFile);

export const FORMATS = {
  'recitation-arabic': { name: 'Sheikh recitation · Arabic subtitles only', recitation: true, show: { translation: false, transliteration: false }, wordHighlight: 'auto' },
  'recitation-arabic-english': { name: 'Sheikh recitation · Arabic + English', recitation: true, show: { translation: true, transliteration: false }, wordHighlight: 'auto' },
  'recitation-wbw': { name: 'Arabic + English with word-by-word highlighting', recitation: true, show: { translation: true, transliteration: false }, wordHighlight: 'required' },
  'recitation-hook': { name: 'Recitation with a respectful opening hook', recitation: true, show: { translation: true, transliteration: false }, wordHighlight: 'auto', hook: true },
  'recitation-reflection': { name: 'Recitation with a short reflection after', recitation: true, show: { translation: true, transliteration: false }, wordHighlight: 'auto', reflection: true },
  'verse-reminder': { name: 'Emotional reminder built on a verse (text, no recitation)', recitation: false, show: { translation: true, transliteration: false }, hook: true, reflection: true },
  'daily-dua': { name: 'Daily dua (Arabic · transliteration · meaning)', recitation: false, show: { translation: true, transliteration: true }, hook: true, reflection: true },
  'verse-explanation': { name: 'Quran verse explanation (verse + clearly-labelled reflection)', recitation: false, show: { translation: true, transliteration: false }, hook: true, reflection: true },
  story: { name: 'Islamic story (sourced parts, no recitation)', recitation: false, story: true, show: { translation: true, transliteration: false }, wordHighlight: 'off' },
};

export function readMs(text, wpm = 150) {
  return Math.max(2600, Math.round((String(text || '').split(/\s+/).length / wpm) * 60000) + 1200);
}

export function verseSegment(a, { kind = 'ayah', surahName }) {
  return {
    id: kind === 'basmala' ? 'basmala' : a.key,
    kind,
    words: a.words.map((w) => ({ text: w.text, pause: w.pause })),
    ayahNumAr: kind === 'basmala' ? null : arabicNumber(a.ayah),
    translation: a.translation,
    transliteration: a.transliteration,
    refLabel: kind === 'basmala' ? null : `${surahName} · ${a.surah}:${a.ayah}`,
    ref: { surah: a.surah, ayah: a.ayah },
  };
}

/** Synthesised (original) ambience for text-only reels. Never used under recitation. */
async function ambience(kind, durationMs) {
  const dir = path.join(config.cacheDir, 'ambience');
  mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `${kind}-${durationMs}.wav`);
  if (existsSync(out)) return out;
  const d = (durationMs / 1000).toFixed(2);
  const graph = {
    rain: `anoisesrc=c=pink:a=0.5:d=${d}:r=48000,highpass=f=400,lowpass=f=7500,volume=0.45,afade=t=in:d=1.5,afade=t=out:st=${(durationMs / 1000 - 1.8).toFixed(2)}:d=1.8`,
    ocean: `anoisesrc=c=brown:a=0.6:d=${d}:r=48000,lowpass=f=1400,volume='0.35+0.25*sin(2*PI*t/7)':eval=frame,afade=t=in:d=2,afade=t=out:st=${(durationMs / 1000 - 2).toFixed(2)}:d=2`,
  }[kind];
  if (!graph) return null;
  await run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', graph, '-ac', '2', '-c:a', 'pcm_s16le', out]);
  return out;
}

export async function compose(project) {
  const spec = project.spec;
  const fmt = FORMATS[project.format];
  if (!fmt) throw new Error(`Unknown format ${project.format}`);
  const opts = { ...fmt.show, ...(spec.show || {}) };
  const translation = spec.translation || 'en.sahih';
  const { style, asset } = await ensureStyleAssets(spec.style || 'night-sky');
  const surah = fmt.story ? null : getSurah(spec.quran.surah);
  const surahName = surah?.name_en;
  const sync = { boundaries: [], words: [], notes: [] };
  const hook = fmt.hook && spec.hook?.text ? spec.hook : null;
  const reflection = fmt.reflection && spec.reflection?.text ? spec.reflection : null;

  let segments = [], audioFile = null, durationMs, cards = [], header, footer, attribution = {};
  const story = fmt.story ? storyTimeline(spec) : null;
  const ayahs = story ? story.ayahs : getAyahs(surah.number, spec.quran.from, spec.quran.to, { translation, transliteration: opts.transliteration });
  const edition = getEdition(translation);

  if (story) {
    ({ cards, segments, durationMs } = story);
    sync.notes.push('Story reel: no recitation audio, so no audio synchronisation is claimed.');
    sync.wordLevel = false;
    if (spec.ambience && spec.ambience !== 'none') audioFile = await ambience(spec.ambience, durationMs);
    header = { surahAr: null, meta: 'Islamic story', reciter: spec.story.title, showFrom: story.headerFrom };
    footer = [story.edition ? `Translation: ${story.edition.name}` : null, audioFile ? `Ambient sound: synthesised ${spec.ambience} (original)` : null].filter(Boolean);
  } else if (fmt.recitation) {
    const source = getSource(spec.quran.sourceId);
    const reciter = source.reciter_id ? getReciter(source.reciter_id) : null;
    const leadInMs = hook ? Math.max(3800, readMs(hook.text, 170)) : 1400;
    const tailMs = reflection ? Math.max(5200, readMs(reflection.text, 160) + 1200) : 2200;
    const manifest = await buildPassageAudio({ sourceId: source.id, surah: surah.number, from: spec.quran.from, to: spec.quran.to,
      includeBasmala: spec.quran.includeBasmala !== false, leadInMs, tailMs });
    audioFile = manifest.audioFile;
    durationMs = manifest.durationMs;
    const basmala = manifest.withBasmala ? getBasmala({ translation, transliteration: opts.transliteration }) : null;
    segments = manifest.segments.map((ms, i) => {
      const a = ms.kind === 'basmala' ? basmala : ayahs.find((x) => x.ayah === ms.ayah);
      const seg = verseSegment(a, { kind: ms.kind, surahName });
      const next = manifest.segments[i + 1];
      seg.startMs = ms.startMs;
      seg.endMs = ms.endMs;
      seg.showFrom = Math.max(i === 0 ? leadInMs - 450 : 0, ms.startMs - 280);
      seg.showTo = next ? next.startMs - 280 : reflection ? ms.endMs + 700 : durationMs - 150;
      sync.boundaries.push({ ref: seg.id, startMs: ms.startMs, endMs: ms.endMs, method: ms.boundaryMethod, status: ms.boundaryStatus });
      // word-level timing (only from cited import or human verification)
      if (ms.kind === 'ayah' && fmt.wordHighlight !== 'off' && spec.wordHighlight !== 'off') {
        const wt = wordTimingsFor(source.id, ms.surah, ms.ayah, a.words.length);
        sync.words.push({ ref: seg.id, status: wt.status, coverage: wt.coverage ?? 0, method: wt.words[0]?.method ?? null,
          lowConfidence: wt.words.filter((w) => w.confidence != null && w.confidence < 0.5).map((w) => w.from + 1) });
        if (wt.status === 'verified' || wt.status === 'imported')
          seg.wordTimings = wt.words.map((w) => ({ from: w.from, to: w.to, startMs: ms.startMs + w.startMs, endMs: ms.startMs + w.endMs }));
      }
      return seg;
    });
    const wordsReady = sync.words.length > 0 && sync.words.every((w) => w.status === 'verified' || w.status === 'imported');
    if (!wordsReady && fmt.wordHighlight !== 'off') {
      // Partial highlighting would be inconsistent — use verse-level highlighting for every ayah.
      segments.forEach((s) => delete s.wordTimings);
      sync.notes.push('Word-level timing is not available (or not complete) for this recording — verse-level highlighting used. Import a cited timing file or tap-sync in the editor to enable word highlighting.');
    }
    sync.wordLevel = wordsReady;
    sync.audioChecks = manifest.checks;
    header = { surahAr: surah.name_ar, meta: `${surah.name_en} · ${surah.number}:${spec.quran.from}${spec.quran.to > spec.quran.from ? '–' + spec.quran.to : ''}`,
      reciter: reciter ? `Recited by ${reciter.name}` : null, showFrom: hook ? leadInMs - 600 : 300 };
    const sourceName = { everyayah: 'EveryAyah.com', mp3quran: 'mp3quran.net' }[source.provider] ?? source.title;
    attribution = { reciter: reciter?.name ?? null, reciterId: reciter?.id ?? null, source: sourceName, sourceUrl: source.url, sourceId: source.id };
    footer = [`Translation: ${edition?.name ?? translation}`, `Recitation: ${reciter?.name ?? 'Unknown'} · Source: ${attribution.source}`];
    // CC BY 4.0 requires credit wherever the imported word timings are used
    if (sync.wordLevel && segments.some((sg) => sg.wordTimings) && source.provider === 'mp3quran') {
      footer.push(VOLTARO.credit);
      attribution.wordTimings = VOLTARO.credit;
    }
    // the hook is on screen within ~0.15 s so the first 1–3 seconds stop the scroll
    if (hook) cards.push({ kind: 'hook', label: hook.label ?? null, body: hook.text, sub: hook.sub ?? null, showFrom: 120, fadeInMs: 280, showTo: leadInMs - 350 });
    if (reflection) {
      const lastEnd = manifest.segments[manifest.segments.length - 1].endMs;
      cards.push({ kind: 'reflection', label: reflection.label ?? 'Reflection', body: reflection.text, sub: reflection.sub ?? null, showFrom: lastEnd + 900, showTo: durationMs - 250 });
    }
  } else {
    // Text-only reel: verse(s) shown with reading-time pacing; no recitation, so no sync claims.
    let t = hook ? 120 : 900;
    if (hook) {
      const d = readMs(hook.text, 160);
      cards.push({ kind: 'hook', label: hook.label ?? null, body: hook.text, sub: hook.sub ?? null, showFrom: t, fadeInMs: 280, showTo: t + d });
      t += d + 300;
    }
    segments = ayahs.map((a) => {
      const seg = verseSegment(a, { surahName });
      const d = Math.max(5200, readMs(`${a.translation} ${a.transliteration || ''}`, 120) + a.words.length * 250);
      Object.assign(seg, { startMs: t, endMs: t + d, showFrom: t, showTo: t + d });
      t += d + 250;
      return seg;
    });
    if (reflection) {
      const d = readMs(reflection.text, 150) + 600;
      cards.push({ kind: 'reflection', label: reflection.label ?? 'Reflection', body: reflection.text, sub: reflection.sub ?? null, showFrom: t + 200, showTo: t + d });
      t += d;
    }
    durationMs = t + 900;
    sync.notes.push('Text-only reel: no recitation audio, so no audio synchronisation is claimed.');
    sync.wordLevel = false;
    if (spec.ambience && spec.ambience !== 'none') audioFile = await ambience(spec.ambience, durationMs);
    header = { surahAr: surah.name_ar, meta: `${surah.name_en} · ${surah.number}:${spec.quran.from}${spec.quran.to > spec.quran.from ? '–' + spec.quran.to : ''}`, reciter: spec.headerLine ?? null, showFrom: 300 };
    footer = [`Translation: ${edition?.name ?? translation}`, spec.ambience && spec.ambience !== 'none' ? `Ambient sound: synthesised ${spec.ambience} (original)` : null].filter(Boolean);
  }

  footer.push(style.kind === 'illustrated' ? `Visual: original illustration (${asset.title})` : `Visual: ${asset.title} — Poly Haven (CC0)`);
  if (spec.footerExtra) footer.push(spec.footerExtra);

  const sceneSpec = {
    durationMs,
    fadeInMs: hook || story ? 300 : 900,
    ...(story ? { dots: false } : {}),
    seed: parseInt(createHash('md5').update(project.id).digest('hex').slice(0, 8), 16),
    bg: style.kind === 'illustrated'
      ? { kind: 'illustrated', palette: style.palette, effects: style.effects, grade: style.grade }
      : {
        kind: 'panorama',
        band: `/media/${asset.local_path}`,
        soft: `/media/${asset.meta.soft}`,
        width: asset.meta.width,
        bandHeight: asset.meta.bandHeight,
        bandY0: asset.meta.bandY0,
        fullHeight: asset.meta.fullHeight,
        cam: { ...style.cam, yawCenter: spec.yawCenter ?? style.cam.yawCenter ?? 0 },
        effects: style.effects,
        grade: style.grade,
        raysX: style.raysX,
      },
    header,
    footer,
    show: { translation: !!opts.translation, transliteration: !!opts.transliteration },
    segments,
    cards,
  };
  return {
    sceneSpec,
    audioFile,
    sync,
    ayahs,
    attribution,
    style: { id: style.id, asset: { id: asset.id, title: asset.title, author: asset.author, license: asset.license, url: asset.url } },
    hasMusic: false,
    recitation: !!fmt.recitation,
    ambience: !fmt.recitation ? spec.ambience ?? 'none' : 'none',
  };
}
