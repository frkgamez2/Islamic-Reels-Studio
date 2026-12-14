// Durable job worker: render, publish, analytics-sync. Plus periodic automation ticks.
import { claimNext, complete, fail, progress } from '../server/lib/jobs.js';
import { renderJob, failRender } from '../server/lib/production.js';
import { publishJob, markPublishFailed, autoPublishTick, syncAnalytics } from '../server/lib/publishing.js';
import { automationTick } from '../server/lib/batch.js';
import { generateReport } from '../server/lib/manager.js';
import { getSetting, setSetting } from '../server/lib/db.js';
import { seedReciters } from '../server/lib/reciters.js';

const HANDLERS = {
  render: { run: renderJob, onFail: (job, err, permanent) => failRender(job, err, permanent) },
  publish: { run: (job) => publishJob(job), onFail: (job, err, permanent) => permanent && markPublishFailed(job, err) },
  'analytics-sync': { run: async (job) => { progress(job.id, 0.1, 'Syncing connected platforms'); return syncAnalytics(); }, onFail: () => {} },
};

export async function runOnce(types = Object.keys(HANDLERS)) {
  const job = claimNext(types);
  if (!job) return false;
  const h = HANDLERS[job.type];
  try {
    const result = await h.run(job);
    complete(job.id, result);
  } catch (err) {
    const permanent = fail(job, err);
    try { h.onFail(job, err, permanent); } catch { /* ignore */ }
  }
  return true;
}

/** Periodic duties: automation plan, auto-publisher (if enabled), daily analytics sync, weekly report. */
export async function periodic(log = console) {
  const tasks = [
    ['automation', () => automationTick()],
    ['auto-publish', () => autoPublishTick()],
  ];
  const last = getSetting('worker_last') || {};
  const day = new Date().toISOString().slice(0, 10);
  if (last.sync !== day) tasks.push(['analytics-sync', async () => { const r = await syncAnalytics(); last.sync = day; return r; }]);
  const week = `${new Date().getUTCFullYear()}-W${Math.ceil(((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)}`;
  if (last.report !== week && new Date().getUTCDay() === 1) tasks.push(['weekly-report', async () => { const r = await generateReport({ kind: 'weekly' }, 'ai-manager'); last.report = week; return { id: r.id }; }]);
  for (const [name, fn] of tasks) {
    try {
      const r = await fn();
      if (r?.ran || r?.id || name === 'analytics-sync') log.info?.({ task: name, r }, 'periodic');
    } catch (e) {
      log.error?.({ task: name, err: e.message }, 'periodic task failed');
    }
  }
  setSetting('worker_last', last);
}

export function startWorker({ log = console, idleMs = 1500, periodicMs = 5 * 60e3 } = {}) {
  seedReciters();
  let stopped = false;
  (async () => {
    while (!stopped) {
      const did = await runOnce().catch((e) => { log.error?.(e); return false; });
      if (!did) await new Promise((r) => setTimeout(r, idleMs));
    }
  })();
  const t = setInterval(() => periodic(log), periodicMs);
  setTimeout(() => periodic(log), 5000);
  return () => { stopped = true; clearInterval(t); };
}
