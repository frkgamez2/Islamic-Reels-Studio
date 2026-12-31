// Offline test of duplicate suppression and learned per-attempt timeouts (fetch is mocked; no network).
// Run: node --no-warnings test-efficiency.mjs
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(":memory:");
db.exec(`CREATE TABLE calls (id INTEGER PRIMARY KEY, ts INTEGER, fmt TEXT, tier TEXT, provider TEXT, model TEXT, status INTEGER, ok INTEGER, tokens_in INTEGER, tokens_out INTEGER, latency_ms INTEGER, attempt INTEGER, error TEXT); CREATE TABLE cooldowns (target TEXT PRIMARY KEY, until INTEGER, reason TEXT);`);
const stmt = (sql) => { let args = []; const s = { bind: (...a) => { args = a; return s; }, all: async () => ({ results: db.prepare(sql).all(...args) }), run: async () => db.prepare(sql).run(...args), _exec: () => db.prepare(sql).run(...args) }; return s; };
const DB = { prepare: stmt, batch: async (list) => list.map((s) => s._exec()) };
let upstreamCalls = 0;
globalThis.fetch = async (url, init) => {
  if (String(url).endsWith("/models")) return new Response("no", { status: 404 });
  upstreamCalls++;
  await new Promise((r) => setTimeout(r, 60));
  const model = JSON.parse(init.body).model;
  return Response.json({ id: "x" + upstreamCalls, object: "chat.completion", created: 1, model, choices: [{ index: 0, message: { role: "assistant", content: "hi" }, finish_reason: "stop" }], usage: { prompt_tokens: 3, completion_tokens: 1 } });
};
const { default: worker, attemptTimeoutMs, dedupeStats } = await import(new URL("./worker.js", import.meta.url));
const env = { CLIENT_API_KEY: "k", GROQ_API_KEY: "g", DB };
async function chat(extra = {}, path = "/v1/chat/completions") {
  const waits = []; const ctx = { waitUntil: (p) => waits.push(p) };
  const res = await worker.fetch(new Request("https://w.test" + path, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer k" },
    body: JSON.stringify({ model: "fast", messages: [{ role: "user", content: "same question" }], max_tokens: 20, ...extra }) }), env, ctx);
  await Promise.all(waits); return res;
}
const results = [];
const check = (name, ok, detail) => { results.push(ok); console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " — " + detail : ""}`); };

// 1) three identical concurrent requests -> one upstream call, three good answers
upstreamCalls = 0;
const rs = await Promise.all([chat(), chat(), chat()]);
const bodies = await Promise.all(rs.map((r) => r.json()));
check("concurrent duplicates share one upstream call", upstreamCalls === 1 && rs.every((r) => r.status === 200), `upstream=${upstreamCalls}, shared=${rs.map((r) => r.headers.get("x-omniroute-shared")).join(",")}`);
check("every caller gets the full answer", bodies.every((b) => b.choices[0].message.content === "hi"));

// 2) after completion a non-deterministic repeat goes upstream again (no stale creative answers)
upstreamCalls = 0; await chat();
check("temperature unset: a later repeat is a fresh call", upstreamCalls === 1);

// 3) temperature 0 repeats within 2 min come from cache
upstreamCalls = 0; await chat({ temperature: 0 }); const c = await chat({ temperature: 0 });
check("temperature 0: repeat answered from cache", upstreamCalls === 1 && c.headers.get("x-omniroute-shared") === "cache", `upstream=${upstreamCalls}`);

// 4) different request -> separate call
upstreamCalls = 0; await chat({ messages: [{ role: "user", content: "other" }] });
check("different request is not merged", upstreamCalls === 1);

// 5) Anthropic format shares the same machinery
upstreamCalls = 0;
const as = await Promise.all([chat({}, "/v1/messages"), chat({}, "/v1/messages")]);
check("Anthropic-format duplicates share one call", upstreamCalls === 1 && as.every((r) => r.status === 200), `upstream=${upstreamCalls}`);

// 6) usage is logged once per upstream call, not once per caller
const logged = db.prepare("SELECT COUNT(*) n FROM calls WHERE ok = 1").get().n;
check("usage logged per upstream call", logged === dedupeStats.upstream, `logged=${logged}, upstream=${dedupeStats.upstream}, inflight=${dedupeStats.inflight}, cache=${dedupeStats.cache}`);

// 7) learned timeouts
check("fast model (avg 2 s, max 5 s) times out at 12 s", attemptTimeoutMs({ ok: 10, avgOk: 2000, maxOk: 5000 }, {}) === 12_000);
check("slower model (avg 9 s, max 20 s) gets 30 s", attemptTimeoutMs({ ok: 10, avgOk: 9000, maxOk: 20000 }, {}) === 30_000);
check("no history keeps 45 s", attemptTimeoutMs(undefined, {}) === 45_000 && attemptTimeoutMs({ ok: 2, avgOk: 1000, maxOk: 1000 }, {}) === 45_000);
check("long generation keeps 45 s", attemptTimeoutMs({ ok: 10, avgOk: 2000, maxOk: 5000 }, { max_tokens: 4000 }) === 45_000);

const pass = results.every(Boolean);
console.log(pass ? "PASS" : "FAIL");
process.exit(pass ? 0 : 1);
