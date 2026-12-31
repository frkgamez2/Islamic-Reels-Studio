# OmniRoute: keep coding when Claude Pro hits its limit

**Status (16 Dec 2026): the always-on router is a Cloudflare-compatible implementation, not the original
OmniRoute server.** Hugging Face now requires a paid PRO plan for Docker Spaces, and full OmniRoute needs ~740 MB of
RAM, more than any card-free host offers. So [`omniroute-worker/`](omniroute-worker/) is a small router written for
Cloudflare Workers' free plan. It speaks the same endpoints, model names and response headers the four projects use,
so they work unchanged. It has Gemini/Groq tiers, two-way fallback, cooldowns and usage tracking. It lacks the
original's dashboard, 100+ provider catalog, compression and other advanced features.
The original OmniRoute setup ([`omniroute-host/`](omniroute-host/)) is kept unchanged for a computer or paid host.

Cost safety: Cloudflare's Workers Free plan has no card on file; past its limits (100,000 requests/day, Durable
Object free quotas) requests fail until the daily reset, they are never billed. Gemini and Groq keys are free-tier
keys with no billing enabled. Your Claude configuration was not touched.

## Final state, 21 Dec 2026: what is actually running
**Running: the Cloudflare Worker router (`omniroute-worker/worker.js`), a lightweight OmniRoute-compatible alternative.**
It is not full OmniRoute. None of OmniRoute's code runs in it. It keeps OmniRoute's interface, so the four projects
need no changes:
- the OpenAI `/v1/chat/completions` and Anthropic `/v1/messages` endpoints;
- the tier names `fast`, `coding` and `strong`;
- the `x-omniroute-*` response headers.

**Full OmniRoute is not used.** It needs 573–690 MB of RAM and a 2.7 GB install. No card-free, always-on host fits
that (measured above). It also wants a computer or VPS left running.

**Providers connected (live `/status`)**

| Provider | State |
|---|---|
| Gemini (free Flash family) | Connected |
| Groq (gpt-oss 20b/120b, qwen) | Connected |
| Cloudflare Workers AI | Connected, through the Worker's own binding, no key |
| OpenRouter free models | Connected, account `isFreeTier: true`, usage $0 |
| GitHub Models | Key present but left out of the tiers: from Workers it answers "OK" in plain text |
| NVIDIA NIM, Cerebras | **No keys.** In the chains, skipped until free keys are added; nothing about their limits is claimed |

**What happens when a provider runs out (automatic; the caller never changes a model or key)**

| What the provider says | What the router does |
|---|---|
| Per-minute limit (429 with retry-after, "try again in 7.5s") | Next provider at once. The model is skipped for exactly the stated wait |
| Daily free quota used up (Gemini RESOURCE_EXHAUSTED …PerDay…, Groq "tokens per day", Workers AI "daily free allocation of 10,000 neurons") | Next provider. The model is skipped until its daily reset (Gemini 08:05 UTC, others 00:05 UTC), not retried every minute |
| Request too big for that model's free per-minute cap (413 "Request too large", "Requested 11895") | Next provider, no cooldown. The size estimate for that model is corrected from the number in the error |
| Outage or overload (503 "high demand") | Next provider. 5 min skip (30 s for other 5xx) |
| Timeout | Next provider. The attempt limit is learned per model (12–45 s); the model is skipped for 10 min |
| Retired or renamed model (404, "decommissioned") | Next provider. 1 h skip; models a provider no longer lists are dropped from tiers |
| Provider key rejected (401/403) | Next provider. 30 min skip |
| The request itself is malformed (400 that blames the input) | **Stops after 2 providers agree** and returns 400, so other quotas are not spent (new) |
| Everything fails | One pass only: each model at most once, 100 s budget, clear error naming every attempt. No retry loop |

Other protections:
- Models with 0 successes in 6 h (4 or more tries) go last.
- Identical requests in flight share one upstream call, and temperature-0 repeats are cached for 2 min.
- Every attempt is logged, and `/status` reports it.

**Proof (offline, simulated providers, $0): `test-failover.mjs`, 21 of 21 pass.** Each scenario was run, and each
time the request moved on and the cooldown was checked:
- rate limit;
- daily quota on 1, 2 and 3 providers in a row (Groq → Gemini → Workers AI → OpenRouter);
- outage;
- timeout (moved on after 301 ms with a 300 ms limit);
- retired model;
- bad key;
- all providers down (exactly 4 attempts, none repeated, twice in a row);
- malformed request (stopped after 2);
- Anthropic-format request with failover;
- Anthropic-format error;
- streaming request with failover;
- the `fast` tier skipping an exhausted model by itself.

Also PASS: `test-routing.mjs`, `test-efficiency.mjs`, `test-sizing.mjs`.

**The projects' own clients, end to end:** `sim-server.mjs` runs a local copy of the router in which Groq is
rate-limited and Gemini's daily quota is used up. Each project's real client code was pointed at it:
- 3D-Websites `chat()`;
- Islamic `chatJson()`, which returned parsed JSON;
- Shorts `omniroute.chat()`;
- YouTube `OmniRouteProvider.chat()`.

Every one got an answer from Workers AI after the router skipped the failed providers. The live router was not used.

**Live evidence that failover already works:** 147 attempts in 24 h, $0. `recentFailures` shows real daily-quota
429s (Workers AI neurons, Gemini), 413 too-large replies and 503 overloads. Requests still succeeded through the next
providers (gemini-3.5-flash-lite 61 of 62).

**Upstream provider quotas vs Claude's own limits**
- The router detects **upstream free-tier quotas** (Gemini, Groq, Workers AI, OpenRouter) from their error replies
  and moves on, as above. This is fully automatic.
- It cannot see or change **Claude's own subscription or app limits** (Claude Pro/Max usage, this app's limits).
  Those belong to Anthropic's service. Nothing here bypasses them.
- When Claude is limited, you can point a separate coding tool (Aider, or a Claude Code profile with
  `ANTHROPIC_BASE_URL` set to the router, as described above) at these free models. That is a different model, not
  more Claude.

**Remaining limits**
- **Not deployed.** The live router still runs the earlier version. The new fixes are tested offline and wait for
  your OK:
  - client-error stop;
  - request sizing;
  - failure causes;
  - dead-model demotion;
  - dedupe;
  - learned timeouts.
- Free capacity is bounded by each provider's free tier. When all of them are used up for the day, requests fail
  until the resets. Nothing is ever billed: no card is on any account.
- NVIDIA and Cerebras would add capacity once you create free keys. They were not tested, because no key exists.
- Live, still failing: gemini-3.5-flash (timeouts, now tried last), openrouter glm-5.3:free (0 of 6) and groq
  qwen3.8-27b (prompts over its 7k TPM; now skipped for big requests).

## Re-check, 21 Dec 2026: can full OmniRoute run on what we have?
**No; the Cloudflare router stays the practical solution.** Measured in this container (installed, run, removed):

| Measure | OmniRoute 3.8.55, no providers connected |
|---|---|
| Install (`npm install --omit=dev`) | 2.7 GB, 1 min 43 s |
| Memory at idle (2 processes) | 573 MB |
| Memory after 45 light requests | 690 MB, and still growing; its own Docker notes report much more under coding-agent load |
| Free hosts with no card | Render / Koyeb free: 512 MB (too small). Hugging Face Docker Spaces: now PRO only. Oracle / Google free VMs: card needed |

What runs instead, with no computer left on: the Cloudflare Worker router (`omniroute-worker/`), free plan, no card.

**Live router check (21 Dec, one status read):** 147 requests in 24 h, 106 succeeded, $0.
- gemini-3.5-flash-lite: 61 of 62 succeeded, the workhorse.
- groq gpt-oss-120b: 10 of 22, and gpt-oss-20b 9 of 11. Their failures are per-minute token limits on large prompts.
- cfai qwen2.5-coder: 19 of 22. Failures came from the 10,000-neuron daily cap and one prompt over its 32k context.
- gemini-3.5-flash 0 of 7 (timeouts, ~36 s each), openrouter glm-5.3:free 0 of 6, groq qwen3.8-27b 0 of 5 (over its 7k/1k TPM limits).
- NVIDIA and Cerebras appear in the tiers but have **no keys**, so they are skipped. They would need your free sign-ups.
  Nothing about their free limits is claimed until a key is tested.

**Fixed in the worker (tested offline; NOT deployed):**
- Requests are sized at chars/3 instead of chars/3.6. When a provider rejects a request and states its real size
  ("Requested 11895"), that model's estimate is corrected, so the same oversized request is not sent again.
- A context cap for the Workers AI coder model.
- `/status` now has `failureCauses24h`: each model's failures grouped by cause in plain words (daily quota, too large,
  per-minute limit, timed out, overloaded, retired model, key rejected).
- Earlier this round: duplicate suppression, a 2-minute cache for temperature-0 requests, and learned per-model timeouts.
- Clients in YouTube, Islamic and 3D-Websites now give up after 130 s instead of waiting forever on a hung connection.
  Shorts already had 180 s.
- Tests: `test-routing.mjs`, `test-efficiency.mjs`, `test-sizing.mjs`, all PASS.

## What it is (verified)
- `github.com/cheaper-inference/OmniRoute`, npm package `omniroute`. Version 3.8.55, MIT licence, TypeScript and
  Node.js (needs Node 22.22.2+ or 24+).
- A local gateway that gives your coding tools one endpoint:
  - OpenAI-style `/v1/chat/completions`.
  - Anthropic-style `/v1/messages`, which is what Claude Code speaks.
- It routes each request to a pool of providers you connect. When one fails, runs out of quota or is rate-limited,
  it tries the next eligible one ("combos", 22 routing strategies, circuit breakers and cooldowns).
- Claude Code integration, from its own CLI (`bin/cli/commands/*`, read in the package):
  - `omniroute launch`: starts Claude Code with `ANTHROPIC_BASE_URL` pointed at OmniRoute, for that session only.
  - `omniroute setup-claude`: writes **separate** Claude Code profiles under `~/.claude/profiles/<name>/`, used via
    `CLAUDE_CONFIG_DIR`. Your main config is untouched. **Use this one.**
  - `omniroute configure claude`: **edits `~/.claude/settings.json`**. Avoid it; it changes your existing setup.

## Smoke test in this container (15 Dec 2026)
| Check | Result |
|---|---|
| `npm install omniroute@3.8.55` | Worked: 1,349 packages, **2.4 GB** on disk |
| `omniroute serve` | Started; `/api/health` returned 200 in about 4 s |
| `/v1/models` | 200. It lists virtual "auto/…" combos, but none has a model behind it |
| `/v1/chat/completions` and `/v1/messages` | Both endpoints exist. Each answers "Combo has no executable targets", because no provider is connected |
| Auth on a fresh install | **No API key required on localhost** (`REQUIRE_API_KEY` defaults to false). Turn it on before anything else can reach the port |

Nothing was connected because that needs your provider accounts. This container is also deleted after the
session, so installing here would not help you.

## Real-provider tests (16 Dec 2026, OmniRoute 3.8.55, real Groq free-tier key)
| Test | Result |
|---|---|
| `fast`, `coding`, `strong` tiers and Anthropic-format `/v1/messages` | All answered by real Groq models |
| No client key | HTTP 401 |
| **Fallback, model unavailable**: retired model first in the chain | Groq answered 404 "does not exist"; the next model answered in the same request |
| **Fallback, rate limit**: `gpt-oss-20b` pushed past its real 8,000 tokens/min | Groq answered a real **429**; `qwen3.8-27b` answered; the next request skipped 20b while it cooled down |
| Usage tracking | Call log and analytics record provider, model, tokens in/out, latency, success rate, cost $0 |
| YouTube-Production live test | fast → gpt-oss-20b; coding/strong → gpt-oss-120b; every answer passed its zod schema |
| Islamic-Reels-Studio live test | Scripts via gpt-oss-120b, hooks via gpt-oss-20b, rows in `ai_usage` |
| Shorts-Studio live test | A free model wrote a story that passed `validate()`; clip title via gpt-oss-20b |
| 3D-Websites live test | Copy review caught the invented "Rated 4.9 by 2,000 customers"; draft listed facts to confirm |

Fallback so far is **between models of one provider** (each Groq model has its own limit bucket). **Cross-provider
fallback (Gemini ↔ Groq) is tested only with a fake provider until your Gemini key is connected.**

### Model selection (`omniroute-host/bootstrap.mjs`, picked from each provider's live model list at every boot)
| Tier (model name your apps send) | Used for | Order |
|---|---|---|
| `fast` | titles, hooks, metadata, short rewrites | Groq gpt-oss-20b → Gemini Flash-Lite → other Groq models → Gemini Flash |
| `coding` | scripts, structured JSON, code, copy review | Gemini Flash → Groq gpt-oss-120b → Gemini Flash-Lite → Groq qwen3.8-27b → … |
| `strong` | long stories, planning, hard reasoning | Gemini Flash → Groq gpt-oss-120b → Groq qwen3.8-27b → coding models |

Each project maps its own tasks to these tiers and logs provider, model and tokens per call.

### Checking usage, limits and remaining capacity
`node omniroute-host/status.mjs` (with `OMNIROUTE_URL` and `INITIAL_PASSWORD`). It only reads, so it uses no
quota. It shows requests, tokens, success rate and cost (24 h and 7 days), usage per model, models cooling down
right now, the last failures with their reason (account ids removed), and remaining free capacity for **the
providers you actually connected**. Each project also keeps its own usage log (`ai_usage` table,
`ai_usage.jsonl`, `.omniroute-usage.jsonl`, cost records).

## The "1.6 billion tokens" claim: checked
**Short answer: you do not have 1.6B tokens. With Groq connected, you have about 24M documented free tokens a
month, and in practice less, because per-minute and per-day limits bind first.**

- **Where 1.6B came from.** OmniRoute's own docs (`docs/reference/FREE_TIERS.md`, audited 2026-11-23) say:
  "Until this release, this page and the README said 1.62 billion free tokens a month. That was wrong. Four pools
  carried 93% of it, and all four had changed at the provider." It was a sum over ~34 provider pools.
- **Today's figures, same source** (confirmed from the live `/api/free-tier/summary` of our test server):
  - ~11.7B: every catalog row added up, **94.5% from offers that no longer exist**. Marketing-style count.
  - ~650M: the same sum, live offers only, but counting shared quotas several times.
  - **~111M a month: the real catalog-wide figure**, each shared quota once. It needs a separate account at
    about 26 providers, some with phone, Telegram, card or Chinese identity checks.
- **Is it free?** The recurring quotas are free. Excluded from the figure: one-time signup credits (Cerebras: $5
  once, needs a card, expires in 30 days), deposit boosts (OpenRouter needs a $10 top-up for its higher limit).
  We will not use any of those without your approval.
- **Expiry and restrictions.** Quotas reset per minute and per day; providers change them without notice (Google
  cut Gemini free limits 50–80% in Dec 2025; Groq retired models in 2026; Mistral and Hugging Face dropped free API
  access in Nov 2026). OmniRoute rates Gemini and Groq ToS "caution": Gemini's free tier is for developers building
  with Google models, and **Groq forbids reselling or sharing API access**, so the Space key is for you only.
- **What's usable for us:**
  | Provider | Documented free quota | Measured / published limits |
  |---|---|---|
  | Groq | ~24M tokens/month (4 chat models × ~200K tokens/day) | per model ~8,000 tokens/min and ~100 requests/day, measured from live headers |
  | Gemini (once connected) | no published token cap ("uncapped", not counted) | Flash family only; per-project requests/min and requests/day |
  So with both, a realistic day is a few hundred requests of short to medium size, plenty for titles, hooks, metadata,
  scripts and copy review; not enough for heavy agentic coding all day.

## Rules and risks you should know before using it
1. **Provider terms are yours to keep.**
   - Free tiers often forbid multi-accounting.
   - OmniRoute marks some providers `tos: avoid`, and the README advertises "TLS stealth".
   - Use only official API keys, one account per provider, within each free tier's rules.
2. **Don't route your Claude Pro subscription through it.**
   - Pro and Max are consumer subscriptions for Anthropic's own apps.
   - Piping the subscription's login into a third-party proxy may break Anthropic's terms and put your account at
     risk.
   - The safe pattern: **use Claude Code normally while you have quota. When you hit the limit, start the separate
     OmniRoute profile**, which uses other providers' API keys.
   - Claude via OmniRoute is possible only with a paid Anthropic **API key** (pay-per-use). That would cost money,
     so it stays off unless you approve it.
3. **Keys.** They are encrypted at rest in its database. Never commit `.env` or the data directory. Turn on
   `REQUIRE_API_KEY=true` and set a dashboard password.
4. **Memory.** Its Docker notes say coding agents need a large heap: "FATAL ERROR at ~12 GiB under two overlapping
   long contexts". A small free VPS will crash. Plan on 8 GB or more of RAM, or run it on a computer you own.
5. **Quality.** Fallback models write worse code. Keep them for routine tasks, and check their diffs more carefully.

## iPhone-only setup (investigated 15 Dec 2026): a free Hugging Face Space
**Verdict.** Phone-only operation is possible for **chat and API use**, not for redirecting Claude.
- An iPhone cannot run OmniRoute itself: iOS has no Termux-style Node environment, and OmniRoute's own docs list
  Desktop, Docker, VPS and Android (Termux) hosts, with the iOS option being only the dashboard as a PWA that
  needs a reachable server.
- The Claude app and Claude Code cloud sessions cannot be pointed at OmniRoute. Your Claude Pro login stays
  untouched.
- So OmniRoute must run on a host. The free host that can be set up entirely from Safari is a **Hugging Face
  Space** (Docker, CPU basic, free). Alternatives (Oracle Cloud Always Free, Google Cloud e2-micro) are also free
  but need a card for identity checks and a terminal-heavy setup. Render, Koyeb and similar free tiers have
  512 MB RAM, under OmniRoute's 1 GB minimum.
- Ready-to-deploy package: [`omniroute-host/`](omniroute-host/), which includes the Dockerfile, an idempotent
  `bootstrap.mjs` that rebuilds providers, combo and client key from Space Secrets at every boot (free Spaces wipe
  their disk), and the step-by-step guide [`SETUP-IPHONE.md`](omniroute-host/SETUP-IPHONE.md).

Earlier mechanism tests (15 Dec, fake providers) also passed: idempotent bootstrap, streaming fallback, and the
same client key working after a simulated free-host restart.

## Earlier options (need a computer)
- **This session runs in Anthropic's cloud.** Its model can't be redirected: cloud environments refuse variables
  that steer the session runtime. An iPhone can't run Node servers or Claude Code CLI itself either.
- **OmniRoute therefore needs an always-on computer running the Claude Code CLI**, which you control from the
  iPhone.

| Option | Cost | Effort | Notes |
|---|---|---|---|
| **A. A Mac or PC you already own, left on** | $0 | Low | Install Node 22 and Claude Code, then `npm i -g omniroute`, then `omniroute setup-claude`. Control it from the iPhone with Claude Code **Remote Control** or an SSH app (Termius or Blink). **Recommended if you have one** |
| B. A VPS | About $10–40/month for 8–16 GB RAM | Medium | Docker image `cheaperinference/omniroute`, bound to `127.0.0.1` behind an SSH tunnel or TLS. Needs your approval before any spend |
| C. Stay cloud-only | $0 | None | When Claude Pro runs out, wait for the reset. Planning work can continue in a free chat. No fallback |

## Setup steps for option A (when you say go)
1. `npm install -g omniroute@3.8.55`, then `omniroute serve --no-open`.
2. Open `http://localhost:20128`, set the dashboard password, and turn on "require API key". Create one key for
   Claude Code.
3. Connect free providers with your own accounts and API keys: Gemini (Google AI Studio), Groq, OpenRouter
   (`:free` models), Cerebras and DeepSeek. Check each provider's free-tier terms first.
4. Create a combo "coding-free", ordered by coding quality and with `priority` strategy. Exact model names change
   often, so pick them from the live list (`omniroute models`).
5. Run `omniroute setup-claude`. It creates a profile; it does not edit `~/.claude/settings.json`.
6. Use it: normal `claude` while you have Claude quota; `omniroute launch claude` (or the profile) once you hit the
   limit.
7. Verify with `omniroute test <provider>`, `omniroute quota` and a real coding task. Only then call it "installed".

## What's left (needs you, ~10 minutes in Safari)
1. Hugging Face account + write token → I create and upload the Space for you.
2. A free Gemini key → added to this environment's Network secrets, and as a Space secret.
3. Space secrets (`INITIAL_PASSWORD`, `CLIENT_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`).
4. I then run every project's live test against the Space and test Gemini ↔ Groq fallback for real.
Exact steps: [`omniroute-host/SETUP-IPHONE.md`](omniroute-host/SETUP-IPHONE.md).

## When Claude usage runs out (21 Dec 2026): what switches and what cannot
- **Claude app / subscription limit** (what ran out): it limits this Claude conversation itself. No router, OmniRoute
  included, can make the Claude app answer with another model. API fallback does **not** fix this.
- **Anthropic API quota**: only matters to code that calls Anthropic's API. Our projects call the free router instead, so
  they don't depend on it.
- **Other providers' limits** (Gemini, Groq, Workers AI, OpenRouter daily quotas): the router switches between these
  automatically (test-failover 21/21; live 429s observed and skipped).
- **What keeps the work going:** a separate coding agent that never uses Claude. It is Aider on the free router, running
  on GitHub Actions (`ai-agent.yml`, all 4 repos), and it loads CLAUDE.md, which points to MASTER.md, so project context
  carries over with no re-prompting.
  - **Handoff rule:** Claude writes each unfinished step to `.agent/queue.md` as it works and pushes it. The push starts
    the free agent at once (up to 5 tasks per run, tests each, keeps only green commits, logs to `.agent/history.md`).
  - **Progress page:** `.agent/PROGRESS.md` in each repo (open it in the GitHub app on the working branch): waiting,
    retrying, failed and done tasks, and every recent run with its result, attempts and providers. The workflow
    rewrites it after each run.
  - When Claude stops, the queued work continues with no action from you. To add work later, edit `.agent/queue.md` in
    the GitHub app.
- **Limits:**
  - Scheduled (timed) runs would need the workflow on `main` (GitHub runs schedules only from the default branch). Not
    done without your approval.
  - Free models are weaker than Claude. Tasks should be small and come with a test.


## Failed agent tasks (recovery)
Each queued task gets up to 3 attempts on different provider chains (the task's tier, then Groq-first, then Workers-AI-first);
a retry is told why the last attempt failed. A failed attempt's diff is saved in `.agent/failed/*.patch` before the branch is
reset, so work is never lost. A task that still fails is marked `- [!] … (FAILED in run N after 3 providers …)`; the next push
re-opens it once as `- [ ] … (retry)`. After that it stays `[!]` until someone edits it back to `[ ]`.

Run 50889814460 (21 Dec) showed why tasks on large files failed: Aider's "whole" format rewrote the full
490-line file and the free models' replies stopped at 0.4k-1k tokens, chopping the file. The agent now uses
search/replace edits ("diff"), and pinned retry chains get max_tokens 4000 (they had defaulted to 1,024).
Gemini's free tier allows 20 requests a day per model; after that the chain falls through to other providers.
