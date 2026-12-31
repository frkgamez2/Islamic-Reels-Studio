# Islamic Reels Studio

A private, single-owner production platform for vertical (9:16) Islamic videos for YouTube Shorts, TikTok, Instagram Reels and Facebook Reels. It produces cinematic Quran recitation reels with premium Arabic and English subtitles, Islamic reminders and daily duas. An AI social media manager learns from your real analytics.

**Priority order:** Islamic accuracy → video quality → retention → reliable automation → mobile usability → sustainable growth → scalability.

## What it guarantees

| Rule | How it is enforced |
|---|---|
| Quran text is never invented, typed by hand or taken from speech recognition | All Arabic and translations come by reference from `data/reference.sqlite`. The text is Tanzil Uthmani, cross-verified word for word against a second, independent Tanzil copy (6,236/6,236 ayahs, 77,878 words). QC re-compares every rendered word with the database. |
| Timestamps are never guessed | Verse boundaries come from per-ayah recordings, so they are exact by construction. Word highlighting is only used when timing comes from a cited timing file or a human tap-sync. Otherwise the video falls back to verse-level highlighting and says so. |
| Hadith are never fabricated | The studio never generates hadith. Library hadith and adhkar stay in review until you record the collection, number, grading and verification source. |
| Original writing is never attributed to Allah, the Quran, the Prophet ﷺ or scholars | The accuracy engine blocks hooks, reflections and titles containing attribution patterns, rulings without sources, and fear-based or manipulative framing. |
| A failed religious-accuracy check blocks publishing | The QC result feeds a single `publishGate()` that every publish path calls: at scheduling time and again at upload time. |
| Recordings are only published with documented rights | Every source has a license status, edit/repost/commercial flags and evidence. EveryAyah recordings start as **unverified**, which blocks publishing. A public YouTube link is never treated as permission, and the studio does not download from YouTube or TikTok. |
| No voice cloning or imitation | There is no TTS or voice synthesis anywhere in the pipeline. |
| No music under recitation | The pipeline rejects it and QC checks it. Synthesised rain, ocean or wind is only offered for text-only and story reels, and is silent while a story shows a verse. |
| No publishing without your authorisation | Manual approval is **ON** and automatic publishing is **OFF** by default. Turning either off requires typed confirmation. Auto-publish also requires a connected account and still passes the full gate. |
| No fake integrations | Platforms are connected only via official OAuth APIs. Missing app keys, permissions or App Review are shown plainly. |

## Architecture

```
web/ (React + Vite, mobile-first)  ──HTTP──▶  server/app.js (Fastify, cookie sessions, rate-limited auth)
                                                 │
                    ┌────────────────────────────┼─────────────────────────────┐
                    ▼                            ▼                             ▼
         server/lib/* domain modules       SQLite app DB (WAL)          SQLite job queue
         quran · accuracy · reciters       storage/app.sqlite           (atomic claim, backoff,
         audio · visuals · compose         + read-only reference DB      stale-lock recovery)
         qc · production · hooks           data/reference.sqlite                │
         scripts · batch · publishing                                           ▼
         business · manager                                          worker/loop.js
                                                                     render · publish · analytics-sync
                                                                     automation · auto-publish · weekly report
                                                                                │
                                                                                ▼
                                       renderer/ (Chromium via Playwright → JPEG frames → ffmpeg libx264)
```

- **Rendering:** `renderer/scene.html` and `scene.js` form a deterministic scene, rendered frame by frame at 1080×1920.
  - Visuals: a cinematic camera move over CC0 8K panoramas, plus procedural rain-on-glass, stars, clouds/mist, light rays, grain and vignette.
  - Arabic is RTL in Amiri Quran with ayah markers (۝ + Arabic-Indic digits).
  - Several Chromium pages encode segments in parallel. The segments are concatenated, then audio is loudness-normalised (two-pass, −14 LUFS / −1.5 dBTP) and muxed as AAC 48 kHz.
  - Output: H.264 High, yuv420p, BT.709, 30 or 60 fps, `+faststart`.
- **QC** (`server/lib/qc.js`) runs on every render. The report covers:
  - Religious: word-by-word Arabic, references, verbatim translation, accuracy engine.
  - Sync: verse boundaries, plausible timing, word-level status.
  - Subtitles: safe area, overflow, RTL, fonts loaded.
  - Technical: ffprobe dimensions, codec, fps, bitrate, black-frame detection, full decode.
  - Audio: codec, loudness.
  - Rights: permissions, attribution, background licence.
- **Hook engine** (`hooks.js`): generates 10+ original hooks per reel across 7 approaches and screens each through the accuracy engine.
  - Each hook is scored on curiosity, emotion, clarity, relevance to the actual verse, and predicted retention.
  - Hooks similar to past ones are penalised.
  - Once you have enough data, scores are calibrated against your real retention per approach.
  - The hook appears within about 0.15 s.
- **AI manager** (`manager.js`) works only from stored real metrics. It produces:
  - Over- and under-performers relative to each platform's median.
  - Comparisons by hook approach, topic, format and style.
  - Quick-skip detection.
  - Evidence-based diagnoses (slow opening, long hook, pacing, subtitle size, repetitive topics).
  - Best posting windows (needs 10+ videos), trends and follower growth.
  - WHAT'S WORKING / WHAT'S NOT WORKING, experiments (balanced assignment; a winner needs 3+ measured videos per arm and a 10% lead), and weekly or monthly reports.
  - Below the minimum sample sizes it says "not enough data".

## Setup

Requirements: Node ≥ 22.13, ffmpeg/ffprobe, and Chromium (Playwright 1.63 is pinned to the preinstalled browser; otherwise run `npx playwright install chromium`).

```bash
npm install
cp .env.example .env          # fill in what you have; everything is optional for local use
npm run setup                 # builds the reference DB, downloads CC0 panoramas, builds the web UI
npm start                     # http://localhost:8787 — owner setup code is printed in the log
npm run worker                # in a second terminal (or set WORKER_INLINE=1)
```

Network hosts used: `api.polyhaven.com` and `dl.polyhaven.org` (panoramas), `everyayah.com` (per-ayah recitations), the npm registry, and each platform's API host once connected.

`npm run demo` queues the demo video and the first production batch. Add `-- --run` to render in-process.

## Tests

```bash
npm test          # 40 unit/integration tests (Quran verification, accuracy engine, hooks, queue, auth,
                  # encryption, rights + publish gate, publishing with mocked platform APIs, AI manager, API security)
npm run test:e2e  # real 1080×1920 render + full QC; iPhone-viewport UI test of all pages
```

## Deployment

A single small VM or container (2+ vCPU, 4 GB RAM) is enough. Rendering runs at roughly 10–12 fps per render.

1. Put it behind HTTPS (Caddy, nginx or a managed load balancer) and set `PUBLIC_BASE_URL=https://your-domain`.
2. Set `TOKEN_ENCRYPTION_KEY` (a long random string) and `SETUP_CODE`.
3. Persist `STORAGE_DIR` on a volume and back up `storage/app.sqlite` (use SQLite `.backup` or copy it while stopped).
4. Run `npm start` and `npm run worker` under a process manager such as systemd or pm2, or use one process with `WORKER_INLINE=1`.
5. Register each platform's OAuth redirect URI: `<PUBLIC_BASE_URL>/api/social/<youtube|tiktok|instagram|facebook>/callback`.

## Platform API requirements

| Platform | What you need | Limits to know |
|---|---|---|
| YouTube Shorts | Google Cloud project with YouTube Data API v3 and YouTube Analytics API, OAuth consent screen and a Web client. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. | Uploads from an unaudited API project are locked to **private** until Google's audit. Analytics: views, average view duration and % viewed, likes, comments, shares, subscribers. No saves. |
| TikTok | TikTok for Developers app: Login Kit, Content Posting API, Display API (`video.publish`, `video.upload`, `video.list`). Set `TIKTOK_CLIENT_KEY` and `TIKTOK_CLIENT_SECRET`. | Unaudited apps post as **SELF_ONLY** (private). The public API gives views, likes, comments and shares, but **no watch time, retention or saves**. Import those from TikTok Studio exports (CSV). |
| Instagram Reels | Professional account. Meta app with Instagram API with Instagram Login (`instagram_business_basic`, `instagram_business_content_publish`, `instagram_business_manage_insights`). Set `META_APP_ID`, `META_APP_SECRET` and an https `PUBLIC_BASE_URL`. | Advanced access requires App Review. 100 API posts per 24 h. Meta fetches the video from a signed, expiring public link. Insights: views, reach, likes, comments, shares, saves, average watch time. |
| Facebook Reels | A Facebook Page. Meta app with Facebook Login (`pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `read_insights`). | App Review is required for public use. Reels must be 3–90 s. Insights: plays, average time watched, comments, shares. No saves. |
| Claude (optional) | `ANTHROPIC_API_KEY` | Without it, a curated offline library of original hooks and reflections is used. |

## Operations

- **Daily flow:**
  1. Create videos in Batch Production ("Make 5 videos today about gratitude").
  2. The worker renders and runs QC.
  3. Review them in the Review Queue (video, QC report, hooks, per-platform posts).
  4. Approve.
  5. Schedule them from the review page.
- **Rights:** go to Quran Recitations → reciter → *Record permission*. Granting statuses require evidence (who, when, what was permitted). After recording rights, use **Re-run QC** on affected projects; no re-render is needed.
- **Word highlighting:** go to Quran Recitations → source → *Word timing*. Either tap-sync each ayah (saved as human-verified) or import a cited quran-align JSON file with its origin and licence.
- **Analytics:** the worker syncs connected platforms daily, or use *Sync analytics*. Use CSV import for anything an API does not expose. A weekly report is generated every Monday.
- **Failures:** failed jobs retry with exponential backoff. Failed uploads appear under Published Videos → Upload errors, with a Retry button. Retry is refused if the platform already received the file, to prevent duplicates. Duplicate posts of the same project to the same platform are blocked.
- **Audit:** every approval, rights change, setting change and publish is recorded in Settings → Audit log.

## Data sources and licences

| Data | Source | Licence / status |
|---|---|---|
| Quran text | Tanzil Uthmani (via `@faha1999/al-quran-database`), cross-checked against Tanzil via the `quran` npm package | Tanzil terms: verbatim, with attribution |
| Saheeh International translation | Tanzil `en.sahih` | Copyrighted. QC marks commercial use as **review**. |
| Abdullah Yusuf Ali (1934) | Tanzil `en.yusufali` | Original 1934 text, treated as public domain in Canada |
| Transliteration | Tanzil `en.transliteration` | Display aid only |
| Recitations | EveryAyah.com per-ayah files | **No reuse licence granted.** Treated as unverified until you document permission from the rights holder. |
| Backgrounds | Poly Haven HDRIs | CC0 |
| Adhkar, Hisn al-Muslim, Nawawi 40 | `@kazishariar` datasets | CC BY 4.0; imported as **unverified** |
| Fonts | Amiri Quran, Amiri, Cormorant Garamond, Inter (`@fontsource`) | SIL OFL |

## Monetization notes (Canada; checked 2026-12, verify in-app)

- **YouTube Partner Program** is available in Canada.
  - Fan-funding tier: 500 subscribers, 3 uploads in 90 days, and either 3,000 watch hours or 3M Shorts views in 90 days.
  - Ad-revenue tier: 1,000 subscribers and either 4,000 watch hours or 10M Shorts views in 90 days.
  - YouTube has announced Shorts revenue-sharing changes from 2027-02-01.
  - Source: <https://support.google.com/youtube/answer/72851>
- **TikTok Creator Rewards:** Canada does not appear on the published country lists.
- **Instagram:** eligibility is shown per account in the Professional Dashboard.

The Monetization page only reports income and costs you record. It never projects or guarantees income.

## Known limitations

- **Islam Sobhi:** there is no per-ayah source for him in EveryAyah. You need an authorized recording, and upload it on the reciter's page, mark where each ayah starts and ends, then record the permission. A leading Basmala is not added for uploaded recordings, and word-by-word highlighting is not available for them yet.
- **Word-level timing:** available on the word-timed mp3quran.net recordings (import a surah on the reciter's page, CC BY 4.0). For EveryAyah recordings, use tap-sync or import a timing file.
- **Makkah/Madinah style:** requires licensed footage, which is not bundled.
- **Islamic Stories:** an optional AI voice (Kokoro-82M, Apache-2.0, run locally, no provider calls) reads the title and your own narration. It never reads the Quran or a hadith, is disclosed on screen and in captions, and needs about 330 MB for the voice model, downloaded from Hugging Face on first use. Common Islamic names have set pronunciations (`server/lib/pronounce.js`); listen to every other name before approving. Scenery is CC0 or original and sets a mood, not the real place. Each video is up to 180 s. The engine checks structure, sources and wording, not whether a cited source really says it: you confirm that when you approve.
