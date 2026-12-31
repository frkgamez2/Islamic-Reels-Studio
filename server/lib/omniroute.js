// OmniRoute gateway client (OpenAI-compatible): free-tier models with automatic provider fallback.
// Tiers are combo names on the gateway: fast (short, simple text), coding (default), strong (hardest work).
// Every call is logged to ai_usage (provider, model, tokens, success) so usage and failures can be tracked.
import { config } from './config.js';
import { getDb, now } from './db.js';

export const TIERS = ['fast', 'coding', 'strong'];
export const ROUTER_TIMEOUT_MS = 130_000;

export function omnirouteConfigured() {
  return !!(config.omniroute.baseUrl && config.omniroute.apiKey);
}

/** Which backend writes text: 'anthropic' (paid API), 'omniroute' (free gateway) or null (offline library). */
export function aiBackend() {
  if (config.aiProvider === 'omniroute') return omnirouteConfigured() ? 'omniroute' : null;
  if (config.aiProvider === 'anthropic') return config.anthropicKey ? 'anthropic' : null;
  if (config.anthropicKey) return 'anthropic';
  return omnirouteConfigured() ? 'omniroute' : null;
}

function record(row) {
  try {
    getDb().prepare('INSERT INTO ai_usage (at, purpose, tier, provider, model, tokens_in, tokens_out, ok, error) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(now(), row.purpose || null, row.tier, row.provider || null, row.model || null, row.tokensIn || 0, row.tokensOut || 0, row.ok ? 1 : 0, row.error || null);
  } catch { /* usage logging must never break content generation */ }
}

/**
 * One chat completion. Returns { text, provider, model, tokensIn, tokensOut }.
 * Errors carry .status (401 bad client key, 429 every provider rate-limited, 5xx gateway trouble).
 */
export async function chat({ tier = 'coding', system, user, json = false, maxTokens = 4000, purpose, fetchImpl = fetch }) {
  if (!TIERS.includes(tier)) throw new Error(`unknown tier ${tier}`);
  const messages = [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: user }];
  let res;
  try {
    res = await fetchImpl(`${config.omniroute.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${config.omniroute.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: tier, messages, max_tokens: maxTokens, ...(json ? { response_format: { type: 'json_object' } } : {}) }),
      // the router gives up on a chain after 100 s; never wait on a hung connection longer than that
      signal: AbortSignal.timeout(ROUTER_TIMEOUT_MS),
    });
  } catch (e) {
    record({ purpose, tier, ok: false, error: `unreachable: ${e.message}` });
    throw Object.assign(new Error(`OmniRoute unreachable: ${e.message}`), { status: 503 });
  }
  const body = await res.text();
  let data = {};
  try { data = JSON.parse(body); } catch { /* not JSON */ }
  if (!res.ok) {
    const msg = data.error?.message || body.slice(0, 200);
    record({ purpose, tier, ok: false, error: `${res.status}: ${msg}` });
    throw Object.assign(new Error(`OmniRoute ${res.status}: ${msg}`), { status: res.status });
  }
  const out = {
    text: data.choices?.[0]?.message?.content || '',
    provider: res.headers.get('x-omniroute-provider') || 'unknown',
    model: res.headers.get('x-omniroute-model') || data.model || 'unknown',
    tokensIn: Number(res.headers.get('x-omniroute-tokens-in') || data.usage?.prompt_tokens || 0),
    tokensOut: Number(res.headers.get('x-omniroute-tokens-out') || data.usage?.completion_tokens || 0),
  };
  record({ purpose, tier, ok: true, ...out });
  return out;
}

/** Chat that must return a JSON object; one corrective retry when the model sends something else. */
export async function chatJson({ tier, system, user, schemaHint, purpose, maxTokens, fetchImpl }) {
  const sys = `${system}\n\nAnswer with ONE JSON object only, no prose and no code fences${schemaHint ? `, shaped like this JSON Schema:\n${JSON.stringify(schemaHint)}` : '.'}`;
  let prompt = user, last = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await chat({ tier, system: sys, user: prompt, json: true, purpose, maxTokens, fetchImpl });
    const raw = r.text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return { ...r, json: obj };
      last = 'not a JSON object';
    } catch (e) { last = e.message; }
    prompt = `${user}\n\nYour previous answer was not valid JSON (${last}). Send only the JSON object.`;
  }
  throw Object.assign(new Error(`model output was not valid JSON: ${last}`), { status: 502 });
}

/** Usage summary for the dashboard: totals per provider and model over the last `days`. */
export function usageSummary(days = 7) {
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const db = getDb();
  const byModel = db.prepare(`SELECT provider, model, COUNT(*) calls, SUM(ok) ok, SUM(tokens_in) tokens_in, SUM(tokens_out) tokens_out
    FROM ai_usage WHERE at >= ? GROUP BY provider, model ORDER BY calls DESC`).all(since);
  const failures = db.prepare('SELECT at, tier, error FROM ai_usage WHERE ok = 0 AND at >= ? ORDER BY id DESC LIMIT 10').all(since);
  const calls = byModel.reduce((n, r) => n + r.calls, 0), ok = byModel.reduce((n, r) => n + r.ok, 0);
  return { days, calls, ok, failed: calls - ok, byModel, recentFailures: failures };
}
