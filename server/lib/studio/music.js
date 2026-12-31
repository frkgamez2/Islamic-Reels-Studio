// The studio's instrumentals: public domain (CC0), see assets/music/SOURCES.md. Nothing else can be used.
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { ROOT } from '../config.js';

const t = (artist, mood, instrument) => ({ artist, mood, instrument, license: 'CC0 1.0 (public domain)' });
const sung = (mood) => ({ artist: 'singers of VocalSet (Wilkins, Seetharaman, Wahl and Pardo), edited', mood, instrument: 'voices only', license: 'CC BY 4.0' });
// A real nasheed whose owner published a licence for use inside videos. `credit` goes in the caption.
const nasheed = (artist, mood, license, credit) => ({ artist, mood, instrument: 'voices only', license, credit });
export const MUSIC = {
  Champ_de_tournesol: t('Komiku', 'warm, tender', 'acoustic guitar'), La_Citadelle: t('Komiku', 'driving, soft', 'acoustic guitar'), Landras_Dream: t('Jason Shaw', 'uplifting', 'acoustic guitar'),
  Lonely_Mountain: t('Rafael Krux', 'dark, rising', 'orchestra'), A_Waltz_For_Naseem: t('dogsounds', 'rising, hopeful', 'orchestra'),
  Nostalgic_Piano: t('Rafael Krux', 'tender', 'piano'), Emotional_Blockbuster_2: t('Rafael Krux', 'hopeful', 'orchestra'),
  // Wordless singing made for this studio from real singers' recordings (VocalSet); see assets/music/SOURCES.md.
  Alhamdulilah_Jawad_Syed: nasheed('Jawad Syed', 'gratitude, hope; English verses, Arabic praise in the chorus', 'CC BY 3.0', 'Nasheed: "Alhamdulilah" by Jawad Syed (SyedsLife), youtu.be/Xq0NZOssd5s, CC BY 3.0, excerpt'),
  Alhamdulilah_Jawad_Syed_Voices: nasheed('Jawad Syed', 'calm praise, no beat; only the song\'s closing chorus', 'CC BY 3.0', 'Nasheed: "Alhamdulilah" by Jawad Syed (SyedsLife), youtu.be/Xq0NZOssd5s, CC BY 3.0, excerpt, edited'),
  Alhamdulilah_Jawad_Syed_Slowed: nasheed('Jawad Syed', 'deep and slow praise, no beat: the closing chorus in one piece', 'CC BY 3.0', 'Nasheed: "Alhamdulilah" by Jawad Syed (SyedsLife), youtu.be/Xq0NZOssd5s, CC BY 3.0, excerpt, edited'),
  Alhamdulilah_Jawad_Syed_Opening: nasheed('Jawad Syed', 'wordless, waiting: the song\'s opening', 'CC BY 3.0', 'Nasheed: "Alhamdulilah" by Jawad Syed (SyedsLife), youtu.be/Xq0NZOssd5s, CC BY 3.0, excerpt, edited'),
  With_Hardship_Voices: sung('sorrowful, then hopeful'), Old_Well_Voices: sung('quiet, longing, then tender'), Mountain_Voices: sung('rising, determined'),
  Still_Water_Voices: sung('peaceful, open'), Wide_Sky_Voices: sung('awe, vast, slow'), Low_Light_Voices: sung('calm, deep, no melody'),
  Falling_Voices: sung('powerful, four falling deep notes'), Long_Echo_Voices: sung('slow, blurred, remembering death'),
  Landing_Voices: sung('one voice, then the deep voices land'), Quote_One_Voice: sung('one close voice, tender'), Quote_Two_Voice: sung('one close voice, sorrowful'), Quote_Three_Voice: sung('one far voice, before dawn'),
  // Shaped on measurements of the owner's Instagram references: full strength from the first frame, no stops.
  Fajr_Voices: sung('urgent, falling deep notes that start to pulse'), Asking_Voices: sung('warm chords melting together, a high voice answering'), Far_Voices: sung('very slow and heavy, faint high voices'),
  Grave_Voices: sung('slowed, dark, a low sung line'), Forgive_Voices: sung('one warm close singer, men answering'), Year_Voices: sung('three long phrases of longing'),
};
export const musicFile = (id) => path.join(ROOT, 'assets', 'music', `${id}.mp3`);
export const musicCredit = (ids) => MUSIC[ids[0]].credit ? [...new Set(ids.map((id) => MUSIC[id].credit))].join(', ') : ids.every((id) => MUSIC[id].instrument === 'voices only') ? 'Voices: VocalSet by Wilkins, Seetharaman, Wahl and Pardo, zenodo.org/records/1442513, CC BY 4.0, edited' : `Music: ${[...new Set(ids)].map((id) => `${id.replaceAll('_', ' ')} by ${MUSIC[id].artist}`).join(', ')} (freepd.com, CC0)`;
/** The owner's saved sounds. pickSound('quote' | 'reminder' | 'sheikh', mood) gives the best fit; favourites win when no mood matches. */
export const soundBag = () => JSON.parse(readFileSync(path.join(ROOT, 'assets', 'music', 'sound-bag.json'), 'utf8')).sounds;
export function pickSound(kind, mood = '') {
  const fits = soundBag().filter((s) => !s.quran && s.for.includes(kind)); if (!fits.length) throw new Error(`No saved sound for "${kind}"`);
  return fits.find((s) => s.mood === mood) ?? fits.find((s) => s.favourite) ?? fits[0];
}
