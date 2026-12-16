# OmniRoute on your iPhone: setup (Safari only, about 10 minutes)

What you get: your own OmniRoute server on a free Hugging Face Space. All four projects (and any app that takes
an OpenAI-compatible URL) send requests to it. It falls back automatically across free Gemini and Groq models
when one hits its limit. It never touches the Claude app, Claude Code or your Claude Pro login.

Nothing here costs money. Never paste a key into a chat, a GitHub file or a Space file: only into the secret
fields named below.

## Step 1: free provider keys (save each in the Passwords app)
- **Groq** (you already have one): console.groq.com → **API Keys**.
- **Gemini**: open **aistudio.google.com** → sign in with Google → **Get API key** → **Create API key** → copy.
  Free tier, no card.

## Step 2: let this Claude session use Gemini (for testing)
In the Claude app: open this session's **environment settings** → **Network secrets** → **Add**:
- Host: `generativelanguage.googleapis.com`
- Type: Bearer token, value: your Gemini key.

## Step 3: Hugging Face account and token
1. **huggingface.co** → **Sign up** (free) → confirm your email.
2. Profile picture → **Settings** → **Access Tokens** → **Create new token** → type **Write** → name
   `claude-space` → **Create** → copy it.
3. Tell me "HF token ready". A secure form appears in the Claude app; paste the token there (not in the chat).
   With it I create the Space and upload `Dockerfile`, `README.md` and `bootstrap.mjs` for you. You can delete the
   token afterwards (same page → **Delete**).

## Step 4: Space secrets (only you can do this)
Open the Space I created (`huggingface.co/spaces/<your-name>/<space-name>`) → **Settings** → **Variables and
secrets** → **New secret**, four times:
| Name | Value |
|---|---|
| `INITIAL_PASSWORD` | a long password (Passwords app → new strong password) for the dashboard |
| `CLIENT_API_KEY` | `sk-` + 32 letters/digits (generate a password, remove symbols). Your apps use this |
| `GEMINI_API_KEY` | the Gemini key |
| `GROQ_API_KEY` | the Groq key |
Then **Settings** → **Factory rebuild**. After a few minutes the **Logs** tab ends with `[bootstrap] done`.

## Step 5: let this session test the Space
Tell me "secrets done". A second secure form asks for your `CLIENT_API_KEY` for the Space address. I then run
every project's live test against your Space and a real Gemini ↔ Groq fallback test, and report the results.

## Using it
- **Dashboard and chat**: open `https://<your-name>-<space-name>.hf.space` → Share → **Add to Home Screen**. Log in
  with `INITIAL_PASSWORD`. **Playground → Chat**, model `fast`, `coding` or `strong`.
- **Apps with an OpenAI-compatible setting**: base URL `https://<your-name>-<space-name>.hf.space/v1`, API key =
  `CLIENT_API_KEY`, model `fast`, `coding` or `strong`.
- **The projects**: set `OMNIROUTE_BASE_URL` to that `/v1` URL and `OMNIROUTE_API_KEY` to `CLIENT_API_KEY` in the
  project's own secret settings (never in a committed file).
- **Usage and limits**: dashboard **Logs** and **Analytics**, or `node omniroute-host/status.mjs`.

## Models
| Model name | For | Tries, in order |
|---|---|---|
| `fast` | titles, hooks, metadata | Groq gpt-oss-20b → Gemini Flash-Lite → more Groq → Gemini Flash |
| `coding` | scripts, JSON, code, copy review | Gemini Flash → Groq gpt-oss-120b → Gemini Flash-Lite → Groq qwen3.8-27b |
| `strong` | long stories, planning | Gemini Flash → Groq gpt-oss-120b → Groq qwen3.8-27b → coding models |
Picked from each provider's live model list at every boot, so retired models drop out by themselves.

## Why Public, and what that exposes
A Private Space demands a Hugging Face token on every request, which apps can't send alongside the OmniRoute key.
Public shows only the three files (no secrets). Every API call needs `CLIENT_API_KEY` (tested: no key or a wrong
key gets HTTP 401) and the dashboard needs your password. Use a non-obvious Space name. Groq's terms forbid
sharing API access, so keep `CLIENT_API_KEY` to yourself.

## Limits (honest)
- Groq free: per model about 8,000 tokens/min and 100 requests/day (measured). Gemini free: Flash models only,
  per-minute and per-day request limits. Nothing is unlimited; "1.6B tokens" is not your allowance (see
  `../OMNIROUTE.md`).
- Free Spaces sleep when unused (first request after that takes a minute) and wipe their disk on restart.
  `bootstrap.mjs` rebuilds everything from the secrets; usage history resets.
- Optional extra keys (`CEREBRAS_API_KEY`, `NVIDIA_API_KEY`) are picked up if you add them, but Cerebras's credit
  needs a card and expires, and NVIDIA is trial use only, so they are not needed.
