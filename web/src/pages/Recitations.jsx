import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { post, put } from '../api.js';
import { Async, Badge, Button, Card, Empty, Field, KV, Notice, PageHeader, useAction, useApi, dt } from '../ui.jsx';
import { RightsForm } from '../components.jsx';
import TapSync from './TapSync.jsx';
import { AyahMarks, UploadRecording } from './AyahMarks.jsx';

const STYLES = ['', 'murattal', 'mujawwad', 'melodic', 'emotional'];

export default function Recitations() {
  const { id } = useParams();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [style, setStyle] = useState('');
  const list = useApi(`/api/reciters?q=${encodeURIComponent(q)}&style=${style}`);
  if (id) return <ReciterDetail id={id} onBack={() => nav('/recitations')} />;
  return (
    <>
      <PageHeader title="Quran Recitations" subtitle="Famous reciters, their available recordings, and the documented rights for each." />
      <Card>
        <div className="row gap wrap">
          <input className="grow" style={{ minWidth: 200 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search reciter or country" aria-label="Search reciters" />
          <div className="chips">{STYLES.map((s) => <button key={s} className={`chip ${style === s ? 'on' : ''}`} onClick={() => setStyle(s)}>{s || 'All styles'}</button>)}</div>
        </div>
      </Card>
      <div style={{ height: 14 }} />
      <Async q={list} empty={<Empty title="No reciters match" />}>
        {(rows) => (
          <div className="grid g3">
            {rows.map((r) => (
              <Link key={r.id} to={`/recitations/${r.id}`} className="card" style={{ color: 'inherit', textDecoration: 'none' }}>
                <div className="row between gap">
                  <div className="grow">
                    <h2 style={{ fontFamily: 'var(--serif)', fontSize: 21, fontWeight: 500 }}>{r.name}</h2>
                    <p className="muted small">{r.country} · {r.styles.join(', ')}</p>
                  </div>
                  <p dir="rtl" lang="ar" style={{ fontFamily: 'Amiri, serif', fontSize: 20, color: 'var(--gold2)', margin: 0 }}>{r.name_ar}</p>
                </div>
                <div className="row gap wrap" style={{ marginTop: 10 }}>
                  {r.sources.length ? r.sources.map((s) => <Badge key={s.id} status={s.license_status}>{`${s.style || s.kind} · ${s.license_status}`}</Badge>) : <Badge tone="red">no authorized source</Badge>}
                </div>
              </Link>
            ))}
          </div>
        )}
      </Async>
    </>
  );
}

function ReciterDetail({ id, onBack }) {
  const q = useApi(`/api/reciters/${id}`);
  const [sync, setSync] = useState(null);
  const [marking, setMarking] = useState(null);
  const [links, setLinks] = useState('');
  const [run, busy] = useAction();
  return (
    <Async q={q}>
      {(r) => (
        <>
          <PageHeader title={r.name} subtitle={`${r.country} · ${r.styles.join(', ')}`} actions={<Button kind="ghost" onClick={onBack}>← All reciters</Button>} />
          <div className="split">
            <div className="stack">
              {r.sources.length === 0 && (
                <Notice tone="gold" title="No recording available.">There is no per-ayah recording of {r.name} in a source this studio can use. To feature this reciter, obtain an authorized recording (written permission from the rights holder), upload it here and record the permission as evidence. The studio never clones or imitates a reciter's voice.</Notice>
              )}
              {r.sources.map((s) => (
                <Card key={s.id} title={s.title} subtitle={s.url} actions={<Badge status={s.license_status}>{s.license_status}</Badge>}>
                  <KV items={[['Provider', s.provider], ['Edit / repost / commercial', `${s.edit_allowed} / ${s.repost_allowed} / ${s.commercial_allowed}`], ['Evidence', s.rights_evidence], ['Verified', s.rights_verified_by && `${s.rights_verified_by} · ${dt(s.rights_verified_at)}`], ['Notes', s.notes]]} />
                  {s.rights.problems.length > 0 && <Notice tone="gold" title="Publishing blocked:">{s.rights.problems.join(' ')}</Notice>}
                  <details style={{ marginTop: 10 }}><summary className="small">Record permission / rights evidence</summary><div style={{ marginTop: 12 }}><RightsForm source={s} onSaved={q.reload} /></div></details>
                  {s.provider === 'everyayah' && <div className="row gap" style={{ marginTop: 12 }}><Button onClick={() => setSync(s)}>Word timing (tap-sync)</Button></div>}
                  {s.provider === 'upload' && <div className="row gap" style={{ marginTop: 12 }}><Button onClick={() => setMarking(s)}>Mark ayahs</Button></div>}
                  {s.provider === 'mp3quran' && <WordAlignImport source={s} />}
                </Card>
              ))}
            </div>
            <div className="stack">
              <UploadRecording reciter={r} onSaved={(s) => { q.reload(); setMarking(s); }} />
              <Card title="About">
                <p className="small">{r.bio}</p>
                <p className="small muted">Official links are only listed when you add them — the studio does not guess them.</p>
                {r.official_links.map((l) => <p key={l.url} className="small"><a href={l.url} target="_blank" rel="noreferrer">{l.label || l.url}</a></p>)}
                <div className="row gap" style={{ marginTop: 8 }}>
                  <input value={links} onChange={(e) => setLinks(e.target.value)} placeholder="https://official-site" aria-label="Official link" />
                  <Button busy={busy} disabled={!/^https:\/\//.test(links)} onClick={async () => { if (await run(() => put(`/api/reciters/${id}/links`, { links: [...r.official_links, { url: links }] }), 'Link saved')) { setLinks(''); q.reload(); } }}>Add</Button>
                </div>
              </Card>
            </div>
          </div>
          {marking && <AyahMarks source={marking} onClose={() => setMarking(null)} />}
          {sync && <TapSync source={sync} onClose={() => setSync(null)} />}
        </>
      )}
    </Async>
  );
}

/** Import the CC BY quran-word-align timings for one surah of an mp3quran.net recording. Ayahs whose words do
 *  not match the Tanzil text word for word, or that the reciter reads with a repeat, stay verse-level. */
function WordAlignImport({ source }) {
  const [surah, setSurah] = useState('');
  const [result, setResult] = useState(null);
  const [run, busy] = useAction();
  const go = async () => setResult(await run(() => post(`/api/sources/${encodeURIComponent(source.id)}/timings/quran-word-align`, { surah: Number(surah) }),
    (x) => `Surah ${x.surah}: ${x.accepted} ayahs word-timed${x.rejected.length ? `, ${x.rejected.length} left verse-level` : ''}`));
  return (
    <div className="row gap" style={{ marginTop: 12, alignItems: 'flex-end' }}>
      <Field label="Surah number"><input inputMode="numeric" value={surah} onChange={(e) => setSurah(e.target.value.replace(/\D/g, ''))} style={{ width: 90 }} /></Field>
      <Button onClick={go} busy={busy} disabled={!(Number(surah) >= 1 && Number(surah) <= 114)}>Import word timings (CC BY)</Button>
      {result?.rejected?.length > 0 && <span className="small">{result.rejected.map((r) => `${r.ayah}: ${r.reason}`).join(' · ')}</span>}
    </div>
  );
}
