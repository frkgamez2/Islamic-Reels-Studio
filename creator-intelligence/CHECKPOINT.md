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
