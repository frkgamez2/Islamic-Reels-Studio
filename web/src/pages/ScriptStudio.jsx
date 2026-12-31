import React, { useState } from 'react';
import { post } from '../api.js';
import { Arabic, Async, Badge, Button, Card, Field, Notice, PageHeader, Select, Tabs, dt, useAction, useApi } from '../ui.jsx';
import { HookPicker, TOPICS, PassagePicker } from '../components.jsx';

export default function ScriptStudio() {
  const [tab, setTab] = useState('pack');
  return (
    <>
      <PageHeader title="AI Script Studio" subtitle="Original hooks, reflections, captions and series ideas. Every line passes the accuracy engine; Quran content is only ever pulled by reference." />
      <Tabs tabs={[{ id: 'pack', label: 'Script pack' }, { id: 'hooks', label: 'Hook lab (10+ scored)' }, { id: 'history', label: 'History' }]} value={tab} onChange={setTab} />
      {tab === 'pack' && <Pack />}
      {tab === 'hooks' && <HookLab />}
      {tab === 'history' && <History />}
    </>
  );
}

function Lines({ title, items }) {
  if (!items?.length) return null;
  return (
    <Card title={title}>
      <ul className="list">{items.map((x, i) => (
        <li key={i} style={{ alignItems: 'flex-start' }}>
          <Badge status={x.status}>{x.status}</Badge>
          <div className="grow"><p style={{ margin: 0, whiteSpace: 'pre-line' }}>{x.text}</p>{x.issues?.map((s, k) => <p key={k} className="small" style={{ color: 'var(--amber)' }}>{s.text}</p>)}</div>
          <Button className="btn-sm" kind="ghost" onClick={() => navigator.clipboard?.writeText(x.text)}>Copy</Button>
        </li>))}</ul>
    </Card>
  );
}

function Pack() {
  const [f, setF] = useState({ topic: 'patience', count: 4, brief: '' });
  const [res, setRes] = useState(null);
  const [run, busy] = useAction();
  return (
    <div className="stack">
      <Card>
        <div className="form cols">
          <Field label="Topic"><Select value={f.topic} onChange={(v) => setF({ ...f, topic: v })} options={TOPICS} /></Field>
          <Field label="Options per list"><Select value={f.count} onChange={(v) => setF({ ...f, count: Number(v) })} options={[2, 3, 4, 6, 8, 10].map(String)} /></Field>
          <Field label="Brief (optional)" wide><input value={f.brief} onChange={(e) => setF({ ...f, brief: e.target.value })} placeholder="e.g. for students during exam season" /></Field>
        </div>
        <Button kind="primary" busy={busy} onClick={async () => { const r = await run(() => post('/api/scripts/generate', f)); if (r) setRes(r); }} style={{ marginTop: 12 }}>Generate</Button>
      </Card>
      {res && <>
        <Notice tone="blue">{res.note} <span className="muted">Provider: {res.provider}.</span></Notice>
        <div className="grid g2">
          <Lines title="Hooks" items={res.hooks} />
          <Lines title="Reflections" items={res.reflections} />
          <Lines title="Captions" items={res.captions} />
          <Lines title="Titles" items={res.titles} />
        </div>
        <Card title="Suggested verses (editorial — confirm relevance)">
          {res.verses.map((v) => <div key={v.ref} style={{ marginBottom: 12 }}><Arabic size={22}>{v.arabic}</Arabic><p className="translation" style={{ fontSize: 17 }}>{v.translation}</p><span className="ref">{v.ref}</span></div>)}
        </Card>
        {res.series?.length > 0 && <Card title="Series ideas"><ul>{res.series.map((s) => <li key={s}>{s}</li>)}</ul></Card>}
        <Card title="Hashtags"><p>{res.hashtags.join(' ')}</p></Card>
      </>}
    </div>
  );
}

function HookLab() {
  const [topic, setTopic] = useState('patience');
  const [passage, setPassage] = useState({ surah: 94, from: 5, to: 6 });
  const [hook, setHook] = useState(null);
  return (
    <div className="split">
      <Card title="Passage"><Field label="Topic"><Select value={topic} onChange={setTopic} options={TOPICS} /></Field><div style={{ height: 10 }} /><PassagePicker value={passage} onChange={setPassage} compact /></Card>
      <Card title="Hooks" subtitle="Scores are predictions until your analytics calibrate them."><HookPicker topic={topic} passage={passage} value={hook} onChange={setHook} /></Card>
    </div>
  );
}

function History() {
  const q = useApi('/api/scripts');
  return <Async q={q}>{(rows) => <div className="stack">{rows.map((s) => <Card key={s.id} title={`${s.topic} · ${s.kind}`} subtitle={`${dt(s.created_at)} · ${s.provider}`}><p className="small">{s.content?.hooks?.map((h) => h.text).join(' · ')}</p></Card>)}</div>}</Async>;
}
