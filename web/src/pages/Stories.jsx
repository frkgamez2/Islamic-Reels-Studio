import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { patch, post } from '../api.js';
import { StyleSelect } from '../components.jsx';
import { Async, Badge, Button, Card, Field, Notice, PageHeader, Select, useAction, useApi, useLocalState } from '../ui.jsx';

const TYPES = [
  { value: 'history', label: 'Historical narration (needs references)' },
  { value: 'quran', label: 'Quran verse (by reference)' },
  { value: 'hadith', label: 'Hadith (from the library)' },
  { value: 'scholarly', label: 'Scholarly explanation (cited)' },
  { value: 'reflection', label: 'Your reflection (original)' },
];
const blank = (type) => ({ type, text: '', sources: '', disputed: false, disputedNoted: false, depictsProphet: false, surah: '', from: '', to: '', hadithId: '', attribution: '', source: '' });

const toApi = (b) => {
  if (b.type === 'history') return { type: 'history', text: b.text, sources: b.sources.split('\n').map((s) => s.trim()).filter(Boolean), disputed: b.disputed, disputedNoted: b.disputedNoted, depictsProphet: b.depictsProphet };
  if (b.type === 'quran') return { type: 'quran', surah: Number(b.surah), from: Number(b.from), to: Number(b.to || b.from) };
  if (b.type === 'hadith') return { type: 'hadith', hadithId: b.hadithId || undefined };
  if (b.type === 'scholarly') return { type: 'scholarly', text: b.text, attribution: b.attribution, source: b.source };
  return { type: 'reflection', text: b.text };
};
const withScene = (b) => ({ ...toApi(b), ...(b.style ? { style: b.style } : {}) });
const LOOK = { narration: { voice: 'af_heart', pace: 'calm' }, ambience: 'wind', scenes: 'auto', transitionSound: true };
const fromApi = (b) => ({ ...blank(b.type), ...b, sources: (b.sources || []).join('\n') });

/** A new story is a draft on this device; an existing story project is opened with ?project=id. */
export default function Stories() {
  const pid = useSearchParams()[0].get('project');
  return pid ? <SavedStory key={pid} id={pid} /> : <DraftStory />;
}
function DraftStory() {
  const [story, setStory] = useLocalState('irs.story', { title: '', blocks: [blank('history')] });
  return <StoryForm story={story} setStory={setStory} />;
}
function SavedStory({ id }) {
  const q = useApi(`/api/projects/${id}`);
  return <Async q={q}>{(p) => (p.spec.story ? <EditStory p={p} /> : <Notice tone="red">This project is not a story.</Notice>)}</Async>;
}
function EditStory({ p }) {
  const [story, setStory] = useState({ title: p.spec.story.title, blocks: p.spec.story.blocks.map(fromApi), style: p.spec.style, ambience: p.spec.ambience || 'none', narration: p.spec.narration || { voice: '' }, scenes: p.spec.scenes || 'single', transitionSound: !!p.spec.transitionSound });
  return <StoryForm story={story} setStory={setStory} id={p.id} />;
}

/** Story planner: each part of a story is a typed block checked by the Islamic Accuracy Engine. */
function StoryForm({ story: saved, setStory, id }) {
  const story = { ...LOOK, ...saved };
  const voices = useApi('/api/voices');
  const looks = useApi('/api/styles');
  const nav = useNavigate();
  const [res, setRes] = useState(null);
  const [run, busy] = useAction();
  const upd = (i, patch) => setStory({ ...story, blocks: story.blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)) });
  const check = async () => { const r = await run(() => post('/api/accuracy/check', { blocks: story.blocks.map(toApi) })); if (r) setRes(r); };
  const render = async () => {
    const spec = { story: { title: story.title.trim(), blocks: story.blocks.map(withScene) }, style: story.style || 'night-sky', ambience: story.ambience,
      narration: story.narration.voice ? story.narration : null, scenes: story.scenes, transitionSound: story.transitionSound };
    const r = await run(async () => {
      if (!id) return (await post('/api/projects', { title: spec.story.title, format: 'story', spec, render: true })).project;
      const p = await patch(`/api/projects/${id}`, { title: spec.story.title, spec });
      await post(`/api/projects/${id}/render`);
      return p;
    }, 'Rendering');
    if (r) nav(`/review/${r.id}`);
  };
  return (
    <>
      <PageHeader title="Islamic Stories" subtitle="Plan stories of the Prophets, Companions and Islamic history as clearly separated, sourced parts." />
      <Notice tone="blue">Prophets are never depicted. Disputed accounts must say so. Every part shows its source on screen, and you confirm the sources when you approve the video. New drafts are saved on this device.</Notice>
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
                <Field label="Scene for this part"><Select value={b.style || ''} onChange={(style) => upd(i, { style })} options={[{ value: '', label: 'Automatic' }, ...(looks.data || []).filter((s) => s.kind !== 'video').map((s) => ({ value: s.id, label: s.name }))]} /></Field>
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
          <div className="form" style={{ marginTop: 12 }}>
            <StyleSelect value={story.style || 'night-sky'} onChange={(style) => setStory({ ...story, style })} />
            <label className="check"><input type="checkbox" checked={story.scenes === 'auto'} onChange={(e) => setStory({ ...story, scenes: e.target.checked ? 'auto' : 'single' })} /> Change the scene as the story moves</label>
            <Field label="Narration voice" hint="An AI voice reads your narration. It never reads the Quran or a hadith, and the video says it is AI."><Select value={story.narration.voice} onChange={(voice) => setStory({ ...story, narration: { ...story.narration, voice } })} options={[{ value: '', label: 'No voice (text only)' }, ...(voices.data || []).map((v) => ({ value: v.id, label: `${v.name} · ${v.about}` }))]} /></Field>
            {story.narration.voice && <>
              <audio key={story.narration.voice} src={`/voices/${story.narration.voice}.mp3`} controls preload="none" style={{ width: '100%' }} aria-label="Voice sample" />
              <Field label="Pace"><Select value={story.narration.pace || 'calm'} onChange={(pace) => setStory({ ...story, narration: { ...story.narration, pace } })} options={[{ value: 'calm', label: 'Calm' }, { value: 'natural', label: 'Natural' }]} /></Field>
            </>}
            <Field label="Ambience" hint="Quiet under the voice, and silent while a verse is on screen."><Select value={story.ambience} onChange={(ambience) => setStory({ ...story, ambience })} options={[{ value: 'none', label: 'Silence' }, { value: 'rain', label: 'Soft rain (synthesised)' }, { value: 'ocean', label: 'Ocean (synthesised)' }, { value: 'wind', label: 'Soft wind (synthesised)' }]} /></Field>
            <label className="check"><input type="checkbox" checked={story.transitionSound} onChange={(e) => setStory({ ...story, transitionSound: e.target.checked })} /> Soft sound when the scene changes</label>
            <Button kind="success" onClick={render} busy={busy} disabled={!story.title.trim() || !story.blocks.length}>{id ? 'Save & re-render' : 'Create story video'}</Button>
          </div>
          {res && <p style={{ marginTop: 12 }}>Overall: <Badge status={res.status}>{res.status}</Badge></p>}
          {res?.status === 'fail' && <Notice tone="red">A failed religious accuracy check blocks publishing.</Notice>}
        </Card>
      </div>
    </>
  );
}
