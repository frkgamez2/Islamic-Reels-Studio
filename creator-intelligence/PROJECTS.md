# Project audits and ranked plans (15 Dec 2026)

All four repositories were reachable with read and push access to the `claude/fervent-keller-8nyg4n` development
branch. The **real work lives on older feature branches.** `main` holds only the initial commit in three of the
four repositories.

| Repository | Most advanced branch (latest commit) | `main` | Other branches |
|---|---|---|---|
| YouTube-Production | `claude/modest-pasteur-pb2n07` (bab94d6, 15 Dec): v5 physical atmosphere, voice studio, Artemis II film | initial commit only | `local-render-pipeline` (older) |
| Shorts-Studio | `claude/quirky-planck-pu01fk` (9aaf212, 14 Dec): Voice Studio, story engines, Content Factory | initial commit only | – |
| Islamic-Reels-Studio | `claude/gallant-ramanujan-pyowkw` (e838038, 14 Dec): the full studio | initial commit only | – |
| 3D-Websites | Two lines of work. `cool-pasteur-1unkgu` (7d375c8, 15 Dec): the Nocturne and Greenline engine, with a Vercel deployment trigger. `raintech-redesign` (6da348f, 14 Dec): the Raintech client site | Raintech site (4362fb0) | `raintech-site-on-main`, `production-readiness`, `ai-asset-tools` |

**Open decision for you.** Merge each project's best branch into `main`, so new sessions start from the real code.
I have not done it: it changes your default branches, and for 3D-Websites it may affect Vercel deployments.

---

## Shorts-Studio
**Purpose:** a rights-aware short-form factory with three engines (Creator Clipping, Roblox Story Studio, Original
Story Factory) plus Documentary narration, and a phone dashboard.

**Works (tested in the repo):**
- Transcription, sound-event and emotion models, and moment scoring.
- Speaker-aware 9:16 reframing and word-highlight captions.
- SFX, music bed, −14 LUFS mastering and 15+ QC checks.
- Review queue, campaigns, publishing clients (mocked), learning engine.
- Kokoro voice (UTMOS 4.2–4.5), story engine with 20+ hooks per story.

**The biggest gap, which you named:** Roblox Story Studio produced **narration over gameplay footage**. With no
licensed Roblox footage available, the test renders used *procedural stand-in clips*. It had no characters, sets or
acting: effectively a slideshow.

**Done this session: World3D, a real 3D story-film engine** (`shorts_studio/world3d/`):
- Original blocky avatars:
  - R15-style joints (shoulders, elbows, hips, knees).
  - Face decals with 7 expressions, blinking and lip-flap during speech.
  - Hair styles, caps, glasses, clothing designs.
- Platform-style name tags and **bubble chat with typing reveal**, kept inside the safe area. A friend-request
  notification card.
- Sets:
  - A procedural town: houses with porches, windows that glow at dusk, shingles and siding, fences, mailboxes,
    trees, street lamps, parked cars, sidewalks, a road with lane markings.
  - A park plaza with a fountain.
  - A furnished dining room: table, chairs, cake with flickering candles, name card, framed photo, pendant lamp.
- Background players wander the sidewalks, so the server feels alive.
- Lighting:
  - Time-of-day looks (day, golden, dusk, night).
  - ACES tone mapping and soft shadows that follow the camera.
  - Interior spot, window and fill lights.
- Ten camera rigs with handheld drift: establish, wide, dolly-in, close-up, over-the-shoulder, two-shot, follow,
  behind, insert, pull-back.
- Animations: walk, run, talk, gesture, wave, cheer, jump, sit, sit-talk, shrug, think, sad, freeze, point.
- Director:
  - Maps each narrated line to planned shots.
  - Word-synced chat and toasts.
  - Automatic coverage for unplanned lines.
- Factory integration: a story with a `world3d` plan renders as a film instead of over gameplay. Rights are
  recorded as an original render.
- Deterministic parallel renderer: one browser per worker. The full 43 s story (1080×1920, 30 fps) took 9.4 minutes
  end to end here (voice + 3D render + mix + QC) on CPU-only software WebGL. A GPU host is much faster.
- Camera safety: interior and street clamps, automatic open-side choice, a `fixed` rig, a camera fill light, and
  hero name tags that never overlap.
- Tests: 3 new unit tests plus 1 slow render test. Full fast suite: 266 passed, 3 skipped.
- **End-to-end evidence:** the first full render FAILED QC (black frames 28.5–31.8 s: the camera was outside the
  dining room; plus a dark, badly framed dusk shot). Both were fixed and checked with stills, then re-rendered.
  Second run: **QC passed, 0 issues**, 43.3 s, −14.0 LUFS, 18 shots over 5 scenes, 4 whooshes, 1 impact.
  Known limit here: word timing is distributed rather than Whisper-aligned (Hugging Face is blocked in this cloud
  session). Alignment works on your own server.

**Ranked next steps**
| # | Improvement | Impact | Effort | Needs approval? |
|---|---|---|---|---|
| 1 | Scene plans for the other 3 Roblox stories, plus an LLM "director" that writes plans for new stories (Claude writer already wired, OFF) | Very high | Medium | Paid LLM use: yes |
| 2 | More sets: school (classroom, hallway, lockers), shop interior, bedroom, night street, obby course | Very high | Medium | No |
| 3 | Character polish: skinned meshes with mocap clips (Mixamo-style; check the licence), hand poses, layered clothing | High | High | No |
| 4 | Post look: depth of field, bloom on practicals, colour grade per mood, subtle grain | High | Low | No |
| 5 | Serif-accent caption style and word-synced stamps (TECHNIQUES 10.1, 3.2) for all engines | Medium | Low | No |
| 6 | Creator Clipping: "unoriginal content" risk score (REF 5) plus diarization (pyannote) | Medium | Medium | HF token |
| 7 | Visual-change-interval QC metric | Medium | Low | No |

## YouTube-Production
**Purpose:** a cloud-first documentary studio:
- Research, then quote-verified fact-check, then script, then packaging.
- A free local render: Kokoro voice, licensed NASA and Wikimedia footage, three.js reconstructions, a composed
  score, QC.
- An iPhone PWA dashboard.

**Works:**
- Phase 1, the render pipeline and the Artemis II documentary with its Short: 194 shots, 57% real NASA footage.
- 3D engine v5: Rayleigh, Mie and ozone atmosphere, a spectral ocean.
- A voice studio with 28 voices and 15 styles.
- Master QC.

**Gaps:**
- Thumbnails are not photoreal (Phase 2).
- No YouTube OAuth, analytics ingestion or Test & Compare.
- Hero 3D shots are still real-time quality: no Blender path.
- Footage sourcing covers NASA and Wikimedia only.
- No vidIQ.

**Ranked plan**
| # | Improvement | Impact | Effort | Approval |
|---|---|---|---|---|
| 1 | Connect vidIQ, then the weekly diagnosis loop (INTEGRATIONS.md) | Very high | Low once connected | You connect it |
| 2 | Retention devices from the references: progress rail, verdict bar, word-synced stamps, chapter questions | High | Low | No |
| 3 | Packaging check: the title promise must be delivered by minute 1; thumbnail ≤ 4 words, legible at 120 px | High | Low | No |
| 4 | Blender hero-shot path (EEVEE or Cycles), composited in Remotion | High | High | No |
| 5 | More licensed archives: Library of Congress, NOAA, ESA (CC BY-SA IGO), Pexels and Pixabay licences | High | Medium | No |
| 6 | YouTube OAuth plus Analytics ingestion (read-only scopes first) | High | Medium | OAuth consent |

## Islamic-Reels-Studio
**Purpose:** Quran recitation reels with verified Arabic and translations, exact verse timing from per-ayah audio,
respectful visuals, a hadith review gate, publishing approval and an analytics manager.

**Works:**
- Verified Tanzil database (6,236 ayahs, cross-checked).
- An accuracy engine that blocks invented attributions.
- Rights gates: EveryAyah recordings stay *unverified* until you add licence evidence.
- 8 CC0 visual styles, a Chromium renderer and QC.
- Manual approval ON by default.

**Gaps:**
- Word-level highlighting needs a cited timing file, or human tap-sync.
- Visuals are atmospheric only (sky, ocean, rain).
- No live platform test.
- Reciter licences are not yet evidenced.

**Ranked plan**
| # | Improvement | Impact | Effort | Approval |
|---|---|---|---|---|
| 1 | Get written permission or confirm licences for 2–3 reciters, so reels can actually publish | Very high | Your outreach | You |
| 2 | Import cited word-timing data (quran-align / QUL, licence-checked), giving word-by-word highlighting | High | Medium | No |
| 3 | Visual upgrade: slow parallax 3D landscapes (World3D-style lighting, no figures), calligraphic title cards | High | Medium | No |
| 4 | Respectful hook library (reflection questions, context lines), with every hook screened by the accuracy engine | Medium | Low | No |
| 5 | Live publishing test on one account, kept on manual approval | Medium | Low | OAuth |

## 3D-Websites
**Purpose:** premium 3D marketing sites. Next.js 16, R3F, GSAP and Lenis, with a quality gate and rubric.

**Works:**
- Nocturne (studio site) and Greenline (irrigation demo) on one engine, with adaptive quality and an automated
  gate.
- Raintech client site, in several versions.

**Gaps:**
- Greenline scores originality **3/5** (below the delivery bar).
- No real-phone motion check.
- Branch sprawl (5 branches).
- The Raintech site and engine are separate lines of work.

**Ranked plan**
| # | Improvement | Impact | Effort | Approval |
|---|---|---|---|---|
| 1 | Decide the canonical branch per site and merge (no deploy changes without you) | High | Low | **Yes** |
| 2 | Greenline originality fix: full-bleed photoreal stills between scenes instead of glass cards; real trunk and branch meshes | High | Medium | No |
| 3 | Real-device check (iPhone): frame times and thermals on the motion-heavy sections | High | Low | Needs your phone |
| 4 | Conversion: sticky call bar on mobile, proof next to every CTA, 3-field estimate form | Medium | Low | No |
| 5 | Lighthouse budget in the gate (LCP < 2.5 s, CLS < 0.1) | Medium | Low | No |

---

## Change log
- **15 Dec 2026, Shorts-Studio** (`claude/fervent-keller-8nyg4n`):
  - Fast-forwarded to `quirky-planck`.
  - Added World3D, plus a scene plan for "Grandma Wants You Home for Dinner".
  - Factory integration, tests, and the knowledge base.
  - E2E: run 1 failed QC (black shot); fixed; run 2 passed QC with 0 issues.
- **15 Dec 2026, all four repositories:** `creator-intelligence/` knowledge base added on
  `claude/fervent-keller-8nyg4n`.
- **15 Dec 2026 (session 2), research applied** (all on `claude/fervent-keller-8nyg4n`, tested):
  - **Shorts-Studio:**
    - Free rule-based World3D scene planner; Roblox stories auto-plan at render time.
    - Visual-change-interval QC (`visual_static` warning, TECHNIQUES 3.1). The World3D films measure about 2 s.
    - `editorial` caption style with an italic serif key word (TECHNIQUES 10.1).
    - Fast suite: 274 passed.
  - **YouTube-Production:**
    - Thumbnail text check: at most 4 words, legible at 120 px, not a copy of the title.
    - Title-promise check: a key word of the title must be spoken in the first minute (TECHNIQUES 11, plan item 3).
    - 175 tests pass.
  - **Islamic-Reels-Studio:** the accuracy engine now screens reference viral formats used on worship or scripture.
    - Fail: "fact or hype" verdicts, "stop scrolling" pressure.
    - Review: "don't recite … unless", "you're praying it wrong".
    - 41 tests pass.
  - **3D-Websites:** no code change. The working branch sits on the RainTech site, which is excluded from this
    mission. Engine work (Greenline originality, Lighthouse budget) needs your choice of base branch
    (`cool-pasteur-1unkgu`).
