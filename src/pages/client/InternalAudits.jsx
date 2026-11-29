import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Bell, CalendarCheck, ChevronDown, ClipboardCheck, Plus, Trash2 } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import { Button, Input, Select, Textarea } from '../../components/ui/FormElements';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { CLAUSES } from '../qms/qmsLib';
import './InternalAudits.css';

// Client > Internal audits. The client's own audit programme under ISO 9001 clause 9.2 (phase56):
// plan an audit, record findings against clauses, track each corrective action to its due date.
// The daily notification engine (api/_notifyEngine.js) reads these tables and reminds the client in-app, by email and by
// WhatsApp, so this page only has to keep the dates honest.

const KINDS = [
  ['conformity', 'Conformity'], ['observation', 'Observation'], ['minor_nc', 'Minor nonconformity'],
  ['major_nc', 'Major nonconformity'], ['opportunity', 'Opportunity for improvement'],
];
const KIND_NAME = Object.fromEntries(KINDS);
const NC = new Set(['minor_nc', 'major_nc']);
const EMPTY = { title: '', planned_date: '', scope: '', lead_auditor: '', auditee: '', clauses: [] };
const EMPTY_F = { clause: '', kind: 'minor_nc', statement: '', action_due: '' };

const todayKey = () => new Date().toISOString().slice(0, 10);
const diffDays = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);
const fmt = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

function timing(a) {
  if (a.status === 'completed') return { text: `Completed ${fmt(a.completed_date || a.planned_date)}`, tone: 'ok' };
  if (a.status === 'cancelled') return { text: 'Cancelled', tone: 'muted' };
  const d = diffDays(a.planned_date, todayKey());
  if (d < 0) return { text: `${-d} day${d === -1 ? '' : 's'} overdue`, tone: 'bad' };
  if (d === 0) return { text: 'Due today', tone: 'warn' };
  if (d <= 7) return { text: `In ${d} day${d === 1 ? '' : 's'}`, tone: 'warn' };
  return { text: `In ${d} days`, tone: 'info' };
}

export default function InternalAudits() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [audits, setAudits] = useState([]);
  const [findings, setFindings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [formErr, setFormErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [fForm, setFForm] = useState(EMPTY_F);
  const [fErr, setFErr] = useState('');

  const load = useCallback(async () => {
    if (!user?.id) return;
    const [a, f] = await Promise.all([
      supabase.from('client_audits').select('*').order('planned_date', { ascending: true }),
      supabase.from('client_audit_findings').select('*').order('created_at', { ascending: true }),
    ]);
    if (a.error || f.error) setError(t('audits.loadFailed', 'The audits could not be loaded. Please try again shortly.'));
    else { setAudits(a.data || []); setFindings(f.data || []); setError(''); }
    setLoading(false);
  }, [user?.id, t]);
  useEffect(() => { load(); }, [load]);

  const stats = useMemo(() => {
    const today = todayKey();
    const live = audits.filter((a) => a.status === 'planned' || a.status === 'in_progress');
    return {
      upcoming: live.filter((a) => a.planned_date >= today).length,
      overdue: live.filter((a) => a.planned_date < today).length,
      actions: findings.filter((f) => NC.has(f.kind) && f.action_status === 'open').length,
    };
  }, [audits, findings]);

  const save = async () => {
    if (!form.title.trim()) return setFormErr(t('audits.needTitle', 'Give the audit a title.'));
    if (!form.planned_date) return setFormErr(t('audits.needDate', 'Choose the planned date.'));
    setSaving(true); setFormErr('');
    const { error: e } = await supabase.from('client_audits').insert({
      client_id: user.id, title: form.title.trim(), planned_date: form.planned_date, scope: form.scope.trim() || null,
      lead_auditor: form.lead_auditor.trim() || null, auditee: form.auditee.trim() || null, clauses: form.clauses,
    });
    setSaving(false);
    if (e) return setFormErr(t('audits.saveFailed', 'It could not be saved. Please try again.'));
    setAdding(false); setForm(EMPTY); load();
  };

  const patch = async (id, values) => {
    const { error: e } = await supabase.from('client_audits').update(values).eq('id', id);
    if (e) setError(t('audits.saveFailed', 'It could not be saved. Please try again.')); else load();
  };
  const remove = async (id) => {
    if (!window.confirm(t('audits.confirmDelete', 'Delete this audit and its findings?'))) return;
    const { error: e } = await supabase.from('client_audits').delete().eq('id', id);
    if (e) setError(t('audits.saveFailed', 'It could not be saved. Please try again.')); else load();
  };

  const addFinding = async (audit) => {
    if (!fForm.statement.trim()) return setFErr(t('audits.needStatement', 'Describe the finding.'));
    if (NC.has(fForm.kind) && !fForm.action_due) return setFErr(t('audits.needActionDue', 'A nonconformity needs a date for its corrective action.'));
    setFErr('');
    const { error: e } = await supabase.from('client_audit_findings').insert({
      audit_id: audit.id, client_id: user.id, clause: fForm.clause || null, kind: fForm.kind, statement: fForm.statement.trim(),
      action_due: NC.has(fForm.kind) ? fForm.action_due : null,
    });
    if (e) return setFErr(t('audits.saveFailed', 'It could not be saved. Please try again.'));
    setFForm(EMPTY_F); load();
  };
  const closeAction = async (f) => {
    const { error: e } = await supabase.from('client_audit_findings').update({ action_status: 'closed', closed_at: new Date().toISOString() }).eq('id', f.id);
    if (e) setError(t('audits.saveFailed', 'It could not be saved. Please try again.')); else load();
  };

  const toggleClause = (c) => setForm((p) => ({ ...p, clauses: p.clauses.includes(c) ? p.clauses.filter((x) => x !== c) : [...p.clauses, c] }));

  return (
    <div className="page-container ia">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('audits.title', 'Internal audits')}</h1>
          <p className="page-subtitle">{t('audits.subtitle', 'Plan your ISO 9001:2026 internal audits, record findings and close corrective actions. We remind you before each date.')}</p>
        </div>
        <Button variant="primary" size="md" onClick={() => { setForm(EMPTY); setFormErr(''); setAdding(true); }}><Plus size={18} /> {t('audits.add', 'Plan an audit')}</Button>
      </div>

      {error && <div className="ia__alert" role="alert">{error}</div>}

      <div className="ia__stats">
        <div><b>{stats.upcoming}</b><span>{t('audits.statUpcoming', 'Upcoming')}</span></div>
        <div className={stats.overdue ? 'is-bad' : ''}><b>{stats.overdue}</b><span>{t('audits.statOverdue', 'Overdue')}</span></div>
        <div className={stats.actions ? 'is-warn' : ''}><b>{stats.actions}</b><span>{t('audits.statActions', 'Open corrective actions')}</span></div>
      </div>

      <div className="ia__note">
        <Bell size={18} />
        <p>{t('audits.reminderNote', 'You get a reminder 14, 7 and 1 days before each audit, on the day, and when it is late. The same for corrective actions. Reminders arrive here, by email and on WhatsApp.')}{' '}
          <Link to="/profile">{t('audits.addPhone', 'Add your WhatsApp number to your profile')}</Link></p>
      </div>

      {loading ? <p className="ia__muted">…</p> : audits.length === 0 ? (
        <div className="ia__empty">
          <ClipboardCheck size={34} />
          <h2>{t('audits.emptyTitle', 'No internal audits yet')}</h2>
          <p>{t('audits.emptyText', 'Clause 9.2 asks you to audit your quality system at planned intervals. Plan your first audit and we will remind you.')}</p>
          <Button variant="primary" onClick={() => { setForm(EMPTY); setAdding(true); }}><Plus size={16} /> {t('audits.add', 'Plan an audit')}</Button>
        </div>
      ) : (
        <ul className="ia__list">
          {audits.map((a) => {
            const tm = timing(a);
            const fs = findings.filter((f) => f.audit_id === a.id);
            const open = openId === a.id;
            const live = a.status === 'planned' || a.status === 'in_progress';
            return (
              <li key={a.id} className={`ia__card ${open ? 'is-open' : ''}`}>
                <button className="ia__head" onClick={() => { setOpenId(open ? null : a.id); setFForm(EMPTY_F); setFErr(''); }} aria-expanded={open}>
                  <span className="ia__icon"><CalendarCheck size={20} /></span>
                  <span className="ia__main">
                    <b>{a.title}</b>
                    <small>{a.standard} · {t('audits.planned', 'Planned')} {fmt(a.planned_date)}{a.lead_auditor ? ` · ${a.lead_auditor}` : ''}</small>
                  </span>
                  <span className={`ia__chip ia__chip--${tm.tone}`}>{tm.text}</span>
                  <ChevronDown size={18} className="ia__chev" />
                </button>

                {open && (
                  <div className="ia__body">
                    {(a.scope || a.auditee || a.clauses?.length > 0) && (
                      <dl className="ia__meta">
                        {a.scope && <><dt>{t('audits.scope', 'Scope')}</dt><dd>{a.scope}</dd></>}
                        {a.auditee && <><dt>{t('audits.auditee', 'Auditee')}</dt><dd>{a.auditee}</dd></>}
                        {a.clauses?.length > 0 && <><dt>{t('audits.clauses', 'Clauses')}</dt><dd className="ia__tags">{a.clauses.map((c) => <span key={c}>{c}</span>)}</dd></>}
                      </dl>
                    )}

                    <h3>{t('audits.findings', 'Findings')}</h3>
                    {fs.length === 0 ? <p className="ia__muted">{t('audits.noFindings', 'No findings recorded.')}</p> : (
                      <ul className="ia__findings">
                        {fs.map((f) => (
                          <li key={f.id}>
                            <div>
                              <span className={`ia__kind ia__kind--${f.kind}`}>{KIND_NAME[f.kind]}</span>
                              {f.clause && <span className="ia__clause">{t('audits.clause', 'Clause')} {f.clause}</span>}
                              <p>{f.statement}</p>
                              {NC.has(f.kind) && (
                                <small className={f.action_status === 'open' && f.action_due < todayKey() ? 'is-bad' : ''}>
                                  {f.action_status === 'closed' ? t('audits.actionClosed', 'Corrective action closed') : `${t('audits.actionDue', 'Corrective action due')} ${fmt(f.action_due)}`}
                                </small>
                              )}
                            </div>
                            {NC.has(f.kind) && f.action_status === 'open' && <Button size="sm" variant="outline" onClick={() => closeAction(f)}>{t('audits.closeAction', 'Close action')}</Button>}
                          </li>
                        ))}
                      </ul>
                    )}

                    {a.status !== 'cancelled' && (
                      <div className="ia__fform">
                        <h4>{t('audits.addFinding', 'Add a finding')}</h4>
                        <div className="ia__row">
                          <Select label={t('audits.kind', 'Type')} value={fForm.kind} onChange={(e) => setFForm({ ...fForm, kind: e.target.value })}>
                            {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                          </Select>
                          <Select label={t('audits.clause', 'Clause')} value={fForm.clause} onChange={(e) => setFForm({ ...fForm, clause: e.target.value })}>
                            <option value="">{t('audits.noClause', 'No clause')}</option>
                            {CLAUSES.map(([n, l]) => <option key={n} value={n}>{n} {l}</option>)}
                          </Select>
                        </div>
                        <Textarea label={t('audits.statement', 'What was found')} rows={2} value={fForm.statement} maxLength={600} onChange={(e) => setFForm({ ...fForm, statement: e.target.value })} />
                        {NC.has(fForm.kind) && <Input label={t('audits.actionDueLabel', 'Corrective action due date')} type="date" value={fForm.action_due} onChange={(e) => setFForm({ ...fForm, action_due: e.target.value })} />}
                        {fErr && <div className="ia__alert" role="alert">{fErr}</div>}
                        <Button size="sm" variant="primary" onClick={() => addFinding(a)}><Plus size={15} /> {t('audits.addFindingBtn', 'Add finding')}</Button>
                      </div>
                    )}

                    <div className="ia__actions">
                      {live && <Button size="sm" variant="primary" onClick={() => patch(a.id, { status: 'completed', completed_date: todayKey() })}>{t('audits.complete', 'Mark completed')}</Button>}
                      {live && <Button size="sm" variant="outline" onClick={() => patch(a.id, { status: 'cancelled' })}>{t('audits.cancel', 'Cancel audit')}</Button>}
                      {!live && <Button size="sm" variant="outline" onClick={() => patch(a.id, { status: 'planned', completed_date: null })}>{t('audits.reopen', 'Reopen')}</Button>}
                      <button className="ia__del" onClick={() => remove(a.id)} aria-label={t('audits.delete', 'Delete audit')}><Trash2 size={16} /></button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Modal isOpen={adding} onClose={() => setAdding(false)} title={t('audits.add', 'Plan an audit')}>
        <div className="ia__form">
          <Input label={t('audits.fTitle', 'Audit title')} value={form.title} maxLength={120} placeholder="Q1 process audit" onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <Input label={t('audits.fDate', 'Planned date')} type="date" value={form.planned_date} onChange={(e) => setForm({ ...form, planned_date: e.target.value })} />
          <div className="ia__row">
            <Input label={t('audits.fAuditor', 'Lead auditor')} value={form.lead_auditor} maxLength={80} onChange={(e) => setForm({ ...form, lead_auditor: e.target.value })} />
            <Input label={t('audits.fAuditee', 'Auditee (department or person)')} value={form.auditee} maxLength={80} onChange={(e) => setForm({ ...form, auditee: e.target.value })} />
          </div>
          <Textarea label={t('audits.fScope', 'Scope')} rows={2} value={form.scope} maxLength={400} onChange={(e) => setForm({ ...form, scope: e.target.value })} />
          <div>
            <span className="ia__label">{t('audits.fClauses', 'Clauses in scope')}</span>
            <div className="ia__pick">
              {CLAUSES.map(([n, l]) => (
                <button type="button" key={n} title={l} className={form.clauses.includes(n) ? 'is-on' : ''} onClick={() => toggleClause(n)} aria-pressed={form.clauses.includes(n)}>{n}</button>
              ))}
            </div>
          </div>
          {formErr && <div className="ia__alert" role="alert">{formErr}</div>}
          <Button variant="primary" loading={saving} onClick={save}>{t('audits.save', 'Save audit')}</Button>
        </div>
      </Modal>
    </div>
  );
}
