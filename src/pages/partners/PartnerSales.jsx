import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Button } from '../../components/ui/FormElements';
import { useAuth } from '../../contexts/AuthContext';
import { ROLES } from '../../utils/roles';
import { Tiles } from '../crm/Insights';
import '../crm/Insights.css';
import '../agents/Agents.css';

const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const today = () => new Date().toISOString().slice(0, 10);
const SALE = { company_name: '', client_email: '', standard: '', amount: '', paid_on: '' };
const LEAD = { company_name: '', contact_name: '', email: '', phone: '', standard: '' };
const SALE_LABEL = { due: 'Net due', transferred: 'Transferred, awaiting confirmation', confirmed: 'Received by Certify.cx', cancelled: 'Cancelled' };
const LEAD_STATUS = ['new', 'contacted', 'won', 'lost'];

// Leads, sales and commission. A partner sees and adds their own; the Super Admin sees every
// partner's and confirms the money received. Row security in the database enforces both.
export default function PartnerSales() {
  const { user } = useAuth();
  const isAdmin = user?.role === ROLES.SUPER_ADMIN;
  const [partners, setPartners] = useState([]);
  const [sales, setSales] = useState([]);
  const [leads, setLeads] = useState([]);
  const [sale, setSale] = useState(SALE);
  const [lead, setLead] = useState(LEAD);
  const [refs, setRefs] = useState({});
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const [p, s, l] = await Promise.all([
      isAdmin ? supabase.from('licensed_partners').select('id,company_name,country') : supabase.rpc('my_partner_ids'),
      supabase.from('partner_sales').select('*').order('created_at', { ascending: false }).limit(1000),
      supabase.from('partner_leads').select('*').order('created_at', { ascending: false }).limit(1000),
    ]);
    const failed = p.error || s.error || l.error;
    if (failed) setError(failed.message);
    // The partner's call returns bare ids; the admin's returns rows.
    setPartners((p.data || []).map((x) => (x && typeof x === 'object' ? x : { id: x })));
    setSales(s.data || []);
    setLeads(l.data || []);
    setLoaded(true);
  }, [isAdmin]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const save = async (query) => {
    setError('');
    const { error: e } = await query;
    if (e) setError(e.message); else load();
    return !e;
  };
  const partnerId = partners[0]?.id;
  const who = (id) => {
    const p = partners.find((x) => x.id === id);
    return isAdmin && p ? `${p.company_name} · ${p.country}` : '';
  };

  const addSale = async (e) => {
    e.preventDefault();
    const row = { ...sale, partner_id: partnerId, amount: Number(sale.amount), paid_on: sale.paid_on || today() };
    if (await save(supabase.from('partner_sales').insert(row))) setSale(SALE);
  };
  const addLead = async (e) => {
    e.preventDefault();
    if (await save(supabase.from('partner_leads').insert({ ...lead, partner_id: partnerId }))) setLead(LEAD);
  };
  const setSaleStatus = (id, values) => save(supabase.from('partner_sales').update(values).eq('id', id));
  const bind = (state, set, key) => ({ value: state[key], onChange: (e) => set({ ...state, [key]: e.target.value }) });

  const live = sales.filter((s) => s.status !== 'cancelled');
  const sum = (rows, key) => rows.reduce((n, r) => n + Number(r[key] || 0), 0);
  const unpaid = live.filter((s) => s.status === 'due');

  if (!loaded) return <div className="page-container"><p>Loading…</p></div>;

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Partner leads and sales</h1>
          <p className="page-subtitle">The partner collects the payment, keeps the commission and transfers the net to Certify.cx™ within 7 days.</p>
        </div>
      </div>
      {error && <p className="agents__error">{error}</p>}
      <Tiles tiles={[
        { label: 'Sales', value: money(sum(live, 'amount')), hint: `${live.length} sale(s)`, tone: 'a' },
        { label: 'Commission', value: money(sum(live, 'commission')), tone: 'b' },
        { label: 'Net due to Certify.cx', value: money(sum(unpaid, 'net_due')), tone: 'c' },
        { label: 'Overdue', value: money(sum(unpaid.filter((s) => s.due_on < today()), 'net_due')), tone: 'd' },
      ]} />

      {!isAdmin && !partnerId && <p>Your account is not an active Licensed Partner.</p>}

      {!isAdmin && partnerId && (
        <form className="agents__card agents__form" onSubmit={addSale}>
          <h3>Record a sale (payment received from your client)</h3>
          <input placeholder="Client company" required {...bind(sale, setSale, 'company_name')} />
          <input type="email" placeholder="Client email" required {...bind(sale, setSale, 'client_email')} />
          <input placeholder="Standard, e.g. ISO 9001" required {...bind(sale, setSale, 'standard')} />
          <input type="number" min="1" step="0.01" placeholder="Amount received (USD)" required {...bind(sale, setSale, 'amount')} />
          <label>Date received<input type="date" max={today()} {...bind(sale, setSale, 'paid_on')} /></label>
          <Button type="submit" size="sm">Record sale</Button>
        </form>
      )}

      <h2>Sales</h2>
      {sales.length === 0 && <p className="agents__muted">No sales yet.</p>}
      {sales.map((s) => (
        <div key={s.id} className="agents__card agents__form">
          <div className="agents__row">
            <div>
              <strong>{s.company_name} · {s.standard}</strong>
              <small>{[who(s.partner_id), s.client_email, `received ${s.paid_on}`].filter(Boolean).join(' · ')}</small>
            </div>
            <span className="agents__chip">{s.status === 'due' && s.due_on < today() ? 'Overdue' : SALE_LABEL[s.status]}</span>
          </div>
          <p className="agents__muted">
            Amount {money(s.amount)} · Commission {Number(s.commission_percent)}% = {money(s.commission)} · Net to Certify.cx <b>{money(s.net_due)}</b> · Due {s.due_on}
            {s.transfer_reference ? ` · Reference ${s.transfer_reference}` : ''}
          </p>
          <div className="agents__actions">
            {!isAdmin && s.status === 'due' && (
              <>
                <input placeholder="Bank transfer reference" value={refs[s.id] || ''} onChange={(e) => setRefs({ ...refs, [s.id]: e.target.value })} />
                <Button size="sm" onClick={() => {
                  const reference = (refs[s.id] || '').trim();
                  if (!reference) { setError('Enter the bank transfer reference first.'); return; }
                  setSaleStatus(s.id, { status: 'transferred', transfer_reference: reference });
                }}>Mark as transferred</Button>
              </>
            )}
            {isAdmin && (s.status === 'due' || s.status === 'transferred') && (
              <>
                <Button size="sm" onClick={() => setSaleStatus(s.id, { status: 'confirmed' })}>Confirm money received</Button>
                <Button size="sm" variant="secondary" onClick={() => setSaleStatus(s.id, { status: 'cancelled' })}>Cancel sale</Button>
              </>
            )}
          </div>
        </div>
      ))}

      <h2>Leads</h2>
      {!isAdmin && partnerId && (
        <form className="agents__card agents__form" onSubmit={addLead}>
          <h3>Add a lead</h3>
          <input placeholder="Company" required {...bind(lead, setLead, 'company_name')} />
          <input placeholder="Contact name" {...bind(lead, setLead, 'contact_name')} />
          <input type="email" placeholder="Email" {...bind(lead, setLead, 'email')} />
          <input placeholder="Phone" {...bind(lead, setLead, 'phone')} />
          <input placeholder="Standard" {...bind(lead, setLead, 'standard')} />
          <Button type="submit" size="sm">Add lead</Button>
        </form>
      )}
      {leads.length === 0 && <p className="agents__muted">No leads yet. Enquiries from your country page appear here.</p>}
      {leads.map((l) => (
        <div key={l.id} className="agents__card agents__row">
          <div>
            <strong>{l.company_name}</strong>
            <small>{[who(l.partner_id), l.contact_name, l.email, l.phone, l.standard, l.source].filter(Boolean).join(' · ')}</small>
          </div>
          <select value={l.status} onChange={(e) => save(supabase.from('partner_leads').update({ status: e.target.value }).eq('id', l.id))}>
            {LEAD_STATUS.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
      ))}
    </div>
  );
}
