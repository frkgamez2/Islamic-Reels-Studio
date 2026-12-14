import React, { useState } from 'react';
import { post } from '../api.js';
import { Badge, Button, Card, Field, Notice, PageHeader, Select, useAction, useLocalState } from '../ui.jsx';

const TYPES = [
  { value: 'history', label: 'Historical narration (needs references)' },
  { value: 'quran', label: 'Quran verse (by reference)' },
  { value: 'hadith', label: 'Hadith (from the library)' },
  { value: 'scholarly', label: 'Scholarly explanation (cited)' },
  { value: 'reflection', label: 'Your reflection (original)' },
];
const blank = (type) => ({ type, text: '', sources: '', disputed: false, disputedNoted: false, depictsProphet: false, surah: '', from: '', to: '', hadithId: '', attribution: '', source: '' });

/** Story planner: each part of a story is a typed block checked by the Islamic Accuracy Engine. */
export default function Stories() {
  const [story, setStory] = useLocalState('irs.story', { title: '', blocks: [blank('history')] });
  const [res, setRes] = useState(null);
  const [run, busy] = useAction();
  const upd = (i, patch) => setStory({ ...story, blocks: story.blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)) });
  const toApi = (b) => {
    if (b.type === 'history') return { type: 'history', text: b.text, sources: b.sources.split('\n').map((s) => s.trim()).filter(Boolean), disputed: b.disputed, disputedNoted: b.disputedNoted, depictsProphet: b.depictsProphet };
    if (b.type === 'quran') return { type: 'quran', surah: Number(b.surah), from: Number(b.from), to: Number(b.to || b.from) };
    if (b.type === 'hadith') return { type: 'hadith', hadithId: b.hadithId || undefined };
    if (b.type === 'scholarly') return { type: 'scholarly', text: b.text, attribution: b.attribution, source: b.source };
    return { type: 'reflection', text: b.text };
  };
  const check = async () => { const r = await run(() => post('/api/accuracy/check', { blocks: story.blocks.map(toApi) })); if (r) setRes(r); };
  return (
    <>
      <PageHeader title="Islamic Stories" subtitle="Plan stories of the Prophets, Companions and Islamic history as clearly separated, sourced parts." />
      <Notice tone="blue">Prophets are never depicted. Disputed accounts must say so. Stories are planned and checked here; the story video template is not built yet, so stories cannot be rendered — drafts are saved on this device.</Notice>
      <div className="split">
        <div className="stack">
          <Field label="Story title"><input value={story.title} onChange={(e) => setStory({ ...story, title: e.target.value })} placeholder="e.g. The patience of Prophet Ayyub (ʿalayhi as-salām)" /></Field>
          {story.blocks.map((b, i) => (
            <Card key={i} title={`Part ${i + 1}`} actions={<>{res?.results?.[i] && <Badge status={res.results[i].status}>{res.results[i].status}</Badge>}<Button className="btn-sm" kind="ghost" onClick={() => setStory({ ...story, blocks: story.blocks.filter((_, j) => j !== i) })}>Remove</Button></>}>
              <div className="form">
                <Field label="Type"><Select value={b.type} onChange={(v) => upd(i, { type: v })} options={TYPES} /></Field>
                {['history', 'scholarly', 'reflection'].includes(b.type) && <Field label="Text"><textarea value={b.text} onChange={(e) => upd(i, { text: e.target.value })} /></Field>}
                {b.type === 'history' && <>
                  <Field label="References (one per line)" hint="Book, volume/page or a verifiable URL."><textarea value={b.sources} onChange={(e) => upd(i, { sources: e.target.value })} /></Field>
                  <label className="check"><input type="checkbox" checked={b.disputed} onChange={(e) => upd(i, { disputed: e.target.checked })} /> Scholars dispute this account</label>
                  {b.disputed && <label className="check"><input type="checkbox" checked={b.disputedNoted} onChange={(e) => upd(i, { disputedNoted: e.target.checked })} /> The text states the uncertainty</label>}
                  <label className="check"><input type="checkbox" checked={b.depictsProphet} onChange={(e) => upd(i, { depictsProphet: e.target.checked })} /> Visuals would depict a Prophet</label>
                </>}
                {b.type === 'quran' && <div className="row gap">
                  <Field label="Surah"><input inputMode="numeric" value={b.surah} onChange={(e) => upd(i, { surah: e.target.value })} /></Field>
                  <Field label="From"><input inputMode="numeric" value={b.from} onChange={(e) => upd(i, { from: e.target.value })} /></Field>
                  <Field label="To"><input inputMode="numeric" value={b.to} onChange={(e) => upd(i, { to: e.target.value })} /></Field>
                </div>}
                {b.type === 'hadith' && <Field label="Hadith library ID" hint="From the Hadith Library, e.g. nawawi_1."><input value={b.hadithId} onChange={(e) => upd(i, { hadithId: e.target.value })} /></Field>}
                {b.type === 'scholarly' && <div className="row gap">
                  <Field label="Scholar / work"><input value={b.attribution} onChange={(e) => upd(i, { attribution: e.target.value })} /></Field>
                  <Field label="Checkable source"><input value={b.source} onChange={(e) => upd(i, { source: e.target.value })} /></Field>
                </div>}
                {res?.results?.[i]?.issues?.map((x, k) => <Notice key={k} tone={x.level === 'fail' ? 'red' : 'gold'}>{x.text}</Notice>)}
              </div>
            </Card>
          ))}
          <div className="row gap wrap">
            {TYPES.map((t) => <Button key={t.value} className="btn-sm" onClick={() => setStory({ ...story, blocks: [...story.blocks, blank(t.value)] })}>+ {t.label.split(' (')[0]}</Button>)}
          </div>
        </div>
        <Card title="Accuracy engine" tone={res ? (res.status === 'pass' ? 'green' : res.status === 'fail' ? 'red' : 'gold') : undefined}>
          <p className="small muted">Separates Quran, hadith, scholarly, historical and original content, and flags anything unverifiable.</p>
          <Button kind="primary" onClick={check} busy={busy} style={{ width: '100%' }}>Check story</Button>
          {res && <p style={{ marginTop: 12 }}>Overall: <Badge status={res.status}>{res.status}</Badge></p>}
          {res?.status === 'fail' && <Notice tone="red">A failed religious accuracy check blocks publishing.</Notice>}
        </Card>
      </div>
    </>
  );
}
