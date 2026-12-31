// Single-owner authentication: scrypt password hashes, opaque session tokens (hashed at rest).
import { scryptSync, randomBytes, timingSafeEqual, createHash, createHmac, createCipheriv, createDecipheriv } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { getDb, now, audit } from './db.js';
import { config } from './config.js';

const SESSION_DAYS = 14;

export function hashPassword(pw) {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(pw, stored) {
  const [alg, saltB64, hashB64] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = scryptSync(pw, Buffer.from(saltB64, 'base64'), expected.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(expected, actual);
}

const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export function hasOwner() {
  return !!getDb().prepare('SELECT id FROM users LIMIT 1').get();
}

// One-time setup code, printed to the server log on first start, required to create the owner account.
let setupCode = null;
export function getSetupCode() {
  if (hasOwner()) return null;
  if (!setupCode) setupCode = process.env.SETUP_CODE || randomBytes(4).toString('hex');
  return setupCode;
}

export function createOwner(email, password, code) {
  if (hasOwner()) throw httpError(409, 'Owner account already exists');
  if (!code || code !== getSetupCode()) throw httpError(403, 'Invalid setup code (see server log)');
  if (!email || !/^[^@\s]+@[^@\s]+$/.test(email)) throw httpError(400, 'Valid email required');
  if (!password || password.length < 10) throw httpError(400, 'Password must be at least 10 characters');
  getDb().prepare('INSERT INTO users (email, password_hash, created_at) VALUES (?,?,?)').run(email.toLowerCase(), hashPassword(password), now());
  setupCode = null;
  audit('owner', 'owner.created', email);
}

export function login(email, password) {
  const u = getDb().prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').toLowerCase());
  if (!u || !verifyPassword(password || '', u.password_hash)) throw httpError(401, 'Invalid email or password');
  const token = randomBytes(32).toString('base64url');
  const exp = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  getDb().prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)').run(sha256(token), u.id, now(), exp);
  audit(u.email, 'auth.login');
  return { token, expires: exp, user: { id: u.id, email: u.email } };
}

export function logout(token) {
  if (token) getDb().prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}

export function userForToken(token) {
  if (!token) return null;
  const r = getDb().prepare(
    'SELECT u.id, u.email, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?'
  ).get(sha256(token));
  if (!r || r.expires_at < now()) return null;
  return { id: r.id, email: r.email };
}

export function httpError(statusCode, message, extra) {
  const e = new Error(message);
  e.statusCode = statusCode;
  if (extra) e.extra = extra;
  return e;
}

// ---- encryption for OAuth tokens at rest (AES-256-GCM) ----
function key() {
  if (config.encryptionKey) return createHash('sha256').update(config.encryptionKey).digest();
  const f = path.join(config.storage, 'secrets', 'token.key');
  if (!existsSync(f)) {
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f, randomBytes(32).toString('base64'), { mode: 0o600 });
  }
  return Buffer.from(readFileSync(f, 'utf8'), 'base64');
}

export function encrypt(obj) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

export function decrypt(s) {
  const [iv, tag, data] = s.split('.').map((x) => Buffer.from(x, 'base64'));
  const d = createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return JSON.parse(Buffer.concat([d.update(data), d.final()]).toString('utf8'));
}

// ---- signed public media links (used only for platforms that must fetch the file, e.g. Instagram) ----

const mediaSig = (rel, exp) => createHmac('sha256', key()).update(`media:${rel}:${exp}`).digest('base64url');

export function signMediaPath(rel, ttlS = 6 * 3600) {
  const exp = Math.floor(Date.now() / 1000) + ttlS;
  return `/public-media/${rel.split('/').map(encodeURIComponent).join('/')}?exp=${exp}&sig=${mediaSig(rel, exp)}`;
}

export function verifyMediaSignature(rel, exp, sig) {
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  const a = Buffer.from(mediaSig(rel, Number(exp))), b = Buffer.from(String(sig));
  return a.length === b.length && timingSafeEqual(a, b);
}
