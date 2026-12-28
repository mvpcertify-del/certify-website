import { useCallback, useEffect, useMemo, useState } from 'react';
import { NavLink, Link, useParams, useSearchParams, Navigate } from 'react-router-dom';
import { Plus, History, Download, Check, X, ArrowRightLeft, Send } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { ROLES } from '../../utils/roles';
import { Button, Input, Select, Textarea } from '../../components/ui/FormElements';
import Modal from '../../components/ui/Modal';
import DataTable from '../../components/ui/DataTable';
import { SECTIONS, SALES_TABS, CATEGORIES, pretty } from './crmConfig';
import { AreaCard, GaugeCard, BarsCard, RankCard } from './Insights';

const PROVIDER_TYPES = ['certification_body', 'auditor', 'consultant'];
import './Crm.css';

// Certify.cx CRM (phase59). Reads and writes go straight to Supabase: row level
// security decides who may do what, and database triggers record who/when.

const when = (v) => (v ? new Date(v).toLocaleString() : '—');
const friendly = (err) => (err?.code === '23505'
  ? 'This record already exists (same email, or same name and country). Search for it and update it instead.'
  : err?.message || 'Something went wrong');

// A CSV cell starting with = + - @ would run as a formula in Excel.
const csvCell = (v) => {
  const s = String(v ?? '');
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

export default function Crm() {
  const { section } = useParams();
  const { user } = useAuth();
  const key = section || 'dashboard';
  if (key !== 'dashboard' && (!SECTIONS[key] || (SECTIONS[key].adminOnly && user && user.role !== ROLES.SUPER_ADMIN))) return <Navigate to="/crm" replace />;
  const ops = SECTIONS[key]?.ops;

  return (
    <div className="page-container crm">
      <header>
        <h1 className="page-title">{ops ? 'Operations SRM' : 'Sales CRM'}</h1>
        <p className="page-subtitle">{ops ? 'Certification Bodies, auditors and other providers. Kept apart from the customer pipeline.' : 'From website visitor to lead, opportunity and customer.'}</p>
      </header>
      <nav className="crm__tabs" aria-label="CRM sections">
        <NavLink to="/crm" end>Dashboard</NavLink>
        {SALES_TABS.filter((k) => !SECTIONS[k].adminOnly || user?.role === ROLES.SUPER_ADMIN).map((k) => <NavLink key={k} to={`/crm/${k}`}>{SECTIONS[k].title}</NavLink>)}
        <NavLink to="/crm/providers" className="crm__ops">Operations SRM</NavLink>
      </nav>
      {key === 'dashboard' ? <CrmDashboard user={user} /> : <CrmList key={key} name={key} cfg={SECTIONS[key]} user={user} />}
    </div>
  );
}

// What each person added, counted from the records themselves. CBs, auditors and
// consultants count whether they were entered as a lead or as a provider.
function added(data, userId, category, from, to) {
  const inRange = (r) => r.created_by === userId && r.created_at.slice(0, 10) >= from && r.created_at.slice(0, 10) <= to;
  return data.leads.filter((l) => (l.category || 'client') === category && inRange(l)).length
    + data.providers.filter((p) => p.type === category && inRange(p)).length;
}

function CrmInsights({ data, user }) {
  const isAdmin = user?.role === ROLES.SUPER_ADMIN;
  const mine = (rows) => (isAdmin ? rows : rows.filter((r) => r.created_by === user?.id));
  const leads = mine(data.leads);
  const records = [...leads, ...mine(data.providers)];

  const day = (offset) => { const d = new Date(`${data.today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + offset); return d; };
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(`${data.today.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - (5 - i));
    return [d.toLocaleString('en', { month: 'short', timeZone: 'UTC' }), leads.filter((l) => l.created_at.slice(0, 7) === d.toISOString().slice(0, 7)).length];
  });
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = day(i - 6);
    return [d.toLocaleString('en', { weekday: 'short', timeZone: 'UTC' }), records.filter((r) => r.created_at.slice(0, 10) === d.toISOString().slice(0, 10)).length];
  });
  // [label, count, link]: pressing a row opens the list filtered to it.
  const rank = (values, field, list, label = (v) => v) => Object.entries(values.reduce((m, v) => ({ ...m, [v]: (m[v] || 0) + 1 }), {}))
    .sort((a, b) => b[1] - a[1]).map(([v, n]) => [label(v), n, `/crm/${list}?${field}=${encodeURIComponent(v === 'Not set' ? '' : v)}`]);
  const types = CATEGORIES.map((c) => [pretty(c), leads.filter((l) => (l.category || 'client') === c).length + mine(data.providers).filter((p) => p.type === c).length,
    PROVIDER_TYPES.includes(c) ? `/crm/providers?type=${c}` : `/crm/leads?category=${c}`]);

  const tasks = data.targets.map((t) => {
    const done = added(data, t.user_id, t.category, t.start_date, t.due_date);
    const state = done >= t.target ? 'Achieved' : t.due_date < data.today ? 'Not achieved' : 'In progress';
    return { ...t, done, state, who: data.people.get(t.user_id) || 'Me' };
  });
  const assigned = tasks.reduce((s, t) => s + t.target, 0);
  const achieved = tasks.reduce((s, t) => s + Math.min(t.done, t.target), 0);

  return (
    <>
      <div className="ins">
        <AreaCard title="New leads, last 6 months" points={months} to="/crm/leads" />
        {tasks.length > 0 ? (
          <GaugeCard title="KPI achieved" value={achieved} total={assigned} caption={`${achieved} of ${assigned} done, ${assigned - achieved} to go`}
            to={isAdmin ? '/crm/targets' : '/crm/leads'} details={tasks.map((t) => [`${t.who}: ${pretty(t.category)}, due ${t.due_date}`, `${t.done} / ${t.target}`])} />
        ) : (
          <GaugeCard title="Leads converted" value={leads.filter((l) => l.status === 'converted').length} total={leads.length} caption="of all leads" to="/crm/leads?status=converted"
            details={[['Converted', leads.filter((l) => l.status === 'converted').length], ['All leads', leads.length]]} />
        )}
        <BarsCard title="Records added, last 7 days" points={week} to="/crm/leads" />
        <RankCard title="By type" rows={types.filter((t) => t[1] > 0)} to="/crm/leads" />
        <RankCard title="By country" rows={rank(records.map((r) => r.country || 'Not set'), 'country', 'leads')} to="/crm/leads" />
        <RankCard title="By lead status" rows={rank(leads.map((l) => l.status), 'status', 'leads', pretty)} to="/crm/leads" />
      </div>
      {tasks.length > 0 && (
        <>
          <h2>{isAdmin ? 'KPI tasks by person' : 'My KPI tasks'}</h2>
          <ul className="crm__log">
            {tasks.map((t) => (
              <li key={t.id}>
                <Link to={PROVIDER_TYPES.includes(t.category) ? `/crm/providers?type=${t.category}` : `/crm/leads?category=${t.category}`}><strong>{t.who}</strong> {pretty(t.category)}: {t.done} of {t.target}</Link>
                <em className={`crm__state crm__state--${t.state.split(' ')[0].toLowerCase()}`}>{t.state}</em>
                <span>{t.start_date} to {t.due_date}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function CrmDashboard({ user }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      const [leads, accounts, opps, acts, providers, audit, targets, people] = await Promise.all([
        supabase.from('crm_leads').select('*'),
        supabase.from('crm_accounts').select('status'),
        supabase.from('crm_opportunities').select('stage, value'),
        supabase.from('crm_activities').select('status, due_date'),
        supabase.from('crm_providers').select('type, verification_status, country, created_at, created_by'),
        supabase.from('crm_audit').select('id, table_name, action, changed_by_name, changed_at').order('changed_at', { ascending: false }).limit(12),
        // Optional until phase60 is run: an error here just means no targets yet.
        supabase.from('crm_kpi_targets').select('*').order('due_date'),
        supabase.rpc('crm_people'),
      ]);
      if (!live) return;
      const failed = [leads, accounts, opps, acts, providers, audit].find((r) => r.error);
      if (failed) { setError(friendly(failed.error)); return; }
      setData({
        leads: leads.data, accounts: accounts.data, opps: opps.data, acts: acts.data, providers: providers.data, audit: audit.data,
        targets: targets.data || [], people: new Map((people.data || []).map((p) => [p.id, p.name])), today: new Date().toISOString().slice(0, 10),
      });
    })();
    return () => { live = false; };
  }, []);

  if (error) return <p className="crm__error">{error}</p>;
  if (!data) return <p>Loading…</p>;

  const { today } = data;
  const open = data.opps.filter((o) => !['won', 'lost'].includes(o.stage));
  const tiles = [
    ['New leads', data.leads.filter((l) => l.status === 'new').length, '/crm/leads'],
    ['Total leads', data.leads.length, '/crm/leads'],
    ['Companies', data.accounts.length, '/crm/accounts'],
    ['Open opportunities', open.length, '/crm/opportunities'],
    ['Open pipeline value', open.reduce((s, o) => s + Number(o.value || 0), 0).toLocaleString(), '/crm/opportunities'],
    ['Overdue follow-ups', data.acts.filter((a) => a.status === 'open' && a.due_date && a.due_date < today).length, '/crm/activities'],
    ['Providers', data.providers.length, '/crm/providers'],
    ['Providers awaiting approval', data.providers.filter((p) => p.verification_status === 'pending').length, '/crm/providers'],
  ];
  const stages = SECTIONS.opportunities.filter[1];

  return (
    <>
      <CrmInsights data={data} user={user} />
      <div className="crm__tiles">
        {tiles.map(([label, value, to]) => <NavLink key={label} to={to}><b>{value}</b><span>{label}</span></NavLink>)}
      </div>
      <h2>Pipeline by stage</h2>
      <div className="crm__stages">
        {stages.map((s) => <Link key={s} to={`/crm/opportunities?stage=${s}`}><b>{data.opps.filter((o) => o.stage === s).length}</b><span>{pretty(s)}</span></Link>)}
      </div>
      <h2>Latest changes</h2>
      <ul className="crm__log">
        {data.audit.length === 0 && <li>No activity yet.</li>}
        {data.audit.map((a) => <li key={a.id}><strong>{a.changed_by_name}</strong> {a.action} a record in {pretty(a.table_name.replace('crm_', ''))}<span>{when(a.changed_at)}</span></li>)}
      </ul>
    </>
  );
}

function CrmList({ name, cfg, user }) {
  const isAdmin = user?.role === ROLES.SUPER_ADMIN;
  const [rows, setRows] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState(null);
  const [people, setPeople] = useState([]);
  const [params, setParams] = useSearchParams();
  const urlFilters = [...params.entries()];
  const [message, setMessage] = useState(null);
  const canWrite = !cfg.adminWrites || isAdmin;

  const load = useCallback(async () => {
    const [list, accs] = await Promise.all([
      supabase.from(cfg.table).select('*').order('updated_at', { ascending: false }).limit(2000),
      supabase.from('crm_accounts').select('id, name').order('name').limit(5000),
    ]);
    if (list.error) setError(friendly(list.error));
    setRows(list.data || []);
    setAccounts(accs.data || []);
    setLoading(false);
    if (cfg.table === 'crm_kpi_targets') setPeople((await supabase.rpc('crm_people')).data || []);
  }, [cfg.table]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const accountName = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);
  const label = (k) => (k === 'party_code' ? 'ID code' : cfg.fields.find((f) => f[0] === k)?.[1] || pretty(k));
  const show = (row, k) => {
    if (k === 'account_id') return accountName.get(row[k]) || '—';
    if (k === 'user_id') return people.find((p) => p.id === row[k])?.name || '—';
    const type = cfg.fields.find((f) => f[0] === k)?.[2];
    if (type === 'select' || k === 'verification_status') return pretty(row[k]) || '—';
    return row[k] ?? '—';
  };

  const visible = rows.filter((r) => urlFilters.every(([k, v]) => String(r[k] ?? '') === v)
    && (!filter || r[cfg.filter[0]] === filter)
    && (!search || cfg.fields.some(([k]) => String(r[k] ?? '').toLowerCase().includes(search.toLowerCase()))));

  const save = async (e) => {
    e.preventDefault();
    setError('');
    const missing = cfg.req.find((k) => !String(form[k] ?? '').trim());
    if (missing) { setError(`${label(missing)} is required`); return; }
    const values = {};
    for (const [k] of cfg.fields) {
      const v = typeof form[k] === 'string' ? form[k].trim() : form[k];
      // Empty means "not set": leave database defaults alone on a new record.
      const isChoice = cfg.fields.find((f) => f[0] === k)[2] === 'select';
      if (v === '' || v === undefined) { if (form.id && !isChoice) values[k] = null; } else values[k] = v;
    }
    setSaving(true);
    const query = form.id ? supabase.from(cfg.table).update(values).eq('id', form.id) : supabase.from(cfg.table).insert(values);
    const { error: err } = await query;
    setSaving(false);
    if (err) { setError(friendly(err)); return; }
    setForm(null);
    load();
  };

  const act = async (promise) => {
    setError('');
    const { error: err } = await promise;
    if (err) setError(friendly(err));
    load();
  };

  const openHistory = async (row) => {
    setHistory({ row, items: null });
    const { data, error: err } = await supabase.from('crm_audit').select('*').eq('record_id', row.id).order('changed_at', { ascending: false });
    if (err) setError(friendly(err));
    setHistory({ row, items: data || [] });
  };

  const openMessage = async (lead) => {
    setError('');
    const { data, error: err } = await supabase.from('crm_templates').select('*').eq('status', 'approved').order('name');
    if (err) { setError(friendly(err)); return; }
    setMessage({ lead, templates: data || [], id: data?.[0]?.id || '' });
  };

  const template = message?.templates.find((x) => x.id === message.id);
  const fill = (text) => String(text || '')
    .replaceAll('{name}', message.lead.name || '')
    .replaceAll('{company}', message.lead.company || message.lead.name || '')
    .replaceAll('{my_name}', user?.full_name || '');
  const phone = (message?.lead.phone || '').replace(/\D/g, '');
  const missing = !template ? '' : template.channel === 'email' && !message.lead.email ? 'This lead has no email address.'
    : template.channel === 'whatsapp' && !phone ? 'This lead has no phone number.' : '';

  // Opens the person's own email / WhatsApp / LinkedIn: nothing is sent by the platform.
  const sendMessage = async () => {
    const body = fill(template.body);
    if (template.channel === 'email') {
      window.location.assign(`mailto:${message.lead.email}?subject=${encodeURIComponent(fill(template.subject))}&body=${encodeURIComponent(body)}`);
    } else if (template.channel === 'whatsapp') {
      window.open(`https://wa.me/${phone}?text=${encodeURIComponent(body)}`, '_blank', 'noopener');
    } else {
      navigator.clipboard?.writeText(body);
      window.open('https://www.linkedin.com/messaging/', '_blank', 'noopener');
    }
    const type = template.channel === 'linkedin' ? 'note' : template.channel;
    setMessage(null);
    const { error: err } = await supabase.from('crm_activities').insert({
      subject: `Opened ${pretty(template.channel)} message: ${template.name}`, type, status: 'done', lead_id: message.lead.id, due_date: new Date().toISOString().slice(0, 10),
    });
    if (err) setError(friendly(err));
  };

  const exportCsv = () => {
    const keys = [...cfg.fields.map((f) => f[0]), ...(cfg.ops ? ['verification_status'] : []), 'created_by_name', 'created_at', 'updated_by_name', 'updated_at'];
    const lines = [keys.map((k) => csvCell(label(k))).join(','), ...visible.map((r) => keys.map((k) => csvCell(k === 'account_id' ? accountName.get(r[k]) : r[k])).join(','))];
    const url = URL.createObjectURL(new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${name}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns = [
    ...cfg.cols.map((k) => ({ key: k, label: label(k), render: (_, row) => show(row, k) })),
    {
      key: 'updated_at', label: 'Last updated',
      render: (v, row) => <span className="crm__who">{when(v)}<small>by {row.updated_by_name || '—'}</small></span>,
    },
    {
      key: 'actions', label: 'Actions',
      render: (_, row) => (
        <div className="crm__actions">
          {canWrite && <Button variant="ghost" size="sm" onClick={() => { setError(''); setForm({ ...row }); }}>Edit</Button>}
          {/* Only your own leads, and only with an approved template (client, 11 Dec). */}
          {name === 'leads' && (isAdmin || row.created_by === user?.id) && (
            <Button variant="ghost" size="sm" title="Send a message" onClick={() => openMessage(row)}><Send size={14} /></Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => openHistory(row)} title="Change history"><History size={14} /></Button>
          {name === 'leads' && row.status !== 'converted' && (
            <Button variant="ghost" size="sm" title="Convert to company, contact and opportunity"
              onClick={() => window.confirm(`Convert "${row.name}" into a company, contact and opportunity?`) && act(supabase.rpc('crm_convert_lead', { p_lead: row.id }))}>
              <ArrowRightLeft size={14} /> Convert
            </Button>
          )}
          {cfg.ops && isAdmin && row.verification_status !== 'approved' && (
            <Button variant="ghost" size="sm" title="Approve" onClick={() => act(supabase.from(cfg.table).update({ verification_status: 'approved' }).eq('id', row.id))}><Check size={14} /></Button>
          )}
          {cfg.ops && isAdmin && row.verification_status !== 'rejected' && (
            <Button variant="ghost" size="sm" title="Reject" onClick={() => act(supabase.from(cfg.table).update({ verification_status: 'rejected' }).eq('id', row.id))}><X size={14} /></Button>
          )}
        </div>
      ),
    },
  ];

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const field = ([k, text, type = 'text', options]) => {
    const props = { id: `crm-${k}`, label: cfg.req.includes(k) ? `${text} *` : text, value: form[k] ?? '', onChange: set(k) };
    if (type === 'area') return <div className="crm__wide" key={k}><Textarea {...props} rows={3} /></div>;
    if (type === 'select') return <Select key={k} {...props}><option value="">—</option>{options.map((o) => <option key={o} value={o}>{pretty(o)}</option>)}</Select>;
    if (type === 'user') return <Select key={k} {...props}><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>;
    if (type === 'account') return <Select key={k} {...props}><option value="">—</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>;
    return <Input key={k} {...props} type={type} />;
  };

  return (
    <>
      <div className="crm__bar">
        <input className="form-input" type="search" placeholder={`Search ${cfg.title.toLowerCase()}`} value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search" />
        {cfg.filter && (
          <select className="form-select" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={`Filter by ${label(cfg.filter[0])}`}>
            <option value="">All</option>
            {cfg.filter[1].map((o) => <option key={o} value={o}>{pretty(o)}</option>)}
          </select>
        )}
        <span className="crm__count">{visible.length} shown</span>
        {isAdmin && <Button variant="ghost" size="md" onClick={exportCsv}><Download size={16} /> Export</Button>}
        {canWrite && <Button variant="primary" size="md" onClick={() => { setError(''); setForm({}); }}><Plus size={16} /> New {cfg.one.toLowerCase()}</Button>}
      </div>

      {urlFilters.length > 0 && (
        <p className="crm__chips">
          {urlFilters.map(([k, v]) => <span key={k}>{label(k)}: {pretty(v) || 'Not set'}</span>)}
          <button type="button" onClick={() => setParams({})}>Clear filter</button>
        </p>
      )}
      {error && !form && <p className="crm__error">{error}</p>}
      {loading ? <p>Loading…</p> : <DataTable columns={columns} data={visible} emptyMessage="Nothing here yet." />}

      <Modal isOpen={!!form} onClose={() => setForm(null)} title={`${form?.id ? 'Edit' : 'New'} ${cfg.one.toLowerCase()}`} size="lg">
        {form && (
          <form onSubmit={save} noValidate>
            {error && <p className="crm__error">{error}</p>}
            <div className="crm__form">{cfg.fields.map(field)}</div>
            {form.id && <p className="crm__meta">Created {when(form.created_at)} by {form.created_by_name || '—'}. Last updated {when(form.updated_at)} by {form.updated_by_name || '—'}.
              {form.approved_at && ` ${pretty(form.verification_status)} ${when(form.approved_at)} by ${form.approved_by_name || '—'}.`}</p>}
            <div className="crm__submit">
              <Button type="button" variant="ghost" onClick={() => setForm(null)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={saving}>Save</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal isOpen={!!message} onClose={() => setMessage(null)} title={`Message ${message?.lead.name || ''}`} size="lg">
        {message && (message.templates.length === 0 ? <p>No approved template yet. The Super Admin adds and approves them under Message Templates.</p> : (
          <>
            <Select id="crm-template" label="Approved template" value={message.id} onChange={(e) => setMessage((m) => ({ ...m, id: e.target.value }))}>
              {message.templates.map((x) => <option key={x.id} value={x.id}>{pretty(x.channel)}: {x.name}</option>)}
            </Select>
            {template?.subject && <p><strong>{fill(template.subject)}</strong></p>}
            <p className="crm__preview">{fill(template?.body)}</p>
            {missing && <p className="crm__error">{missing}</p>}
            {template?.channel === 'linkedin' && <p className="crm__meta">The text is copied; paste it into LinkedIn.</p>}
            <div className="crm__submit">
              <Button variant="ghost" onClick={() => setMessage(null)}>Cancel</Button>
              <Button variant="primary" disabled={!!missing} onClick={sendMessage}>Open in {pretty(template?.channel)}</Button>
            </div>
          </>
        ))}
      </Modal>

      <Modal isOpen={!!history} onClose={() => setHistory(null)} title="Change history" size="lg">
        {!history?.items ? <p>Loading…</p> : (
          <ul className="crm__history">
            {history.items.length === 0 && <li>No history recorded.</li>}
            {history.items.map((h) => (
              <li key={h.id}>
                <p><strong>{pretty(h.action)}</strong> by {h.changed_by_name || '—'} · {when(h.changed_at)}</p>
                {h.changes && Object.entries(h.changes).map(([k, c]) => (
                  <small key={k}>{label(k)}: {k === 'account_id' ? accountName.get(c.from) || '—' : String(c.from ?? '—')} → {k === 'account_id' ? accountName.get(c.to) || '—' : String(c.to ?? '—')}</small>
                ))}
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </>
  );
}
