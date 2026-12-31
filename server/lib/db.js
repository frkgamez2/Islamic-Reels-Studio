// Application database (persistent, read/write) + reference DB (read-only).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

let appDb, refDb;

const MIGRATIONS = [
  `CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT UNIQUE, password_hash TEXT NOT NULL, created_at TEXT NOT NULL);
   CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);

   CREATE TABLE reciters (id TEXT PRIMARY KEY, name TEXT NOT NULL, name_ar TEXT, country TEXT, styles TEXT, bio TEXT,
     official_links TEXT, notes TEXT);

   -- Every recording / source the studio knows about, with its rights evidence.
   CREATE TABLE sources (id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT, url TEXT, reciter_id TEXT, surah INTEGER,
     ayah_from INTEGER, ayah_to INTEGER, ayah_verified INTEGER DEFAULT 0, source_timestamps TEXT, style TEXT, tags TEXT,
     provider TEXT, local_path TEXT, duration_ms INTEGER,
     license_status TEXT NOT NULL DEFAULT 'unverified', edit_allowed TEXT NOT NULL DEFAULT 'unknown',
     repost_allowed TEXT NOT NULL DEFAULT 'unknown', commercial_allowed TEXT NOT NULL DEFAULT 'unknown',
     rights_evidence TEXT, rights_verified_by TEXT, rights_verified_at TEXT, notes TEXT, created_at TEXT NOT NULL);

   -- Verse/word timing for a recording. source_kind tells where timing came from.
   CREATE TABLE timings (id INTEGER PRIMARY KEY, source_id TEXT NOT NULL, surah INTEGER, ayah INTEGER, level TEXT NOT NULL,
     word_index INTEGER, start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, method TEXT NOT NULL, status TEXT NOT NULL,
     confidence REAL, notes TEXT, UNIQUE(source_id, surah, ayah, level, word_index));

   CREATE TABLE assets (id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT, provider TEXT, provider_id TEXT, url TEXT,
     license TEXT, author TEXT, local_path TEXT, tags TEXT, meta TEXT, created_at TEXT NOT NULL);

   CREATE TABLE projects (id TEXT PRIMARY KEY, title TEXT NOT NULL, format TEXT NOT NULL, template TEXT NOT NULL,
     spec TEXT NOT NULL, status TEXT NOT NULL, batch_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);

   CREATE TABLE renders (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, status TEXT NOT NULL, progress REAL DEFAULT 0,
     output_path TEXT, poster_path TEXT, spec_hash TEXT, qc TEXT, qc_status TEXT, error TEXT,
     created_at TEXT NOT NULL, finished_at TEXT);

   CREATE TABLE reviews (id INTEGER PRIMARY KEY, project_id TEXT NOT NULL, render_id TEXT, decision TEXT NOT NULL,
     notes TEXT, reviewer TEXT, created_at TEXT NOT NULL);

   CREATE TABLE batches (id TEXT PRIMARY KEY, title TEXT, request TEXT, status TEXT, created_at TEXT NOT NULL);

   CREATE TABLE jobs (id INTEGER PRIMARY KEY, type TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL,
     attempts INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 3, run_after TEXT NOT NULL,
     progress REAL DEFAULT 0, message TEXT, result TEXT, error TEXT, locked_by TEXT, locked_at TEXT,
     created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
   CREATE INDEX jobs_ready ON jobs(status, run_after);

   CREATE TABLE social_accounts (platform TEXT PRIMARY KEY, status TEXT NOT NULL, account_name TEXT, token_enc TEXT,
     scopes TEXT, expires_at TEXT, meta TEXT, updated_at TEXT NOT NULL);
   CREATE TABLE publications (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, render_id TEXT NOT NULL, platform TEXT NOT NULL,
     status TEXT NOT NULL, scheduled_at TEXT, published_at TEXT, remote_id TEXT, remote_url TEXT, caption TEXT,
     hashtags TEXT, attempts INTEGER DEFAULT 0, error TEXT, authorized_by TEXT, created_at TEXT NOT NULL);

   CREATE TABLE metrics (id INTEGER PRIMARY KEY, publication_id TEXT, platform TEXT NOT NULL, remote_id TEXT,
     date TEXT NOT NULL, views INTEGER, avg_watch_s REAL, retention REAL, completion REAL, shares INTEGER, saves INTEGER,
     comments INTEGER, likes INTEGER, followers_gained INTEGER, source TEXT NOT NULL, UNIQUE(platform, remote_id, date));

   CREATE TABLE revenue (id INTEGER PRIMARY KEY, date TEXT NOT NULL, source TEXT NOT NULL, platform TEXT, amount_cents INTEGER NOT NULL,
     currency TEXT NOT NULL DEFAULT 'CAD', kind TEXT NOT NULL DEFAULT 'income', notes TEXT, evidence TEXT, created_at TEXT NOT NULL);
   CREATE TABLE sponsors (id INTEGER PRIMARY KEY, company TEXT NOT NULL, contact TEXT, stage TEXT NOT NULL, value_cents INTEGER,
     ethics_check TEXT, notes TEXT, updated_at TEXT NOT NULL);
   CREATE TABLE affiliates (id INTEGER PRIMARY KEY, program TEXT NOT NULL, url TEXT, ethics_check TEXT, clicks INTEGER DEFAULT 0,
     conversions INTEGER DEFAULT 0, revenue_cents INTEGER DEFAULT 0, notes TEXT, updated_at TEXT NOT NULL);
   CREATE TABLE targets (month TEXT PRIMARY KEY, revenue_target_cents INTEGER, videos_target INTEGER);

   CREATE TABLE scripts (id TEXT PRIMARY KEY, kind TEXT NOT NULL, topic TEXT, content TEXT NOT NULL, provider TEXT,
     accuracy TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL);
   CREATE TABLE audit_log (id INTEGER PRIMARY KEY, at TEXT NOT NULL, actor TEXT, action TEXT NOT NULL, target TEXT, detail TEXT);`,
  // v2 — social media manager: hooks, experiments, reports, account snapshots, duplicate prevention
  `CREATE TABLE hook_candidates (id INTEGER PRIMARY KEY, project_id TEXT, set_id TEXT NOT NULL, text TEXT NOT NULL, approach TEXT,
     scores TEXT, total REAL, status TEXT NOT NULL, selected INTEGER DEFAULT 0, provider TEXT, created_at TEXT NOT NULL);
   CREATE TABLE experiments (id TEXT PRIMARY KEY, name TEXT NOT NULL, hypothesis TEXT, variable TEXT NOT NULL, variants TEXT NOT NULL,
     metric TEXT NOT NULL DEFAULT 'retention', status TEXT NOT NULL, result TEXT, created_at TEXT NOT NULL, concluded_at TEXT);
   CREATE TABLE experiment_assignments (experiment_id TEXT NOT NULL, project_id TEXT NOT NULL, variant TEXT NOT NULL, PRIMARY KEY (experiment_id, project_id));
   CREATE TABLE reports (id TEXT PRIMARY KEY, kind TEXT NOT NULL, period_start TEXT, period_end TEXT, content TEXT NOT NULL, provider TEXT, created_at TEXT NOT NULL);
   CREATE TABLE account_snapshots (platform TEXT NOT NULL, date TEXT NOT NULL, followers INTEGER, total_views INTEGER, source TEXT NOT NULL,
     PRIMARY KEY (platform, date));
   ALTER TABLE metrics ADD COLUMN reach INTEGER;
   ALTER TABLE metrics ADD COLUMN skip_rate REAL;
   ALTER TABLE publications ADD COLUMN variant TEXT;
   ALTER TABLE publications ADD COLUMN title TEXT;
   CREATE UNIQUE INDEX publications_no_dupes ON publications(render_id, platform) WHERE status NOT IN ('cancelled', 'failed', 'blocked');`,
  `CREATE TABLE ai_usage (id INTEGER PRIMARY KEY, at TEXT NOT NULL, purpose TEXT, tier TEXT, provider TEXT, model TEXT,
     tokens_in INTEGER NOT NULL DEFAULT 0, tokens_out INTEGER NOT NULL DEFAULT 0, ok INTEGER NOT NULL, error TEXT);`,
  // permission scope: which platforms a grant covers, when it lapses, who granted it, when it was requested
  `ALTER TABLE sources ADD COLUMN rights_platforms TEXT;
   ALTER TABLE sources ADD COLUMN rights_expires_at TEXT;
   ALTER TABLE sources ADD COLUMN rights_contact TEXT;
   ALTER TABLE sources ADD COLUMN permission_requested_at TEXT;`,
];

export function now() {
  return new Date().toISOString();
}

export function getDb() {
  if (appDb) return appDb;
  mkdirSync(path.dirname(config.dbPath), { recursive: true });
  appDb = new DatabaseSync(config.dbPath);
  appDb.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
  appDb.exec('CREATE TABLE IF NOT EXISTS schema_version (v INTEGER NOT NULL)');
  const row = appDb.prepare('SELECT v FROM schema_version').get();
  let v = row ? row.v : 0;
  if (!row) appDb.prepare('INSERT INTO schema_version (v) VALUES (0)').run();
  for (; v < MIGRATIONS.length; v++) {
    appDb.exec('BEGIN');
    try {
      appDb.exec(MIGRATIONS[v]);
      appDb.prepare('UPDATE schema_version SET v = ?').run(v + 1);
      appDb.exec('COMMIT');
    } catch (e) {
      appDb.exec('ROLLBACK');
      throw e;
    }
  }
  seedDefaults(appDb);
  return appDb;
}

export function getRef() {
  if (refDb) return refDb;
  if (!existsSync(config.refDbPath)) throw new Error(`Reference DB missing at ${config.refDbPath}. Run: npm run data:build`);
  refDb = new DatabaseSync(config.refDbPath, { readOnly: true });
  return refDb;
}

export function closeDbs() {
  appDb?.close();
  refDb?.close();
  appDb = refDb = undefined;
}

const DEFAULT_SETTINGS = {
  manual_approval: true, // every video needs explicit human approval
  auto_publish: false, // scheduled automatic publishing (owner must enable)
  auto_publish_platforms: [],
  default_translation: 'en.sahih',
  default_fps: 30,
  owner_display_name: 'Studio Owner',
};

function seedDefaults(db) {
  const ins = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) ins.run(k, JSON.stringify(v));
}

export function getSetting(key) {
  const r = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return r ? JSON.parse(r.value) : DEFAULT_SETTINGS[key];
}

export function setSetting(key, value) {
  getDb().prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
}

export function allSettings() {
  const out = { ...DEFAULT_SETTINGS };
  for (const r of getDb().prepare('SELECT key, value FROM settings').all()) out[r.key] = JSON.parse(r.value);
  return out;
}

export function audit(actor, action, target, detail) {
  getDb().prepare('INSERT INTO audit_log (at, actor, action, target, detail) VALUES (?,?,?,?,?)')
    .run(now(), actor ?? 'system', action, target ?? null, detail ? JSON.stringify(detail) : null);
}

export function parseJson(s, fallback = null) {
  if (s == null) return fallback;
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
}
