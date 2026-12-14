import { fakeRenderedProject } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { setSetting } from '../server/lib/db.js';
import { getSource, updateRights } from '../server/lib/reciters.js';
import { getProject, publishGate, review, createProject } from '../server/lib/production.js';

test('EveryAyah sources start unverified and are not publishable', async () => {
  await fakeRenderedProject();
  const s = getSource('everyayah:Alafasy_128kbps');
  assert.equal(s.license_status, 'unverified');
  assert.equal(s.rights.publishable, false);
});

test('granting a license requires written evidence', () => {
  assert.throws(() => updateRights('everyayah:Alafasy_128kbps', { license_status: 'permission_documented', edit_allowed: 'yes', repost_allowed: 'yes' }, 'test'), /evidence/i);
  const s = updateRights('everyayah:Alafasy_128kbps', { license_status: 'permission_documented', edit_allowed: 'yes', repost_allowed: 'yes', rights_evidence: 'Email from rights holder 2026-12-01' }, 'test');
  assert.equal(s.rights.publishable, true);
});

test('publish gate: needs owner approval of that exact render; QC blockers prevent approval', async () => {
  const id = await fakeRenderedProject();
  let g = publishGate(getProject(id));
  assert.equal(g.allowed, false);
  assert.match(g.reasons.join(' '), /Not approved/);
  review(id, { decision: 'approve' }, 'test');
  g = publishGate(getProject(id));
  assert.equal(g.allowed, true);

  const blocked = await fakeRenderedProject({ qc: { status: 'fail', publishBlocked: true, blockers: ['Recitation permissions: no documented permission.'] } });
  assert.throws(() => review(blocked, { decision: 'approve' }, 'test'), /blocking issues/);
  assert.equal(publishGate(getProject(blocked)).allowed, false);
});

test('turning manual approval off still enforces QC blockers', async () => {
  setSetting('manual_approval', false);
  const ok = await fakeRenderedProject();
  assert.equal(publishGate(getProject(ok)).allowed, true);
  const bad = await fakeRenderedProject({ qc: { publishBlocked: true, blockers: ['Arabic mismatch'] } });
  assert.equal(publishGate(getProject(bad)).allowed, false);
  setSetting('manual_approval', true);
});

test('hooks blocked by the accuracy engine cannot be saved; no ambience under recitation', () => {
  const base = { topic: 'patience', style: 'night-sky', quran: { surah: 94, from: 5, to: 6, sourceId: 'everyayah:Alafasy_128kbps' } };
  assert.throws(() => createProject({ title: 'x', format: 'recitation-hook', spec: { ...base, hook: { text: 'The Prophet said this will change your life' } } }, 't'), /accuracy engine/);
  assert.throws(() => createProject({ title: 'x', format: 'recitation-arabic', spec: { ...base, ambience: 'rain' } }, 't'), /No background sound/);
});
