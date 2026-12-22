import React, { useEffect, useRef, useState } from 'react';
import { get, put, uploadAudio } from '../api.js';
import { Button, Card, Field, Notice, Sheet, useAction } from '../ui.jsx';

/** Upload a recording the owner has permission to use. Uploading does not grant any rights. */
export function UploadRecording({ reciter, onSaved }) {
  const [surah, setSurah] = useState('');
  const [file, setFile] = useState(null);
  const [run, busy] = useAction();
  const ok = file && Number(surah) >= 1 && Number(surah) <= 114;
  const send = async () => {
    const s = await run(() => uploadAudio(`/api/recordings?reciter=${encodeURIComponent(reciter.id)}&surah=${Number(surah)}`, file), 'Uploaded. Now mark the ayahs');
    if (s) { setFile(null); onSaved(s); }
  };
  return (
    <Card title="Upload a recording" subtitle="One surah, or part of one, that you have permission to use. Publishing stays blocked until you record that permission.">
      <div className="form">
        <Field label="Surah number"><input inputMode="numeric" value={surah} onChange={(e) => setSurah(e.target.value.replace(/\D/g, ''))} /></Field>
        <Field label="Audio file" hint="MP3, M4A, WAV, FLAC or OGG, up to 200 MB."><input type="file" accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg" onChange={(e) => setFile(e.target.files[0] || null)} /></Field>
        <Button kind="primary" onClick={send} busy={busy} disabled={!ok}>Upload</Button>
      </div>
    </Card>
  );
}

const secs = (ms) => (ms / 1000).toFixed(2);

/** Mark where each ayah starts and ends by ear. Nothing is detected or guessed. */
export function AyahMarks({ source, onClose }) {
  const [data, setData] = useState(null);
  const [from, setFrom] = useState(1);
  const [marks, setMarks] = useState([]); // [{ startMs, endMs|null }]
  const [run, busy] = useAction();
  const audio = useRef(null);
  const stopAt = useRef(null);
  const load = (d) => { setData(d); if (d.marks.length) { setFrom(d.marks[0].ayah); setMarks(contiguous(d.marks)); } };
  useEffect(() => { run(() => get(`/api/sources/${encodeURIComponent(source.id)}/ayah-marks`)).then((d) => d && load(d)); }, [source.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = marks.length > 0 && marks[marks.length - 1].endMs == null;
  const next = Number(from) + marks.length - (open ? 1 : 0);
  const mark = () => {
    const t = Math.round(audio.current.currentTime * 1000);
    setMarks((m) => (open ? [...m.slice(0, -1), { ...m[m.length - 1], endMs: t }] : [...m, { startMs: t, endMs: null }]));
  };
  const nudge = (i, key, by) => setMarks((m) => m.map((x, j) => (j === i ? { ...x, [key]: Math.max(0, x[key] + by) } : x)));
  const play = (m) => { audio.current.currentTime = m.startMs / 1000; stopAt.current = m.endMs / 1000; audio.current.play(); };
  const onTime = () => { if (stopAt.current != null && audio.current.currentTime >= stopAt.current) { audio.current.pause(); stopAt.current = null; } };
  const save = async () => {
    const d = await run(() => put(`/api/sources/${encodeURIComponent(source.id)}/ayah-marks`, { from: Number(from), marks }), 'Ayah times saved');
    if (d) setData(d);
  };
  return (
    <Sheet open onClose={onClose} title={`Mark ayahs · ${source.title}`}>
      {data && (
        <div className="stack">
          <Notice tone="blue">Play the recording. Tap when an ayah <strong>starts</strong>, and again when it <strong>ends</strong>. Then play each ayah back and adjust it until no letter is cut off.</Notice>
          <Field label="First ayah you will mark"><input inputMode="numeric" value={from} disabled={marks.length > 0} onChange={(e) => setFrom(e.target.value.replace(/\D/g, ''))} /></Field>
          <audio ref={audio} src={data.url} preload="auto" controls onTimeUpdate={onTime} style={{ width: '100%' }} />
          <Button kind="primary" onClick={mark} disabled={!from || next > data.ayahCount} style={{ minHeight: 56 }}>
            {next > data.ayahCount ? 'All ayahs marked' : `Ayah ${next} ${open ? 'ends' : 'starts'} now`}
          </Button>
          {marks.map((m, i) => (
            <div key={i} className="row gap wrap">
              <strong>{data.surah}:{Number(from) + i}</strong>
              {['startMs', 'endMs'].filter((k) => m[k] != null).map((k) => (
                <span key={k} className="row gap">
                  <Button className="btn-sm" aria-label={`Ayah ${Number(from) + i} ${k === 'startMs' ? 'start' : 'end'} earlier`} onClick={() => nudge(i, k, -50)}>−</Button>
                  <span className="small">{secs(m[k])} s</span>
                  <Button className="btn-sm" aria-label={`Ayah ${Number(from) + i} ${k === 'startMs' ? 'start' : 'end'} later`} onClick={() => nudge(i, k, 50)}>+</Button>
                </span>
              ))}
              {m.endMs != null && <Button className="btn-sm" onClick={() => play(m)}>Play</Button>}
            </div>
          ))}
          <div className="row gap wrap">
            <Button kind="ghost" onClick={() => setMarks((m) => m.slice(0, -1))} disabled={!marks.length}>Remove last</Button>
            <Button kind="success" onClick={save} busy={busy} disabled={!marks.length || open}>Save ayah times</Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** The first unbroken run of saved ayahs, so row numbers always match the ayahs. */
function contiguous(rows) {
  const n = rows.findIndex((r, i) => r.ayah !== rows[0].ayah + i);
  return (n < 0 ? rows : rows.slice(0, n)).map(({ startMs, endMs }) => ({ startMs, endMs }));
}
