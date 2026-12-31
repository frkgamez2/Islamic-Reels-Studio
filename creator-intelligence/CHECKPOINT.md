# Checkpoint, 18 Dec 2026 (Claude usage nearly exhausted)

## Done and verified
- **Free AI router** (Cloudflare Worker, $0): Groq, Gemini, Workers AI, OpenRouter `:free`. Tiers fast/coding/strong,
  streaming, two-way fallback, cooldowns, usage in `/status`. All four projects use it (see omniroute-worker/README.md).
- **Coding agent**: Aider on the router, live-verified editing, testing and committing (see coding-agent/README.md).

## OmniRoute verdict
Worth keeping as a reference, not as the main gateway. Its full server needs ~740 MB RAM and no card-free host fits
(Hugging Face Docker Spaces now need PRO). Its real free capacity is ~111M tokens/month across ~26 separate accounts,
not 1.6B (see OMNIROUTE.md). Our router already covers the free providers we can actually access. Running both would
duplicate routing. If a computer becomes available, `omniroute-host/` can run full OmniRoute locally, with the router
added as an OpenAI-compatible provider.

## Not done (next steps, can be run with `ai-code` to save Claude usage)
1. 3D-Websites: Greenline originality pass, Lighthouse budget check, contact-form validation and SEO metadata audit.
2. Shorts-Studio: hook scoring via router `fast` tier, caption timing check, approval-queue UI review.
3. YouTube-Production: script fact-check pass via `strong` tier, thumbnail/title A/B packaging review.
4. Optional providers: GitHub Models (token saved, returns unusable replies from Workers); Cerebras skipped (card).

## Update 18 Dec 2026 (Master Mission 2)
- `ai-code` wrapper **verified**: fixed a failing test, tests passed, committed; refuses to run on main/master.
- **Independent agent on GitHub Actions** (`coding-agent/github-workflow/ai-agent.yml`, installed in Shorts-Studio,
  YouTube-Production, Islamic-Reels-Studio): edit `.agent/task.md` on the working branch from the GitHub app → Aider runs on
  free router models, runs tests, commits to the same branch, appends `.agent/history.md` (memory). Needs repo secret
  `OMNIROUTE_API_KEY` (cannot be set from this session: Actions API blocked). **Not yet run** (no secret yet).
- Cross-provider fallback observed live during reference analysis: gemini ERR → openrouter 429 → groq 200.
- Reference register for 20 new Instagram links: REFERENCES-REGISTER-2.md (captions only, videos not watched).
- 3D-Websites intentionally not changed this round (owner asked for no changes while PR #1 is open).
- Blocked: vidIQ (no vidIQ connector in this session); Actions secrets (proxy blocks Actions API).

## Update 19 Dec 2026
Completed and tested: Shorts caption readability QC (283 passed); Shorts retention drop-off module (tests pass);
YouTube narration long-sentence QC (180 passed, tsc clean); 3D-Websites production build + delivery gate PASS on desktop and
phone for / and /demos/greenline; ai-code re-verified with test override; Actions workflow hardened (branch checkout, PATH,
`test:` override). 18 reference videos watched (Whisper transcript + Gemini frames); register rewritten.
Still blocked: Actions run needs repo secret OMNIROUTE_API_KEY (this session cannot set Actions secrets or read runs);
vidIQ has no connector in this session.

## Update 19 Dec 2026 (round 2)
- 3D-Websites Greenline: warmer low sun, stronger contrast, deeper haze, eased hero scrim; gate PASS desktop+phone (06cd311).
  Studio hero verified fine (gate's black frame = intro fade timing).
- Agent workflow: preflight (secret, task file, router /health), actionlint clean, run step simulated locally end-to-end (key not in
  commits). Safest first task: coding-agent/FIRST-TASK.md.
- References reconciled (26 vs 22 explained); 4 carousels partly seen; 4 reels inaccessible (listed in register).
- HyperFrames evaluated, not integrated (duplicates Remotion). vidIQ connector exists in the directory; owner must connect it.

## Update 20 Dec 2026 (complete-execution round)
- **Agent sign-in without a secret:** the Actions workflow now uses GitHub's built-in OIDC identity token when repo secret
  `OMNIROUTE_API_KEY` is absent. Router endpoint `POST /auth/github` verifies GitHub's signature, issuer, audience
  `creator-ai-router` and owner `frkgamez2`, then issues a 2-hour HMAC session key (masked in logs). Code done, actionlint
  clean. **Router redeployed 20 Dec (owner-approved), live:** client key 200, forged session 401, invalid GitHub token refused.
- **ai-code fixes (live-verified):** free providers were cutting replies at ~1.7K tokens (empty/truncated files). Added
  `aider-models.yml` + `aider-metadata.json` (max_tokens 8–12K, $0 cost metadata); `.aider*` kept out of commits;
  `--no-gitignore`. New `auto` tier (default): strong for refactor/security/architecture, fast for short tasks, else coding.
- **Delegated to the free agent this round (then reviewed):** Shorts-Studio `media/second_opinion.py` (editor second opinion on
  the clip shortlist, router fast tier, no-op offline; 290 tests pass; live router call promoted the stronger clip) and
  YouTube-Production `analytics/retention.ts` (long-form drop-off finder with re-hook advice per script section; 18 tests, tsc clean).
- **3D-Websites RainTech:** scanned fir foliage (Poly Haven fir_tree_01), mowed-lawn blades/stripes, spray breakup, mountain
  erosion detail, window interiors, graded ledgestone/cedar/slate, iPhone hero shows the irrigation. Gate PASS 6/6.
- Still blocked: Actions secrets API (proxy), vidIQ connector (owner must connect), 4 Instagram reels with playback disabled.
- **Phone agent first real run succeeded** (Shorts-Studio run 50580582140): signed in via GitHub OIDC (no secret), Aider on the
  router edited `second_opinion.py`, committed, logged `.agent/history.md`; its 4 tests pass. Live fallback re-verified: coding tier
  `gemini/gemini-3.5-flash: ERR > groq/gpt-oss-120b: 200`.
- Deploy script fix: Node fetch ignores HTTPS_PROXY; deploy.mjs re-runs itself with NODE_USE_ENV_PROXY=1.
- **Gemini root cause:** `gemini-3.5-flash` returns 503 "high demand" on the free tier (Google-side). Fix: `gemini-3-flash-preview`
  (21/23 ok) leads coding/strong; 503-overload cools 5 min, timeouts 10 min (were 30 s); attempt timeout 45 s; models with <50% success
  over the last 6 h (n>=4) are demoted automatically. Deployed and verified: coding/strong answer from Gemini in ~1.5 s, fast from Groq.
- **Agent runs 2–4:** Shorts and YouTube CSV-import drafts both reported "success" with red tests (old workflow) → fixed by hand
  (Shorts 296 pass; YouTube unit suite 96 pass, tsc clean) and the workflow now re-runs tests, drops red commits and fails the run.
  New `.agent/queue.md` (up to 5 tasks per trigger). YouTube-Production gained `npm run test:unit` (no database needed).
- **Phone agent verified end to end on GitHub (20 Dec):** queue runs in Shorts-Studio (`summarize`, run 50587344971, tests passed;
  full suite 299 pass) and YouTube-Production (`averageRetention`, run 50587664945, tests passed; unit 98 pass, tsc clean).
  The safety net proved itself live: two earlier queue runs had red tests → commits dropped automatically, branch stayed green.
  Root cause of those reds: runner Python could not install `kokoro-onnx` so pytest was never installed → workflow now uses
  Python 3.12 and installs dependencies one by one when the full install fails.
- **3D-Websites:** JSON-LD (schema.org HomeAndConstructionBusiness) on client templates (agent draft + completion), lawn colour pass.
  Gate PASS 6/6.
- **Instagram:** no connector or legitimate public route plays the 4 playback-disabled reels (registry checked: vidIQ, Windsor,
  Supermetrics etc. only read your own accounts). Direct page scraping is refused by this session's safety policy. Caption findings applied.
- **When Claude usage runs out:** add `- [ ] task (files: …) (test: …)` lines to `.agent/queue.md` (ready lines in `.agent/backlog.md`)
  from the GitHub app; the free agent runs up to 5 per edit, tests each, keeps only green work, and logs everything in `.agent/history.md`.
