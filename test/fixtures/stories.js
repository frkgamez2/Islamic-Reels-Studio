// Two real sample stories. The narration only restates what the cited verses say (checked against Saheeh International).
export const YUNUS = { title: 'Prophet Yunus and the great fish', format: 'story', spec: {
  style: 'ocean-dawn', scenes: 'auto', ambience: 'ocean', transitionSound: true, narration: { voice: 'am_fenrir', pace: 'calm' },
  story: { title: 'Prophet Yunus and the great fish', blocks: [
    { type: 'history', text: 'Prophet Yunus boarded a laden ship. Lots were drawn, and he was among the losers. Then the fish swallowed him.', sources: ['Quran 37:139–142'] },
    { type: 'quran', surah: 21, from: 88, to: 88 },
    { type: 'history', text: 'He was cast onto the open shore, unwell, and a gourd vine was made to grow over him.', sources: ['Quran 37:145–146'] },
    { type: 'reflection', text: 'Even in the darkest night, hope is never lost.' }] } } };
export const CAVE = { title: 'The youths of the cave', format: 'story', spec: {
  style: 'illustrated-night', scenes: 'auto', ambience: 'wind', transitionSound: true, narration: { voice: 'af_heart', pace: 'calm' },
  story: { title: 'The youths of the cave', blocks: [
    { type: 'history', text: 'A group of young believers withdrew to a cave. Allah made them sleep there for many years.', sources: ['Quran 18:10–13'] },
    { type: 'history', text: 'The sun leaned away from their cave as it rose, and passed them by as it set. Their dog lay stretched at the entrance.', sources: ['Quran 18:17–18'] },
    { type: 'quran', surah: 18, from: 13, to: 13 }] } } };
