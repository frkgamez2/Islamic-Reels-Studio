# Instagram → implementation traceability (20 Dec 2026)

**What this is:** every Instagram link you sent (37 unique as of 21 Dec: rows 1–34 plus sections #35–#37 at the end; audit in IG-RESEARCH.md), what made each one work, and where a technique from it
became a real change in a project. Each change has a commit and the evidence behind it.

**How each reference was examined**
- **23 videos:** downloaded and measured locally with ffmpeg: hard cuts (scene-change detection), mean shot length,
  loudness, and spoken words/sec from the transcripts.
- Then one craft pass per video: an 8-frame contact sheet, the full audio, the caption and the metrics went to
  Gemini through the free router, batched 4 videos per request (6 requests in total, $0).
- **9 carousels and image posts:** read from their slides (see REFERENCES-REGISTER-2.md).
- **2 posts are still partial (DhBEbsItoAn, DhDJ3HEDXGz):** they are not presented as fully analysed.
- The "Hook / Captions / Sound" lines below come from that craft pass (what the model saw and heard). The
  "Measured" line is computed and exact.

**What the measurements show across the 23 videos**
- Loudness is −14.1 to −14.3 LUFS on all but one (−16.1).
- Speech runs at 2.5–4.4 words/s; most are 3.2–4.3.
- The fast, high-retention reels change picture every 1.7–3.9 s (Dbn6ElTvw_W 1.74 s, DfYTnaJFcMP 2.69 s, DZfrJJguRhM 3.31 s,
  DhCtH-FIiB1 3.36 s, DeZzNXlTELF 3.86 s).
- The single-take reels (Dg8FK_hIf0u, Dfzd8TCsJaV, Dgm0Y4iC3OM) have no hard cuts. They keep moving with constant
  push-ins and pop-up graphics instead.

## Technique → project → change → evidence

| # | Technique (what made the references work) | From | Project | Actual change | Evidence |
|---|---|---|---|---|---|
| T1 | Open on a concrete specific (a figure, date or name) in the first line, never a stock question | De5dsuzDx6X "25.4M", Df6eD4Qo10R "$20 plan", DgKlzubI_6J "24 things", Dg8FK_hIf0u "$129", DfS0VWCCjNr "700k views", DfkSMrXS0l7 "1k stars", DgqWmB1kxBq "$452,000" | YouTube-Production | Script QC: new `cliche_hook` and `vague_hook` warnings (commit 1b7832a) | 2 new tests; unit suite 146 pass |
| T1 | (same) | (same) | Shorts-Studio | Hook scoring rewards a figure that is really in the story, never an invented one (780c917) | test_concrete_number…; 303 pass |
| T2 | The picture changes every ~2–4 s, cut on words | Dbn6ElTvw_W, DfYTnaJFcMP, DhCtH-FIiB1, DeZzNXlTELF (measured) | Shorts-Studio | 3D director splits camera set-ups over 3.8 s into alternating framings, cut on word starts (fdde366) | Rendered 29 s 3D film: 8 shots (longest 6.0 s) → 11 shots (longest 4.6 s, mean 2.6 s); new test; 304 pass |
| T2 | (same) | (same) | YouTube-Production | Already met: 4.2 s beats for long-form and 2.3 s for Shorts (`src/render/shots.ts`). No change | Code check; the review sheet shows a framing change per beat |
| T3 | Kinetic captions, 1–3 words per card, one key word in an accent colour | 15 of 23 videos (e.g. DfLyXqDMoDR, DhCgPjEy7u_, Dg5csckvaOk, DgL4IsIu-YO) | Shorts-Studio, YouTube-Production | Already implemented (`media/captions.py` key-word accent; YouTube purple key word). Shorts words now land exactly: their times come from the Kokoro voice's own phoneme durations (7473a84) | Visible in the YouTube render sheet (.agent/review) |
| T3 | (same) | (same) | Islamic-Reels-Studio | Word-level highlighting from the CC BY 4.0 quran-word-align dataset (Voltaro Studio, on mp3quran.net recordings), imported only where every word matches the Tanzil text letter for letter, in order, with rising times; credit added to the reel and QC flags low-confidence words (04c0aad). Timings are never moved onto other recordings | Alafasy, all 114 surahs: 5,799 of 6,236 ayahs accepted (431 had repeated words, 6 edition differences); 59 tests pass. **Rendered 21 Dec** (host allowed): Surah Ash-Sharh 94:1–8 from mp3quran Alafasy, 42.5 s, −13.9 LUFS; QC passes text (27/27 words), references, translation, verse boundaries and word-timing source (0 low-confidence words); the gold word follows the recitation in the frames checked. Publishing stays blocked until the reciter's permission is recorded |
| T4 | The picture must prove the line being said (proof panel, analytics on screen) | DeZzNXlTELF (top-half proof panel), DfsPYGvCQ3N (real retention charts) | YouTube-Production | Pictures from the wrong story phase are rejected: aftermath photos in earlier scenes (745549a), and chapter cards over another phase's footage ("Return" over launch, 1b7832a) | Found in the real render; tests "keeps aftermath pictures…" and "chapter card backdrop" |
| T5 | Delivery loudness of about −14 LUFS | all 23 (measured) | YouTube, Islamic | Already met. No change | YouTube review render −14.3 LUFS; Islamic full reel −14.0 LUFS (measured 20 Dec) |
| T7 | Flat illustrated silhouette looks | DgP9J2aE5H6 (5/5 slides), Dg5csckvaOk | Islamic-Reels-Studio | 4 original procedural looks (1bb90fb); brighter night palette and licence QC for own art (35c9cdd) | Full 40.5 s reel of Surah Ash-Sharh rendered and inspected; 53 tests pass |
| T8 | Repurpose a long video into a companion Short | DeuHGI5iRW9 (clip finder), DgqWmB1kxBq (mistake 4, "make a Part 2") | YouTube-Production | The output-review workflow now also renders companion Short #1 and commits its sheet (1b7832a) | GitHub Actions run on 1b7832a; result in .agent/review/youtube-short.md |
| T9 | Find where viewers drop off, then fix that moment | DfsPYGvCQ3N, DfYTnaJFcMP, DfS0VWCCjNr | Shorts-Studio | `analytics/retention.py` (19 Dec, earlier round) | Its tests |
| T10 | Deliver the title's promise in minute 1 | DgqWmB1kxBq (mistake 2) | YouTube-Production | Already implemented (`checkTitlePromise`) | Existing tests |
| T11 | Send the model less context | Df6eD4Qo10R (Graphify), Dbn6ElTvw_W (Headroom) | coding agent | Already covered by Aider's repo map | — |
| T12 | Free multi-provider failover | DhCtH-FIiB1, DeZzNXlTELF (FreeLLMAPI) | Router | Models with 0 successes in 6 h (≥4 tries) are tried last; a 100 s budget stops a chain of slow failures (worker.js). Identical requests in flight share one upstream call, temperature-0 repeats are cached for 2 min, and each attempt's timeout is learned from the model's own successful latencies (12–45 s instead of a flat 45 s). **Not deployed:** deploying changes production and needs your OK | `test-routing.mjs` and `test-efficiency.mjs` (offline, mocked network): PASS. 3 identical concurrent requests → 1 upstream call. 21 Dec: requests too big for a model's per-minute token cap are skipped (estimate learned from its 413 replies), /status lists failure causes for 24 h, and the 3 clients give up after 130 s (`test-sizing.mjs` PASS). Fault-injection `test-failover.mjs`: 21/21 (rate limit, daily quota ×3, outage, timeout, retired model, bad key, all down, malformed request, Anthropic format, streaming), and all four project clients answered through a simulated failover (`sim-server.mjs`). Malformed requests now stop after 2 providers |
| T13 | Skeptic/expert dialogue that restates each claim as a payoff | DeZzNXlTELF | YouTube-Production | Companion Shorts can render as a dialogue (`--dialogue`): fact-free skeptic questions in a second Kokoro voice between the verbatim, verified expert lines. The review workflow renders Short #1 this way (ded4511). Only the structure is used; none of that reel's characters | 2 tests (expert lines unchanged and in order; questions carry no figures or names, no repeats); unit suite 153 pass. Skeptic lines now show as a chat bubble, never split, without key-word emphasis (dcdd767) |
| T14 | Design rule packs and premium UI prompt libraries | DZfrJJguRhM, DewmsCTtljp, DgZmaH7iKml, DgvJia0CJHx | 3D-Websites | **Not applied:** RainTech keeps its Base44 direction (no competing redesign), and the delivery gate already enforces type, palette and contrast | Gate and axe results, 19–20 Dec |
| T15 | On-screen promise and progress: headline at the start, a progress bar, boxed key words | DfLyXqDMoDR, DeuHGI5iRW9, DewmsCTtljp, DgZmaH7iKml (headline); Dgt3Ed8tHuN (progress); DhCtH-FIiB1, DgL4IsIu-YO, Df6eD4Qo10R (pill) | Shorts-Studio | Story renders get a 2.8 s title headline and a top progress bar; clips get the bar; new `pill` caption style with a dark backing box (ec26418). YouTube Shorts already had both a progress line and the hook on screen; Islamic already shows ayah progress dots | Rendered test frame shows all three; 3 new tests; suite 317 pass |
| T16 | Speech pace 2.5–4.4 words/s | all 23 videos (measured) | YouTube-Production | QC measures words/s on every render and warns outside the range (68476a2) | Test; unit suite 164 pass. Real review Short measured 2.37 words/s (warning), so Shorts now narrate at Kokoro speed 1.12 (256583a): re-rendered 2.56 words/s, no warning, 47.4 s, −14.2 LUFS, QC PASSED |
| T17 | Companion carousel: big-figure cover, one point per slide, slide counter | DgNd6ydkU1I, Dgxk0t1k1R7, DgVW9IukYda, DgkT91bE1ul, Dg2hLhAmGi2, DgP9J2aE5H6 | YouTube-Production, Islamic-Reels-Studio | `npm run carousel`: YouTube slides quote the script verbatim (eb288dd); Islamic slides are one verified ayah each, with translation, reference and a sources slide (276c22a). No call to action | Rendered: Apollo 11 (5 slides, cover "384,400 KM") and Surah Ash-Sharh 94:1–8 (10 slides); 3 + 3 tests |
| T18 | Every hit has a sound: soft click when text pops in | DgL4IsIu-YO, DfLyXqDMoDR, DeuHGI5iRW9, DfYTnaJFcMP | YouTube-Production | Tick on lower thirds and title cards (26fa9d2). Shorts already had whooshes and emphasis hits. Islamic: deliberately no SFX or music under recitation | Test; unit suite 168 pass |
| T19 | Pick the 3D material for what the brand should feel like, never a default grey | De7qogiuoD5 | 3D-Websites | `materialForBrand(brief)`: frosted glass / brushed metal / soft matte / liquid chrome / gold / ceramic, with the words that decided it and a default-grey check; `BrushedMetalMaterial` and `BrandMaterial` presets (d6e2d8f, render in docs/brand-materials.png, 7460b98) | Six materials rendered under one light (docs/brand-materials.png); 3 tests; test:ai 6 pass; tsc clean |

**Deliberately not adopted**
- Comment-for-DM calls to action (13 references): we don't publish.
- Meme characters and game footage owned by others (DeZzNXlTELF).
- Growth and star-count claims (e.g. the "150K stars" in Df6eD4Qo10R; the screen shows 14.4K forks).

**Found by testing real outputs (not from Instagram)**
- Islamic-Reels-Studio showed the Basmala fused into ayah 1 of 112 surahs. Fixed in 35c9cdd and tested on all 114.

## Per-link checklist (all 34 references, 21 Dec 2026)
Status: **Implemented** = every useful technique from it is built and tested in the commits named. **Partly accessible** =
built from what could be seen; the limitation is stated. Not adopted: comment-for-DM calls to action, third-party
characters, unverifiable growth claims.

| # | Link | Access | Useful techniques → where built | Status |
|---|---|---|---|---|
| 1 | DZfrJJguRhM | video, full | key-word captions T3; ~3.3 s cuts T2 (fdde366); −14 LUFS T5. Design rule packs T14 deliberately not applied | Implemented |
| 2 | Dbn6ElTvw_W | video, full | 1.7 s cuts T2 (fdde366); serif-italic key word (Shorts `editorial` style); send less context T11 | Implemented |
| 3 | De5dsuzDx6X | video, full | concrete-figure hook T1 (1b7832a, 780c917); slow push-ins (YouTube shots) | Implemented |
| 4 | DeZzNXlTELF | video, full | skeptic/expert dialogue T13 (ded4511, dcdd767); proof on screen T4 (745549a, 1b7832a); free failover T12 | Implemented |
| 5 | DeuHGI5iRW9 | video, full | companion Short T8 (1b7832a); top headline T15 (ec26418); UI click sound T18 (26fa9d2) | Implemented |
| 6 | DewmsCTtljp | video, full | title on screen at the start T15 (ec26418). Prompt library T14 not applied | Implemented |
| 7 | Df6eD4Qo10R | video, full | figure hook T1; boxed key words T15 (ec26418); less context T11 | Implemented |
| 8 | DfLyXqDMoDR | video, full | word-by-word captions T3; headline T15; sound on every hit T18 (26fa9d2) | Implemented |
| 9 | DfS0VWCCjNr | video, full | figure hook T1; retention diagnosis T9; −14 LUFS T5 | Implemented |
| 10 | DfYTnaJFcMP | video, full | 2.7 s cuts T2; retention T9; notification-style click T18 | Implemented |
| 11 | DfkSMrXS0l7 | video, full | figure hook T1; continuous shot kept moving (push-ins); recurring character (Shorts 3D cast). Star-count claims not adopted | Implemented |
| 12 | DfsPYGvCQ3N | video, full | drop-off diagnosis T9; real data as proof T4 | Implemented |
| 13 | Dfzd8TCsJaV | video, full | single take with push-ins (YouTube shots, Islamic camera zoom); 2–4 word kinetic captions T3 | Implemented |
| 14 | Dg5csckvaOk | video, full | word-by-word highlight for Islamic T3 (04c0aad; real render 21 Dec, QC text/timing pass); illustrated looks T7. View-count hooks not used for Quran content | Implemented |
| 15 | Dg8FK_hIf0u | video, full | figure hook T1; character-driven 3D explainer (Shorts 3D film, 4cec3a3) | Implemented |
| 16 | DgKlzubI_6J | video, full | figure hook T1. Its split-screen list and music-only format fit none of the projects | Implemented (rest not applicable) |
| 17 | DgL4IsIu-YO | video, full | pill key words T15; pop sounds on text T18; problem→proof structure T10 | Implemented |
| 18 | DgZmaH7iKml | video, full | static top header T15. UI prompt library T14 not applied | Implemented |
| 19 | Dgm0Y4iC3OM | video, full | curiosity hook without vague questions (T1 `vague_hook` QC); 3D globe (YouTube Globe.tsx) | Implemented |
| 20 | Dgt3Ed8tHuN | video, full | progress indicators T15 (Shorts ec26418; YouTube Short progress line; Islamic ayah dots) | Implemented |
| 21 | DgvJia0CJHx | image, full | design catalogue: T14 not applied (RainTech keeps its Base44 direction) | Not applicable |
| 22 | DhCgPjEy7u_ | video, full | word-by-word captions with a highlight colour T3 | Implemented |
| 23 | DhCtH-FIiB1 | video, full | free multi-provider failover T12 (test-failover 21/21); backing-pill captions T15; ~3 s cuts T2 | Implemented (router deploy awaits your OK) |
| 24 | DgNd6ydkU1I | carousel 13/13 | companion carousel T17 (eb288dd, 276c22a); repo list → TOOLS.md | Implemented |
| 25 | Dgxk0t1k1R7 | carousel 9/9 | weekly analytics review → `channel:plan` (f318c1b); carousel layout T17 | Implemented |
| 26 | DgVW9IukYda | carousel 9/9 | outlier "model a channel" from real data only (f318c1b); carousel T17 | Implemented |
| 27 | DgkT91bE1ul | carousel 7/7 | cover + counter layout T17 | Implemented |
| 28 | Dg2hLhAmGi2 | carousel 12/12 | cover + one item per slide T17 (its CTA not adopted) | Implemented |
| 29 | DgP9J2aE5H6 | carousel 5/5 | 4 illustrated looks T7 (1bb90fb, 35c9cdd); Islamic carousel T17 (276c22a) | Implemented |
| 30 | DgqWmB1kxBq | post 9/9 | lessons → T1, T8, T10; proven topics and thumbnail refresh / Part 2 (f318c1b) | Implemented (real data needs your API key or Studio CSV) |
| 31 | DhBEbsItoAn | carousel, **3 slides only** (rest behind login) | repos seen (hyperframes, OpenMontage, video-use) recorded in TOOLS.md; nothing else visible to build from | Partly accessible |
| 33 | De7qogiuoD5 | video, full (30 s, 6 cuts, −14.1 LUFS; added 21 Dec) | material chosen for the brand T19 (d6e2d8f); title text at the start T15. Its comment-for-link call to action and paid prompt library not adopted | Implemented |
| 32 | DhDJ3HEDXGz | image post, **cover and caption only** (login wall, then 429) | "Eight AI teams" caption only; no technique visible | Partly accessible |
| 34 | Dgpuo65qB5q | video, full (34.9 s, embed route; added 21 Dec) | reference-first build: start a new site from the closest existing design for its industry → `designReference(brief)` in 3D-Websites (5be58e6, 935b1dc, **built by the free agent** in run 50731230564; test:ai 10 pass, tsc clean). Shorts got the matching T16 pace check (b385a6c). The promoted "motionsites" skill is not installed (original repo not found, copies carry no clear licence); comment-for-guide CTA not adopted | Implemented |

## Carousels and image posts (9)
- **Fully read (7):** DgNd6ydkU1I, Dgxk0t1k1R7, DgVW9IukYda (REFERENCES.md); DgkT91bE1ul 7/7, Dg2hLhAmGi2 12/12, DgP9J2aE5H6 5/5,
  DgqWmB1kxBq 9/9.
  - Craft they share: the cover is one big figure plus a two-line promise, then one item per slide with a visible slide counter.
  - DgqWmB1kxBq's 5 lessons are mapped to T1, T8 and T10. Its lessons 1 and 5 are now built from real data only (f318c1b):
    - **Proven topics:** topic scoring gains a "Proven" signal from public YouTube Data API numbers: a competitor video counts as
      an outlier at 3× or more its channel's average views. With no API data the signal is left empty, not guessed.
    - **Thumbnail refresh / Part 2:** `npm run channel:plan -- studio.csv` reads your own YouTube Studio export. It flags
      videos that hold viewers but have low CTR (new thumbnail), and hits worth a Part 2. It needs at least 5 rated videos.
- **Partial (2):**
  - DhBEbsItoAn: 3 slides seen; the rest need a login.
  - DhDJ3HEDXGz: cover and caption only; Instagram returned 429 on retry.

## Per-video craft breakdown (23 videos)

### DZfrJJguRhM
- **Measured:** 36.4 s · 10 hard cuts · mean shot 3.31 s · first cut 3.27 s · -14.2 LUFS · 3.85 spoken words/s
- **Hook (0–2 s):** A person holding a microphone in front of a neon-lit setup starts talking about building stunning websites using Claude code.
- **Structure:** 0-3s: Hook + intro to UI/UX Pro Max skill → 3-17s: Step 1 & 2 instructions for UI and MCP server → 17-31s: Step 3 instructions and final result benefits → 31-36s: Call to action
- **Pacing / editing:** Fast and steady with consistent medium shot delivery and screen recordings cutting in and out. Clean hard cuts between speaker and screen shares, smooth scaling of screen recordings, good audio synchronization.
- **Visuals:** Medium shot of a speaker with glasses and striped shirt, intercut with GitHub and terminal screen recordings showing code and web development interfaces.
- **Captions:** Auto-generated style, 1-3 words per card, white text with occasional yellow highlight on key words, centered above speaker.
- **Sound:** Upbeat electronic background music, clear vocal delivery via lavalier microphone (-14.2 LUFS), moderate pacing (3.85 wps).
- **Story / presentation:** Problem-solution tutorial showing how to use Claude code with specific plugins to quickly build professional websites. Confident, direct-to-camera tutorial style with clear hand gestures.
- **Why it works:** It combines an attention-grabbing hook about modern AI capabilities with actionable step-by-step developer instructions. The rapid switching between speaker and screen recordings maintains high viewer retention.
- **Techniques applied from it:** T3

### Dbn6ElTvw_W
- **Measured:** 57.4 s · 32 hard cuts · mean shot 1.74 s · first cut 1.2 s · -14.2 LUFS · 3.76 spoken words/s
- **Hook (0–2 s):** A graphic showing 'THE FIRST LIMIT' with animated rocket and app icons.
- **Structure:** 0-3s: Intro hook about Claude code plugins → 3-16s: OmniRoute plugin overview → 16-23s: Claude-mem plugin overview → 23-32s: Headroom plugin overview → 32-45s: Claude code setup plugin overview → 45-57s: Task observer plugin and CTA
- **Pacing / editing:** Very rapid, high-density delivery with frequent visual changes and text animations. Fast-paced cuts every 1-2 seconds, dynamic zoom-ins, animated title cards with serif typography.
- **Visuals:** Alternating between minimalist typographic icon cards and a person speaking directly to the camera in front of a microphone.
- **Captions:** Italicized serif captions positioned centrally or at the bottom, highlighting key terms.
- **Sound:** Subtle background beat, crisp vocal track, clean audio mixing.
- **Story / presentation:** Comprehensive guide breaking down five essential plugins to supercharge Claude code without hitting limits. Informative, fast-paced tech reviewer style.
- **Why it works:** Structured listicle format ('Top 5') keeps viewers watching through to the end to get all the items. High production value with clean graphic design assets builds instant authority.
- **Techniques applied from it:** T2, T3, T11

### De5dsuzDx6X
- **Measured:** 36.4 s · 3 hard cuts · mean shot 9.1 s · first cut 3.8 s · -14.2 LUFS · 4.2 spoken words/s
- **Hook (0–2 s):** A large '25.4M' view metric graphic with mobile app UI previews.
- **Structure:** 0-4s: Hook highlighting viral view counts of animated explainers → 4-13s: Case study breakdown of a 20-minute AI-generated explainer → 13-25s: Explanation of automated script, animation, and voiceover → 25-36s: Partnership mention and CTA to comment 'EXPLAINER'
- **Pacing / editing:** Measured and confident with longer lingering shots on the speaker interspersed with UI mockups. Clean cuts, slow zooms on speaker, elegant gold and dark theme graphic overlays.
- **Visuals:** Speaker in a warm-lit room with a laptop, overlaid with sleek mobile app wireframes and audio waveform graphics.
- **Captions:** Minimalist white and gold text accents on dark background cards.
- **Sound:** Professional voiceover sample demonstration ('Fish Audio Drama 3'), light background track.
- **Story / presentation:** Success story framework demonstrating how a single AI tool enabled the creation of viral animated explainer videos. Casual expert sharing insider growth tactics.
- **Why it works:** Leverages impressive social proof (32 million views) right at the start to establish massive credibility. The promise of duplicating this workflow easily drives high comment engagement.
- **Techniques applied from it:** T1

### DeZzNXlTELF
- **Measured:** 65.6 s · 16 hard cuts · mean shot 3.86 s · first cut 1.5 s · -14.1 LUFS · 4.25 spoken words/s
- **Hook (0–2 s):** A clip showing a messy desk and a rapid transition into a Minecraft parkour background with Peter Griffin.
- **Structure:** 0-4s: Hook questioning Claude code limits → 4-13s: Free LLM API plugin introduction → 13-25s: Strix app security plugin breakdown → 25-38s: Claude-mem and Headroom explanations → 38-52s: Fourth agent plugin overview → 52-65s: Setup plugin and wrap-up CTA
- **Pacing / editing:** Energetic dialogue accompanied by fast-paced visual shifts and meme elements. Fast cuts, meme character overlays, dynamic text callouts.
- **Visuals:** Split-screen / background gameplay of Minecraft parkour with animated characters (Stewie and Peter Griffin) paired with screen shares.
- **Captions:** Bold sans-serif captions with color highlights on key words, centered prominently.
- **Sound:** Upbeat background music, clear synthesized or voice-altered dialogue.
- **Story / presentation:** Entertaining tech tutorial disguised as a meme-heavy conversation about optimizing developer tools. Humorous, fast-moving explainer format tailored for short-form platforms.
- **Why it works:** Pairing dense technical developer advice with Minecraft gameplay and recognizable cartoon characters maximizes viewer retention. The rapid pacing keeps the audience engaged across a longer duration.
- **Techniques applied from it:** T2, T3, T4, T12

### DeuHGI5iRW9
- **Measured:** 50.5 s · 6 hard cuts · mean shot 7.21 s · first cut 9.73 s · -14.3 LUFS · 4.42 spoken words/s
- **Hook (0–2 s):** A creator stands in front of a shelf and desk, saying "Claude can now clip all your videos for you" alongside a B-roll screen recording and top caption "Fact or Hype?".
- **Structure:** 0:00 - 0:11: Hook and demonstration of clipping interface with YouTube link. → 0:11 - 0:26: Explanation of cloning and running the tool on a podcast episode. → 0:26 - 0:35: Waiting period and review of generated clips. → 0:35 - 0:50: Review of specific clips and final verdict/call to action.
- **Pacing / editing:** Moderate conversational pace with periodic jump cuts to keep momentum during tool demonstrations. Clean hard cuts between talking head and screen overlays with minimal motion graphics, relying on screen recordings for detail.
- **Visuals:** Alternates between a talking-head shot of the creator in a warm-toned room and screen recordings/mockups showing the Claude clipping interface.
- **Captions:** style: Subtle top banner ("Fact or Hype?") and checkboxes ("FACT" vs "HYPE") flanking the screen overlays.; words per card: 1-3 words in checkbox labels; full sentences in spoken audio.; colour emphasis: Black and white with red branding accents.; position: Top centre and mid-screen framing.
- **Sound:** music: Upbeat, rhythmic electronic background track.; SFX: Subtle interface clicks and transitions.; voice tone: Casual, energetic, and authoritative tech reviewer.; silence: Not observable.
- **Story / presentation:** Demonstrates a new workflow step-by-step, building anticipation while waiting for results and concluding with an enthusiastic personal review. Direct-to-camera presenter combining personal credibility with software screencasts.
- **Why it works:** The reel effectively builds curiosity by demonstrating a complex workflow in real-time, using split-screen recordings alongside personal reactions to maintain viewer engagement. The structured narrative from problem to test to result keeps retention high throughout the 50-second duration.
- **Techniques applied from it:** T8

### DewmsCTtljp
- **Measured:** 22.4 s · 2 hard cuts · mean shot 7.47 s · first cut 0.03 s · -14.1 LUFS · 3.3 spoken words/s
- **Hook (0–2 s):** The creator opens with a laptop screen recording showing a dark-mode web builder and title text "How I build sites like these in 5 minutes 🔥".
- **Structure:** 0:00 - 0:05: Introduction of the rapid website creation tool. → 0:05 - 0:14: Demonstration of pasting prompts into the AI tool. → 0:14 - 0:22: Showcase of ready-made vaults, styles, and final output variety.
- **Pacing / editing:** Fast-paced screen demonstration synchronized with a continuous voiceover. Smooth cuts between UI screens with subtle zoom effects on specific features.
- **Visuals:** First-person perspective of hands typing and navigating a laptop screen displaying modern dark-mode AI design tools.
- **Captions:** style: Minimalist white sans-serif text overlaid directly onto screen recordings.; words per card: 1-4 words.; colour emphasis: White text on dark UI backgrounds.; position: Centered or top-left framing.
- **Sound:** music: Lofi ambient background track.; SFX: Keyboard typing and interface swishes.; voice tone: Calm, confident, and tutorial-style.; silence: Not observable.
- **Story / presentation:** Positions the tool as a cheat code for high-end web design, moving rapidly from concept to finished result. Screen-share focused tutorial with hands visible on keyboard.
- **Why it works:** By pairing a bold speed claim ("5 minutes") with immediate visual proof via screen recordings, the reel captures attention instantly. The concise pacing and clean UI typography keep the tutorial digestible and engaging.
- **Techniques applied from it:** T14

### Df6eD4Qo10R
- **Measured:** 34.0 s · 2 hard cuts · mean shot 11.35 s · first cut 13.4 s · -14.1 LUFS · — spoken words/s
- **Hook (0–2 s):** Opens with minimalist statistics on a dark background comparing Claude Pro costs with token counts.
- **Structure:** 0:00 - 0:13: Problem setup detailing token waste and high costs in AI coding sessions. → 0:13 - 0:26: Introduction of Graphify as a free open-source solution that maps codebases. → 0:26 - 0:34: Demonstration of setup and final call-to-action to comment for the tool.
- **Pacing / editing:** Brisk and data-driven, matching the rapid appearance of numbers and code maps. Clean graphic transitions between text statistics, code graphs, and repository interfaces.
- **Visuals:** Sleek typographic slides, terminal windows, code graph visualizations, and GitHub repository pages.
- **Captions:** style: Bold editorial typography with highlighted keywords in red or white boxes.; words per card: 1-3 words.; colour emphasis: White, red, and grey on dark UI canvases.; position: Centered and top-aligned.
- **Sound:** music: Moody, rhythmic electronic beat.; SFX: Subtle digital pops and data ticks.; voice tone: Not observable (voiceover-free typographic reel).; silence: Continuous background music throughout.
- **Story / presentation:** Identifies a painful developer problem (high token costs), introduces an elegant technical solution, and provides a clear CTA. Pure motion graphics and UI showcase without a talking head.
- **Why it works:** The reel leverages strong visual hierarchy and high-value data points to immediately hook technical audiences. The absence of talking head footage focuses attention entirely on the utility and aesthetic of the software solution.
- **Techniques applied from it:** T1, T11

### DfLyXqDMoDR
- **Measured:** 23.9 s · 3 hard cuts · mean shot 5.98 s · first cut 3.33 s · -14.2 LUFS · 3.18 spoken words/s
- **Hook (0–2 s):** A creator wearing glasses and a brown t-shirt speaks directly to the camera while text reads "Why your Claude edits feel AI", accompanied by a motion graph.
- **Structure:** 0:00 - 0:07: Introduction addressing why AI motion design feels unnatural. → 0:07 - 0:17: Explanation of sound effects and interface recording techniques. → 0:17 - 0:23: Conclusion on balancing AI execution with human creative direction.
- **Pacing / editing:** Steady, conversational delivery matched with precise word-by-word captions. Jump cuts between talking head and digital tool overlays, with kinetic word highlights.
- **Visuals:** Mid-shot of the creator holding a lavalier microphone in a warm room, interspersed with graph overlays, tool menus, and code interfaces.
- **Captions:** style: Centered single-word or short-phrase pop-up captions with high-contrast styling.; words per card: 1-2 words.; colour emphasis: White text with occasional highlight colors.; position: Center-lower third.
- **Sound:** music: Warm, mellow lofi hip-hop beat.; SFX: Subtle UI clicks and whooshes.; voice tone: Articulate, knowledgeable, and advisory.; silence: Not observable.
- **Story / presentation:** Educates the viewer on refining AI outputs by applying foundational human design principles. Professional creator tutorial combining direct-to-camera explanation with instructional b-roll.
- **Why it works:** The reel addresses a niche, high-value pain point ("AI edits feel AI") and delivers actionable design philosophy. Rapid word-by-word captioning and smooth b-roll integration sustain high viewer retention.
- **Techniques applied from it:** T3

### DfS0VWCCjNr
- **Measured:** 30.3 s · 5 hard cuts · mean shot 5.04 s · first cut 3.2 s · -14.1 LUFS · 3.44 spoken words/s
- **Hook (0–2 s):** Spoken claim of getting 700k views with 5k followers using a Claude code plugin, paired with retention graph visuals.
- **Structure:** 0:00 Hook and personal proof → 0:04 Product introduction and training data explanation → 0:12 Second-by-second breakdown and call to action
- **Pacing / editing:** Fast, steady delivery driven by high word-per-second count and regular cuts on interface mockups. Rhythmic cuts matched to audio beats, smooth zooms on UI elements, and dynamic highlighting of graphs.
- **Visuals:** Clean UI mockups, animated retention charts, 3D anatomical brain model glowing with metrics, and social media post templates.
- **Captions:** Minimalist word-by-word highlight style, centered, white text with blue/black emphasis, clean sans-serif font.
- **Sound:** Upbeat electronic background track, clear voiceover narration with professional mixing (-14.1 LUFS), subtle UI click SFX.
- **Story / presentation:** Problem-solution narrative leveraging social proof and advanced AI analytics to build authority and drive comments. Polished tech-influencer aesthetic with professional graphics, clean UI overlays, and high contrast design.
- **Why it works:** It combines strong social proof with clear, visually engaging data analytics that immediately address a creator's core pain point: low retention. The seamless integration of 3D brain graphics and UI mockups keeps the viewer visually stimulated throughout.
- **Techniques applied from it:** T1, T9

### DfYTnaJFcMP
- **Measured:** 43.0 s · 15 hard cuts · mean shot 2.69 s · first cut 7.63 s · -14.1 LUFS · 4.23 spoken words/s
- **Hook (0–2 s):** Spoken declaration about Claude posting trial reels 10x a day, supported by calendar and trial interface visuals.
- **Structure:** 0:00 Hook about posting trial reels up to 10x a day → 0:06 Explanation of the Ripping tool and analytics → 0:26 Recommendation on ad budget and long-term audience building
- **Pacing / editing:** Rapid-fire pacing with frequent visual transitions and dense information delivery. Fast cuts between UI screens, 3D camera pans across interface cards, and smooth graphic overlays.
- **Visuals:** Isometric 3D calendar displays, trial reel grid interfaces, timeline retention curves, and pricing breakdown sheets.
- **Captions:** Center-aligned, word-highlighted caption style with high contrast and clean typography.
- **Sound:** Upbeat background beat, crisp voiceover audio, subtle notification and click sound effects.
- **Story / presentation:** Step-by-step tutorial framing an AI tool as a growth hack for scaling content production. High-end tech product demo style utilizing 3D UI mockups and clean data visualizations.
- **Why it works:** The reel effectively breaks down a complex AI workflow into digestible, visually striking steps using isometric UI elements. High information density combined with clear calls-to-action drives both engagement and perceived value.
- **Techniques applied from it:** T2, T9

### DfkSMrXS0l7
- **Measured:** 16.4 s · 0 hard cuts · mean shot 16.44 s · first cut None s · -14.1 LUFS · 3.22 spoken words/s
- **Hook (0–2 s):** Bold claim of an open-source Higgsfield clone hitting 1k stars on GitHub in three weeks, shown via GitHub interface.
- **Structure:** 0:00 Introduction of Freefield and GitHub milestone → 0:05 Feature breakdown (120 apps, open models, local GPU) → 0:12 Call to action to comment for the link
- **Pacing / editing:** Brisk and continuous with no hard cuts, relying on smooth internal animations and typography shifts. Single continuous shot with dynamic motion graphics, pop-up UI windows, and animated text callouts.
- **Visuals:** Animated avatar character pointing at UI windows, GitHub star counters, software interface dashboards, and GPU hardware badges.
- **Captions:** Minimalist style, tracking spoken words with red and black emphasis on key terms.
- **Sound:** Upbeat instrumental backing track, clean professional voiceover, and subtle interface sound effects.
- **Story / presentation:** Disruptive open-source alternative narrative challenging paid tools by offering free, local execution. Playful yet professional tech review aesthetic featuring a branded animated avatar and clean software windows.
- **Why it works:** Using a consistent animated avatar anchor combined with rapid, clean UI pop-ups maintains high visual interest without needing hard cuts. The value proposition (free, open-source AI tools on local GPU) is exceptionally strong.
- **Techniques applied from it:** T1, T2

### DfsPYGvCQ3N
- **Measured:** 32.7 s · 4 hard cuts · mean shot 6.54 s · first cut 2.57 s · -16.1 LUFS · 3.67 spoken words/s
- **Hook (0–2 s):** Direct address about a recent 'flopped' reel, backed by real analytics retention drop-off charts.
- **Structure:** 0:00 Hook addressing flopped reels and analytics → 0:05 Explanation of Content Skills tool diagnosing drop-offs → 0:24 Advice on testing new versions and call to action
- **Pacing / editing:** Methodical and analytical pacing, matching the data-driven subject matter with clean graphic transitions. Clean hard cuts between analytics screens, zoom-ins on retention drop-off points, and highlight boxes.
- **Visuals:** Mobile app analytics dashboards, retention curve line graphs, comparative old-versus-new version charts.
- **Captions:** Clean centered typography with keyword highlighting and high contrast readability.
- **Sound:** Subtle background rhythm, clear voiceover narration, and interface click SFX.
- **Story / presentation:** Empathy-driven diagnostic narrative that identifies a universal creator frustration and offers a software solution. Professional analytics dashboard walkthrough tailored for data-conscious content creators.
- **Why it works:** It directly targets a universal creator pain point (reels flopping) and immediately validates it with actual retention graphs. The clear diagnostic breakdown builds high trust in the advertised solution.
- **Techniques applied from it:** T4, T9

### Dfzd8TCsJaV
- **Measured:** 38.4 s · 0 hard cuts · mean shot 38.44 s · first cut None s · -14.2 LUFS · 2.81 spoken words/s
- **Hook (0–2 s):** Spoken: "20 free GitHub repos just turned Claude into a motion studio." Visual: Dark moody futuristic 3D UI grid with glowing orange text and a robotic character icon, cycling through repo cards.
- **Structure:** {'beat': '0.0s', 'desc': 'Hook stating the value proposition'} → {'beat': '5.1s', 'desc': 'Feature 1: HyperFrames breakdown'} → {'beat': '14.2s', 'desc': 'Feature 2: GSAP skills walkthrough'} → {'beat': '21.0s', 'desc': 'Feature 3: Blender MCP demo'} → {'beat': '27.5s', 'desc': 'Feature 4: Video Shotcraft showcase'} → {'beat': '33.5s', 'desc': 'Call to action to comment STUDIO for links'}
- **Pacing / editing:** Fast and steady with rhythmic word drops aligned with kinetic typography. Single continuous take with internal graphic scale changes and smooth zoom transitions; zero hard cuts.
- **Visuals:** Dark industrial/cyberpunk aesthetic, deep charcoal and rust orange palette with a subtle grid overlay. Features high-end 3D UI mockups and smooth animated code previews.
- **Captions:** Kinetic subtitles, 2-4 words per card, bold white/orange highlight scheme, bottom-center position.
- **Sound:** Upbeat, driving electronic/lo-fi beat with deep bass; clean, crisp voiceover with compressed professional broadcast tone; zero room silence.
- **Story / presentation:** Problem-solution framework: turns a complex dev workflow into an accessible, plug-and-play motion studio via Claude extensions. Screen-recording tutorial style wrapped in highly polished cinematic motion graphics UI.
- **Why it works:** It pairs an attention-grabbing hook with immaculate, high-end 3D UI visuals that make complex technical concepts feel effortless and exciting. The continuous single-shot format combined with kinetic caption pacing keeps viewer retention exceptionally high.
- **Techniques applied from it:** T2, T3

### Dg5csckvaOk
- **Measured:** 24.3 s · 4 hard cuts · mean shot 4.87 s · first cut 5.43 s · -14.1 LUFS · 2.47 spoken words/s
- **Hook (0–2 s):** Spoken: "Claude builds your Islamic reels..." Visual: Zooming 3D grid of interface cards transitioning into view count statistics.
- **Structure:** {'beat': '0.0s', 'desc': 'Hook with view count proof'} → {'beat': '5.4s', 'desc': 'Demonstrating the plain English prompt input'} → {'beat': '12.0s', 'desc': 'Showing the breakdown of script, 3D scene, and sources'} → {'beat': '19.0s', 'desc': 'Call to action to comment SKILL for the link'}
- **Pacing / editing:** Brisk narrative flow with a hard cut at the 5.4s mark opening up into dynamic UI screencasts. 4 hard cuts separating the narrative phases, utilizing smooth scale-up zooms and pop-in interface elements.
- **Visuals:** Clean minimalist UI design with dark mode interface elements, soft ambient lighting, and warm glowing lantern accents.
- **Captions:** Dynamic word-by-word highlighted text overlay, 1-3 words per card, black/white/blue highlight scheme, positioned centrally above UI frames.
- **Sound:** Upbeat rhythmic hip-hop beat, confident narrative voiceover with close-mic warmth, no background dead air.
- **Story / presentation:** Personal case-study narrative showing how a simple tweak generated over 30K views using automated AI tools. Faceless tutorial creator showcasing real platform results and prompt workflows.
- **Why it works:** It uses concrete social proof (30K views) right at the start to validate the claim before explaining the exact step-by-step workflow. The clean minimalist UI aesthetic makes the technical process look approachable.
- **Techniques applied from it:** T3, T7

### Dg8FK_hIf0u
- **Measured:** 27.3 s · 0 hard cuts · mean shot 27.26 s · first cut None s · -14.1 LUFS · 2.68 spoken words/s
- **Hook (0–2 s):** Spoken: "Claude just killed Higgsfield." Visual: A small orange block robot character standing in front of a giant $129 pricing screen.
- **Structure:** {'beat': '0.0s', 'desc': 'Bold claim hook calling out competitor pricing'} → {'beat': '6.0s', 'desc': "Introduction of Alibaba's Wan 2.2 open-source alternative"} → {'beat': '16.0s', 'desc': 'Integration workflow connecting Wan to Claude'} → {'beat': '24.0s', 'desc': 'Call to action to comment WAN for setup guide'}
- **Pacing / editing:** Fast-paced delivery with continuous motion within a single locked-off virtual camera shot. Single uninterrupted shot with zero cuts, relying entirely on internal camera moves, zoom-ins, and UI overlays.
- **Visuals:** 3D claymation-style virtual workspace featuring an orange square-headed robot interacting with miniature screens, clapperboards, and hardware.
- **Captions:** Upper and lower thirds text, 2-5 words per card, crisp white text with orange highlights matching the brand palette.
- **Sound:** Energetic rhythmic beat with punchy low-end, clear authoritative voiceover with professional broadcast EQ.
- **Story / presentation:** Disruptive industry news breakdown framing a free open-source tool as a killer alternative to expensive subscriptions. 3D animated character-driven tech explainer video.
- **Why it works:** The use of an adorable 3D character mascot navigating a virtual desk setup instantly captures attention and retains it through playful visual metaphors. The single-take execution provides smooth continuity without fatiguing the viewer's eye.
- **Techniques applied from it:** T1, T2

### DgKlzubI_6J
- **Measured:** 13.7 s · 0 hard cuts · mean shot 13.65 s · first cut None s · -14.1 LUFS · — spoken words/s
- **Hook (0–2 s):** Visual: Rapid sequence flashing large '24 things to install in Claude' typography over a room background. Audio: Upbeat rap song drop.
- **Structure:** {'beat': '0.0s', 'desc': 'Rapid visual hook displaying the 24 tools list breakdown'} → {'beat': '4.5s', 'desc': 'Detailing plugins and skills categories'} → {'beat': '10.0s', 'desc': 'Call to action to comment INSTALL for the full guide'}
- **Pacing / editing:** Rapid-fire pacing with quick swipes through lists and UI menus. Single continuous take with no hard scene cuts; animated cursor movements and scrolling list UI elements.
- **Visuals:** Split-composition showing a blurry background interior on top and clean frosted-glass dark mode list menus on the bottom half.
- **Captions:** Not observable (caption is entirely within the Instagram post text metadata; no burned-in speech subtitles present in video).
- **Sound:** High-energy rap song with heavy bass and melodic vocal hooks; no spoken voiceover, background music is dominant.
- **Story / presentation:** Curated resource list breakdown designed to save time and upgrade a standard AI tool into a powerhouse suite. Fast swipe-through resource directory tutorial.
- **Why it works:** It leverages high-value list aggregation (24 tools) to drive immediate engagement via comment triggers. The visual hierarchy clearly categorizes plugins, skills, and MCPs into digestible sections.
- **Techniques applied from it:** T1

### DgL4IsIu-YO
- **Measured:** 44.3 s · 0 hard cuts · mean shot 44.25 s · first cut None s · -14.1 LUFS · — spoken words/s
- **Hook (0–2 s):** An animated graphic showing a box of Claude skills labeled 'unlimited reels' with dynamic text and a playful cartoon character popping up.
- **Structure:** 0:00 - 0:04 Intro / Hook: Introducing the Claude skill for reels → 0:04 - 0:08 Problem statement: Reels are made programmatically, not by AI video models → 0:08 - 0:15 Social proof: 17K followers and 1M+ views in 2 weeks → 0:15 - 0:27 Feature breakdown: Type one line, script, voiceover, animation, render → 0:27 - 0:37 Quality assurance: Diverse output sourced from viral reels with hook patterns and pacing → 0:37 - 0:44 Call to action: Comment 'SKILL' for the system
- **Pacing / editing:** Moderate to fast-paced with synchronized visual elements popping up on every beat of the AI voiceover. Clean continuous motion graphic composition with dynamic scaling, pop-up text cards, and smooth pan/zoom effects on UI elements.
- **Visuals:** Animated graphic style featuring a recurring 2D illustrated character reacting to the tutorial, interspersed with clean UI mockups, code snippets, and interface designs.
- **Captions:** style: Kinetic subtitles highlighting individual keywords in vibrant white/red/green against small pill backgrounds; words_per_card: 1-3 words; colour_emphasis: Green and red accents; position: Centered or lower-third overlay depending on the scene
- **Sound:** music: Upbeat, modern tech-house background track; SFX: Subtle UI clicks, whooshes, and pop sounds on text appearances; voice_tone: Confident, enthusiastic, conversational AI-generated voiceover; silence: None
- **Story / presentation:** Problem-solution-proof framework demonstrating how a single code skill automates end-to-end video creation better than standard AI tools. Direct-to-viewer tech tutorial format enhanced with slick motion graphics and a branded avatar character.
- **Why it works:** The seamless blending of high-utility tech information with engaging, fast-moving motion graphics keeps retention exceptionally high. Dynamic kinetic captions and a charismatic animated avatar prevent visual fatigue throughout the explainer.
- **Techniques applied from it:** T2, T3

### DgZmaH7iKml
- **Measured:** 6.0 s · 2 hard cuts · mean shot 2.0 s · first cut 3.63 s · None LUFS · — spoken words/s
- **Hook (0–2 s):** A screen recording of browser tabs rapidly switching to reveal different premium AI-generated website designs.
- **Structure:** 0:00 - 0:03 Hook / Showcase: Flipping through high-end AI website prompt templates → 0:03 - 0:06 Call to action: Comment 'VIBE' to get all links
- **Pacing / editing:** Fast, punchy cuts timed to browser tab switching. Quick hard cuts between different website templates with cursor movement simulation.
- **Visuals:** Sleek dark-mode browser interface displaying minimalist, high-end web designs with bold typography and 3D graphic elements.
- **Captions:** style: Static bold header text with yellow highlights; words_per_card: Not observable; colour_emphasis: Yellow on black background; position: Top third
- **Sound:** music: Minimalist electronic ambient beat; SFX: Mouse click sounds; voice_tone: Not observable; silence: Full audio present via background track and SFX
- **Story / presentation:** Showcase reel demonstrating premium design assets available instantly via prompt copying. Screen-share design demonstration format.
- **Why it works:** The rapid-fire display of high-aesthetic website designs creates immediate visual desire and perceived value. Minimalist layout and bold typography ensure the core offer is absorbed in seconds.
- **Techniques applied from it:** T14

### Dgm0Y4iC3OM
- **Measured:** 41.8 s · 0 hard cuts · mean shot 41.83 s · first cut None s · -14.2 LUFS · 3.32 spoken words/s
- **Hook (0–2 s):** A spinning 3D wireframe globe labeled 'find-skills' with bold overlay text about the most installed Claude skill.
- **Structure:** 0:00 - 0:06 Introduction: The most installed Claude skill that finds other skills → 0:06 - 0:15 Feature overview: Access to a massive directory of 700k+ skills → 0:15 - 0:28 Mechanics: Tell Claude what to do and it automatically searches and installs the best skill → 0:28 - 0:38 Social proof & urgency: Over 3 million installs, leaving capability on the table without it → 0:38 - 0:41 Call to action: Comment 'library' for the full setup
- **Pacing / editing:** Brisk and steady with precise alignment between voiceover cadence and text animations. Smooth transitions combining 3D motion graphics, screen recordings of terminal interfaces, and highlight callouts.
- **Visuals:** Futuristic 3D graphical globe transitions into terminal code interfaces, directory listings, and mobile comment sections.
- **Captions:** style: Minimalist kinetic typography with key words highlighted in white/blue; words_per_card: 1-4 words; colour_emphasis: White and blue glow; position: Centered top/mid
- **Sound:** music: Subtle futuristic ambient electronic track; SFX: Soft digital hums and interface clicks; voice_tone: Authoritative, engaging tech creator tone; silence: None
- **Story / presentation:** Curiosity gap followed by immediate utility breakdown and social proof to drive engagement. Dynamic tech explainer using screen recordings and 3D visual metaphors.
- **Why it works:** Complex software concepts are simplified through 3D visual metaphors and crystal-clear screen recordings. Strong social proof ('3 million installs') creates an immediate FOMO trigger.
- **Techniques applied from it:** T3

### Dgt3Ed8tHuN
- **Measured:** 56.9 s · 9 hard cuts · mean shot 5.69 s · first cut 6.91 s · -14.2 LUFS · 4.31 spoken words/s
- **Hook (0–2 s):** A creator talking head paired with a dynamic split screen showing YouTube tutorials being converted into Claude skills.
- **Structure:** 0:00 - 0:07 Hook: Claude watching YouTube tutorials and turning them into skills → 0:07 - 0:15 Setup: Grab the free GitHub repo and paste the link into Claude → 0:15 - 0:26 Workflow: Extracting teachings from videos into reusable skills → 0:26 - 0:35 Practical application: Applying frameworks to sales emails and copy → 0:35 - 0:50 Advanced use cases: Studying Alex Hormozi frameworks and mega-podcasts → 0:50 - 0:56 Conclusion & CTA: Claude remembers everything; comment 'free' for the repo
- **Pacing / editing:** Fast and energetic, maintaining high engagement through alternating talking head and screen illustration beats. Clean hard cuts between the talking head and full-screen UI animations, featuring zoom-ins on key framework elements.
- **Visuals:** A creator in a studio setting with blue accent lighting, combined with dynamic screen-in-screen mockups, flowchart diagrams, and GitHub repo previews.
- **Captions:** style: Sleek green-and-white UI caption cards with progress indicators; words_per_card: 2-5 words; colour_emphasis: Neon green accents; position: Top banner and lower overlays
- **Sound:** music: Upbeat corporate tech background track; SFX: Subtle keyboard typing and UI swooshes; voice_tone: Enthusiastic, educational, and direct; silence: None
- **Story / presentation:** A tutorial-style value breakdown showing how to upgrade AI capabilities using publicly available content. Hybrid creator-led tutorial with rich visual overlays and step-by-step UI demonstrations.
- **Why it works:** Combining a relatable talking head with high-value technical walkthroughs builds strong authority and trust. The promise of turning passive consumption (watching tutorials) into automated skills is a powerful hook for productivity enthusiasts.
- **Techniques applied from it:** T3

### DgvJia0CJHx
- **Measured:** 1.8 s · 0 hard cuts · mean shot 1.77 s · first cut None s · None LUFS · — spoken words/s
- **Hook (0–2 s):** not observable
- **Structure:** Static card list display showing 'The design team'
- **Pacing / editing:** Static single frame, no cuts Single static frame, zero cuts
- **Visuals:** Graphic list/catalog layout on a paper-texture background with app icons and small UI component previews under 'The design team makes it look good'.
- **Captions:** style: Embedded header and small body text within graphic design layout; words per card: not observable; colour emphasis: Red pill header box for 'The design team'; position: Top header and structured rows below
- **Sound:** music: not observable; SFX: not observable; voice tone: not observable; silence: not observable
- **Story / presentation:** Curated list presentation showcasing visual design resources. Clean graphic list layout acting as a visual resource directory.
- **Why it works:** It presents high-value curated resources in an instantly readable, scannable format that drives saves and comments. The clean graphic hierarchy immediately signals authority and organization to the viewer.
- **Techniques applied from it:** T14

### DhCgPjEy7u_
- **Measured:** 26.2 s · 2 hard cuts · mean shot 8.72 s · first cut 0.87 s · -14.1 LUFS · 3.75 spoken words/s
- **Hook (0–2 s):** A 3D animated turret scene transitions rapidly into a code interface as the voiceover declares 'Claude just killed Instagram.'
- **Structure:** 0-3s: Hook stating Claude killed Instagram with 3D turret visual → 3-8s: Introduction of Instagram Agent Skill with 13 skills → 8-18s: Breakdown of specific skills (reels, captions, profile scoring, viral skill) → 18-26s: Call to action to comment for the link
- **Pacing / editing:** Brisk and dynamic, matching the rapid feature enumeration with frequent visual changes Smooth motion graphics and screen recordings synchronized with the voiceover's feature list, utilizing rapid cutaways to maintain high retention.
- **Visuals:** Sleek 3D renders, dark-mode code editors, UI icon grids, and phone mockup demonstrations with purple and pink ambient lighting.
- **Captions:** style: Animated word-by-word kinetic typography with highlight colors; words per card: 1-3 words; colour emphasis: White text with blue/purple highlights on key words; position: Centered in the upper-middle third of the frame
- **Sound:** music: Upbeat, pulsing electronic tech background track; SFX: Subtle digital swooshes and click sounds on transitions; voice tone: Confident, enthusiastic, and fast-paced tech narrator; silence: None
- **Story / presentation:** Problem-solution narrative introducing a powerful, free open-source tool that automates Instagram content creation. Professional screen capture mixed with polished 3D product render animations.
- **Why it works:** The bold opening claim immediately hooks viewers interested in AI and social media growth. Pairing rapid feature breakdowns with clean UI mockups keeps cognitive load low while demonstrating concrete utility.
- **Techniques applied from it:** T1, T3

### DhCtH-FIiB1
- **Measured:** 30.2 s · 8 hard cuts · mean shot 3.36 s · first cut 0.07 s · -14.2 LUFS · — spoken words/s
- **Hook (0–2 s):** Creator speaks directly to the camera with high-contrast text overlay asking 'WTF? Claude is Free 9B+ tokens' while gesturing with his hand.
- **Structure:** 0-3s: Hook questioning if free token method is real → 3-10s: Demonstration of connecting GitHub repos for 9B tokens → 10-18s: Explanation of token longevity and usage savings → 18-30s: Step-by-step setup tease and comment CTA
- **Pacing / editing:** Energetic and continuous, with frequent B-roll screen recordings cutting over the creator's talking head Fast-paced jump cuts every 3 seconds alternating between the creator and zoomed-in browser/code screengrabs.
- **Visuals:** Talking head creator wearing tinted glasses in a room setting, interspersed with screen recordings of GitHub pages, terminal interfaces, and token counters.
- **Captions:** style: Auto-generated style subtitles with dark backing pill; words per card: 3-6 words; colour emphasis: White text with blue/purple background highlight boxes; position: Lower-middle third of the frame
- **Sound:** music: Dripping ambient electronic background beat; SFX: Standard digital interface beeps on screen transitions; voice tone: Urgent, conversational, and persuasive Hindi delivery; silence: None
- **Story / presentation:** Insider tip narrative revealing a loophole for massive free AI token allocation through repository linking. Split-attention format combining personal creator presence with technical screen tutorials.
- **Why it works:** Combining a high-value free resource claim ('9B+ tokens') with visual proof via screen recordings builds immediate credibility. The rapid alternating cuts between speaker and tutorial maintain high viewer engagement.
- **Techniques applied from it:** T2, T12

### #35 Dgdlkdcz1UP (@agi_point, "5 free design plugins for Claude"), watched 50.7 s
- Tools named: Hallmark (Nutlope/hallmark, MIT), Astryx (meta/astryx, MIT), Hairline (repo not identified), 21st.dev Magic MCP (needs API key), Unslop (heydamir/unslop, CC BY 4.0).
- 3D-Websites: Hallmark + Unslop installed at `.claude/skills/` with licences. Applied to the pizzeria page: sentence-case labels instead of tracked caps with status dots, no italic accent word in headings, no tilt-on-hover cards. Hallmark's credited Wikimedia photo library is the image source (Commons API rate-limited from this network at the time).
- Not done: Astryx (would replace the RainTech/Base44 design), 21st Magic (key), Hallmark generated stills (paid Together key).

### #36 Dg9c6GXpAEb (@ayzz.thedesigner, "5 resources behind every premium site"), watched 90.7 s
- Message: a premium site needs better references, not better prompts (matches VISUAL-STANDARD.md and Hallmark's reference-first flow).
- Named: details.so (award-winning website sections, has an MCP; paid membership), smooothy (vallafederico/smooothy, MIT, npm: smooth draggable sliders with parallax), osmo.supply (paid GSAP/Webflow component vault), annnimate (ready-made interactions; no source found), real colour palettes.
- Adopted: GSAP official skills (greensock/gsap-skills, MIT) and three.js skills (CloudAI-X/threejs-skills, MIT) in 3D-Websites and premium `.claude/skills/`. smooothy recorded in TOOLS.md as the slider to use when a design needs one (no current RainTech section needs a slider; Base44 layout uses grids).
- Not adopted: details.so, osmo.supply (paid), annnimate (no source).

### #37 DhNVroVTaRE (@charlix.ai, "Wan 2.2 makes AI video on your own computer"), caption read 21 Dec
- Same subject as Dg8FK_hIf0u (Wan 2.2 as a free Higgsfield alternative, driven from Claude through ComfyUI). No new technique beyond that entry (T1, T2).
- Checked at source: Wan-Video/Wan2.2 is Apache 2.0 (LICENSE.txt read). The official README says the TI2V-5B 720p/24 fps model needs at least 24 GB of GPU memory (an RTX 4090); the larger models need 80 GB.
- Not adopted: no project machine has an NVIDIA GPU (cloud container: 4 CPUs, no GPU; owner is iPhone-only), and cloud GPUs cost money ($0 rule). Higgsfield stays untouched. Revisit if a free GPU host appears that needs no account setup by the owner.

### #38 DeRkTxUh0nM (@badarmunir, "Claude Code + UI UX Pro Max + 21st.dev Magic"), caption read 21 Dec
- Duplicate topic: both tools were already evaluated. UI UX Pro Max (REF row 4 earlier) is not adopted because it duplicates the
  adopted Hallmark and Unslop skills (33 MB). 21st.dev Magic MCP needs an account key (see #35).
- Nothing new to install. 21st.dev Magic stays an optional owner action (IG-RESEARCH.md, action G).
