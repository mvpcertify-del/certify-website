import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Bell, CalendarCheck, ChevronDown, ClipboardCheck, Plus, Printer, Trash2 } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import { Button, Input, Select, Textarea } from '../../components/ui/FormElements';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { AUDIT_STANDARDS, FINDING_TYPES, createReviewExpiry, isNonconformity, parseClauseReferences, validateClosure } from '../../utils/clientAuditHelpers';
import './InternalAudits.css';

// Client > Internal audits. Standard-neutral references let an audit use ISO 27001 clauses/controls,
// existing QMS clauses, ISO 14001 references, or SOC 2 criteria without embedding licensed standard text.
// Findings retain evidence and corrective-action records so a printable report can show the audit trail.

const KIND_NAME = Object.fromEntries(FINDING_TYPES);
const EMPTY = { standard: 'ISO/IEC 27001:2022', title: '', planned_date: '', scope: '', lead_auditor: '', auditee: '', clauses: [], summary: '' };
const EMPTY_F = { clause: '', kind: 'minor_nc', statement: '', evidence: '', action_due: '', action_owner: '' };
const EMPTY_CLOSE = { root_cause: '', corrective_action: '', closure_verification: '' };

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
  const isReviewer = user?.role === 'auditor';
  const [audits, setAudits] = useState([]);
  const [findings, setFindings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reviewAccessRows, setReviewAccessRows] = useState([]);
  const [reviewAccessError, setReviewAccessError] = useState('');
  const [reviewerEmail, setReviewerEmail] = useState('');
  const [reviewerDays, setReviewerDays] = useState('30');
  const [reviewAccessSaving, setReviewAccessSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [referencesText, setReferencesText] = useState('');
  const [formErr, setFormErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [fForm, setFForm] = useState(EMPTY_F);
  const [fErr, setFErr] = useState('');
  const [closeId, setCloseId] = useState(null);
  const [closeForm, setCloseForm] = useState(EMPTY_CLOSE);
  const [closeErr, setCloseErr] = useState('');
  const [closing, setClosing] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState('');
  const [summaryErr, setSummaryErr] = useState('');
  const [summarySaving, setSummarySaving] = useState(false);
  const [printAuditId, setPrintAuditId] = useState(null);

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    if (isReviewer) {
      const access = await supabase.from('client_audit_review_access')
        .select('id, audit_id, client_id, auditor_email, expires_at, created_at')
        .is('revoked_at', null).gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false });
      if (access.error) {
        setError('Read-only audit access could not be loaded. The review-access migration may not be installed yet.');
        setLoading(false);
        return;
      }
      const grants = access.data || [];
      const auditIds = [...new Set(grants.map((grant) => grant.audit_id))];
      setReviewAccessRows(grants);
      if (!auditIds.length) {
        setAudits([]); setFindings([]); setError(''); setLoading(false); return;
      }
      const [a, f] = await Promise.all([
        supabase.from('client_audits').select('*').in('id', auditIds).order('planned_date', { ascending: true }),
        supabase.from('client_audit_findings').select('*').in('audit_id', auditIds).order('created_at', { ascending: true }),
      ]);
      if (a.error || f.error) setError(t('audits.loadFailed', 'The audits could not be loaded. Please try again shortly.'));
      else { setAudits(a.data || []); setFindings(f.data || []); setError(''); }
      setLoading(false);
      return;
    }
    const [a, f, access] = await Promise.all([
      supabase.from('client_audits').select('*').order('planned_date', { ascending: true }),
      supabase.from('client_audit_findings').select('*').order('created_at', { ascending: true }),
      supabase.from('client_audit_review_access').select('*').eq('client_id', user.id).order('created_at', { ascending: false }),
    ]);
    if (a.error || f.error) setError(t('audits.loadFailed', 'The audits could not be loaded. Please try again shortly.'));
    else { setAudits(a.data || []); setFindings(f.data || []); setError(''); }
    setReviewAccessRows(access.data || []);
    setReviewAccessError(access.error ? 'Reviewer access is unavailable until the phase 73 schema is applied.' : '');
    setLoading(false);
  }, [user, t, isReviewer]);
  // Supabase results are applied asynchronously; keep this fetch reusable after create/update actions.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const printAudit = audits.find((audit) => audit.id === printAuditId);
  const printFindings = printAudit ? findings.filter((finding) => finding.audit_id === printAudit.id) : [];
  useEffect(() => {
    if (!printAuditId) return undefined;
    const timer = window.setTimeout(() => window.print(), 120);
    return () => window.clearTimeout(timer);
  }, [printAuditId]);
  useEffect(() => {
    const clearPrint = () => setPrintAuditId(null);
    window.addEventListener('afterprint', clearPrint);
    return () => window.removeEventListener('afterprint', clearPrint);
  }, []);

  const stats = useMemo(() => {
    const today = todayKey();
    const live = audits.filter((a) => a.status === 'planned' || a.status === 'in_progress');
    return {
      upcoming: live.filter((a) => a.planned_date >= today).length,
      overdue: live.filter((a) => a.planned_date < today).length,
      actions: findings.filter((f) => isNonconformity(f.kind) && f.action_status === 'open').length,
    };
  }, [audits, findings]);

  const save = async () => {
    if (!form.title.trim()) return setFormErr(t('audits.needTitle', 'Give the audit a title.'));
    if (!form.planned_date) return setFormErr(t('audits.needDate', 'Choose the planned date.'));
    setSaving(true); setFormErr('');
    const { error: e } = await supabase.from('client_audits').insert({
      client_id: user.id, standard: form.standard, title: form.title.trim(), planned_date: form.planned_date,
      scope: form.scope.trim() || null, lead_auditor: form.lead_auditor.trim() || null,
      auditee: form.auditee.trim() || null, clauses: form.clauses, summary: form.summary.trim() || null,
    });
    setSaving(false);
    if (e) return setFormErr(t('audits.saveFailed', 'It could not be saved. Please try again.'));
    setAdding(false); setForm(EMPTY); setReferencesText(''); load();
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
    const isNc = isNonconformity(fForm.kind);
    if (!fForm.statement.trim()) return setFErr(t('audits.needStatement', 'Describe the finding.'));
    if (isNc && !fForm.action_due) return setFErr(t('audits.needActionDue', 'A nonconformity needs a corrective-action due date.'));
    if (isNc && !fForm.action_owner.trim()) return setFErr('Assign an owner to this corrective action.');
    setFErr('');
    const { error: e } = await supabase.from('client_audit_findings').insert({
      audit_id: audit.id, client_id: user.id, clause: fForm.clause.trim() || null, kind: fForm.kind,
      statement: fForm.statement.trim(), evidence: fForm.evidence.trim() || null,
      action_due: isNc ? fForm.action_due : null, action_owner: isNc ? fForm.action_owner.trim() : null,
    });
    if (e) return setFErr(t('audits.saveFailed', 'It could not be saved. Please try again.'));
    setFForm(EMPTY_F); load();
  };
  const closeAction = async (f) => {
    const validation = validateClosure(closeForm);
    if (validation) return setCloseErr(validation);
    setClosing(true); setCloseErr('');
    const { error: e } = await supabase.from('client_audit_findings').update({
      root_cause: closeForm.root_cause.trim(), corrective_action: closeForm.corrective_action.trim(),
      closure_verification: closeForm.closure_verification.trim(), action_status: 'closed', closed_at: new Date().toISOString(),
    }).eq('id', f.id).eq('client_id', user.id);
    setClosing(false);
    if (e) return setCloseErr(t('audits.saveFailed', 'It could not be saved. Please try again.'));
    setCloseId(null); setCloseForm(EMPTY_CLOSE); load();
  };
  const saveSummary = async (auditId) => {
    setSummarySaving(true); setSummaryErr('');
    const { error: e } = await supabase.from('client_audits').update({ summary: summaryDraft.trim() || null })
      .eq('id', auditId).eq('client_id', user.id);
    setSummarySaving(false);
    if (e) return setSummaryErr(t('audits.saveFailed', 'It could not be saved. Please try again.'));
    load();
  };
  const grantReviewer = async (audit) => {
    const email = reviewerEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setReviewAccessError('Enter the email address of an existing Certify.cx Auditor account.');
    const days = Number(reviewerDays);
    if (![7, 30, 90].includes(days)) return setReviewAccessError('Choose an access period of 7, 30, or 90 days.');
    setReviewAccessSaving(true); setReviewAccessError('');
    const { error: e } = await supabase.from('client_audit_review_access').insert({
      audit_id: audit.id, client_id: user.id, auditor_email: email, granted_by: user.id,
      expires_at: createReviewExpiry(days),
    });
    setReviewAccessSaving(false);
    if (e) return setReviewAccessError(e.code === '23505' ? 'A grant for this audit and email already exists. Revoke the old grant first.' : 'Read-only access could not be granted. Please check the audit schema and try again.');
    setReviewerEmail('');
    load();
  };
  const revokeReviewer = async (accessId) => {
    setReviewAccessSaving(true); setReviewAccessError('');
    const { error: e } = await supabase.from('client_audit_review_access')
      .update({ revoked_at: new Date().toISOString() }).eq('id', accessId).eq('client_id', user.id);
    setReviewAccessSaving(false);
    if (e) return setReviewAccessError('The reviewer grant could not be revoked. Please try again.');
    load();
  };

  return (
    <>
      <div className="page-container ia">
      <div className="page-header">
        <div>
          <h1 className="page-title">{isReviewer ? 'External audit review' : t('audits.title', 'Internal audits')}</h1>
          <p className="page-subtitle">{isReviewer ? 'Read-only review of the specific audit records shared with your Auditor account.' : t('audits.subtitle', 'Plan internal audits across ISO/IEC 27001, ISO 9001, ISO 14001 and SOC 2. Record evidence, corrective actions and report conclusions.')}</p>
        </div>
        {!isReviewer && <Button variant="primary" size="md" onClick={() => { setForm(EMPTY); setReferencesText(''); setFormErr(''); setAdding(true); }}><Plus size={18} /> {t('audits.add', 'Plan an audit')}</Button>}
      </div>

      {error && <div className="ia__alert" role="alert">{error}</div>}
      {isReviewer && <div className="ia__reviewer-banner"><ClipboardCheck size={18} /><span>Read-only access is scoped to each shared audit and expires automatically. You can review reports, evidence references, and open or closed nonconformities.</span></div>}

      <div className="ia__stats">
        <div><b>{stats.upcoming}</b><span>{t('audits.statUpcoming', 'Upcoming')}</span></div>
        <div className={stats.overdue ? 'is-bad' : ''}><b>{stats.overdue}</b><span>{t('audits.statOverdue', 'Overdue')}</span></div>
        <div className={stats.actions ? 'is-warn' : ''}><b>{stats.actions}</b><span>{t('audits.statActions', 'Open corrective actions')}</span></div>
      </div>

      {!isReviewer && (
        <div className="ia__note">
          <Bell size={18} />
          <p>{t('audits.reminderNote', 'You get a reminder 14, 7 and 1 days before each audit, on the day, and when it is late. The same for corrective actions. Reminders arrive here, by email and on WhatsApp.')}{' '}
            <Link to="/profile">{t('audits.addPhone', 'Add your WhatsApp number to your profile')}</Link></p>
        </div>
      )}

      {loading ? <p className="ia__muted">…</p> : audits.length === 0 ? (
        <div className="ia__empty">
          <ClipboardCheck size={34} />
          <h2>{isReviewer ? 'No audits shared with this account' : t('audits.emptyTitle', 'No internal audits yet')}</h2>
          <p>{isReviewer ? 'Ask the client to grant your Auditor account time-limited, read-only access to an audit.' : t('audits.emptyText', 'Create your first audit plan, select its standard, and record findings and evidence as the audit progresses.')}</p>
          {!isReviewer && <Button variant="primary" onClick={() => { setForm(EMPTY); setReferencesText(''); setFormErr(''); setAdding(true); }}><Plus size={16} /> {t('audits.add', 'Plan an audit')}</Button>}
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
                <button className="ia__head" onClick={() => { const nextOpen = !open; setOpenId(nextOpen ? a.id : null); setFForm(EMPTY_F); setFErr(''); setCloseId(null); setCloseForm(EMPTY_CLOSE); setSummaryDraft(a.summary || ''); setSummaryErr(''); }} aria-expanded={open}>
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
                    <div className="ia__audit-tools">
                      <div>
                        <h3>Audit report</h3>
                        <p className="ia__muted">Capture the conclusion and print a dated report with findings and evidence references.</p>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => setPrintAuditId(a.id)}><Printer size={15} /> Print report</Button>
                    </div>

                    <dl className="ia__meta">
                      <dt>Standard</dt><dd>{a.standard || 'Unspecified'}</dd>
                      <dt>Status</dt><dd>{a.status}</dd>
                      <dt>Planned</dt><dd>{fmt(a.planned_date)}</dd>
                      {a.completed_date && <><dt>Completed</dt><dd>{fmt(a.completed_date)}</dd></>}
                      {a.scope && <><dt>Scope</dt><dd>{a.scope}</dd></>}
                      {a.lead_auditor && <><dt>Lead auditor</dt><dd>{a.lead_auditor}</dd></>}
                      {a.auditee && <><dt>Auditee</dt><dd>{a.auditee}</dd></>}
                      {a.clauses?.length > 0 && <><dt>References</dt><dd className="ia__tags">{a.clauses.map((c) => <span key={c}>{c}</span>)}</dd></>}
                    </dl>

                    {isReviewer ? (
                      <div className="ia__summary ia__summary--readonly"><b>Audit summary and conclusion</b><p>{a.summary || 'No audit summary has been recorded.'}</p></div>
                    ) : (
                      <div className="ia__summary">
                        <Textarea label="Audit summary and conclusion" rows={3} value={summaryDraft} maxLength={2000} onChange={(e) => setSummaryDraft(e.target.value)} placeholder="Summarize the audit results, overall conclusion, and any follow-up needed." />
                        {summaryErr && <div className="ia__alert" role="alert">{summaryErr}</div>}
                        <Button size="sm" variant="outline" loading={summarySaving} onClick={() => saveSummary(a.id)}>Save report summary</Button>
                      </div>
                    )}

                    <h3>Findings and evidence</h3>
                    {fs.length === 0 ? <p className="ia__muted">No findings recorded.</p> : (
                      <ul className="ia__findings">
                        {fs.map((f) => {
                          const isNc = isNonconformity(f.kind);
                          return (
                            <li key={f.id}>
                              <div className="ia__finding-main">
                                <span className={`ia__kind ia__kind--${f.kind}`}>{KIND_NAME[f.kind] || f.kind}</span>
                                {f.clause && <span className="ia__clause">Reference {f.clause}</span>}
                                <p>{f.statement}</p>
                                {f.evidence && <p className="ia__evidence"><b>Evidence:</b> {f.evidence}</p>}
                                {isNc && (
                                  <div className="ia__capa">
                                    <small className={f.action_status === 'open' && f.action_due < todayKey() ? 'is-bad' : ''}>
                                      {f.action_status === 'closed' ? `Closed ${fmt(f.closed_at || f.action_due)}` : `Open corrective action · due ${fmt(f.action_due)}`}
                                    </small>
                                    <p><b>Owner:</b> {f.action_owner || 'Not assigned'}</p>
                                    {f.root_cause && <p><b>Root cause:</b> {f.root_cause}</p>}
                                    {f.corrective_action && <p><b>Corrective action:</b> {f.corrective_action}</p>}
                                    {f.closure_verification && <p><b>Closure verification:</b> {f.closure_verification}</p>}
                                  </div>
                                )}
                              </div>
                              {!isReviewer && isNc && f.action_status === 'open' && (closeId === f.id ? (
                                <div className="ia__closure">
                                  <Textarea label="Root cause" rows={2} value={closeForm.root_cause} onChange={(e) => setCloseForm({ ...closeForm, root_cause: e.target.value })} />
                                  <Textarea label="Corrective action taken" rows={2} value={closeForm.corrective_action} onChange={(e) => setCloseForm({ ...closeForm, corrective_action: e.target.value })} />
                                  <Textarea label="Effectiveness / closure verification" rows={2} value={closeForm.closure_verification} onChange={(e) => setCloseForm({ ...closeForm, closure_verification: e.target.value })} />
                                  {closeErr && <div className="ia__alert" role="alert">{closeErr}</div>}
                                  <div className="ia__closure-actions">
                                    <Button size="sm" variant="outline" onClick={() => { setCloseId(null); setCloseErr(''); }}>Cancel</Button>
                                    <Button size="sm" variant="primary" loading={closing} onClick={() => closeAction(f)}>Verify and close</Button>
                                  </div>
                                </div>
                              ) : (
                                <Button size="sm" variant="outline" onClick={() => { setCloseId(f.id); setCloseForm({ root_cause: f.root_cause || '', corrective_action: f.corrective_action || '', closure_verification: f.closure_verification || '' }); setCloseErr(''); }}>Record closure</Button>
                              ))}
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {!isReviewer && a.status !== 'cancelled' && (
                      <div className="ia__fform">
                        <h4>Add a finding</h4>
                        <div className="ia__row">
                          <Select label="Finding type" value={fForm.kind} onChange={(e) => setFForm({ ...fForm, kind: e.target.value })}>
                            {FINDING_TYPES.map(([kind, name]) => <option key={kind} value={kind}>{name}</option>)}
                          </Select>
                          <Input label="Clause / control / criterion reference" value={fForm.clause} maxLength={80} placeholder="e.g. 6.1.2, A.5.1, CC6.1" onChange={(e) => setFForm({ ...fForm, clause: e.target.value })} />
                        </div>
                        <Textarea label="Finding statement" rows={2} value={fForm.statement} maxLength={1000} onChange={(e) => setFForm({ ...fForm, statement: e.target.value })} />
                        <Textarea label="Evidence reference or record" rows={2} value={fForm.evidence} maxLength={1200} onChange={(e) => setFForm({ ...fForm, evidence: e.target.value })} placeholder="Document, interview, record ID, or evidence location" />
                        {isNonconformity(fForm.kind) && (
                          <div className="ia__row">
                            <Input label="Corrective-action owner" value={fForm.action_owner} maxLength={120} onChange={(e) => setFForm({ ...fForm, action_owner: e.target.value })} />
                            <Input label="Corrective-action due date" type="date" value={fForm.action_due} onChange={(e) => setFForm({ ...fForm, action_due: e.target.value })} />
                          </div>
                        )}
                        {fErr && <div className="ia__alert" role="alert">{fErr}</div>}
                        <Button size="sm" variant="primary" onClick={() => addFinding(a)}><Plus size={15} /> Add finding</Button>
                      </div>
                    )}

                    {!isReviewer && (
                      <div className="ia__review-access">
                        <h4>Third-party auditor access</h4>
                        <p>Grant an existing Certify.cx Auditor account read-only access to this audit only. No email is sent; access expires automatically and can be revoked here.</p>
                        {reviewAccessError ? <div className="ia__alert" role="alert">{reviewAccessError}</div> : (
                          <>
                            <div className="ia__row">
                              <Input label="Auditor account email" type="email" value={reviewerEmail} maxLength={254} onChange={(e) => setReviewerEmail(e.target.value)} placeholder="auditor@example.com" />
                              <Select label="Access period" value={reviewerDays} onChange={(e) => setReviewerDays(e.target.value)}>
                                <option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option>
                              </Select>
                            </div>
                            <Button size="sm" variant="outline" loading={reviewAccessSaving} onClick={() => grantReviewer(a)}>Grant read-only access</Button>
                          </>
                        )}
                        <ul className="ia__review-list">
                          {reviewAccessRows.filter((grant) => grant.audit_id === a.id).map((grant) => {
                            const expired = Date.parse(grant.expires_at) <= Date.now();
                            const state = grant.revoked_at ? 'Revoked' : expired ? 'Expired' : 'Active';
                            return (
                              <li key={grant.id}>
                                <span><b>{grant.auditor_email}</b><small>{state} · expires {fmt(grant.expires_at)}</small></span>
                                {!grant.revoked_at && <Button size="sm" variant="outline" loading={reviewAccessSaving} onClick={() => revokeReviewer(grant.id)}>Revoke</Button>}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}

                    {!isReviewer && <div className="ia__actions">
                      {live && <Button size="sm" variant="primary" onClick={() => patch(a.id, { status: 'completed', completed_date: todayKey() })}>{t('audits.complete', 'Mark completed')}</Button>}
                      {live && <Button size="sm" variant="outline" onClick={() => patch(a.id, { status: 'cancelled' })}>{t('audits.cancel', 'Cancel audit')}</Button>}
                      {!live && <Button size="sm" variant="outline" onClick={() => patch(a.id, { status: 'planned', completed_date: null })}>{t('audits.reopen', 'Reopen')}</Button>}
                      <button className="ia__del" onClick={() => remove(a.id)} aria-label={t('audits.delete', 'Delete audit')}><Trash2 size={16} /></button>
                    </div>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Modal isOpen={adding} onClose={() => setAdding(false)} title={t('audits.add', 'Plan an audit')}>
        <div className="ia__form">
          <Select label="Standard / framework" value={form.standard} onChange={(e) => setForm({ ...form, standard: e.target.value })}>
            {AUDIT_STANDARDS.map((standard) => <option key={standard.value} value={standard.value}>{standard.label}</option>)}
          </Select>
          <Input label={t('audits.fTitle', 'Audit title')} value={form.title} maxLength={120} placeholder="ISMS internal audit" onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <Input label={t('audits.fDate', 'Planned date')} type="date" value={form.planned_date} onChange={(e) => setForm({ ...form, planned_date: e.target.value })} />
          <div className="ia__row">
            <Input label={t('audits.fAuditor', 'Lead auditor')} value={form.lead_auditor} maxLength={80} onChange={(e) => setForm({ ...form, lead_auditor: e.target.value })} />
            <Input label={t('audits.fAuditee', 'Auditee (department or person)')} value={form.auditee} maxLength={80} onChange={(e) => setForm({ ...form, auditee: e.target.value })} />
          </div>
          <Textarea label={t('audits.fScope', 'Scope')} rows={2} value={form.scope} maxLength={400} onChange={(e) => setForm({ ...form, scope: e.target.value })} />
          <Input label="Clause / control / criterion references (comma-separated)" value={referencesText} maxLength={1000} placeholder="e.g. 4.1, 6.1.2, A.5.1" onChange={(e) => { setReferencesText(e.target.value); setForm({ ...form, clauses: parseClauseReferences(e.target.value) }); }} />
          <Textarea label="Audit objective or initial summary" rows={3} value={form.summary} maxLength={2000} onChange={(e) => setForm({ ...form, summary: e.target.value })} />
          {formErr && <div className="ia__alert" role="alert">{formErr}</div>}
          <Button variant="primary" loading={saving} onClick={save}>{t('audits.save', 'Save audit')}</Button>
        </div>
      </Modal>
      </div>
      {printAudit && (
        <section className="ia__print-report" aria-hidden="true">
          <header>
            <p className="ia__print-brand">Certify.cx™ · Internal audit report</p>
            <h1>{printAudit.title}</h1>
            <p>Generated {new Date().toLocaleString('en-GB')}</p>
          </header>
          <dl className="ia__print-meta">
            <dt>Standard</dt><dd>{printAudit.standard || 'Unspecified'}</dd>
            <dt>Status</dt><dd>{printAudit.status}</dd>
            <dt>Planned date</dt><dd>{fmt(printAudit.planned_date)}</dd>
            {printAudit.completed_date && <><dt>Completed date</dt><dd>{fmt(printAudit.completed_date)}</dd></>}
            {printAudit.scope && <><dt>Scope</dt><dd>{printAudit.scope}</dd></>}
            {printAudit.lead_auditor && <><dt>Lead auditor</dt><dd>{printAudit.lead_auditor}</dd></>}
            {printAudit.auditee && <><dt>Auditee</dt><dd>{printAudit.auditee}</dd></>}
            {printAudit.clauses?.length > 0 && <><dt>References</dt><dd>{printAudit.clauses.join(', ')}</dd></>}
          </dl>
          <h2>Summary and conclusion</h2>
          <p>{printAudit.summary || 'No audit summary has been recorded.'}</p>
          <h2>Findings and evidence</h2>
          {printFindings.length === 0 ? <p>No findings recorded.</p> : (
            <ol className="ia__print-findings">
              {printFindings.map((finding) => (
                <li key={finding.id}>
                  <h3>{KIND_NAME[finding.kind] || finding.kind}{finding.clause ? ` · Ref ${finding.clause}` : ''}</h3>
                  <p><b>Finding:</b> {finding.statement}</p>
                  {finding.evidence && <p><b>Evidence reference:</b> {finding.evidence}</p>}
                  {isNonconformity(finding.kind) && (
                    <>
                      <p><b>Action status:</b> {finding.action_status || 'open'} · <b>Owner:</b> {finding.action_owner || 'Not assigned'} · <b>Due:</b> {fmt(finding.action_due) || 'Not set'}</p>
                      {finding.root_cause && <p><b>Root cause:</b> {finding.root_cause}</p>}
                      {finding.corrective_action && <p><b>Corrective action:</b> {finding.corrective_action}</p>}
                      {finding.closure_verification && <p><b>Closure verification:</b> {finding.closure_verification}</p>}
                    </>
                  )}
                </li>
              ))}
            </ol>
          )}
          <footer>Internal audit record · generated from the current audit data</footer>
        </section>
      )}
    </>
  );
}
