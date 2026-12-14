import React, { useState } from 'react';
import { post } from '../api.js';
import { Arabic, Async, Badge, Button, Card, Empty, Field, Notice, PageHeader, Select, Sheet, KV, dt, useAction, useApi } from '../ui.jsx';
import { RightsForm } from '../components.jsx';

const BLANK = { kind: 'video', url: '', title: '', reciter_id: '', surah: '', ayah_from: '', ayah_to: '', style: '', start: '', end: '', notes: '' };

export default function Discovery() {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const results = useApi(term ? `/api/quran/search?q=${encodeURIComponent(term)}` : null, []);
  const sources = useApi('/api/sources');
  const reciters = useApi('/api/reciters');
  const [f, setF] = useState(BLANK);
  const [open, setOpen] = useState(null);
  const [run, busy] = useAction();
  const add = async () => {
    const body = { kind: f.kind, url: f.url || undefined, title: f.title || undefined, reciter_id: f.reciter_id || undefined, style: f.style || undefined, notes: f.notes || undefined,
      surah: f.surah ? Number(f.surah) : undefined, ayah_from: f.ayah_from ? Number(f.ayah_from) : undefined, ayah_to: f.ayah_to ? Number(f.ayah_to) : undefined,
      tags: f.start || f.end ? [`clip ${f.start || '0:00'}–${f.end || 'end'}`] : [] };
    const r = await run(() => post('/api/sources', body), 'Source recorded — rights are “unverified” until you add evidence');
    if (r) { setF(BLANK); sources.reload(); setOpen(r); }
  };
  const sourceRows = (sources.data || []).filter((s) => s.provider !== 'everyayah');
  return (
    <>
      <PageHeader title="Content Discovery" subtitle="Search the verified Quran, and log candidate recordings with their rights. A public link is never treated as permission." />
      <div className="split">
        <div className="stack">
          <Card title="Search the Quran" subtitle="Reference (94:5), English words, or Arabic (diacritics optional).">
            <form className="row gap" onSubmit={(e) => { e.preventDefault(); setTerm(q.trim()); }}>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. 94:5 · patience · يسرا" aria-label="Search" />
              <Button kind="primary" type="submit">Search</Button>
            </form>
            {term && <Async q={results} empty={<Empty title="No matches">Try fewer words or a reference.</Empty>}>
              {(rows) => <ul className="list">{rows.map((a) => (
                <li key={a.key} style={{ display: 'block' }}>
                  <Arabic size={24}>{a.text} {a.ayahNumberAr}</Arabic>
                  <p className="translation" style={{ fontSize: 17 }}>{a.translation}</p>
                  <span className="ref">{a.key}</span>
                </li>))}</ul>}
            </Async>}
          </Card>
          <Card title="Discovered recordings" subtitle="URL, reciter, surah, ayahs, timestamps, license and permissions for each.">
            <Async q={sources} empty={null}>
              {() => sourceRows.length ? (
                <div className="table-wrap"><table>
                  <thead><tr><th>Source</th><th>Reciter</th><th>Passage</th><th>License</th><th>Edit / Repost</th></tr></thead>
                  <tbody>{sourceRows.map((s) => (
                    <tr key={s.id} onClick={() => setOpen(s)} style={{ cursor: 'pointer' }}>
                      <td><div className="truncate" style={{ maxWidth: 220 }}>{s.title || s.url}</div><div className="faint tiny">{s.kind} · {dt(s.created_at)}</div></td>
                      <td>{reciters.data?.find((r) => r.id === s.reciter_id)?.name || '—'}</td>
                      <td>{s.surah ? `${s.surah}:${s.ayah_from ?? ''}${s.ayah_to ? '–' + s.ayah_to : ''}` : '—'}</td>
                      <td><Badge status={s.license_status}>{s.license_status}</Badge></td>
                      <td className="small">{s.edit_allowed} / {s.repost_allowed}</td>
                    </tr>))}</tbody>
                </table></div>
              ) : <Empty title="Nothing logged yet">Add a recording you found so its rights can be tracked before any use.</Empty>}
            </Async>
          </Card>
        </div>
        <Card title="Log a recording" tone="gold">
          <Notice tone="gold">A public YouTube/TikTok link does <strong>not</strong> grant permission to download, edit or repost. This studio never downloads from those platforms — it records the link and rights so you can request permission.</Notice>
          <div className="form">
            <Field label="Type"><Select value={f.kind} onChange={(v) => setF({ ...f, kind: v })} options={[{ value: 'video', label: 'Video (YouTube etc.)' }, { value: 'audio', label: 'Audio recording' }, { value: 'collection', label: 'Collection / archive' }]} /></Field>
            <Field label="URL"><input type="url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://" /></Field>
            <Field label="Title"><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field label="Reciter"><Select value={f.reciter_id} onChange={(v) => setF({ ...f, reciter_id: v })} options={[{ value: '', label: 'Unknown / other' }, ...(reciters.data || []).map((r) => ({ value: r.id, label: r.name }))]} /></Field>
            <div className="row gap">
              <Field label="Surah"><input inputMode="numeric" value={f.surah} onChange={(e) => setF({ ...f, surah: e.target.value })} /></Field>
              <Field label="From"><input inputMode="numeric" value={f.ayah_from} onChange={(e) => setF({ ...f, ayah_from: e.target.value })} /></Field>
              <Field label="To"><input inputMode="numeric" value={f.ayah_to} onChange={(e) => setF({ ...f, ayah_to: e.target.value })} /></Field>
            </div>
            <div className="row gap">
              <Field label="Clip start"><input value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} placeholder="0:12" /></Field>
              <Field label="Clip end"><input value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} placeholder="0:58" /></Field>
            </div>
            <Field label="Recitation style"><Select value={f.style} onChange={(v) => setF({ ...f, style: v })} options={['', 'murattal', 'mujawwad', 'melodic', 'emotional', 'taraweeh', 'live']} /></Field>
            <Field label="Notes"><textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
            <Button kind="primary" onClick={add} busy={busy} disabled={!f.url && !f.title}>Record source</Button>
            <p className="faint tiny">Ayah references for a discovered recording are marked unverified until you confirm them by listening.</p>
          </div>
        </Card>
      </div>
      <Sheet open={!!open} onClose={() => setOpen(null)} title="Source rights">
        {open && (
          <div className="stack">
            <KV items={[['Title', open.title], ['URL', open.url ? <a href={open.url} target="_blank" rel="noreferrer">{open.url}</a> : null], ['Kind', open.kind], ['Notes', open.notes], ['Verified by', open.rights_verified_by && `${open.rights_verified_by} · ${dt(open.rights_verified_at)}`]]} />
            {open.rights.problems.length > 0 && <Notice tone="gold">{open.rights.problems.join(' ')}</Notice>}
            <RightsForm source={open} onSaved={(s) => { setOpen(s); sources.reload(); }} />
          </div>
        )}
      </Sheet>
    </>
  );
}
