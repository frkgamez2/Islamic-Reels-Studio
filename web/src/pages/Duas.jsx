import React, { useState } from 'react';
import { put } from '../api.js';
import { Arabic, Async, Badge, Button, Card, Field, Notice, PageHeader, Select, Tabs, useAction, useApi } from '../ui.jsx';
import { ProjectBuilder } from './Creator.jsx';

export default function Duas() {
  const [tab, setTab] = useState('quranic');
  const themes = useApi('/api/themes');
  const [pick, setPick] = useState(null);
  return (
    <>
      <PageHeader title="Duas & Adhkar" subtitle="Quranic duas are verified by reference. Adhkar from the imported library are unverified until you review their source and grading." />
      <Tabs tabs={[{ id: 'quranic', label: 'Quranic duas' }, { id: 'adhkar', label: 'Adhkar library (review)' }]} value={tab} onChange={setTab} />
      {tab === 'quranic' ? (
        <Async q={themes}>{(t) => (
          <div className="stack">
            <div className="chips">
              {t.duas.map((d) => <button key={d.ref} className={`chip ${pick?.ref === d.ref ? 'on' : ''}`} onClick={() => setPick(d)}>{d.title} · {d.ref}</button>)}
            </div>
            {pick ? <ProjectBuilder key={pick.ref} formats={['daily-dua', 'recitation-hook', 'recitation-arabic-english']} defaultTitle={() => `Daily Dua — ${pick.title}`}
              initial={{ format: 'daily-dua', topic: 'dua', style: 'desert-dawn', quran: (() => { const [s, r] = pick.ref.split(':'); const [a, b] = r.split('-'); return { surah: +s, from: +a, to: +(b || a) }; })() }} />
              : <Notice tone="blue">Choose a Quranic dua above to build a Daily Dua video (Arabic · transliteration · meaning).</Notice>}
          </div>
        )}</Async>
      ) : <Adhkar />}
    </>
  );
}

function Adhkar() {
  const [q, setQ] = useState('');
  const list = useApi(`/api/adhkar?q=${encodeURIComponent(q)}&limit=60`);
  return (
    <div className="stack">
      <Notice tone="gold" title="Unverified import.">These adhkar come from an open dataset (CC BY 4.0) with machine transliteration and incomplete references. Each one stays blocked from videos until you record the hadith collection, number, grading and the source you checked.</Notice>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search adhkar" aria-label="Search adhkar" />
      <Async q={list}>{(rows) => rows.map((d) => <ReviewItem key={d.id} item={d} keyId={`adhkar:${d.id}`} onSaved={list.reload} />)}</Async>
    </div>
  );
}

export function ReviewItem({ item, keyId, onSaved }) {
  const r = item.review;
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ status: r?.status || 'verified', collection: r?.collection || '', number: r?.number || '', grade: r?.grade || '', source: r?.source || '', notes: r?.notes || '' });
  const [run, busy] = useAction();
  return (
    <Card title={item.section || item.collection} subtitle={[item.collection, item.reference || (item.number && `#${item.number}`)].filter(Boolean).join(' · ')} actions={<Badge status={r?.status || 'unverified'}>{r?.status || 'unverified'}</Badge>}>
      {item.arabic && <Arabic size={22}>{item.arabic}</Arabic>}
      <p className="small" style={{ whiteSpace: 'pre-line' }}>{(item.english || '').slice(0, 900)}</p>
      {item.narrator && <p className="muted small">{item.narrator.slice(0, 200)}</p>}
      {(item.grade || item.source_text) && <p className="muted small">Dataset says: {[item.grade && `grading ${item.grade}`, item.source_text].filter(Boolean).join(" · ")} (unverified)</p>}
      {r?.status === 'verified' && <p className="small" style={{ color: 'var(--green)' }}>Verified: {r.collection} {r.number} · {r.grade} · checked in {r.source}</p>}
      <Button className="btn-sm" onClick={() => setOpen(!open)}>{open ? 'Close review' : 'Review source & grading'}</Button>
      {open && (
        <div className="form cols" style={{ marginTop: 12 }}>
          <Field label="Decision"><Select value={f.status} onChange={(v) => setF({ ...f, status: v })} options={['verified', 'rejected', 'unverified']} /></Field>
          <Field label="Collection"><input value={f.collection} onChange={(e) => setF({ ...f, collection: e.target.value })} placeholder="e.g. Sahih Muslim" /></Field>
          <Field label="Number / reference"><input value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} /></Field>
          <Field label="Grading"><input value={f.grade} onChange={(e) => setF({ ...f, grade: e.target.value })} placeholder="e.g. Sahih" /></Field>
          <Field label="Source you checked" wide><input value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} placeholder="Printed edition / sunnah.com link / scholar" /></Field>
          <Field label="Notes" wide><textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
          <div className="wide"><Button kind="primary" busy={busy} onClick={async () => { if (await run(() => put(`/api/reviews/religious/${encodeURIComponent(keyId)}`, f), 'Review saved')) { setOpen(false); onSaved(); } }}>Save review</Button></div>
        </div>
      )}
    </Card>
  );
}
