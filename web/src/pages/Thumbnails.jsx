import React, { useState } from 'react';
import { post } from '../api.js';
import { Button, Card, Field, Notice, PageHeader, useAction, useApi } from '../ui.jsx';
import { ProjectSelect } from '../components.jsx';

export default function Thumbnails() {
  const [pid, setPid] = useState('');
  const p = useApi(pid ? `/api/projects/${pid}` : null, []);
  const [t, setT] = useState(50);
  const [title, setTitle] = useState('');
  const [label, setLabel] = useState('');
  const [shots, setShots] = useState([]);
  const [run, busy] = useAction();
  const dur = p.data?.render?.qc?.media?.durationS;
  const make = async (withTitle) => {
    const r = await run(() => post(`/api/projects/${pid}/thumbnail`, { tMs: dur ? Math.round((t / 100) * dur * 1000) : undefined, ...(withTitle ? { title, label } : {}) }), 'Thumbnail rendered');
    if (r) setShots((s) => [{ ...r, title: withTitle ? title : null, at: Date.now() }, ...s].slice(0, 12));
  };
  return (
    <>
      <PageHeader title="Thumbnail Studio" subtitle="Render real 1080×1920 cover frames from your project — a moment of the verse, or a cover with your title." />
      <div className="split">
        <div className="stack">
          <Card>
            <ProjectSelect value={pid} onChange={(v) => { setPid(v); setShots([]); }} />
            {p.data && <div className="form" style={{ marginTop: 12 }}>
              <Field label={`Frame position: ${t}%${dur ? ` (${((t / 100) * dur).toFixed(1)}s)` : ''}`}><input type="range" min="0" max="100" value={t} onChange={(e) => setT(Number(e.target.value))} /></Field>
              <Button onClick={() => make(false)} busy={busy}>Render this frame</Button>
              <div className="ornament" />
              <Field label="Cover title (original words)" hint="Checked by the accuracy engine. Keep it short."><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="When the weight feels too heavy" /></Field>
              <Field label="Small label"><input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Surah Ash-Sharh" /></Field>
              <Button kind="primary" onClick={() => make(true)} busy={busy} disabled={!title.trim()}>Render cover</Button>
            </div>}
          </Card>
          {!pid && <Notice tone="blue">Choose a project to start.</Notice>}
        </div>
        <Card title="Results">
          {shots.length ? <div className="reel-grid">{shots.map((s) => (
            <a key={s.at} href={s.url} target="_blank" rel="noreferrer" className="reel"><div className="poster"><img src={s.url} alt={s.title || 'Frame'} /></div><span className="small muted">{s.title || `Frame at ${(s.tMs / 1000).toFixed(1)}s`} · open full size</span></a>
          ))}</div> : <p className="muted">Rendered thumbnails appear here.</p>}
        </Card>
      </div>
    </>
  );
}
