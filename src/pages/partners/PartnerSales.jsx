import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Button } from '../../components/ui/FormElements';
import { useAuth } from '../../contexts/AuthContext';
import { ROLES } from '../../utils/roles';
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
  const [open, setOpen] = useState('');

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
    if (await save(supabase.from('partner_sales').insert(row))) { setSale(SALE); setOpen(''); }
  };
  const addLead = async (e) => {
    e.preventDefault();
    if (await save(supabase.from('partner_leads').insert({ ...lead, partner_id: partnerId }))) { setLead(LEAD); setOpen(''); }
  };
  const setSaleStatus = (id, values) => save(supabase.from('partner_sales').update(values).eq('id', id));
  const bind = (state, set, key) => ({ value: state[key], onChange: (e) => set({ ...state, [key]: e.target.value }) });

  const live = sales.filter((s) => s.status !== 'cancelled');
  const sum = (rows, key) => rows.reduce((n, r) => n + Number(r[key] || 0), 0);
  const unpaid = live.filter((s) => s.status === 'due');

  if (!loaded) return <div className="page-container"><p>Loading…</p></div>;

  const overdue = unpaid.filter((s) => s.due_on < today());
  const canAdd = !isAdmin && partnerId;
  const tone = { due: 'wait', transferred: '', confirmed: 'ok', cancelled: '' };

  return (
    <div className="page-container pro">
      <div className="pro-head">
        <div>
          <h1 className="page-title">Partner leads and sales</h1>
          <p className="page-subtitle">The partner collects the payment, keeps the commission and transfers the net to Certify.cx™ within 7 days.</p>
        </div>
        {canAdd && (
          <div className="pro-actions">
            <Button size="sm" variant="secondary" onClick={() => setOpen(open === 'lead' ? '' : 'lead')}>Add lead</Button>
            <Button size="sm" onClick={() => setOpen(open === 'sale' ? '' : 'sale')}>Record sale</Button>
          </div>
        )}
      </div>
      {error && <p className="pro-error">{error}</p>}
      {!isAdmin && !partnerId && <p className="pro-error">Your account is not an active Licensed Partner.</p>}

      <div className="pro-stats">
        <div className="pro-stat"><span>Sales</span><b>{money(sum(live, 'amount'))}</b><small>{live.length} sale(s)</small></div>
        <div className="pro-stat"><span>Commission</span><b>{money(sum(live, 'commission'))}</b></div>
        <div className="pro-stat"><span>Net due to Certify.cx</span><b>{money(sum(unpaid, 'net_due'))}</b></div>
        <div className={`pro-stat${overdue.length ? ' pro-stat--alert' : ''}`}><span>Overdue</span><b>{money(sum(overdue, 'net_due'))}</b></div>
      </div>

      {canAdd && open === 'sale' && (
        <section className="pro-card">
          <div className="pro-card__head"><h2>Record a sale (payment received from your client)</h2></div>
          <form className="pro-form" onSubmit={addSale}>
            <label>Client company<input required {...bind(sale, setSale, 'company_name')} /></label>
            <label>Client email<input type="email" required {...bind(sale, setSale, 'client_email')} /></label>
            <label>Standard<input placeholder="ISO 9001" required {...bind(sale, setSale, 'standard')} /></label>
            <label>Amount received (USD)<input type="number" min="1" step="0.01" required {...bind(sale, setSale, 'amount')} /></label>
            <label>Date received<input type="date" max={today()} {...bind(sale, setSale, 'paid_on')} /></label>
            <div className="pro-form__submit"><Button type="submit" size="sm">Save sale</Button></div>
          </form>
        </section>
      )}
      {canAdd && open === 'lead' && (
        <section className="pro-card">
          <div className="pro-card__head"><h2>Add a lead</h2></div>
          <form className="pro-form" onSubmit={addLead}>
            <label>Company<input required {...bind(lead, setLead, 'company_name')} /></label>
            <label>Contact name<input {...bind(lead, setLead, 'contact_name')} /></label>
            <label>Email<input type="email" {...bind(lead, setLead, 'email')} /></label>
            <label>Phone<input {...bind(lead, setLead, 'phone')} /></label>
            <label>Standard<input {...bind(lead, setLead, 'standard')} /></label>
            <div className="pro-form__submit"><Button type="submit" size="sm">Save lead</Button></div>
          </form>
        </section>
      )}

      <section className="pro-card">
        <div className="pro-card__head"><h2>Sales</h2></div>
        {sales.length === 0 ? <p className="pro-empty">No sales yet.</p> : (
          <div className="pro-scroll">
            <table className="pro-table">
              <thead><tr><th>Client</th><th className="pro-num">Amount</th><th className="pro-num">Commission</th><th className="pro-num">Net to Certify.cx</th><th>Due</th><th>Status</th><th /></tr></thead>
              <tbody>
                {sales.map((s) => {
                  const late = s.status === 'due' && s.due_on < today();
                  return (
                    <tr key={s.id}>
                      <td><strong>{s.company_name} · {s.standard}</strong><small>{[who(s.partner_id), s.client_email, `received ${s.paid_on}`, s.transfer_reference && `ref ${s.transfer_reference}`].filter(Boolean).join(' · ')}</small></td>
                      <td className="pro-num">{money(s.amount)}</td>
                      <td className="pro-num">{money(s.commission)}<small>{Number(s.commission_percent)}%</small></td>
                      <td className="pro-num"><strong>{money(s.net_due)}</strong></td>
                      <td className="pro-num">{s.due_on}</td>
                      <td><span className={`pro-pill pro-pill--${late ? 'alert' : tone[s.status]}`}>{late ? 'Overdue' : SALE_LABEL[s.status]}</span></td>
                      <td>
                        <div className="pro-actions">
                          {!isAdmin && s.status === 'due' && (
                            <>
                              <input placeholder="Bank transfer reference" value={refs[s.id] || ''} onChange={(e) => setRefs({ ...refs, [s.id]: e.target.value })} />
                              <Button size="sm" onClick={() => {
                                const reference = (refs[s.id] || '').trim();
                                if (!reference) { setError('Enter the bank transfer reference first.'); return; }
                                setSaleStatus(s.id, { status: 'transferred', transfer_reference: reference });
                              }}>Mark transferred</Button>
                            </>
                          )}
                          {isAdmin && (s.status === 'due' || s.status === 'transferred') && (
                            <>
                              <Button size="sm" onClick={() => setSaleStatus(s.id, { status: 'confirmed' })}>Confirm received</Button>
                              <Button size="sm" variant="secondary" onClick={() => setSaleStatus(s.id, { status: 'cancelled' })}>Cancel</Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="pro-card">
        <div className="pro-card__head"><h2>Leads</h2></div>
        {leads.length === 0 ? <p className="pro-empty">No leads yet. Enquiries from the country page appear here.</p> : (
          <div className="pro-scroll">
            <table className="pro-table">
              <thead><tr><th>Company</th><th>Contact</th><th>Standard</th><th>Source</th><th>Status</th></tr></thead>
              <tbody>
                {leads.map((l) => (
                  <tr key={l.id}>
                    <td><strong>{l.company_name}</strong><small>{who(l.partner_id)}</small></td>
                    <td>{l.contact_name}<small>{[l.email, l.phone].filter(Boolean).join(' · ')}</small></td>
                    <td>{l.standard}</td>
                    <td>{l.source}</td>
                    <td>
                      <select aria-label="Lead status" value={l.status} onChange={(e) => save(supabase.from('partner_leads').update({ status: e.target.value }).eq('id', l.id))}>
                        {LEAD_STATUS.map((v) => <option key={v} value={v}>{v[0].toUpperCase() + v.slice(1)}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
