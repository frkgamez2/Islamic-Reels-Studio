// Deploy the router to Cloudflare Workers via the REST API (no wrangler needed).
//   CF_API_TOKEN=... node deploy.mjs            (the "Edit Cloudflare Workers" token template is enough)
// Uploads worker.js (with its Durable Object store), enables the workers.dev URL. If CLIENT_KEY_FILE does not
// exist yet, generates a client key, stores it there (mode 600) and sets it as the CLIENT_API_KEY secret.
// It never prints a secret. GEMINI_API_KEY and GROQ_API_KEY are added by the owner in the dashboard.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
// Node's built-in fetch ignores HTTPS_PROXY unless NODE_USE_ENV_PROXY=1: behind a proxy, re-run with it enabled.
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
  const r = spawnSync(process.execPath, process.argv.slice(1), { stdio: "inherit", env: { ...process.env, NODE_USE_ENV_PROXY: "1" } });
  process.exit(r.status ?? 1);
}
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
const API = "https://api.cloudflare.com/client/v4";
const NAME = process.env.WORKER_NAME || "creator-ai-router";
const KEY_FILE = process.env.CLIENT_KEY_FILE;
const auth = { authorization: `Bearer ${process.env.CF_API_TOKEN || "proxy-injected"}` };
async function cf(path, init = {}) {
  const r = await fetch(API + path, { ...init, headers: { ...auth, ...(init.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!j.success) throw new Error(`${init.method || "GET"} ${path}: HTTP ${r.status} ${JSON.stringify(j.errors || j).slice(0, 300)}`);
  return j.result;
}
const account = (await cf("/accounts"))[0];
const A = `/accounts/${account.id}`;
let sub;
try { sub = (await cf(`${A}/workers/subdomain`)).subdomain; } catch { sub = null; }
if (!sub) {
  sub = `${NAME}-${randomBytes(3).toString("hex")}`;
  await cf(`${A}/workers/subdomain`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ subdomain: sub }) });
}
console.log("workers.dev subdomain ready");
const code = readFileSync(fileURLToPath(new URL("./worker.js", import.meta.url)), "utf8");
const form = new FormData();
form.append("worker.js", new Blob([code], { type: "application/javascript+module" }), "worker.js");
// Durable Object (SQLite) for logs and cooldowns: covered by the Workers Scripts permission, free plan.
const meta = {
  main_module: "worker.js", compatibility_date: "2026-12-01",
  bindings: [{ type: "durable_object_namespace", name: "STORE", class_name: "RouterStore" }, { type: "ai", name: "AI" }],
  keep_bindings: ["secret_text", "plain_text"],
};
async function upload(withMigration) {
  const form = new FormData();
  form.append("metadata", JSON.stringify(withMigration ? { ...meta, migrations: { new_tag: "v1", new_sqlite_classes: ["RouterStore"] } } : meta));
  form.append("worker.js", new Blob([code], { type: "application/javascript+module" }), "worker.js");
  return cf(`${A}/workers/scripts/${NAME}`, { method: "PUT", body: form });
}
try { await upload(true); } catch (e) {
  if (!/migration|tag/i.test(e.message)) throw e;
  await upload(false); // already migrated on an earlier deploy
}
console.log("worker uploaded:", NAME);
if (KEY_FILE && !existsSync(KEY_FILE)) {
  const key = "sk-" + randomBytes(24).toString("base64url");
  writeFileSync(KEY_FILE, key + "\n", { mode: 0o600 });
  await cf(`${A}/workers/scripts/${NAME}/secrets`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "CLIENT_API_KEY", text: key, type: "secret_text" }) });
  console.log("CLIENT_API_KEY secret set (value stored only in the key file)");
}
await cf(`${A}/workers/scripts/${NAME}/subdomain`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ enabled: true, previews_enabled: false }) });
const secrets = (await cf(`${A}/workers/scripts/${NAME}/secrets`)).map((s) => s.name);
console.log("secrets present:", secrets.join(", ") || "none");
console.log(`URL: https://${NAME}.${sub}.workers.dev`);
