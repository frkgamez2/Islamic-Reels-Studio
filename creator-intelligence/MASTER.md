# MASTER RECORD: Creator Intelligence HQ (single source of truth)

Last verified: **21 Dec 2026**, against the git history of all four repositories. Status board updated **22 Dec 2026** (section 0b). Every entry marked *done* names a
commit or a measured output. Anything that could not be recovered or verified says so.

> **For a separate Claude project chat:** nothing done in the Creator Chat reaches you automatically. All of this work
> lives on branch **`claude/fervent-keller-8nyg4n`** in each repo, **not on `main`**: main only holds the early
> commits. Check out that branch first (`git fetch origin claude/fervent-keller-8nyg4n && git checkout claude/fervent-keller-8nyg4n`),
> then read this file, your project's section below and your repo's `CLAUDE.md`.

## 0. Where things are

| Repo | Working branch | Commits ahead of main (22 Dec) | Branch head (22 Dec) |
|---|---|---|---|
| frkgamez2/YouTube-Production | claude/fervent-keller-8nyg4n | 155 | 800b03e |
| frkgamez2/Shorts-Studio | claude/fervent-keller-8nyg4n | 132 | f6c34d2 |
| frkgamez2/Islamic-Reels-Studio | claude/fervent-keller-8nyg4n | 75 | e8b5054 |
| frkgamez2/3D-Websites | claude/fervent-keller-8nyg4n | 104 | e675b38 |
| frkgamez2/3D-Websites (RainTech premium rebuild, folder `premium/`) | premium-redesign-site | (separate line of work) | 0f2acd2 |

A commit named here is on the branch in this table, which is not necessarily the branch a given chat has checked out.
main is unchanged in every repo; nothing has been deployed beyond the owner-approved router deploy of 20 Dec.

`creator-intelligence/` is the same folder in every repo. Edit it in one place, then copy it to all four, so the copies stay identical.
Project code stays in its own repo: port ideas between projects, don't share code across languages.

Supporting records in this folder:
- TRACEABILITY.md: Instagram → technique → change → evidence.
- OMNIROUTE.md: router and OmniRoute.
- REFERENCES*.md: research.
- TECHNIQUES.md, QUALITY.md, TOOLS.md, TOOL-SELECTION.md, INTEGRATIONS.md, SHARED.md.
- CHECKPOINT.md (history 18–20 Dec) and PROJECTS.md (15 Dec audit, partly superseded by this file).

## 0b. Status board (22 Dec 2026)

"Verified here" = checked by Claude in the Creator Chat with the named test or commit. "Owner-reported" = result the
owner reported from another session; recorded as given, not re-run here.

**Where credentials live (none are in any repo, commit, log or website):**

| Credential | Where | Used by |
|---|---|---|
| `PIXABAY_API_KEY` | Claude Code cloud environment "islamic-reels-studio" → Edit → Environment variables (Pixabay reads the key from the URL, so Network secrets cannot carry it) | YouTube-Production `searchPixabay` (b-roll); also reaches the other repos' sessions on that environment |
| `UNSPLASH_ACCESS_KEY` (+ optional `UNSPLASH_APP_NAME`) | Same environment → Environment variables | 3D-Websites `scripts/unsplash.mjs` only |
| `PEXELS_API_KEY` | Not set (Pexels paused new keys); code dormant | YouTube-Production, 3D-Websites `photos.mjs` |
| Router client key | Owner's environment and the session scratchpad only | All four project clients |
| Groq, Cloudflare, Hugging Face | Network secrets on the same environment | Router tooling / tests |
| Router provider keys | Cloudflare Worker secrets (deployed 20 Dec) | Router |

### Projects

| Project | Latest work (commit) | Tests | Status / unfinished | Blockers |
|---|---|---|---|---|
| **3D-Websites** | Unsplash integration e675b38, tracking fix 32155cb; agent fix 6e40df0; premium: on-demand 3D yard b9a8cbd, hero water 012b460, roster cards 1a11b11 / 0f2acd2 | test:ai 23 pass (verified here). **Owner-reported:** live Unsplash test passed with the real Access Key: 2 photos, hotlinked images load, attribution OK, download-tracking requests succeed | **Fixed 32155cb:** search sends no tracking; `npm run unsplash -- --use <manifest> <id> --page <route>` fires it once per photo actually placed on a page (live: 2 candidates, 0 events). Next: place chosen photos on a page with `srcSet` + `creditHtml`, then run --use. Team photos pending | Real RainTech staff photos; RainTech photo permission |
| **YouTube-Production** | Pixabay provider a35b746; stock:check dbbd19f; routes/charts in Artemis II film + Apollo sample bf5a5c7 | unit 193 pass, tsc clean (verified here). **Owner-reported:** Pixabay photo and video searches tested successfully | Sources: NASA and Wikimedia (existing), Pixabay (live), Pexels (dormant). Full Artemis II end-to-end render not re-run this round | YouTube analytics export |
| **Shorts-Studio** | Cut repairs verified before shipping a55f285 (verify_repair); repair step 6a0a3f2 | Fast suite: **341 passed, 4 skipped** at a55f285 (verified here; the earlier 340/4 report was at 6a0a3f2). Slow e2e cannot run here (Whisper model download blocked) | Done for this round | none |
| **Islamic-Reels-Studio** | Credits/dots above the Reels overlay + blocking QC check 5e5c862; verse-join click fix 52aa865 | npm test 64 pass; real e2e render 94:5-6 passes every QC category (verified here) | Pixabay key is in the environment (owner-reported) but no Pixabay code here, by design; **Unsplash not required** | Reciter permission (publishing blocked) |
| **Freebuff** (separate app and workspace) | **Owner-reported:** new `/garden-3d` work, **uncommitted** | none recorded | Needs its GitHub transfer completed: commit it in Freebuff and push to the agreed repo and branch, then record the commit here. Not reachable from the Creator Chat repos (earlier commit 4f1c3c9 was also not found) | Owner action in Freebuff |

### AI infrastructure (tracked separately)

| Component | Status | Evidence | Unfinished |
|---|---|---|---|
| **Cloudflare router** (Worker, $0) | **Live**, deployed 20 Dec (owner-approved) | Live health 21 Dec: 147 attempts, 106 ok, $0 | Branch improvements (cache, learned timeouts, token-fit, budgets) **not deployed**: need owner approval |
| **Provider failover** (inside the router) | Verified offline; partly live | test-failover 21/21 and the other offline suites PASS; all 4 clients failed over through `sim-server.mjs` | The newer failover logic ships only with the next approved deploy |
| **Aider free coding agent** (GitHub Actions) | **Operational** | Run 50942800638 completed a queued task, fixed its own test error, kept only green commits; `- [ ] BLOCKED…` lines are skipped (6e40df0) | 3D-Websites agent used `includes('BLOCKED')` rather than starts-with in its own helper (harmless; the workflow is correct) |
| **OmniRoute** (full self-hosted app) | **Not complete, not running** | Ruled out on measured RAM and disk (573–690 MB, 2.7 GB; no card-free host). Reference config only in `omniroute-host/` | Do not mark complete until it runs and is verified on a real host |

## 1. Standing rules (owner's words, all still in force)

**Money and accounts**
- Absolutely $0 paid usage. No payment cards, no credit purchases, no paid API activation, no subscription upgrades.
- Never spend Higgsfield credits without explicit approval. Keep all 10 credits untouched.
- Ask before spending paid vidIQ credits.

**Git, deployment and publishing**
- Do not overwrite or modify main. Do not merge branches or create pull requests without permission. Work on the existing branches.
- Do not publish videos or websites. Do not deploy production changes without approval.
- **Do not deploy the router. Keep the live router unchanged until the owner explicitly approves deployment.**
- Never touch the RainTech production deployment. Preserve RainTech commit fb11304. Do not change anything on the original Base44 website.
- Do not publish, delete or change live videos without approval.
- No destructive changes. Preserve all existing work.

**Secrets**
- No exposed secrets. Never put API keys or secrets in logs, commits or responses. Never log the router key.
- Never ask for passwords or private tokens in chat. Do not bypass AI subscription limits.

**Islamic content**
- Never invent Quranic text, Hadith, religious quotations, references or timings. Never distort Quranic meaning.
- Use genuine, authorized recitation recordings. Do not clone or imitate famous reciters without permission.

**Analytics and claims**
- Never invent analytics.
- Do not claim tests passed unless they actually passed.
- Do not mark anything complete unless it is completed and verified.
- Do not invent missing history.

**Way of working**
- The owner uses only an iPhone. Never require a Mac, a PC or a permanently running computer.
- Conserve Claude usage aggressively. Use the free router and the free agent where possible.
- Make ordinary engineering decisions without asking. Stop only for a genuine permission or technical blocker.
- Freebuff Code is a separate app and workspace. Do not assume its files or commits are shared.
- Creator Clipping uses only authorized footage. Don't copy creators' content, branding or assets: learn the technique.

**Denied once, do not retry:** a GitHub Actions workflow that fetches blocked Instagram assets through a runner (refused as undermining oversight).

## 1b. Claude usage exhaustion (21 Dec)
- A Claude app limit cannot be routed around: it stops this conversation.
- The free agent (Aider on the free router, GitHub Actions) carries on from `.agent/queue.md`.
- Claude now writes its unfinished steps there before each push (rule in every CLAUDE.md).
- **Proven:** a queued task was built, tested and committed by the free agent alone (3D-Websites run 50731230564, commits 5be58e6 and 935b1dc).
- See OMNIROUTE.md, "When Claude usage runs out".
- **22 Dec (21 Dec UTC) live checks:**
  - All four project clients got real answers from the live router: 3D (gemini-3-flash-preview), Islamic (groq gpt-oss-20b), Shorts (gemini) and YouTube strong tier (gemini).
  - Failed agent tasks now stay visible as `[!]` in the queue. Proven in Shorts run 50733749179: one task passed (e888e07); the deliberate failure was marked `[!]`, its commit dropped, and the run marked failed.
  - **Router deployed 21 Dec with the owner's explicit permission.** Live checks: no key and a wrong key both get 401. `/status` shows the new `failureCauses24h` and duplicate-suppression fields. A coding request was answered by gemini-3-flash-preview, with 1 cooling model skipped and $0 cost. The Anthropic `/v1/messages` format works. All 5 secrets were kept.
  - **Per-model live test (21 Dec, one coding request each):**
    - **Answered correctly (11):**
      - Groq: gpt-oss-20b, gpt-oss-120b, qwen3.8-27b.
      - Gemini: 3-flash-preview, 3.5-flash-lite, 3.1-flash-lite, flash-lite-latest.
      - Workers AI: qwen2.5-coder-32b, llama-3.3-70b, llama-3.1-8b.
    - **Answer only with a bigger token budget (2):** reasoning models glm-4.7-flash and nemotron-3.5-lightning (empty reply at 200 tokens, correct at 1,500).
    - **Failing:**
      - Gemini 3.5-flash and flash-latest: 503, Google overload.
      - OpenRouter glm-5.3 and gemma-4-31b: 429.
      - OpenRouter qwen3-coder and deepseek-v3.1 free: 404, retired.
      - GitHub Models: plain-text reply, unusable.
    - **No key:** NVIDIA, Cerebras.
  - **Live failover with real failures:** glm-5.3 429, then 2 cooling models skipped, then groq gpt-oss-120b answered. Next request: 3 cooling models skipped, groq answered first time.
  - **Empty-reply fix DEPLOYED 21 Dec (owner-approved), from tested commit 6347b77 (byte-identical worker.js):**
    - An empty 200 reply now fails over, and reasoning models get at least 1,024 output tokens. All 5 keys were kept.
    - Live checks: glm-4.7-flash and nemotron answer correctly when asked with max_tokens 200 (empty before the fix). The coding tier answers.
    - All 4 project clients answered: 3D gemini, Islamic groq, Shorts gemini, YouTube groq gpt-oss-120b.
    - test-failover 22/22, the other 3 suites PASS.
    - The empty-reply failover itself is proven only offline; no live provider returns empty replies on demand.

## 2. Current priorities and their status

| Priority (latest instruction) | Status |
|---|---|
| Implement every useful Instagram technique across all projects | **Done and verified** for 33 references. See TRACEABILITY.md, rows T1–T19 and the per-link checklist. Partial or limited: DhBEbsItoAn and DhDJ3HEDXGz (some slides not reachable). Four reels (DgL4IsIu-YO, Df6eD4Qo10R, DgKlzubI_6J, DhCtH-FIiB1) were blocked earlier and later watched through the public embed route (register commit 8f5be65) |
| Automatic provider switching (Cloudflare router failover) | **Verified offline, partly live.** 21/21 fault-injection scenarios; all four clients failed over through `sim-server.mjs`. Newest logic not deployed (needs approval). **Full OmniRoute is a separate item and is not complete** (see 0b) |
| Central master record (this file), plus per-repo instructions | Done 21 Dec (this commit). Each repo's `CLAUDE.md` points here |
| Then: audit the remaining historical requirements and do the outstanding work in order | In progress. See section 9 |

## 3. Shared infrastructure

### 3.1 Free AI router (Cloudflare Worker, $0)
- **Live:** `https://creator-ai-router.creator-ai-router-a7ac05.workers.dev/v1`. It serves OpenAI `/v1/chat/completions` and Anthropic `/v1/messages`.
- **Tiers:** `fast`, `coding`, `strong` and `auto`. `/status` needs the bearer key and a User-Agent header.
- **Providers live:** Gemini, Groq, Cloudflare Workers AI (binding) and OpenRouter `:free`. GitHub Models has a key but is unusable from Workers, so it is excluded. NVIDIA and Cerebras have no keys (optional).
- **Live deploys:** last deployed 20 Dec, owner-approved. That version has OIDC sign-in, Gemini model fixes, cooldowns and demotion.
- **On the branch, not deployed:** dedupe and cache, learned per-model timeouts, token-fit skipping (learned from 413 replies), 24-hour failure causes, a stop on client errors, a 100 s budget and `ATTEMPT_TIMEOUT_MS`.
  - Offline tests: `test-routing`, `test-efficiency`, `test-sizing` and `test-failover` (21/21), all PASS.
  - Deploying needs the owner's explicit OK.
- **Live health on 21 Dec (one GET, no AI calls):**
  - 147 attempts in 24 h, 106 ok, $0.
  - gemini-3.5-flash-lite: 61/62.
  - Failing: gemini-3.5-flash (timeouts), openrouter glm-5.3:free and groq qwen3.8-27b (request too large). Real daily-quota 429s were seen.
- **Clients:**
  - 3D chat: `src/lib/ai`.
  - Islamic: `chatJson`.
  - Shorts: `shorts_studio/omniroute.py`.
  - YouTube: `OmniRouteProvider`.
  - All use a 130 s timeout.
- The key lives only in the owner's environment and the scratchpad file. It is never committed or printed.

### 3.2 Full OmniRoute (decision)
- Measured needs: 573–690 MB RAM and a 2.7 GB install. No card-free host fits, and Hugging Face Docker Spaces need PRO.
- It is kept as a reference. `omniroute-host/` can run it if a computer ever exists.
- Its advertised "1.6B tokens" works out to about 111M tokens a month across about 26 accounts (checked).

### 3.3 Coding agents
- **`ai-code`** (Aider on the router), in `coding-agent/`. Verified, and it refuses to run on main or master.
- **Phone agent** (`.github/workflows/ai-agent.yml` in all 4 repos):
  - From the GitHub app, edit `.agent/task.md` or `.agent/queue.md` (up to 5 tasks) on the working branch.
  - Aider runs on free models, then tests run. Red commits are dropped. Everything is logged to `.agent/history.md`.
  - Sign-in uses GitHub OIDC through router `/auth/github`, so no secret is needed.
  - Verified live: runs 50580582140, 50587344971 and 50587664945.
- **Output-review workflows:** `review-render.yml` (YouTube) and `review-e2e.yml` (Shorts) render real output on GitHub's runner and commit sheets to `.agent/review/`.

## 4. YouTube-Production
**Requirements from the owner (15–21 Dec):**
- Documentary-quality long-form with companion Shorts.
- Research, scripting, natural narration, realistic visuals and 3D B-roll, editing, sound, thumbnails, retention and final rendering.
- Accurate facts. Keep the verified 384,400 pronunciation.
- Outlier-topic selection and thumbnail refresh, using legitimate free data.
- Skeptic-vs-expert dialogue.
- vidIQ workflow once it is connected.

**Done and verified (commits):**
- **Narration and TTS:**
  - Kokoro narration. Numbers are read as words (0eca4de, 1c84ffa); the review render confirmed "384,400".
  - Shorts are narrated at speed 1.12 (256583a).
- **Script QC:**
  - Long-sentence, monotone-rhythm (a049179), cliché- and vague-hook checks (1b7832a).
  - Title promise (`checkTitlePromise`).
  - Speech-pace warnings (68476a2).
- **Render quality:**
  - Story-phase picture matching (745549a, 1b7832a).
  - Sound tick on lower thirds and title cards (26fa9d2).
- **Formats:**
  - Companion Short rendered in the review workflow (1b7832a).
  - Dialogue Shorts with a second voice and chat bubbles (ded4511, dcdd767).
  - Companion carousel (eb288dd).
- **Analytics and planning:**
  - Retention drop-off finder `analytics/retention.ts` and `averageRetention` (3dec37a).
  - Outlier-topic scoring and the thumbnail-refresh / Part 2 planner (f318c1b). These only work on data the owner supplies.
- **Higgsfield:** a B-roll library and planner with credit estimates (c694496). Approval only; no credits spent.
- **Latest review render (256583a):** 47.43 s Short, −14.2 LUFS, 2.56 words/s, QC PASSED.
- **Tests:** `npx tsc --noEmit -p .` is clean; `npx vitest run -c vitest.unit.config.ts` gives 169 pass and 1 skipped.

**Not done or blocked:**
- Outlier and refresh scoring have **no real data**: no YOUTUBE_API_KEY and no Studio CSV.
- vidIQ is **not connected**. The connector exists in Claude's directory, and the owner must connect it.
- No full long-form final production has been signed off by the owner.
- Publishing is not done, by rule.

## 5. Shorts-Studio
**Requirements:**
- **Creator Clipping** (authorized footage only):
  - Moment detection, hooks, captions, speaker tracking, reframing, sound, retention and export quality.
- **Roblox-style Story Studio as true 3D:**
  - Remove chat bubbles and pop-ups, and give the characters real acting.
- **Original Viral Story Factory:** 30, 45, 60 and 90 s.
- **Approval queue** before anything is published.

**Done and verified:**
- **Clipping:**
  - Rights checks (`rights.py`, `guards.py`).
  - Second opinion on the shortlist through the router (dd897dd).
- **Captions:**
  - Caption-readability QC (3d41d48) and merging of one-word flashes (561b4b2).
  - Exact word timing from Kokoro phoneme durations (7473a84).
  - Pill style, progress bar and opening headline (ec26418).
- **Hooks:** hook scoring with concrete figures from the story only (780c917).
- **Retention:** drop-off finder (6ba10b9), CSV import (757b4bf) and summary.
- **3D director:** shot splitting and real framings, plus body actions (fdde366, 4cec3a3).
- **Latest 3D film render (21 Dec):**
  - 52.6 s, 1080×1920, −14.0 LUFS.
  - Preview: `/home/user/previews/shorts-3d-film-720p.mp4`. This is a local container file; it is not in the repo.
- **Tests:** `python -m pytest -q -m "not slow"` gives 317 pass and 4 skipped.

**Not done or blocked:**
- Retention scoring has no real data, because no analytics export has been supplied.
- Real multi-speaker footage has not been tested. No authorized talking-head video is reachable from this environment's allowed hosts.

**Audit, 21 Dec:**
- **Reframing on real pixels (6c7bad0):** a public-domain NASA portrait panned 1,110 px across a 1080p frame and ran through the real face detector and camera planner.
  - Median face-centre error 30 px inside a 608 px crop; the face stays inside the crop on 360/360 frames. This is now a regression test.
- **Approval queue reviewed at iPhone size with seeded clips:**
  - Home said "3 ready" while Review said "Nothing to review". Fixed: Review now says how many clips the quality bar holds back (e40e666).
  - QC-failed clips can't be approved; approving never publishes by itself; there is an emergency stop.
- **Suite:** 318 pass.
- Publishing is not done, by rule.

## 6. Islamic-Reels-Studio
**Requirements:**
- Verified Quran text and genuine recitation, with exact sync.
- Word-level timing only from legitimate sources.
- Original respectful visuals and readable captions.
- A reciter-permission workflow.
- Full-length reels.

**Done and verified:**
- **Accuracy engine:**
  - Verified Tanzil text.
  - The Basmala is never fused into ayah 1, fixed on all 114 surahs (35c9cdd).
  - Hook screening on worship content (d8b27d7).
- **Visuals and readability:**
  - Four original looks (1bb90fb).
  - Translation reading-speed QC (4a4588b).
- **Reciter permission:** request letter, scoped grants and follow-ups (e781c26).
- **Word-level highlighting** from the CC BY 4.0 quran-word-align dataset on mp3quran recordings, verified letter for letter (04c0aad).
  - Alafasy: 5,799 of 6,236 ayahs accepted.
  - **Rendered 21 Dec:** Surah 94:1–8, 42.5 s, −13.9 LUFS, QC passes 27/27 words, 0 low-confidence words.
  - Preview: `/home/user/previews/islamic-ash-sharh-word-highlight-720p.mp4` (local file).
- **Companion carousel:** one verified ayah per slide (276c22a).
- **Tests:** `npm test` gives 62 pass.

**Blocked:**
- Publishing needs a recorded reciter permission. This is correct by rule.
- The 431 ayahs with repeated words are deliberately not given word timings.

## 7. 3D-Websites (studio, RainTech, Pizza Hut concept, Greenline)
**Requirements:**
- Premium, realistic websites: materials, lighting, interactions, and mobile presentation.
- RainTech: a Base44-inspired concept with cinematic close-ups of sprinkler heads, the controller and water. Keep the iPhone low-tier stills.
- Pizza Hut demo: exceptionally polished.
- A reusable system for future business sites.
- Do not touch the Base44 original or production. Do not start a competing redesign.

**Done and verified:**
- **RainTech:**
  - Base44-style rebuild with photo-led close-ups (fb11304, to be preserved).
  - Earlier realism passes (aab1e96, b4ec80a, 7710101).
  - Low-tier per-section stills (1e90fd7).
- **Pizzeria concept:** `/demos/pizzeria` (ba185d6).
- **Greenline:** lighting pass (06cd311).
- **Platform:** JSON-LD for client templates (0e8e31a). Brand-material selection and presets (d6e2d8f, 7460b98).
- **Delivery gate:** PASS 6/6 on the 20 Dec state.
- **Tests:** `npm run -s test:ai` gives 6 pass.

**Not done or unverified:**
- Freebuff commit 4f1c3c9 is not reachable from this session's repos (not found), so it was not integrated.
- **Lighthouse and form audit done 21 Dec** (local production build, Lighthouse 12 mobile):
  - Software-GL devices now get the static fallback: home performance 53→67, blocking time 110 s→0.76 s.
  - Low-tier idle rendering is capped at 10 fps (was 30).
  - Accessible names now include the visible text (WCAG 2.5.3) on the work cards and the RainTech logo.
  - Greenline footer contrast is fixed (4.1→6.6:1); Greenline accessibility score 100.
  - Contact forms already had shared client and server validation, a honeypot and an honest no-backend message.
  - After the change: test:ui 12/12 PASS, gate 8/8 PASS, RainTech, pizzeria and greenline accessibility 100.
  - Remaining Lighthouse notes: the home page's contrast flags are scroll-reveal text caught mid-fade (false positives), and demos are `noindex` on purpose (unofficial concepts).
- "Exceptionally polished / photoreal" is the owner's judgement; it is not claimed here.

## 8. Instagram research (summary)
- There are 33 unique references. #33 is De7qogiuoD5, brand materials, applied in 3D-Websites.
- Full table: TRACEABILITY.md. Registers: REFERENCES.md (the first 10) and REFERENCES-REGISTER-2.md.
- **Deliberately not adopted:** comment-for-DM calls to action, others' characters or footage, and unverifiable growth claims.

## 9. Historical requirements audit (21 Dec): outstanding work in order
1. ~~3D-Websites: contact-form validation and the Lighthouse/perf budget check~~ **done 21 Dec** (see section 7).
2. ~~Shorts-Studio: reframing audit and approval-queue UI review~~ **done 21 Dec** (6c7bad0, e40e666). Real multi-speaker footage is still untested (no authorized source reachable).
3. ~~YouTube-Production: fact-check pass~~ **already implemented** (`pipeline/stages/fact-check.ts`).
   - It extracts claims with evidence, then `research/verify.ts` checks every quote word for word against the stored source text and counts independent domains. Unverifiable claims can't pass on the model's word.
   - Packaging is its own stage (`packaging.ts`). No rebuild needed.
4. **Blocked on the owner:**
   - vidIQ connection.
   - YouTube API key or Studio CSV, for real outlier and retention data.
   - Reciter permission.
   - Router deploy approval.
   - Merging to main, or pointing project chats at the working branch.

## 10. Unrecoverable or unverifiable
- Freebuff Code's local work (separate app). Only commit 4f1c3c9 was named, and it is not in the accessible repos.
- The content of the Reference 2 screen recording: it was offered "if needed" and never received.
- Anything said in other Claude project chats. This record covers only the Creator Chat and the repositories.
