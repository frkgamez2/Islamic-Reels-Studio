# One studio, five formats

Each reel is one small JSON file in this folder. The same command makes any of them, on this machine, at no cost:

```
node scripts/studio-reel.js content/studio/<reel>.json out.mp4            # 1080×1920, 24 fps
node scripts/studio-reel.js content/studio/<reel>.json out.mp4 --draft    # small and fast
node scripts/studio-reel.js content/studio/<reel>.json folder --stills    # one picture per shot
```

| Format | Editing | Words on screen | Sound | Sample |
|---|---|---|---|---|
| Reminder Reels | real photographs and clips, slow moves, soft melts | spoken phrases in serif, one gold word | narrator over voices only; silent while a verse is shown | `with-hardship-live.json` |
| Sheikh Clips | one passage, only long pauses shortened | name, source, subtitles | the recording; music 28 dB lower, or none (`"music": []`) | `sheikh-format-live.json` (no Sheikh, technical test) |
| Islamic Stories | clean cuts, 2.4 s on average | subtitles, spoken word in gold | narrator, score, wind and flame | `the-lamp-live.json`, animated: `the-lamp-at-the-old-well.json` |
| Cinematic Motivation | fast, low cameras, sunrise | big capitals landing with the voice | narrator over a building group of voices | `the-mountain-live.json`, animated: `the-mountain-doesnt-move.json` |
| Quran Recitation | the existing recitation workflow, unchanged | verified Arabic and translation | the recitation alone, never music | made in the app |

Rules the code enforces (`server/lib/studio/formats.js`, tests in `test/studio.test.js`):

- No music with recitation. While Quran text is on screen the music is silent.
- Quran text comes only from the verified database, never from a reel file.
- A Sheikh clip needs the recording, the speaker's name, the source and written evidence of permission. No Sheikh's
  voice is generated. The pause edit is refused if it would remove, move or repeat any speech. Automatic subtitles are
  a draft until a person has checked them against the recording.
- Prophets, companions and other revered figures are never characters. A story is marked as fiction or history, and
  history needs sources.
- Only the music listed in `assets/music/SOURCES.md`. New Reminder Reels accept voices only, no instruments. How sound is
  chosen and mixed: `NASHEED.md`.
- **Which reels to make, and why:** `DIRECTION.md`. The specs of batch 2 are in `batch-2/`; each names the Instagram reel it learned from
  in `reference`. A `hadith` part shows an exact piece of the hadith library, `spec.sheet` a plain written page, and `grade: "mono"` black and white.

Places (`renderer/cinema/worlds.js`): `desert`, `town`, `room`, `court`, `lake`, at `night`, `storm`, `dawn`, `day`,
`dusk` or `inside`. People, poses and moods are in `renderer/cinema/people.js`. The narrator uses Qwen3-TTS VoiceDesign
(Apache-2.0, `STUDIO_VOICE_PYTHON` and `STUDIO_VOICE_MODEL`); without it the stock Kokoro narrator is used.

**Real footage.** A reel with `plates` uses real photographs and clips instead of the animated scenes. They are listed with their
author, page and licence in `assets/footage/footage.json` (Unsplash, and Mixkit clips marked free) and downloaded on first use to
`storage/footage`, which git ignores. Depth Anything V2 Small (Apache-2.0) gives still photographs their camera movement. The page
that draws them is `renderer/live/`. Earlier animated versions are kept and still render.
