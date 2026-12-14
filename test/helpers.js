// Import FIRST in every test file: isolates the app DB and storage in a temp directory.
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const dir = mkdtempSync(path.join(tmpdir(), 'irs-test-'));
process.env.STORAGE_DIR = dir;
process.env.DB_PATH = path.join(dir, 'app.sqlite');
process.env.NODE_ENV = 'test';
process.env.SETUP_CODE = 'test-setup-code';
process.env.TOKEN_ENCRYPTION_KEY = 'test-key-not-secret';
delete process.env.ANTHROPIC_API_KEY;
export const TMP = dir;

/** Insert a project with a finished render whose QC result we control. */
export async function fakeRenderedProject({ qc = {}, format = 'recitation-arabic-english', spec = {} } = {}) {
  const { getDb, now } = await import('../server/lib/db.js');
  const { seedReciters } = await import('../server/lib/reciters.js');
  const { createProject } = await import('../server/lib/production.js');
  seedReciters();
  const { project } = createProject({ title: 'Test reel', format, spec: { topic: 'patience', style: 'night-sky', quran: { surah: 94, from: 5, to: 6, sourceId: 'everyayah:Alafasy_128kbps' }, ...spec } }, 'test');
  const rel = path.join('renders', project.id, 'test.mp4');
  mkdirSync(path.join(dir, 'renders', project.id), { recursive: true });
  writeFileSync(path.join(dir, rel), Buffer.alloc(2048, 1));
  const fullQc = { status: 'pass', publishBlocked: false, blockers: [], checks: [], media: { durationS: 20 }, attribution: { reciter: 'Mishary Rashid Alafasy', source: 'EveryAyah.com' }, ...qc };
  const renderId = `r-${project.id}`;
  getDb().prepare("INSERT INTO renders (id, project_id, status, progress, output_path, qc, qc_status, created_at, finished_at) VALUES (?,?,?,?,?,?,?,?,?)")
    .run(renderId, project.id, 'done', 1, rel, JSON.stringify(fullQc), fullQc.status, now(), now());
  getDb().prepare("UPDATE projects SET status='in_review' WHERE id=?").run(project.id);
  return project.id;
}

/** Tiny fetch mock: routes is [[regex|string, handler(url, init) => {status, json, headers}]] */
export function mockFetch(routes) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const hit = routes.find(([m]) => (m instanceof RegExp ? m.test(String(url)) : String(url).includes(m)));
    if (!hit) throw new Error(`Unexpected fetch ${url}`);
    const r = await hit[1](String(url), init);
    const status = r.status ?? 200;
    return { ok: status < 400, status, headers: new Map(Object.entries(r.headers || {})), json: async () => r.json ?? {}, text: async () => JSON.stringify(r.json ?? {}) };
  };
  fn.calls = calls;
  return fn;
}
