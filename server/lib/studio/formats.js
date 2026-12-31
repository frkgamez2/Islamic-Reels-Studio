// The five formats of the studio. Each has its own editing style, on-screen text, sound rules and look, and its own
// safety rules. Quran recitation reels are made by the existing recitation workflow (compose.js) and only listed here.
import { NATURAL } from './natural.js';
import { httpError } from '../auth.js';
import { checkOriginalText } from '../accuracy.js';
import { MUSIC } from './music.js';
import { assertFootage } from './footage.js';

export const STUDIO_FORMATS = {
  reminder: {
    name: 'Reminder Reels', about: 'A quiet spoken reminder over real photographs and footage, with human voices only (no instruments)',
    edit: { soft: 0.7, dip: 0.55, shotSeconds: [2, 7] }, text: 'line', look: 'serif subtitles that appear with each spoken word; one gold word carries the point',
    sound: { music: 'voices', musicOnlyDb: -16, underSpeechDb: -17, inGapsDb: -11, speech: 'narrator' }, seconds: [12, 60],
  },
  sheikh: {
    name: 'Sheikh Clips', about: 'One continuous passage of an authorised talk, with long pauses shortened and accurate subtitles',
    edit: { soft: 0.6, dip: 0.6, shotSeconds: [5, 14] }, text: 'cap', look: 'name and source plate, two-line subtitles, quiet scenery that never competes with the words',
    sound: { music: true, underSpeechDb: -28, inGapsDb: -24, speech: 'recording' }, seconds: [15, 90],
  },
  story: {
    name: 'Islamic Stories', about: 'Original animated tales with a narrator, in the studio\'s own carved-figurine world',
    edit: { soft: 0.3, dip: 0.6, shotSeconds: [1.6, 6] }, text: 'cap', look: 'lamplight, desert and old town; subtitles with the spoken word in gold',
    sound: { music: true, underSpeechDb: -14, inGapsDb: -7, speech: 'narrator' }, seconds: [30, 90],
  },
  motivation: {
    name: 'Cinematic Islamic Motivation', about: 'A direct, spoken push towards good, cut to a building orchestra',
    edit: { soft: 0.2, dip: 0.3, shotSeconds: [1.2, 4] }, text: 'bold', look: 'big capital words landing with the voice, low cameras, sunrise and climbing',
    sound: { music: true, underSpeechDb: -9.5, inGapsDb: -3, speech: 'narrator' }, seconds: [15, 45],
  },
  recitation: {
    name: 'Quran Recitation Reels', about: 'The existing recitation workflow, unchanged', workflow: ['recitation-arabic', 'recitation-arabic-english', 'recitation-wbw', 'recitation-hook', 'recitation-reflection'],
    sound: { music: false, speech: 'recitation' },
  },
};

// Ordinary fictional people only. Nobody revered is drawn, voiced or named as a character.
const REVERED = /\b(prophet|rasul|messenger|allah|angel|jibr[ei]+l|gabriel|mu[hḥ]amm?[ae]d|ibrahim|abraham|m[uū]s[aā]|moses|[iʿ']?[iī]s[aā]|jesus|n[uū][hḥ]|noah|adam|y[uū]suf|joseph|y[uū]nus|jonah|d[aā]w[uū]d|david|sulaym[aā]n|solomon|maryam|mary|abu bakr|umar|uthman|bilal|khadij\w*|[aʿ]*[aā]?ishah?|f[aā]timah?|companion|sahab\w*)\b/i;
const fail = (m) => { throw httpError(422, m); };

/** Everything a studio reel must satisfy before a single frame is drawn. */
export function assertStudioSpec(spec) {
  const f = STUDIO_FORMATS[spec?.format];
  if (!f) fail('Unknown studio format');
  if (spec.format === 'recitation' || spec.recitation) {
    if (spec.music) fail('Music is never played under Quran recitation.');
    fail('Quran recitation reels are made in the existing recitation workflow.');
  }
  if (spec.music) for (const m of [spec.music].flat()) if (!MUSIC[m.track]) fail(`Unknown or unlicensed music: ${m.track}. Only tracks in assets/music/SOURCES.md can be used.`);
  if (spec.format === 'reminder' && !spec.earlierVersion) for (const m of [spec.music || []].flat()) if (MUSIC[m.track].instrument !== 'voices only') fail(`${m.track} has instruments. Reminder Reels use human voices only.`);
  for (const m of [spec.natural || []].flat()) if (!NATURAL[m.sound]) fail(`"${m.sound}" is not in assets/sound/natural.json, so there is no record that it may be used.`);
  for (const d of spec.design || []) {
    if (!NATURAL[d.sound]) fail(`"${d.sound}" is not in assets/sound/natural.json, so there is no record that it may be used.`);
    // under a recitation only the quiet air of the place may be heard: far below the voice, coming and going slowly
    if ((spec.parts || []).some((p) => p.verse) && !d.beforeRecitation /* plan.js then checks that it has ended before the first word */ && ((d.db ?? 0) > -22 || (d.in ?? 0) < 0.8 || (d.out ?? 0) < 0.8)) fail(`"${d.sound}" is too loud or too sudden for a reel with Quran recitation.`);
  }
  if (spec.instagramSound && (spec.music || !spec.instagramSound.link)) fail('A reel made for an Instagram sound names its link and carries no replacement music: the sound is added in Instagram.');
  for (const id of Object.values(spec.plates || {})) assertFootage(id);
  for (const [id, p] of Object.entries(spec.cast || {})) if (REVERED.test(`${id} ${p.name || ''}`)) fail(`"${p.name || id}" cannot be a character: prophets, companions and other revered figures are never depicted.`);
  if (spec.format === 'sheikh') assertRecording(spec.recording); else if (spec.recording) fail('Only Sheikh Clips use a recorded talk.');
  if (spec.format === 'story' && !['fiction', 'history'].includes(spec.kind)) fail('Say whether the story is fiction or history.');
  if (spec.kind === 'history' && !spec.sources?.length) fail('A historical story needs its sources.');
  for (const text of studioTexts(spec)) {
    const issues = checkOriginalText(text).filter((i) => i.level === 'fail');
    if (issues.length) fail(`"${text.slice(0, 60)}": ${issues[0].text}`);
  }
  for (const v of (spec.parts || []).filter((p) => p.verse)) if (v.verse.text || v.verse.arabic || v.verse.translation) fail('Quran text comes from the verified database, never from the reel\'s own file.');
  return f;
}
export const studioTexts = (spec) => (spec.parts || []).filter((p) => (p.text || p.card) && !p.recorded && !p.hadith).map((p) => (p.text || p.card).replaceAll('*', ''));

/** A talk can be used only with the speaker's name, where it comes from, and written evidence of permission. */
export function assertRecording(r) {
  if (!r?.file) fail('A Sheikh clip needs the recording of the talk.');
  if (!r.speaker || !r.source) fail('A Sheikh clip needs the speaker\'s name and the source of the talk.');
  if (r.rights?.status !== 'authorised' || !r.rights?.evidence) fail('This recording has no evidence of permission yet, so it cannot be used.');
  if (r.voice === 'ai' && !r.test) fail('A Sheikh\'s voice is never generated.');
}
