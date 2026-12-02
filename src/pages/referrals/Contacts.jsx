import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Mail, MessageCircle, Pencil, Plus, Search, Trash2, UserRound } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import { Button, Input, Select, Textarea } from '../../components/ui/FormElements';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { CONTACT_KINDS, KIND_ONE, ORG_LABEL, CONTACT_STATUSES, CONTACT_STANDARDS } from './contactKinds';
import './Contacts.css';

// Affiliate > Contacts. The affiliate's own book of the clients, certification bodies and auditors they have contacted,
// with a follow-up status and notes (client, 2 Dec 2026). Rows live in partner_contacts (supabase/phase57); row-level security
// keeps each affiliate to their own and lets a super admin see all. A client the affiliate wants invited and credited for
// commission still goes through the Clients screen: this is the contact book around it.

const EMPTY = { kind: 'client', name: '', organisation: '', country: '', email: '', whatsapp: '', website: '', standards: [], status: 'contacted', notes: '' };
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
const waDigits = (v) => String(v || '').replace(/[^\d]/g, '');

export default function Contacts() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null); // null = closed, {} = new, {id,...} = edit
  const [form, setForm] = useState(EMPTY);
  const [formErr, setFormErr] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!user?.id) return;
    const { data, error: e } = await supabase.from('partner_contacts').select('*').order('created_at', { ascending: false });
    if (e) setError(t('contacts.loadFailed', 'Your contacts could not be loaded. Please try again shortly.'));
    else { setRows(data || []); setError(''); }
    setLoading(false);
  }, [user?.id, t]);
  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => {
    const c = { all: rows.length };
    CONTACT_KINDS.forEach(([k]) => { c[k] = rows.filter((r) => r.kind === k).length; });
    return c;
  }, [rows]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter((r) => (tab === 'all' || r.kind === tab)
      && (!term || [r.name, r.organisation, r.country, r.email, r.whatsapp].some((v) => String(v || '').toLowerCase().includes(term))));
  }, [rows, tab, q]);

  const openNew = () => { setForm({ ...EMPTY, kind: tab === 'all' ? 'client' : tab }); setFormErr(''); setEditing({}); };
  const openEdit = (r) => {
    setForm({ kind: r.kind, name: r.name, organisation: r.organisation || '', country: r.country || '', email: r.email || '', whatsapp: r.whatsapp || '',
      website: r.website || '', standards: r.standards || [], status: r.status, notes: r.notes || '' });
    setFormErr(''); setEditing(r);
  };
  const toggleStd = (s) => setForm((p) => ({ ...p, standards: p.standards.includes(s) ? p.standards.filter((x) => x !== s) : [...p.standards, s] }));

  const save = async () => {
    const email = form.email.trim().toLowerCase();
    const whatsapp = form.whatsapp.trim();
    if (!form.name.trim()) return setFormErr(t('contacts.needName', 'Enter the contact\'s name.'));
    if (!email && !waDigits(whatsapp)) return setFormErr(t('contacts.needReach', 'Enter an email address or a WhatsApp number.'));
    if (email && !isEmail(email)) return setFormErr(t('contacts.badEmail', 'That email address does not look right.'));
    if (whatsapp && waDigits(whatsapp).length < 8) return setFormErr(t('contacts.badPhone', 'The WhatsApp number needs the country code, for example +971 50 123 4567.'));
    if (email && rows.some((r) => r.id !== editing?.id && r.kind === form.kind && (r.email || '').toLowerCase() === email)) {
      return setFormErr(t('contacts.duplicate', 'You already added this email address under the same type.'));
    }
    setSaving(true); setFormErr('');
    const payload = {
      kind: form.kind, name: form.name.trim(), organisation: form.organisation.trim() || null, country: form.country.trim() || null,
      email: email || null, whatsapp: whatsapp || null, website: form.website.trim() || null, standards: form.standards, status: form.status,
      notes: form.notes.trim() || null,
    };
    const { error: e } = editing?.id
      ? await supabase.from('partner_contacts').update(payload).eq('id', editing.id)
      : await supabase.from('partner_contacts').insert({ ...payload, owner_id: user.id });
    setSaving(false);
    if (e) return setFormErr(t('contacts.saveFailed', 'It could not be saved. Please try again.'));
    setEditing(null); load();
  };

  const setStatus = async (r, status) => {
    setRows((prev) => prev.map((x) => (x.id === r.id ? { ...x, status } : x)));
    const { error: e } = await supabase.from('partner_contacts').update({ status }).eq('id', r.id);
    if (e) { setError(t('contacts.saveFailed', 'It could not be saved. Please try again.')); load(); }
  };
  const remove = async (r) => {
    if (!window.confirm(t('contacts.confirmDelete', 'Delete this contact?'))) return;
    const { error: e } = await supabase.from('partner_contacts').delete().eq('id', r.id);
    if (e) setError(t('contacts.saveFailed', 'It could not be saved. Please try again.')); else load();
  };

  return (
    <div className="page-container ct">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('contacts.title', 'Contacts')}</h1>
          <p className="page-subtitle">{t('contacts.subtitle', 'Keep every client, certification body and auditor you contact in one place, with a status and notes.')}</p>
        </div>
        <Button variant="primary" size="md" onClick={openNew}><Plus size={18} /> {t('contacts.add', 'Add contact')}</Button>
      </div>

      {error && <div className="ct__alert" role="alert">{error}</div>}

      <div className="ct__bar">
        <div className="ct__tabs" role="tablist">
          {[['all', t('contacts.all', 'All')], ...CONTACT_KINDS.map(([k, l]) => [k, t(`contacts.kind_${k}`, l)])].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}>
              {l} <span>{counts[k]}</span>
            </button>
          ))}
        </div>
        <label className="ct__search"><Search size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('contacts.search', 'Search name, company, country')} aria-label={t('contacts.search', 'Search name, company, country')} />
        </label>
      </div>

      {loading ? <p className="ct__muted">…</p> : shown.length === 0 ? (
        <div className="ct__empty">
          <UserRound size={32} />
          <h2>{rows.length === 0 ? t('contacts.emptyTitle', 'No contacts yet') : t('contacts.noMatch', 'No contacts match')}</h2>
          <p>{rows.length === 0
            ? t('contacts.emptyText', 'Add the first client, certification body or auditor you have contacted. It takes under a minute.')
            : t('contacts.noMatchText', 'Try another tab or search.')}</p>
          {rows.length === 0 && <Button variant="primary" onClick={openNew}><Plus size={16} /> {t('contacts.add', 'Add contact')}</Button>}
        </div>
      ) : (
        <ul className="ct__list">
          {shown.map((r) => (
            <li key={r.id} className="ct__card">
              <div className="ct__top">
                <div className="ct__who">
                  <b>{r.name}</b>
                  <small>{[r.organisation, r.country].filter(Boolean).join(' · ') || ' '}</small>
                </div>
                <span className={`ct__kind ct__kind--${r.kind}`}>{KIND_ONE[r.kind]}</span>
              </div>
              {r.standards?.length > 0 && <div className="ct__tags">{r.standards.map((s) => <span key={s}>{s}</span>)}</div>}
              {r.notes && <p className="ct__notes">{r.notes}</p>}
              <div className="ct__foot">
                <select className="ct__status" value={r.status} onChange={(e) => setStatus(r, e.target.value)} aria-label={t('contacts.status', 'Status')} data-status={r.status}>
                  {CONTACT_STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <div className="ct__acts">
                  {r.email && <a href={`mailto:${r.email}`} aria-label={`Email ${r.name}`} title={r.email}><Mail size={16} /></a>}
                  {waDigits(r.whatsapp).length >= 8 && <a href={`https://wa.me/${waDigits(r.whatsapp)}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${r.name}`} title={r.whatsapp}><MessageCircle size={16} /></a>}
                  <button onClick={() => openEdit(r)} aria-label={t('contacts.edit', 'Edit')}><Pencil size={16} /></button>
                  <button onClick={() => remove(r)} aria-label={t('contacts.delete', 'Delete')} className="is-del"><Trash2 size={16} /></button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="ct__hint">{t('contacts.clientsHint', 'A client you want to invite and be credited for? Add them on the')} <Link to="/referrals">{t('contacts.clientsLink', 'Clients screen')}</Link>.</p>

      <Modal isOpen={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? t('contacts.edit', 'Edit contact') : t('contacts.add', 'Add contact')}>
        <div className="ct__form">
          <Select label={t('contacts.type', 'Type')} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            {CONTACT_KINDS.map(([k]) => <option key={k} value={k}>{KIND_ONE[k]}</option>)}
          </Select>
          <Input label={t('contacts.name', 'Contact name')} value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input label={ORG_LABEL[form.kind]} value={form.organisation} maxLength={160} onChange={(e) => setForm({ ...form, organisation: e.target.value })} />
          <div className="ct__row">
            <Input label={t('contacts.country', 'Country')} value={form.country} maxLength={80} onChange={(e) => setForm({ ...form, country: e.target.value })} />
            <Input label={t('contacts.website', 'Website (optional)')} value={form.website} maxLength={200} onChange={(e) => setForm({ ...form, website: e.target.value })} />
          </div>
          <div className="ct__row">
            <Input label={t('contacts.email', 'Email')} type="email" value={form.email} maxLength={160} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input label={t('contacts.whatsapp', 'WhatsApp (with country code)')} value={form.whatsapp} maxLength={30} placeholder="+971 50 123 4567" onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} />
          </div>
          <div>
            <span className="ct__label">{t('contacts.standards', 'Standards discussed')}</span>
            <div className="ct__pick">
              {CONTACT_STANDARDS.map((s) => (
                <button type="button" key={s} className={form.standards.includes(s) ? 'is-on' : ''} onClick={() => toggleStd(s)} aria-pressed={form.standards.includes(s)}>{s}</button>
              ))}
            </div>
          </div>
          <Select label={t('contacts.status', 'Status')} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            {CONTACT_STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
          <Textarea label={t('contacts.notes', 'Notes: what was discussed and the next step')} rows={3} value={form.notes} maxLength={800} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          {formErr && <div className="ct__alert" role="alert">{formErr}</div>}
          <Button variant="primary" loading={saving} onClick={save}>{t('contacts.save', 'Save contact')}</Button>
        </div>
      </Modal>
    </div>
  );
}
