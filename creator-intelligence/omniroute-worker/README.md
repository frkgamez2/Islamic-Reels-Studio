# Free AI router (Cloudflare Worker) — a Cloudflare-compatible implementation, not the original OmniRoute

The full OmniRoute server stays in `../omniroute-host/` for a computer or paid host. This is a separate, much
smaller router that keeps only what the four projects use.

Why this exists: Hugging Face now requires a paid PRO plan for Docker Spaces, and OmniRoute needs ~740 MB of RAM,
more than other free hosts give. This Worker runs on Cloudflare's free plan (100,000 requests/day, no card) and
serves the same endpoints and model names the four projects already use, so their OmniRoute clients work unchanged.

- Endpoints: `POST /v1/chat/completions` (OpenAI, streaming supported), `POST /v1/messages` (Anthropic, text only),
  `GET /v1/models`, `GET /status` (usage, failures, cooldowns), `GET /health` (no key needed).
- Auth: `Authorization: Bearer <CLIENT_API_KEY>` or `x-api-key`.
- Models: `fast`, `coding`, `strong` (fallback chains across Gemini and Groq free tiers) or `gemini/<model>`,
  `groq/<model>`. Response headers `x-omniroute-provider`, `-model`, `-tokens-in`, `-tokens-out`, `-attempts`.
- Fallback: rate limit, quota, outage, bad provider key or retired model → cooldown stored in a Durable Object →
  next model. Cooled-down models are skipped until they recover.
- Secrets (dashboard only, never in files): `CLIENT_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`.
- Deploy/update: `node deploy.mjs` with a Cloudflare API token ("Edit Cloudflare Workers" template).

## Live verification (17 Dec 2026, deployed endpoint, real free-tier keys)
15/15 router tests passed: no key → 401; Gemini (gemini-3.5-flash) and Groq (gpt-oss-20b) direct; `fast`, `coding`,
`strong`; Anthropic `/v1/messages`; streaming; invalid model → clean 404; **real Groq 429 → Gemini answered**;
**real Gemini failure → Groq answered** (inside the `coding` tier); cooled-down model skipped; recovery after the
cooldown; `/status` usage tracking. All four projects' live tests passed through it (YouTube-Production 5/5,
Islamic-Reels-Studio 4/4, Shorts-Studio 4/4, 3D-Websites 3/3).
Note: Google retired gemini-2.5-flash/-lite for this key; tiers use the 3.x Flash models it accepts.
`GET /v1/provider-models` lists what each provider currently offers. Python clients must send a User-Agent
(Cloudflare blocks the default `Python-urllib` agent with error 1010).

## Providers (17 Dec 2026)
| Provider | Status | Free allowance | How to enable |
|---|---|---|---|
| Groq | **connected, live-tested** | per model ~8K tokens/min, ~100 req/day | secret `GROQ_API_KEY` |
| Gemini | **connected, live-tested** | Flash family; per-minute/day request limits | secret `GEMINI_API_KEY` |
| Cloudflare Workers AI | **connected, live-tested** (glm-4.7-flash, qwen2.5-coder-32b, llama-3.3-70b, llama-3.1-8b; streaming) | 10,000 Neurons/day, no key | built in (AI binding) |
| OpenRouter `:free` models | **connected, live-tested** (glm-5.3:free, nemotron-3.5-lightning:free; streaming; fallback). Account: $0 usage, $0 limit, free tier (shown in `/status`) | ~50 req/day without a deposit | secret `OPENROUTER_API_KEY` |
| GitHub Models | **token added, not working from Cloudflare**: every chat call returns plain-text "OK" (even with documented headers). Kept out of tiers; fallback handles it | low per-model daily limits | secret `GITHUB_MODELS_TOKEN` |
| NVIDIA NIM | ready, needs key | trial credits, trial-use terms | secret `NVIDIA_API_KEY` |
| Cerebras | ready, needs key | check current free tier | secret `CEREBRAS_API_KEY` |
A provider without its secret is skipped automatically. Live fallback into Workers AI verified
(groq bad model → gemini bad model → cfai answered).

## Failover tests (offline, no keys, $0)
- `node --no-warnings test-failover.mjs`: injects rate limits, daily-quota exhaustion, outages, timeouts, retired
  models, bad keys and malformed requests, then checks that each request moves to another provider, gets an answer,
  sets the right cooldown and never repeats an attempt. Covers both the OpenAI and Anthropic formats, and streaming.
- `node --no-warnings sim-server.mjs 8788`: a local copy of the router with Groq rate-limited and Gemini out of daily
  quota. Point a project at `http://127.0.0.1:8788/v1` with key `sim-key` to test its client end to end.
