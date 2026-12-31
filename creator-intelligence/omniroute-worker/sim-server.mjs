// Local copy of the router with simulated providers, for testing the projects' own clients end to end
// (offline, $0, the live router untouched). Run: node --no-warnings sim-server.mjs [port]
// Simulated: Groq is rate-limited (429), Gemini's daily quota is used up, Workers AI answers.
// The client key is "sim-key" (a test value, not the live router key).
import http from "node:http";
import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync(":memory:");
db.exec(`CREATE TABLE calls (id INTEGER PRIMARY KEY, ts INTEGER, fmt TEXT, tier TEXT, provider TEXT, model TEXT, status INTEGER, ok INTEGER,
  tokens_in INTEGER, tokens_out INTEGER, latency_ms INTEGER, attempt INTEGER, error TEXT);
  CREATE TABLE cooldowns (target TEXT PRIMARY KEY, until INTEGER, reason TEXT);`);
const stmt = (sql) => { let args = []; const s = { bind: (...a) => { args = a; return s; }, all: async () => ({ results: db.prepare(sql).all(...args) }), run: async () => db.prepare(sql).run(...args), _exec: () => db.prepare(sql).run(...args) }; return s; };
const DB = { prepare: stmt, batch: async (list) => list.map((s) => s._exec()) };
const upstream = [];
globalThis.fetch = async (url, init) => {
  if (String(url).endsWith("/models")) return new Response("no", { status: 404 });
  const host = new URL(url).host, model = JSON.parse(init.body).model;
  upstream.push(`${host} ${model}`);
  if (host.includes("groq")) return new Response(JSON.stringify({ error: { message: "Rate limit reached on requests per minute (RPM). Please try again in 20s." } }), { status: 429 });
  if (host.includes("googleapis")) return new Response(JSON.stringify([{ error: { code: 429, message: "Quota exceeded. Quota id: GenerateRequestsPerDayPerProjectPerModel-FreeTier", status: "RESOURCE_EXHAUSTED" } }]), { status: 429 });
  return new Response("unexpected host", { status: 500 });
};
const AI = { run: async (model, input) => {
  upstream.push(`workers-ai ${model}`);
  const wantsJson = input.response_format?.type === "json_object" || /json/i.test(JSON.stringify(input.messages).slice(0, 4000));
  return { response: wantsJson ? JSON.stringify({ ok: true, served_by: model }) : `Simulated answer from Workers AI ${model}`, usage: { prompt_tokens: 12, completion_tokens: 6 } };
} };
const { default: worker } = await import(new URL("./worker.js", import.meta.url));
const env = { CLIENT_API_KEY: "sim-key", GROQ_API_KEY: "sim", GEMINI_API_KEY: "sim", AI, DB };
const port = Number(process.argv[2] || 8788);
http.createServer(async (req, res) => {
  if (req.url === "/upstream-log") { res.end(JSON.stringify(upstream)); return; }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const r = await worker.fetch(new Request(`http://127.0.0.1:${port}${req.url}`, { method: req.method, headers: req.headers, body: req.method === "GET" ? undefined : Buffer.concat(chunks) }), env, { waitUntil: () => {} });
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, "127.0.0.1", () => console.log(`simulated router on http://127.0.0.1:${port}/v1`));
