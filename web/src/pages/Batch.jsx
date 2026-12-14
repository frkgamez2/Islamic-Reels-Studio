import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { post, put } from '../api.js';
import { Async, Badge, Button, Card, Empty, Field, Notice, PageHeader, Select, Tabs, dt, useAction, useApi } from '../ui.jsx';
import { ReelTile, TOPICS } from '../components.jsx';

export default function Batch() {
  const [tab, setTab] = useState('new');
  return (
    <>
      <PageHeader title="Batch Production" subtitle="Ask in plain words — “Make 5 videos today about gratitude”. Each video gets verified verses, 10+ scored hooks, a rotated style and full QC, then waits for your review." />
      <Tabs tabs={[{ id: 'new', label: 'New batch' }, { id: 'batches', label: 'Batches' }, { id: 'auto', label: 'Automation plan' }]} value={tab} onChange={setTab} />
      {tab === 'new' && <NewBatch onDone={() => setTab('batches')} />}
      {tab === 'batches' && <Batches />}
      {tab === 'auto' && <Automation />}
    </>
  );
}

function NewBatch({ onDone }) {
  const [request, setRequest] = useState('Make 5 videos today about gratitude');
  const [parsed, setParsed] = useState(null);
  const [expId, setExpId] = useState('');
  const exps = useApi('/api/experiments');
  const [run, busy] = useAction();
  const parse = async () => { const r = await run(() => post('/api/batches/parse', { request })); if (r) setParsed(r); };
  const create = async () => {
    const r = await run(() => post('/api/batches', { request, topic: parsed?.topic, count: parsed?.count, formats: parsed?.formats, experimentId: expId || undefined }), (x) => `${x.items.length} videos queued`);
    if (r) onDone();
  };
  return (
    <div className="split">
      <Card title="Request">
        <Field label="What should the studio make?"><textarea rows={2} value={request} onChange={(e) => { setRequest(e.target.value); setParsed(null); }} /></Field>
        <div className="chips" style={{ margin: '10px 0' }}>
          {['Make 5 videos today about gratitude', 'Make 3 recitation videos about patience with Alafasy', 'Make 4 dua videos', 'Make 3 reminders about forgiveness'].map((x) => <button key={x} className="chip" onClick={() => { setRequest(x); setParsed(null); }}>{x}</button>)}
        </div>
        <Button onClick={parse} busy={busy}>Interpret</Button>
        {parsed && (
          <div className="stack" style={{ marginTop: 12 }}>
            <div className="form cols">
              <Field label="Count"><Select value={parsed.count} onChange={(v) => setParsed({ ...parsed, count: Number(v) })} options={Array.from({ length: 12 }, (_, i) => String(i + 1))} /></Field>
              <Field label="Topic"><Select value={parsed.topic} onChange={(v) => setParsed({ ...parsed, topic: v })} options={TOPICS} /></Field>
              <Field label="Formats"><Select value={parsed.formats} onChange={(v) => setParsed({ ...parsed, formats: v })} options={[{ value: 'mixed', label: 'Mixed' }, { value: 'recitation', label: 'Recitation only' }, { value: 'reminder', label: 'Text reminders' }, { value: 'dua', label: 'Daily duas' }]} /></Field>
              <Field label="Experiment (optional)"><Select value={expId} onChange={setExpId} options={[{ value: '', label: 'None' }, ...(exps.data || []).filter((e) => e.status === 'running').map((e) => ({ value: e.id, label: e.name }))]} /></Field>
            </div>
            {parsed.assumptions.map((a) => <Notice key={a} tone="gold">{a}</Notice>)}
            <Button kind="primary" onClick={create} busy={busy}>Produce {parsed.count} videos</Button>
          </div>
        )}
      </Card>
      <Card title="Pipeline">
        <ol className="small" style={{ paddingLeft: 18, lineHeight: 1.9 }}>
          <li>Verified verses or Quranic duas for the topic (recently used passages are skipped)</li>
          <li>10+ hooks generated, screened and scored — strongest selected</li>
          <li>Authorized recitation, cinematic style rotation</li>
          <li>Render 1080×1920 H.264 → full QC</li>
          <li>Review Queue — <strong>you</strong> approve</li>
          <li>Platform-specific posts, scheduled only when you say so</li>
          <li>Analytics → AI manager → next batch improves</li>
        </ol>
      </Card>
    </div>
  );
}

function Batches() {
  const q = useApi('/api/batches');
  const [open, setOpen] = useState(null);
  const b = useApi(open ? `/api/batches/${open}` : null, []);
  const rev = useApi(open ? `/api/batches/${open}/review` : null, []);
  return (
    <Async q={q} empty={<Empty title="No batches yet" />}>
      {(rows) => (
        <div className="stack">
          {rows.map((x) => (
            <Card key={x.id} title={x.title} subtitle={dt(x.created_at)} actions={<Button className="btn-sm" onClick={() => setOpen(open === x.id ? null : x.id)}>{open === x.id ? 'Hide' : 'Open'}</Button>}>
              <div className="row gap wrap">{Object.entries(x.counts).map(([k, n]) => <Badge key={k} status={k}>{`${k} · ${n}`}</Badge>)}</div>
              {open === x.id && b.data && (
                <div style={{ marginTop: 12 }} className="stack">
                  <div className="reel-grid">{b.data.projects.map((p) => <ReelTile key={p.id} p={p} />)}</div>
                  {rev.data && (rev.data.enough === false ? <Notice tone="blue">{rev.data.note || 'Not enough analytics yet to compare platforms for this batch.'}</Notice> : (
                    <Card title="Batch results by platform">{rev.data.byPlatform?.map((g) => <p key={g.key} className="small">{g.key}: median {Math.round(g.medianViews || 0)} views · retention {g.avgRetention != null ? `${(g.avgRetention * 100).toFixed(0)}%` : '—'} (n={g.n})</p>)}</Card>
                  ))}
                  <Link to="/review" className="btn btn-sm">Go to review queue</Link>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </Async>
  );
}

function Automation() {
  const q = useApi('/api/automation');
  const [run, busy] = useAction();
  return (
    <Async q={q}>
      {(a) => (
        <Card title="Scheduled production" subtitle="Creates batches automatically and sends them to review. It never publishes.">
          <div className="form cols">
            <label className="check wide"><input type="checkbox" checked={a.enabled} onChange={(e) => q.setData({ ...a, enabled: e.target.checked })} /> Enabled</label>
            <Field label="Cadence"><Select value={a.cadence} onChange={(v) => q.setData({ ...a, cadence: v })} options={['daily', 'weekly', 'monthly']} /></Field>
            <Field label="Videos per run"><Select value={a.perRun} onChange={(v) => q.setData({ ...a, perRun: Number(v) })} options={Array.from({ length: 12 }, (_, i) => String(i + 1))} /></Field>
            <Field label="Formats"><Select value={a.formats} onChange={(v) => q.setData({ ...a, formats: v })} options={['mixed', 'recitation', 'reminder', 'dua']} /></Field>
            <Field label="Topic rotation" wide>
              <div className="chips">{TOPICS.map((t) => <button key={t.value} className={`chip ${a.topics.includes(t.value) ? 'on' : ''}`} onClick={() => q.setData({ ...a, topics: a.topics.includes(t.value) ? a.topics.filter((x) => x !== t.value) : [...a.topics, t.value] })}>{t.label}</button>)}</div>
            </Field>
          </div>
          <p className="small muted" style={{ marginTop: 8 }}>Last run: {dt(a.lastRunAt)}. Requires the worker process to be running.</p>
          <Button kind="primary" busy={busy} onClick={async () => { const r = await run(() => put('/api/automation', a), 'Automation saved'); if (r) q.setData(r); }}>Save plan</Button>
        </Card>
      )}
    </Async>
  );
}
