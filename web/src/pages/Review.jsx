import React, { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { get, post } from '../api.js';
import { Async, Badge, Button, Card, Empty, Field, KV, Notice, PageHeader, Progress, QcReport, Select, Tabs, Video, dt, useAction, useApi, usePoll } from '../ui.jsx';
import { ReelTile } from '../components.jsx';

const FILTERS = [
  { id: 'in_review', label: 'Awaiting review' }, { id: 'qc_failed', label: 'QC failed' }, { id: 'rendering', label: 'Rendering' },
  { id: 'approved', label: 'Approved' }, { id: 'rejected', label: 'Rejected' }, { id: 'all', label: 'All' },
];

export default function Review({ onChange }) {
  const { id } = useParams();
  const [f, setF] = useState('in_review');
  const list = useApi(`/api/projects?limit=200${f !== 'all' ? `&status=${f}` : ''}`);
  if (id) return <ReviewDetail id={id} onChange={onChange} />;
  return (
    <>
      <PageHeader title="Review Queue" subtitle="Watch each video, read its QC report and approve or reject. Nothing is published without your approval." />
      <Tabs tabs={FILTERS} value={f} onChange={setF} />
      <Async q={list} empty={<Empty title="Nothing here">{f === 'in_review' ? 'New renders appear here after QC.' : 'No projects with this status.'}</Empty>}>
        {(rows) => <div className="reel-grid">{rows.map((p) => <ReelTile key={p.id} p={p} />)}</div>}
      </Async>
    </>
  );
}

function ReviewDetail({ id, onChange }) {
  const nav = useNavigate();
  const q = useApi(`/api/projects/${id}`);
  const p = q.data;
  const rendering = p && (p.status === 'rendering' || ['queued', 'running'].includes(p.render?.status));
  const poll = useCallback(() => q.reload(), [q.reload]); // eslint-disable-line react-hooks/exhaustive-deps
  usePoll(poll, 3000, rendering);
  const [notes, setNotes] = useState('');
  const [tab, setTab] = useState('qc');
  const [run, busy] = useAction();
  const decide = async (decision) => {
    const r = await run(() => post(`/api/projects/${id}/review`, { decision, notes }), decision === 'approve' ? 'Approved' : decision === 'reject' ? 'Rejected' : 'Sent back for changes');
    if (r) { setNotes(''); q.reload(); onChange?.(); }
  };
  return (
    <Async q={q}>
      {() => (
        <>
          <PageHeader title={p.title} subtitle={`${p.format} · ${p.template} · ${p.spec.story ? `${p.spec.story.blocks.length} parts` : `${p.spec.quran.surah}:${p.spec.quran.from}${p.spec.quran.to > p.spec.quran.from ? '–' + p.spec.quran.to : ''}`}`}
            actions={<><Badge status={p.status}>{p.status}</Badge><Button kind="ghost" onClick={() => nav('/review')}>← Queue</Button></>} />
          <div className="split">
            <div className="stack">
              <div className="video-col">
                <Video src={p.render?.status === 'done' ? p.render.videoUrl : null} poster={p.render?.posterUrl} />
              </div>
              {rendering && <Card><p className="small">Rendering… {Math.round((p.render?.progress || 0) * 100)}%</p><Progress value={p.render?.progress} /></Card>}
              {p.render?.status === 'failed' && <Notice tone="red" title="Render failed:">{p.render.error}</Notice>}
              {p.render?.stripUrl && p.render.status === 'done' && <img className="strip" src={p.render.stripUrl} alt="Six frames sampled across the video" />}
              {p.render?.subtitlesUrl && p.render.status === 'done' && <p className="small"><a href={p.render.subtitlesUrl} download>Download subtitles (.srt)</a></p>}
              <Tabs tabs={[{ id: 'qc', label: 'QC report' }, { id: 'hooks', label: `Hooks (${p.hooks.length})` }, { id: 'posts', label: 'Platform posts' }, { id: 'history', label: 'History' }]} value={tab} onChange={setTab} />
              {tab === 'qc' && <Card><QcReport qc={p.render?.qc} /></Card>}
              {tab === 'hooks' && <Card>{p.hooks.length ? <ul className="list">{p.hooks.map((h) => <li key={h.id}><span className="score">{h.total.toFixed(1)}</span><span className="grow">{h.text} <span className="muted small">· {h.approach}</span></span>{h.selected ? <Badge tone="green">selected</Badge> : null}</li>)}</ul> : <p className="muted">No hook set for this project.</p>}</Card>}
              {tab === 'posts' && <Card subtitle="Each platform gets its own title, caption and hashtags.">{p.variants ? Object.entries(p.variants).map(([pl, v]) => (
                <div key={pl} style={{ marginBottom: 14 }}><Badge tone="blue">{pl}</Badge><p className="small"><strong>{v.title}</strong></p><p className="small" style={{ whiteSpace: 'pre-line' }}>{v.caption}</p><p className="small muted">{v.hashtags.join(' ')}</p></div>
              )) : null}</Card>}
              {tab === 'history' && <Card>{p.reviews.length ? <ul className="list">{p.reviews.map((r) => <li key={r.id}><Badge status={r.decision === 'approve' ? 'approved' : r.decision === 'reject' ? 'rejected' : 'draft'}>{r.decision}</Badge><span className="grow small">{r.notes || '—'}</span><span className="muted tiny">{dt(r.created_at)}</span></li>)}</ul> : <p className="muted">No decisions yet.</p>}</Card>}
            </div>
            <div className="stack">
              <Card title="Decision" tone={p.render?.qc?.publishBlocked ? 'red' : 'gold'}>
                {p.render?.qc?.publishBlocked && <Notice tone="red" title="Approval blocked by QC.">{p.render.qc.blockers.join(' ')}</Notice>}
                <Field label="Notes"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional notes for the record" /></Field>
                <div className="row gap wrap" style={{ marginTop: 10 }}>
                  <Button kind="success" onClick={() => decide('approve')} busy={busy} disabled={!p.render || p.render.status !== 'done' || p.render.qc?.publishBlocked}>Approve</Button>
                  <Button onClick={() => decide('request_changes')} busy={busy} disabled={!p.render || p.render.status !== 'done'}>Request changes</Button>
                  <Button kind="danger" onClick={() => decide('reject')} busy={busy} disabled={!p.render || p.render.status !== 'done'}>Reject</Button>
                </div>
                <div className="row gap wrap" style={{ marginTop: 10 }}>
                  <Link className="btn btn-sm" to={p.spec.story ? `/stories?project=${p.id}` : `/editor/${p.id}`}>Edit</Link>
                  <Button className="btn-sm" busy={busy} disabled={!p.render?.output_path} onClick={async () => { if (await run(() => post(`/api/projects/${id}/qc`), 'QC re-run')) q.reload(); }}>Re-run QC</Button>
                  <Button className="btn-sm" busy={busy} disabled={rendering} onClick={async () => { if (await run(() => post(`/api/projects/${id}/render`), 'Re-render queued')) q.reload(); }}>Re-render</Button>
                </div>
              </Card>
              <Schedule p={p} onDone={q.reload} />
              <Card title="Attribution & sources">
                <KV items={[
                  ['Reciter', p.render?.qc?.attribution?.reciter], ['Recording source', p.render?.qc?.attribution?.source],
                  ['Translation', p.spec.translation === 'en.yusufali' ? 'Abdullah Yusuf Ali' : 'Saheeh International'],
                  ['Visual', p.render?.qc?.style?.name || p.template], ['Word-level sync', p.render?.qc?.sync ? (p.render.qc.sync.wordLevel ? 'verified timing' : 'verse-level only') : null],
                  ['Production', p.render?.qc?.production && `${p.render.qc.production.durationS?.toFixed(1)}s · recitation at ${p.render.qc.production.firstRecitationS?.toFixed?.(1) ?? '—'}s`],
                ]} />
              </Card>
            </div>
          </div>
        </>
      )}
    </Async>
  );
}

function Schedule({ p, onDone }) {
  const accounts = useApi('/api/social/accounts');
  const [platform, setPlatform] = useState('youtube');
  const [when, setWhen] = useState('');
  const [run, busy] = useAction();
  const acct = accounts.data?.find((a) => a.id === platform);
  const allowed = p.gate.allowed;
  const submit = async () => {
    const r = await run(() => post('/api/publications', { projectId: p.id, platform, scheduledAt: when ? new Date(when).toISOString() : undefined }), 'Scheduled');
    if (r) onDone();
  };
  return (
    <Card title="Publish / schedule" subtitle="Only after approval, passing QC and documented rights.">
      {!allowed && <Notice tone="gold" title="Not publishable yet:">{p.gate.reasons.join(' ')}</Notice>}
      <div className="form">
        <Field label="Platform"><Select value={platform} onChange={setPlatform} options={(accounts.data || []).map((a) => ({ value: a.id, label: `${a.name} — ${a.status.replace('_', ' ')}` }))} /></Field>
        {acct && acct.status !== 'connected' && <Notice tone="blue">{acct.name} is not connected. {acct.appConfigured ? 'Connect it in Settings.' : `The server needs ${acct.missingEnv.join(', ')} first.`}</Notice>}
        <Field label="When" hint="Leave empty to post as soon as possible."><input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
        <Button kind="primary" onClick={submit} busy={busy} disabled={!allowed || acct?.status !== 'connected'}>Schedule</Button>
      </div>
      {p.publications.length > 0 && <ul className="list" style={{ marginTop: 10 }}>{p.publications.map((x) => <li key={x.id}><Badge tone="blue">{x.platform}</Badge><Badge status={x.status}>{x.status}</Badge><span className="muted small grow">{dt(x.scheduled_at)}</span>{x.remote_url && <a href={x.remote_url} target="_blank" rel="noreferrer" className="small">View</a>}</li>)}</ul>}
    </Card>
  );
}
export { get };
