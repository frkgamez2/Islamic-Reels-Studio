# OmniRoute from an iPhone only — setup guide

What this gives you: your own OmniRoute server on a free Hugging Face Space, reachable from Safari, with one
model name (`coding`) that falls back automatically across free-tier providers when one hits its limit.

What it does **not** do: it does not change the Claude app or Claude Code, and it does not touch your Claude
Pro login. Those always use Anthropic directly. OmniRoute is a separate, extra route for when Claude is used up.

## 1. Get free provider keys (no card needed for these)
Do at least two, so there is something to fall back to. Keep each key in your iPhone Passwords app.
| Provider | Where | Notes |
|---|---|---|
| Google AI Studio (Gemini) | aistudio.google.com → Get API key | Free tier, daily limits |
| Groq | console.groq.com → API Keys | Free tier, per-minute and daily limits |
| Cerebras | cloud.cerebras.ai → API Keys | Free tier |
| Mistral | console.mistral.ai → API Keys | Free "Experiment" plan needs phone verification |
| NVIDIA | build.nvidia.com → Get API key | Free credits for testing |
Limits change; each provider's own page is the source of truth. Free tiers may use your prompts to improve
their models; read each provider's terms before sending private code.

## 2. Create the Space (Safari)
1. huggingface.co → sign up (free) → **New Space**.
2. Name it, **SDK: Docker**, template **Blank**, hardware **CPU basic (free)**, visibility **Public** (see the note below).
3. In the Space, **Files → Add file → Create new file**: create `Dockerfile`, `README.md` and `bootstrap.mjs`
   with the exact contents of the files in this folder (copy each from GitHub in Safari).
4. **Settings → Variables and secrets → New secret** for each of these:
   - `INITIAL_PASSWORD`: a long dashboard password.
   - `CLIENT_API_KEY`: `sk-` followed by 32 random letters/digits (Passwords app → generate, remove symbols).
   - `GEMINI_API_KEY`, `GROQ_API_KEY`, … : the keys from step 1 (only the ones you have).
5. The Space builds and starts (a few minutes). The log should end with `[bootstrap] done`.

## 3. Use it from the iPhone
- **Dashboard and chat:** open `https://<your-user>-<space-name>.hf.space` in Safari → Share → **Add to Home
  Screen**. Log in with `INITIAL_PASSWORD`. Use **Playground → Chat**, model `coding`.

**Why Public:** a Private Space demands a Hugging Face token on every request, which phone apps cannot send
alongside the OmniRoute key. Public only exposes the three files (no secrets). Secrets stay private, every API
call needs your `CLIENT_API_KEY` (tested: no key or a wrong key gets HTTP 401) and the dashboard needs your
password. Anyone can see the Space exists; use a non-obvious name.
- **Apps that accept an OpenAI-compatible endpoint:** base URL `https://<your-user>-<space-name>.hf.space/v1`,
  API key = your `CLIENT_API_KEY`, model `coding`.
- **Real coding in a repo, phone only:** GitHub Codespaces in Safari (free monthly allowance on personal
  accounts) running a coding agent such as OpenCode or Aider pointed at the URL above. It works on a phone
  screen but is cramped, and GitHub does not officially support phone browsers.

## 4. Check fallback yourself
Dashboard → **Combos → coding** shows the order. **Logs** shows, per request, which provider answered and why
earlier ones were skipped (quota exhausted, invalid key, cooldown).

## Limits and costs (honest)
- Free CPU Spaces sleep after a period without visits and wipe their disk on restart. `bootstrap.mjs` rebuilds
  providers, the `coding` combo and your client key on every boot, so nothing needs re-entering; usage history
  is lost on restart.
- Hugging Face, the providers and their quotas can change terms at any time. Nothing here is unlimited.
- Never put a key in a file in the Space. Only use Secrets.
