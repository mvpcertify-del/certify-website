import { useCallback, useEffect, useMemo, useState } from 'react';
import { NavLink, useParams, Navigate } from 'react-router-dom';
import { Plus, History, Download, Check, X, ArrowRightLeft } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { ROLES } from '../../utils/roles';
import { Button, Input, Select, Textarea } from '../../components/ui/FormElements';
import Modal from '../../components/ui/Modal';
import DataTable from '../../components/ui/DataTable';
import { SECTIONS, SALES_TABS, pretty } from './crmConfig';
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
  if (key !== 'dashboard' && !SECTIONS[key]) return <Navigate to="/crm" replace />;
  const ops = SECTIONS[key]?.ops;

  return (
    <div className="page-container crm">
      <header>
        <h1 className="page-title">{ops ? 'Operations CRM' : 'Sales CRM'}</h1>
        <p className="page-subtitle">{ops ? 'Certification Bodies, auditors and other providers. Kept apart from the customer pipeline.' : 'From website visitor to lead, opportunity and customer.'}</p>
      </header>
      <nav className="crm__tabs" aria-label="CRM sections">
        <NavLink to="/crm" end>Dashboard</NavLink>
        {SALES_TABS.map((k) => <NavLink key={k} to={`/crm/${k}`}>{SECTIONS[k].title}</NavLink>)}
        <NavLink to="/crm/providers" className="crm__ops">Operations CRM</NavLink>
      </nav>
      {key === 'dashboard' ? <CrmDashboard /> : <CrmList key={key} name={key} cfg={SECTIONS[key]} user={user} />}
    </div>
  );
}

function CrmDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      const [leads, accounts, opps, acts, providers, audit] = await Promise.all([
        supabase.from('crm_leads').select('status'),
        supabase.from('crm_accounts').select('status'),
        supabase.from('crm_opportunities').select('stage, value'),
        supabase.from('crm_activities').select('status, due_date'),
        supabase.from('crm_providers').select('type, verification_status'),
        supabase.from('crm_audit').select('id, table_name, action, changed_by_name, changed_at').order('changed_at', { ascending: false }).limit(12),
      ]);
      if (!live) return;
      const failed = [leads, accounts, opps, acts, providers, audit].find((r) => r.error);
      if (failed) { setError(friendly(failed.error)); return; }
      setData({ leads: leads.data, accounts: accounts.data, opps: opps.data, acts: acts.data, providers: providers.data, audit: audit.data });
    })();
    return () => { live = false; };
  }, []);

  if (error) return <p className="crm__error">{error}</p>;
  if (!data) return <p>Loading…</p>;

  const today = new Date().toISOString().slice(0, 10);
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
      <div className="crm__tiles">
        {tiles.map(([label, value, to]) => <NavLink key={label} to={to}><b>{value}</b><span>{label}</span></NavLink>)}
      </div>
      <h2>Pipeline by stage</h2>
      <div className="crm__stages">
        {stages.map((s) => <div key={s}><b>{data.opps.filter((o) => o.stage === s).length}</b><span>{pretty(s)}</span></div>)}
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

  const load = useCallback(async () => {
    const [list, accs] = await Promise.all([
      supabase.from(cfg.table).select('*').order('updated_at', { ascending: false }).limit(2000),
      supabase.from('crm_accounts').select('id, name').order('name').limit(5000),
    ]);
    if (list.error) setError(friendly(list.error));
    setRows(list.data || []);
    setAccounts(accs.data || []);
    setLoading(false);
  }, [cfg.table]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const accountName = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);
  const label = (k) => cfg.fields.find((f) => f[0] === k)?.[1] || pretty(k);
  const show = (row, k) => {
    if (k === 'account_id') return accountName.get(row[k]) || '—';
    const type = cfg.fields.find((f) => f[0] === k)?.[2];
    if (type === 'select' || k === 'verification_status') return pretty(row[k]) || '—';
    return row[k] ?? '—';
  };

  const visible = rows.filter((r) => (!filter || r[cfg.filter[0]] === filter)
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
      if (v === '' || v === undefined) { if (form.id) values[k] = null; } else values[k] = v;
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
          <Button variant="ghost" size="sm" onClick={() => { setError(''); setForm({ ...row }); }}>Edit</Button>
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
        <Button variant="primary" size="md" onClick={() => { setError(''); setForm({}); }}><Plus size={16} /> New {cfg.one.toLowerCase()}</Button>
      </div>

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
