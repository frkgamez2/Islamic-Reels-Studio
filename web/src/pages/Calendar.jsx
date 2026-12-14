import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { post } from '../api.js';
import { Async, Badge, Button, Card, Empty, PageHeader, dt, useAction, useApi } from '../ui.jsx';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function Calendar() {
  const q = useApi('/api/publications');
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [run, busy] = useAction();
  const days = useMemo(() => {
    const start = new Date(month);
    start.setDate(1 - ((month.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }, [month]);
  const today = key(new Date());
  return (
    <>
      <PageHeader title="Publishing Calendar" subtitle="Scheduled and published posts. Schedule from an approved video in the Review Queue." actions={<Link className="btn" to="/review">Review queue</Link>} />
      <Async q={q}>
        {(pubs) => {
          const byDay = pubs.reduce((m, p) => { const k = key(new Date(p.published_at || p.scheduled_at || p.created_at)); (m[k] ||= []).push(p); return m; }, {});
          const upcoming = pubs.filter((p) => ['scheduled', 'publishing', 'retrying'].includes(p.status)).sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
          return (
            <div className="stack">
              <Card title={month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} actions={<>
                <Button className="btn-sm" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Previous month">‹</Button>
                <Button className="btn-sm" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Next month">›</Button></>}>
                <div className="cal">
                  {DOW.map((d) => <div key={d} className="dow">{d}</div>)}
                  {days.map((d) => (
                    <div key={key(d)} className={`cell ${d.getMonth() !== month.getMonth() ? 'out' : ''} ${key(d) === today ? 'today' : ''}`}>
                      <div className="n">{d.getDate()}</div>
                      {(byDay[key(d)] || []).slice(0, 3).map((p) => <Link key={p.id} to={`/review/${p.project_id}`} className={`ev ${p.status}`} title={`${p.platform} · ${p.project?.title}`}>{p.platform.slice(0, 2).toUpperCase()} {p.project?.title}</Link>)}
                    </div>
                  ))}
                </div>
              </Card>
              <Card title="Upcoming">
                {upcoming.length ? <ul className="list">{upcoming.map((p) => (
                  <li key={p.id}>
                    <div className="grow"><Link to={`/review/${p.project_id}`}>{p.project?.title}</Link><div className="muted small">{p.platform} · {dt(p.scheduled_at)}</div></div>
                    <Badge status={p.status}>{p.status}</Badge>
                    {p.status === 'scheduled' && <Button className="btn-sm" kind="danger" busy={busy} onClick={async () => { if (await run(() => post(`/api/publications/${p.id}/cancel`), 'Cancelled')) q.reload(); }}>Cancel</Button>}
                  </li>))}</ul> : <Empty title="Nothing scheduled">Approve a video, connect an account, then schedule it from the review page.</Empty>}
              </Card>
            </div>
          );
        }}
      </Async>
    </>
  );
}
