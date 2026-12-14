import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { post } from '../api.js';
import { Button, Card, Field, Notice, PageHeader, Select, useAction, useApi } from '../ui.jsx';
import { HookPicker, PassagePicker, SourceSelect, StyleSelect, TOPICS } from '../components.jsx';

/**
 * Shared project builder used by the Quran Video Creator, Islamic Reminders and Duas pages.
 * `formats` restricts which templates are offered.
 */
export function ProjectBuilder({ formats, initial, defaultTitle }) {
  const nav = useNavigate();
  const fq = useApi('/api/formats');
  const allowed = (fq.data || []).filter((f) => !formats || formats.includes(f.id));
  const [s, setS] = useState({
    format: initial?.format || formats?.[0] || 'recitation-arabic-english', topic: initial?.topic || 'patience', style: initial?.style || 'night-sky',
    translation: 'en.sahih', quran: initial?.quran || { surah: 94, from: 5, to: 6 }, sourceId: '', hook: null, reflection: initial?.reflection || '',
    title: '', transliteration: false, ambience: 'none', fps: 30,
  });
  const [hookSetId, setHookSetId] = useState(null);
  const [run, busy] = useAction();
  const fmt = allowed.find((f) => f.id === s.format);
  const set = (k) => (v) => setS((x) => ({ ...x, [k]: v }));
  const title = s.title || defaultTitle?.(s) || `${TOPICS.find((t) => t.value === s.topic)?.label} · ${s.quran.surah}:${s.quran.from}${s.quran.to > s.quran.from ? '–' + s.quran.to : ''}`;
  const spec = useMemo(() => ({
    topic: s.topic, style: s.style, translation: s.translation,
    quran: { surah: s.quran.surah, from: s.quran.from, to: s.quran.to, ...(fmt?.recitation ? { sourceId: s.sourceId } : {}) },
    ...(fmt?.hook && s.hook?.text ? { hook: s.hook } : {}),
    ...(fmt?.reflection && s.reflection ? { reflection: { text: s.reflection, label: 'Reflection' } } : {}),
    ...(s.transliteration ? { show: { transliteration: true } } : {}),
    ...(!fmt?.recitation ? { ambience: s.ambience } : {}),
  }), [s, fmt]);
  const create = async () => {
    const r = await run(() => post('/api/projects', { title, format: s.format, spec, hookSetId, render: true }), 'Project created — rendering started');
    if (r) nav(`/review/${r.project.id}`);
  };
  return (
    <div className="split">
      <div className="stack">
        <Card title="1 · Passage" subtitle="Text and translation always come from the verified database.">
          <PassagePicker value={s.quran} onChange={set('quran')} translation={s.translation} />
        </Card>
        {fmt?.hook && (
          <Card title="Opening hook" subtitle="The first 1–3 seconds. 10+ candidates scored for curiosity, emotion, clarity, relevance and retention.">
            <HookPicker topic={s.topic} passage={s.quran} value={s.hook} onChange={set('hook')} onSet={setHookSetId} />
          </Card>
        )}
        {fmt?.reflection && (
          <Card title="Short reflection" subtitle="Your own words — shown labelled as a reflection, never as scripture.">
            <textarea value={s.reflection} onChange={(e) => set('reflection')(e.target.value)} placeholder="e.g. Ease does not wait at the end of hardship. It walks beside it." />
          </Card>
        )}
      </div>
      <div className="stack">
        <Card title="2 · Format & style">
          <div className="form">
            <Field label="Format"><Select value={s.format} onChange={set('format')} options={allowed.map((f) => ({ value: f.id, label: f.name }))} /></Field>
            <Field label="Topic"><Select value={s.topic} onChange={set('topic')} options={TOPICS} /></Field>
            {fmt?.recitation && <SourceSelect value={s.sourceId} onChange={set('sourceId')} />}
            <StyleSelect value={s.style} onChange={set('style')} />
            <Field label="Translation"><Select value={s.translation} onChange={set('translation')} options={[{ value: 'en.sahih', label: 'Saheeh International (licence: check for commercial use)' }, { value: 'en.yusufali', label: 'Abdullah Yusuf Ali (1934)' }]} /></Field>
            {fmt && !fmt.show.transliteration && <label className="check"><input type="checkbox" checked={s.transliteration} onChange={(e) => set('transliteration')(e.target.checked)} /> Show transliteration</label>}
            {fmt && !fmt.recitation && <Field label="Ambience (text-only reels)"><Select value={s.ambience} onChange={set('ambience')} options={[{ value: 'none', label: 'Silence' }, { value: 'rain', label: 'Soft rain (synthesised)' }, { value: 'ocean', label: 'Ocean (synthesised)' }]} /></Field>}
            <Field label="Title (internal)"><input value={s.title} onChange={(e) => set('title')(e.target.value)} placeholder={title} /></Field>
          </div>
          {fmt?.recitation && <Notice tone="blue">No music or sound is ever added under a recitation.</Notice>}
          {fmt?.wordHighlight === 'required' && <Notice tone="gold">Word-by-word highlighting needs verified word timing for every ayah (tap-sync or a cited timing file). Without it, QC fails this format.</Notice>}
          <Button kind="primary" onClick={create} busy={busy} disabled={!fmt || (fmt.recitation && !s.sourceId)} style={{ width: '100%', marginTop: 8 }}>Create & render 1080×1920</Button>
          <p className="faint tiny" style={{ marginTop: 8 }}>The finished video goes to the Review Queue with a full QC report. Nothing is published.</p>
        </Card>
      </div>
    </div>
  );
}

export default function Creator() {
  return (
    <>
      <PageHeader title="Quran Video Creator" subtitle="Cinematic recitation reels with premium Arabic and English subtitles, reciter attribution and verified references." />
      <ProjectBuilder formats={['recitation-arabic-english', 'recitation-hook', 'recitation-reflection', 'recitation-arabic', 'recitation-wbw', 'verse-explanation']} />
    </>
  );
}
