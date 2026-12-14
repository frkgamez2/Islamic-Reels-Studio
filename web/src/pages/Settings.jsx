import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { del, get, put } from '../api.js';
import { Async, Badge, Button, Card, Field, Notice, PageHeader, Select, Tabs, dt, useAction, useApi } from '../ui.jsx';

export default function Settings({ onLogout }) {
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get('connected') || params.get('connect_error') ? 'accounts' : 'publishing');
  return (
    <>
      <PageHeader title="Settings" subtitle="Accounts, publishing permissions, defaults and the audit trail." />
      {params.get('connected') && <Notice tone="green">{params.get('connected')} connected.</Notice>}
      {params.get('connect_error') && <Notice tone="red">Connection failed: {params.get('connect_error')}</Notice>}
      <Tabs tabs={[{ id: 'publishing', label: 'Publishing permissions' }, { id: 'accounts', label: 'Accounts' }, { id: 'defaults', label: 'Defaults' }, { id: 'audit', label: 'Audit log' }]} value={tab} onChange={setTab} />
      {tab === 'publishing' && <Publishing />}
      {tab === 'accounts' && <Accounts />}
      {tab === 'defaults' && <Defaults />}
      {tab === 'audit' && <Audit />}
      <div style={{ marginTop: 20 }}><Button kind="ghost" onClick={onLogout}>Sign out</Button></div>
    </>
  );
}

function Publishing() {
  const q = useApi('/api/settings');
  const acc = useApi('/api/social/accounts');
  const [confirm, setConfirm] = useState('');
  const [run, busy] = useAction();
  const save = async (body) => { const r = await run(() => put('/api/settings', { ...body, confirm }), 'Saved'); if (r) { setConfirm(''); q.reload(); } };
  return (
    <Async q={q}>
      {({ settings: s }) => (
        <div className="grid g2">
          <Card title="Manual approval" tone={s.manual_approval !== false ? 'green' : 'red'} actions={<Badge status={s.manual_approval !== false ? 'ok' : 'fail'}>{s.manual_approval !== false ? 'ON' : 'OFF'}</Badge>}>
            <p className="small">When ON, a video can only be published after you approve that exact render in the Review Queue.</p>
            {s.manual_approval !== false
              ? <><Field label="Type DISABLE MANUAL APPROVAL to turn off"><input value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field><Button kind="danger" busy={busy} disabled={confirm !== 'DISABLE MANUAL APPROVAL'} onClick={() => save({ manual_approval: false })}>Turn off</Button></>
              : <Button kind="success" busy={busy} onClick={() => save({ manual_approval: true })}>Turn on (recommended)</Button>}
          </Card>
          <Card title="Automatic publishing" tone={s.auto_publish ? 'red' : 'green'} actions={<Badge status={s.auto_publish ? 'warn' : 'ok'}>{s.auto_publish ? 'ON' : 'OFF'}</Badge>}>
            <p className="small">When ON, the worker schedules approved videos to the platforms you tick (up to 3 per platform per day). Every post still passes QC, rights and approval checks. Religious content with unresolved issues is never published.</p>
            <div className="chips" style={{ margin: '8px 0' }}>{(acc.data || []).map((a) => (
              <button key={a.id} className={`chip ${s.auto_publish_platforms.includes(a.id) ? 'on' : ''}`} disabled={a.status !== 'connected'}
                onClick={() => save({ auto_publish_platforms: s.auto_publish_platforms.includes(a.id) ? s.auto_publish_platforms.filter((x) => x !== a.id) : [...s.auto_publish_platforms, a.id] })}>{a.name}{a.status !== 'connected' ? ' (not connected)' : ''}</button>))}</div>
            {!s.auto_publish
              ? <><Field label="Type ENABLE AUTO PUBLISH to turn on"><input value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field><Button kind="danger" busy={busy} disabled={confirm !== 'ENABLE AUTO PUBLISH'} onClick={() => save({ auto_publish: true })}>Enable automatic publishing</Button></>
              : <Button kind="success" busy={busy} onClick={() => save({ auto_publish: false })}>Turn off</Button>}
          </Card>
        </div>
      )}
    </Async>
  );
}

function Accounts() {
  const q = useApi('/api/social/accounts');
  const [run, busy] = useAction();
  const connect = async (id) => { const r = await run(() => get(`/api/social/${id}/connect`)); if (r?.url) window.location.href = r.url; };
  return (
    <Async q={q}>
      {(rows) => (
        <div className="stack">
          <Notice tone="blue">Accounts are connected only through each platform's official sign-in (OAuth). The studio never asks for or stores your passwords; access tokens are encrypted at rest.</Notice>
          <div className="grid g2">{rows.map((a) => (
            <Card key={a.id} title={a.name} subtitle={a.account ? `Connected as ${a.account}` : null} actions={<Badge status={a.status}>{a.status}</Badge>}>
              {!a.appConfigured && <Notice tone="gold" title="Server setup needed:">set {a.missingEnv.join(', ')} in the server environment (.env), then restart.</Notice>}
              <ul className="small" style={{ paddingLeft: 18 }}>{a.requirements.map((r) => <li key={r}>{r}</li>)}</ul>
              <p className="small muted"><strong>Analytics available:</strong> {a.metrics}</p>
              {a.expiresAt && <p className="small muted">Token expires {dt(a.expiresAt)}</p>}
              <div className="row gap">
                {a.status === 'connected'
                  ? <Button kind="danger" busy={busy} onClick={async () => { if (await run(() => del(`/api/social/${a.id}`), 'Disconnected')) q.reload(); }}>Disconnect</Button>
                  : <Button kind="primary" busy={busy} disabled={!a.appConfigured} onClick={() => connect(a.id)}>Connect {a.name}</Button>}
              </div>
            </Card>))}</div>
        </div>
      )}
    </Async>
  );
}

function Defaults() {
  const q = useApi('/api/settings');
  const sources = useApi('/api/sources?kind=collection');
  const [f, setF] = useState(null);
  const [run, busy] = useAction();
  useEffect(() => { if (q.data) setF({ default_translation: q.data.settings.default_translation, default_fps: q.data.settings.default_fps, timezone: q.data.settings.timezone || 'America/Toronto', default_source_id: q.data.settings.default_source_id || '' }); }, [q.data]);
  return (
    <Async q={q}>
      {(d) => f && (
        <div className="grid g2">
          <Card title="Production defaults">
            <div className="form">
              <Field label="Translation"><Select value={f.default_translation} onChange={(v) => setF({ ...f, default_translation: v })} options={[{ value: 'en.sahih', label: 'Saheeh International' }, { value: 'en.yusufali', label: 'Abdullah Yusuf Ali' }]} /></Field>
              <Field label="Frame rate"><Select value={f.default_fps} onChange={(v) => setF({ ...f, default_fps: Number(v) })} options={[{ value: 30, label: '30 fps' }, { value: 60, label: '60 fps (slower render)' }]} /></Field>
              <Field label="Default recitation for batches"><Select value={f.default_source_id} onChange={(v) => setF({ ...f, default_source_id: v })} options={[{ value: '', label: 'Automatic (rights-cleared first, then Alafasy)' }, ...(sources.data || []).filter((s) => s.provider === 'everyayah').map((s) => ({ value: s.id, label: s.title }))]} /></Field>
              <Field label="Time zone (posting-time analysis)"><input value={f.timezone} onChange={(e) => setF({ ...f, timezone: e.target.value })} /></Field>
              <Button kind="primary" busy={busy} onClick={async () => { if (await run(() => put('/api/settings', { ...f, default_source_id: f.default_source_id || null }), 'Saved')) q.reload(); }}>Save</Button>
            </div>
          </Card>
          <Card title="Environment">
            <p className="small">AI writer: {d.ai.available ? <Badge tone="green">{d.ai.model}</Badge> : <Badge tone="grey">offline library</Badge>} {!d.ai.available && <span className="muted">Set ANTHROPIC_API_KEY on the server to enable.</span>}</p>
            <p className="small">Public base URL: {d.env.PUBLIC_BASE_URL || <span className="muted">not set (needed for OAuth callbacks and Instagram)</span>}</p>
            <p className="small">Token encryption key: {d.env.tokenEncryption}</p>
          </Card>
        </div>
      )}
    </Async>
  );
}

function Audit() {
  const q = useApi('/api/audit');
  return (
    <Async q={q}>
      {(rows) => <Card><div className="table-wrap"><table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td className="small">{dt(r.at)}</td><td className="small">{r.actor}</td><td>{r.action}</td><td className="small mono truncate" style={{ maxWidth: 200 }}>{r.target}</td></tr>)}</tbody></table></div></Card>}
    </Async>
  );
}
