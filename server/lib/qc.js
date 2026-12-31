// Automated quality control. Produces a per-video report; any FAIL in a blocking
// category (religious accuracy, rights, technical integrity) blocks publishing.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { getAyahs, getEdition } from './quran.js';
import { coreForm, findInvalidChars } from './arabic.js';
import { getSource } from './reciters.js';
import { checkContent } from './accuracy.js';
import { getDb } from './db.js';
import { FORMATS } from './compose.js';
import { translationReadingIssues } from './reading.js';
import { NARRATION_CREDIT } from './narration.js';
import { checkStory, storyAyahs, storyPart, storyRefs } from './story.js';

const run = promisify(execFile);
const SAFE = { left: 60, right: 1020, top: 190, bottom: 1520 };
const OVERLAY_X = 965, OVERLAY_Y = 1050; // Reels like/comment/share column (right edge, lower half)

const check = (category, name, status, detail, blocking = true) => ({ category, name, status, detail, blocking });

export async function probe(file) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]);
  return JSON.parse(stdout);
}

export async function blackFrames(file, durationS) {
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vf', 'blackdetect=d=0.1:pic_th=0.97:pix_th=0.08', '-an', '-f', 'null', '-'], { maxBuffer: 32 << 20 });
  const spans = [...stderr.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
  // fades from/to black at the very start/end are intentional
  return spans.filter(([a, b]) => !(a < 0.05 && b < 1.0) && !(b > durationS - 0.05 && a > durationS - 1.0));
}

export async function decodeErrors(file) {
  try {
    const { stderr } = await run('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'], { maxBuffer: 32 << 20 });
    return stderr.trim();
  } catch (e) {
    return String(e.stderr || e.message);
  }
}

export async function loudness(file) {
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { maxBuffer: 32 << 20 });
  const I = stderr.match(/Integrated loudness:\s*\n\s*I:\s*(-?[\d.]+)/);
  const P = stderr.match(/True peak:\s*\n\s*Peak:\s*(-?[\d.]+)/);
  return { lufs: I ? +I[1] : null, truePeak: P ? +P[1] : null };
}

/**
 * @param {object} p project row (with spec), composed result, render result, output file
 */
export async function runQc({ project, composed, renderResult, outFile }) {
  const checks = [];
  const scene = composed.sceneSpec;
  const fmt = FORMATS[project.format];
  const spec = project.spec;

  // ---------------- 1. Quran text & references
  const segs = scene.segments.filter((s) => s.kind === 'ayah');
  const refs = fmt.story ? storyRefs(spec.story).join(', ') || 'no Quran part' : `${spec.quran.surah}:${spec.quran.from}–${spec.quran.to}`;
  const expected = fmt.story ? storyAyahs(spec) : getAyahs(spec.quran.surah, spec.quran.from, spec.quran.to, { translation: spec.translation || 'en.sahih', transliteration: true });
  let textOk = true, refOk = true, trOk = true, tlOk = true;
  const textIssues = [];
  if (segs.length !== expected.length) { refOk = false; textIssues.push(`Expected ${expected.length} ayahs, video has ${segs.length}.`); }
  segs.forEach((s, i) => {
    const e = expected[i];
    if (!e) return;
    if (s.ref.surah !== e.surah || s.ref.ayah !== e.ayah) { refOk = false; textIssues.push(`Segment ${i + 1} reference ${s.ref.surah}:${s.ref.ayah} ≠ ${e.key}`); }
    const shown = s.words.map((w) => w.text + (w.pause ? ' ' + w.pause : '')).join(' ');
    if (coreForm(shown) !== coreForm(e.text) || !e.crossVerified) { textOk = false; textIssues.push(`Arabic for ${e.key} does not match verified text.`); }
    const bad = findInvalidChars(shown);
    if (bad.length) { textOk = false; textIssues.push(`Invalid characters in ${e.key}: ${bad.map((b) => b.codePoint).join(', ')}`); }
    if (scene.show.translation && s.translation !== e.translation) { trOk = false; textIssues.push(`Translation for ${e.key} differs from ${e.translationEdition}.`); }
    if (scene.show.transliteration && s.transliteration !== e.transliteration) { tlOk = false; textIssues.push(`Transliteration for ${e.key} differs from reference.`); }
    if (s.ayahNumAr == null) refOk = false;
  });
  const basmala = scene.segments.find((s) => s.kind === 'basmala');
  if (basmala) {
    const b = getAyahs(1, 1, 1)[0];
    if (coreForm(basmala.words.map((w) => w.text).join(' ')) !== coreForm(b.text)) { textOk = false; textIssues.push('Basmala text mismatch.'); }
  }
  checks.push(check('religious', 'Quran Arabic text verified word-by-word', textOk ? 'pass' : 'fail',
    textOk ? `${segs.length} ayahs, ${segs.reduce((n, s) => n + s.words.length, 0)} words match the cross-verified Tanzil Uthmani text.` : textIssues.join(' ')));
  checks.push(check('religious', 'Surah & ayah references', refOk ? 'pass' : 'fail', refOk ? `${refs}, numbering matches.` : textIssues.join(' ')));
  if (scene.show.translation && segs.length) {
    const ed = getEdition(spec.translation || 'en.sahih');
    checks.push(check('religious', 'Translation matches published edition', trOk ? 'pass' : 'fail', trOk ? `Verbatim ${ed?.name}.` : textIssues.join(' ')));
    checks.push(check('rights', 'Translation licence', ed?.commercial_use === 'public_domain_ca' ? 'pass' : 'review', ed?.license_note ?? 'Unknown edition', false));
  }
  if (scene.show.translation && segs.length) {
    const timed = segs.map((s) => ({ id: s.id, startMs: s.showFrom ?? s.startMs, endMs: s.showTo ?? s.endMs, translation: s.translation }))
      .filter((s) => Number.isFinite(s.startMs) && Number.isFinite(s.endMs) && s.endMs > s.startMs);
    const slow = translationReadingIssues(timed);
    checks.push(check('subtitles', 'Translation readable in time', slow.length ? 'review' : 'pass',
      slow.length ? slow.map((x) => `${x.id}: ${x.reason} (${x.cps} chars/s, ${x.durationMs} ms)`).join('; ') : `All ${timed.length} translations at or under 20 chars/s and on screen at least 1.2 s.`, false));
  }
  if (scene.show.transliteration) checks.push(check('religious', 'Transliteration matches reference', tlOk ? 'pass' : 'fail', tlOk ? 'Tanzil transliteration (display form).' : textIssues.join(' ')));

  // ---------------- 2. Content blocks (hook/reflection/hadith) through the accuracy engine
  if (fmt.story) {
    const st = checkStory(spec.story);
    const list = (xs) => xs.map((x) => x.text).join(' ');
    checks.push(check('religious', 'Story title', st.titleIssues.some((x) => x.level === 'fail') ? 'fail' : st.titleIssues.length ? 'review' : 'pass', list(st.titleIssues) || 'Original title, no attributions.'));
    st.results.forEach((r, i) => checks.push(check('religious', `Story part ${i + 1}: ${r.type}`, r.status, list(r.issues) || 'Passes the accuracy engine.')));
    const lost = spec.story.blocks.flatMap((b, i) => {
      if (b.type === 'quran') return [];
      const p = storyPart(b), shown = scene.cards.filter((c) => c.part === i + 1);
      return shown.map((c) => c.body).join(' ') === p.text && shown.every((c) => c.sub === p.source && c.label === p.label) ? [] : [i + 1];
    });
    checks.push(check('religious', 'Every part shown in full with its source', lost.length ? 'fail' : 'pass',
      lost.length ? `Part ${lost.join(', ')} differs from the checked plan. Render the story again.` : 'On-screen words, labels and sources match the checked plan.'));
    const voiced = scene.cards.filter((c) => c.phrases);
    if (spec.narration?.voice) {
      const bad = scene.cards.filter((c) => !!c.voiced !== !!c.phrases || (c.phrases && (c.phrases.map((p) => p.text).join(' ') !== c.body || c.phrases[0].startMs < c.showFrom || c.phrases.at(-1).endMs > c.showTo)));
      const over = voiced.flatMap((c) => c.phrases).filter((p) => scene.segments.some((s) => p.startMs < s.showTo && p.endMs > s.showFrom));
      const disclosed = scene.footer.includes(NARRATION_CREDIT);
      checks.push(check('religious', 'AI voice reads only the narration', bad.length || over.length || !disclosed ? 'fail' : 'pass',
        bad.length || over.length ? 'The voice does not match the checked cards, or speaks over a verse.' : !disclosed ? 'The AI voice is not disclosed on screen.'
          : `${voiced.length} narrated cards, word for word and in time with the subtitles. Verses and hadith are shown in silence or without voice. Listen for the pronunciation of names.`));
    }
  } else {
  const blocks = [{ type: 'quran', surah: spec.quran.surah, from: spec.quran.from, to: spec.quran.to }];
  for (const c of scene.cards) blocks.push({ type: c.kind === 'hook' ? 'hook' : 'reflection', text: [c.body, c.sub].filter(Boolean).join(' ') });
  for (const b of spec.blocks || []) blocks.push(b);
  const acc = checkContent(blocks, { appDb: getDb() });
  acc.results.forEach((r, i) => {
    if (r.type === 'quran') return;
    checks.push(check('religious', `Accuracy engine: ${r.type}`, r.status, r.issues.map((x) => x.text).join(' ') || 'Original writing — clearly separated from Quran text, no attributions or manipulative framing.'));
    void i;
  });
  }

  // ---------------- 3. Synchronisation
  if (composed.recitation) {
    const voice = composed.sync.voice;
    checks.push(check('religious', 'Real recitation, not a test tone', voice?.synthetic === false ? 'pass' : 'fail',
      voice?.synthetic === false ? `The recording has the sound of a human voice (${Math.round(voice.evidence.topShare * 100)}% of the energy in its strongest partial; a tone has over 90%). This does not identify the reciter.`
        : `${voice?.reason ?? 'The recording was not checked.'} This is not a finished recitation and cannot be published.`));
    const allVerified = composed.sync.boundaries.every((b) => b.status === 'verified');
    const cutAtWords = !allVerified && composed.sync.boundaries.every((b) => b.status === 'verified' || b.method === 'word-timing-edges');
    const byEar = composed.sync.boundaries.some((b) => b.method === 'human-ayah-marks');
    checks.push(check('sync', 'Verse boundaries', allVerified || cutAtWords ? 'pass' : 'review',
      allVerified && byEar ? `${composed.sync.boundaries.length} ayahs cut from the uploaded recording at the start and end a person marked by ear.`
        : allVerified ? `${composed.sync.boundaries.length} boundaries exact (assembled from per-ayah recordings).`
        : cutAtWords ? `${composed.sync.boundaries.length} ayahs cut from the full-surah recording at the first and last timed word of each ayah (cited CC BY timings), then assembled.`
          : 'Some boundaries need review.'));
    const ac = composed.sync.audioChecks;
    checks.push(check('sync', 'Recording segments plausible', ac.ok ? (ac.needsReview ? 'review' : 'pass') : 'fail', ac.issues.map((i) => i.text).join(' ') || 'Each ayah file has plausible duration and level.'));
    if (fmt.wordHighlight === 'required')
      checks.push(check('sync', 'Word-level highlighting', composed.sync.wordLevel ? 'pass' : 'fail',
        composed.sync.wordLevel ? 'Word timings from cited import / human verification.' : 'This format requires verified word timings, which are not available for this recording.'));
    else
      checks.push(check('sync', 'Word-level highlighting', composed.sync.wordLevel ? 'pass' : 'info',
        composed.sync.wordLevel ? 'Word timings applied.' : composed.sync.notes.join(' '), false));
  if (composed.sync?.wordLevel) {
    const methods = [...new Set(composed.sync.words.map((w) => w.method).filter(Boolean))];
    const low = composed.sync.words.filter((w) => w.lowConfidence?.length).map((w) => `${w.ref}: word ${w.lowConfidence.join(', ')}`);
    checks.push(check('sync', 'Word timing source & confidence', low.length ? 'review' : 'pass',
      `${methods.join(', ')}; every timed word matched the Tanzil word at its position. `
        + (low.length ? `Low-confidence words (below 0.5) to check by ear: ${low.join('; ')}.` : 'No low-confidence words.'), false));
  }
    checks.push(check('audio', 'No background music under recitation', composed.hasMusic || composed.ambience !== 'none' ? 'fail' : 'pass', 'Recitation audio only.'));
  } else {
    checks.push(check('sync', 'Synchronisation', 'pass', 'Text-only reel (no recitation): pacing by reading time, no sync claims.', false));
  }

  // ---------------- 4. Layout / RTL / fonts (from the renderer's layout report)
  const L = renderResult.layout;
  const off = L.verses.filter((v) => v.boxRect.x < SAFE.left || v.boxRect.x + v.boxRect.w > SAFE.right);
  const overflow = L.verses.filter((v) => v.overflow);
  const outside = L.verses.filter((v) => v.arRect.y < SAFE.top || v.arRect.y + v.arRect.h > SAFE.bottom);
  checks.push(check('subtitles', 'Subtitle positioning & safe margins', off.length || overflow.length || outside.length ? 'fail' : 'pass',
    off.length || overflow.length || outside.length ? `Out of safe area: ${[...off, ...outside].map((v) => v.id).join(', ')}; overflow: ${overflow.map((v) => v.id).join(', ')}` : `All ${L.verses.length} subtitle blocks inside safe area (x ${SAFE.left}–${SAFE.right}, y ${SAFE.top}–${SAFE.bottom}).`));
  // Credits (translation, reciter, source: required attribution) and dots must not sit under the Reels overlay:
  // caption and buttons cover y > SAFE.bottom, and the button column covers x > OVERLAY_X below y = OVERLAY_Y.
  const overlayBlocks = [['credits', L.footerRect], ['progress dots', L.dotsRect], ...(L.trRects ?? []).map((r) => ['translation', r])].filter(([, r]) => r && r.h > 0);
  const hidden = overlayBlocks.filter(([, r]) => r.y + r.h > SAFE.bottom || r.y < SAFE.top || (r.y + r.h > OVERLAY_Y && r.x + r.w > OVERLAY_X) || r.x < SAFE.left);
  checks.push(check('subtitles', 'Credits and overlays clear of the Reels interface', hidden.length ? 'fail' : 'pass',
    hidden.length ? `Under the platform overlay: ${[...new Set(hidden.map(([n, r]) => `${n} (y ${r.y}–${r.y + r.h}, x ${r.x}–${r.x + r.w})`))].join('; ')}`
      : `Credits, dots and translation stay above y ${SAFE.bottom} and clear of the button column.`));
  const longCards = (L.cards ?? []).filter((c) => c.overflow);
  if (scene.cards.length) checks.push(check('subtitles', 'Text cards fit the screen', longCards.length ? 'fail' : 'pass',
    longCards.length ? `Too long: ${longCards.map((c) => c.id).join(', ')}. Shorten the text or its source line.` : `All ${scene.cards.length} cards fit.`));
  const rtl = L.verses.every((v) => v.direction === 'rtl');
  checks.push(check('subtitles', 'Arabic RTL rendering', rtl && L.fontsLoaded.amiriQuran ? 'pass' : 'fail',
    rtl && L.fontsLoaded.amiriQuran ? 'Direction rtl, Amiri Quran loaded (HarfBuzz shaping in Chromium), no invalid codepoints.' : `rtl=${rtl}, font loaded=${L.fontsLoaded.amiriQuran}`));
  const minSize = Math.min(...L.verses.map((v) => v.arSize));
  if (L.verses.length) checks.push(check('subtitles', 'Arabic legibility', minSize >= 52 ? 'pass' : 'review', `Smallest Arabic size ${minSize}px at 1080×1920.`, false));
  checks.push(check('technical', 'Renderer errors', renderResult.errors.length ? 'fail' : 'pass', renderResult.errors.join('; ') || 'No page errors.'));

  // ---------------- 5. Video & audio technical checks
  const info = await probe(outFile);
  const v = info.streams.find((s) => s.codec_type === 'video');
  const a = info.streams.find((s) => s.codec_type === 'audio');
  const dur = +info.format.duration;
  const [fn, fd] = String(v?.r_frame_rate || '0/1').split('/').map(Number);
  const fps = fd ? fn / fd : 0;
  checks.push(check('technical', 'Resolution 1080×1920 (9:16)', v?.width === 1080 && v?.height === 1920 ? 'pass' : 'fail', `${v?.width}×${v?.height}`));
  checks.push(check('technical', 'Aspect ratio / square pixels', (v?.sample_aspect_ratio ?? '1:1') === '1:1' || v?.sample_aspect_ratio === undefined ? 'pass' : 'fail', `SAR ${v?.sample_aspect_ratio ?? '1:1'}`));
  checks.push(check('technical', 'Codec H.264 / yuv420p / MP4', v?.codec_name === 'h264' && v?.pix_fmt === 'yuv420p' && /mp4/.test(info.format.format_name) ? 'pass' : 'fail', `${v?.codec_name} ${v?.pix_fmt} ${info.format.format_name}`));
  checks.push(check('technical', 'Frame rate', [30, 60].includes(Math.round(fps)) ? 'pass' : 'fail', `${fps} fps`));
  checks.push(check('technical', 'Duration', Math.abs(dur - scene.durationMs / 1000) < 0.15 ? (dur <= 180 ? 'pass' : 'review') : 'fail', `${dur.toFixed(2)} s (timeline ${(scene.durationMs / 1000).toFixed(2)} s)${dur > 60 ? ' — over 60 s: check platform limits' : ''}`));
  const vbr = +(v?.bit_rate || info.format.bit_rate);
  checks.push(check('technical', 'Video bitrate', vbr >= 2.5e6 ? 'pass' : 'review', `${(vbr / 1e6).toFixed(1)} Mbps`, false));
  const blacks = await blackFrames(outFile, dur);
  checks.push(check('technical', 'Black-frame detection', blacks.length ? 'fail' : 'pass', blacks.length ? `Black spans: ${blacks.map(([x, y]) => `${x}-${y}s`).join(', ')}` : 'No unintended black frames (intentional fade in/out excluded).'));
  const derr = await decodeErrors(outFile);
  checks.push(check('technical', 'Frame integrity (full decode)', derr ? 'fail' : 'pass', derr || 'Every frame decodes cleanly.'));
  if (a) {
    const ld = await loudness(outFile), target = scene.targetLufs ?? -14;
    checks.push(check('audio', 'Audio stream', a.codec_name === 'aac' && +a.sample_rate === 48000 ? 'pass' : 'fail', `${a.codec_name} ${a.sample_rate} Hz ${a.channels}ch`));
    if (composed.recitation || composed.ambience !== 'none' || spec.narration?.voice)
      checks.push(check('audio', 'Loudness & peaks', Math.abs(ld.lufs - target) < 3 && ld.truePeak <= -0.5 ? 'pass' : 'review', `${ld.lufs} LUFS integrated, true peak ${ld.truePeak} dBTP (target ${target} LUFS, ≤ −1 dBTP).`, false));
  } else checks.push(check('audio', 'Audio stream', 'fail', 'No audio stream.'));

  // ---------------- 6. Rights
  if (composed.recitation) {
    const src = getSource(composed.attribution.sourceId);
    checks.push(check('rights', 'Recitation recording permissions', src.rights.publishable ? 'pass' : 'fail',
      src.rights.publishable ? `${src.license_status}; evidence: ${src.rights_evidence}` : `${src.rights.problems.join(' ')} Record written permission from the rights holder in Sources before publishing.`));
    checks.push(check('rights', 'Reciter attribution shown', composed.attribution.reciter ? 'pass' : 'fail', composed.attribution.reciter ? `On screen: "Recited by ${composed.attribution.reciter}" and source "${composed.attribution.source}".`
      : `No reciter is named: the recording's rights are not recorded, so it is marked as a private preview (source "${composed.attribution.source}").`));
  }
  for (const { asset: bg } of new Map((composed.styles ?? [composed.style]).map((x) => [x.asset.id, x])).values()) {
  const ownArt = bg.license === 'Original' && String(bg.id || '').startsWith('procedural:');
  checks.push(check('rights', 'Background visual licence', bg.license === 'CC0' || ownArt ? 'pass' : 'review',
    ownArt ? `${bg.title}: drawn by the studio's own renderer (original procedural illustration, no third-party asset).`
      : `${bg.title} by ${bg.author} — ${bg.license}${bg.url ? ` (${bg.url})` : ''}`));
  }

  // ---------------- summary
  const blockingFail = checks.filter((c) => c.blocking && c.status === 'fail');
  const anyReview = checks.some((c) => c.status === 'review');
  const status = blockingFail.length ? 'fail' : anyReview ? 'needs_review' : 'pass';
  const religiousFail = checks.some((c) => c.category === 'religious' && c.status === 'fail');
  const rightsFail = checks.some((c) => c.category === 'rights' && c.status === 'fail' && c.blocking);
  return {
    status,
    publishBlocked: blockingFail.length > 0,
    blockers: blockingFail.map((c) => `${c.name}: ${c.detail}`),
    religiousFail,
    rightsFail,
    checks,
    media: { width: v?.width, height: v?.height, fps, durationS: dur, videoBitrate: vbr, audio: a ? `${a.codec_name} ${a.sample_rate}` : null },
    checkedAt: new Date().toISOString(),
  };
}
