# OmniRoute: keep coding when Claude Pro hits its limit

**Status: researched and smoke-tested. NOT installed for you, and NOT connected to any provider.**
Your Claude configuration was not touched.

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

## The "1.6 billion tokens" claim
- REF 7 showed a "Free-Tier Budget 1.6B" graphic. OmniRoute's own README now says "~11.7B free tokens a month
  adding up every catalog row, **ended offers included**; **~111M a month counting each shared quota once**."
- So that number is a sum across hundreds of providers, many of which need their own sign-up, a card, or a phone
  number. **It is not a personal allowance.** Free tiers change without notice.
- Realistic expectation: a handful of free coding-capable tiers (for example Gemini, Groq, Cerebras trial credit,
  OpenRouter `:free` models, NVIDIA NIM and DeepSeek sign-up credit). Each has its own daily or minute limits.
- These are good for continuing routine work. They are **not equal to Claude** on hard coding tasks.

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

**Tested here (real OmniRoute 3.8.55, real routing code):**
| Test | Result |
|---|---|
| Server with `REQUIRE_API_KEY=true`: request with no key / wrong key | HTTP 401 both |
| `bootstrap.mjs` on an empty server | Providers, combo `coding` and client key created in 8 s |
| Run again (idempotence) | Nothing duplicated |
| Fallback chain: Gemini with an invalid key → mock provider A answering 429 "quota exhausted" → mock provider B | Gemini rejected by Google's real API at boot ("Invalid API key") and disabled; A tried once, marked `quota_exhausted`; B answered. Requests 2–3 skipped A (cooldown). Call log shows combo step, client key and the provider that answered |
| Streaming (`stream: true`) and Anthropic-format `/v1/messages` | Both fall back correctly |
| Simulated free-host restart (data wiped, bootstrap re-run) | Same client key works again (HTTP 200) |

**Not yet tested:**
- A successful answer from a real free provider (needs your keys; the in-session key form was declined).
- The Docker build on Hugging Face itself (no Docker here, and Docker Hub rate-limited this machine).

So OmniRoute is **not "installed"** for you yet. The mechanism is proven; the live deployment is waiting on your
Space and keys.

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
