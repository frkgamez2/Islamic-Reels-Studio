// How the narration voice says Islamic names and terms (IPA, in the sounds English voices have). Without this the
// engine reads "Yunus" as "Eunice" and "Musa" as "Myusa". Names not listed are read by English rules: listen first.
const IPA = {
  Allah: 'əlˈɑː', Quran: 'kʊɹˈɑːn', "Qur'an": 'kʊɹˈɑːn', Muhammad: 'mʊhˈɑːməd', Ahmad: 'ˈɑːhməd',
  Yunus: 'jˈuːnʊs', Musa: 'mˈuːsɑː', Isa: 'ˈiːsɑː', Ibrahim: 'ɪbɹɑːhˈiːm', Ayyub: 'aɪjˈuːb', Yusuf: 'jˈuːsʊf', Nuh: 'nˈuː', Maryam: 'mˈɑːɹjəm',
  Dawud: 'dɑːwˈuːd', Sulayman: 'sʊleɪmˈɑːn', Yaqub: 'jɑːkˈuːb', Ismail: 'ɪsmɑːˈiːl', Ishaq: 'ɪshˈɑːk', Hud: 'hˈuːd', Salih: 'sˈɑːlɪ', Shuayb: 'ʃʊˈeɪb',
  Harun: 'hɑːɹˈuːn', Idris: 'ɪdɹˈiːs', Zakariyya: 'zækəɹˈiːjə', Yahya: 'jˈɑːhjə', Lut: 'lˈuːt', Ilyas: 'ɪljˈɑːs', Hajar: 'hˈɑːdʒəɹ',
  Abu: 'ˈɑːbuː', Bakr: 'bˈækəɹ', Umar: 'ˈuːmɑːɹ', Uthman: 'ʊθmˈɑːn', Ali: 'ˈɑːliː', Khadijah: 'kədˈiːdʒə', Aisha: 'ˈɑːiːʃə', Fatimah: 'fˈɑːtɪmə',
  Bilal: 'bɪlˈɑːl', Hamza: 'hˈæmzə', Jibril: 'dʒɪbɹˈiːl', Iblis: 'ɪblˈiːs', Makkah: 'mˈækə', Madinah: 'mədˈiːnə', Kaaba: 'kˈɑːbə', Badr: 'bˈædəɹ',
  Uhud: 'ˈuːhʊd', Hira: 'hɪɹˈɑː', Hijrah: 'hˈɪdʒɹə', Surah: 'sˈuːɹə', Ayah: 'ˈɑːjə', Sabr: 'sˈæbəɹ', Dua: 'dˈuːɑː', Salah: 'səlˈɑː', Hadith: 'hədˈiːθ', Sunnah: 'sˈʊnə', Imam: 'ɪmˈɑːm',
};
const TERMS = ['Hijrah', 'Surah', 'Ayah', 'Sabr', 'Dua', 'Salah', 'Hadith', 'Sunnah', 'Imam']; // also written in lower case
const WORD = new RegExp(`\\b(${[...Object.keys(IPA), ...TERMS.map((t) => t.toLowerCase())].sort((a, b) => b.length - a.length).join('|')})(['’]s)?(?![\\w'’])`, 'g');

/** Split spoken text into plain strings and { ipa } pieces. */
export function speechParts(text) {
  const parts = [];
  let last = 0;
  for (const m of text.matchAll(WORD)) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push({ ipa: (IPA[m[1]] ?? IPA[m[1][0].toUpperCase() + m[1].slice(1)]) + (m[2] ? 'z' : '') });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
