import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { patch, post } from '../api.js';
import { Async, Button, Card, Field, Notice, PageHeader, Select, Video, useAction, useApi } from '../ui.jsx';
import { HookPicker, PassagePicker, ProjectSelect, StyleSelect, TOPICS } from '../components.jsx';

export default function Editor() {
  const { id } = useParams();
  const nav = useNavigate();
  return (
    <>
      <PageHeader title="Video Editor" subtitle="Adjust passage, hook, reflection, visuals and camera — then re-render. Every change re-runs QC." />
      <Card><ProjectSelect value={id || ''} onChange={(v) => nav(v ? `/editor/${v}` : '/editor')} filter={(p) => !['published', 'scheduled'].includes(p.status)} label="Project to edit" /></Card>
      <div style={{ height: 14 }} />
      {id ? <EditProject key={id} id={id} /> : <Notice tone="blue">Choose a project above, or create one in the Quran Video Creator.</Notice>}
    </>
  );
}

function EditProject({ id }) {
  const nav = useNavigate();
  const q = useApi(`/api/projects/${id}`);
  const [s, setS] = useState(null);
  const [run, busy] = useAction();
  useEffect(() => {
    if (q.data?.spec.quran) {
      const sp = q.data.spec;
      setS({ title: q.data.title, topic: sp.topic || 'hope', style: sp.style || q.data.template, translation: sp.translation || 'en.sahih', quran: { surah: sp.quran.surah, from: sp.quran.from, to: sp.quran.to },
        hook: sp.hook || null, reflection: sp.reflection?.text || '', transliteration: !!sp.show?.transliteration, yawCenter: sp.yawCenter ?? '', wordHighlight: sp.wordHighlight || 'auto', includeBasmala: sp.quran.includeBasmala !== false });
    }
  }, [q.data]);
  if (q.data?.spec.story) return <Navigate to={`/stories?project=${id}`} replace />;
  if (!s) return <Async q={q}>{() => null}</Async>;
  const p = q.data;
  const set = (k) => (v) => setS((x) => ({ ...x, [k]: v }));
  const save = async (render) => {
    const spec = { topic: s.topic, style: s.style, translation: s.translation,
      quran: { ...p.spec.quran, surah: s.quran.surah, from: s.quran.from, to: s.quran.to, includeBasmala: s.includeBasmala },
      hook: s.hook?.text ? s.hook : undefined, reflection: s.reflection ? { text: s.reflection, label: 'Reflection' } : undefined,
      show: { ...(p.spec.show || {}), transliteration: s.transliteration }, yawCenter: s.yawCenter === '' ? undefined : Number(s.yawCenter), wordHighlight: s.wordHighlight };
    const r = await run(() => patch(`/api/projects/${id}`, { title: s.title, spec }), 'Saved');
    if (r && render) { if (await run(() => post(`/api/projects/${id}/render`), 'Rendering')) nav(`/review/${id}`); } else if (r) q.reload();
  };
  return (
    <div className="split">
      <div className="stack">
        <Card title="Passage"><PassagePicker value={s.quran} onChange={set('quran')} translation={s.translation} compact /></Card>
        <Card title="Opening hook"><HookPicker topic={s.topic} passage={s.quran} value={s.hook} onChange={set('hook')} /></Card>
        <Card title="Reflection"><textarea value={s.reflection} onChange={(e) => set('reflection')(e.target.value)} /></Card>
      </div>
      <div className="stack">
        <div className="video-col"><Video src={p.render?.status === 'done' ? p.render.videoUrl : null} poster={p.render?.posterUrl} /></div>
        <Card title="Look & options">
          <div className="form">
            <Field label="Title"><input value={s.title} onChange={(e) => set('title')(e.target.value)} /></Field>
            <Field label="Topic"><Select value={s.topic} onChange={set('topic')} options={TOPICS} /></Field>
            <StyleSelect value={s.style} onChange={set('style')} />
            <Field label="Camera direction (degrees)" hint="Leave empty for the style's curated framing."><input inputMode="numeric" value={s.yawCenter} onChange={(e) => set('yawCenter')(e.target.value)} /></Field>
            <Field label="Translation"><Select value={s.translation} onChange={set('translation')} options={[{ value: 'en.sahih', label: 'Saheeh International' }, { value: 'en.yusufali', label: 'Abdullah Yusuf Ali' }]} /></Field>
            <Field label="Word highlighting"><Select value={s.wordHighlight} onChange={set('wordHighlight')} options={[{ value: 'auto', label: 'When verified timing exists' }, { value: 'off', label: 'Off (verse-level only)' }]} /></Field>
            <label className="check"><input type="checkbox" checked={s.transliteration} onChange={(e) => set('transliteration')(e.target.checked)} /> Transliteration</label>
            {s.quran.from === 1 && <label className="check"><input type="checkbox" checked={s.includeBasmala} onChange={(e) => set('includeBasmala')(e.target.checked)} /> Include the Basmala (recitations starting at ayah 1)</label>}
          </div>
          <div className="row gap wrap" style={{ marginTop: 12 }}>
            <Button onClick={() => save(false)} busy={busy}>Save</Button>
            <Button kind="primary" onClick={() => save(true)} busy={busy}>Save & re-render</Button>
          </div>
          <p className="faint tiny" style={{ marginTop: 8 }}>Editing resets approval: the new render must be reviewed again.</p>
        </Card>
      </div>
    </div>
  );
}
