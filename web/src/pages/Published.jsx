import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { post } from '../api.js';
import { Async, Badge, Button, Card, Empty, Notice, PageHeader, Tabs, dt, useAction, useApi } from '../ui.jsx';

export default function Published() {
  const [tab, setTab] = useState('published');
  const q = useApi('/api/publications');
  const [run, busy] = useAction();
  return (
    <>
      <PageHeader title="Published Videos" subtitle="Every post with its platform link, plus upload errors you can recover." />
      <Tabs tabs={[{ id: 'published', label: 'Published' }, { id: 'errors', label: 'Upload errors' }]} value={tab} onChange={setTab} />
      <Async q={q}>
        {(rows) => {
          const list = tab === 'published' ? rows.filter((p) => p.status === 'published') : rows.filter((p) => ['failed', 'blocked', 'retrying'].includes(p.status) || (p.status === 'published' && p.error));
          if (!list.length) return <Empty title={tab === 'published' ? 'Nothing published yet' : 'No upload errors'}>{tab === 'published' ? 'Published posts appear here with their links once a connected account has posted them.' : 'Failed uploads appear here with the platform’s error and a retry button.'}</Empty>;
          return (
            <Card>
              <ul className="list">{list.map((p) => (
                <li key={p.id} style={{ alignItems: 'flex-start' }}>
                  <div className="grow">
                    <Link to={`/review/${p.project_id}`}>{p.project?.title}</Link>
                    <div className="muted small">{p.platform} · {p.status === 'published' ? `published ${dt(p.published_at)}` : `scheduled ${dt(p.scheduled_at)}`} · attempts {p.attempts}</div>
                    {p.error && <Notice tone={p.status === 'published' ? 'gold' : 'red'}>{p.error}</Notice>}
                  </div>
                  <Badge status={p.status}>{p.status}</Badge>
                  {p.remote_url && <a className="btn btn-sm" href={p.remote_url} target="_blank" rel="noreferrer">Open</a>}
                  {['failed', 'blocked', 'retrying'].includes(p.status) && !p.remote_id && <Button className="btn-sm" busy={busy} onClick={async () => { if (await run(() => post(`/api/publications/${p.id}/retry`), 'Retry queued')) q.reload(); }}>Retry</Button>}
                </li>))}</ul>
            </Card>
          );
        }}
      </Async>
    </>
  );
}
