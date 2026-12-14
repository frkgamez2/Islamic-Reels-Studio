import React, { useEffect, useRef, useState } from 'react';
import { get, post, put } from '../api.js';
import { Badge, Button, Field, Notice, Sheet, useAction } from '../ui.jsx';

/**
 * Human word-timing tool. The reviewer listens and taps once at the start of each word.
 * Marks are saved as human-verified. Imported timing files must name their origin + license.
 * Nothing here guesses timestamps.
 */
export default function TapSync({ source, onClose }) {
  const [ref, setRef] = useState({ surah: 94, ayah: 5 });
  const [data, setData] = useState(null);
  const [marks, setMarks] = useState([]);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const audio = useRef(null);
  const [run, busy] = useAction();
  const [imp, setImp] = useState({ json: '', origin: '', license: '' });

  const load = async () => {
    const r = await run(() => get(`/api/sources/${encodeURIComponent(source.id)}/ayah-audio?surah=${ref.surah}&ayah=${ref.ayah}`));
    if (r) { setData(r); setMarks([]); }
  };
  useEffect(() => {
    const a = audio.current;
    if (!a) return undefined;
    let raf;
    const tick = () => { setT(a.currentTime * 1000); raf = requestAnimationFrame(tick); };
    const onPlay = () => { setPlaying(true); raf = requestAnimationFrame(tick); };
    const onStop = () => { setPlaying(false); cancelAnimationFrame(raf); };
    a.addEventListener('play', onPlay); a.addEventListener('pause', onStop); a.addEventListener('ended', onStop);
    return () => { a.removeEventListener('play', onPlay); a.removeEventListener('pause', onStop); a.removeEventListener('ended', onStop); cancelAnimationFrame(raf); };
  }, [data]);

  const start = () => { setMarks([]); audio.current.currentTime = 0; audio.current.play(); };
  const tap = () => { if (playing && data && marks.length < data.words.length) setMarks((m) => [...m, Math.round(audio.current.currentTime * 1000)]); };
  const complete = data && marks.length === data.words.length;
  const save = async () => {
    const dur = Math.round(audio.current.duration * 1000);
    const payload = marks.map((s, i) => ({ startMs: s, endMs: i < marks.length - 1 ? marks[i + 1] : dur }));
    if (await run(() => put(`/api/sources/${encodeURIComponent(source.id)}/timings/${ref.surah}/${ref.ayah}`, { marks: payload }), 'Saved as human-verified word timing')) load();
  };
  const importFile = async () => {
    let parsed;
    try { parsed = JSON.parse(imp.json); } catch { return run(async () => { throw new Error('Timing file is not valid JSON'); }); }
    const r = await run(() => post(`/api/sources/${encodeURIComponent(source.id)}/timings/import`, { data: parsed, origin: imp.origin, license: imp.license }), (x) => `Imported ${x.imported} segments${x.rejected.length ? `, rejected ${x.rejected.length}` : ''}`);
    if (r) load();
  };
  const current = marks.length ? marks.length - 1 : -1;
  const liveIdx = data?.timing?.words?.length && !marks.length ? data.timing.words.findIndex((w) => t >= w.startMs && t < w.endMs) : current;

  return (
    <Sheet open onClose={onClose} title={`Word timing · ${source.title}`}>
      <div className="stack">
        <div className="row gap">
          <Field label="Surah"><input inputMode="numeric" value={ref.surah} onChange={(e) => setRef({ ...ref, surah: Number(e.target.value) || '' })} /></Field>
          <Field label="Ayah"><input inputMode="numeric" value={ref.ayah} onChange={(e) => setRef({ ...ref, ayah: Number(e.target.value) || '' })} /></Field>
          <Button onClick={load} busy={busy} style={{ alignSelf: 'flex-end' }}>Load</Button>
        </div>
        {data && (
          <>
            <div className="row gap">Current timing: <Badge status={data.timing.status}>{data.timing.status}</Badge>{data.timing.coverage != null && <span className="muted small">{Math.round(data.timing.coverage * 100)}% of words</span>}</div>
            <audio ref={audio} src={data.url} preload="auto" controls style={{ width: '100%' }} />
            <div className="wbw" dir="rtl" lang="ar">
              {data.words.map((w, i) => <span key={i} className={i < liveIdx ? 'done' : i === liveIdx ? 'now' : ''}>{w.text}</span>)}
            </div>
            <Notice tone="blue">Press <strong>Start</strong>, then tap <strong>Mark word</strong> exactly as each word begins ({marks.length}/{data.words.length}). Saved timing counts as human-verified, so only save when it is right.</Notice>
            <div className="row gap wrap">
              <Button onClick={start}>Start</Button>
              <Button kind="primary" onClick={tap} disabled={!playing || complete} style={{ minWidth: 160, minHeight: 56 }}>Mark word {Math.min(marks.length + 1, data.words.length)}</Button>
              <Button kind="success" onClick={save} disabled={!complete} busy={busy}>Save verified timing</Button>
            </div>
            {data.timing.status === 'imported' && (
              <Button onClick={async () => { if (await run(() => post(`/api/sources/${encodeURIComponent(source.id)}/timings/${ref.surah}/${ref.ayah}/confirm`), 'Imported timing confirmed')) load(); }}>I listened — confirm imported timing</Button>
            )}
          </>
        )}
        <details>
          <summary className="small">Import a cited timing file (quran-align JSON)</summary>
          <div className="form" style={{ marginTop: 10 }}>
            <Field label="Origin" hint="Where the file comes from (project / URL)."><input value={imp.origin} onChange={(e) => setImp({ ...imp, origin: e.target.value })} /></Field>
            <Field label="License"><input value={imp.license} onChange={(e) => setImp({ ...imp, license: e.target.value })} placeholder="e.g. CC BY 4.0" /></Field>
            <Field label="JSON" hint="[{ surah, ayah, segments: [[wordStart, wordEnd, startMs, endMs], …] }] — relative to this recording's per-ayah files."><textarea value={imp.json} onChange={(e) => setImp({ ...imp, json: e.target.value })} /></Field>
            <Button onClick={importFile} busy={busy} disabled={!imp.json || !imp.origin || !imp.license}>Import</Button>
          </div>
        </details>
      </div>
    </Sheet>
  );
}
