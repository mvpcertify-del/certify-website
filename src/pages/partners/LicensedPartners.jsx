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

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Country Licensed Partners</h1>
          <p className="page-subtitle">One platform for all partners. A country can have more than one.</p>
        </div>
      </div>
      <form className="agents__card agents__form" onSubmit={add}>
        <h3>Add a partner</h3>
        <input placeholder="Company name" {...field('company_name')} />
        <input placeholder="Country" {...field('country')} />
        <input type="email" placeholder="Partner's Certify.cx account email" {...field('account_email')} />
        <Button type="submit" size="sm">Add partner</Button>
      </form>
      {error && <p className="agents__error">{error}</p>}
      {rows.map((p) => (
        <div key={p.id} className="agents__card agents__row">
          <div>
            <strong>{p.company_name}</strong>
            <small>{p.country} · {p.account_email}</small>
          </div>
          <div className="agents__actions">
            <span className="agents__chip">{LABEL[p.status]}</span>
            {p.status === 'active'
              ? <Button size="sm" variant="secondary" onClick={() => setStatus(p.id, 'suspended')}>Suspend</Button>
              : <Button size="sm" onClick={() => setStatus(p.id, 'active')}>Activate</Button>}
          </div>
        </div>
      ))}
    </div>
  );
}
