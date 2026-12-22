import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { get, post, put } from './api.js';
import { Arabic, Badge, Button, Field, Notice, Select, useAction, useApi, Progress, Loading } from './ui.jsx';

/** 9:16 tile for a project; links to the review page. */
export function ReelTile({ p, to }) {
  const r = p.render;
  return (
    <Link className="reel" to={to || `/review/${p.id}`}>
      <div className="poster">
        {r?.posterUrl ? <img src={r.posterUrl} alt="" loading="lazy" /> : <div className="video-ph" style={{ border: 0, borderRadius: 0, height: '100%' }}><span className="small">{p.status === 'rendering' ? 'Rendering…' : 'No render'}</span></div>}
        <Badge status={p.status}>{p.status}</Badge>
      </div>
      <div className="meta">
        <div className="truncate">{p.title}</div>
        <div className="muted small truncate">{p.format} · {p.template}</div>
        {p.status === 'rendering' && r && <Progress value={r.progress} />}
      </div>
    </Link>
  );
}

/** Pick a surah + ayah range; shows the verified text and structural advice. */
export function PassagePicker({ value, onChange, translation = 'en.sahih', compact }) {
  const surahs = useApi('/api/quran/surahs');
  const s = surahs.data?.find((x) => x.number === Number(value.surah));
  const max = s?.ayah_count || 286;
  const preview = useApi(value.surah && value.from ? `/api/quran/passage?surah=${value.surah}&from=${value.from}&to=${value.to || value.from}&translation=${translation}` : null, []);
  const set = (k, v) => {
    const next = { ...value, [k]: Number(v) };
    if (k === 'surah') { next.from = 1; next.to = 1; }
    if (k === 'from' && next.to < next.from) next.to = next.from;
    if (k === 'to' && next.to < next.from) next.from = next.to;
    onChange(next);
  };
  const range = (n) => Array.from({ length: n }, (_, i) => ({ value: i + 1, label: String(i + 1) }));
  return (
    <div className="stack">
      <div className="form cols">
        <Field label="Surah" wide>
          <Select value={value.surah} onChange={(v) => set('surah', v)} options={(surahs.data || [{ number: value.surah, name_en: '…' }]).map((x) => ({ value: x.number, label: `${x.number}. ${x.name_en}${x.name_translation ? ` — ${x.name_translation}` : ''}` }))} />
        </Field>
        <Field label="From ayah"><Select value={value.from} onChange={(v) => set('from', v)} options={range(max)} /></Field>
        <Field label="To ayah"><Select value={value.to} onChange={(v) => set('to', v)} options={range(max)} /></Field>
      </div>
      {preview.loading && <Loading label="Loading verified text…" />}
      {preview.error && <Notice tone="red">{preview.error.message}</Notice>}
      {preview.data && (
        <div className="card" style={{ background: 'var(--bg)' }}>
          {preview.data.ayahs.slice(0, compact ? 2 : 6).map((a) => (
            <div key={a.key} style={{ marginBottom: 10 }}>
              <Arabic size={compact ? 22 : 26}>{a.text} {a.ayahNumberAr}</Arabic>
              <p className="translation" style={{ fontSize: compact ? 16 : 18 }}>{a.translation}</p>
              <span className="ref">{preview.data.surah.name_en} · {a.key}</span>
            </div>
          ))}
          {preview.data.ayahs.length > (compact ? 2 : 6) && <p className="muted small">+ {preview.data.ayahs.length - (compact ? 2 : 6)} more ayahs</p>}
          {preview.data.advice.map((n, i) => <Notice key={i} tone={n.level === 'ok' ? 'green' : n.level === 'info' ? 'blue' : 'gold'}>{n.text}</Notice>)}
          <p className="faint tiny">Text: Tanzil Uthmani, cross-verified against an independent copy. Translation: {translation === 'en.yusufali' ? 'Abdullah Yusuf Ali' : 'Saheeh International'}.</p>
        </div>
      )}
    </div>
  );
}

/** Generates ≥10 scored hooks for a passage and lets the owner pick one. */
export function HookPicker({ topic, passage, value, onChange, onSet }) {
  const [res, setRes] = useState(null);
  const [run, busy] = useAction();
  const gen = async () => {
    const r = await run(() => post('/api/hooks/generate', { topic, surah: passage.surah, from: passage.from, to: passage.to }));
    if (r) {
      setRes(r);
      onSet?.(r.setId);
      if (r.selected) onChange({ text: r.selected.text, approach: r.selected.approach });
    }
  };
  return (
    <div className="stack">
      <div className="row gap wrap">
        <Button onClick={gen} busy={busy}>{res ? 'Regenerate hooks' : 'Generate 10+ hooks'}</Button>
        {res && <span className="muted small">{res.candidates.length} candidates · {res.provider} · {res.calibrated ? 'calibrated with your analytics' : 'heuristic scores'}</span>}
      </div>
      <Field label="Opening hook (original writing — never shown as Quran or hadith)">
        <textarea rows={2} value={value?.text || ''} onChange={(e) => onChange({ ...(value || {}), text: e.target.value, approach: value?.approach || 'custom' })} placeholder="e.g. When the weight feels too heavy, listen to this." />
      </Field>
      {res && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Score</th><th>Hook</th><th>Approach</th><th className="hide-sm">Cur · Emo · Cla · Rel · Ret</th><th /></tr></thead>
            <tbody>
              {res.candidates.map((c, i) => (
                <tr key={i} style={c.status === 'blocked' ? { opacity: 0.5 } : null}>
                  <td><span className="score">{c.total.toFixed(1)}</span></td>
                  <td>{c.text}{c.issues?.length ? <div className="small" style={{ color: 'var(--amber)' }}>{c.issues.map((x) => x.text).join(' ')}</div> : null}</td>
                  <td><Badge tone="blue">{c.approach}</Badge></td>
                  <td className="muted small mono">{['curiosity', 'emotion', 'clarity', 'relevance', 'retention'].map((k) => c.scores?.[k]?.toFixed?.(1) ?? '–').join(' · ')}</td>
                  <td>{c.status !== 'blocked' && <Button className="btn-sm" kind={value?.text === c.text ? 'primary' : 'secondary'} onClick={() => onChange({ text: c.text, approach: c.approach })}>{value?.text === c.text ? 'Selected' : 'Use'}</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="faint tiny">{res.note}</p>
        </div>
      )}
    </div>
  );
}

/** Recitation source selector (renderable per-ayah sources), showing rights status. */
export function SourceSelect({ value, onChange }) {
  const q = useApi('/api/sources?kind=collection');
  const opts = (q.data || []).filter((s) => ['everyayah', 'mp3quran', 'upload'].includes(s.provider));
  useEffect(() => {
    if (!value && opts.length) onChange(opts.find((s) => s.id === 'everyayah:Alafasy_128kbps')?.id || opts[0].id);
  }, [opts.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = opts.find((s) => s.id === value);
  return (
    <Field label="Recitation (authorized source required to publish)">
      <Select value={value} onChange={onChange} options={opts.map((s) => ({ value: s.id, label: `${s.title}${s.rights.publishable ? ' ✓' : ''}` }))} />
      {cur && <span className="field-hint">Rights: <Badge status={cur.license_status}>{cur.license_status}</Badge> {cur.rights.publishable ? 'Cleared for publishing.' : 'You can render and review, but publishing stays blocked until permission is documented (Quran Recitations → rights).'}</span>}
    </Field>
  );
}

export function StyleSelect({ value, onChange }) {
  const q = useApi('/api/styles');
  return (
    <Field label="Cinematic visual">
      <Select value={value} onChange={onChange} options={(q.data || []).map((s) => ({ value: s.id, label: `${s.name}${s.ready ? '' : s.kind === 'video' ? ' (needs licensed footage)' : ' (not downloaded)'}`, disabled: !s.ready }))} />
    </Field>
  );
}

export const TOPICS = [
  ['patience', 'Patience'], ['tawakkul', 'Trusting Allah'], ['forgiveness', 'Forgiveness'], ['gratitude', 'Gratitude'], ['dua', 'Dua'], ['hope', 'Hope'], ['remembrance', 'Remembrance'],
].map(([value, label]) => ({ value, label }));

/** Rights evidence editor for a source. Evidence is mandatory for granting statuses; a grant can be scoped
 *  to platforms and an end date, and the publish gate enforces both. */
const RIGHTS_PLATFORMS = ['youtube', 'instagram', 'tiktok', 'facebook'];
export function RightsForm({ source, onSaved }) {
  const [f, setF] = useState({ license_status: source.license_status, edit_allowed: source.edit_allowed, repost_allowed: source.repost_allowed, commercial_allowed: source.commercial_allowed,
    rights_evidence: source.rights_evidence || '', rights_contact: source.rights_contact || '', rights_expires_at: (source.rights_expires_at || '').slice(0, 10), rights_platforms: source.rights_platforms ?? null });
  const [draft, setDraft] = useState(null);
  const [run, busy] = useAction();
  const yn = ['unknown', 'yes', 'no'];
  const save = async () => { const r = await run(() => put(`/api/sources/${encodeURIComponent(source.id)}/rights`, f), 'Rights updated'); if (r) onSaved?.(r); };
  const makeDraft = async () => setDraft(await run(() => post(`/api/sources/${encodeURIComponent(source.id)}/permission-request`,
    { platforms: f.rights_platforms ?? RIGHTS_PLATFORMS, commercial: f.commercial_allowed === 'yes' })));
  const togglePlatform = (p) => {
    const cur = f.rights_platforms ?? RIGHTS_PLATFORMS;
    const next = cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p];
    setF({ ...f, rights_platforms: next.length === RIGHTS_PLATFORMS.length ? null : next });
  };
  return (
    <div className="form cols">
      <Field label="License status" wide>
        <Select value={f.license_status} onChange={(v) => setF({ ...f, license_status: v })} options={['unverified', 'permission_requested', 'permission_documented', 'licensed', 'public_domain', 'owner_original', 'rejected'].map((x) => ({ value: x, label: x.replace(/_/g, ' ') }))} />
      </Field>
      <Field label="Editing allowed"><Select value={f.edit_allowed} onChange={(v) => setF({ ...f, edit_allowed: v })} options={yn} /></Field>
      <Field label="Reposting allowed"><Select value={f.repost_allowed} onChange={(v) => setF({ ...f, repost_allowed: v })} options={yn} /></Field>
      <Field label="Commercial use allowed"><Select value={f.commercial_allowed} onChange={(v) => setF({ ...f, commercial_allowed: v })} options={yn} /></Field>
      <Field label="Platforms covered" hint="Publishing to an unticked platform is blocked." wide>
        <div className="row">{RIGHTS_PLATFORMS.map((p) => (
          <label key={p}><input type="checkbox" checked={(f.rights_platforms ?? RIGHTS_PLATFORMS).includes(p)} onChange={() => togglePlatform(p)} /> {p}</label>))}
        </div>
      </Field>
      <Field label="Permission ends" hint="Leave empty if open-ended."><input type="date" value={f.rights_expires_at} onChange={(e) => setF({ ...f, rights_expires_at: e.target.value })} /></Field>
      <Field label="Rights holder contact"><input value={f.rights_contact} onChange={(e) => setF({ ...f, rights_contact: e.target.value })} placeholder="who you asked, and how" /></Field>
      <Field label="Evidence (required to grant)" hint="e.g. written permission (date, from whom), license URL, contract reference." wide>
        <textarea value={f.rights_evidence} onChange={(e) => setF({ ...f, rights_evidence: e.target.value })} />
      </Field>
      <div className="wide row">
        <Button kind="primary" onClick={save} busy={busy}>Save rights</Button>
        <Button onClick={makeDraft} busy={busy}>Draft permission request</Button>
      </div>
      {draft && (
        <Field label={draft.subject} hint="Copy, fill in your name, send it to the rights holder, then set the status to “permission requested”." wide>
          <textarea readOnly rows={14} value={draft.body} onFocus={(e) => e.target.select()} />
        </Field>
      )}
    </div>
  );
}

export function useProjects(query = '') {
  return useApi(`/api/projects${query}`);
}

export function ProjectSelect({ value, onChange, filter = () => true, label = 'Project' }) {
  const q = useApi('/api/projects?limit=200');
  const items = useMemo(() => (q.data || []).filter(filter), [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Field label={label}>
      <Select value={value} onChange={onChange} options={[{ value: '', label: items.length ? 'Choose…' : 'No projects yet' }, ...items.map((p) => ({ value: p.id, label: `${p.title} · ${p.status}` }))]} />
    </Field>
  );
}

export { get };
