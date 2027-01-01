import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { hasAnyPermission, PERMISSIONS, ROLES, getDisplayRoleLabel } from '../../utils/roles';
import {
  LayoutDashboard,
  LayoutGrid,
  Building2,
  FileCheck2,
  FileSignature,
  UserCheck,
  Award,
  ShieldCheck,
  Stamp,
  Building,
  Users,
  LogOut,
  ChevronLeft,
  ChevronRight,
  X,
  PlusCircle,
  User,
  Bell,
  BellRing,
  Send,
  Gift,
  Handshake,
  Link2,
  UserPlus,
  Globe,
  Ticket,
  TrendingUp,
  CircleDollarSign,
  KeyRound,
  FormInput,
  ClipboardList,
  Briefcase,
  Receipt,
  ClipboardCheck,
  Contact,
  Search,
  Zap,
  Paperclip,
  MessagesSquare,
  Megaphone,
  GraduationCap,
  Landmark,
  HardHat,
  FolderKanban,
  CalendarDays,
  Timer,
  BarChart3,
  Gauge,
  Wallet,
} from 'lucide-react';
import BrandLogo from '../ui/BrandLogo';
import ModuleSidebarNav from './ModuleSidebarNav';
import { MODULE_MENU_ROLES } from '../../config/sidebarModules';
import LanguageSwitcher from '../LanguageSwitcher';
import './Sidebar.css';

// Menu category markers, requested by the client 24 Jul:
//   VIEW   — this screen only shows information
//   CREATE — this screen is where documents / records are entered
//
// Rendered as lucide icons rather than the literal 🔍/⚡ emoji the client wrote:
// emoji are painted by the OS font, so they change shape between Windows,
// macOS and Android, and the Arabic font stack substitutes them with a
// mismatched glyph. Search/Zap are the same two symbols drawn by the icon set
// the sidebar already uses, so they stay identical in all nine locales.
const KIND_VIEW = 'view';
const KIND_CREATE = 'create';

const KIND_META = {
  [KIND_VIEW]: { Icon: Search, labelKey: 'nav.kindViewOnly' },
  [KIND_CREATE]: { Icon: Zap, labelKey: 'nav.kindDataEntry' },
};

// Eight screens change category depending on who is looking: a super admin can
// add records there, a country admin can only read them. A fixed marker would
// be a lie for one of the two, so `kind` may be a function of the role.
const adminCreates = (role) => (role === ROLES.SUPER_ADMIN ? KIND_CREATE : KIND_VIEW);

export default function Sidebar({ isOpen, onClose, collapsed, onToggleCollapse }) {
  const { user, logout } = useAuth();
  const { t } = useTranslation();
  const location = useLocation();

  const navItems = [
    // Super Admin overview landing — kept at the very top. The role-specific
    // "Certification dashboard" stays available as the next item.
    { path: '/main-dashboard', labelKey: 'nav.mainDashboard', icon: LayoutGrid, kind: KIND_VIEW, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.SUPER_ADMIN] },
    // The partner equivalent of the Super Admin's Main Dashboard: a grid of
    // boxes covering Notifications, Clients, Commissions, Coupons, Marketing
    // Material and Ready Email templates (client, 6 Sep — "This is to be
    // renamed as Referral Program Dashboard"). It REPLACES the generic
    // Dashboard entry for these two roles rather than sitting beside it; that
    // is what the rename asked for, and the arrow in the screenshot pointed at
    // the Dashboard row.
    // Admins are on this list from 12 Sep. The client asked for the partner
    // dashboard to be activated, was told it had been, and then could not find
    // it when he signed in as Super Admin — because the entry was pinned to the
    // two partner roles. It now appears for admins too, and the screen itself
    // asks which partner they want to look at rather than showing them their
    // own empty figures.
    //
    // Super Admin only among the admins: VIEW_REFERRALS is not granted to
    // regional_admin (roles.js), so listing that role here would offer a link
    // the route then bounces — the exact trap the Referral Partners entry
    // above documents.
    { path: '/referral-dashboard', labelKey: 'nav.referralProgramDashboard', icon: LayoutGrid, kind: KIND_VIEW, permissions: [PERMISSIONS.VIEW_REFERRALS], allowedRoles: [ROLES.REFERRAL, ROLES.CONSULTANCY, ROLES.SUPER_ADMIN] },
    // Contractor — matches the client's dashboard mockup (phase45, 28 Oct).
    // Dashboard/My Contract are real; the rest are visual-only stubs
    // (ComingSoon) by explicit agreement — see src/App.jsx.
    { path: '/contractor/dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard, kind: KIND_VIEW, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.CONTRACTOR] },
    { path: '/contractor/projects', labelKey: 'nav.openProjects', icon: FolderKanban, kind: KIND_VIEW, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.CONTRACTOR] },
    { path: '/contractor/deliverables', labelKey: 'nav.deliverableQueue', icon: ClipboardList, kind: KIND_VIEW, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.CONTRACTOR] },
    { path: '/contractor/schedule', labelKey: 'nav.mySchedule', icon: CalendarDays, kind: KIND_VIEW, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.CONTRACTOR] },
    { path: '/contractor/hours', labelKey: 'nav.hoursMilestones', icon: Timer, kind: KIND_VIEW, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.CONTRACTOR] },
    { path: '/contractor/scorecard', labelKey: 'nav.performanceScorecard', icon: BarChart3, kind: KIND_VIEW, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.CONTRACTOR] },
    { path: '/contractor/kpi', labelKey: 'nav.kpiTracking', icon: Gauge, kind: KIND_VIEW, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.CONTRACTOR] },
    { path: '/contractor/ledger', labelKey: 'nav.financialLedger', icon: Wallet, kind: KIND_VIEW, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.CONTRACTOR] },
    { path: '/contractor/contract', labelKey: 'nav.myContract', icon: FileSignature, kind: KIND_VIEW, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.CONTRACTOR] },
    { path: '/finance/payments', labelKey: 'nav.financePayments', icon: Receipt, kind: KIND_VIEW, permissions: [PERMISSIONS.APPROVE_CONTRACTOR_PAYMENTS] },
    // Only the client's dashboard takes input (document upload); every other
    // role's branch of this same page is a read-only list.
    { path: '/dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard, kind: (r) => (r === ROLES.CLIENT ? KIND_CREATE : KIND_VIEW), permissions: [PERMISSIONS.VIEW_DASHBOARD], excludeRoles: [ROLES.REFERRAL, ROLES.CONSULTANCY, ROLES.CONTRACTOR, ROLES.CRM_INTERN] },
    // CRM interns see these two and their own profile (phase59). The Super Admin
    // reaches the same screens from the CRM group of the module menu.
    { path: '/isms-workspace', labelKey: 'nav.ismsWorkspace', icon: ShieldCheck, kind: KIND_CREATE, permissions: [PERMISSIONS.MANAGE_SETTINGS], allowedRoles: [ROLES.ISMS_DEVELOPER] },
    { path: '/crm', labelKey: 'nav.salesCrm', icon: Briefcase, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_CRM], allowedRoles: [ROLES.CRM_INTERN] },
    { path: '/crm/providers', labelKey: 'nav.operationsCrm', icon: ShieldCheck, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_CRM], allowedRoles: [ROLES.CRM_INTERN] },
    { path: '/client/apply', labelKey: 'nav.newApplication', icon: PlusCircle, kind: KIND_CREATE, permissions: [PERMISSIONS.CREATE_CERTIFICATION] },
    { path: '/client/certificates', labelKey: 'nav.myCertificates', icon: Award, kind: KIND_VIEW, allowedRoles: [ROLES.CLIENT], permissions: [PERMISSIONS.VIEW_DASHBOARD] },
    { path: '/client/internal-audits', labelKey: 'nav.internalAudits', icon: ClipboardCheck, kind: KIND_CREATE, allowedRoles: [ROLES.CLIENT], permissions: [PERMISSIONS.VIEW_DASHBOARD] },
    // ---- Auditor / CB work queues ----
    // These two routes already existed (App.jsx) and are already hard-gated by
    // allowedRoles, but nothing linked to them, so an auditor logging in saw
    // only Dashboard / Profile / Notifications — the 23 Jul bug report.
    // They deliberately do NOT point at /admin/applications: that list applies
    // no assigned_auditor_id or assigned_cb_id filter, so sending an auditor
    // there would show them every client's order in every country.
    { path: '/auditor/dashboard', labelKey: 'nav.myAudits', icon: ClipboardCheck, kind: KIND_CREATE, permissions: [PERMISSIONS.SUBMIT_AUDIT_REPORT], allowedRoles: [ROLES.AUDITOR] },
    { path: '/auditor/client-reviews', labelKey: 'nav.sharedAudits', icon: ClipboardCheck, kind: KIND_VIEW, permissions: [PERMISSIONS.SUBMIT_AUDIT_REPORT], allowedRoles: [ROLES.AUDITOR] },
    { path: '/cert-body/dashboard', labelKey: 'nav.myReviews', icon: ShieldCheck, kind: KIND_CREATE, permissions: [PERMISSIONS.REVIEW_AUDIT_REPORTS], allowedRoles: [ROLES.CERTIFICATION_BODY] },
    { path: '/admin/applications', labelKey: 'nav.applications', icon: FileCheck2, kind: adminCreates, permissions: [PERMISSIONS.VIEW_ALL_CERTIFICATIONS] },
    { path: '/admin/companies', labelKey: 'nav.companies', icon: Building2, kind: adminCreates, permissions: [PERMISSIONS.VIEW_COMPANIES] },
    // Directly under Clients, where the client asked for it (7 Aug). This is the
    // ADMIN board over referral partners — not /referrals, which is a partner's
    // own dashboard. allowedRoles is pinned to the two roles the route accepts
    // so the menu can never offer a link that then bounces on ProtectedRoute.
    // Marked ⚡ from 8 Aug: the screen stopped being a read-only board that day
    // and now edits, deactivates and deletes partners, exactly like Clients.
    // `adminCreates` rather than a fixed ⚡ because a country admin still only
    // gets View there — the same rule Clients above follows.
    { path: '/admin/referral-partners', labelKey: 'nav.referralPartners', icon: Handshake, kind: adminCreates, permissions: [PERMISSIONS.MANAGE_USERS], allowedRoles: [ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN] },
    { path: '/admin/regional-admins', labelKey: 'nav.regionalAdmins', icon: ShieldCheck, kind: adminCreates, permissions: [PERMISSIONS.CREATE_ADMINS] },
    { path: '/admin/auditors', labelKey: 'nav.auditors', icon: UserCheck, kind: adminCreates, permissions: [PERMISSIONS.MANAGE_AUDITORS] },
    { path: '/admin/cert-bodies', labelKey: 'nav.certBodies', icon: Award, kind: adminCreates, permissions: [PERMISSIONS.MANAGE_BODIES] },
    { path: '/admin/cb-registry', labelKey: 'nav.cbRegistry', icon: Building, kind: KIND_CREATE, permissions: [PERMISSIONS.MANAGE_BODIES] },
    { path: '/admin/accreditation-bodies', labelKey: 'nav.accreditationBodies', icon: Stamp, kind: KIND_CREATE, permissions: [PERMISSIONS.MANAGE_BODIES] },
    { path: '/admin/countries', labelKey: 'nav.countries', icon: Globe, kind: KIND_CREATE, permissions: [PERMISSIONS.MANAGE_REGIONS] },
    { path: '/admin/outreach', labelKey: 'nav.outreach', icon: Send, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.SUPER_ADMIN] },
    { path: '/admin/notifications', labelKey: 'nav.notificationAutomation', icon: BellRing, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.SUPER_ADMIN] },
    { path: '/admin/coupons', labelKey: 'nav.coupons', icon: Ticket, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.SUPER_ADMIN] },
    { path: '/admin/commission-tiers', labelKey: 'nav.commissionTiers', icon: TrendingUp, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.SUPER_ADMIN] },
    { path: '/admin/consultancies', labelKey: 'nav.consultancies', icon: Briefcase, kind: adminCreates, permissions: [PERMISSIONS.MANAGE_USERS] },
    { path: '/admin/contractors', labelKey: 'nav.contractors', icon: HardHat, kind: adminCreates, permissions: [PERMISSIONS.MANAGE_USERS] },
    { path: '/admin/sales', labelKey: 'nav.sales', icon: CircleDollarSign, kind: KIND_VIEW, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.SUPER_ADMIN] },
    { path: '/admin/billing', labelKey: 'nav.billing', icon: Receipt, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN] },
    { path: '/admin/users', labelKey: 'nav.users', icon: Users, kind: KIND_CREATE, permissions: [PERMISSIONS.CREATE_ADMINS, PERMISSIONS.MANAGE_AUDITORS] },
    // Read-only apart from one per-ISO visibility toggle — not document entry.
    { path: '/admin/shareable-links', labelKey: 'nav.shareableLinks', icon: Link2, kind: KIND_VIEW, permissions: [PERMISSIONS.MANAGE_USERS] },
    // The briefing document a partner's proposal letter attaches, one per ISO
    // standard. Super Admin only — it is what goes out under the company name
    // to every region at once.
    // The investor registry (phase35). Sits with the other Super-Admin-only
    // registries rather than near Clients: these funds are prospects the
    // company is raising from, not customers it is selling to.
    // Referral payouts, moved out of Settings on 12 Sep. Settings was the
    // same page as My Profile, so it left the menu; this was the one tab on
    // it that did real work, so it got its own entry.
    { path: '/admin/payouts', labelKey: 'nav.payouts', icon: CircleDollarSign, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.SUPER_ADMIN] },
    { path: '/admin/investors', labelKey: 'nav.investors', icon: Landmark, kind: adminCreates, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.SUPER_ADMIN] },
    { path: '/admin/outreach-docs', labelKey: 'nav.outreachDocs', icon: Paperclip, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.SUPER_ADMIN] },
    { path: '/admin/registrations', labelKey: 'nav.registrations', icon: UserPlus, kind: KIND_CREATE, permissions: [PERMISSIONS.MANAGE_USERS] },
    { path: '/admin/permissions', labelKey: 'nav.permissions', icon: KeyRound, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.SUPER_ADMIN] },
    { path: '/admin/user-fields', labelKey: 'nav.userFields', icon: FormInput, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.SUPER_ADMIN] },
    { path: '/admin/application-fields', labelKey: 'nav.applicationFields', icon: ClipboardList, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.SUPER_ADMIN] },
    // Referral partners (their own role since phase 14) and consultancy
    // partners (phase 22) both get the partner dashboard here — same screen,
    // different commercial terms. Admins manage referrals via Commission Tiers.
    // Labelled "Clients" from 6 Sep, not "Referral": the discount code and the
    // commission tiers moved onto their own screens under the Referral Program
    // Dashboard, so what is left here IS the client list — and the dashboard
    // box that opens it is called Clients too. Two names for one screen is
    // exactly the confusion the box grid was meant to remove.
    { path: '/referrals', labelKey: 'nav.referralClients', icon: Gift, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_REFERRALS], allowedRoles: [ROLES.REFERRAL, ROLES.CONSULTANCY] },
    { path: '/referrals/contacts', labelKey: 'nav.referralContacts', icon: Contact, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_REFERRALS], allowedRoles: [ROLES.REFERRAL, ROLES.CONSULTANCY] },
    // Marketing Tools and Training also have boxes on the dashboard. They are
    // repeated here on purpose: the 7 Sep report from a live partner was "I
    // can't access the ready email template", and she was looking at the
    // sidebar. A landing page you have to know to go back to is not
    // discoverable — the two screens a partner uses to actually sell get a
    // permanent link.
    { path: '/referrals/marketing', labelKey: 'nav.referralMarketing', icon: Megaphone, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_REFERRALS], allowedRoles: [ROLES.REFERRAL, ROLES.CONSULTANCY] },
    { path: '/referrals/training', labelKey: 'nav.referralTraining', icon: GraduationCap, kind: KIND_VIEW, permissions: [PERMISSIONS.VIEW_REFERRALS], allowedRoles: [ROLES.REFERRAL, ROLES.CONSULTANCY] },
    // Client replies to partner mail. Visible to the partner who owns the
    // thread and to the admins the client named — a regional admin is included
    // deliberately, and gated on VIEW_DASHBOARD rather than VIEW_REFERRALS,
    // which that role does not hold.
    { path: '/messages', labelKey: 'nav.messages', icon: MessagesSquare, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.REFERRAL, ROLES.CONSULTANCY] },
    { path: '/partner/contract', labelKey: 'nav.partnerContract', icon: FileSignature, kind: KIND_CREATE, permissions: [PERMISSIONS.VIEW_DASHBOARD], allowedRoles: [ROLES.CONSULTANCY, ROLES.REFERRAL, ROLES.AUDITOR, ROLES.REGIONAL_ADMIN] },
    { path: '/profile', labelKey: 'nav.myProfile', icon: User, kind: KIND_CREATE, permissions: [PERMISSIONS.MANAGE_SETTINGS] },
    // Read-only apart from marking a notification read.
    { path: '/notifications', labelKey: 'nav.notifications', icon: Bell, kind: KIND_VIEW, permissions: [PERMISSIONS.VIEW_DASHBOARD] },
  ];

  // Client (18 Nov): the Main Admin's menu is organised by department. Every page sits in a
  // collapsible department (CRM, Sales, Marketing, Operations, Finance, Legal, ...), and the
  // QMS & ERP suite is one more group. Other roles keep their flat menu.
  const showSuite = MODULE_MENU_ROLES.includes(user?.role);

  const filteredNav = showSuite ? [] : navItems.filter(item =>
    // The ISMS developer sees the build workspace and their own profile, nothing else.
    (user?.role !== ROLES.ISMS_DEVELOPER || ['/isms-workspace', '/profile'].includes(item.path)) &&
    hasAnyPermission(user?.role, item.permissions) &&
    !(item.excludeRoles && item.excludeRoles.includes(user?.role)) &&
    (!item.allowedRoles || item.allowedRoles.includes(user?.role))
  );

  return (
    <>
      {isOpen && <div className="sidebar-overlay" onClick={onClose} />}

      <aside className={`sidebar ${isOpen ? 'sidebar--open' : ''} ${collapsed ? 'sidebar--collapsed' : ''}`}>
        <div className="sidebar__header">
          {/* Links to the public landing page. Was `to={null}` (a plain span),
              which left an authenticated user with no route back out of the
              dashboard at all — the 23 Jul "go back to Hero Main Page" report.
              "/" is an unguarded public route, so this is safe for every role. */}
          <BrandLogo size={28} to="/" showText={!collapsed} className="sidebar__logo" />
          <button className="sidebar__close-mobile" onClick={onClose}>
            <X size={20} />
          </button>
          {/* Always rendered so a collapsed sidebar can be expanded again — the
              icon/label flips with the state (was hidden when collapsed, which
              trapped the user in the narrow rail). */}
          <button
            className="sidebar__collapse-btn"
            onClick={onToggleCollapse}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
        </div>

        <nav className="sidebar__nav">
          {filteredNav.map((item) => {
            const label = t(item.labelKey);
            const kind = typeof item.kind === 'function' ? item.kind(user?.role) : item.kind;
            const marker = KIND_META[kind];
            const kindLabel = marker ? t(marker.labelKey) : '';
            return (
              <NavLink
                key={item.path}
                to={item.path}
                // /referrals is the prefix of the other affiliate pages (contacts, marketing, training): match it exactly.
                end={item.path === '/referrals' || item.path === '/crm'}
                className={({ isActive }) =>
                  `sidebar__link ${isActive ? 'sidebar__link--active' : ''}`
                }
                onClick={onClose}
                // Collapsed to the 68px rail there is no room for the marker,
                // so it moves into the tooltip rather than being lost.
                title={collapsed ? (kindLabel ? `${label} — ${kindLabel}` : label) : undefined}
              >
                <item.icon size={20} className="sidebar__link-icon" />
                {!collapsed && (
                  <span className="sidebar__link-label">
                    {label}
                    {/* Nested inside the label, not a sibling: the label is
                        already dropped when collapsed and already flipped by
                        the RTL rules, so the marker inherits both. */}
                    {marker && (
                      <marker.Icon
                        size={13}
                        className="sidebar__link-marker"
                        aria-label={kindLabel}
                      />
                    )}
                  </span>
                )}
              </NavLink>
            );
          })}
          {showSuite && (
            <ModuleSidebarNav
              role={user?.role}
              collapsed={collapsed}
              onExpand={onToggleCollapse}
              onNavigate={onClose}
              zoneIds={['core', 'crm', 'departments', 'suite']}
            />
          )}
        </nav>

        <div className="sidebar__footer">
          {!collapsed && (
            <div className="sidebar__lang-mobile">
              <LanguageSwitcher variant="sidebar" />
            </div>
          )}
          <div className="sidebar__user">
            <div className="sidebar__avatar">
              {(user?.full_name || user?.name || user?.email || 'U').charAt(0).toUpperCase()}
            </div>
            {!collapsed && (
              <div className="sidebar__user-info">
                <span className="sidebar__user-name">{user?.full_name || user?.name || user?.email?.split('@')[0] || t('common.user')}</span>
                <span className="sidebar__user-role">
                  {user?.role === 'client' && !user?.stakeholder_type?.match(/^(referral|consultancy|investor)$/) && user?.company_name
                    ? user.company_name
                    : getDisplayRoleLabel(user?.role, user?.stakeholder_type) || t('common.unknown')}
                </span>
              </div>
            )}
          </div>
          <button className="sidebar__logout" onClick={logout} title={t('common.signOut')}>
            <LogOut size={18} />
            {!collapsed && <span>{t('common.signOut')}</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
