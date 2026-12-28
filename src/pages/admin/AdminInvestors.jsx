import { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import DataTable from '../../components/ui/DataTable';
import Modal from '../../components/ui/Modal';
import DetailModal from '../../components/ui/DetailModal';
import DashboardBoxes from '../../components/ui/DashboardBoxes';
import { Button, Input, Select, Textarea } from '../../components/ui/FormElements';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { ROLES } from '../../utils/roles';
import RowActions from '../../components/ui/RowActions';
import { Building2, CheckCircle2, Globe2, Mail, UserCheck, Megaphone, List } from 'lucide-react';
import InvestorCampaigns from './InvestorCampaigns';

// How many rows the register shows at once (client, 14 Sep: "the page line
// should be in 50 contacts"; 15 Sep: "Display Options to show 10 per page or
// 50 or All"). PAGE_SIZE_OPTIONS is the selector's choices, in the order they
// render; 'all' is a real distinct mode below, not a huge numeric page size,
// so it can't run into Math.ceil/Infinity edge cases. Filtering resets to
// page 1 so a search or region change never leaves the view stranded on a
// now-empty page.
const PAGE_SIZE_OPTIONS = [10, 50, 'all'];
const DEFAULT_PAGE_SIZE = 50;

// The groupings the client's fund list is organised by. Hardcoded rather than
// derived from the rows so the dropdown keeps offering a region even when no
// fund currently sits in it — an empty result is a real answer here.
//
// Israel is deliberately absent: the client asked on 10 Sep that those funds be
// removed, and offering a filter that can only ever return nothing would read
// as a bug.
const REGIONS = [
  'North America',
  'Latin America',
  'Europe',
  'Middle East & Africa',
  'Asia',
  'India',
];

const EMPTY = {
  fund_name: '',
  region: '',
  country: '',
  geography: '',
  stage: '',
  sector: '',
  leads: '',
  check_range: '',
  recent_activity: '',
  website: '',
  fund_linkedin: '',
  key_partner: '',
  partner_linkedin: '',
  notes: '',
  contact_email: '',
  source: '',
  is_active: true,
};

// Hosts are stored bare ("mayfield.com"), so a value used verbatim as an href
// resolves relative to the app and navigates to a dead in-app route. Every link
// on this screen goes through here.
function ExternalLink({ value, label }) {
  if (!value) return <span style={{ color: 'var(--color-text-secondary)' }}>—</span>;
  const trimmed = String(value).trim();
  const href = absoluteUrl(trimmed);
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" style={{ wordBreak: 'break-all' }}>
      {label || trimmed}
    </a>
  );
}

// The row icons need the same href the visible links get, but as a string
// rather than an element, so the bare-host fix lives here and ExternalLink
// borrows it. Returns null for an empty value so callers can disable a button.
function absoluteUrl(value) {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return null;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function Plain({ value }) {
  if (value === null || value === undefined || value === '') {
    return <span style={{ color: 'var(--color-text-secondary)' }}>—</span>;
  }
  return <span>{value}</span>;
}

export default function AdminInvestors() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();

  const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;

  // Funds (the register below) vs Campaigns (phase39, client 10-11 Oct —
  // bulk-email the register, with per-recipient tracking). A tab rather than
  // a separate route/sidebar entry, so there's one place to go to work the
  // investors list either way.
  // ?tab=campaigns opens the Campaigns tab directly (the link in the "draft ready for review" email).
  const [searchParams] = useSearchParams();
  const [view, setView] = useState(searchParams.get('tab') === 'campaigns' ? 'campaigns' : 'funds');

  const [items, setItems] = useState([]);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [region, setRegion] = useState('all');
  const [activeOnly, setActiveOnly] = useState(false);
  const [missingEmailOnly, setMissingEmailOnly] = useState(false);
  const [contactedOnly, setContactedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const regionRef = useRef(null);

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const [showView, setShowView] = useState(false);
  const [viewingRow, setViewingRow] = useState(null);

  const fetchData = async () => {
    setFetching(true);
    // Grouped by region then alphabetical inside it — this list is read as a
    // territory-by-territory review, not as a feed of recent additions.
    const { data, error: selErr } = await supabase
      .from('investors')
      .select('*')
      .order('region', { ascending: true })
      .order('fund_name', { ascending: true });
    if (selErr) {
      console.error('Load investors error:', selErr);
      setError(t('investors.loadFailed'));
    } else {
      setError('');
      setItems(data || []);
    }
    setFetching(false);
  };

  // Load once on mount. fetchData is intentionally out of the dep array: it is
  // recreated every render, and listing it would refetch the whole table on
  // every keystroke in the search box.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchData(); }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((row) => {
      if (region !== 'all' && row.region !== region) return false;
      if (activeOnly && !row.is_active) return false;
      if (missingEmailOnly && row.contact_email) return false;
      if (contactedOnly && !row.linkedin_contacted) return false;
      if (!q) return true;
      return [row.fund_name, row.country, row.geography, row.sector, row.key_partner, row.notes, row.contact_email]
        .some((f) => f && String(f).toLowerCase().includes(q));
    });
  }, [items, search, region, activeOnly, missingEmailOnly, contactedOnly]);

  // Any filter or search change can land the current page past the new
  // result count, so every one of them resets back to page 1. A page-size
  // change is the same kind of event — 50 rows in at 10/page can be past the
  // end of the list at 50/page — so it resets page 1 too.
  useEffect(() => { setPage(1); }, [search, region, activeOnly, missingEmailOnly, contactedOnly, pageSize]);

  // 'all' is handled as its own mode rather than a huge numeric page size:
  // one page, the full filtered list, no slicing arithmetic that a giant
  // number could get wrong.
  const showAllRows = pageSize === 'all';
  const pageCount = showAllRows ? 1 : Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const paged = useMemo(
    () => (showAllRows ? filtered : filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)),
    [filtered, currentPage, pageSize, showAllRows],
  );

  const activeCount = items.filter((r) => r.is_active).length;
  const emailCount = items.filter((r) => r.contact_email).length;
  const contactedCount = items.filter((r) => r.linkedin_contacted).length;
  const regionCount = new Set(items.map((r) => r.region).filter(Boolean)).size;

  const boxes = [
    {
      key: 'total',
      icon: Building2,
      color: '#3ecf8e',
      value: items.length,
      label: t('investors.total'),
      desc: t('investors.totalDesc'),
      onClick: () => { setActiveOnly(false); setRegion('all'); setSearch(''); },
    },
    {
      key: 'active',
      icon: CheckCircle2,
      color: '#0ea5e9',
      value: activeCount,
      label: t('investors.active'),
      desc: t('investors.activeDesc'),
      onClick: () => { setActiveOnly(true); setRegion('all'); },
    },
    {
      // The client's stated plan is to email every fund in here (10 Sep). The
      // research file carries websites and LinkedIn profiles but not one email
      // address, so this box is the honest measure of how far that plan is
      // from possible — and it drops to the rows still missing one.
      key: 'withEmail',
      icon: Mail,
      color: '#8b5cf6',
      value: emailCount,
      label: t('investors.withEmail'),
      desc: t('investors.withEmailDesc'),
      onClick: () => { setMissingEmailOnly(true); setRegion('all'); setSearch(''); },
    },
    {
      key: 'regions',
      icon: Globe2,
      color: '#f59e0b',
      value: regionCount,
      label: t('investors.regions'),
      desc: t('investors.regionsDesc'),
      // No single region to select, so this box hands the user the control that
      // does choose one rather than pretending to be a filter of its own.
      onClick: () => regionRef.current?.focus(),
    },
    {
      // The client's own outreach tally (14 Sep): how many fund CEOs/partners
      // they have personally messaged on LinkedIn so far, tracked per-row by
      // the LinkedIn-contacted toggle in the actions column.
      key: 'contactedLinkedin',
      icon: UserCheck,
      color: '#0a66c2',
      value: contactedCount,
      label: t('investors.contactedLinkedin'),
      desc: t('investors.contactedLinkedinDesc'),
      onClick: () => { setContactedOnly(true); setRegion('all'); setSearch(''); },
    },
  ];

  const openEdit = (row) => {
    setEditingId(row.id);
    setFormData({
      fund_name: row.fund_name || '',
      region: row.region || '',
      country: row.country || '',
      geography: row.geography || '',
      stage: row.stage || '',
      sector: row.sector || '',
      leads: row.leads || '',
      check_range: row.check_range || '',
      recent_activity: row.recent_activity || '',
      website: row.website || '',
      fund_linkedin: row.fund_linkedin || '',
      key_partner: row.key_partner || '',
      partner_linkedin: row.partner_linkedin || '',
      notes: row.notes || '',
      contact_email: row.contact_email || '',
      source: row.source || '',
      is_active: !!row.is_active,
    });
    setError('');
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingId(null);
    setFormData(EMPTY);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      // Blank optional text is stored as NULL, so an emptied field reads as
      // "unknown" everywhere instead of as a fund with an empty-string website.
      // Written to tolerate a non-string: the form seeds every field with
      // `|| ''` today, so nothing null reaches here, but a field added later
      // without that guard would otherwise throw on `.trim()` at save time —
      // in front of the admin, after they had filled the form in.
      const clean = (v) => {
        const s = v == null ? '' : String(v).trim();
        return s === '' ? null : s;
      };
      const { error: upErr } = await supabase
        .from('investors')
        .update({
          fund_name: formData.fund_name.trim(),
          region: clean(formData.region),
          country: clean(formData.country),
          geography: clean(formData.geography),
          stage: clean(formData.stage),
          sector: clean(formData.sector),
          leads: clean(formData.leads),
          check_range: clean(formData.check_range),
          recent_activity: clean(formData.recent_activity),
          website: clean(formData.website),
          fund_linkedin: clean(formData.fund_linkedin),
          key_partner: clean(formData.key_partner),
          partner_linkedin: clean(formData.partner_linkedin),
          notes: clean(formData.notes),
          contact_email: clean(formData.contact_email),
          source: clean(formData.source),
          is_active: !!formData.is_active,
          updated_at: new Date().toISOString(),
        })
        .eq('id', editingId);
      if (upErr) throw upErr;
      await fetchData();
      setNotice(t('investors.saved'));
      closeModal();
    } catch (err) {
      console.error('Save investor error:', err);
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  // The register is a working outreach list: a fund that declines or goes
  // quiet is parked rather than deleted, so the history stays.
  const handleToggleActive = async (row) => {
    const next = !row.is_active;
    try {
      const { error: upErr } = await supabase
        .from('investors')
        .update({ is_active: next, updated_at: new Date().toISOString() })
        .eq('id', row.id);
      if (upErr) throw upErr;
      setItems((prev) => prev.map((r) => (r.id === row.id ? { ...r, is_active: next } : r)));
      setNotice(t('investors.saved'));
    } catch (err) {
      setError(err.message);
    }
  };

  // Independent of is_active: whether the CEO/key partner behind this fund has
  // actually been messaged on LinkedIn yet. linkedin_contacted_at is stamped
  // (or cleared) here in application code rather than by a DB trigger, so a
  // bulk import can still set both explicitly (see phase36).
  const handleToggleContacted = async (row) => {
    const next = !row.linkedin_contacted;
    try {
      const { error: upErr } = await supabase
        .from('investors')
        .update({
          linkedin_contacted: next,
          linkedin_contacted_at: next ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', row.id);
      if (upErr) throw upErr;
      setItems((prev) => prev.map((r) => (r.id === row.id ? { ...r, linkedin_contacted: next } : r)));
      setNotice(t('investors.saved'));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (row) => {
    if (!window.confirm(t('investors.confirmDelete', { fund: row.fund_name }))) return;
    try {
      const { error: delErr } = await supabase.from('investors').delete().eq('id', row.id);
      if (delErr) throw delErr;
      setItems((prev) => prev.filter((r) => r.id !== row.id));
      setNotice(t('investors.deleted'));
    } catch (err) {
      setError(err.message);
    }
  };

  // Deliberately short: sector, notes and recent activity are paragraphs and
  // would collapse the useful columns. They are carried in the detail popup.
  const columns = [
    { key: 'fund_name', label: t('investors.fund'), render: (v) => <strong>{v}</strong> },
    { key: 'country', label: t('investors.country'), render: (v) => <Plain value={v} /> },
    { key: 'region', label: t('investors.region'), render: (v) => <Plain value={v} /> },
    { key: 'stage', label: t('investors.stage'), render: (v) => <Plain value={v} /> },
    { key: 'check_range', label: t('investors.checkRange'), render: (v) => <Plain value={v} /> },
    {
      // The client contacts these funds through the named partner, and the
      // spreadsheet carries no email addresses, so the person's LinkedIn is
      // the working contact route and belongs beside their name.
      key: 'key_partner',
      label: t('investors.keyPartner'),
      render: (v, row) => (
        <div style={{ display: 'grid', gap: 2 }}>
          <Plain value={v} />
          {row.partner_linkedin && (
            <ExternalLink value={row.partner_linkedin} label={t('investors.linkedinProfile')} />
          )}
        </div>
      ),
    },
    {
      key: 'website',
      label: t('investors.website'),
      render: (v, row) => (
        <div style={{ display: 'grid', gap: 2 }}>
          <ExternalLink value={v} />
          {row.fund_linkedin && (
            <ExternalLink value={row.fund_linkedin} label={t('investors.fundLinkedin')} />
          )}
        </div>
      ),
    },
    {
      key: 'contact_email',
      label: t('investors.contactEmail'),
      render: (v) => (v ? <a href={`mailto:${v}`}>{v}</a> : <Plain value={v} />),
    },
    {
      key: 'actions',
      label: t('dashboard.action'),
      render: (_, row) => {
        const linkedin = absoluteUrl(row.partner_linkedin) || absoluteUrl(row.fund_linkedin);
        return (
          <RowActions
            isActive={!!row.is_active}
            showView
            onView={() => { setViewingRow(row); setShowView(true); }}
            // No fund in the register has an email yet, so the envelope is
            // disabled rather than hidden: a greyed icon says "we have no
            // address for this one", a missing icon would read as a bug.
            showResend
            resendTitle={
              row.contact_email
                ? t('investors.emailFund', { fund: row.fund_name })
                : t('investors.noEmailYet')
            }
            resendDisabled={!row.contact_email}
            resendHref={row.contact_email ? `mailto:${row.contact_email}` : undefined}
            showLink
            linkTitle={
              linkedin
                ? t('investors.contactOnLinkedin', { name: row.key_partner || row.fund_name })
                : t('investors.noLinkedin')
            }
            linkDisabled={!linkedin}
            linkHref={linkedin || undefined}
            showContacted
            contacted={!!row.linkedin_contacted}
            contactedTitle={
              row.linkedin_contacted
                ? t('investors.unmarkContactedTitle')
                : t('investors.markContactedTitle', { name: row.key_partner || row.fund_name })
            }
            onContacted={() => handleToggleContacted(row)}
            onToggle={() => handleToggleActive(row)}
            onEdit={() => openEdit(row)}
            onDelete={() => handleDelete(row)}
          />
        );
      },
    },
  ];

  // The fields the table cannot carry. DetailModal appends these after the
  // shared columns, so View shows the whole record without a second table.
  const detailExtras = viewingRow ? [
    // Country is not repeated here: it is already a table column, and
    // DetailModal shows every column before these extras.
    { label: t('investors.geography'), value: viewingRow.geography },
    { label: t('investors.leads'), value: viewingRow.leads },
    { label: t('investors.sector'), value: viewingRow.sector },
    { label: t('investors.recentActivity'), value: viewingRow.recent_activity },
    // Website, fund LinkedIn and partner LinkedIn are not repeated here: they
    // now sit in the Website and Key partner columns, and DetailModal reuses
    // each column's own render, so they already appear above these extras.
    { label: t('investors.notes'), value: viewingRow.notes },
    {
      label: t('investors.contactEmail'),
      value: viewingRow.contact_email
        ? <a href={`mailto:${viewingRow.contact_email}`}>{viewingRow.contact_email}</a>
        : <Plain value={null} />,
    },
    {
      label: t('investors.status'),
      value: viewingRow.is_active ? t('common.active') : t('common.inactive'),
    },
    {
      label: t('investors.contactedLinkedin'),
      value: viewingRow.linkedin_contacted ? t('common.yes') : t('common.no'),
    },
  ] : [];

  if (!user || loading) {
    return <div className="page-container"><p>{t('investors.loading')}</p></div>;
  }

  if (!isSuperAdmin) {
    return <div className="page-container"><p>{t('common.noAccess')}</p></div>;
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('investors.title')}</h1>
          <p className="page-subtitle">{t('investors.subtitle')}</p>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBlockEnd: 'var(--spacing-lg)', borderBottom: '1px solid var(--color-border)' }}>
        <button
          type="button"
          onClick={() => setView('funds')}
          style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '10px 4px', marginBlockEnd: -1,
            background: 'none', border: 'none', cursor: 'pointer',
            borderBottom: `2px solid ${view === 'funds' ? 'var(--color-accent)' : 'transparent'}`,
            color: view === 'funds' ? 'var(--color-text-primary)' : 'var(--color-text-secondary)',
            fontWeight: view === 'funds' ? 600 : 500,
          }}
        >
          <List size={16} /> {t('investors.title')}
        </button>
        <button
          type="button"
          onClick={() => setView('campaigns')}
          style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '10px 4px', marginBlockEnd: -1,
            background: 'none', border: 'none', cursor: 'pointer',
            borderBottom: `2px solid ${view === 'campaigns' ? 'var(--color-accent)' : 'transparent'}`,
            color: view === 'campaigns' ? 'var(--color-text-primary)' : 'var(--color-text-secondary)',
            fontWeight: view === 'campaigns' ? 600 : 500,
          }}
        >
          <Megaphone size={16} /> {t('investorCampaigns.tabLabel')}
        </button>
      </div>

      {view === 'campaigns' ? (
        <InvestorCampaigns focusId={searchParams.get('campaign')} />
      ) : (
        <>
      <DashboardBoxes boxes={boxes} loading={fetching} />

      {(error || notice) && (
        <div style={{
          padding: '10px 12px',
          borderRadius: 6,
          fontSize: '0.85rem',
          marginBlock: 'var(--spacing-md)',
          background: error ? 'rgba(239,68,68,0.08)' : 'rgba(16,185,129,0.10)',
          border: `1px solid ${error ? 'rgba(239,68,68,0.3)' : 'rgba(16,185,129,0.3)'}`,
          color: error ? '#ef4444' : '#047857',
        }}>
          {error || notice}
        </div>
      )}

      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 12,
        alignItems: 'flex-end',
        marginBlockEnd: 'var(--spacing-lg)',
      }}>
        <div style={{ flex: '2 1 260px' }}>
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('investors.searchPlaceholder')}
            aria-label={t('investors.searchPlaceholder')}
          />
        </div>
        <div style={{ flex: '1 1 200px' }}>
          <Select
            ref={regionRef}
            value={region}
            onChange={(e) => { setRegion(e.target.value); setActiveOnly(false); }}
            aria-label={t('investors.region')}
          >
            <option value="all">{t('investors.allRegions')}</option>
            {REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </Select>
        </div>
        <div style={{ flex: '0 1 160px' }}>
          <Select
            value={pageSize}
            onChange={(e) => setPageSize(e.target.value === 'all' ? 'all' : Number(e.target.value))}
            aria-label={t('investors.rowsPerPage')}
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size === 'all' ? t('investors.showAll') : size}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* Client, 15 Sep: "You can put it in the Top instead of the Bottom" —
          the page-size choice was moved into the filter row above, and the
          summary + Previous/Next now sit here, above the table, instead of
          below it. */}
      {!fetching && filtered.length > 0 && (
        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBlockEnd: 'var(--spacing-md)',
        }}>
          <span style={{ color: 'var(--color-text-secondary)', fontSize: '0.85rem' }}>
            {t('investors.paginationSummary', {
              from: showAllRows ? 1 : (currentPage - 1) * pageSize + 1,
              to: showAllRows ? filtered.length : Math.min(currentPage * pageSize, filtered.length),
              total: filtered.length,
            })}
          </span>
          {!showAllRows && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Button
                type="button"
                variant="ghost"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                {t('investors.prevPage')}
              </Button>
              <span style={{ color: 'var(--color-text-secondary)', fontSize: '0.85rem' }}>
                {t('investors.pageOf', { page: currentPage, pages: pageCount })}
              </span>
              <Button
                type="button"
                variant="ghost"
                disabled={currentPage >= pageCount}
                onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
              >
                {t('investors.nextPage')}
              </Button>
            </div>
          )}
        </div>
      )}

      {fetching ? (
        <p>{t('investors.loading')}</p>
      ) : (
        <DataTable
          columns={columns}
          data={paged}
          emptyMessage={t('investors.empty')}
        />
      )}

      <Modal isOpen={showModal} onClose={closeModal} title={t('investors.editTitle')} size="lg">
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Input
            label={t('investors.fund')}
            value={formData.fund_name}
            onChange={(e) => setFormData({ ...formData, fund_name: e.target.value })}
            required
          />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            <Select
              label={t('investors.region')}
              value={formData.region}
              onChange={(e) => setFormData({ ...formData, region: e.target.value })}
            >
              <option value="">{t('common.all')}</option>
              {REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </Select>
            <Input
              label={t('investors.country')}
              value={formData.country}
              onChange={(e) => setFormData({ ...formData, country: e.target.value })}
            />
            <Input
              label={t('investors.geography')}
              value={formData.geography}
              onChange={(e) => setFormData({ ...formData, geography: e.target.value })}
            />
            <Input
              label={t('investors.stage')}
              value={formData.stage}
              onChange={(e) => setFormData({ ...formData, stage: e.target.value })}
            />
            <Input
              label={t('investors.checkRange')}
              value={formData.check_range}
              onChange={(e) => setFormData({ ...formData, check_range: e.target.value })}
            />
            <Input
              label={t('investors.leads')}
              value={formData.leads}
              onChange={(e) => setFormData({ ...formData, leads: e.target.value })}
            />
            <Input
              label={t('investors.keyPartner')}
              value={formData.key_partner}
              onChange={(e) => setFormData({ ...formData, key_partner: e.target.value })}
            />
            {/* The one field the research file could not supply. It leads the
                contact block because filling it in is the prerequisite for the
                outreach the client wants to run. */}
            <Input
              label={t('investors.contactEmail')}
              type="email"
              value={formData.contact_email}
              onChange={(e) => setFormData({ ...formData, contact_email: e.target.value })}
            />
            <Input
              label={t('investors.website')}
              value={formData.website}
              onChange={(e) => setFormData({ ...formData, website: e.target.value })}
            />
            <Input
              label={t('investors.fundLinkedin')}
              value={formData.fund_linkedin}
              onChange={(e) => setFormData({ ...formData, fund_linkedin: e.target.value })}
            />
            <Input
              label={t('investors.partnerLinkedin')}
              value={formData.partner_linkedin}
              onChange={(e) => setFormData({ ...formData, partner_linkedin: e.target.value })}
            />
          </div>
          <Textarea
            label={t('investors.sector')}
            rows={3}
            value={formData.sector}
            onChange={(e) => setFormData({ ...formData, sector: e.target.value })}
          />
          <Textarea
            label={t('investors.recentActivity')}
            rows={2}
            value={formData.recent_activity}
            onChange={(e) => setFormData({ ...formData, recent_activity: e.target.value })}
          />
          <Textarea
            label={t('investors.notes')}
            rows={4}
            value={formData.notes}
            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={!!formData.is_active}
              onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
            />
            <span>{t('investors.status')}</span>
          </label>

          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginBlockStart: 8 }}>
            <Button type="button" variant="ghost" onClick={closeModal}>{t('common.cancel')}</Button>
            <Button type="submit" variant="primary" loading={saving}>{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      <DetailModal
        isOpen={showView}
        onClose={() => setShowView(false)}
        title={viewingRow?.fund_name || t('common.view')}
        columns={columns}
        row={viewingRow}
        extraFields={detailExtras}
      />
        </>
      )}
    </div>
  );
}
