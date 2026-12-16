import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');

// Minimal .env loader (no dependency). Real secrets live in the environment, never in source.
const envFile = path.join(ROOT, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

const storage = process.env.STORAGE_DIR || path.join(ROOT, 'storage');

export const config = {
  root: ROOT,
  port: Number(process.env.PORT || 8787),
  host: process.env.HOST || '0.0.0.0',
  storage,
  dbPath: process.env.DB_PATH || path.join(storage, 'app.sqlite'),
  refDbPath: process.env.REF_DB_PATH || path.join(ROOT, 'data', 'reference.sqlite'),
  mediaDir: path.join(storage, 'media'),
  rendersDir: path.join(storage, 'renders'),
  cacheDir: path.join(storage, 'cache'),
  uploadsDir: path.join(storage, 'uploads'),
  publicBaseUrl: process.env.PUBLIC_BASE_URL || '',
  sessionSecret: process.env.SESSION_SECRET || '',
  encryptionKey: process.env.TOKEN_ENCRYPTION_KEY || '',
  anthropicKey: process.env.ANTHROPIC_API_KEY || '',
  anthropicModel: process.env.ANTHROPIC_MODEL || 'claude-opus-5-5',
  // OmniRoute gateway: free models with automatic provider fallback. Used when ANTHROPIC_API_KEY is empty
  // (or always with AI_PROVIDER=omniroute). The key is the gateway's client key, never a provider key.
  aiProvider: (process.env.AI_PROVIDER || 'auto').toLowerCase(),
  omniroute: { baseUrl: (process.env.OMNIROUTE_BASE_URL || '').replace(/\/+$/, ''), apiKey: process.env.OMNIROUTE_API_KEY || '' },
  google: { clientId: process.env.GOOGLE_CLIENT_ID || '', clientSecret: process.env.GOOGLE_CLIENT_SECRET || '' },
  tiktok: { clientKey: process.env.TIKTOK_CLIENT_KEY || '', clientSecret: process.env.TIKTOK_CLIENT_SECRET || '' },
  meta: { appId: process.env.META_APP_ID || '', appSecret: process.env.META_APP_SECRET || '' },
  renderConcurrency: Number(process.env.RENDER_PAGES || 3),
  isTest: process.env.NODE_ENV === 'test',
};
