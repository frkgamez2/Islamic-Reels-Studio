import React, { useState } from 'react';
import { del, post, put } from '../api.js';
import { Async, Badge, Button, Card, Field, Notice, PageHeader, Select, Stat, Tabs, money, num, useAction, useApi } from '../ui.jsx';

const CANADA = { available: ['Available in Canada', 'green'], not_listed: ['Canada not listed', 'red'], verify: ['Verify for Canada', 'gold'] };

export default function Monetization() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [tab, setTab] = useState('overview');
  const q = useApi(`/api/monetization?month=${month}`);
  return (
    <>
      <PageHeader title="Monetization" subtitle="Your actual income and costs, eligibility for programs in Canada, and ethical partnerships. Nothing is projected or guaranteed."
        actions={<input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" style={{ width: 170 }} />} />
      <Tabs tabs={[{ id: 'overview', label: 'Overview' }, { id: 'programs', label: 'Programs (Canada)' }, { id: 'ledger', label: 'Ledger' }, { id: 'partners', label: 'Sponsors & affiliates' }]} value={tab} onChange={setTab} />
      <Async q={q}>
        {(d) => (
          <>
            {tab === 'overview' && <Overview d={d} reload={q.reload} />}
            {tab === 'programs' && <Programs d={d} />}
            {tab === 'ledger' && <Ledger d={d} reload={q.reload} />}
            {tab === 'partners' && <Partners d={d} reload={q.reload} />}
          </>
        )}
      </Async>
    </>
  );
}

function Overview({ d, reload }) {
  const target = d.target?.revenue_target_cents;
  const [t, setT] = useState(target ? target / 100 : 10000);
  const [run, busy] = useAction();
  return (
    <div className="stack">
      <div className="grid g4">
        <Stat label="Income" value={money(d.incomeCents)} tone="green" />
        <Stat label="Costs" value={money(d.expenseCents)} />
        <Stat label="Profit" value={money(d.profitCents)} tone={d.profitCents < 0 ? 'red' : undefined} />
        <Stat label="Videos published" value={num(d.videosPublished)} />
      </div>
      <Card title="Monthly goal" subtitle="A goal to track against — not a forecast.">
        {target ? <>
          <div className="bar"><div style={{ width: `${Math.min(100, (d.incomeCents / target) * 100)}%` }} /></div>
          <p className="small muted">{money(d.incomeCents)} of {money(target)} ({((d.incomeCents / target) * 100).toFixed(1)}%)</p>
        </> : <p className="muted small">No goal set for {d.month}.</p>}
        <div className="row gap" style={{ marginTop: 8 }}>
          <input inputMode="decimal" value={t} onChange={(e) => setT(e.target.value)} aria-label="Goal (CAD)" style={{ maxWidth: 180 }} />
          <Button busy={busy} onClick={async () => { if (await run(() => put(`/api/targets/${d.month}`, { revenue: Number(t) }), 'Goal saved')) reload(); }}>Set goal (CAD)</Button>
        </div>
        <Notice tone="gold">Reaching $10k+/month depends on audience size, eligibility, sponsorship demand and products — the studio tracks progress honestly but cannot promise any income.</Notice>
      </Card>
      <div className="grid g2">
        <Card title="Income by source">{d.bySource.length ? d.bySource.map((s) => <p key={s.source} className="small row between"><span>{s.source}</span><strong>{money(s.cents)}</strong></p>) : <p className="muted">No income recorded this month.</p>}</Card>
        <Card title="RPM (from your real numbers)">{d.rpm.length ? d.rpm.map((r) => <p key={r.platform} className="small">{r.platform}: {r.rpm != null ? `${money(Math.round(r.rpm * 100))} per 1,000 views` : 'no view data for this month'}</p>) : <p className="muted">RPM appears when you record platform payouts and have view data for the same month.</p>}</Card>
      </div>
      <Card title="History">{d.history.length ? <div className="table-wrap"><table><thead><tr><th>Month</th><th>Income</th><th>Costs</th><th>Profit</th></tr></thead><tbody>{d.history.map((h) => <tr key={h.month}><td>{h.month}</td><td>{money(h.income)}</td><td>{money(h.expenses)}</td><td>{money(h.income - h.expenses)}</td></tr>)}</tbody></table></div> : <p className="muted">No entries yet.</p>}</Card>
    </div>
  );
}

function Programs({ d }) {
  return (
    <div className="stack">
      <Notice tone="blue">Program rules change often. These were last checked {d.programs[0]?.checked}; confirm in each platform's dashboard before planning around them.</Notice>
      <div className="grid g2">{d.programs.map((p) => (
        <Card key={p.id} title={p.name} subtitle={p.platform} actions={<Badge tone={CANADA[p.canada][1]}>{CANADA[p.canada][0]}</Badge>}>
          <p className="small"><strong>Requirements:</strong> {p.requirements}</p>
          <p className="small"><strong>Revenue:</strong> {p.revenue}</p>
          <p className="faint tiny">Source: {/^https?:/.test(p.source) ? <a href={p.source} target="_blank" rel="noreferrer">{p.source}</a> : p.source}</p>
        </Card>))}</div>
    </div>
  );
}

function Ledger({ d, reload }) {
  const [f, setF] = useState({ date: new Date().toISOString().slice(0, 10), kind: 'income', source: '', platform: '', amount: '', notes: '', evidence: '' });
  const [run, busy] = useAction();
  return (
    <div className="split">
      <Card title={`Entries · ${d.month}`}>{d.entries.length ? <ul className="list">{d.entries.map((e) => (
        <li key={e.id}><div className="grow"><strong>{e.source}</strong> <span className="muted small">{e.date} {e.platform ? `· ${e.platform}` : ''}</span><div className="muted small">{e.notes}</div></div>
          <span style={{ color: e.kind === 'income' ? 'var(--green)' : 'var(--red)' }}>{e.kind === 'income' ? '+' : '−'}{money(e.amount_cents, e.currency)}</span>
          <Button className="btn-sm" kind="ghost" busy={busy} onClick={async () => { if (await run(() => del(`/api/revenue/${e.id}`), 'Deleted')) reload(); }}>Delete</Button></li>))}</ul> : <p className="muted">No entries this month.</p>}</Card>
      <Card title="Add entry">
        <div className="form">
          <Field label="Type"><Select value={f.kind} onChange={(v) => setF({ ...f, kind: v })} options={['income', 'expense']} /></Field>
          <Field label="Date"><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Source"><input value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} placeholder="YouTube AdSense / Sponsor / Product" /></Field>
          <Field label="Platform (for RPM)"><Select value={f.platform} onChange={(v) => setF({ ...f, platform: v })} options={['', 'youtube', 'tiktok', 'instagram', 'facebook']} /></Field>
          <Field label="Amount (CAD)"><input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label="Evidence" hint="Payout statement / invoice reference."><input value={f.evidence} onChange={(e) => setF({ ...f, evidence: e.target.value })} /></Field>
          <Field label="Notes"><input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
          <Button kind="primary" busy={busy} onClick={async () => { if (await run(() => post('/api/revenue', { ...f, platform: f.platform || null }), 'Saved')) { setF({ ...f, amount: '', notes: '', evidence: '' }); reload(); } }}>Add</Button>
        </div>
      </Card>
    </div>
  );
}

function Partners({ d, reload }) {
  const blank = { company: '', contact: '', stage: 'prospect', value: '', notes: '', ethics_check: {} };
  const [s, setS] = useState(blank);
  const [a, setA] = useState({ program: '', url: '', notes: '', ethics_check: {} });
  const [run, busy] = useAction();
  const Ethics = ({ v, on, items }) => <div className="stack">{items.map((e) => <label key={e} className="check small"><input type="checkbox" checked={!!v[e]} onChange={(x) => on({ ...v, [e]: x.target.checked })} />{e}</label>)}</div>;
  return (
    <div className="stack">
      <div className="grid g2">
        <Card title="Sponsors">{d.sponsors.length ? <ul className="list">{d.sponsors.map((x) => <li key={x.id}><span className="grow"><strong>{x.company}</strong><div className="muted small">{x.contact} · {money(x.value_cents)}</div></span><Badge status={x.stage === 'paid' ? 'done' : 'draft'}>{x.stage}</Badge><Button className="btn-sm" onClick={() => setS({ ...x, value: x.value_cents != null ? x.value_cents / 100 : '' })}>Edit</Button></li>)}</ul> : <p className="muted">No sponsors yet.</p>}</Card>
        <Card title="Affiliates">{d.affiliates.length ? <ul className="list">{d.affiliates.map((x) => <li key={x.id}><span className="grow"><strong>{x.program}</strong><div className="muted small">{x.clicks} clicks · {x.conversions} conversions · {money(x.revenue_cents)}</div></span></li>)}</ul> : <p className="muted">No affiliate programs yet.</p>}</Card>
      </div>
      <div className="grid g2">
        <Card title={s.id ? 'Edit sponsor' : 'Add sponsor'} subtitle="The ethics checklist must be complete before a deal can be agreed.">
          <div className="form">
            <Field label="Company"><input value={s.company} onChange={(e) => setS({ ...s, company: e.target.value })} /></Field>
            <Field label="Contact"><input value={s.contact || ''} onChange={(e) => setS({ ...s, contact: e.target.value })} /></Field>
            <Field label="Stage"><Select value={s.stage} onChange={(v) => setS({ ...s, stage: v })} options={['prospect', 'contacted', 'negotiating', 'agreed', 'delivered', 'paid', 'declined']} /></Field>
            <Field label="Value (CAD)"><input inputMode="decimal" value={s.value} onChange={(e) => setS({ ...s, value: e.target.value })} /></Field>
            <Ethics v={s.ethics_check || {}} on={(v) => setS({ ...s, ethics_check: v })} items={d.ethicsChecklist} />
            <Button kind="primary" busy={busy} onClick={async () => { if (await run(() => post('/api/sponsors', { ...s, value: s.value === '' ? null : Number(s.value) }), 'Saved')) { setS(blank); reload(); } }}>Save sponsor</Button>
          </div>
        </Card>
        <Card title="Add affiliate program">
          <div className="form">
            <Field label="Program"><input value={a.program} onChange={(e) => setA({ ...a, program: e.target.value })} /></Field>
            <Field label="URL"><input value={a.url} onChange={(e) => setA({ ...a, url: e.target.value })} /></Field>
            <Ethics v={a.ethics_check} on={(v) => setA({ ...a, ethics_check: v })} items={d.ethicsChecklist.slice(0, 4)} />
            <Button kind="primary" busy={busy} onClick={async () => { if (await run(() => post('/api/affiliates', a), 'Saved')) { setA({ program: '', url: '', notes: '', ethics_check: {} }); reload(); } }}>Save program</Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
