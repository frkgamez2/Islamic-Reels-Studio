// Offline routing test (no network: fetch is mocked). Run: node --no-warnings test-routing.mjs
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(":memory:");
db.exec(`CREATE TABLE calls (id INTEGER PRIMARY KEY, ts INTEGER, fmt TEXT, tier TEXT, provider TEXT, model TEXT, status INTEGER, ok INTEGER, tokens_in INTEGER, tokens_out INTEGER, latency_ms INTEGER, attempt INTEGER, error TEXT); CREATE TABLE cooldowns (target TEXT PRIMARY KEY, until INTEGER, reason TEXT);`);
// 6 h history: gemini-3-flash-preview (first in "coding") failed 5/5; gpt-oss-120b is healthy
const ins = db.prepare("INSERT INTO calls (ts, provider, model, status, ok) VALUES (?,?,?,?,?)");
for (let i = 0; i < 5; i++) ins.run(Date.now() - 600_000, "gemini", "gemini-3-flash-preview", 504, 0);
for (let i = 0; i < 3; i++) ins.run(Date.now() - 600_000, "groq", "openai/gpt-oss-120b", 200, 1);
const stmt = (sql) => { let args = []; const s = { bind: (...a) => { args = a; return s; }, all: async () => ({ results: db.prepare(sql).all(...args) }), run: async () => db.prepare(sql).run(...args), _exec: () => db.prepare(sql).run(...args) }; return s; };
const DB = { prepare: stmt, batch: async (list) => list.map((s) => s._exec()) };
const seen = [];
let mode = "ok";
globalThis.fetch = async (url, init) => {
  if (String(url).endsWith("/models")) return new Response("no", { status: 404 });
  const model = JSON.parse(init.body).model; seen.push(model);
  if (mode === "slow") { await new Promise((r) => setTimeout(r, 40)); return new Response("upstream timeout", { status: 504 }); }
  return Response.json({ id: "x", object: "chat.completion", created: 1, model, choices: [{ index: 0, message: { role: "assistant", content: "hi" }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
};
const { default: worker } = await import(new URL("./worker.js", import.meta.url));
const env = { CLIENT_API_KEY: "k", GROQ_API_KEY: "g", GEMINI_API_KEY: "m", DB };
async function chat(model) {
  const waits = []; const ctx = { waitUntil: (p) => waits.push(p) };
  const res = await worker.fetch(new Request("https://w.test/v1/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer k" }, body: JSON.stringify({ model, messages: [{ role: "user", content: "hi" }], max_tokens: 20 }) }), env, ctx);
  await Promise.all(waits); return res;
}
let r = await chat("coding");
console.log("1) status", r.status, "first model tried:", seen[0], "| expect groq gpt-oss-120b, not the dead gemini-3-flash-preview");
const ok1 = seen[0] === "openai/gpt-oss-120b";
seen.length = 0; mode = "slow";
r = await chat("coding");
const tried = [...seen];
console.log("2) all failing: tried", tried.length, "models; dead one tried last:", tried[tried.length - 1]);
const ok2 = tried[tried.length - 1] === "gemini-3-flash-preview";
console.log(ok1 && ok2 ? "PASS" : "FAIL");
process.exit(ok1 && ok2 ? 0 : 1);
