import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Button } from '../../components/ui/FormElements';
import '../agents/Agents.css';

const EMPTY = { company_name: '', country: '', account_email: '' };
const LABEL = { pending: 'Pending', active: 'Active', suspended: 'Suspended' };

// Super Admin: every Country Licensed Partner, one or more per country.
export default function LicensedPartners() {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from('licensed_partners').select('*').order('country');
    if (e) setError(e.message); else setRows(data || []);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const save = async (query) => {
    setError('');
    const { error: e } = await query;
    if (e) setError(e.message); else load();
    return !e;
  };
  const add = async (ev) => {
    ev.preventDefault();
    const row = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()]));
    if (await save(supabase.from('licensed_partners').insert(row))) setForm(EMPTY);
  };
  const setStatus = (id, status) => save(supabase.from('licensed_partners')
    .update({ status, ...(status === 'active' ? { activated_at: new Date().toISOString() } : {}) }).eq('id', id));
  const field = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }), required: true });

  const active = rows.filter((p) => p.status === 'active');

  return (
    <div className="page-container pro">
      <div className="pro-head">
        <div>
          <h1 className="page-title">Country Licensed Partners</h1>
          <p className="page-subtitle">One platform for all partners. A country can have more than one.</p>
        </div>
      </div>
      <div className="pro-stats">
        <div className="pro-stat"><span>Partners</span><b>{rows.length}</b></div>
        <div className="pro-stat"><span>Active</span><b>{active.length}</b></div>
        <div className="pro-stat"><span>Countries</span><b>{new Set(active.map((p) => p.country.trim().toLowerCase())).size}</b></div>
      </div>
      {error && <p className="pro-error">{error}</p>}
      <section className="pro-card">
        <div className="pro-card__head"><h2>Partners</h2></div>
        {rows.length === 0 ? <p className="pro-empty">No partners yet.</p> : (
          <div className="pro-scroll">
            <table className="pro-table">
              <thead><tr><th>Company</th><th>Country page</th><th>Status</th><th /></tr></thead>
              <tbody>
                {rows.map((p) => {
                  const slug = p.country.trim().toLowerCase().replace(/ /g, '-');
                  return (
                    <tr key={p.id}>
                      <td><strong>{p.company_name}</strong><small>{p.account_email}</small></td>
                      <td>{p.status === 'active' ? <a href={`/${slug}`} target="_blank" rel="noreferrer">certify.cx/{slug}</a> : p.country}</td>
                      <td><span className={`pro-pill pro-pill--${p.status === 'active' ? 'ok' : p.status === 'pending' ? 'wait' : 'alert'}`}>{LABEL[p.status]}</span></td>
                      <td className="pro-num">
                        {p.status === 'active'
                          ? <Button size="sm" variant="secondary" onClick={() => setStatus(p.id, 'suspended')}>Suspend</Button>
                          : <Button size="sm" onClick={() => setStatus(p.id, 'active')}>Activate</Button>}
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
        <div className="pro-card__head"><h2>Add a partner</h2></div>
        <form className="pro-form" onSubmit={add}>
          <label>Company name<input {...field('company_name')} /></label>
          <label>Country<input {...field('country')} /></label>
          <label>Partner's Certify.cx account email<input type="email" {...field('account_email')} /></label>
          <div className="pro-form__submit"><Button type="submit" size="sm">Add partner</Button></div>
        </form>
      </section>
    </div>
  );
}
