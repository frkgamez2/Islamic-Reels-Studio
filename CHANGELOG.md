# Changelog

This lists what is implemented **and tested**. Anything not verified is marked as such.

## Unreleased — 2026-12-22

- **Authorized recordings:** upload a recording of one surah on the reciter's page, mark where each ayah starts and ends by ear, and render reels from it. Rights start unverified, so publishing stays blocked until permission is recorded. *Tested:* `test/recordings.test.js`, plus the iPhone flow in `test/e2e/ui.test.js`. Not yet tried with a real recitation upload (tests use a tone).
- **Story videos:** a story planned on the Islamic Stories page can be rendered, reviewed, edited and captioned like any other reel. Long parts continue on further cards, sources and disputed accounts are labelled on screen, and hadith must already be verified in the library. Narration that carries the words of Allah, the Quran or a Prophet is refused outside a verified part. Publishing a story always needs the owner's approval. *Tested:* `test/story.test.js`, `test/e2e/story.test.js` (real renders) and the iPhone flow.
- **Story narration, scenes and sound:** six stock AI voices at two paces, with samples to play before choosing. Subtitles light up phrase by phrase in time with the voice, and an `.srt` file is offered on Review. Backgrounds crossfade as the story moves (automatic, or chosen per part). Original rain, ocean or wind dips under the voice and is silent under verses; a soft sound can mark scene changes. Quality control checks that the voice matches the approved cards and never overlaps a verse. *Tested:* `test/narration.test.js`, two real narrated renders in `test/e2e/story.test.js`, and the iPhone flow. Name pronunciation was checked by local speech recognition only; the British voices are weaker on "Allah".
- **Quran display:** a pause mark at a line end could drop to the start of the next line in every reel format. Marks now stay above the word they belong to. *Checked by eye* on 21:88 and 18:13.
- **Creator:** the word-timed mp3quran.net recordings were missing from the recitation list and can now be chosen. A passage without timings is refused before rendering, with the step that fixes it.
- **Batches:** automatic source choice uses only EveryAyah or mp3quran.net recordings, and prefers per-ayah ones when rights are equal.

- **Five studio formats:** Reminder Reels, Sheikh Clips, Islamic Stories and Cinematic Motivation now have their own animated scenes, editing, words and sound; Quran recitation reels keep their existing workflow. Samples and rules: `content/studio/README.md`. Sheikh Clips has only been tried with a technical test recording, never with a real talk. *Tested:* `test/studio.test.js`

- **Real footage and voices-only sound:** Reminder, Story, Motivation and Sheikh samples can use licensed photographs and clips with camera depth, spoken phrases as subtitles, and twelve original wordless vocal tracks, chosen from the owner's saved sound bag (`assets/music/sound-bag.json`). Reminder Reels refuse instruments, and all sound stops under Quran text. Sound guide and reference collection: `content/studio/NASHEED.md`. *Tested:* `test/studio.test.js`
- **Quotes, ayat and hadith instead of motivation:** six new reel layouts, each from a different reference reel: one-line reminders, a written page, black and white, hadith panels with collection and number, and talk → ayah → reminder. Quran is silent and a speaker's name leaves before it. The hadith library still needs a person's check, so these are previews. Direction: `content/studio/DIRECTION.md`. *Tested:* `test/studio.test.js`
- **Recited ayat and the owner's sounds only:** a studio reel can show ayat while a listed, genuine recitation of exactly those ayat plays, uninterrupted and with nothing under it. Quote and night reels are delivered silent and timed to one of the owner's saved Instagram sounds. Four previews in `content/studio/batch-3/`. Rights of the recitation are proven for Egypt only, so it is a preview. *Tested:* `test/studio.test.js`.

## 0.1.0 — 2026-12-14

### Verified Quran data
- `data/reference.sqlite` holds 114 surahs, 6,236 ayahs and 77,878 words. Every ayah is cross-verified against an independent Tanzil copy, and the build fails on any mismatch. Normalisation covers optional pause marks and tanween variants only.
- Translations: Saheeh International and Yusuf Ali (1934). Tanzil transliteration is included.
- Full-text search by reference, English, or Arabic without diacritics. Range validation and passage advice: partial surah → review, mid-sentence endings, sajdah verses.
- *Tested:* `test/quran.test.js`

### Islamic accuracy engine
- Content is separated into typed blocks: Quran, hadith, dua, scholarly, history, reflection, hook and CTA.
- Original writing is blocked if it attributes words to Allah, the Quran, the Prophet ﷺ, narrators or scholars, or uses fear-based or manipulative framing. Rulings and long quotations go to review.
- Library hadith and adhkar need a human record of collection, number, grading and source.
- *Tested:* `test/accuracy.test.js`

### Reciters and rights
- Library of 10 reciters. EveryAyah per-ayah sources are available for 9 of them; Islam Sobhi needs an authorized recording.
- Every source records license status, edit/repost/commercial flags and evidence. Granting a licence requires evidence. Content Discovery logs URLs, reciter, surah/ayahs, clip timestamps and rights, with a YouTube warning.
- *Tested:* `test/gate.test.js`

### Audio and synchronisation
- Verse boundaries are exact: each comes from the per-ayah file duration measured from the WAV sample count.
- Word timing is used only from a cited import (quran-align format with origin and licence) or human tap-sync (saved as verified). Otherwise the video falls back to verse-level highlighting, and QC fails the word-by-word format.

### Rendering
- Deterministic Chromium scene → libx264 output at 1080×1920, H.264 High, yuv420p, BT.709, 30 or 60 fps. Audio: two-pass loudness normalisation to −14 LUFS, AAC 48 kHz.
- 8 cinematic CC0 styles: night sky, ocean dawn, mountain valley, rain on window, waterfall, clouds, desert dawn, misty forest. Makkah/Madinah requires licensed footage.
- 8 formats: Arabic only; Arabic + English; word-by-word; recitation with hook; recitation with reflection; verse reminder; daily dua; verse explanation.
- The hook is visible from about 0.15 s, with a 300 ms fade-in when a hook is present.
- Thumbnail Studio renders real frames and cover cards.
- Adaptive legibility scrim: the renderer measures how bright the header and credit areas are in each frame and darkens them further when needed. The Surah name, reciter credit and attributions stay readable on bright skies and mist.
- The render cache key includes a hash of the renderer code, so renderer changes always produce fresh videos.
- EveryAyah reciters without a separate `bismillah.mp3` (e.g. Abdul Basit Murattal) fall back to that reciter's own recitation of 1:1.
- *Tested:* `test/e2e/render.test.js`, a real render of 94:5–6. Religious, sync, subtitle, technical and audio QC all pass, and rights correctly block publishing.

### Quality control
- A per-render report covers religious, sync, subtitle, technical, audio and rights checks.
- Religious or technical failure → `qc_failed`. A rights-only failure stays in review with publishing blocked. QC can be re-run without re-rendering after rights are documented.

### Production
- Projects, render queue with spec-hash caching, poster and preview strip.
- Review with approve, reject or request changes. Approval is impossible while QC blockers exist.
- `publishGate()` is checked at scheduling time and again at upload time.
- *Tested:* `test/gate.test.js`

### Hook engine
- 10+ original hooks per reel across 7 approaches. Each is screened, scored on 5 dimensions plus relevance to the verse, and penalised for repetition. The strongest eligible hook is selected and the full candidate set is stored. Scores are calibrated with real retention once 3+ videos per approach exist.
- *Tested:* `test/hooks.test.js`

### Batch production and automation
- Plain-language requests such as "Make 5 videos today about gratitude", with stated assumptions.
- Topic verses and Quranic duas; recently used passages are skipped. Formats and styles rotate, and experiment arms are balanced. Projects go to render and then to review.
- Daily, weekly or monthly automation plans produce batches but never publish.
- *Tested:* the request parser, in `test/manager.test.js`

### Publishing (official APIs only)
- YouTube: resumable upload.
- TikTok: Content Posting API; privacy follows what the creator account allows.
- Instagram: Reels container via a signed, expiring public URL.
- **Facebook Reels:** Page `video_reels` start → upload → finish.
- OAuth with PKCE where supported. Tokens are encrypted with AES-256-GCM.
- Per-platform titles, captions and hashtags. Duplicate posts are prevented. Failed uploads can be retried, but retry is refused if the platform already holds the file.
- Auto-publish is OFF by default and gated by typed confirmation, connected accounts and per-platform opt-in.
- *Tested:* `test/publishing.test.js`, with mocked platform HTTP for YouTube, Facebook and TikTok failure. **Not tested against live platform accounts**: no app credentials are configured.

### AI social media manager
- Real-data analysis:
  - Platform-relative over- and under-performers.
  - Comparisons by approach, topic, format and style.
  - Quick skips and diagnoses (slow opening, long hook, pacing, subtitle size, repetitive topic).
  - Posting windows (needs 10+ videos), weekly trend and follower growth.
  - WHAT'S WORKING / WHAT'S NOT WORKING.
- Experiments and weekly or monthly reports, with an optional Claude narrative that uses only the provided numbers.
- Analytics sync for YouTube Analytics, Instagram insights, Facebook video insights and TikTok Display API counts. CSV import covers metrics the APIs do not provide.
- *Tested:* `test/manager.test.js`, with seeded metrics. Live sync is **not tested** (no connected accounts).

### Monetization
- Ledger of real income and costs only, a monthly goal, and RPM computed only from real payouts and views.
- Canada program eligibility, with sources and a check date.
- Sponsor and affiliate tracking with an ethics checklist that must be completed before a deal is agreed.

### Dashboard (web)
- 18 pages plus the AI Manager, built mobile-first with a bottom tab bar and an all-pages sheet. Premium dark Islamic-geometric design, RTL Quran text and inline 9:16 video with Range streaming for iPhone Safari.
- *Tested:* `test/e2e/ui.test.js`, at iPhone 14 viewport: every page renders, there is no sideways scrolling, no console errors, and Arabic is RTL.

### Security
- Single owner. Setup requires a one-time code; passwords are hashed with scrypt; session tokens are stored hashed in httpOnly cookies. Login is rate-limited.
- Every API and media route requires a session. Path traversal and secrets are blocked. Dangerous settings need typed confirmation.
- No secrets are kept in source; `.env` is gitignored.
- *Tested:* `test/core.test.js`, `test/api.test.js`

### Demo and first batch
- `scripts/produce-demo.js` creates:
  - The demo: Surah Ash-Sharh 94:1–8 recited by Mishary Alafasy, Arabic + English, ocean-dawn style, about 40 s.
  - Five batch videos: Al-ʿAsr (Abdul Basit), patience 2:153, trusting Allah 65:3, daily dua 20:25–28, forgiveness 39:53 (Maher Al-Muaiqly).
- All six are **unpublished** and land in the Review Queue. Publishing is blocked until recitation permission is documented.
