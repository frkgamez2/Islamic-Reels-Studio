// OmniRoute boot-time configuration for hosts whose disk is wiped on restart (e.g. a free Hugging Face Space).
// Reads secrets from environment variables, never prints them, and is idempotent: run it on every boot.
//
//   INITIAL_PASSWORD   dashboard password (OmniRoute's own variable; required)
//   CLIENT_API_KEY     fixed client key for your phone apps: sk- followed by 30+ letters/digits (required)
//   GEMINI_API_KEY, GROQ_API_KEY, CEREBRAS_API_KEY, MISTRAL_API_KEY, NVIDIA_API_KEY   free-tier provider keys (any subset)
//   COMBO_MODELS       optional comma list overriding the fallback order, e.g. "groq/openai/gpt-oss-120b,gemini/gemini-3.8-flash"
//   EXTRA_OPENAI_NODES optional JSON list of extra OpenAI-compatible endpoints:
//                      [{"name":"x","prefix":"x","baseUrl":"https://.../v1","keyEnv":"X_KEY","model":"m"}]
//   OMNIROUTE_URL      default http://127.0.0.1:${PORT || 20128}
const BASE = process.env.OMNIROUTE_URL || `http://127.0.0.1:${process.env.PORT || 20128}`;
const COMBO = process.env.COMBO_NAME || "coding";

// Free-tier providers, in fallback order, with a coding-capable model from OmniRoute's own catalog (v3.8.55).
const PROVIDERS = [
  { provider: "gemini", env: "GEMINI_API_KEY", model: "gemini-3.8-flash" },
  { provider: "groq", env: "GROQ_API_KEY", model: "openai/gpt-oss-120b" },
  { provider: "cerebras", env: "CEREBRAS_API_KEY", model: "zai-glm-4.7" },
  { provider: "mistral", env: "MISTRAL_API_KEY", model: "codestral-latest" },
  { provider: "nvidia", env: "NVIDIA_API_KEY", model: "moonshotai/kimi-k3.1-pro" },
];

const log = (...a) => console.log("[bootstrap]", ...a);
let cookie = "";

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

async function main() {
  const password = process.env.INITIAL_PASSWORD, clientKey = process.env.CLIENT_API_KEY;
  if (!password) throw new Error("INITIAL_PASSWORD is not set");
  if (!clientKey || !/^sk-[A-Za-z0-9_-]{29,}$/.test(clientKey)) throw new Error("CLIENT_API_KEY must be sk- followed by at least 29 letters/digits");
  await waitHealthy();
  const login = await call("/api/auth/login", "POST", { password });
  if (login.status !== 200) throw new Error(`dashboard login failed (HTTP ${login.status})`);

  const existing = ((await call("/api/providers?limit=5000")).data.connections || []).map((c) => c.provider);
  const targets = [];
  for (const p of PROVIDERS) {
    const key = process.env[p.env];
    if (!key) continue;
    if (!existing.includes(p.provider)) {
      const r = await call("/api/providers", "POST", { provider: p.provider, name: p.provider, apiKey: key, defaultModel: p.model });
      log(`provider ${p.provider}: ${r.status === 200 || r.status === 201 ? "added" : `FAILED (HTTP ${r.status})`}`);
      if (r.status >= 300) continue;
    } else log(`provider ${p.provider}: already present`);
    targets.push(`${p.provider}/${p.model}`);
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
    targets.push(`${n.prefix}/${n.model}`);
  }

  const models = (process.env.COMBO_MODELS ? process.env.COMBO_MODELS.split(",").map((s) => s.trim()).filter(Boolean) : targets);
  if (models.length) {
    const combos = (await call("/api/combos")).data.combos || [];
    const old = combos.find((c) => c.name === COMBO);
    if (old) await call(`/api/combos/${encodeURIComponent(old.id)}`, "DELETE");
    const r = await call("/api/combos", "POST", { name: COMBO, strategy: "priority", enabled: true, models, config: {} });
    log(`combo ${COMBO} (${models.length} targets, priority order): ${r.status < 300 ? "ready" : `FAILED (HTTP ${r.status})`}`);
  } else log("no provider keys set: combo not created");

  const keys = (await call("/api/keys")).data;
  const list = Array.isArray(keys) ? keys : keys.keys || [];
  if (!list.some((k) => k.name === "phone-client")) {
    const r = await call("/api/keys/import", "POST", { name: "phone-client", key: clientKey });
    log(`client key: ${r.status < 300 ? "imported" : `FAILED (HTTP ${r.status})`}`);
  } else log("client key: already present");
  log("done");
}

main().catch((e) => { console.error("[bootstrap] ERROR:", e.message); process.exitCode = 1; });
