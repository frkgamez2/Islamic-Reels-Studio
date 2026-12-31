// OmniRoute status report: usage, failures, cooldowns and realistic remaining free capacity.
//
//   OMNIROUTE_URL=https://<user>-<space>.hf.space INITIAL_PASSWORD=... node status.mjs [--json]
//
// Reads only (dashboard login + GET requests). It never sends a model request, so it costs no quota.
// Provider error messages are shown with account/organization ids removed.
const BASE = (process.env.OMNIROUTE_URL || "http://127.0.0.1:20128").replace(/\/+$/, "");
const asJson = process.argv.includes("--json");

// Free-tier limits measured on our own accounts (live response headers, Dec 2026). Providers change these.
const MEASURED = {
  groq: "per model: ~8,000 tokens/min, ~100 requests/day (each model has its own bucket)",
  gemini: "Flash family only; per-project requests/min and requests/day, no published token cap",
};

const redact = (s) => String(s ?? "").replace(/\b(org|acct|project|user)_[A-Za-z0-9]+/g, "$1_…");
const fmt = (n) => (typeof n === "number" ? n.toLocaleString("en-US") : String(n ?? "?"));

async function login() {
  const password = process.env.INITIAL_PASSWORD;
  if (!password) throw new Error("set INITIAL_PASSWORD (the dashboard password)");
  const r = await fetch(`${BASE}/api/auth/login`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }),
  });
  if (!r.ok) throw new Error(`dashboard login failed (HTTP ${r.status})`);
  return (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
}

async function get(cookie, path) {
  const r = await fetch(BASE + path, { headers: { cookie } });
  if (!r.ok) return null;
  try { return await r.json(); } catch { return null; }
}

const cookie = await login();
const [day, week, limits, logs, free, providers, combos] = await Promise.all([
  get(cookie, "/api/usage/analytics?range=1d"),
  get(cookie, "/api/usage/analytics?range=7d"),
  get(cookie, "/api/rate-limits"),
  get(cookie, "/api/usage/call-logs?limit=200"),
  get(cookie, "/api/free-tier/summary"),
  get(cookie, "/api/providers?limit=5000"),
  get(cookie, "/api/combos"),
]);

const connected = [...new Set((providers?.connections || []).filter((c) => c.isActive !== false).map((c) => c.provider))];
// Our realistic ceiling: only catalog rows of providers we actually connected, recurring, still routable.
const ours = (free?.perModel || []).filter((m) => connected.includes(m.provider) && m.routable !== false);
const capped = ours.filter((m) => m.monthlyTokens > 0 && /^recurring/.test(m.freeType));
const pools = new Map();
for (const m of capped) pools.set(m.poolKey || `${m.provider}/${m.modelId}`, m.monthlyTokens);
const ourCeiling = [...pools.values()].reduce((a, b) => a + b, 0);
const uncapped = [...new Set(ours.filter((m) => m.freeType === "recurring-uncapped").map((m) => m.provider))];

const calls = Array.isArray(logs) ? logs : logs?.logs || [];
const failures = calls.filter((c) => c.status >= 400).slice(0, 10).map((c) => ({
  at: c.timestamp, status: c.status, combo: c.comboName, provider: c.provider, model: c.model, error: redact(c.error).slice(0, 220),
}));
const summary = (a) => a?.summary && {
  requests: a.summary.totalRequests, ok: a.summary.successfulRequests, successPct: a.summary.successRatePct,
  promptTokens: a.summary.promptTokens, completionTokens: a.summary.completionTokens, totalTokens: a.summary.totalTokens,
  costUsd: a.summary.totalCost, avgLatencyMs: a.summary.avgLatencyMs,
};

const report = {
  url: BASE,
  connectedProviders: connected,
  combos: (combos?.combos || combos || []).map?.((c) => ({ name: c.name, models: (c.models || []).map((m) => m.model || m) })) || [],
  last24h: summary(day),
  last7d: summary(week),
  byModel24h: (day?.byModel || []).map((m) => ({ provider: m.provider, model: m.rawModel || m.model, requests: m.requests, tokens: m.totalTokens, successPct: Number(m.successRatePct) })),
  cooldownsNow: (limits?.lockouts || []).map((l) => ({ ...l, reason: redact(l.reason) })),
  recentFailures: failures,
  capacity: {
    ourMonthlyCeilingTokens: ourCeiling,
    usedThisMonthTokens: free?.usedThisMonth ?? null,
    ourRemainingTokens: free?.usedThisMonth != null ? Math.max(0, ourCeiling - free.usedThisMonth) : null,
    uncappedButRateLimited: uncapped,
    measuredLimits: Object.fromEntries(connected.filter((p) => MEASURED[p]).map((p) => [p, MEASURED[p]])),
    catalogWideDocumentedTokens: free?.steadyRecurringTokens ?? null,
    note: "Ceiling = documented recurring free quota of the providers connected here, each shared pool once. "
      + "Per-minute and per-day limits bind long before the monthly figure. The catalog-wide number needs ~26 separate accounts.",
  },
};

if (asJson) { console.log(JSON.stringify(report, null, 2)); process.exit(0); }

const line = (s = "") => console.log(s);
line(`OmniRoute status — ${BASE}`);
line(`Providers connected: ${connected.join(", ") || "none"}`);
for (const c of report.combos) line(`  combo ${c.name}: ${c.models.join(" > ")}`);
for (const [label, s] of [["Last 24 h", report.last24h], ["Last 7 days", report.last7d]]) {
  if (!s) continue;
  line(`${label}: ${fmt(s.requests)} requests, ${fmt(s.ok)} ok (${s.successPct}%), ${fmt(s.totalTokens)} tokens `
    + `(${fmt(s.promptTokens)} in / ${fmt(s.completionTokens)} out), cost $${s.costUsd}, avg ${fmt(s.avgLatencyMs)} ms`);
}
for (const m of report.byModel24h) line(`  ${m.provider}/${m.model}: ${fmt(m.requests)} req, ${fmt(m.tokens)} tokens, ${m.successPct}% ok`);
line(`Cooling down now: ${report.cooldownsNow.length ? report.cooldownsNow.map((l) => `${l.provider || ""}/${l.model || ""}`).join(", ") : "nothing"}`);
line(`Recent failures (last 200 calls): ${failures.length}`);
for (const f of failures) line(`  ${f.at} ${f.status} ${f.combo || ""} ${f.provider}/${f.model}: ${f.error}`);
const cap = report.capacity;
line(`Free capacity (documented, providers connected here): ~${fmt(cap.ourMonthlyCeilingTokens)} tokens/month; `
  + `used ${fmt(cap.usedThisMonthTokens)}; remaining ~${fmt(cap.ourRemainingTokens)}`);
if (cap.uncappedButRateLimited.length) line(`  plus rate-limited, no published token cap: ${cap.uncappedButRateLimited.join(", ")}`);
for (const [p, s] of Object.entries(cap.measuredLimits)) line(`  ${p}: ${s}`);
line(`  (OmniRoute's catalog-wide figure, needing ~26 separate accounts: ~${fmt(cap.catalogWideDocumentedTokens)} tokens/month)`);
