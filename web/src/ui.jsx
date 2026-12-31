import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { get } from './api.js';

// ------------------------------------------------------------------ data hooks
export function useApi(path, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: !!path });
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const n = ++seq.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await get(path);
      if (n === seq.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (n === seq.current) setState({ data: null, error, loading: false });
    }
  }, [path, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load, setData: (d) => setState((s) => ({ ...s, data: d })) };
}

/** Re-run `fn` every `ms` while `active` is true (for job/render progress). */
export function usePoll(fn, ms, active) {
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(fn, ms);
    return () => clearInterval(t);
  }, [fn, ms, active]);
}

// ------------------------------------------------------------------ toasts
const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((msg, kind = 'ok') => {
    const id = Math.random();
    setItems((x) => [...x, { id, msg, kind }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), kind === 'error' ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">{items.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.msg}</div>)}</div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/** Wrap an async action: busy flag, success toast, error toast with server reasons. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn, okMsg) => {
    setBusy(true);
    try {
      const r = await fn();
      if (okMsg) toast(typeof okMsg === 'function' ? okMsg(r) : okMsg);
      return r;
    } catch (e) {
      const extra = e.data?.reasons || e.data?.blockers || e.data?.issues?.map((i) => i.text);
      toast(`${e.message}${extra?.length ? ' — ' + extra.slice(0, 3).join(' ') : ''}`, 'error');
      return undefined;
    } finally {
      setBusy(false);
    }
  }, [toast]);
  return [run, busy];
}

// ------------------------------------------------------------------ formatting
export const num = (n) => (n == null ? '—' : Intl.NumberFormat('en', { notation: n >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(n));
export const pct = (x, d = 1) => (x == null ? '—' : `${(x * 100).toFixed(d)}%`);
export const money = (cents, cur = 'CAD') => (cents == null ? '—' : Intl.NumberFormat('en-CA', { style: 'currency', currency: cur }).format(cents / 100));
export const dt = (s) => (s ? new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const day = (s) => (s ? new Date(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : '—');
export const secs = (s) => (s == null ? '—' : `${Number(s).toFixed(1)}s`);

// ------------------------------------------------------------------ primitives
export function PageHeader({ title, subtitle, actions }) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="row gap">{actions}</div>}
    </header>
  );
}

export function Card({ title, subtitle, actions, children, className = '', tone }) {
  return (
    <section className={`card ${tone ? `tone-${tone}` : ''} ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p className="muted small">{subtitle}</p>}
          </div>
          {actions && <div className="row gap">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone }) {
  return (
    <div className={`stat ${tone ? `tone-${tone}` : ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

const TONES = {
  pass: 'green', ok: 'green', approved: 'green', published: 'green', verified: 'green', connected: 'green', done: 'green', concluded: 'blue', running: 'blue',
  in_review: 'gold', review: 'gold', needs_review: 'gold', scheduled: 'blue', rendering: 'blue', queued: 'blue', publishing: 'blue', retrying: 'gold', warn: 'gold', draft: 'grey', imported: 'blue',
  fail: 'red', failed: 'red', qc_failed: 'red', blocked: 'red', rejected: 'red', render_failed: 'red', unverified: 'gold', not_connected: 'grey', cancelled: 'grey', none: 'grey',
  permission_documented: 'green', licensed: 'green', public_domain: 'green', owner_original: 'green', permission_requested: 'gold',
};
export function Badge({ children, tone, status }) {
  const t = tone || TONES[status ?? children] || 'grey';
  return <span className={`badge b-${t}`}>{String(children ?? status).replace(/_/g, ' ')}</span>;
}

export function Button({ children, kind = 'secondary', busy, className = '', ...rest }) {
  return (
    <button className={`btn btn-${kind} ${className}`} disabled={busy || rest.disabled} {...rest}>
      {busy ? <span className="spinner" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function Field({ label, hint, children, wide }) {
  return (
    <label className={`field ${wide ? 'wide' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Select({ value, onChange, options, ...rest }) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...rest}>
      {options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>))}
    </select>
  );
}

export function Empty({ title, children, action }) {
  return (
    <div className="empty">
      <div className="empty-mark" aria-hidden>۞</div>
      <strong>{title}</strong>
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  );
}

export function Loading({ label = 'Loading…' }) {
  return <div className="loading"><span className="spinner" aria-hidden /> {label}</div>;
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="notice tone-red">
      <strong>Something went wrong.</strong> {error.message}
      {onRetry && <Button kind="ghost" onClick={onRetry}>Retry</Button>}
    </div>
  );
}

export function Notice({ tone = 'gold', title, children }) {
  return <div className={`notice tone-${tone}`}>{title && <strong>{title} </strong>}{children}</div>;
}

/** Renders loading/error/empty uniformly around an API result. */
export function Async({ q, empty, children }) {
  if (q.loading && !q.data) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (empty && (!q.data || (Array.isArray(q.data) && !q.data.length))) return empty;
  return children(q.data);
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => {
        const id = typeof t === 'string' ? t : t.id;
        return <button key={id} role="tab" aria-selected={value === id} className={value === id ? 'on' : ''} onClick={() => onChange(id)}>{typeof t === 'string' ? t : t.label}</button>;
      })}
    </div>
  );
}

export function Sheet({ open, onClose, title, children }) {
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head"><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function KV({ items }) {
  return <dl className="kv">{items.filter(Boolean).map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v ?? '—'}</dd></React.Fragment>)}</dl>;
}

export function Progress({ value }) {
  return <div className="progress"><div style={{ width: `${Math.round((value || 0) * 100)}%` }} /></div>;
}

/** Inline 9:16 video with poster; plays inline on iPhone. */
export function Video({ src, poster, className = '' }) {
  if (!src) return <div className={`video-ph ${className}`}><span>No render yet</span></div>;
  return <video className={`video ${className}`} src={src} poster={poster || undefined} controls playsInline preload="metadata" />;
}

/** Arabic Quran text — always from the verified DB, never typed by users. */
export function Arabic({ children, size }) {
  return <p className="arabic" dir="rtl" lang="ar" style={size ? { fontSize: size } : undefined}>{children}</p>;
}

export function QcReport({ qc }) {
  if (!qc) return <p className="muted">QC has not run yet.</p>;
  const cats = [...new Set(qc.checks.map((c) => c.category))];
  return (
    <div className="qc">
      <div className="row gap wrap">
        <Badge status={qc.status}>{qc.status}</Badge>
        {qc.publishBlocked ? <Badge tone="red">publishing blocked</Badge> : <Badge tone="green">no blockers</Badge>}
        {qc.media && <span className="muted small">{qc.media.width}×{qc.media.height} · {qc.media.fps} fps · {secs(qc.media.durationS)} · {Math.round((qc.media.videoBitrate || 0) / 1000)} kbps</span>}
      </div>
      {qc.blockers?.length > 0 && <Notice tone="red" title="Blockers:">{qc.blockers.join(' ')}</Notice>}
      {cats.map((c) => (
        <details key={c} open={qc.checks.some((x) => x.category === c && x.status !== 'pass')}>
          <summary><span className="cap">{c}</span> <span className="muted small">{qc.checks.filter((x) => x.category === c && x.status === 'pass').length}/{qc.checks.filter((x) => x.category === c).length} passed</span></summary>
          <ul className="checks">
            {qc.checks.filter((x) => x.category === c).map((x, i) => (
              <li key={i}><Badge status={x.status}>{x.status}</Badge><div><strong>{x.name}</strong>{x.blocking && x.status === 'fail' ? <span className="badge b-red tiny">blocking</span> : null}<p className="muted small">{x.detail}</p></div></li>
            ))}
          </ul>
        </details>
      ))}
      {qc.sync?.notes?.length > 0 && <Notice tone="blue" title="Sync:">{qc.sync.notes.join(' ')}</Notice>}
    </div>
  );
}

export function useLocalState(key, init) {
  const [v, setV] = useState(() => {
    try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : init; } catch { return init; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } }, [key, v]);
  return [v, setV];
}
