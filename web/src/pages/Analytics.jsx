import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { post } from '../api.js';
import { Async, Badge, Button, Card, Empty, Field, Notice, PageHeader, Select, Stat, Tabs, dt, num, pct, secs, useAction, useApi } from '../ui.jsx';

export default function Analytics() {
  const [tab, setTab] = useState('dash');
  const q = useApi('/api/manager/dashboard');
  const [run, busy] = useAction();
  return (
    <>
      <PageHeader title="AI Manager & Analytics" subtitle="Built only on real analytics from your connected accounts or your own exports. When there is too little data, it says so instead of guessing."
        actions={<Button busy={busy} onClick={async () => { if (await run(() => post('/api/analytics/sync'), 'Sync queued — results appear once the worker finishes')) setTimeout(q.reload, 4000); }}>Sync analytics</Button>} />
      <Tabs tabs={[{ id: 'dash', label: 'Dashboard' }, { id: 'wn', label: "What's working" }, { id: 'videos', label: 'Videos & hooks' }, { id: 'exp', label: 'Experiments' }, { id: 'reports', label: 'Reports' }, { id: 'data', label: 'Data sources' }]} value={tab} onChange={setTab} />
      <Async q={q}>
        {(d) => (
          <>
            {d.analysis.note && <Notice tone="blue">{d.analysis.note}</Notice>}
            {tab === 'dash' && <Dash d={d} />}
            {tab === 'wn' && <Working a={d.analysis} />}
            {tab === 'videos' && <Videos a={d.analysis} />}
            {tab === 'exp' && <Experiments onChange={q.reload} />}
            {tab === 'reports' && <Reports />}
            {tab === 'data' && <Data a={d.analysis} onChange={q.reload} />}
          </>
        )}
      </Async>
    </>
  );
}

function Dash({ d }) {
  const a = d.analysis;
  const t = a.totals;
  return (
    <div className="stack">
      <div className="grid g4">
        <Stat label="Total views" value={num(t?.views)} />
        <Stat label="Followers" value={num(t?.followers)} hint={a.trends.followers.map((f) => `${f.platform} ${f.change7d != null ? (f.change7d >= 0 ? '+' : '') + f.change7d + ' /7d' : ''}`).join(' · ') || 'No follower data yet'} />
        <Stat label="Engagement rate" value={pct(t?.engagementRate)} hint="(likes+comments+shares+saves) ÷ views" />
        <Stat label="Avg retention" value={pct(t?.avgRetention)} hint={t?.watchTimeHours != null ? `${t.watchTimeHours.toFixed(1)} h watch time` : 'Watch time not available'} />
        <Stat label="Shares" value={num(t?.shares)} />
        <Stat label="Saves" value={num(t?.saves)} />
        <Stat label="Comments" value={num(t?.comments)} />
        <Stat label="Trend" value={<span className="cap">{a.trends.direction.replace('-', ' ')}</span>} hint={a.trends.thisWeek.videos ? `median ${num(a.trends.thisWeek.medianViews)} views this week vs ${num(a.trends.lastWeek.medianViews)}` : 'Needs 2+ videos in each of the last two weeks'} />
      </div>
      <Working a={a} compact />
      <div className="grid g2">
        <Card title="Scheduled">{d.scheduled.length ? <ul className="list">{d.scheduled.map((p) => <li key={p.id}><span className="grow"><Link to={`/review/${p.project_id}`}>{p.title}</Link><div className="muted small">{p.platform} · {dt(p.scheduled_at)}</div></span><Badge status={p.status}>{p.status}</Badge></li>)}</ul> : <p className="muted">Nothing scheduled.</p>}</Card>
        <Card title="Upload errors">{d.errors.length ? <ul className="list">{d.errors.map((p) => <li key={p.id}><span className="grow">{p.title}<div className="small" style={{ color: 'var(--red)' }}>{p.error}</div></span><Badge status={p.status}>{p.status}</Badge></li>)}</ul> : <p className="muted">No upload errors.</p>}<Link to="/published" className="small">Manage →</Link></Card>
      </div>
      <Card title="Platform comparison" subtitle="Platforms are compared on rates, not raw views.">
        {a.byPlatform?.length ? <GroupTable rows={a.byPlatform} label="Platform" /> : <p className="muted">No platform data yet.</p>}
      </Card>
      <Card title="Best posting times" subtitle={a.postingTimes?.timezone ? `Your own data · ${a.postingTimes.timezone}` : null}>
        {a.postingTimes?.enough ? <GroupTable rows={a.postingTimes.windows} label="Window" /> : <p className="muted">{a.postingTimes?.note || 'Not enough data yet.'}</p>}
      </Card>
    </div>
  );
}

function GroupTable({ rows, label }) {
  return (
    <div className="table-wrap"><table>
      <thead><tr><th>{label}</th><th>Videos</th><th>Median views</th><th>Retention</th><th>Engagement</th><th>Share rate</th><th>Save rate</th></tr></thead>
      <tbody>{rows.map((g) => (
        <tr key={g.key} style={g.enough === false ? { opacity: 0.55 } : null}>
          <td className="cap">{g.key}</td><td>{g.n}</td><td>{num(g.medianViews)}</td><td>{pct(g.avgRetention)}</td><td>{pct(g.engagementRate, 2)}</td><td>{pct(g.shareRate, 2)}</td><td>{pct(g.saveRate, 2)}</td>
        </tr>))}</tbody>
    </table>{rows.some((g) => g.enough === false) && <p className="faint tiny">Faded rows have too few videos to draw conclusions.</p>}</div>
  );
}

function Working({ a, compact }) {
  return (
    <div className="stack">
      <div className="wn">
        <Card title="WHAT'S WORKING" tone="green">
          {a.working?.length ? <ul>{a.working.slice(0, compact ? 5 : 50).map((w, i) => <li key={i}><div className="area">{w.area}</div><strong>{w.finding}</strong><div className="muted small">{w.evidence}</div></li>)}</ul> : <p className="muted">Not enough data yet to say what is working. Publish and sync analytics first.</p>}
        </Card>
        <Card title="WHAT'S NOT WORKING" tone="red">
          {a.notWorking?.length ? <ul>{a.notWorking.slice(0, compact ? 5 : 50).map((w, i) => <li key={i}><div className="area">{w.area}</div><strong>{w.finding}</strong><div className="muted small">{w.evidence}</div>{w.fix && <div className="small" style={{ color: 'var(--gold2)' }}>→ {w.fix}</div>}</li>)}</ul> : <p className="muted">Nothing flagged yet.</p>}
        </Card>
      </div>
      <Card title="Recommendations" tone="gold">
        {a.recommendations?.length ? <ol style={{ paddingLeft: 18, margin: 0 }}>{a.recommendations.map((r, i) => <li key={i} style={{ marginBottom: 8 }}><strong>{r.action}</strong>{r.tentative && <Badge tone="gold">early signal</Badge>}<div className="muted small">{r.evidence}</div></li>)}</ol> : <p className="muted">Recommendations appear once enough published videos have analytics.</p>}
      </Card>
      {!compact && a.diagnoses?.length > 0 && (
        <Card title="Why videos underperformed">
          {a.diagnoses.map((d) => <div key={d.publicationId} style={{ marginBottom: 12 }}><strong>{d.title}</strong> <Badge tone="blue">{d.platform}</Badge>{d.reasons.map((r, i) => <p key={i} className="small"><strong>{r.issue}:</strong> {r.evidence} <span style={{ color: 'var(--gold2)' }}>→ {r.fix}</span></p>)}</div>)}
        </Card>
      )}
    </div>
  );
}

function VideoRows({ rows }) {
  if (!rows?.length) return <p className="muted">No data yet.</p>;
  return (
    <div className="table-wrap"><table>
      <thead><tr><th>Video</th><th>Platform</th><th>Views</th><th>Retention</th><th>Engagement</th><th>Hook</th></tr></thead>
      <tbody>{rows.map((v) => (
        <tr key={v.publicationId}>
          <td><Link to={`/review/${v.projectId}`}>{v.title}</Link>{v.verdict && v.verdict !== 'typical' && <Badge status={v.verdict === 'over' ? 'pass' : 'fail'}>{v.verdict === 'over' ? 'over-performer' : 'under-performer'}</Badge>}</td>
          <td>{v.platform}</td><td>{num(v.views)}</td><td>{pct(v.retention)}{v.retentionSource === 'avg-watch÷duration' && <span className="faint tiny"> *</span>}</td><td>{pct(v.engagementRate, 2)}</td>
          <td className="small">{v.hook ? `${v.hook} (${v.hookApproach || '—'})` : '—'}</td>
        </tr>))}</tbody>
    </table></div>
  );
}

function Videos({ a }) {
  return (
    <div className="stack">
      <Card title="Best videos"><VideoRows rows={a.best} /></Card>
      <Card title="Worst videos"><VideoRows rows={a.worst} /></Card>
      <div className="grid g2">
        <Card title="Hooks that kept viewers"><VideoRows rows={a.hooks?.best} /></Card>
        <Card title="Hooks that lost viewers"><VideoRows rows={a.hooks?.worst} /></Card>
      </div>
      <Card title="Skipped quickly" subtitle="Platform skip rate > 50% or retention < 30%."><VideoRows rows={a.quickSkips} /></Card>
      <div className="grid g2">
        <Card title="By hook approach">{a.byApproach?.length ? <GroupTable rows={a.byApproach} label="Approach" /> : <p className="muted">No data.</p>}</Card>
        <Card title="By topic">{a.byTopic?.length ? <GroupTable rows={a.byTopic} label="Topic" /> : <p className="muted">No data.</p>}</Card>
        <Card title="By format">{a.byFormat?.length ? <GroupTable rows={a.byFormat} label="Format" /> : <p className="muted">No data.</p>}</Card>
        <Card title="By visual style">{a.byStyle?.length ? <GroupTable rows={a.byStyle} label="Style" /> : <p className="muted">No data.</p>}</Card>
      </div>
      <p className="faint tiny">* Retention estimated as average watch time ÷ video length where the platform gives no retention figure.</p>
    </div>
  );
}

function Experiments({ onChange }) {
  const q = useApi('/api/experiments');
  const vars = useApi('/api/experiments/variables');
  const [f, setF] = useState({ variable: 'hook_approach', variants: 'question, struggle', metric: 'retention', hypothesis: '', name: '' });
  const [run, busy] = useAction();
  const create = async () => {
    const r = await run(() => post('/api/experiments', { ...f, variants: f.variants.split(',').map((x) => x.trim()).filter(Boolean) }), 'Experiment started');
    if (r) { q.reload(); onChange(); }
  };
  return (
    <div className="split">
      <Async q={q} empty={<Empty title="No experiments yet">Test one variable at a time — e.g. question hooks vs struggle hooks.</Empty>}>
        {(rows) => <div className="stack">{rows.map((e) => (
          <Card key={e.id} title={e.name} subtitle={e.hypothesis} actions={<Badge status={e.status}>{e.status}</Badge>}>
            <p className="small muted">{e.variable} · {e.variants.join(' vs ')} · metric: {e.metric} · {e.assignments.length} videos assigned</p>
            {e.result && <>
              <div className="table-wrap"><table><thead><tr><th>Variant</th><th>Assigned</th><th>Measured</th><th>{e.metric}</th></tr></thead>
                <tbody>{e.result.arms.map((r) => <tr key={r.variant}><td>{r.variant}{e.result.winner === r.variant && <Badge tone="green">winner</Badge>}</td><td>{r.assigned}</td><td>{r.measured}</td><td>{e.metric === 'views' ? num(r.value) : pct(r.value)}</td></tr>)}</tbody></table></div>
              <Notice tone={e.result.winner ? 'green' : 'blue'}>{e.result.verdict}</Notice>
            </>}
            {e.status === 'running' && <div className="row gap wrap">
              <Button className="btn-sm" busy={busy} onClick={async () => { if (await run(() => post(`/api/experiments/${e.id}/evaluate`, {}))) q.reload(); }}>Evaluate</Button>
              <Button className="btn-sm" busy={busy} onClick={async () => { if (await run(() => post(`/api/experiments/${e.id}/evaluate`, { conclude: true }), 'Concluded')) q.reload(); }}>Conclude</Button>
            </div>}
          </Card>))}</div>}
      </Async>
      <Card title="New experiment" subtitle="Assign variants in Batch Production; results come from real analytics.">
        <div className="form">
          <Field label="Variable"><Select value={f.variable} onChange={(v) => setF({ ...f, variable: v, variants: (vars.data?.[v]?.example || []).join(', ') })} options={Object.entries(vars.data || {}).map(([k, v]) => ({ value: k, label: v.label }))} /></Field>
          <Field label="Variants (comma-separated)" hint={f.variable === 'hook_approach' ? 'emotional, question, struggle, curiosity, hope, reflection, passage' : f.variable === 'style' ? 'night-sky, rain-window, ocean-dawn, mountain-valley, clouds, waterfall, desert-dawn, misty-forest' : null}><input value={f.variants} onChange={(e) => setF({ ...f, variants: e.target.value })} /></Field>
          <Field label="Metric"><Select value={f.metric} onChange={(v) => setF({ ...f, metric: v })} options={['retention', 'views', 'engagementRate', 'shareRate', 'saveRate']} /></Field>
          <Field label="Hypothesis"><input value={f.hypothesis} onChange={(e) => setF({ ...f, hypothesis: e.target.value })} placeholder="Question hooks keep more viewers past 3 seconds" /></Field>
          <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Button kind="primary" onClick={create} busy={busy}>Start experiment</Button>
        </div>
      </Card>
    </div>
  );
}

function Reports() {
  const q = useApi('/api/reports');
  const [open, setOpen] = useState(null);
  const r = useApi(open ? `/api/reports/${open}` : null, []);
  const [run, busy] = useAction();
  const gen = async (kind) => { const x = await run(() => post('/api/reports', { kind }), 'Report generated'); if (x) { q.reload(); setOpen(x.id); } };
  return (
    <div className="split">
      <div className="stack">
        {open && r.data ? <Report r={r.data} /> : <Notice tone="blue">Generate a weekly or monthly report, or open a past one. A weekly report is also produced automatically each Monday by the worker.</Notice>}
      </div>
      <Card title="Reports" actions={<><Button className="btn-sm" busy={busy} onClick={() => gen('weekly')}>Weekly</Button><Button className="btn-sm" busy={busy} onClick={() => gen('monthly')}>Monthly</Button></>}>
        <Async q={q} empty={<p className="muted">No reports yet.</p>}>
          {(rows) => <ul className="list">{rows.map((x) => <li key={x.id} onClick={() => setOpen(x.id)} style={{ cursor: 'pointer' }}><span className="grow cap">{x.kind} · {x.period_start} → {x.period_end}</span><span className="muted tiny">{x.provider}</span></li>)}</ul>}
        </Async>
      </Card>
    </div>
  );
}

function Report({ r }) {
  const c = r.content;
  return (
    <Card title={`${r.kind === 'monthly' ? 'Monthly' : 'Weekly'} report · ${c.period.start} → ${c.period.end}`} subtitle={`Generated ${dt(r.created_at)} · ${r.provider}`}>
      {c.dataNote && <Notice tone="blue">{c.dataNote}</Notice>}
      {c.narrative && <div className="notice tone-green" style={{ whiteSpace: 'pre-line' }}>{c.narrative}</div>}
      <h3 style={{ marginTop: 14 }}>Best performers</h3>{c.best.length ? c.best.map((v, i) => <p key={i} className="small">{v.title} — {v.platform}, {num(v.views)} views, {pct(v.retention)} retention</p>) : <p className="muted small">None this period.</p>}
      <h3 style={{ marginTop: 14 }}>Weakest</h3>{c.worst.length ? c.worst.map((v, i) => <p key={i} className="small">{v.title} — {v.platform}, {num(v.views)} views</p>) : <p className="muted small">None this period.</p>}
      <h3 style={{ marginTop: 14 }}>Why</h3>{c.why.length ? c.why.map((d) => <p key={d.publicationId} className="small"><strong>{d.title}:</strong> {d.reasons.map((x) => `${x.issue} (${x.evidence})`).join('; ')}</p>) : <p className="muted small">No diagnosed underperformers.</p>}
      <h3 style={{ marginTop: 14 }}>Hooks that worked</h3>{c.hooksThatWorked.length ? c.hooksThatWorked.map((h, i) => <p key={i} className="small">“{h.hook}” — {pct(h.retention)} retention</p>) : <p className="muted small">Not enough data.</p>}
      <h3 style={{ marginTop: 14 }}>What to change</h3>{c.whatToChange.length ? c.whatToChange.map((x, i) => <p key={i} className="small">• {x.action} <span className="muted">({x.evidence})</span></p>) : <p className="muted small">No changes indicated by data yet.</p>}
      <h3 style={{ marginTop: 14 }}>Next week</h3>
      <p className="small">{c.nextWeek.note}</p>
      {c.nextWeek.topics && <p className="small">Topics: {c.nextWeek.topics.join(', ')}</p>}
      {c.nextWeek.hookApproaches && <p className="small">Hook approaches: {c.nextWeek.hookApproaches.join(', ')}</p>}
      {c.nextWeek.experiments.length > 0 && <p className="small">Running experiments: {c.nextWeek.experiments.join(', ')}</p>}
      <h3 style={{ marginTop: 14 }}>Prioritized plan</h3>
      <ol style={{ paddingLeft: 18 }}>{c.plan.map((p) => <li key={p.priority} className="small"><strong>{p.step}</strong> <span className="muted">— {p.why}</span></li>)}</ol>
    </Card>
  );
}

function Data({ a, onChange }) {
  const [csv, setCsv] = useState('remote_id,date,views,avg_watch_s,retention,likes,comments,shares,saves,followers_gained\n');
  const [platform, setPlatform] = useState('tiktok');
  const [snap, setSnap] = useState({ platform: 'tiktok', date: new Date().toISOString().slice(0, 10), followers: '' });
  const [run, busy] = useAction();
  return (
    <div className="stack">
      <Card title="What each platform's API provides">
        <div className="table-wrap"><table><thead><tr><th>Platform</th><th>Published</th><th>With metrics</th><th>With retention</th><th>Available metrics</th></tr></thead>
          <tbody>{a.dataQuality.map((d) => <tr key={d.platform}><td className="cap">{d.platform}</td><td>{d.published}</td><td>{d.withMetrics}</td><td>{d.withRetention}</td><td className="small">{d.available}</td></tr>)}</tbody></table></div>
      </Card>
      <div className="grid g2">
        <Card title="Import an analytics export (CSV)" subtitle="For metrics a platform API does not expose (e.g. TikTok watch time). Rows must match a published post's remote ID.">
          <div className="form">
            <Field label="Platform"><Select value={platform} onChange={setPlatform} options={['youtube', 'tiktok', 'instagram', 'facebook']} /></Field>
            <Field label="CSV" hint="Columns: remote_id, date (YYYY-MM-DD), views, avg_watch_s, retention (0–1), completion, skip_rate, reach, likes, comments, shares, saves, followers_gained"><textarea rows={6} className="mono" value={csv} onChange={(e) => setCsv(e.target.value)} /></Field>
            <Button kind="primary" busy={busy} onClick={async () => { if (await run(() => post('/api/analytics/import', { csv, platform }), (r) => `Imported ${r.recorded} rows`)) onChange(); }}>Import</Button>
          </div>
        </Card>
        <Card title="Record follower count" subtitle="Used for growth trends when a platform cannot be synced.">
          <div className="form">
            <Field label="Platform"><Select value={snap.platform} onChange={(v) => setSnap({ ...snap, platform: v })} options={['youtube', 'tiktok', 'instagram', 'facebook']} /></Field>
            <Field label="Date"><input type="date" value={snap.date} onChange={(e) => setSnap({ ...snap, date: e.target.value })} /></Field>
            <Field label="Followers"><input inputMode="numeric" value={snap.followers} onChange={(e) => setSnap({ ...snap, followers: e.target.value })} /></Field>
            <Button busy={busy} onClick={async () => { if (await run(() => post('/api/analytics/accounts', snap), 'Saved')) onChange(); }}>Save</Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
export { secs };
