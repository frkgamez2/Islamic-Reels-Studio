import React, { useCallback, useEffect, useState } from 'react';
import { NavLink, Route, Routes, useLocation, Navigate } from 'react-router-dom';
import { get, post } from './api.js';
import { ToastProvider, Sheet, Loading, Button, Field, Notice, useAction } from './ui.jsx';
import Overview from './pages/Overview.jsx';
import Discovery from './pages/Discovery.jsx';
import Recitations from './pages/Recitations.jsx';
import Creator from './pages/Creator.jsx';
import Reminders from './pages/Reminders.jsx';
import Duas from './pages/Duas.jsx';
import Stories from './pages/Stories.jsx';
import Hadith from './pages/Hadith.jsx';
import Editor from './pages/Editor.jsx';
import ScriptStudio from './pages/ScriptStudio.jsx';
import Thumbnails from './pages/Thumbnails.jsx';
import Batch from './pages/Batch.jsx';
import Review from './pages/Review.jsx';
import Calendar from './pages/Calendar.jsx';
import Published from './pages/Published.jsx';
import Analytics from './pages/Analytics.jsx';
import Monetization from './pages/Monetization.jsx';
import Settings from './pages/Settings.jsx';

const I = {
  home: 'M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z',
  search: 'M11 4a7 7 0 105.3 11.6L21 20M11 4a7 7 0 010 14',
  mic: 'M12 3a3 3 0 013 3v6a3 3 0 01-6 0V6a3 3 0 013-3zM5 11a7 7 0 0014 0M12 18v3',
  film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 9h4M4 15h4M16 9h4M16 15h4',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z',
  hands: 'M7 11V6a1.5 1.5 0 013 0v5M10 10V4.5a1.5 1.5 0 013 0V10M13 10V5.5a1.5 1.5 0 013 0V13c0 4-2.5 7-6 7s-5-2-6-4l-1.5-3a1.5 1.5 0 012.6-1.5L7 13',
  book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 5v16M8 7h8',
  scroll: 'M7 4h11a2 2 0 012 2v1h-4M7 4a2 2 0 00-2 2v12a2 2 0 002 2h11a2 2 0 002-2v-1H9M7 4a2 2 0 012 2v12M9 9h6M9 13h6',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  image: 'M4 5h16v14H4zM4 15l4-4 5 5 3-3 4 4M15 9.5a1.5 1.5 0 100-.01',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5',
  check: 'M4 12l5 5L20 6',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  send: 'M4 12l16-8-6 16-3-7z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  coin: 'M12 3a9 9 0 110 18 9 9 0 010-18zM9 15c.5 1 1.5 1.5 3 1.5 2 0 3-1 3-2.2 0-3-6-1.6-6-4.4C9 8.7 10 8 12 8c1.4 0 2.4.5 3 1.4M12 6v2M12 16.5v1.5',
  gear: 'M12 9a3 3 0 110 6 3 3 0 010-6zM19.4 13a7.5 7.5 0 000-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 00-1.7-1L15 3.4h-4L10.7 6a7.6 7.6 0 00-1.7 1l-2.4-1-2 3.4L6.6 11a7.5 7.5 0 000 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 001.7 1l.3 2.6h4l.3-2.6a7.6 7.6 0 001.7-1l2.4 1 2-3.4z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
};
export const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={I[name]} /></svg>
);

export const NAV = [
  { group: 'Studio', items: [
    { to: '/', label: 'Overview', icon: 'home' },
    { to: '/discovery', label: 'Content Discovery', icon: 'search' },
    { to: '/recitations', label: 'Quran Recitations', icon: 'mic' },
    { to: '/create', label: 'Quran Video Creator', icon: 'film' },
    { to: '/reminders', label: 'Islamic Reminders', icon: 'heart' },
    { to: '/duas', label: 'Duas & Adhkar', icon: 'hands' },
    { to: '/stories', label: 'Islamic Stories', icon: 'scroll' },
    { to: '/hadith', label: 'Hadith Library', icon: 'book' },
  ] },
  { group: 'Production', items: [
    { to: '/editor', label: 'Video Editor', icon: 'edit' },
    { to: '/scripts', label: 'AI Script Studio', icon: 'sparkle' },
    { to: '/thumbnails', label: 'Thumbnail Studio', icon: 'image' },
    { to: '/batch', label: 'Batch Production', icon: 'layers' },
    { to: '/review', label: 'Review Queue', icon: 'check', badge: 'review' },
  ] },
  { group: 'Growth', items: [
    { to: '/calendar', label: 'Publishing Calendar', icon: 'calendar' },
    { to: '/published', label: 'Published Videos', icon: 'send' },
    { to: '/analytics', label: 'AI Manager & Analytics', icon: 'chart' },
    { to: '/monetization', label: 'Monetization', icon: 'coin' },
    { to: '/settings', label: 'Settings', icon: 'gear' },
  ] },
];
const ALL = NAV.flatMap((g) => g.items);
const TABS = ['/', '/create', '/review', '/analytics'];

function Brand() {
  return (
    <div className="brand">
      <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden><g fill="none" stroke="#d8b36a" strokeWidth="2.5"><rect x="16" y="16" width="32" height="32" /><rect x="16" y="16" width="32" height="32" transform="rotate(45 32 32)" /></g><circle cx="32" cy="32" r="5" fill="#d8b36a" /></svg>
      <div>Islamic Reels<small>Studio</small></div>
    </div>
  );
}

function Shell({ user, onLogout }) {
  const loc = useLocation();
  const [menu, setMenu] = useState(false);
  const [counts, setCounts] = useState({});
  const refreshCounts = useCallback(() => {
    get('/api/projects?status=in_review&limit=200').then((r) => setCounts({ review: r.length })).catch(() => {});
  }, []);
  useEffect(() => { refreshCounts(); setMenu(false); }, [loc.pathname, refreshCounts]);
  const current = ALL.find((i) => (i.to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(i.to)));
  return (
    <div className="app">
      <aside className="sidebar">
        <Brand />
        <nav className="nav" aria-label="Main">
          {NAV.map((g) => (
            <div key={g.group}>
              <div className="nav-group">{g.group}</div>
              {g.items.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.to === '/'} className={({ isActive }) => (isActive ? 'on' : '')}>
                  <Icon name={i.icon} />{i.label}{i.badge && counts[i.badge] ? <span className="count">{counts[i.badge]}</span> : null}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div style={{ padding: '18px 12px 0' }} className="small muted">
          <div className="truncate">{user.email}</div>
          <button className="btn btn-ghost btn-sm" style={{ padding: 0 }} onClick={onLogout}>Sign out</button>
        </div>
      </aside>
      <main className="main">
        <div className="topbar">
          <Brand />
          <span className="right small muted truncate" style={{ maxWidth: '40vw' }}>{current?.label}</span>
        </div>
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/discovery" element={<Discovery />} />
          <Route path="/recitations" element={<Recitations />} />
          <Route path="/recitations/:id" element={<Recitations />} />
          <Route path="/create" element={<Creator />} />
          <Route path="/reminders" element={<Reminders />} />
          <Route path="/duas" element={<Duas />} />
          <Route path="/stories" element={<Stories />} />
          <Route path="/hadith" element={<Hadith />} />
          <Route path="/editor" element={<Editor />} />
          <Route path="/editor/:id" element={<Editor />} />
          <Route path="/scripts" element={<ScriptStudio />} />
          <Route path="/thumbnails" element={<Thumbnails />} />
          <Route path="/batch" element={<Batch />} />
          <Route path="/review" element={<Review onChange={refreshCounts} />} />
          <Route path="/review/:id" element={<Review onChange={refreshCounts} />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/published" element={<Published />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/monetization" element={<Monetization />} />
          <Route path="/settings" element={<Settings onLogout={onLogout} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <nav className="tabbar" aria-label="Quick">
        {TABS.map((to) => {
          const i = ALL.find((x) => x.to === to);
          const on = to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(to);
          return (
            <NavLink key={to} to={to} className={on ? 'on' : ''}>
              <Icon name={i.icon} />{i.label.split(' ').slice(-1)[0] === 'Creator' ? 'Create' : i.label.split(' ')[0] === 'AI' ? 'Manager' : i.label.split(' ')[0]}
              {i.badge && counts[i.badge] ? <span className="dot">{counts[i.badge]}</span> : null}
            </NavLink>
          );
        })}
        <button onClick={() => setMenu(true)} className={menu ? 'on' : ''} aria-label="All pages"><Icon name="grid" />More</button>
      </nav>
      <Sheet open={menu} onClose={() => setMenu(false)} title="All pages">
        {NAV.map((g) => (
          <div key={g.group} style={{ marginBottom: 14 }}>
            <div className="nav-group" style={{ padding: 0 }}>{g.group}</div>
            <div className="menu-grid">
              {g.items.map((i) => <NavLink key={i.to} to={i.to} end={i.to === '/'} className={({ isActive }) => (isActive ? 'on' : '')}><Icon name={i.icon} />{i.label}</NavLink>)}
            </div>
          </div>
        ))}
        <Button kind="ghost" onClick={onLogout}>Sign out ({user.email})</Button>
      </Sheet>
    </div>
  );
}

function Auth({ status, onAuthed }) {
  const [form, setForm] = useState({ email: '', password: '', code: '' });
  const [run, busy] = useAction();
  const setup = !status.hasOwner;
  const submit = async (e) => {
    e.preventDefault();
    const r = await run(() => post(setup ? '/api/auth/setup' : '/api/auth/login', form));
    if (r?.user) onAuthed(r.user);
  };
  return (
    <div className="auth">
      <form className="card stack" onSubmit={submit}>
        <div className="row" style={{ justifyContent: 'center' }}><Brand /></div>
        <h1>{setup ? 'Create the owner account' : 'Welcome back'}</h1>
        <p className="muted small" style={{ textAlign: 'center' }}>{setup ? 'First run: enter the one-time setup code printed in the server log.' : 'Sign in to your private studio.'}</p>
        <Field label="Email"><input type="email" autoComplete="username" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Password" hint={setup ? 'At least 10 characters.' : null}><input type="password" autoComplete={setup ? 'new-password' : 'current-password'} required minLength={setup ? 10 : 1} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        {setup && <Field label="Setup code"><input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.trim() })} autoComplete="one-time-code" /></Field>}
        <Button kind="primary" type="submit" busy={busy}>{setup ? 'Create account' : 'Sign in'}</Button>
        {setup && <Notice tone="blue">This studio never asks for your social media passwords — platforms are connected with their official sign-in (OAuth) later.</Notice>}
      </form>
    </div>
  );
}

export default function App() {
  const [status, setStatus] = useState(null);
  const load = useCallback(() => get('/api/auth/status').then(setStatus).catch(() => setStatus({ hasOwner: true, user: null, offline: true })), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const h = () => setStatus((s) => (s ? { ...s, user: null } : s));
    window.addEventListener('irs:unauthorized', h);
    return () => window.removeEventListener('irs:unauthorized', h);
  }, []);
  const logout = async () => { await post('/api/auth/logout').catch(() => {}); setStatus((s) => ({ ...s, user: null })); };
  return (
    <ToastProvider>
      {!status ? <Loading /> : status.user ? <Shell user={status.user} onLogout={logout} /> : <Auth status={status} onAuthed={(user) => setStatus({ hasOwner: true, user })} />}
    </ToastProvider>
  );
}
