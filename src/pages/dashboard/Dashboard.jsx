import { useState, useEffect } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Building2, FileCheck2, Clock, UserCheck, Percent, PlusCircle, CheckCircle2, ChevronRight, Upload, FileText, AlertCircle, MessageSquare, Download, Trash2, Eye, XCircle, Award, Bell } from 'lucide-react';
import DashboardBoxes from '../../components/ui/DashboardBoxes';
import DepartmentInsights from './DepartmentInsights';
import DataTable from '../../components/ui/DataTable';
import StatusBadge from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/FormElements';
import { supabase } from '../../lib/supabase';
import { REGIONS, ROLES } from '../../utils/roles';
import { useAuth } from '../../contexts/AuthContext';
import { getPriceForStandard, computeTotal, PACKAGE_LABEL } from '../../utils/pricing';
import { ISO_CATALOG_LIST } from '../../utils/isoCatalog';
import Modal from '../../components/ui/Modal';
import './Dashboard.css';

// Phase 1: hide the assigned Certification Body card from clients until we
// re-introduce CB visibility post-MVP. Flip to false to restore.
const PHASE_1_HIDE_CB = true;

const STEP_KEYS = [
  // 'payment_received' sits with Submitted, not with Under Review: the money
  // has arrived but nobody has started reviewing the application yet, and
  // showing the client "Under Review" before that happens would be a lie.
  { id: 1, labelKey: 'dashboard.submitted', statuses: ['pending', 'awaiting_payment', 'payment_received'] },
  { id: 2, labelKey: 'dashboard.underReview', statuses: ['in_review'] },
  { id: 3, labelKey: 'dashboard.auditScheduled', statuses: ['audit_scheduled'] },
  { id: 4, labelKey: 'dashboard.certified', statuses: ['approved'] }
];

const getCurrentStepIndex = (status) => {
  const stepIndex = STEP_KEYS.findIndex(s => s.statuses.includes(status));
  return stepIndex >= 0 ? stepIndex : 0;
};

const ISO_DOCS = {
  '9001': ['Quality Management System Manual', 'Quality Policy Statement', 'Documented Procedures', 'Process Flow Charts', 'Internal Audit Reports', 'Management Review Minutes'],
  '27001': ['Information Security Policy', 'Risk Assessment Report', 'Statement of Applicability', 'Security Procedures Manual', 'Asset Inventory', 'Business Continuity Plan'],
  '14001': ['Environmental Policy', 'Environmental Aspects Register', 'Legal Compliance Register', 'Environmental Management Program', 'Waste Management Procedures', 'Emergency Preparedness Plan'],
  '45001': ['OH&S Policy', 'Hazard Identification & Risk Assessment', 'Legal Compliance Register', 'Emergency Response Procedures', 'Incident Investigation Reports', 'Worker Consultation Records'],
  '22000': ['Food Safety Policy', 'HACCP Plan', 'Prerequisite Programs', 'Flow Diagrams', 'Hazard Analysis Records', 'Traceability Procedures'],
  '13485': ['Quality Manual for Medical Devices', 'Design & Development Files', 'Risk Management File', 'Regulatory Requirements Register', 'Complaint Handling Procedures', 'Post-Market Surveillance Records'],
};

function getRequiredDocsForISO(isoName) {
  if (!isoName) return [];
  for (const [key, docs] of Object.entries(ISO_DOCS)) {
    if (isoName.includes(key)) return docs;
  }
  return [];
}

export default function Dashboard() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();

  // Prefer the DB-backed score, but fall back to the locally cached one so the
  // user is not re-prompted for the quiz if the profile column isn't persisting.
  const cachedGapScore = (() => {
    if (!user?.id) return null;
    const raw = localStorage.getItem(`gap_analysis_score_${user.id}`);
    if (raw == null) return null;
    const n = Number(raw);
    return Number.isNaN(n) ? null : n;
  })();
  const gapScore = user?.gap_analysis_score ?? cachedGapScore;

  const [clientApplications, setClientApplications] = useState([]);
  const [adminApplications, setAdminApplications] = useState([]);
  const [auditorApplications, setAuditorApplications] = useState([]);
  const [cbApplications, setCbApplications] = useState([]);
  const [fetchingApps, setFetchingApps] = useState(false);
  const [documents, setDocuments] = useState([]);
  const [fetchingDocs, setFetchingDocs] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [assignedCbRegistry, setAssignedCbRegistry] = useState(null);

  // --- Certification picker on the "ready for certification" step (9 Aug) ---
  // The client picks one or more standards, confirms them in a payment popup,
  // and goes straight to checkout for the whole basket.
  const [selectedStandards, setSelectedStandards] = useState([]); // ISO slugs
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [startingCheckout, setStartingCheckout] = useState(false);
  const [checkoutError, setCheckoutError] = useState(null);

  const toggleStandard = (slug) => {
    setSelectedStandards(prev => (
      prev.includes(slug) ? prev.filter(s => s !== slug) : [...prev, slug]
    ));
  };

  // Keep the picked order — it decides which application the buyer registers
  // against first after paying.
  const chosenStandards = selectedStandards
    .map(slug => ISO_CATALOG_LIST.find(iso => iso.slug === slug))
    .filter(Boolean);

  // Headline figure only: the org-size surcharges and any coupon are added on
  // the checkout page, which recomputes with the same helper. The basket is
  // passed as a list of slugs rather than a count — since 12 Aug the catalog
  // has two price points, so "3 certifications" no longer implies a price.
  const basketTotals = computeTotal({ standardSlugs: chosenStandards.map(iso => iso.slug) });

  // Creates one application per chosen standard — a certification is audited
  // and certified individually, so they cannot share a row — then hands the
  // basket to the existing checkout page, which charges for all of them in a
  // single payment.
  const startCheckout = async () => {
    if (!chosenStandards.length || startingCheckout) return;
    setStartingCheckout(true);
    setCheckoutError(null);
    try {
      const { data, error } = await supabase
        .from('applications')
        .insert(chosenStandards.map(iso => ({
          client_id: user.id,
          status: 'awaiting_registration',
          selected_package: PACKAGE_LABEL,
          recommended_iso: iso.code,
          ...(user?.company_name ? { company_name: user.company_name } : {}),
        })))
        .select('id');

      if (error) throw error;
      const ids = (data || []).map(row => row.id).filter(Boolean);
      if (!ids.length) throw new Error('No application was created.');

      const [primary, ...rest] = ids;
      navigate(`/client/checkout/${primary}${rest.length ? `?also=${rest.join(',')}` : ''}`);
    } catch (err) {
      console.error('Failed to start certification checkout:', err);
      setCheckoutError(err.message || t('dashboard.checkoutStartFailed'));
      setStartingCheckout(false);
    }
  };

  useEffect(() => {
    if (!user) return;

    const fetchApps = async () => {
      setFetchingApps(true);
      if (user.role === ROLES.CLIENT) {
        const { data } = await supabase
          .from('applications')
          .select('*')
          .eq('client_id', user.id)
          .order('created_at', { ascending: false });
        if (data) setClientApplications(data);
      } else if (user.role === ROLES.SUPER_ADMIN || user.role === ROLES.REGIONAL_ADMIN) {
        const { data } = await supabase
          .from('applications')
          .select('*, auditor:profiles!assigned_auditor_id(full_name), client:profiles!client_id(region)')
          .order('created_at', { ascending: false });
        if (data) {
          // Fetch CB names from the certification_bodies registry
          const cbIds = [...new Set(data.map(a => a.assigned_cb_id).filter(Boolean))];
          let cbMap = {};
          if (cbIds.length > 0) {
            const { data: cbRegistry } = await supabase
              .from('certification_bodies')
              .select('id, name, acronym')
              .in('id', cbIds);
            if (cbRegistry) cbMap = Object.fromEntries(cbRegistry.map(cb => [cb.id, cb.acronym ? `${cb.name} (${cb.acronym})` : cb.name]));
          }
          let flattened = data.map(app => ({
            ...app,
            auditor_name: app.auditor?.full_name || 'Unassigned',
            cb_name: cbMap[app.assigned_cb_id] || 'Unassigned',
            client_region: app.client?.region || null,
          }));
          // Regional Admin: only show applications from their region.
          // Fail-closed — a null region shows nothing, not every region.
          if (user.role === ROLES.REGIONAL_ADMIN) {
            flattened = user.region ? flattened.filter(app => app.client_region === user.region) : [];
          }
          setAdminApplications(flattened);
        }
      } else if (user.role === ROLES.AUDITOR) {
        const { data } = await supabase
          .from('applications')
          .select('*')
          .eq('assigned_auditor_id', user.id)
          .order('created_at', { ascending: false });
        if (data) setAuditorApplications(data);
      } else if (user.role === ROLES.CERTIFICATION_BODY) {
        // Look up the CB registry row(s) this user owns, then fetch applications
        // assigned to any of those registry rows.
        const { data: myCbs } = await supabase
          .from('certification_bodies')
          .select('id')
          .eq('created_by', user.id);
        const cbRegistryIds = (myCbs || []).map(cb => cb.id);
        if (cbRegistryIds.length > 0) {
          const { data } = await supabase
            .from('applications')
            .select('*')
            .in('assigned_cb_id', cbRegistryIds)
            .order('created_at', { ascending: false });
          if (data) setCbApplications(data);
        } else {
          setCbApplications([]);
        }
      }
      setFetchingApps(false);
    };
    fetchApps();
    // Keyed on the identity/role/region this query actually reads, not on the
    // whole `user` object — Supabase replaces that object on every tab refocus
    // (TOKEN_REFRESHED), which re-ran the fetch and flashed the list back to
    // "Loading" each time the user came back from another window.
  }, [user?.id, user?.role, user?.region]);


  // Two figures the client's box grid shows that nothing else on this page
  // needed. Head-only counts: the client never sees these rows here, and
  // downloading a hundred notifications to render one number is the wrong
  // trade. Either may stay null — DashboardBoxes then draws an em-dash rather
  // than inventing a zero.
  const [clientCertCount, setClientCertCount] = useState(null);
  const [clientUnread, setClientUnread] = useState(null);

  useEffect(() => {
    if (!user?.id || user?.role !== ROLES.CLIENT) return;
    let mounted = true;
    supabase.from('certificates').select('*', { count: 'exact', head: true })
      .eq('client_id', user.id)
      .then(({ count, error }) => { if (mounted) setClientCertCount(error ? null : count || 0); },
            () => { if (mounted) setClientCertCount(null); });
    supabase.from('notifications').select('*', { count: 'exact', head: true })
      .eq('user_id', user.id).eq('read', false)
      .then(({ count, error }) => { if (mounted) setClientUnread(error ? null : count || 0); },
            () => { if (mounted) setClientUnread(null); });
    return () => { mounted = false; };
  }, [user?.id, user?.role]);

  const [selectedAppId, setSelectedAppId] = useState(null);
  // A row still at 'awaiting_registration' was created at the payment step and
  // never paid for — an abandoned basket, not an application the client has
  // started. Treating one as the active application filled the dashboard with a
  // tracker stuck on step 1 and no way forward (the "Complete Payment" card only
  // appears for 'awaiting_payment'), while hiding the certification picker the
  // client needs in order to try again. They are still listed under Past
  // Applications, so nothing is concealed.
  const registeredApplications = clientApplications.filter(
    a => a.status !== 'awaiting_registration'
  );
  const activeApp = selectedAppId
    ? clientApplications.find(a => a.id === selectedAppId) || registeredApplications[0]
    : registeredApplications[0];

  // Everything except the one being viewed above. This used to drop the first
  // row by position, which assumed the active application is always the newest —
  // it no longer is, since an unpaid basket sorts first but is not shown as
  // active, and it would otherwise vanish from this table entirely.
  const pastApplications = clientApplications.filter(a => a.id !== activeApp?.id);

  // Client: reveal the assigned certification body only after payment is
  // completed. Online card/PayPal orders are marked 'paid' on the success
  // redirect; offline (MoneyGram / bank transfer) orders only count once an
  // admin verifies receipt ('verified'). An unverified offline order must NOT
  // reveal the CB even after an admin advances its status. Legacy rows (no
  // payment_status) fall back to the old status heuristic so they keep access.
  const isPaid = !!activeApp && (
    activeApp.payment_status === 'paid' ||
    activeApp.payment_status === 'verified' ||
    (activeApp.payment_status == null && !['pending', 'awaiting_payment', 'awaiting_registration'].includes(activeApp.status))
  );

  useEffect(() => {
    if (!activeApp || !isPaid || !activeApp.assigned_cb_id) {
      setAssignedCbRegistry(null);
      return;
    }
    const fetchAssignedCb = async () => {
      const { data } = await supabase
        .from('certification_bodies')
        .select(`
          id, name, acronym, website, country,
          cb_accreditation_bodies ( accreditation_bodies ( name, acronym ) )
        `)
        .eq('id', activeApp.assigned_cb_id)
        .maybeSingle();
      if (data) setAssignedCbRegistry(data);
    };
    fetchAssignedCb();
  }, [activeApp, isPaid]);

  useEffect(() => {
    if (!activeApp) return;
    const fetchDocs = async () => {
      setFetchingDocs(true);
      const { data, error } = await supabase
        .from('documents')
        .select('*')
        .eq('application_id', activeApp.id)
        .order('uploaded_at', { ascending: false });
      if (error) {
        console.error('Error fetching documents:', error);
      }
      if (data) setDocuments(data);
      setFetchingDocs(false);
    };
    fetchDocs();
  }, [activeApp]);

  const [docError, setDocError] = useState('');
  const [deletingDocId, setDeletingDocId] = useState(null);

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file || !activeApp) return;
    setUploadingDoc(true);
    setDocError('');

    try {
      // 1. Create the document record first to get the ID
      const { data, error: insertError } = await supabase.from('documents').insert([{
        application_id: activeApp.id,
        client_id: user.id,
        file_name: file.name,
        file_size: `${(file.size / 1024 / 1024).toFixed(2)}MB`
      }]).select();

      if (insertError) throw insertError;

      if (data && data.length > 0) {
        const docRecord = data[0];
        // 2. Upload actual file to Supabase Storage
        const storagePath = `${activeApp.id}/${docRecord.id}`;
        const { error: uploadError } = await supabase.storage
          .from('application-documents')
          .upload(storagePath, file, { upsert: true });

        if (uploadError) {
          // Rollback the DB record if storage upload fails
          await supabase.from('documents').delete().eq('id', docRecord.id);
          throw uploadError;
        }

        setDocuments([docRecord, ...documents]);
      }
    } catch (err) {
      console.error('Document upload error:', err);
      setDocError('Failed to upload document: ' + (err.message || 'Unknown error'));
    }
    setUploadingDoc(false);
    e.target.value = '';
  };

  const handleDocDownload = async (doc) => {
    try {
      const storagePath = `${activeApp.id}/${doc.id}`;
      const { data, error } = await supabase.storage.from('application-documents').download(storagePath);
      if (error) throw error;
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.file_name || 'document';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error downloading document:', err);
      setDocError('Failed to download document.');
    }
  };

  const handleDocView = async (doc) => {
    try {
      const storagePath = `${activeApp.id}/${doc.id}`;
      const { data, error } = await supabase.storage.from('application-documents').download(storagePath);
      if (error) throw error;
      const url = URL.createObjectURL(data);
      window.open(url, '_blank');
    } catch (err) {
      console.error('Error viewing document:', err);
      setDocError('Failed to open document.');
    }
  };

  const handleDocDelete = async (doc) => {
    if (!window.confirm(`Are you sure you want to delete "${doc.file_name}"?`)) return;
    setDeletingDocId(doc.id);
    setDocError('');
    try {
      // Delete from storage first
      const storagePath = `${activeApp.id}/${doc.id}`;
      await supabase.storage.from('application-documents').remove([storagePath]);

      // Delete the DB record
      const { error } = await supabase.from('documents').delete().eq('id', doc.id);
      if (error) throw error;

      setDocuments(prev => prev.filter(d => d.id !== doc.id));
    } catch (err) {
      console.error('Error deleting document:', err);
      setDocError('Failed to delete document.');
    }
    setDeletingDocId(null);
  };

  // A referral or consultancy partner has no branch in the ladder below, so
  // they fell through to the final `else` and were shown "Your portal is
  // currently being set up. Check back later." That is the blank screen a live
  // partner reported on 7 Sep, and it is a lie — their portal is built, it is
  // just at /referral-dashboard.
  //
  // The sidebar stopped linking here for them on 6 Sep, but a bookmark, an old
  // email link, or the layout's Back button can still land them on /dashboard.
  // Redirecting closes the hole rather than papering over it; adding a sixth
  // branch that duplicates the partner dashboard would be two screens to keep
  // in step, and one of them would rot.
  if (user?.role === ROLES.REFERRAL || user?.role === ROLES.CONSULTANCY) {
    return <Navigate to="/referral-dashboard" replace />;
  }

  if (!user || loading) return <div className="page-container"><p>{t('common.loadingDashboard')}</p></div>;

  const isClient = user?.role === ROLES.CLIENT;
  // Investors ride on the `client` role but are not seeking a certificate of
  // their own, so the "Take your free Gap Analysis" prompt is meaningless to
  // them (client instruction, 19 Jul: "the Gap Analysis is only optional for
  // clients"). Consultancies have their own role since phase22 and so no longer
  // reach this branch at all; the check is kept for accounts created before
  // that migration ran.
  const seeksCertification = isClient
    && user?.stakeholder_type !== 'consultancy'
    && user?.stakeholder_type !== 'investor';
  const isAdmin = user?.role === ROLES.SUPER_ADMIN || user?.role === ROLES.REGIONAL_ADMIN;
  const isAuditor = user?.role === ROLES.AUDITOR;
  const isCB = user?.role === ROLES.CERTIFICATION_BODY;

  // Compute Metrics for Admins
  const totalApplications = adminApplications.length;
  const activeReview = adminApplications.filter(r => r.status === 'in_review').length;
  const pendingProcessing = adminApplications.filter(r => r.status === 'pending').length;
  const awaitingPayment = adminApplications.filter(r => r.status === 'awaiting_payment').length;
  const approvedCertifications = adminApplications.filter(r => r.status === 'approved').length;

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('dashboard.title')}</h1>
          <p className="page-subtitle">{isClient ? t('dashboard.manageApplications') : t('dashboard.platformOverview')}</p>
        </div>
      </div>

      {isClient ? (
        <div className="dashboard__client-layout">
          {/* The client's dashboard is a purchase-and-tracking flow, not a
              stats board, so the boxes sit ABOVE it as navigation rather than
              replacing it — the client asked for the box format as the
              standard (8 Sep), not for the funnel underneath to be rebuilt as
              tiles. Everything below this grid is unchanged. */}
          <DashboardBoxes
            boxes={[
              { key: 'apply', icon: PlusCircle, color: '#3ECF8E', value: registeredApplications.length, label: t('nav.newApplication'), path: '/client/apply' },
              { key: 'certs', icon: Award, color: '#60A5FA', value: clientCertCount, label: t('nav.myCertificates'), path: '/client/certificates' },
              { key: 'browse', icon: FileCheck2, color: '#A78BFA', value: ISO_CATALOG_LIST.length, label: t('dashboard.browseCertifications'), path: '/certifications' },
              { key: 'notifications', icon: Bell, color: '#f59e0b', value: clientUnread, label: t('nav.notifications'), path: '/notifications' },
            ]}
          />
          {/* The new visual dashboard, on for every client (client, 12 Dec). */}
          <DepartmentInsights slug="client" ownerId={user.id} />
          {!fetchingApps && registeredApplications.length === 0 && seeksCertification ? (
            <div className="dashboard__empty-state" style={{ textAlign: 'center', padding: '40px', background: 'var(--surface-color)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-color)' }}>
              {gapScore == null ? (
                <>
                  <FileCheck2 size={48} color="var(--text-muted)" style={{ margin: '0 auto 16px' }} />
                  <h3 style={{ marginBottom: '8px' }}>{t('dashboard.takeGapAnalysis')}</h3>
                  <p style={{ color: 'var(--text-muted)', marginBottom: '24px' }}>{t('dashboard.takeGapAnalysisDesc')}</p>
                  {/* The gap analysis is a recommendation, not a gate. Before
                      this second button a new client's only option was the
                      quiz — there was no route from the dashboard to the
                      certification catalogue at all (24 Jul: "cannot access
                      any certifications"). */}
                  <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
                    <Button onClick={() => navigate('/client/gap-analysis')}>{t('dashboard.takeGapAnalysisBtn')}</Button>
                    <Button variant="secondary" onClick={() => navigate('/certifications')}>{t('dashboard.browseCertifications')}</Button>
                  </div>
                </>
              ) : gapScore < 60 ? (
                <>
                  <AlertCircle size={48} color="var(--color-warning)" style={{ margin: '0 auto 16px' }} />
                  <h3 style={{ marginBottom: '8px' }}>{t('dashboard.gapCompleted')}</h3>
                  <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--color-warning)', margin: '12px 0' }}>
                    {t('dashboard.yourScore', { score: gapScore })}
                  </div>
                  <p style={{ color: 'var(--text-muted)', marginBottom: '24px' }}>
                    {t('dashboard.needsWork')}
                  </p>
                  {/* This branch previously rendered NO action at all: a client
                      who scored under 60 was left on a page with nothing to
                      click and no way to buy. A low score is advisory — it must
                      not block the purchase. */}
                  <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
                    <Button onClick={() => navigate('/certifications')}>{t('dashboard.browseCertifications')}</Button>
                    <Button variant="secondary" onClick={() => navigate('/client/gap-analysis')}>{t('dashboard.retakeGapAnalysis')}</Button>
                  </div>
                </>
              ) : (
                <>
                  <CheckCircle2 size={48} color="var(--color-success)" style={{ margin: '0 auto 16px' }} />
                  <h3 style={{ marginBottom: '8px' }}>{t('dashboard.readyForCert')}</h3>
                  <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--color-success)', margin: '12px 0' }}>
                    {t('dashboard.yourScore', { score: gapScore })}
                  </div>
                  <p style={{ color: 'var(--text-muted)', marginBottom: '24px' }}>
                    {t('dashboard.readyForCertDesc')}
                  </p>
                  {/* Every catalog standard, not the six that used to be typed
                      out here by hand (client, 9 Aug: "All certificates should
                      be displayed"). ISO_CATALOG is the same source the public
                      pricing pages read, so the two can no longer drift. */}
                  <p className="dashboard__picker-hint">{t('dashboard.selectCertsHint')}</p>
                  <div className="dashboard__cert-picker">
                    {ISO_CATALOG_LIST.map(iso => {
                      const selected = selectedStandards.includes(iso.slug);
                      return (
                        <button
                          key={iso.slug}
                          type="button"
                          role="checkbox"
                          aria-checked={selected}
                          onClick={() => toggleStandard(iso.slug)}
                          className={`dashboard__cert-card${selected ? ' dashboard__cert-card--selected' : ''}`}
                        >
                          <span className="dashboard__cert-check" aria-hidden="true">
                            {selected ? <CheckCircle2 size={18} /> : <Award size={18} />}
                          </span>
                          <span className="dashboard__cert-text">
                            <span className="dashboard__cert-code">{iso.code}</span>
                            <span className="dashboard__cert-desc">{t(iso.titleKey)}</span>
                          </span>
                          {/* The catalog has two price points, so the price
                              belongs on the card the buyer is choosing from —
                              not first revealed in the payment popup. */}
                          <span className="dashboard__cert-price">
                            ${getPriceForStandard(iso.slug).toLocaleString()}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <Button
                    disabled={chosenStandards.length === 0}
                    onClick={() => { setCheckoutError(null); setShowPaymentModal(true); }}
                  >
                    {chosenStandards.length > 1
                      ? t('dashboard.startCertAppCount', { n: chosenStandards.length })
                      : t('dashboard.startCertApp')}
                  </Button>

                  {/* Payment popup. It confirms exactly what is being bought
                      and what it costs before any row is written; the checkout
                      page behind it recomputes the same total server-side. */}
                  <Modal
                    isOpen={showPaymentModal}
                    onClose={() => { if (!startingCheckout) setShowPaymentModal(false); }}
                    title={t('dashboard.paymentModalTitle')}
                    size="md"
                  >
                    <p className="dashboard__pay-intro">{t('dashboard.paymentModalDesc')}</p>

                    <ul className="dashboard__pay-list">
                      {chosenStandards.map((iso, idx) => (
                        <li key={iso.slug} className="dashboard__pay-row">
                          <span>
                            <strong>{iso.code}</strong>
                            <span className="dashboard__pay-sub">{t(iso.titleKey)}</span>
                          </span>
                          <span className="dashboard__pay-amount">
                            {/* Priced per row — a basket can mix the two price
                                points, so one shared figure would be wrong. */}
                            ${(basketTotals.prices[idx] ?? 0).toLocaleString()}
                          </span>
                        </li>
                      ))}
                    </ul>

                    <div className="dashboard__pay-total">
                      <span>{t('payment.totalAmount')}</span>
                      <strong>${basketTotals.subtotal.toLocaleString()}</strong>
                    </div>

                    <p className="dashboard__pay-note">{t('dashboard.paymentModalNote')}</p>

                    {checkoutError && (
                      <div className="dashboard__pay-error">
                        <AlertCircle size={16} /> <span>{checkoutError}</span>
                      </div>
                    )}

                    <div className="dashboard__pay-actions">
                      <Button
                        variant="secondary"
                        onClick={() => setShowPaymentModal(false)}
                        disabled={startingCheckout}
                      >
                        {t('common.cancel')}
                      </Button>
                      <Button onClick={startCheckout} loading={startingCheckout}>
                        {t('dashboard.proceedToPayment')}
                      </Button>
                    </div>
                  </Modal>
                </>
              )}
            </div>
          ) : fetchingApps ? (
            <p>{t('dashboard.loadingApps')}</p>
          ) : (
            <>
              {activeApp && (
                <>
                  <div className="dashboard__section dashboard__tracker-section">
                    <div className="dashboard__section-header" style={{ marginBottom: '2rem' }}>
                      <h2 className="dashboard__section-title">{t('dashboard.activeApp', { iso: activeApp.recommended_iso || t('dashboard.pendingISOAnalysis') })}</h2>
                      <StatusBadge status={activeApp.status} />
                    </div>
                    
                    {/* Stepper */}
                    <div className="tracker-stepper">
                      {STEP_KEYS.map((step, idx) => {
                        const currentIdx = getCurrentStepIndex(activeApp.status);
                        const isCompleted = idx < currentIdx;
                        const isActive = idx === currentIdx;
                        
                        return (
                          <div key={step.id} className={`stepper-item ${isActive ? 'active' : ''} ${isCompleted ? 'completed' : ''}`}>
                            <div className="stepper-icon">
                              {isCompleted ? <CheckCircle2 size={20} /> : <span>{step.id}</span>}
                            </div>
                            <div className="stepper-label">{t(step.labelKey)}</div>
                            {idx < STEP_KEYS.length - 1 && <div className="stepper-connector" />}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Tasks & Messages Grid */}
                  <div className="dashboard__grid">
                    <div className="dashboard__section">
                      <div className="section-subtitle-container">
                        <AlertCircle size={18}/> <h3 className="section-subtitle">{t('dashboard.tasksRequired')}</h3>
                      </div>
                      <div className="tasks-container">
                        {activeApp.status === 'awaiting_payment' ? (
                          <div className="task-card action-required">
                            <h4>Complete Payment for {activeApp.recommended_iso || 'ISO Application'}</h4>
                            <p>Your application is ready for processing. Please complete the payment to proceed.</p>
                            {(() => {
                              const headlinePrice = getPriceForStandard(activeApp.recommended_iso, activeApp.selected_package);
                              return (
                                <Button style={{ width: '100%' }} onClick={() => navigate(`/client/checkout/${activeApp.id}`, { state: { price: headlinePrice, iso: activeApp.recommended_iso } })}>
                                  Pay ${headlinePrice?.toLocaleString()}
                                </Button>
                              );
                            })()}
                          </div>
                        ) : activeApp.status === 'in_review' ? (
                          <div className="task-card action-required">
                            <h4>Upload required compliance documents</h4>
                            <p>Please upload your compliance procedures and manuals in the Document Management section below.</p>
                          </div>
                        ) : (
                          <div className="task-card success">
                            <CheckCircle2 size={24} style={{ marginBottom: '12px', color: 'var(--color-success)' }} />
                            <h4>{t('dashboard.allSet')}</h4>
                            <p>{t('dashboard.noTasks')}</p>
                          </div>
                        )}
                      </div>
                    </div>
                    
                    <div className="dashboard__section">
                      <div className="section-subtitle-container">
                        <MessageSquare size={18}/> <h3 className="section-subtitle">{t('dashboard.messagesUpdates')}</h3>
                      </div>
                      <ul className="messages-list">
                        <li>
                          <div className="message-icon system"><FileCheck2 size={16}/></div>
                          <div className="message-content">
                            <strong>System:</strong> Application received successfully.
                          </div>
                        </li>
                        {activeApp.recommended_iso && (
                          <li>
                            <div className="message-icon system"><FileCheck2 size={16}/></div>
                            <div className="message-content">
                              <strong>AI Recommendation:</strong> We analyzed your industry and recommended <span>{activeApp.recommended_iso}</span>.
                            </div>
                          </li>
                        )}
                        {getCurrentStepIndex(activeApp.status) >= 1 && (
                          <li>
                            <div className="message-icon admin"><UserCheck size={16}/></div>
                            <div className="message-content">
                              <strong>Admin:</strong> Your application is now under review.
                            </div>
                          </li>
                        )}
                        {getCurrentStepIndex(activeApp.status) >= 2 && (
                          <li>
                            <div className="message-icon admin"><Clock size={16}/></div>
                            <div className="message-content">
                              <strong>Admin:</strong> Your audit has been scheduled. Prepare your documents.
                            </div>
                          </li>
                        )}
                        {getCurrentStepIndex(activeApp.status) === 3 && (
                          <li>
                            <div className="message-icon success"><CheckCircle2 size={16}/></div>
                            <div className="message-content">
                              <strong>Admin:</strong> Congratulations! You are now certified.{' '}
                              <a
                                onClick={(e) => { e.preventDefault(); navigate('/client/certificates'); }}
                                href="/client/certificates"
                                style={{ color: '#2563eb', fontWeight: 600 }}
                              >
                                View your certificate →
                              </a>
                            </div>
                          </li>
                        )}
                      </ul>
                    </div>
                  </div>

                  {/* Assigned Certification Body — revealed only after payment */}
                  {!PHASE_1_HIDE_CB && isPaid && assignedCbRegistry && (
                    <div className="dashboard__section" style={{ marginTop: '2rem' }}>
                      <div className="section-subtitle-container">
                        <Award size={18} /> <h3 className="section-subtitle" style={{ margin: 0 }}>{t('dashboard.yourCertBody')}</h3>
                      </div>
                      <div style={{
                        marginTop: 14,
                        padding: '16px 18px',
                        background: 'var(--color-bg-primary)',
                        border: '1px solid var(--color-border)',
                        borderRadius: 'var(--radius-md)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{
                            width: 40, height: 40,
                            background: 'rgba(62,207,142,0.12)',
                            color: 'var(--color-accent, #3ECF8E)',
                            borderRadius: 8,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            flexShrink: 0,
                          }}>
                            <Award size={20} />
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: '1rem' }}>
                              {assignedCbRegistry.name}
                              {assignedCbRegistry.acronym && (
                                <span style={{ color: 'var(--color-text-tertiary)', fontWeight: 400, fontSize: '0.85rem', marginLeft: 8 }}>
                                  ({assignedCbRegistry.acronym})
                                </span>
                              )}
                            </div>
                            {assignedCbRegistry.country && (
                              <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                                {assignedCbRegistry.country}
                              </div>
                            )}
                          </div>
                        </div>

                        {assignedCbRegistry.cb_accreditation_bodies?.length > 0 && (
                          <div>
                            <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-text-tertiary)', marginBottom: 6 }}>
                              {t('dashboard.accreditedBy')}
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                              {assignedCbRegistry.cb_accreditation_bodies.map((x, i) => (
                                <span key={i} style={{
                                  fontSize: '0.7rem',
                                  padding: '3px 8px',
                                  borderRadius: 4,
                                  background: 'rgba(62,207,142,0.12)',
                                  color: 'var(--color-accent, #3ECF8E)',
                                  fontWeight: 500,
                                }}>
                                  {x.accreditation_bodies?.acronym || x.accreditation_bodies?.name || '—'}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {assignedCbRegistry.website && (
                          <a
                            href={assignedCbRegistry.website}
                            target="_blank"
                            rel="noreferrer"
                            style={{ fontSize: '0.8rem', color: 'var(--color-accent, #3ECF8E)' }}
                          >
                            {assignedCbRegistry.website.replace(/^https?:\/\//, '').split('/')[0]}
                          </a>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Required Documents Guidance */}
                  {activeApp.recommended_iso && (
                    <div className="dashboard__section" style={{ marginTop: '2rem' }}>
                      <div className="section-subtitle-container">
                        <FileCheck2 size={18}/> <h3 className="section-subtitle" style={{ margin: 0 }}>Required Documents for {activeApp.recommended_iso}</h3>
                      </div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '12px 0' }}>
                        Please upload the following documents for your certification:
                      </p>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {getRequiredDocsForISO(activeApp.recommended_iso).map((docName, i) => (
                          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 10px', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                            <span style={{ color: 'var(--color-accent, #3ECF8E)' }}>&#x2022;</span> {docName}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Document Management */}
                  <div className="dashboard__section document-section" style={{ marginTop: '2rem' }}>
                    <div className="dashboard__section-header">
                      <div className="section-subtitle-container">
                        <FileText size={18}/> <h3 className="section-subtitle" style={{ margin: 0 }}>Uploaded Documents</h3>
                      </div>
                      <label className="button button--primary button--sm" style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {uploadingDoc ? 'Uploading...' : <><Upload size={16} /> Upload Document</>}
                        <input type="file" style={{ display: 'none' }} disabled={uploadingDoc} onChange={handleFileUpload} />
                      </label>
                    </div>

                    {docError && (
                      <div className="doc-error-banner">
                        <AlertCircle size={16} /> <span>{docError}</span>
                        <button onClick={() => setDocError('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: '2px' }}><XCircle size={14} /></button>
                      </div>
                    )}

                    {fetchingDocs ? (
                      <p className="text-muted">Loading documents...</p>
                    ) : documents.length > 0 ? (
                      <div className="documents-list">
                        {documents.map(doc => (
                          <div key={doc.id} className="document-item">
                            <div className="document-info">
                              <FileText size={20} color="var(--color-accent)" />
                              <div>
                                <h4>{doc.file_name}</h4>
                                <span>{new Date(doc.uploaded_at).toLocaleDateString()} • {doc.file_size}</span>
                              </div>
                            </div>
                            <div className="document-actions">
                              {doc.status && doc.status !== 'pending' && (
                                <span className={`doc-status-pill ${doc.status}`}>
                                  {doc.status === 'approved' ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                                  {doc.status}
                                </span>
                              )}
                              <button className="doc-action-btn" title="View" onClick={() => handleDocView(doc)}>
                                <Eye size={16} />
                              </button>
                              <button className="doc-action-btn" title="Download" onClick={() => handleDocDownload(doc)}>
                                <Download size={16} />
                              </button>
                              <button className="doc-action-btn delete" title="Delete" disabled={deletingDocId === doc.id} onClick={() => handleDocDelete(doc)}>
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="documents-empty">
                        <p>No documents uploaded yet. Upload your compliance manuals or supporting files here.</p>
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Past Applications */}
              <div className="dashboard__section past-applications-section" style={{ marginTop: '2rem' }}>
                <div className="dashboard__section-header">
                  <h2 className="dashboard__section-title">Past Applications</h2>
                  {clientApplications.length > 0 && (gapScore == null || gapScore >= 60) && (
                    <Button onClick={() => navigate('/client/apply')} size="sm">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <PlusCircle size={16} /> New Application
                      </div>
                    </Button>
                  )}
                </div>
                {clientApplications.length > 0 ? (
                  <DataTable
                    columns={[
                      { key: 'industry', label: 'Industry' },
                      { key: 'recommended_iso', label: 'Recommended ISO', render: (val) => val ? val : "Analyzing..." },
                      { key: 'status', label: 'Status', render: (val) => <StatusBadge status={val} /> },
                      { key: 'created_at', label: 'Date', render: (val) => new Date(val).toLocaleDateString() },
                      { key: 'action', label: '', render: (_, row) => (
                        <Button size="sm" variant="outline" onClick={() => setSelectedAppId(row.id)}>
                          {row.id === activeApp?.id ? 'Viewing' : 'View'}
                        </Button>
                      )}
                    ]}
                    data={pastApplications}
                    emptyMessage="No past applications found."
                  />
                ) : (
                  <p className="text-muted">No past applications.</p>
                )}
              </div>
            </>
          )}
        </div>
      ) : isAdmin ? (
        <>
          {/* The client asked on 8 Sep that the box format become the standard
              for every dashboard. These five were StatCards; they carry the
              same figures and the same destinations, in the shared card.
              Each one deep-links to the applications list already filtered to
              that status, so the number and the screen behind it agree. */}
          <DashboardBoxes
            boxes={[
              { key: 'total', icon: Building2, color: '#3ECF8E', value: totalApplications, label: t('dashboard.totalApplications'), path: '/admin/applications' },
              { key: 'approved', icon: FileCheck2, color: '#60A5FA', value: approvedCertifications, label: t('dashboard.approved'), path: '/admin/applications?status=approved' },
              { key: 'pending', icon: Clock, color: '#FBBF24', value: pendingProcessing, label: t('dashboard.pendingProcessing'), path: '/admin/applications?status=pending' },
              { key: 'review', icon: UserCheck, color: '#A78BFA', value: activeReview, label: t('dashboard.activeReview'), path: '/admin/applications?status=in_review' },
              { key: 'awaiting', icon: Percent, color: '#F87171', value: awaitingPayment, label: t('dashboard.awaitingPayment'), path: '/admin/applications?status=awaiting_payment' },
            ]}
          />

          {/* Main content grid */}
          <div className="dashboard__grid" style={{ display: 'block' }}>
            <div className="dashboard__section">
              <div className="dashboard__section-header">
                <h2 className="dashboard__section-title">{t('dashboard.recentApplications')}</h2>
                {adminApplications.length > 5 && (
                  <Button size="sm" variant="outline" onClick={() => navigate('/admin/applications')}>
                    {t('dashboard.viewAll')} <ChevronRight size={14} />
                  </Button>
                )}
              </div>
              {fetchingApps ? (
                <p>{t('dashboard.loadingApps')}</p>
              ) : (
                <DataTable
                  columns={[
                    { key: 'company_name', label: t('dashboard.company') },
                    { key: 'recommended_iso', label: t('dashboard.certificate') },
                    { key: 'auditor_name', label: t('dashboard.assignedAuditor') },
                    { key: 'cb_name', label: t('dashboard.assignedCB') },
                    { key: 'status', label: t('dashboard.status'), render: (val) => <StatusBadge status={val} /> },
                    { key: 'action', label: t('dashboard.action'), render: (_, row) => (
                      <Button size="sm" variant="outline" onClick={() => navigate(`/admin/applications/${row.id}`)}>{t('common.manage')}</Button>
                    )}
                  ]}
                  data={adminApplications.slice(0, 5)}
                  emptyMessage={t('dashboard.noAppsFound')}
                />
              )}
            </div>
          </div>
        </>
      ) : isAuditor ? (
        <>
          {/* These three shipped without onClick, so StatCard never got its
              --clickable class and the auditor's whole dashboard read as dead
              text — the "all users' dashboards should be interactive" note
              (8 Sep). They land on the auditor's own work queue rather than
              /admin/applications: VIEW_ALL_CERTIFICATIONS is admin-only, so
              that route would bounce an auditor to /unauthorized. The queue
              has no status filter to deep-link into, hence the same path for
              all three. */}
          <DashboardBoxes
            boxes={[
              { key: 'assigned', icon: UserCheck, color: '#A78BFA', value: auditorApplications.length, label: t('dashboard.totalAssigned'), path: '/auditor/dashboard' },
              { key: 'inReview', icon: Clock, color: '#FBBF24', value: auditorApplications.filter(a => a.status === 'in_review').length, label: t('dashboard.inReview'), path: '/auditor/dashboard' },
              { key: 'completed', icon: CheckCircle2, color: '#3ECF8E', value: auditorApplications.filter(a => a.status === 'audited').length, label: t('dashboard.completed'), path: '/auditor/dashboard' },
            ]}
          />
          <div className="dashboard__grid" style={{ display: 'block' }}>
            <div className="dashboard__section">
              <div className="dashboard__section-header">
                <h2 className="dashboard__section-title">{t('dashboard.myAssignedApps')}</h2>
              </div>
              {fetchingApps ? (
                <p>{t('dashboard.loadingApps')}</p>
              ) : (
                <DataTable
                  columns={[
                    { key: 'company_name', label: 'Company' },
                    { key: 'scope', label: 'Scope', render: (val) => val || '—' },
                    { key: 'recommended_iso', label: 'Standard' },
                    { key: 'status', label: 'Status', render: (val) => <StatusBadge status={val} /> },
                    { key: 'created_at', label: 'Date', render: (val) => val ? new Date(val).toLocaleDateString() : '—' },
                    { key: 'action', label: 'Action', render: (_, row) => (
                      <Button size="sm" variant="outline" onClick={() => navigate(`/admin/applications/${row.id}`)}>Manage</Button>
                    )}
                  ]}
                  data={auditorApplications}
                  emptyMessage="No applications assigned to you yet."
                />
              )}
            </div>
          </div>
        </>
      ) : isCB ? (
        <>
          {/* Same dead-text bug as the auditor tiles above (8 Sep). A
              certification body has no VIEW_ALL_CERTIFICATIONS either, so the
              only list it may open is its own review queue. */}
          <DashboardBoxes
            boxes={[
              { key: 'assigned', icon: Building2, color: '#3ECF8E', value: cbApplications.length, label: t('dashboard.assignedApplications'), path: '/cert-body/dashboard' },
              { key: 'awaiting', icon: Clock, color: '#FBBF24', value: cbApplications.filter(a => a.status === 'audited' || a.status === 'in_review').length, label: t('dashboard.awaitingDecision'), path: '/cert-body/dashboard' },
              { key: 'certified', icon: CheckCircle2, color: '#60A5FA', value: cbApplications.filter(a => a.status === 'approved').length, label: t('dashboard.certified'), path: '/cert-body/dashboard' },
            ]}
          />
          <div className="dashboard__grid" style={{ display: 'block' }}>
            <div className="dashboard__section">
              <div className="dashboard__section-header">
                <h2 className="dashboard__section-title">{t('dashboard.myAssignedApps')}</h2>
              </div>
              {fetchingApps ? (
                <p>{t('dashboard.loadingApps')}</p>
              ) : (
                <DataTable
                  columns={[
                    { key: 'company_name', label: 'Company' },
                    { key: 'scope', label: 'Scope', render: (val) => val || '—' },
                    { key: 'recommended_iso', label: 'Standard' },
                    { key: 'status', label: 'Status', render: (val) => <StatusBadge status={val} /> },
                    { key: 'created_at', label: 'Date', render: (val) => val ? new Date(val).toLocaleDateString() : '—' },
                    { key: 'action', label: 'Action', render: (_, row) => (
                      <Button size="sm" variant="outline" onClick={() => navigate(`/admin/applications/${row.id}`)}>Review</Button>
                    )}
                  ]}
                  data={cbApplications}
                  emptyMessage="No applications assigned to your certification body yet."
                />
              )}
            </div>
          </div>
        </>
      ) : (
        <div style={{ textAlign: 'center', padding: '60px', background: 'var(--color-bg-surface)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--color-border)' }}>
          <h2 style={{ marginBottom: '16px' }}>{t('dashboard.welcomePortal')}</h2>
          <p style={{ color: 'var(--color-text-secondary)' }}>{t('dashboard.portalSetup')}</p>
        </div>
      )}
    </div>
  );
}
