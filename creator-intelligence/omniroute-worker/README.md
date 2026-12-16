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
