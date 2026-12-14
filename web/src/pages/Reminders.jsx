import React from 'react';
import { PageHeader, useApi, Card, Async } from '../ui.jsx';
import { ProjectBuilder, } from './Creator.jsx';
import { ReelTile } from '../components.jsx';

export default function Reminders() {
  const recent = useApi('/api/projects?limit=200');
  return (
    <>
      <PageHeader title="Islamic Reminders" subtitle="Gentle, hope-centred reminders built on a verified verse. Original writing is always labelled — never attributed to Allah, the Prophet ﷺ or scholars." />
      <ProjectBuilder formats={['verse-reminder', 'recitation-hook', 'recitation-reflection']} initial={{ format: 'verse-reminder', topic: 'tawakkul', quran: { surah: 65, from: 3, to: 3 }, style: 'clouds' }} />
      <div style={{ height: 16 }} />
      <Card title="Reminder videos">
        <Async q={recent}>{(rows) => {
          const r = rows.filter((p) => ['verse-reminder', 'recitation-hook', 'recitation-reflection'].includes(p.format));
          return r.length ? <div className="reel-grid">{r.map((p) => <ReelTile key={p.id} p={p} />)}</div> : <p className="muted">No reminders yet.</p>;
        }}</Async>
      </Card>
    </>
  );
}
