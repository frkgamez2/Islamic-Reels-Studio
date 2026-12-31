import React from 'react';
import { Link } from 'react-router-dom';
import { Async, Badge, Card, Empty, Notice, PageHeader, Stat, num, pct, useApi, Button } from '../ui.jsx';
import { ReelTile } from '../components.jsx';

export default function Overview() {
  const q = useApi('/api/overview');
  return (
    <>
      <PageHeader title="Assalamu alaikum" subtitle="Your studio at a glance — every figure below comes from your own data." actions={<Link className="btn btn-primary" to="/create">New Quran video</Link>} />
      <Async q={q}>
        {(d) => (
          <div className="stack">
            <div className="grid g4">
              <Stat label="Awaiting review" value={d.reviewQueue} tone={d.reviewQueue ? 'gold' : undefined} hint={<Link to="/review">Open review queue</Link>} />
              <Stat label="QC failed" value={d.qcFailed} tone={d.qcFailed ? 'red' : undefined} hint="Need fixes before approval" />
              <Stat label="Scheduled" value={d.scheduled} hint={<Link to="/calendar">Calendar</Link>} />
              <Stat label="Published" value={d.published} hint={d.uploadErrors ? <span style={{ color: 'var(--red)' }}>{d.uploadErrors} upload error(s)</span> : 'No upload errors'} />
            </div>
            <div className="grid g2">
              <Card title="Safety settings" subtitle="Publishing is controlled only by you.">
                <div className="stack small">
                  <div className="row gap"><Badge status={d.settings.manual_approval !== false ? 'ok' : 'warn'}>{d.settings.manual_approval !== false ? 'ON' : 'OFF'}</Badge> Manual approval before any post</div>
                  <div className="row gap"><Badge status={d.settings.auto_publish ? 'warn' : 'ok'}>{d.settings.auto_publish ? 'ON' : 'OFF'}</Badge> Automatic publishing</div>
                  <div className="row gap"><Badge status={d.ai ? 'ok' : 'none'}>{d.ai ? 'Claude' : 'offline'}</Badge> Script & hook writer {d.ai ? '' : '(curated library — add ANTHROPIC_API_KEY for AI)'}</div>
                  <div className="row gap wrap">Recording rights: {Object.entries(d.rightsSummary).map(([k, n]) => <Badge key={k} status={k}>{`${k} · ${n}`}</Badge>)}</div>
                </div>
              </Card>
              <Card title="Connected accounts" actions={<Link className="btn btn-sm" to="/settings">Manage</Link>}>
                <ul className="list">
                  {d.accounts.map((a) => (
                    <li key={a.id}><span className="grow">{a.name}</span><Badge status={a.status}>{a.status}</Badge>{!a.appConfigured && <span className="muted tiny">app keys missing</span>}</li>
                  ))}
                </ul>
              </Card>
            </div>
            <Card title="AI manager" subtitle="Analysis of your real analytics." actions={<Link className="btn btn-sm" to="/analytics">Open</Link>}>
              {d.analytics.totals ? (
                <div className="grid g4">
                  <Stat label="Views" value={num(d.analytics.totals.views)} />
                  <Stat label="Engagement" value={pct(d.analytics.totals.engagementRate)} />
                  <Stat label="Avg retention" value={pct(d.analytics.totals.avgRetention)} />
                  <Stat label="Followers" value={num(d.analytics.totals.followers)} />
                </div>
              ) : <Notice tone="blue">{d.analytics.note}</Notice>}
              {d.analytics.recommendations.map((r, i) => <Notice key={i} tone="gold" title={r.tentative ? 'Early signal:' : 'Recommendation:'}>{r.action} <span className="muted">({r.evidence})</span></Notice>)}
            </Card>
            <Card title="Recent videos" actions={<Link className="btn btn-sm" to="/batch">Batch production</Link>}>
              {d.recent.length ? <div className="reel-grid">{d.recent.map((p) => <ReelTile key={p.id} p={p} />)}</div> : (
                <Empty title="No videos yet" action={<Link className="btn btn-primary" to="/create">Create your first Quran video</Link>}>Create one from a verified passage and an authorized recitation.</Empty>
              )}
            </Card>
            {d.activeJobs.length > 0 && <Card title="Working now">{d.activeJobs.map((j) => <p key={j.id} className="small">#{j.id} {j.type} — {j.message || 'running'} ({Math.round(j.progress * 100)}%)</p>)}</Card>}
            <Button kind="ghost" onClick={q.reload}>Refresh</Button>
          </div>
        )}
      </Async>
    </>
  );
}
