# Creative direction for Islamic reels

Set by the owner on 23 and 24 December 2026, replaced in part on 26 and 27 December, and replaced again on 28 December 2026. Where they differ, **the newest wins**.
The sounds the owner sent, identified by name, are in `SOUND-LIBRARY.md`; the saved sounds are in `assets/music/sound-bag.json`.

## Since 29 December 2026: story reels and sheikh clips

The owner approved the recitation reels and set what comes next:

- **Sheikh clips:** a real sheikh's own words (Mufti Menk, Akhi Ayman and others), only from a recording whose publisher allows reuse. The talk is never cut in a way that changes its meaning.
- **Stories the Prophet ﷺ told**, split over several reels as a series, such as the signs of the Last Day.
- **Voice only.** The owner adds the background sound, so these reels carry no music and no nasheed.
- In a story every word of a hadith is the exact published wording (`assets/hadith/hadeethenc.json`), with the Arabic and the reference on screen. The AI narrator's own sentences only join the pieces. Text told by a companion is marked `told: true`, so that it is not labelled "The Prophet ﷺ said".

First set: `batch-9/`.

## Direction from 28 December (newest): authentic Quran recitation, no nasheeds

The owner rejected the whole nasheed direction. This replaces every nasheed and "sound bag" rule below and in the other files here.

1. The original six reels are rebuilt around **Quran recitation: a different reciter and a different surah in each**, chosen for the reel's message and pictures.
2. No nasheed, no music, no random vocals. **Nothing at all is heard under the recitation.**
3. Genuine recordings only, with reuse allowed and the reciter credited on screen. Never an AI recitation.
4. Captions follow the reciter phrase by phrase. The Arabic is cut from the verified text and the English is an exact piece of Saheeh International; the code refuses anything else.
5. Old versions are kept. The nasheed versions are marked rejected (`nasheed-reviews/assignments.json`).

| `batch-8/` | Reciter | Passage | Why it fits |
|---|---|---|---|
| 1 Sheikh Google | Muhammad Jumah | Al-Baqarah 2:285, closing words | "We hear and we obey" answers Mufti Menk's point about surrendering to Allah's command |
| 2 Before the Sun Sets | Nasser al-Qatami | Az-Zumar 39:53 | The door of forgiveness is open: "do not despair of the mercy of Allah" |
| 3 Al-Fatihah | Fahad Aziz Niazi | Al-Fatihah 1:2-7 | Praise, then the request for the straight path |
| 4 Al-Kahf | Islam Sobhi | Al-Kahf 18:45-46 | Rain, green land, then dry remnants; good deeds are what stay |
| 5 The Cave | Mohamed Obada | An-Naml 27:62 | Who answers the desperate one? The verse answers the story |
| 6 The Kaaba | Mansour al-Salmi | Al-Hajj 22:26-27 | The verses about this House, tawaf and the call to Hajj |

Sources, licences and what was and was not checked: `assets/recitation/recitations.json`.

## Direction from 27 December

The owner rejected the 26 December reels and their stand-in voices. **The sounds from the owner's Instagram links come first.**

1. **Library first.** `SOUND-LIBRARY.md` names each sound, how it was identified, and which links could not be opened. Choose from it by mood.
2. **No replacements.** No AI singers, no VocalSet voices, no generic music. This replaces "use an authorised equivalent".
3. **No reference sound may be embedded without permission.** A reel is cut for its sound (`instagramSound` in the spec) and carries only its voice
   and natural sound recorded in real places (`assets/sound/natural.json`). The owner adds the sound with Instagram's "Use audio".
4. **Recitation stands alone.** Genuine recording, from the reciter's own channel with reuse allowed, credited on screen; nothing under it, not even wind.
5. **Real footage, from 4K sources where they exist,** delivered at Instagram's size, 1080 × 1920. Recorded footage is never called live.
6. Six different reels, each with its own look. Sound and picture from the first frame.

| `batch-5/` preview | Made for this sound | Why it fits |
|---|---|---|
| 1 Sheikh Google (Mufti Menk) | [The Way Of The Tears (Muffled)](https://www.instagram.com/reel/Ddwtc1lz4ka/) | Low and soft, the sound of the Sheikh clips the owner sent; it leaves room for the voice |
| 2 Before the sun sets (Muslim 2759) | [Ya Quluban (Slowed)](https://www.instagram.com/reel/DgFqkpnMUaW/) | Quiet, about hearts: the reminder is about turning back |
| 3 Al-Fatihah 1:2–7, Fahad Aziz Niazi | None | Recitation alone |
| 4 Al-Kahf 18:7–8, Mansour al-Salmi | None | Recitation alone; green earth, then barren ground, as the ayat say |
| 5 The rock in the cave (Bukhari 2215, Muslim 2743) | [الله يعلم](https://www.instagram.com/reel/De6ETrPsHqt/) | "Allah knows": three deeds that only Allah knew |
| 6 The Kaaba | [Taweel Al Shawq](https://www.instagram.com/reel/DhOM22WReIS/) | "Long is the longing"; the reel is 15.4 s and its sound is 17.6 s, so it never runs out; pictures now change with the narration |

Status: previews, waiting for the owner.

### Sound standard, after the owner reviewed the six previews

- Every reel has a voice: a narrator, a genuine talk or a genuine recitation. Natural sound alone is not enough.
- The chosen Instagram sound is added in Instagram (Audio, then search the title), because none of these nasheeds may be copied into a file. The files are mixed for it: the natural bed sits low so the nasheed is what the listener hears behind the voice.
- Starting levels, tested privately against the reference sounds (nasheed about 11 to 14 dB under the voice, every spoken word still recognised): reel 1 nasheed 40, reel 2 nasheed 50, reel 5 nasheed 45, reel 6 nasheed 55, with the reel's own sound at 100. Never any sound on reels 3 and 4.
- No silence after the last word: reels 1, 3 and 4 first ended with about a second of it. A recitation now ends with its own echo.
- Pauses in a narrator's take are shortened only where nobody is speaking (`narrator.pause`), checked by `checkUntouched`.
- References checked on 27 December: Muslim 2759 is printed on the HadeethEnc 4318 page itself. HadeethEnc 10417 (the three men) says "Bukhari & Muslim"; the numbers Bukhari 2215 and Muslim 2743 were matched to the wording through search results for sunnah.com, whose pages refuse automated reading.

## Direction from 26 December

**Replaced on 27 December:** the two formats and point 3 (equivalents).

The owner rejected the earlier reels: empty openings, missing sound, references not followed. The study of every reference is in `REFERENCE-AUDIT.md`.

1. **Format 1, spoken reminder.** The voice and the background start on the first frame. The voice speaks the words in the captions, about 150 words a minute or more.
   Bold captions of 1 to 3 words (`"captions": "punch"`) or a short phrase (`"captions": "mid"`), exactly on the voice. A new picture for almost every sentence.
2. **Format 2, simple reminder.** Real footage, a sound at full level from the first frame to the end, one short message in bold text. No narrator.
3. **Every file carries its sound.** Nothing is delivered silent. Where a reference sound may not be embedded, use an authorised equivalent shaped on it, name the original,
   and say plainly that it is an equivalent.
4. **An ayah is recited by a genuine recording and the music is exactly silent under it.** The mixer guarantees this and a test checks it.
5. 20 to 30 seconds, longer when the reminder needs it. Every reel different. Watch and measure every finished video from start to end.

Specs: `batch-4/`. Status: previews, waiting for the owner.

## Direction from 24 December

**Replaced on 26 December:** point 2 (silent files) and point 3 (the three formats).

1. **An ayah is recited, never silent and never read by an AI.** The Arabic is on screen while a genuine recitation of exactly that ayah
   plays, cut only where an ayah begins or ends, with nothing under it. Recordings are listed in `assets/recitation/recitations.json`
   with their rights. An AI voice is never presented as a Sheikh.
2. **Only the owner's Instagram sounds.** They are not ours to put in a file, so the reel is delivered silent, timed to the sound it was made
   for, and the owner adds that sound with Instagram's "Use audio". If a sound cannot be used, say so. Never put another track in its place.
3. **Three formats, never one template.** A: opening → recited ayah → short reminder. B: dark, atmospheric, a few small words, or none.
   C: one idea over real footage, cut on the sound. No narrator in B or C.
4. **Listen to what a sound says first.** Some of the saved sounds are Quran. Those are never placed under our own words.
5. A spoken Sheikh introduction needs written permission. Until then format A opens with words on screen.

| Batch 3 preview | Format | Made for this sound | Why it fits |
|---|---|---|---|
| Your Lord has not left you | A | None. Recitation of Quran 93:1–5, Sheikh al-Minshawi | Morning, night, prayer and dawn follow the ayat |
| Plans for tomorrow | B | [DhTgJkfoiek](https://www.instagram.com/reel/DhTgJkfoiek/) | The voice asks whether death has not already called you |
| Once your du‘a | C | [Deq05kpT5MC](https://www.instagram.com/reel/Deq05kpT5MC/) | It repeats "Alhamdulillah for everything"; pictures change at 4.5, 7.2, 9.1 and 13.9 s |
| Invite us to Your House | B, live view | [DhOM22WReIS](https://www.instagram.com/reel/DhOM22WReIS/) | "Taweel Al Shawq", a nasheed of longing |

**Recitation rights.** Wikimedia Commons marks al-Minshawi's recordings from this source as public domain in Egypt. That does not prove it for
every country, and nobody has given written permission, so the reel is a preview.

## Direction from 23 December

### What was wrong with the first reels

| Reel | Keep | Change |
|---|---|---|
| Reminder 2, With Hardship | The two verses in silence, the real footage | 42 s with a narrator talking through most of it. The verses should be the centre, not the talk |
| Quotes 1 to 4 | Short, quiet | All our own words, so nothing in them teaches. They share one look: gold light, one line, one mosque |
| Story, The Lamp | A real story | A separate format, not a model for reminders |
| Motivation | – | Stopped |
| Sheikh layout test | The layout | Needs a real, authorised recording. The verse and the reminder were missing after the talk |

## What the reference reels do that ours did not

1. **One idea.** One line stays while the pictures change. Nobody explains it.
2. **A source carries the weight.** A scholar, a verse or a hadith, not a slogan.
3. **Ordinary, imperfect pictures.** A cat in the street, a bus window, plain black on white. Few golden mosques.
4. **Small, still words** in the middle or upper part of the picture.
5. **Every sound is different** and belongs to its picture.

## Structures (choose one, never the same twice in a row)

| Structure | When |
|---|---|
| A. Sheikh clip → ayah → reminder | Only when an authorised clip is about that ayah |
| B. Picture that accuses gently → hadith → one line | Character, manners |
| C. Written page → hadith → one picture | Death, the Dunya |
| D. Ordinary scene → ayah in silence → what it asks of us | Mercy, creation |
| E. One word → silence → hadith → one action | Sadaqah and daily deeds |
| F. One line over many scenes cut to the voices → ayah in silence | Patience, dua |

## Rules

- **Three kinds of words never look alike.** Quran: gold, Quranic typeface, surah and ayah, total silence. Hadith: white, another
  typeface, "The Prophet ﷺ said" and its collection and number. Our own words: plain, no reference.
- Hadith text is an exact, continuous piece of the library text (`hadithPanel` refuses anything else). The library is marked
  *unverified* until a person has compared each one with a printed or trusted edition, so a reel that uses it is a **preview**.
- An excerpt must keep the meaning of the whole. Quran is shown as whole ayat.
- The speaker's name leaves the screen before Quran text or our own words appear.
- No Sheikh's voice or picture without written permission or a licence from whoever owns the recording.
- Our own lines give no rulings, promises or threats.

## Batch 2

| # | Reel | Structure | Source | Reference it learns from | Sound |
|---|---|---|---|---|---|
| 1 | You saw his shoes | B | Sahih Muslim 2564 (Nawawi 35) | [Never look down on anyone](https://www.instagram.com/reel/DgXgg8UtRcQ/) | `Still_Water_Voices`: the lightest, hardly any bass, because the point is gentleness |
| 2 | One day your phone will ring | C | Sahih al-Bukhari 6416 (Nawawi 40) | [The more I think about death](https://www.instagram.com/reel/DeMPcO2OiXh/) | `Long_Echo_Voices`: slowed voices melting together |
| 3 | Everyone walks past them | D | Quran 11:6 | [Be kind](https://www.instagram.com/reel/DfNlJTZyUaX/) | `Quote_Two_Voice`: one warm line; silent for the ayah |
| 4 | Sadaqah | E | Sahih al-Bukhari 2989, Sahih Muslim 1009 (Nawawi 26) | [Sadaka](https://www.instagram.com/reel/DhI4Yiuo-Gx/) | `Falling_Voices`: it can stop dead before the hadith, as the reference does |
| 5 | Still waiting for your dua? | F | Quran 2:153 | [Sabr](https://www.instagram.com/reel/DhQ_xnWCH4m/), the owner's favourite | `Landing_Voices`: one voice, a breath, then deep voices land; each picture changes with them |
| 6 | Layout test: talk → ayah → reminder | A | Quran 39:53 | [Turn back to Allah](https://www.instagram.com/reel/DfM2lqiTukT/) | `Low_Light_Voices`: very deep and slow, stays under a speaker |

## Hadith check, 23 December 2026

Compared letter by letter with the Encyclopedia of Translated Prophetic Hadiths (hadeethenc.com), which grades all three authentic. This is
one published source, not a scholar's review, and the library stays *unverified* until a person confirms it.

| Reel | Result |
|---|---|
| 1 | [Sahih Muslim 2564](https://hadeethenc.com/en/browse/hadith/4706): number and Arabic letters match. One vowel to correct: مِنَ الشَّرِّ, not مِنْ الشَّرِّ |
| 2 | [Sahih al-Bukhari 6416](https://hadeethenc.com/en/browse/hadith/4704): number and Arabic letters match |
| 4 | [Sahih al-Bukhari 2989](https://hadeethenc.com/en/browse/hadith/4568): the first sentence matches. The second begins وَيُمِيطُ there, and وَتُمِيطُ in our Nawawi text. That source gives another Muslim number (720), so **Muslim 1009 is not confirmed**. Correct before use: take the Bukhari wording and name only al-Bukhari 2989 |

The English on screen is the library's translation; the encyclopedia words it slightly differently with the same meaning.

Next ideas, not made yet: longing for Makkah (reference [Makkah at night](https://www.instagram.com/reel/DhOM22WReIS/), `Old_Well_Voices`), Fajr (reference [last morning to pray Fajr](https://www.instagram.com/reel/De6ETrPsHqt/), `With_Hardship_Voices`),
a night dua with Quran 2:186 (reference [night city with a dua](https://www.instagram.com/reel/De69RSKKITF/), `Quote_Three_Voice`), and
Alhamdulillah for ordinary things (reference [Alhamdulillah for every blessing](https://www.instagram.com/reel/DhIi4wKihll/)).

## Sound design (28 December 2026)

A reel's `design` list places real recordings on the picture. Three layers: the voice; the nasheed 5 to 8 dB under it; then the world of the scene
(rain, stone, flame, sea, crowd), about 15 to 20 dB under speech and louder in the pauses. The few big moments may come up to the voice (the rock in Reel 5).
Every sound answers something seen or said. Under Quran recitation: only quiet air, slow to come and go, never a nasheed, a hit or a transition sound.
Measure voice, nasheed and effects separately; a good total loudness hides a missing background.
