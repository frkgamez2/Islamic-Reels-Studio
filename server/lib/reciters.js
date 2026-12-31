// Reciter library and recording-source registry (with rights tracking).
import { randomUUID } from 'node:crypto';
import { getDb, now, parseJson, audit } from './db.js';
import { httpError } from './auth.js';

// Biographical notes are deliberately minimal and factual. Official channel URLs are
// left for the owner to add from verified sources — we do not guess URLs.
export const RECITERS = [
  { id: 'alafasy', name: 'Mishary Rashid Alafasy', name_ar: 'مشاري راشد العفاسي', country: 'Kuwait', styles: ['murattal', 'melodic', 'emotional'], bio: 'Kuwaiti qari and imam.' ,
    mp3quran: { slug: 'alafasy', folder: 'https://cdn.mp3quran.net/audio/mishary-alafasy/r1/' },
    everyayah: [{ folder: 'Alafasy_128kbps', style: 'murattal', bitrate: 128 }] },
  { id: 'sudais', name: 'Abdul Rahman Al-Sudais', name_ar: 'عبد الرحمن السديس', country: 'Saudi Arabia', styles: ['murattal', 'powerful'], bio: 'Imam of Masjid al-Haram, Makkah.',
    mp3quran: { slug: 'sudais', folder: 'https://cdn.mp3quran.net/audio/abdulrahman-sudais/r1/' },
    everyayah: [{ folder: 'Abdurrahmaan_As-Sudais_192kbps', style: 'murattal', bitrate: 192 }] },
  { id: 'maher', name: 'Maher Al-Muaiqly', name_ar: 'ماهر المعيقلي', country: 'Saudi Arabia', styles: ['murattal', 'peaceful'], bio: 'Imam at Masjid al-Haram, Makkah.',
    everyayah: [{ folder: 'MaherAlMuaiqly128kbps', style: 'murattal', bitrate: 128 }] },
  { id: 'dosari', name: 'Yasser Al-Dosari', name_ar: 'ياسر الدوسري', country: 'Saudi Arabia', styles: ['murattal', 'emotional', 'powerful'], bio: 'Imam at Masjid al-Haram, Makkah.',
    mp3quran: { slug: 'yasser-dosari', folder: 'https://cdn.mp3quran.net/audio/yasser-dosari/r1/' },
    everyayah: [{ folder: 'Yasser_Ad-Dussary_128kbps', style: 'murattal', bitrate: 128 }] },
  { id: 'abdulbasit', name: 'Abdul Basit Abdus Samad', name_ar: 'عبد الباسط عبد الصمد', country: 'Egypt', styles: ['murattal', 'mujawwad', 'melodic'], bio: 'Egyptian qari (1927–1988).',
    mp3quran: { slug: 'abdulbasit', folder: 'https://cdn.mp3quran.net/audio/abdulbasit-abdulsamad/r3/' },
    everyayah: [{ folder: 'Abdul_Basit_Murattal_192kbps', style: 'murattal', bitrate: 192 }, { folder: 'Abdul_Basit_Mujawwad_128kbps', style: 'mujawwad', bitrate: 128 }] },
  { id: 'minshawi', name: 'Muhammad Siddiq Al-Minshawi', name_ar: 'محمد صديق المنشاوي', country: 'Egypt', styles: ['murattal', 'mujawwad', 'emotional'], bio: 'Egyptian qari (1920–1969).',
    mp3quran: { slug: 'minshawi', folder: 'https://cdn.mp3quran.net/audio/muhammad-minshawi/r1/' },
    everyayah: [{ folder: 'Minshawy_Murattal_128kbps', style: 'murattal', bitrate: 128 }, { folder: 'Minshawy_Mujawwad_192kbps', style: 'mujawwad', bitrate: 192 }] },
  { id: 'ghamdi', name: 'Saad Al-Ghamdi', name_ar: 'سعد الغامدي', country: 'Saudi Arabia', styles: ['murattal', 'peaceful'], bio: 'Saudi qari.',
    mp3quran: { slug: 'ghamdi', folder: 'https://cdn.mp3quran.net/audio/saad-ghamdi/r1/' },
    everyayah: [{ folder: 'Ghamadi_40kbps', style: 'murattal', bitrate: 40, note: 'Low bitrate (40 kbps) — below studio quality threshold.' }] },
  { id: 'qatami', name: 'Nasser Al-Qatami', name_ar: 'ناصر القطامي', country: 'Saudi Arabia', styles: ['murattal', 'emotional'], bio: 'Saudi qari and imam.',
    mp3quran: { slug: 'qatami', folder: 'https://cdn.mp3quran.net/audio/nasser-qatami/r1/' },
    everyayah: [{ folder: 'Nasser_Alqatami_128kbps', style: 'murattal', bitrate: 128 }] },
  { id: 'rifai', name: 'Hani Ar-Rifai', name_ar: 'هاني الرفاعي', country: 'Saudi Arabia', styles: ['murattal', 'emotional'], bio: 'Saudi qari and imam.',
    mp3quran: { slug: 'hani-rifai', folder: 'https://cdn.mp3quran.net/audio/hani-rifai/r1/' },
    everyayah: [{ folder: 'Hani_Rifai_192kbps', style: 'murattal', bitrate: 192 }] },
  { id: 'islamsobhi', name: 'Islam Sobhi', name_ar: 'إسلام صبحي', country: 'Egypt', styles: ['murattal', 'emotional', 'peaceful'], bio: 'Egyptian qari.',
    everyayah: [], note: 'No per-ayah archive is available in this environment. Upload an authorized recording to use this reciter.' },
];

export const EVERYAYAH_NOTE =
  'EveryAyah.com redistributes these recordings for listening/study. It does not publish a license that grants '
  + 'editing, reposting or commercial use. Treat as UNVERIFIED until you hold written permission from the rights holder '
  + '(the reciter or their official representative/publisher).';

export const MP3QURAN_NOTE =
  'Full-surah recordings from mp3quran.net. The site states: «جميع الحقوق متاحة للجميع ويحق لأي زائر أو مطور استخدام اي مادة أو رابط من الموقع» '
  + '(all rights available to all; any visitor or developer may use any material or link from the site). That is the website\'s statement, not the '
  + 'reciter\'s: record the rights holder\'s permission before publishing. Word timings for these exact files: quran-word-align by Voltaro Studio (CC BY 4.0).';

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
    if (r.mp3quran) {
      insSrc.run(`mp3quran:${r.mp3quran.slug}`, 'collection', `${r.name} — murattal (mp3quran.net, full surah, word-timed)`, r.mp3quran.folder, r.id,
        'murattal', 'mp3quran', JSON.stringify(['full-surah', 'word-timings']), 'unverified', 'unknown', 'unknown', 'unknown', MP3QURAN_NOTE, now());
    }
    for (const e of r.everyayah) {
      insSrc.run(`everyayah:${e.folder}`, 'collection', `${r.name} — ${e.style} (${e.bitrate} kbps, per-ayah)`,
        `https://everyayah.com/data/${e.folder}/`, r.id, e.style, 'everyayah', JSON.stringify(['per-ayah', `${e.bitrate}kbps`]),
        'unverified', 'unknown', 'unknown', 'unknown', [EVERYAYAH_NOTE, e.note].filter(Boolean).join(' '), now());
    }
  }
}

const MP3QURAN_FOLDER = /^https:\/\/cdn\.mp3quran\.net\/audio\/[a-z0-9-]+\/r\d+\/$/;
/** { slug, folder } for an mp3quran.net source, or null. */
export function mp3quranSource(sourceId) {
  if (!String(sourceId).startsWith('mp3quran:')) return null;
  const s = getSource(sourceId);
  if (!MP3QURAN_FOLDER.test(s.url || '')) throw httpError(400, 'mp3quran source has an unexpected folder URL');
  return { slug: sourceId.slice('mp3quran:'.length), folder: s.url };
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
    rights_platforms: parseJson(s.rights_platforms, null),
    rights: rightsSummary(s),
  };
}

export const RIGHTS_PLATFORMS = ['youtube', 'instagram', 'tiktok', 'facebook'];

/** Rights as of `at`: a grant that has lapsed is not a grant; `platform` checks the grant's scope. */
export function rightsSummary(s, { at = new Date(), platform } = {}) {
  const expired = !!s.rights_expires_at && new Date(s.rights_expires_at) <= at;
  const granted = GRANTING.has(s.license_status) && !expired;
  const canEdit = granted && s.edit_allowed === 'yes';
  const canRepost = granted && s.repost_allowed === 'yes';
  const canCommercial = granted && s.commercial_allowed === 'yes';
  const problems = [];
  if (!granted) problems.push(`License status is "${s.license_status}" — no documented permission.`);
  if (s.edit_allowed !== 'yes') problems.push('Editing permission not confirmed.');
  if (s.repost_allowed !== 'yes') problems.push('Reposting permission not confirmed.');
  if (granted && !s.rights_evidence) problems.push('No rights evidence recorded.');
  if (expired) problems.push(`Permission expired on ${s.rights_expires_at.slice(0, 10)} — renew it before publishing.`);
  const scope = parseJson(s.rights_platforms, null);
  const platformOk = !platform || !scope || scope.includes(platform);
  if (!platformOk) problems.push(`Permission covers ${scope.join(', ') || 'no platforms'}, not ${platform}.`);
  return { canEdit, canRepost, canCommercial, expired, platforms: scope, publishable: canEdit && canRepost && !!s.rights_evidence && platformOk, problems };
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
  let platforms = s.rights_platforms ?? null;
  if (body.rights_platforms !== undefined) {
    if (body.rights_platforms !== null && (!Array.isArray(body.rights_platforms) || body.rights_platforms.some((x) => !RIGHTS_PLATFORMS.includes(x))))
      throw httpError(400, `rights_platforms must be null (all platforms) or a list of: ${RIGHTS_PLATFORMS.join(', ')}`);
    platforms = body.rights_platforms === null ? null : JSON.stringify([...new Set(body.rights_platforms)]);
  }
  let expires = s.rights_expires_at ?? null;
  if (body.rights_expires_at !== undefined) {
    if (body.rights_expires_at && Number.isNaN(+new Date(body.rights_expires_at))) throw httpError(400, 'rights_expires_at must be a date');
    expires = body.rights_expires_at ? new Date(body.rights_expires_at).toISOString() : null;
  }
  const contact = body.rights_contact !== undefined ? (String(body.rights_contact || '').trim() || null) : s.rights_contact ?? null;
  const requestedAt = status === 'permission_requested' && s.license_status !== 'permission_requested' ? now() : s.permission_requested_at ?? null;
  getDb().prepare(`UPDATE sources SET license_status=?, edit_allowed=?, repost_allowed=?, commercial_allowed=?, rights_evidence=?,
    rights_verified_by=?, rights_verified_at=?, rights_platforms=?, rights_expires_at=?, rights_contact=?, permission_requested_at=? WHERE id=?`)
    .run(status, edit, repost, commercial, evidence ?? null, actor, now(), platforms, expires, contact, requestedAt, id);
  audit(actor, 'source.rights_updated', id, { status, edit, repost, commercial, platforms, expires });
  return getSource(id);
}

const PLATFORM_NAMES = { youtube: 'YouTube Shorts', instagram: 'Instagram Reels', tiktok: 'TikTok', facebook: 'Facebook Reels' };

/** A permission-request letter for the rights holder. It states exactly what will be done with the recording
 *  so the answer can be recorded as scoped evidence. It quotes no Quranic text and invents no facts: the
 *  reciter, source URL and channel come from the database or the owner. */
export function permissionRequestDraft(id, { channelName, platforms = RIGHTS_PLATFORMS, commercial = false, surahs } = {}) {
  const s = getSource(id);
  const r = s.reciter_id ? getReciter(s.reciter_id) : null;
  const who = r ? r.name : 'the reciter';
  const where = platforms.filter((p) => PLATFORM_NAMES[p]).map((p) => PLATFORM_NAMES[p]);
  if (!where.length) throw httpError(400, `platforms must include one of: ${RIGHTS_PLATFORMS.join(', ')}`);
  const channel = String(channelName || '').trim() || '[your channel name]';
  const range = Array.isArray(surahs) && surahs.length ? `Surahs ${surahs.map(Number).filter((n) => n >= 1 && n <= 114).join(', ')}` : 'short passages (typically 3–10 ayat)';
  const subject = `Permission request: short Quran recitation reels using ${who}'s recitation`;
  const body = [
    'As-salamu alaykum wa rahmatullahi wa barakatuh,',
    '',
    `I run "${channel}", which publishes short Quran recitation reels. I would like permission to use ${who}'s recitation`
      + (s.url ? ` from ${s.url}` : '') + ' in these reels.',
    '',
    'Exactly how the recording would be used:',
    `• Content: ${range}, recited audio unaltered in pitch and speed; only trimmed at ayah boundaries, with a short fade in/out.`,
    '• Picture: the Arabic text from the Tanzil Uthmani text with a published translation, shown in sync with the recitation, over calm original backgrounds (no music, no images of people).',
    `• Credit: "Recited by ${who}" on screen and in every caption, with a link to your official page if you wish.`,
    `• Platforms: ${where.join(', ')}.`,
    `• Monetisation: ${commercial ? 'the channel may be monetised by the platform; I am asking for commercial use.' : 'not monetised — non-commercial use only.'}`,
    '',
    'If you agree, could you reply confirming (1) that editing as described is allowed, (2) that posting on the platforms above is allowed, '
      + (commercial ? '(3) that commercial use is allowed, ' : '') + 'and any end date or conditions. I will remove any reel on request.',
    '',
    'JazakAllahu khayran,',
    '[your name]',
  ].join('\n');
  return { sourceId: id, reciter: who, subject, body, platforms: platforms.filter((p) => PLATFORM_NAMES[p]), commercial: !!commercial };
}

/** Where every source stands: waiting requests (follow up after 14 days), grants about to lapse (30 days). */
export function permissionTracker({ at = new Date() } = {}) {
  const day = 86400000;
  return getDb().prepare("SELECT * FROM sources WHERE kind != 'video' ORDER BY id").all().map(hydrateSource).map((s) => {
    const waitingDays = s.license_status === 'permission_requested' && s.permission_requested_at ? Math.floor((at - new Date(s.permission_requested_at)) / day) : null;
    const expiresInDays = s.rights_expires_at ? Math.floor((new Date(s.rights_expires_at) - at) / day) : null;
    let action = null;
    if (s.license_status === 'unverified') action = 'request_permission';
    else if (waitingDays !== null && waitingDays >= 14) action = 'follow_up';
    else if (s.rights.expired) action = 'renew';
    else if (expiresInDays !== null && expiresInDays <= 30 && s.rights.publishable) action = 'renew_soon';
    return { id: s.id, title: s.title, reciter_id: s.reciter_id, license_status: s.license_status, contact: s.rights_contact,
      platforms: s.rights_platforms, waitingDays, expiresInDays, publishable: s.rights.publishable, action };
  });
}
