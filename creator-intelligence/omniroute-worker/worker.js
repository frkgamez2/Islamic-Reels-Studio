// Free-tier AI router for the four creator projects (Cloudflare Workers free plan).
// Drop-in for the OmniRoute endpoints the projects use: OpenAI /v1/chat/completions, Anthropic /v1/messages,
// /v1/models, with model names `fast`, `coding`, `strong` (or an explicit `provider/model`).
// Each tier is an ordered fallback chain across Gemini and Groq free-tier models. A model that fails with a
// rate limit, quota, outage or "model not found" is put on cooldown (in D1) and the next one is tried.
// Every call is logged to D1 (provider, model, tokens, latency, status, error). GET /status reports it.
//
// Secrets (Cloudflare dashboard → Worker → Settings → Variables and secrets): CLIENT_API_KEY, GEMINI_API_KEY,
// GROQ_API_KEY. Optional plain variables FAST_MODELS / CODING_MODELS / STRONG_MODELS (comma-separated
// provider/model lists) override the defaults below. Storage: Durable Object binding STORE (SQLite, free plan),
// or a D1 binding DB.

const PROVIDERS = {
  gemini: { url: "https://generativelanguage.googleapis.com/v1beta/openai", key: "GEMINI_API_KEY" },
  groq: { url: "https://api.groq.com/openai/v1", key: "GROQ_API_KEY" },
  // Cloudflare Workers AI through the Worker's own AI binding: free daily allowance, no extra key.
  cfai: { binding: true, key: "AI" },
  // Optional free tiers: each is used only once its secret is added in the Cloudflare dashboard.
  openrouter: { url: "https://openrouter.ai/api/v1", key: "OPENROUTER_API_KEY" },
  github: { url: "https://models.github.ai/inference", key: "GITHUB_MODELS_TOKEN", headers: { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" } },
  nvidia: { url: "https://integrate.api.nvidia.com/v1", key: "NVIDIA_API_KEY" },
  cerebras: { url: "https://api.cerebras.ai/v1", key: "CEREBRAS_API_KEY" },
};

// Free-tier models only (Gemini's free tier is the Flash family). Round-robin across providers, so one
// provider's outage or daily limit never empties a tier. Models a provider no longer lists are skipped.
// GitHub Models is excluded from the tiers: from Cloudflare Workers it answers every chat request with a plain-text
// "OK" (tested 18 Dec 2026). Call it explicitly as github/<model> to re-test.
const DEFAULT_TIERS = {
  fast: ["groq/openai/gpt-oss-20b", "gemini/gemini-3.5-flash-lite", "cfai/@cf/zai-org/glm-4.7-flash", "cerebras/gpt-oss-120b",
    "groq/qwen/qwen3.8-27b", "openrouter/nvidia/nemotron-3.5-lightning:free", "gemini/gemini-3.1-flash-lite",
    "cfai/@cf/meta/llama-3.1-8b-instruct-fast", "gemini/gemini-flash-lite-latest"],
  coding: ["gemini/gemini-3-flash-preview", "groq/openai/gpt-oss-120b", "openrouter/z-ai/glm-5.3:free",
    "cerebras/gpt-oss-120b", "nvidia/qwen/qwen3-coder-480b-a35b-instruct", "gemini/gemini-3.5-flash",
    "cfai/@cf/qwen/qwen2.5-coder-32b-instruct", "groq/qwen/qwen3.8-27b", "gemini/gemini-3.5-flash-lite", "groq/openai/gpt-oss-20b"],
  strong: ["gemini/gemini-3-flash-preview", "groq/openai/gpt-oss-120b", "openrouter/z-ai/glm-5.3:free",
    "nvidia/deepseek-ai/deepseek-v3.1", "gemini/gemini-flash-latest", "gemini/gemini-3.5-flash",
    "cfai/@cf/meta/llama-3.3-70b-instruct-fp8-fast", "groq/qwen/qwen3.8-27b", "openrouter/google/gemma-4-31b-it:free", "groq/openai/gpt-oss-20b"],
};

const MEASURED_LIMITS = {
  groq: "per model ~8,000 tokens/min and ~100 requests/day (measured from live headers, Dec 2026)",
  gemini: "free tier: Flash family only, per-project requests/min and requests/day (see ai.google.dev rate limits)",
};

const ATTEMPT_TIMEOUT_MS = 45_000;
// Whole-request budget across the fallback chain: past it, no new attempt is started (clients give up anyway,
// and a chain of slow failures otherwise holds a request for minutes).
const CHAIN_BUDGET_MS = 100_000;
const MODEL_LIST_TTL_MS = 3_600_000;
const modelCache = {}; // provider -> { at, ids:Set } (per isolate)
let schemaReady = false;

const json = (obj, status = 200, headers = {}) =>
  new Response(JSON.stringify(obj, null, 2), { status, headers: { "content-type": "application/json", ...headers } });
const redact = (s) => String(s ?? "").replace(/\b(org|acct|project|user)_[A-Za-z0-9]+/g, "$1_…").slice(0, 500);

function keyMatches(got, want) {
  if (!want || got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

// --- GitHub Actions sign-in without a stored secret -------------------------------------------------------------
// A workflow with `permissions: id-token: write` asks GitHub for an OIDC token (audience "creator-ai-router") and
// POSTs it to /auth/github. The router checks GitHub's signature, issuer, audience, expiry and that the repository
// belongs to an allowed owner, then returns a short-lived session token (HMAC-signed with the client key).
const GH_ISS = "https://token.actions.githubusercontent.com";
const GH_AUD = "creator-ai-router";
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const enc = new TextEncoder();
let jwksCache = { at: 0, keys: [] };
async function hmac(env, data) {
  const k = await crypto.subtle.importKey("raw", enc.encode(`gha-session:${env.CLIENT_API_KEY}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", k, enc.encode(data)));
}
async function verifyGithubOidc(jwt, env) {
  const [h, p, sig] = jwt.split(".");
  if (!sig) throw new Error("malformed token");
  const header = JSON.parse(new TextDecoder().decode(unb64u(h)));
  const claims = JSON.parse(new TextDecoder().decode(unb64u(p)));
  if (header.alg !== "RS256") throw new Error("unexpected alg");
  if (Date.now() - jwksCache.at > 3600_000 || !jwksCache.keys.some((k) => k.kid === header.kid)) {
    const r = await fetch(`${GH_ISS}/.well-known/jwks`, { signal: AbortSignal.timeout(8000) });
    jwksCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  }
  const jwk = jwksCache.keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("unknown signing key");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, unb64u(sig), enc.encode(`${h}.${p}`)))) throw new Error("bad signature");
  const now = Date.now() / 1000;
  if (claims.iss !== GH_ISS || claims.aud !== GH_AUD) throw new Error("wrong issuer or audience");
  if (!(claims.exp > now) || (claims.nbf && claims.nbf > now + 60)) throw new Error("expired");
  const owners = (env.GH_ALLOWED_OWNERS || "frkgamez2").toLowerCase().split(",").map((x) => x.trim());
  if (!owners.includes(String(claims.repository_owner || "").toLowerCase())) throw new Error("repository owner not allowed");
  return claims;
}
async function issueSession(req, env) {
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  let claims;
  try { claims = await verifyGithubOidc(jwt, env); } catch (e) {
    return json({ error: { message: `github sign-in refused: ${e.message}`, type: "authentication_error" } }, 401);
  }
  const ttl = 2 * 3600;
  const payload = b64u(enc.encode(JSON.stringify({ repo: claims.repository, exp: Math.floor(Date.now() / 1000) + ttl })));
  return json({ token: `gha1.${payload}.${await hmac(env, payload)}`, expires_in: ttl, repository: claims.repository });
}
async function sessionValid(tok, env) {
  const [v, payload, sig] = tok.split(".");
  if (v !== "gha1" || !sig || !env.CLIENT_API_KEY) return false;
  if (!keyMatches(sig, await hmac(env, payload))) return false;
  try { return JSON.parse(new TextDecoder().decode(unb64u(payload))).exp > Date.now() / 1000; } catch { return false; }
}

async function authorized(req, env) {
  const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const got = bearer || req.headers.get("x-api-key") || "";
  if (keyMatches(got, env.CLIENT_API_KEY || "")) return true;
  return got.startsWith("gha1.") ? sessionValid(got, env) : false;
}

async function ensureSchema(env) {
  if (schemaReady || !env.DB) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS calls (id INTEGER PRIMARY KEY, ts INTEGER, fmt TEXT, tier TEXT,
      provider TEXT, model TEXT, status INTEGER, ok INTEGER, tokens_in INTEGER, tokens_out INTEGER, latency_ms INTEGER,
      attempt INTEGER, error TEXT)`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS calls_ts ON calls(ts)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS cooldowns (target TEXT PRIMARY KEY, until INTEGER, reason TEXT)"),
  ]);
  schemaReady = true;
}

function tierList(env, tier) {
  const override = env[`${tier.toUpperCase()}_MODELS`];
  if (override) return override.split(",").map((s) => s.trim()).filter(Boolean);
  return DEFAULT_TIERS[tier];
}

async function providerModels(env, provider) {
  const c = modelCache[provider];
  if (c && Date.now() - c.at < MODEL_LIST_TTL_MS) return c.ids;
  const p = PROVIDERS[provider];
  if (!env[p.key]) return new Set();
  if (p.binding) return null; // no OpenAI-style model list: don't filter
  if (provider === "github") {
    try {
      const r = await fetch("https://models.github.ai/catalog/models", { headers: { authorization: `Bearer ${env[p.key]}`, accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(10_000) });
      if (!r.ok) return null;
      const ids = new Set((await r.json()).map((m) => m.id));
      modelCache[provider] = { at: Date.now(), ids };
      return ids;
    } catch { return null; }
  }
  try {
    const r = await fetch(`${p.url}/models`, { headers: { authorization: `Bearer ${env[p.key]}` }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return null; // unknown: don't filter
    const data = await r.json();
    const ids = new Set((data.data || []).map((m) => String(m.id).replace(/^models\//, "")));
    modelCache[provider] = { at: Date.now(), ids };
    return ids;
  } catch { return null; }
}

// Resolve the requested model name into an ordered list of { provider, model } targets.
async function resolveTargets(env, requested) {
  const name = String(requested || "coding");
  const tier = DEFAULT_TIERS[name] || env[`${name.toUpperCase()}_MODELS`] ? name : null;
  // A comma-separated list is an explicit fallback chain, e.g. "groq/openai/gpt-oss-20b,gemini/gemini-2.5-flash".
  const list = tier ? tierList(env, tier) : name.split(",").map((x) => x.trim()).filter(Boolean);
  const out = [];
  for (const entry of list) {
    const i = entry.indexOf("/");
    const provider = entry.slice(0, i), model = entry.slice(i + 1);
    if (!PROVIDERS[provider] || !env[PROVIDERS[provider].key]) continue;
    if (tier) {
      const ids = await providerModels(env, provider);
      if (ids && !ids.has(model)) continue;
    }
    out.push({ provider, model });
  }
  return { tier: tier || "explicit", targets: out };
}

// Models that reason before answering (measured 21 Dec 2026: empty replies at max_tokens 200, correct at 1,500).
const REASONING_MODELS = new Set(["cfai/@cf/zai-org/glm-4.7-flash", "openrouter/nvidia/nemotron-3.5-lightning:free",
  "groq/openai/gpt-oss-20b", "groq/openai/gpt-oss-120b", "cerebras/gpt-oss-120b"]);

// Free-tier per-minute caps (tokens in + requested out) that a single request can exceed outright: sending a
// bigger request only earns a 413/429 "Request too large", so such models are skipped for that request.
const REQUEST_TOKEN_CAP = { "groq/openai/gpt-oss-20b": 8000, "groq/openai/gpt-oss-120b": 8000, "groq/qwen/qwen3.8-27b": 7000,
  // Workers AI context windows (seen Dec 2026: a 32,769-token prompt sent to the 32k coder model)
  "cfai/@cf/qwen/qwen2.5-coder-32b-instruct": 32000 };
const OUTPUT_TOKEN_CAP = { "groq/qwen/qwen3.8-27b": 1000 };
// chars/3 is a first guess; code and JSON run nearer 2.3 chars a token (seen Dec 2026: requests the old chars/3.6
// estimate put under Groq's 8,000 TPM were 11,895 tokens). When a provider rejects a request and says how many
// tokens it really was, the model's correction factor is raised so the same mistake is not repeated (per isolate).
const sizeCorrection = {};
export function estimateTokens(body, id) {
  let chars = 0;
  for (const m of body.messages || []) chars += 4 + (typeof m.content === "string" ? m.content.length : JSON.stringify(m.content || "").length);
  return Math.ceil((chars / 3) * (sizeCorrection[id] || 1));
}
export function fitsRequest(id, body) {
  const out = Math.min(body.max_tokens || 1024, OUTPUT_TOKEN_CAP[id] ?? Infinity);
  return !(id in REQUEST_TOKEN_CAP) || estimateTokens(body, id) + out <= REQUEST_TOKEN_CAP[id];
}
/** Learn from "Limit L, Requested N" (Groq) / "contains at least N input tokens" (vLLM) errors. */
export function learnSize(id, body, text) {
  const m = /Requested (\d+)/.exec(text) || /at least (\d+) input tokens/.exec(text);
  if (!m) return;
  const out = /Requested/.test(m[0]) ? Math.min(body.max_tokens || 1024, OUTPUT_TOKEN_CAP[id] ?? Infinity) : 0;
  const real = Number(m[1]) - out, est = estimateTokens(body, id) / (sizeCorrection[id] || 1);
  if (real > 0 && est > 0) sizeCorrection[id] = Math.min(3, Math.max(sizeCorrection[id] || 1, (real / est) * 1.05));
}
export const _sizeCorrection = sizeCorrection;
// Seconds until the next daily quota reset: Gemini free tier resets at midnight Pacific (08:00 UTC, PST),
// Workers AI neurons at 00:00 UTC; others are assumed to reset at 00:00 UTC.
function untilDailyReset(provider, now = new Date()) {
  const hour = provider === "gemini" ? 8 : 0;
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, 5));
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return Math.ceil((next - now) / 1000);
}

function cooldownFor(status, text, headers, provider = "") {
  // Too large for this model's per-minute cap: says nothing about smaller requests, so no cooldown.
  if ((status === 413 || status === 429) && /request too large|reduce your message size/i.test(text)) return 0;
  const retry = Number(headers.get("retry-after"));
  const m = /try again in (?:(\d+)m)?([\d.]+)s/i.exec(text) || /retry in ([\d.]+)s/i.exec(text);
  let s = null;
  if (Number.isFinite(retry) && retry > 0) s = retry;
  else if (m) s = m.length === 3 ? Number(m[1] || 0) * 60 + Number(m[2]) : Number(m[1]);
  if (status === 429) {
    // Daily allowance used up: wait for the reset instead of retrying every hour.
    if (/per day|daily|RequestsPerDay|RPD|TPD|free allocation/i.test(text)) s = Math.max(s ?? 0, untilDailyReset(provider));
    else if (/quota/i.test(text) && !s) s = 3600;
    return Math.min(Math.max(s ?? 60, 5), 86_400);
  }
  if (status === 404) return 3600;      // model retired or not offered on this key
  if (status === 401 || status === 403 || (status === 400 && /api[ _-]?key/i.test(text))) return 1800; // bad provider key
  if (/timeout|timed out|aborted/i.test(text)) return 600;            // a timeout costs up to a minute: skip for 10 min
  if (status === 503 && /high demand|overloaded|unavailable/i.test(text)) return 300;
  if (status >= 500 || status === 0) return 30;
  return 0;
}


let healthCache = { at: 0, map: new Map() };
// Success rate per model over the last 6 hours (cached 60 s per isolate), used to demote unreliable models.
async function recentHealth(env) {
  if (!env.DB || Date.now() - healthCache.at < 60_000) return healthCache.map;
  try {
    const rows = (await env.DB.prepare(`SELECT provider, model, COUNT(*) n, SUM(ok) ok, AVG(CASE WHEN ok = 1 THEN latency_ms END) avg_ok,
      MAX(CASE WHEN ok = 1 THEN latency_ms END) max_ok FROM calls WHERE ts > ? GROUP BY provider, model`)
      .bind(Date.now() - 6 * 3600_000).all()).results || [];
    healthCache = { at: Date.now(), map: new Map(rows.map((r) => [`${r.provider}/${r.model}`,
      { n: Number(r.n), ok: Number(r.ok), avgOk: Number(r.avg_ok) || 0, maxOk: Number(r.max_ok) || 0 }])) };
  } catch { healthCache.at = Date.now(); }
  return healthCache.map;
}

// Per-attempt timeout learned from the model's own successful calls: a model that answers in 2 s and has
// not answered after 12 s is not going to; waiting the full 45 s just delays the next model in the chain.
// Long generations (big max_tokens) and models with too little history keep the flat 45 s.
const MIN_ATTEMPT_TIMEOUT_MS = 12_000;
export function attemptTimeoutMs(h, body) {
  if (!h || h.ok < 3 || !h.maxOk || (body?.max_tokens || 0) > 2048) return ATTEMPT_TIMEOUT_MS;
  return Math.round(Math.min(ATTEMPT_TIMEOUT_MS, Math.max(MIN_ATTEMPT_TIMEOUT_MS, 3 * h.avgOk, 1.5 * h.maxOk)));
}

/** A 400/422 that blames the request itself (not the model, the key or the size), so another provider won't help. */
export function isClientError(status, text) {
  return (status === 400 || status === 422)
    && !/model|api[ _-]?key|not found|decommission|unsupported|does not exist|context|too large|token|quota|rate|limit|safety|blocked/i.test(text);
}

const shouldFallBack = (status) => status === 0 || status === 400 || status === 401 || status === 403 || status === 404
  || status === 408 || status === 409 || status === 413 || status === 422 || status === 429 || status >= 500;

// Workers AI via the binding, wrapped as an OpenAI chat completion (or one-chunk SSE stream).
async function workersAI(env, b) {
  const input = { messages: b.messages, max_tokens: b.max_tokens || 1024 };
  if (b.temperature != null) input.temperature = b.temperature;
  if (b.response_format?.type === "json_object") input.response_format = { type: "json_object" };
  let out;
  try { out = await env.AI.run(b.model, input); } catch (e) {
    const m = String(e.message || e);
    const status = /neuron|limit|quota|capacity|429/i.test(m) ? 429 : /not found|no such model|5007/i.test(m) ? 404 : 502;
    return new Response(JSON.stringify({ error: { message: m } }), { status });
  }
  let text = out?.response ?? out?.choices?.[0]?.message?.content ?? "";
  if (typeof text !== "string") text = JSON.stringify(text);
  const usage = { prompt_tokens: out?.usage?.prompt_tokens ?? null, completion_tokens: out?.usage?.completion_tokens ?? null };
  const id = `cfai-${crypto.randomUUID()}`, created = Math.floor(Date.now() / 1000);
  if (b.stream) {
    const chunk = { id, object: "chat.completion.chunk", created, model: b.model, choices: [{ index: 0, delta: { role: "assistant", content: text }, finish_reason: "stop" }], usage };
    return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, { status: 200, headers: { "content-type": "text/event-stream" } });
  }
  return Response.json({ id, object: "chat.completion", created, model: b.model, choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }], usage });
}

// Call the chain. Returns { res, target, attempts, upstreamJson } or a final error response.
async function route(env, ctx, fmt, body) {
  await ensureSchema(env);
  let { tier, targets } = await resolveTargets(env, body.model);
  if (!targets.length) return { error: json({ error: { message: `no configured provider can serve model "${body.model}"`, type: "invalid_request_error" } }, 400) };

  const now = Date.now();
  const cooling = new Map();
  if (env.DB) {
    const rows = (await env.DB.prepare("SELECT target, until FROM cooldowns WHERE until > ?").bind(now).all()).results || [];
    for (const r of rows) cooling.set(r.target, r.until);
  }
  // Try models that are not cooling down first; if all are, try them anyway, soonest-recovering first.
  // Models whose per-minute cap this single request exceeds are left out entirely (unless nothing else is left).
  const fitting = targets.filter((t) => fitsRequest(`${t.provider}/${t.model}`, body));
  if (fitting.length) targets = fitting;
  const ready = targets.filter((t) => !cooling.has(`${t.provider}/${t.model}`));
  // Cooling models stay in the chain as a last resort, soonest-recovering first.
  const health = await recentHealth(env);
  const weak = (t) => { const h = health.get(`${t.provider}/${t.model}`); return h && h.n >= 4 && h.ok / h.n < 0.5 ? 1 : 0; };
  // "Dead": at least 4 attempts in 6 h and not one success. Tried only after everything else, cooling models included
  // (seen Dec 2026: a model at 0/7 that took ~36 s per failure sat in the middle of the coding chain).
  const dead = (t) => { const h = health.get(`${t.provider}/${t.model}`); return !!h && h.n >= 4 && h.ok === 0; };
  const alive = ready.filter((t) => !dead(t));
  alive.sort((a, b) => weak(a) - weak(b)); // stable: keeps the tier's preference order otherwise
  const order = [...alive, ...targets.filter((t) => cooling.has(`${t.provider}/${t.model}`))
    .sort((a, b) => cooling.get(`${a.provider}/${a.model}`) - cooling.get(`${b.provider}/${b.model}`)),
    ...ready.filter(dead)];
  const skipped = targets.length - ready.length;

  let last = null;
  const trail = [];
  const clientErrors = new Set();
  const chainStart = Date.now();
  for (let i = 0; i < order.length; i++) {
    const t = order[i], id = `${t.provider}/${t.model}`, p = PROVIDERS[t.provider];
    const left = CHAIN_BUDGET_MS - (Date.now() - chainStart);
    if (i > 0 && left < 5_000) { trail.push("budget:stop"); break; }
    const started = Date.now();
    const upstream = { ...body, model: t.model };
    // Reasoning models need room to think before they answer: give them at least 1,024 output tokens.
    if (REASONING_MODELS.has(id) && (upstream.max_tokens || 0) < 1024) upstream.max_tokens = 1024;
    let status = 0, text = "", res = null;
    try {
      res = p.binding ? await workersAI(env, upstream) : await fetch(`${p.url}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${env[p.key]}`, ...(p.headers || {}) },
        body: JSON.stringify(upstream),
        signal: AbortSignal.timeout(Math.min(Number(env.ATTEMPT_TIMEOUT_MS) || attemptTimeoutMs(health.get(id), body), Math.max(5_000, left))),
      });
      status = res.status;
    } catch (e) { text = `network: ${e.message}`; }

    // A success status with a non-JSON body (seen from GitHub Models) counts as a failed attempt.
    if (res && res.ok && !body.stream) {
      const raw = await res.text();
      try {
        const j = JSON.parse(raw);
        // An empty answer is a failed attempt, not a success (seen Dec 2026: reasoning models such as
        // glm-4.7-flash and nemotron-3.5-lightning spend a small max_tokens on hidden reasoning and return "").
        const msg = j?.choices?.[0]?.message;
        if (msg && !msg.content && !(msg.tool_calls && msg.tool_calls.length)) {
          res = new Response(`empty completion (finish_reason ${j.choices[0].finish_reason || "?"})`, { status: 502 });
          status = 502;
        } else res = new Response(raw, { status: res.status, headers: res.headers });
      } catch {
        const ct = res.headers.get("content-type") || "?";
        res = new Response(`non-JSON success (${ct}): ${raw.slice(0, 200)}`, { status: 502 });
        status = 502;
      }
    }
    if (res && res.ok) {
      const log = { fmt, tier, provider: t.provider, model: t.model, status, ok: 1, latency: Date.now() - started, attempt: i + 1 };
      trail.push(`${id}:${status}`);
      return { res, target: t, attempts: i + 1, skipped, trail, log };
    }
    if (res) text = await res.text().catch(() => "");
    if (status === 413 || /Requested \d+|at least \d+ input tokens/.test(text)) learnSize(id, body, text);
    const cd = cooldownFor(status, text, res ? res.headers : new Headers(), t.provider);
    trail.push(`${id}:${status || "ERR"}`);
    const err = redact(text);
    ctx.waitUntil(writeCall(env, { fmt, tier, provider: t.provider, model: t.model, status, ok: 0, latency: Date.now() - started, attempt: i + 1, error: err }));
    if (cd && env.DB) ctx.waitUntil(env.DB.prepare("INSERT OR REPLACE INTO cooldowns (target, until, reason) VALUES (?, ?, ?)").bind(id, Date.now() + cd * 1000, `${status} ${err.slice(0, 200)}`).run());
    last = { status: status || 502, text: err };
    if (!shouldFallBack(status)) break;
    // A malformed request fails the same way everywhere: after two providers reject it as the client's fault,
    // stop instead of spending every other provider's quota on it.
    if (isClientError(status, text)) {
      clientErrors.add(t.provider);
      if (clientErrors.size >= 2) { trail.push("client-error:stop"); break; }
    }
  }
  return {
    error: json({ error: { message: `all ${order.length} model(s) failed; last: ${last?.text || "unknown"}`, type: "upstream_error", attempts: trail } },
      [400, 404, 429].includes(last?.status) ? last.status : 502, { "x-omniroute-attempts": trail.join(" > ") }),
  };
}

async function writeCall(env, c) {
  if (!env.DB) return;
  try {
    await env.DB.prepare(`INSERT INTO calls (ts, fmt, tier, provider, model, status, ok, tokens_in, tokens_out, latency_ms, attempt, error)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(Date.now(), c.fmt, c.tier, c.provider, c.model, c.status, c.ok, c.tokensIn ?? null, c.tokensOut ?? null, c.latency, c.attempt, c.error ?? null).run();
  } catch { /* logging must never break a request */ }
}

function routerHeaders(r, tokensIn, tokensOut) {
  return {
    "x-omniroute-provider": r.target.provider,
    "x-omniroute-model": r.target.model,
    "x-omniroute-tokens-in": String(tokensIn ?? ""),
    "x-omniroute-tokens-out": String(tokensOut ?? ""),
    "x-omniroute-response-cost": "0",
    "x-omniroute-attempts": r.trail.join(" > "),
    "x-omniroute-skipped-cooling": String(r.skipped),
  };
}

// Duplicate suppression (per isolate). Identical requests in flight share one upstream call: clients that
// retry after their own timeout, or fan-out code that asks the same thing twice, no longer spend quota twice.
// Deterministic requests (temperature 0) are also answered from a 2-minute cache.
const inflight = new Map();
const recent = new Map();
const RECENT_TTL_MS = 120_000, RECENT_MAX = 200;
async function requestKey(body) {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(JSON.stringify(body)));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const dedupeStats = { upstream: 0, inflight: 0, cache: 0 };
async function routeJson(env, ctx, fmt, body) {
  const key = await requestKey(body);
  const cacheable = body.temperature === 0;
  const hit = cacheable ? recent.get(key) : null;
  if (hit && Date.now() - hit.at < RECENT_TTL_MS) { dedupeStats.cache++; return { ...hit.value, shared: "cache" }; }
  if (inflight.has(key)) { dedupeStats.inflight++; return { ...(await inflight.get(key)), shared: "inflight" }; }
  dedupeStats.upstream++;
  const p = (async () => {
    const r = await route(env, ctx, fmt, body);
    if (r.error) return { error: { status: r.error.status, text: await r.error.text(), headers: Object.fromEntries(r.error.headers) } };
    const data = await r.res.json();
    ctx.waitUntil(writeCall(env, { ...r.log, tokensIn: data.usage?.prompt_tokens, tokensOut: data.usage?.completion_tokens }));
    return { r, data };
  })();
  inflight.set(key, p);
  try {
    const v = await p;
    if (cacheable && !v.error) {
      recent.set(key, { at: Date.now(), value: v });
      if (recent.size > RECENT_MAX) recent.delete(recent.keys().next().value);
    }
    return v;
  } finally { inflight.delete(key); }
}
const rebuildError = (e) => new Response(e.text, { status: e.status, headers: e.headers });

async function handleOpenAI(req, env, ctx) {
  const body = await req.json().catch(() => null);
  if (!body || !Array.isArray(body.messages)) return json({ error: { message: "body must be JSON with messages[]", type: "invalid_request_error" } }, 400);
  const requested = body.model;
  if (body.stream) body.stream_options = { include_usage: true, ...(body.stream_options || {}) };
  if (body.stream) {
    const r = await route(env, ctx, "openai", body);
    if (r.error) return r.error;
    ctx.waitUntil(writeCall(env, r.log));
    return new Response(r.res.body, { status: 200, headers: { "content-type": "text/event-stream", "cache-control": "no-cache", ...routerHeaders(r) } });
  }
  const v = await routeJson(env, ctx, "openai", body);
  if (v.error) return rebuildError(v.error);
  const { r } = v;
  const tin = v.data.usage?.prompt_tokens, tout = v.data.usage?.completion_tokens;
  const data = { ...v.data, model: `${r.target.provider}/${r.target.model}`,
    omniroute: { requested, provider: r.target.provider, model: r.target.model, attempts: r.trail, shared: v.shared || null } };
  return json(data, 200, { ...routerHeaders(r, tin, tout), ...(v.shared ? { "x-omniroute-shared": v.shared } : {}) });
}

// Anthropic Messages format → OpenAI → back. Text content only (no tool use).
function anthropicToOpenAI(b) {
  const text = (c) => (typeof c === "string" ? c : (c || []).filter((x) => x.type === "text").map((x) => x.text).join("\n"));
  const messages = [];
  if (b.system) messages.push({ role: "system", content: text(b.system) });
  for (const m of b.messages || []) messages.push({ role: m.role === "assistant" ? "assistant" : "user", content: text(m.content) });
  const out = { model: b.model, messages, max_tokens: b.max_tokens || 1024 };
  if (b.temperature != null) out.temperature = b.temperature;
  if (b.top_p != null) out.top_p = b.top_p;
  if (b.stop_sequences) out.stop = b.stop_sequences;
  return out;
}

async function handleAnthropic(req, env, ctx) {
  const b = await req.json().catch(() => null);
  if (!b || !Array.isArray(b.messages)) return json({ type: "error", error: { type: "invalid_request_error", message: "body must be JSON with messages[]" } }, 400);
  const v = await routeJson(env, ctx, "anthropic", { ...anthropicToOpenAI(b), stream: false });
  if (v.error) {
    const e = JSON.parse(v.error.text);
    return json({ type: "error", error: { type: v.error.status === 429 ? "rate_limit_error" : "api_error", message: e.error.message } }, v.error.status);
  }
  const { r, data: d } = v;
  const tin = d.usage?.prompt_tokens ?? 0, tout = d.usage?.completion_tokens ?? 0;
  const fr = d.choices?.[0]?.finish_reason;
  const msg = {
    id: `msg_${d.id || crypto.randomUUID()}`, type: "message", role: "assistant", model: `${r.target.provider}/${r.target.model}`,
    content: [{ type: "text", text: d.choices?.[0]?.message?.content ?? "" }],
    stop_reason: fr === "length" ? "max_tokens" : fr === "stop" ? "end_turn" : fr || "end_turn", stop_sequence: null,
    usage: { input_tokens: tin, output_tokens: tout },
  };
  const headers = routerHeaders(r, tin, tout);
  if (!b.stream) return json(msg, 200, headers);
  const ev = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  const sse = ev("message_start", { message: { ...msg, content: [], usage: { input_tokens: tin, output_tokens: 0 } } })
    + ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } })
    + ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: msg.content[0].text } })
    + ev("content_block_stop", { index: 0 })
    + ev("message_delta", { delta: { stop_reason: msg.stop_reason, stop_sequence: null }, usage: { output_tokens: tout } })
    + ev("message_stop", {});
  return new Response(sse, { headers: { "content-type": "text/event-stream", ...headers } });
}

async function handleModels(env) {
  const data = Object.keys(DEFAULT_TIERS).map((id) => ({ id, object: "model", owned_by: "router", chain: tierList(env, id) }));
  return json({ object: "list", data });
}

/** A plain-words cause for a failed attempt, so /status says what to do about it. */
export function classifyFailure(status, text) {
  if (/neuron|daily|per day|RPD|exceeded your current quota/i.test(text)) return "daily free quota used up (resets daily)";
  if (/Requested \d+|context length|input tokens|too large/i.test(text) || status === 413) return "request too large for this model's free limits";
  if (status === 429) return "rate limited (per-minute)";
  if (/timeout|aborted/i.test(text) || status === 0) return "timed out";
  if (status === 503 || /high demand|overloaded|unavailable/i.test(text)) return "provider overloaded";
  if (status === 404 || /not found|no endpoints/i.test(text)) return "model not available (retired or renamed)";
  if (status === 401 || status === 403) return "key rejected or model not allowed for this key";
  if (status >= 500) return "provider error";
  return "other";
}

async function handleStatus(env) {
  await ensureSchema(env);
  const now = Date.now(), day = now - 86_400_000, week = now - 7 * 86_400_000;
  const q = (sql, ...a) => env.DB.prepare(sql).bind(...a).all().then((r) => r.results || []);
  const sum = `COUNT(*) AS requests, SUM(ok) AS ok, SUM(COALESCE(tokens_in,0)) AS tokens_in, SUM(COALESCE(tokens_out,0)) AS tokens_out, ROUND(AVG(latency_ms)) AS avg_latency_ms`;
  const [d, w, byModel, fails, cool, causes] = await Promise.all([
    q(`SELECT ${sum} FROM calls WHERE ts > ?`, day),
    q(`SELECT ${sum} FROM calls WHERE ts > ?`, week),
    q(`SELECT provider, model, ${sum} FROM calls WHERE ts > ? GROUP BY provider, model ORDER BY requests DESC`, day),
    q("SELECT ts, tier, provider, model, status, error FROM calls WHERE ok = 0 ORDER BY ts DESC LIMIT 20"),
    q("SELECT target, until, reason FROM cooldowns WHERE until > ? ORDER BY until", now),
    // why each model failed in the last 24 h: one row per model and status, with the latest error
    q(`SELECT provider, model, status, COUNT(*) AS n, MAX(ts) AS last_ts FROM calls WHERE ok = 0 AND ts > ? GROUP BY provider, model, status ORDER BY n DESC LIMIT 25`, day),
  ]);
  const lastErr = await Promise.all(causes.map((c) => q("SELECT error FROM calls WHERE ok = 0 AND provider = ? AND model = ? AND status = ? ORDER BY ts DESC LIMIT 1", c.provider, c.model, c.status)));
  const failureCauses24h = causes.map((c, i) => ({ target: `${c.provider}/${c.model}`, status: c.status, count: c.n,
    cause: classifyFailure(c.status, lastErr[i][0]?.error || ""), lastError: (lastErr[i][0]?.error || "").slice(0, 160) }));
  let openrouterAccount = null;
  if (env.OPENROUTER_API_KEY) {
    try {
      const r = await fetch("https://openrouter.ai/api/v1/key", { headers: { authorization: `Bearer ${env.OPENROUTER_API_KEY}` }, signal: AbortSignal.timeout(8000) });
      const d = (await r.json()).data || {};
      openrouterAccount = { usageUsd: d.usage, limitUsd: d.limit, isFreeTier: d.is_free_tier, rateLimit: d.rate_limit };
    } catch { /* optional */ }
  }
  const providers = Object.fromEntries(Object.entries(PROVIDERS).map(([k, p]) => [k, Boolean(env[p.key])]));
  return json({
    providersConfigured: providers,
    tiers: Object.fromEntries(Object.keys(DEFAULT_TIERS).map((t) => [t, tierList(env, t)])),
    last24h: d[0], last7d: w[0], byModel24h: byModel,
    duplicateSuppressionThisIsolate: { ...dedupeStats },
    failureCauses24h,
    coolingDownNow: cool.map((c) => ({ target: c.target, secondsLeft: Math.round((c.until - now) / 1000), reason: c.reason })),
    recentFailures: fails.map((f) => ({ ...f, at: new Date(f.ts).toISOString(), ts: undefined })),
    estimatedCostUsd: 0,
    openrouterAccount,
    limits: Object.fromEntries(Object.keys(providers).filter((k) => providers[k]).map((k) => [k, MEASURED_LIMITS[k]])),
    note: "Free tiers only. Capacity is bounded by each provider's per-minute and per-day limits; nothing here is unlimited.",
  });
}

// SQLite-backed Durable Object holding the call log and cooldowns (one instance, "main").
export class RouterStore {
  constructor(state) { this.sql = state.storage.sql; }
  async fetch(req) {
    const stmts = await req.json();
    return Response.json(stmts.map(({ sql, args }) => this.sql.exec(sql, ...(args || [])).toArray()));
  }
}

// D1-shaped adapter over the Durable Object, so the routing code is storage-agnostic.
function storeDB(ns) {
  const stub = ns.get(ns.idFromName("main"));
  const run = async (stmts) => {
    const r = await stub.fetch("https://store/q", { method: "POST", body: JSON.stringify(stmts) });
    if (!r.ok) throw new Error(`store: HTTP ${r.status}`);
    return r.json();
  };
  return {
    prepare(sql) {
      let args = [];
      const s = {
        bind: (...a) => { args = a; return s; },
        all: async () => ({ results: (await run([{ sql, args }]))[0] }),
        run: async () => { await run([{ sql, args }]); },
        stmt: () => ({ sql, args }),
      };
      return s;
    },
    batch: (list) => run(list.map((s) => s.stmt())),
  };
}

export default {
  async fetch(req, baseEnv, ctx) {
    const env = baseEnv.STORE && !baseEnv.DB ? Object.create(baseEnv, { DB: { value: storeDB(baseEnv.STORE) } }) : baseEnv;
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (path === "/" || path === "/health") return json({ ok: true, service: "creator AI router", endpoints: ["/v1/chat/completions", "/v1/messages", "/v1/models", "/status"] });
    if (req.method === "POST" && path === "/auth/github") return await issueSession(req, env);
    if (!(await authorized(req, env))) return json({ error: { message: "missing or invalid API key", type: "authentication_error" } }, 401);
    try {
      if (req.method === "POST" && path === "/v1/chat/completions") return await handleOpenAI(req, env, ctx);
      if (req.method === "POST" && path === "/v1/messages") return await handleAnthropic(req, env, ctx);
      if (req.method === "GET" && path === "/v1/models") return await handleModels(env);
      if (req.method === "GET" && path === "/status") return await handleStatus(env);
      if (req.method === "GET" && path === "/v1/provider-models") {
        const out = {};
        for (const p of Object.keys(PROVIDERS)) { const ids = await providerModels(env, p); out[p] = ids ? [...ids].sort() : null; }
        return json(out);
      }
      return json({ error: { message: "not found" } }, 404);
    } catch (e) {
      return json({ error: { message: `router error: ${redact(e.message)}`, type: "router_error" } }, 500);
    }
  },
};
