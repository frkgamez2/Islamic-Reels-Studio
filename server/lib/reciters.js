// Reciter library and recording-source registry (with rights tracking).
import { randomUUID } from 'node:crypto';
import { getDb, now, parseJson, audit } from './db.js';
import { httpError } from './auth.js';

// Biographical notes are deliberately minimal and factual. Official channel URLs are
// left for the owner to add from verified sources — we do not guess URLs.
export const RECITERS = [
  { id: 'alafasy', name: 'Mishary Rashid Alafasy', name_ar: 'مشاري راشد العفاسي', country: 'Kuwait', styles: ['murattal', 'melodic', 'emotional'], bio: 'Kuwaiti qari and imam.' ,
    everyayah: [{ folder: 'Alafasy_128kbps', style: 'murattal', bitrate: 128 }] },
  { id: 'sudais', name: 'Abdul Rahman Al-Sudais', name_ar: 'عبد الرحمن السديس', country: 'Saudi Arabia', styles: ['murattal', 'powerful'], bio: 'Imam of Masjid al-Haram, Makkah.',
    everyayah: [{ folder: 'Abdurrahmaan_As-Sudais_192kbps', style: 'murattal', bitrate: 192 }] },
  { id: 'maher', name: 'Maher Al-Muaiqly', name_ar: 'ماهر المعيقلي', country: 'Saudi Arabia', styles: ['murattal', 'peaceful'], bio: 'Imam at Masjid al-Haram, Makkah.',
    everyayah: [{ folder: 'MaherAlMuaiqly128kbps', style: 'murattal', bitrate: 128 }] },
  { id: 'dosari', name: 'Yasser Al-Dosari', name_ar: 'ياسر الدوسري', country: 'Saudi Arabia', styles: ['murattal', 'emotional', 'powerful'], bio: 'Imam at Masjid al-Haram, Makkah.',
    everyayah: [{ folder: 'Yasser_Ad-Dussary_128kbps', style: 'murattal', bitrate: 128 }] },
  { id: 'abdulbasit', name: 'Abdul Basit Abdus Samad', name_ar: 'عبد الباسط عبد الصمد', country: 'Egypt', styles: ['murattal', 'mujawwad', 'melodic'], bio: 'Egyptian qari (1927–1988).',
    everyayah: [{ folder: 'Abdul_Basit_Murattal_192kbps', style: 'murattal', bitrate: 192 }, { folder: 'Abdul_Basit_Mujawwad_128kbps', style: 'mujawwad', bitrate: 128 }] },
  { id: 'minshawi', name: 'Muhammad Siddiq Al-Minshawi', name_ar: 'محمد صديق المنشاوي', country: 'Egypt', styles: ['murattal', 'mujawwad', 'emotional'], bio: 'Egyptian qari (1920–1969).',
    everyayah: [{ folder: 'Minshawy_Murattal_128kbps', style: 'murattal', bitrate: 128 }, { folder: 'Minshawy_Mujawwad_192kbps', style: 'mujawwad', bitrate: 192 }] },
  { id: 'ghamdi', name: 'Saad Al-Ghamdi', name_ar: 'سعد الغامدي', country: 'Saudi Arabia', styles: ['murattal', 'peaceful'], bio: 'Saudi qari.',
    everyayah: [{ folder: 'Ghamadi_40kbps', style: 'murattal', bitrate: 40, note: 'Low bitrate (40 kbps) — below studio quality threshold.' }] },
  { id: 'qatami', name: 'Nasser Al-Qatami', name_ar: 'ناصر القطامي', country: 'Saudi Arabia', styles: ['murattal', 'emotional'], bio: 'Saudi qari and imam.',
    everyayah: [{ folder: 'Nasser_Alqatami_128kbps', style: 'murattal', bitrate: 128 }] },
  { id: 'rifai', name: 'Hani Ar-Rifai', name_ar: 'هاني الرفاعي', country: 'Saudi Arabia', styles: ['murattal', 'emotional'], bio: 'Saudi qari and imam.',
    everyayah: [{ folder: 'Hani_Rifai_192kbps', style: 'murattal', bitrate: 192 }] },
  { id: 'islamsobhi', name: 'Islam Sobhi', name_ar: 'إسلام صبحي', country: 'Egypt', styles: ['murattal', 'emotional', 'peaceful'], bio: 'Egyptian qari.',
    everyayah: [], note: 'No per-ayah archive is available in this environment. Upload an authorized recording to use this reciter.' },
];

export const EVERYAYAH_NOTE =
  'EveryAyah.com redistributes these recordings for listening/study. It does not publish a license that grants '
  + 'editing, reposting or commercial use. Treat as UNVERIFIED until you hold written permission from the rights holder '
  + '(the reciter or their official representative/publisher).';

export const LICENSE_STATUSES = ['unverified', 'permission_requested', 'permission_documented', 'licensed', 'public_domain', 'owner_original', 'rejected'];
const GRANTING = new Set(['permission_documented', 'licensed', 'public_domain', 'owner_original']);

export function seedReciters() {
  const db = getDb();
  const ins = db.prepare(`INSERT INTO reciters (id, name, name_ar, country, styles, bio, official_links, notes) VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name, name_ar=excluded.name_ar, country=excluded.country, styles=excluded.styles, bio=excluded.bio`);
  const insSrc = db.prepare(`INSERT OR IGNORE INTO sources (id, kind, title, url, reciter_id, style, provider, tags, license_status, edit_allowed,
    repost_allowed, commercial_allowed, notes, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const r of RECITERS) {
    ins.run(r.id, r.name, r.name_ar, r.country, JSON.stringify(r.styles), r.bio, JSON.stringify([]), r.note ?? null);
    for (const e of r.everyayah) {
      insSrc.run(`everyayah:${e.folder}`, 'collection', `${r.name} — ${e.style} (${e.bitrate} kbps, per-ayah)`,
        `https://everyayah.com/data/${e.folder}/`, r.id, e.style, 'everyayah', JSON.stringify(['per-ayah', `${e.bitrate}kbps`]),
        'unverified', 'unknown', 'unknown', 'unknown', [EVERYAYAH_NOTE, e.note].filter(Boolean).join(' '), now());
    }
  }
}

export function everyayahFolder(sourceId) {
  return sourceId.startsWith('everyayah:') ? sourceId.slice('everyayah:'.length) : null;
}

export function listReciters({ q, style } = {}) {
  const rows = getDb().prepare('SELECT * FROM reciters ORDER BY name').all().map(hydrateReciter);
  return rows.filter((r) => {
    if (style && !r.styles.includes(style)) return false;
    if (q) {
      const s = q.toLowerCase();
      return r.name.toLowerCase().includes(s) || (r.name_ar || '').includes(q) || r.country.toLowerCase().includes(s);
    }
    return true;
  }).map((r) => ({ ...r, sources: listSources({ reciterId: r.id }) }));
}

function hydrateReciter(r) {
  return { ...r, styles: parseJson(r.styles, []), official_links: parseJson(r.official_links, []) };
}

export function getReciter(id) {
  const r = getDb().prepare('SELECT * FROM reciters WHERE id=?').get(id);
  if (!r) throw httpError(404, 'Reciter not found');
  return hydrateReciter(r);
}

export function updateReciterLinks(id, links) {
  getReciter(id);
  for (const l of links) if (!/^https:\/\//.test(l.url || '')) throw httpError(400, 'Links must be https URLs');
  getDb().prepare('UPDATE reciters SET official_links=? WHERE id=?').run(JSON.stringify(links), id);
}

export function hydrateSource(s) {
  if (!s) return s;
  return {
    ...s,
    tags: parseJson(s.tags, []),
    source_timestamps: parseJson(s.source_timestamps),
    rights: rightsSummary(s),
  };
}

export function rightsSummary(s) {
  const granted = GRANTING.has(s.license_status);
  const canEdit = granted && s.edit_allowed === 'yes';
  const canRepost = granted && s.repost_allowed === 'yes';
  const canCommercial = granted && s.commercial_allowed === 'yes';
  const problems = [];
  if (!granted) problems.push(`License status is "${s.license_status}" — no documented permission.`);
  if (s.edit_allowed !== 'yes') problems.push('Editing permission not confirmed.');
  if (s.repost_allowed !== 'yes') problems.push('Reposting permission not confirmed.');
  if (granted && !s.rights_evidence) problems.push('No rights evidence recorded.');
  return { canEdit, canRepost, canCommercial, publishable: canEdit && canRepost && !!s.rights_evidence, problems };
}

export function listSources({ reciterId, surah, style, kind, q } = {}) {
  const where = [], args = [];
  if (reciterId) where.push('reciter_id = ?'), args.push(reciterId);
  if (surah) where.push('(surah = ? OR surah IS NULL)'), args.push(Number(surah));
  if (style) where.push('style = ?'), args.push(style);
  if (kind) where.push('kind = ?'), args.push(kind);
  if (q) where.push('(title LIKE ? OR url LIKE ? OR notes LIKE ?)'), args.push(`%${q}%`, `%${q}%`, `%${q}%`);
  const sql = `SELECT * FROM sources ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC`;
  return getDb().prepare(sql).all(...args).map(hydrateSource);
}

export function getSource(id) {
  const s = getDb().prepare('SELECT * FROM sources WHERE id=?').get(id);
  if (!s) throw httpError(404, 'Source not found');
  return hydrateSource(s);
}

const YT = /^(https:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be)\//i;

export function createSource(input, actor) {
  if (!input.kind) throw httpError(400, 'kind required');
  if (input.url && !/^https?:\/\//.test(input.url)) throw httpError(400, 'URL must be http(s)');
  const id = input.id || randomUUID();
  const notes = [input.notes];
  if (input.url && YT.test(input.url))
    notes.push('YouTube link: a public video does not grant download/edit/repost rights. Use the official embed for discovery only unless the rights holder grants permission.');
  getDb().prepare(`INSERT INTO sources (id, kind, title, url, reciter_id, surah, ayah_from, ayah_to, ayah_verified, style, tags, provider,
    local_path, duration_ms, license_status, edit_allowed, repost_allowed, commercial_allowed, notes, created_at)
    VALUES (?,?,?,?,?,?,?,?,0,?,?,?,?,?,'unverified','unknown','unknown','unknown',?,?)`).run(
    id, input.kind, input.title ?? null, input.url ?? null, input.reciter_id ?? null, input.surah ?? null, input.ayah_from ?? null,
    input.ayah_to ?? null, input.style ?? null, JSON.stringify(input.tags ?? []), input.provider ?? 'user',
    input.local_path ?? null, input.duration_ms ?? null, notes.filter(Boolean).join(' ') || null, now());
  audit(actor, 'source.created', id);
  return getSource(id);
}

/** Record rights evidence. Only the owner can mark a source as permitted, and evidence is mandatory. */
export function updateRights(id, body, actor) {
  const s = getSource(id);
  const status = body.license_status ?? s.license_status;
  if (!LICENSE_STATUSES.includes(status)) throw httpError(400, 'Invalid license_status');
  const yn = (v) => (['yes', 'no', 'unknown'].includes(v) ? v : undefined);
  const edit = yn(body.edit_allowed) ?? s.edit_allowed;
  const repost = yn(body.repost_allowed) ?? s.repost_allowed;
  const commercial = yn(body.commercial_allowed) ?? s.commercial_allowed;
  const evidence = body.rights_evidence ?? s.rights_evidence;
  if (GRANTING.has(status) && !String(evidence || '').trim())
    throw httpError(400, 'Rights evidence (e.g. written permission, license URL, contract reference) is required for this status');
  getDb().prepare(`UPDATE sources SET license_status=?, edit_allowed=?, repost_allowed=?, commercial_allowed=?, rights_evidence=?,
    rights_verified_by=?, rights_verified_at=? WHERE id=?`).run(status, edit, repost, commercial, evidence ?? null, actor, now(), id);
  audit(actor, 'source.rights_updated', id, { status, edit, repost, commercial });
  return getSource(id);
}
