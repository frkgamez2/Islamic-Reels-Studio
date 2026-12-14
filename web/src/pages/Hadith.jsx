import React, { useState } from 'react';
import { Async, Notice, PageHeader, useApi, Empty } from '../ui.jsx';
import { ReviewItem } from './Duas.jsx';

export default function Hadith() {
  const [q, setQ] = useState('');
  const list = useApi(`/api/hadith?q=${encodeURIComponent(q)}&limit=50`);
  return (
    <>
      <PageHeader title="Hadith Library" subtitle="Every hadith needs a collection, reference, grading and a verification source before it can appear in any video." />
      <Notice tone="gold" title="Never fabricated.">The studio never generates hadith text. The bundled library is An-Nawawi's Forty (open dataset) and is marked unverified until you confirm each entry against a trusted edition. Add more collections only from licensed sources.</Notice>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search hadith text or narrator" aria-label="Search hadith" style={{ margin: '8px 0 14px' }} />
      <Async q={list} empty={<Empty title="No matches" />}>
        {(rows) => <div className="stack">{rows.map((h) => <ReviewItem key={h.id} item={h} keyId={h.id} onSaved={list.reload} />)}</div>}
      </Async>
    </>
  );
}
