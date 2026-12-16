// OmniRoute boot-time configuration for hosts whose disk is wiped on restart (e.g. a free Hugging Face Space).
// Reads secrets from environment variables, never prints them, and is idempotent: run it on every boot.
//
//   INITIAL_PASSWORD   dashboard password (OmniRoute's own variable; required)
//   CLIENT_API_KEY     fixed client key for your apps: sk- followed by 29+ letters/digits (required)
//   GEMINI_API_KEY, GROQ_API_KEY, CEREBRAS_API_KEY, MISTRAL_API_KEY, NVIDIA_API_KEY   free-tier provider keys (any subset)
//   FAST_MODELS, CODING_MODELS, STRONG_MODELS   optional comma lists overriding a tier's fallback order,
//                      e.g. "groq/openai/gpt-oss-20b,gemini/gemini-3.1-flash-lite"
//   EXTRA_OPENAI_NODES optional JSON list of extra OpenAI-compatible endpoints:
//                      [{"name":"x","prefix":"x","baseUrl":"https://.../v1","keyEnv":"X_KEY","model":"m","tiers":["coding"]}]
//   OMNIROUTE_URL      default http://127.0.0.1:${PORT || 20128}
//
// Three combos (model names your apps use), each a priority fallback chain across providers:
//   fast    lightweight, quick models for simple tasks (titles, tags, classification, short rewrites)
//   coding  the default: good quality at free-tier speed (scripts, code edits, analysis)
//   strong  the strongest free models first (hard reasoning, long planning); falls back to coding-grade models
// Models are picked at every boot from each provider's live model list, so retired names drop out by themselves.
const BASE = process.env.OMNIROUTE_URL || `http://127.0.0.1:${process.env.PORT || 20128}`;

const ver = (id) => (id.match(/-(\d+(?:\.\d+)?)-/) || [0, "0"])[1].split(".").map(Number);
const newest = (ids, re) => ids.filter((id) => re.test(id)).sort((a, b) => {
  const [x, y] = [ver(a), ver(b)];
  return (y[0] - x[0]) || ((y[1] || 0) - (x[1] || 0));
})[0];
// every preferred model the provider offers, in preference order (each Groq model has its own rate limit)
const all = (ids, prefs) => prefs.filter((p) => ids.includes(p));
const compact = (xs) => xs.filter(Boolean);

// How to list each provider's models, and which model goes in which tier (null = provider not used in that tier).
const PROVIDERS = [
  {
    provider: "gemini", env: "GEMINI_API_KEY",
    list: (key) => getJson("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", { "x-goog-api-key": key })
      .then((d) => (d.models || []).map((m) => m.name.replace(/^models\//, ""))),
    pick: (ids) => {
      const lite = newest(ids, /^gemini-\d+(\.\d+)?-flash-lite$/) || newest(ids, /^gemini-\d+(\.\d+)?-flash-lite-preview[\w-]*$/);
      const flash = newest(ids, /^gemini-\d+(\.\d+)?-flash$/) || newest(ids, /^gemini-\d+(\.\d+)?-flash-preview[\w-]*$/);
      const pro = newest(ids, /^gemini-\d+(\.\d+)?-pro$/) || newest(ids, /^gemini-\d+(\.\d+)?-pro-preview[\w-]*$/);
      // Free tier is Flash-family only (Pro left it in 2026); Pro is used only when GEMINI_USE_PRO=1 (paid tier).
      const usePro = process.env.GEMINI_USE_PRO === "1";
      return { fast: compact([lite, flash]), coding: compact([flash, lite]), strong: compact([usePro ? pro : null, flash]) };
    },
  },
  {
    provider: "groq", env: "GROQ_API_KEY",
    list: (key) => getJson("https://api.groq.com/openai/v1/models", { authorization: `Bearer ${key}` }).then((d) => (d.data || []).map((m) => m.id)),
    pick: (ids) => ({
      fast: all(ids, ["openai/gpt-oss-20b", "llama-3.1-8b-instant", "qwen/qwen3.8-27b"]),
      coding: all(ids, ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "llama-3.3-70b-versatile", "openai/gpt-oss-20b"]),
      strong: all(ids, ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "llama-3.3-70b-versatile"]),
    }),
  },
  {
    provider: "cerebras", env: "CEREBRAS_API_KEY",
    list: (key) => getJson("https://api.cerebras.ai/v1/models", { authorization: `Bearer ${key}` }).then((d) => (d.data || []).map((m) => m.id)),
    pick: (ids) => ({ fast: all(ids, ["llama3.1-8b"]), coding: all(ids, ["zai-glm-4.7", "gpt-oss-120b", "qwen-3-235b-a22b-instruct-2507"]), strong: all(ids, ["zai-glm-4.7", "gpt-oss-120b"]) }),
  },
  // Mistral's free mode no longer includes API access (OmniRoute free-tier audit, 2026-11-23): only with a paid key.
  { provider: "mistral", env: "MISTRAL_API_KEY", fixed: { coding: ["codestral-latest"], strong: ["mistral-large-latest"], fast: ["mistral-small-latest"] } },
  { provider: "nvidia", env: "NVIDIA_API_KEY", fixed: { coding: ["moonshotai/kimi-k3.1-pro"], strong: ["moonshotai/kimi-k3.1-pro"] } },
];
// Order of providers inside each tier (first = tried first).
const ORDER = {
  fast: ["groq", "gemini", "cerebras", "mistral"],            // Groq answers in well under a second
  coding: ["gemini", "groq", "cerebras", "mistral", "nvidia"],
  strong: ["gemini", "nvidia", "groq", "cerebras", "mistral"],
};

const log = (...a) => console.log("[bootstrap]", ...a);
let cookie = "";

async function getJson(url, headers) {
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function call(path, method = "GET", body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "content-type": "application/json", accept: "application/json", ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

async function waitHealthy() {
  for (let i = 0; i < 300; i++) {
    try { if ((await fetch(BASE + "/api/health")).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("OmniRoute did not become healthy within 10 minutes");
}

async function setCombo(name, models) {
  const combos = (await call("/api/combos")).data.combos || [];
  const old = combos.find((c) => c.name === name);
  if (old) await call(`/api/combos/${encodeURIComponent(old.id)}`, "DELETE");
  if (!models.length) return log(`combo ${name}: no models available, not created`);
  const r = await call("/api/combos", "POST", { name, strategy: "priority", enabled: true, models, config: {} });
  log(`combo ${name}: ${r.status < 300 ? "ready" : `FAILED (HTTP ${r.status})`} -> ${models.join(" > ")}`);
}

async function main() {
  const password = process.env.INITIAL_PASSWORD, clientKey = process.env.CLIENT_API_KEY;
  if (!password) throw new Error("INITIAL_PASSWORD is not set");
  if (!clientKey || !/^sk-[A-Za-z0-9_-]{29,}$/.test(clientKey)) throw new Error("CLIENT_API_KEY must be sk- followed by at least 29 letters/digits");
  await waitHealthy();
  const login = await call("/api/auth/login", "POST", { password });
  if (login.status !== 200) throw new Error(`dashboard login failed (HTTP ${login.status})`);

  const existing = ((await call("/api/providers?limit=5000")).data.connections || []).map((c) => c.provider);
  const tiers = { fast: {}, coding: {}, strong: {} };
  for (const p of PROVIDERS) {
    const key = process.env[p.env];
    if (!key) continue;
    let chosen = p.fixed;
    if (!chosen) {
      try { chosen = p.pick(await p.list(key)); }
      catch (e) { log(`provider ${p.provider}: model list failed (${e.message}); skipped`); continue; }
    }
    const def = (chosen.coding || [])[0] || (chosen.strong || [])[0] || (chosen.fast || [])[0];
    if (!def) { log(`provider ${p.provider}: none of the expected models is offered; skipped`); continue; }
    if (!existing.includes(p.provider)) {
      const r = await call("/api/providers", "POST", { provider: p.provider, name: p.provider, apiKey: key, defaultModel: def });
      log(`provider ${p.provider}: ${r.status < 300 ? "added" : `FAILED (HTTP ${r.status})`}`);
      if (r.status >= 300) continue;
    } else log(`provider ${p.provider}: already present`);
    for (const t of Object.keys(tiers)) if ((chosen[t] || []).length) tiers[t][p.provider] = chosen[t].map((m) => `${p.provider}/${m}`);
  }

  let extra = [];
  try { extra = JSON.parse(process.env.EXTRA_OPENAI_NODES || "[]"); } catch { log("EXTRA_OPENAI_NODES is not valid JSON; ignored"); }
  const nodes = (await call("/api/provider-nodes")).data.nodes || [];
  for (const n of extra) {
    let node = nodes.find((x) => x.prefix === n.prefix);
    if (!node) {
      const r = await call("/api/provider-nodes", "POST", { name: n.name, prefix: n.prefix, type: "openai-compatible", apiType: "chat", baseUrl: n.baseUrl });
      node = r.data.node;
      log(`node ${n.prefix}: ${node ? "added" : `FAILED (HTTP ${r.status})`}`);
      if (!node) continue;
    }
    if (!existing.includes(node.id)) {
      const r = await call("/api/providers", "POST", { provider: node.id, name: n.name, apiKey: process.env[n.keyEnv] || "none", defaultModel: n.model });
      log(`node ${n.prefix} connection: ${r.status < 300 ? "added" : `FAILED (HTTP ${r.status})`}`);
    }
    for (const t of n.tiers || ["coding"]) if (tiers[t]) tiers[t][n.prefix] = [`${n.prefix}/${n.model}`];
  }

  for (const t of Object.keys(tiers)) {
    const override = process.env[`${t.toUpperCase()}_MODELS`];
    // Round-robin across providers: every provider's best model first, then each provider's next model, ...
    const provs = [...ORDER[t].filter((p) => tiers[t][p]), ...Object.keys(tiers[t]).filter((p) => !ORDER[t].includes(p))];
    const ordered = [];
    if (override) ordered.push(...override.split(",").map((s) => s.trim()).filter(Boolean));
    else for (let i = 0; provs.some((p) => tiers[t][p][i]); i++) for (const p of provs) if (tiers[t][p][i]) ordered.push(tiers[t][p][i]);
    // strong falls back to coding-grade models when every strong model is out of quota
    if (t === "strong" && !override) for (const list of Object.values(tiers.coding)) for (const m of list) if (!ordered.includes(m)) ordered.push(m);
    await setCombo(t, ordered);
  }

  const keys = (await call("/api/keys")).data;
  const list = Array.isArray(keys) ? keys : keys.keys || [];
  if (!list.some((k) => k.name === "phone-client")) {
    const r = await call("/api/keys/import", "POST", { name: "phone-client", key: clientKey });
    log(`client key: ${r.status < 300 ? "imported" : `FAILED (HTTP ${r.status})`}`);
  } else log("client key: already present");
  log("done");
}

main().catch((e) => { console.error("[bootstrap] ERROR:", e.message); process.exitCode = 1; });
