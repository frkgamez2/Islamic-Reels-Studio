// Fault-injection test for automatic failover (offline: every provider is simulated, no network, no keys, $0).
// Run: node --no-warnings test-failover.mjs
// Each scenario makes one provider fail the way real free tiers fail (error bodies copied from real Groq,
// Gemini, OpenRouter and Workers AI replies seen in /status), then checks that the request moved on, that
// a real answer came back, that the failed model got the right cooldown, and that nothing was retried twice.
import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync(":memory:");
db.exec(`CREATE TABLE calls (id INTEGER PRIMARY KEY, ts INTEGER, fmt TEXT, tier TEXT, provider TEXT, model TEXT, status INTEGER, ok INTEGER,
  tokens_in INTEGER, tokens_out INTEGER, latency_ms INTEGER, attempt INTEGER, error TEXT);
  CREATE TABLE cooldowns (target TEXT PRIMARY KEY, until INTEGER, reason TEXT);`);
const stmt = (sql) => { let args = []; const s = { bind: (...a) => { args = a; return s; }, all: async () => ({ results: db.prepare(sql).all(...args) }), run: async () => db.prepare(sql).run(...args), _exec: () => db.prepare(sql).run(...args) }; return s; };
const DB = { prepare: stmt, batch: async (list) => list.map((s) => s._exec()) };

// Scenario table: model id -> behaviour. Anything not listed answers normally.
let behave = {};
const calls = []; // every upstream attempt, in order
const ok = (model, content = `answer from ${model}`) => Response.json({ id: "x", object: "chat.completion", created: 1, model,
  choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 3 } });
const failures = {
  rpm: () => new Response(JSON.stringify({ error: { message: "Rate limit reached for model `openai/gpt-oss-20b` on requests per minute (RPM): Limit 30, Used 30. Please try again in 7.5s.", type: "requests", code: "rate_limit_exceeded" } }), { status: 429, headers: { "retry-after": "8" } }),
  daily: () => new Response(JSON.stringify([{ error: { code: 429, message: "You exceeded your current quota, please check your plan and billing details. Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 20, model: gemini-3.5-flash-lite. Quota id: GenerateRequestsPerDayPerProjectPerModel-FreeTier. Please retry in 41.3s.", status: "RESOURCE_EXHAUSTED" } }]), { status: 429 }),
  outage: () => new Response(JSON.stringify({ error: { code: 503, message: "The model is overloaded. Please try again later.", status: "UNAVAILABLE" } }), { status: 503 }),
  missing: () => new Response(JSON.stringify({ error: { message: "The model `old-model` has been decommissioned and is no longer supported.", code: "model_decommissioned" } }), { status: 404 }),
  badkey: () => new Response(JSON.stringify({ error: { message: "Invalid API Key", code: "invalid_api_key" } }), { status: 401 }),
  client: () => new Response(JSON.stringify({ error: { message: "messages[1].role: unexpected value 'robot'", type: "invalid_request_error" } }), { status: 400 }),
  empty: () => new Response(JSON.stringify({ choices: [{ index: 0, message: { role: "assistant", content: "" }, finish_reason: "length" }] }), { status: 200, headers: { "content-type": "application/json" } }),
  hang: (signal) => new Promise((_, reject) => signal?.addEventListener("abort", () => reject(new DOMException("The operation was aborted due to timeout", "TimeoutError")))),
};
globalThis.fetch = async (url, init) => {
  if (String(url).endsWith("/models")) return new Response("no", { status: 404 });
  const body = JSON.parse(init.body);
  calls.push(body.model);
  const b = behave[body.model];
  if (b) return failures[b](init.signal);
  if (body.stream) return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: `streamed by ${body.model}` } }] })}\n\ndata: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } });
  return ok(body.model);
};
// Workers AI binding (provider "cfai"): same behaviour table
const AI = { run: async (model) => {
  calls.push(model);
  if (behave[model] === "daily") throw new Error("4006: you have used up your daily free allocation of 10,000 neurons, please upgrade to Cloudflare's Workers Paid plan if you would like to continue usage.");
  if (behave[model]) throw new Error("5007: No such model");
  return { response: `answer from ${model}`, usage: { prompt_tokens: 5, completion_tokens: 3 } };
} };

const { default: worker, classifyFailure, isClientError } = await import(new URL("./worker.js", import.meta.url));
const env = { CLIENT_API_KEY: "k", GROQ_API_KEY: "g", GEMINI_API_KEY: "m", OPENROUTER_API_KEY: "o", AI, DB, ATTEMPT_TIMEOUT_MS: "300" };
const CHAIN = "groq/openai/gpt-oss-20b,gemini/gemini-3.5-flash-lite,cfai/@cf/zai-org/glm-4.7-flash,openrouter/z-ai/glm-5.3:free";

async function send(path, body) {
  const waits = []; const ctx = { waitUntil: (p) => waits.push(p) };
  const res = await worker.fetch(new Request(`https://w.test${path}`, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer k" }, body: JSON.stringify(body) }), env, ctx);
  const text = await res.text();
  await Promise.all(waits);
  return { status: res.status, text, headers: res.headers };
}
const chat = (extra = {}) => send("/v1/chat/completions", { model: CHAIN, messages: [{ role: "user", content: "hi" }], max_tokens: 20, ...extra });
const cooldown = (id) => db.prepare("SELECT until FROM cooldowns WHERE target = ?").get(id)?.until;
const reset = () => { behave = {}; calls.length = 0; db.exec("DELETE FROM calls; DELETE FROM cooldowns;"); };

// Node unrefs AbortSignal.timeout timers; keep the loop alive while a simulated upstream hangs.
const keepAlive = setInterval(() => {}, 1000);
let pass = 0, fail = 0;
function check(name, cond, detail = "") {
  if (cond) pass++; else fail++;
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${detail ? "  — " + detail : ""}`);
}
const servedBy = (r) => JSON.parse(r.text).omniroute?.provider;
const noRepeats = () => new Set(calls).size === calls.length;

// 1. Per-minute rate limit (Groq 429 + retry-after)
reset(); behave = { "openai/gpt-oss-20b": "rpm" };
let r = await chat();
check("rate limit → next provider answers", r.status === 200 && servedBy(r) === "gemini", `attempts: ${r.headers.get("x-omniroute-attempts")}`);
let cd = (cooldown("groq/openai/gpt-oss-20b") - Date.now()) / 1000;
check("rate-limited model cools down for its retry-after (~8 s)", cd > 5 && cd <= 9, `${cd.toFixed(1)} s`);
calls.length = 0; r = await chat();
check("next request skips the cooling model", calls[0] === "gemini-3.5-flash-lite" && servedBy(r) === "gemini", `first tried: ${calls[0]}`);

// 2. Daily free quota exhausted (Gemini RESOURCE_EXHAUSTED, per-day quota id)
reset(); behave = { "openai/gpt-oss-20b": "rpm", "gemini-3.5-flash-lite": "daily" };
r = await chat();
check("daily quota used up → third provider (Workers AI) answers", r.status === 200 && servedBy(r) === "cfai");
cd = (cooldown("gemini/gemini-3.5-flash-lite") - Date.now()) / 3600_000;
check("exhausted model waits for the daily reset, not 41 s", cd > 0.05 && cd <= 24.1, `${cd.toFixed(2)} h`);
check("cause shown in /status: daily quota", classifyFailure(429, await failures.daily().text()) === "daily free quota used up (resets daily)");

// 3. Workers AI daily neurons gone too → OpenRouter
reset(); behave = { "openai/gpt-oss-20b": "rpm", "gemini-3.5-flash-lite": "daily", "@cf/zai-org/glm-4.7-flash": "daily" };
r = await chat();
check("three providers out of quota → fourth (OpenRouter) answers", r.status === 200 && servedBy(r) === "openrouter", `attempts: ${r.headers.get("x-omniroute-attempts")}`);
check("Workers AI quota cools until 00:00 UTC", (cooldown("cfai/@cf/zai-org/glm-4.7-flash") - Date.now()) / 3600_000 > 0.05);

// 4. Outage (503 overloaded)
reset(); behave = { "openai/gpt-oss-20b": "outage" };
r = await chat();
cd = (cooldown("groq/openai/gpt-oss-20b") - Date.now()) / 1000;
check("outage → next provider, 5 min cooldown", r.status === 200 && servedBy(r) === "gemini" && cd > 290 && cd <= 300, `${cd.toFixed(0)} s`);

// 5. Timeout (upstream never answers; attempt timeout 300 ms here, learned 12–45 s live)
reset(); behave = { "openai/gpt-oss-20b": "hang" };
let t0 = Date.now(); r = await chat();
cd = (cooldown("groq/openai/gpt-oss-20b") - Date.now()) / 1000;
check("timeout → next provider answers", r.status === 200 && servedBy(r) === "gemini", `${Date.now() - t0} ms total`);
check("timed-out model is skipped for 10 min", cd > 590 && cd <= 600, `${cd.toFixed(0)} s`);

// 6. Model retired / not available
reset(); behave = { "openai/gpt-oss-20b": "missing" };
r = await chat();
check("retired model → next provider, 1 h cooldown", r.status === 200 && (cooldown("groq/openai/gpt-oss-20b") - Date.now()) / 1000 > 3500);

// 6b. Empty answer with HTTP 200 (reasoning model out of output budget) is a failure, not a success
reset(); behave = { "openai/gpt-oss-20b": "empty" };
r = await chat();
check("empty 200 reply → next provider answers", r.status === 200 && servedBy(r) === "gemini", `attempts: ${r.headers.get("x-omniroute-attempts")}`);

// 7. Bad or revoked provider key
reset(); behave = { "openai/gpt-oss-20b": "badkey" };
r = await chat();
check("rejected key → next provider, 30 min cooldown", r.status === 200 && (cooldown("groq/openai/gpt-oss-20b") - Date.now()) / 1000 > 1790);

// 8. Everything down: bounded, each model once, clear error
reset(); behave = { "openai/gpt-oss-20b": "outage", "gemini-3.5-flash-lite": "outage", "@cf/zai-org/glm-4.7-flash": "missing", "z-ai/glm-5.3:free": "outage" };
t0 = Date.now(); r = await chat();
check("all providers down → error after exactly 4 attempts, none repeated", r.status === 502 && calls.length === 4 && noRepeats(), `${calls.length} attempts, ${Date.now() - t0} ms`);
calls.length = 0; r = await chat();
check("immediately again: still one pass only (no retry loop)", calls.length === 4 && noRepeats());

// 9. The client's own malformed request: stop after two providers agree
reset(); behave = { "openai/gpt-oss-20b": "client", "gemini-3.5-flash-lite": "client", "@cf/zai-org/glm-4.7-flash": "client", "z-ai/glm-5.3:free": "client" };
r = await chat();
check("malformed request → 400 after 2 providers, other quotas untouched", r.status === 400 && calls.length === 2, `attempts: ${calls.length}`);
check("isClientError leaves model/size errors to fail over", !isClientError(400, "model not found") && !isClientError(400, "context length exceeded") && isClientError(400, "messages[1].role: unexpected value"));

// 10. Anthropic Messages format through failover
reset(); behave = { "openai/gpt-oss-20b": "rpm" };
r = await send("/v1/messages", { model: CHAIN, system: "be brief", messages: [{ role: "user", content: [{ type: "text", text: "hi" }] }], max_tokens: 20 });
const msg = JSON.parse(r.text);
check("Anthropic /v1/messages fails over and answers in Anthropic format", r.status === 200 && msg.type === "message" && msg.content[0].text === "answer from gemini-3.5-flash-lite" && msg.model.startsWith("gemini/"));
reset(); behave = { "openai/gpt-oss-20b": "outage", "gemini-3.5-flash-lite": "outage", "@cf/zai-org/glm-4.7-flash": "missing", "z-ai/glm-5.3:free": "rpm" };
r = await send("/v1/messages", { model: CHAIN, messages: [{ role: "user", content: "hi" }], max_tokens: 20 });
check("Anthropic format error when all fail", JSON.parse(r.text).type === "error" && r.status >= 400);

// 11. Streaming request fails over before the first byte
reset(); behave = { "openai/gpt-oss-20b": "outage" };
r = await chat({ stream: true });
check("streaming request fails over", r.status === 200 && r.text.includes("streamed by gemini-3.5-flash-lite"));

// 12. Tier names pick the chain automatically (no model or key changes by the caller)
reset(); behave = { "openai/gpt-oss-20b": "daily" };
r = await send("/v1/chat/completions", { model: "fast", messages: [{ role: "user", content: "hi" }], max_tokens: 20 });
check("tier 'fast' moves past an exhausted model by itself", r.status === 200 && JSON.parse(r.text).omniroute?.model !== "openai/gpt-oss-20b" && calls[0] === "openai/gpt-oss-20b", `served by ${JSON.parse(r.text).omniroute?.provider}/${JSON.parse(r.text).omniroute?.model}`);

clearInterval(keepAlive);
console.log(`\n${pass} passed, ${fail} failed`);
console.log(fail ? "FAIL" : "PASS");
process.exit(fail ? 1 : 0);
