// Durable background job queue stored in SQLite. Workers claim jobs atomically,
// failures retry with exponential backoff, and progress is visible to the UI.
import { getDb, now, parseJson } from './db.js';
import { hostname } from 'node:os';

const WORKER_ID = `${hostname()}:${process.pid}`;
const STALE_LOCK_MS = 30 * 60 * 1000;

export function enqueue(type, payload = {}, { maxAttempts = 3, runAfter } = {}) {
  const t = now();
  const r = getDb()
    .prepare('INSERT INTO jobs (type, payload, status, max_attempts, run_after, created_at, updated_at) VALUES (?,?,?,?,?,?,?)')
    .run(type, JSON.stringify(payload), 'queued', maxAttempts, runAfter ?? t, t, t);
  return Number(r.lastInsertRowid);
}

export function claimNext(types) {
  const db = getDb();
  const t = now();
  const staleBefore = new Date(Date.now() - STALE_LOCK_MS).toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    // recover jobs whose worker died
    db.prepare("UPDATE jobs SET status='queued', locked_by=NULL WHERE status='running' AND locked_at < ?").run(staleBefore);
    const placeholders = types.map(() => '?').join(',');
    const job = db
      .prepare(`SELECT * FROM jobs WHERE status='queued' AND run_after <= ? AND type IN (${placeholders}) ORDER BY id LIMIT 1`)
      .get(t, ...types);
    if (!job) {
      db.exec('COMMIT');
      return null;
    }
    db.prepare("UPDATE jobs SET status='running', attempts=attempts+1, locked_by=?, locked_at=?, updated_at=? WHERE id=?").run(WORKER_ID, t, t, job.id);
    db.exec('COMMIT');
    return { ...job, attempts: job.attempts + 1, payload: parseJson(job.payload, {}) };
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export function progress(id, fraction, message) {
  getDb().prepare('UPDATE jobs SET progress=?, message=COALESCE(?, message), updated_at=?, locked_at=? WHERE id=?').run(
    Math.max(0, Math.min(1, fraction)), message ?? null, now(), now(), id);
}

export function complete(id, result) {
  getDb().prepare("UPDATE jobs SET status='done', progress=1, result=?, updated_at=?, locked_by=NULL WHERE id=?").run(JSON.stringify(result ?? null), now(), id);
}

export function fail(job, err) {
  const db = getDb();
  const permanent = err?.permanent || job.attempts >= job.max_attempts;
  const backoffMs = Math.min(15 * 60e3, 2 ** job.attempts * 5000);
  db.prepare('UPDATE jobs SET status=?, error=?, run_after=?, updated_at=?, locked_by=NULL WHERE id=?').run(
    permanent ? 'failed' : 'queued', String(err?.stack || err).slice(0, 4000),
    new Date(Date.now() + backoffMs).toISOString(), now(), job.id);
  return permanent;
}

export function getJob(id) {
  const j = getDb().prepare('SELECT * FROM jobs WHERE id=?').get(id);
  return j && { ...j, payload: parseJson(j.payload, {}), result: parseJson(j.result) };
}

export function listJobs({ limit = 50, status } = {}) {
  const rows = status
    ? getDb().prepare('SELECT * FROM jobs WHERE status=? ORDER BY id DESC LIMIT ?').all(status, limit)
    : getDb().prepare('SELECT * FROM jobs ORDER BY id DESC LIMIT ?').all(limit);
  return rows.map((j) => ({ ...j, payload: parseJson(j.payload, {}), result: parseJson(j.result) }));
}

export function retryJob(id) {
  getDb().prepare("UPDATE jobs SET status='queued', run_after=?, attempts=0, error=NULL, updated_at=? WHERE id=? AND status='failed'").run(now(), now(), id);
}
