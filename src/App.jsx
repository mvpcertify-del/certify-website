import { lazy as _reactLazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import ProtectedRoute from './components/ProtectedRoute';
import ErrorBoundary from './components/ErrorBoundary';
import LanguageSuggestionPopup from './components/LanguageSuggestionPopup';
import BlackFriday from './components/promo/BlackFriday';
import ComingSoonModal from './components/ComingSoonModal';
import ReferralPromo from './components/promo/ReferralPromo';
import GoogleOneTap from './components/auth/GoogleOneTap';
import { GOOGLE_ONE_TAP_ENABLED } from './config/loginMode';
import { ROLES, PERMISSIONS } from './utils/roles';
import Crm from './pages/crm/Crm';
import { comingSoonItems, MODULE_MENU_ROLES } from './config/sidebarModules';

// Wrap React.lazy so a failed dynamic import (a stale chunk after a redeploy —
// "Failed to fetch dynamically imported module") triggers ONE hard reload that
// pulls the fresh index.html + new chunk filenames. Shares the one-shot guard
// key with main.jsx's vite:preloadError handler so we never reload-loop. Every
// `lazy(() => import(...))` below routes through this automatically.
const RELOAD_GUARD_KEY = 'certifycx-chunk-reloaded';
function lazy(factory) {
  return _reactLazy(() =>
    factory().catch((err) => {
      if (!sessionStorage.getItem(RELOAD_GUARD_KEY)) {
        sessionStorage.setItem(RELOAD_GUARD_KEY, '1');
        window.location.reload();
        return new Promise(() => {}); // stall render until the reload happens
      }
      throw err; // already retried once — let the ErrorBoundary show the error
    })
  );
}

// Layouts and pages are code-split with React.lazy so the initial download is
// just the shell + the one route the visitor actually landed on. Without this,
// every admin/client page ships in the first bundle and blocks first paint.
const AgentPage = lazy(() => import('./pages/agents/Agents'));
const IsmsWorkspace = lazy(() => import('./pages/isms/IsmsWorkspace'));
const LicensedPartners = lazy(() => import('./pages/partners/LicensedPartners'));
const CountryPage = lazy(() => import('./pages/partners/CountryPage'));
const PartnerAgreement = lazy(() => import('./pages/partners/PartnerAgreement'));
const ErrorLog = lazy(() => import('./pages/admin/ErrorLog'));
const PartnerSales = lazy(() => import('./pages/partners/PartnerSales'));
const DashboardLayout = lazy(() => import('./components/layout/DashboardLayout'));
const AuthLayout = lazy(() => import('./components/layout/AuthLayout'));

// Public Pages
const ModuleComingSoon = lazy(() => import('./pages/modules/ModuleComingSoon'));
const LandingPage = lazy(() => import('./pages/landing/LandingPage'));
const PublicGapAnalysis = lazy(() => import('./pages/public/PublicGapAnalysis'));
const ModuleLanding = lazy(() => import('./pages/modules/ModuleLanding'));
const MicroLanding = lazy(() => import('./pages/micro/MicroLanding'));
const MicroBudget = lazy(() => import('./pages/micro/MicroBudget'));
const AdminMicroOffers = lazy(() => import('./pages/admin/AdminMicroOffers'));
const AdminChartOfAccounts = lazy(() => import('./pages/admin/AdminChartOfAccounts'));
const AdminJournals = lazy(() => import('./pages/admin/AdminJournals'));
const DocumentRegister = lazy(() => import('./pages/admin/DocumentRegister'));
const FinancialStatements = lazy(() => import('./pages/finance/FinancialStatements'));
const SystemGuide = lazy(() => import('./pages/support/SystemGuide'));
const QmsOverview = lazy(() => import('./pages/qms/QmsOverview'));
const QmsDocuments = lazy(() => import('./pages/qms/QmsDocuments'));
const QmsCapa = lazy(() => import('./pages/qms/QmsCapa'));
const QmsAudits = lazy(() => import('./pages/qms/QmsAudits'));
const QmsRisks = lazy(() => import('./pages/qms/QmsRisks'));
const QmsReview = lazy(() => import('./pages/qms/QmsReview'));
const QmsAuditPack = lazy(() => import('./pages/qms/QmsAuditPack'));
const QmsSuppliers = lazy(() => import('./pages/qms/QmsSuppliers'));
const QmsTraining = lazy(() => import('./pages/qms/QmsTraining'));
const QmsEquipment = lazy(() => import('./pages/qms/QmsEquipment'));
const QmsFeedback = lazy(() => import('./pages/qms/QmsFeedback'));
const QmsCompanion = lazy(() => import('./pages/qms/QmsCompanion'));
const SmeLanding = lazy(() => import('./pages/sme/SmeLanding'));
// Public pay-first checkout (no signup gate). Replaces the old /start-checkout
// auth gate — buyers create their account AT payment. /start-checkout is kept
// as an alias so older shared links keep working.
const Checkout = lazy(() => import('./pages/public/Checkout'));
const Certifications = lazy(() => import('./pages/public/Certifications'));
const PrivacyPolicy = lazy(() => import('./pages/legal/PrivacyPolicy'));
const TermsOfService = lazy(() => import('./pages/legal/TermsOfService'));

// Auth Pages
const Login = lazy(() => import('./pages/auth/Login'));
const SignUp = lazy(() => import('./pages/auth/SignUp'));
const ForgotPassword = lazy(() => import('./pages/auth/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/auth/ResetPassword'));
const Unauthorized = lazy(() => import('./pages/auth/Unauthorized'));
const AuthCallback = lazy(() => import('./pages/auth/AuthCallback'));

// Admin Pages
const AdminUsers = lazy(() => import('./pages/admin/AdminUsers'));
const AdminApplications = lazy(() => import('./pages/admin/AdminApplications'));
const AdminRegionalAdmins = lazy(() => import('./pages/admin/AdminRegionalAdmins'));
const AdminAuditors = lazy(() => import('./pages/admin/AdminAuditors'));
const AdminCertBodies = lazy(() => import('./pages/admin/AdminCertBodies'));
const AdminAccreditationBodies = lazy(() => import('./pages/admin/AdminAccreditationBodies'));
const AdminCountries = lazy(() => import('./pages/admin/AdminCountries'));
const AdminCoupons = lazy(() => import('./pages/admin/AdminCoupons'));
const AdminNotifications = lazy(() => import('./pages/admin/AdminNotifications'));
const AdminOutreach = lazy(() => import('./pages/admin/AdminOutreach'));
const Unsubscribe = lazy(() => import('./pages/public/Unsubscribe'));
const AdminCommissionTiers = lazy(() => import('./pages/admin/AdminCommissionTiers'));
const AdminConsultancies = lazy(() => import('./pages/admin/AdminConsultancies'));
const AdminContractors = lazy(() => import('./pages/admin/AdminContractors'));
const ContractorContract = lazy(() => import('./pages/contractor/ContractorContract'));
const ContractorDashboard = lazy(() => import('./pages/contractor/ContractorDashboard'));
const ComingSoon = lazy(() => import('./components/ui/ComingSoon'));
const FinancePayments = lazy(() => import('./pages/finance/FinancePayments'));
const AdminReferralPartners = lazy(() => import('./pages/admin/AdminReferralPartners'));
const AdminBilling = lazy(() => import('./pages/admin/AdminBilling'));
const CertificationBodiesRegistry = lazy(() => import('./pages/bodies/CertificationBodies'));
const AdminCompanies = lazy(() => import('./pages/admin/AdminCompanies'));
const ApplicationDetails = lazy(() => import('./pages/admin/ApplicationDetails'));
const ShareableLinks = lazy(() => import('./pages/admin/ShareableLinks'));
const AdminOutreachDocs = lazy(() => import('./pages/admin/AdminOutreachDocs'));
const AdminInvestors = lazy(() => import('./pages/admin/AdminInvestors'));
const AdminPayouts = lazy(() => import('./pages/admin/AdminPayouts'));
const Messages = lazy(() => import('./pages/messages/Messages'));
const RegistrationRequests = lazy(() => import('./pages/admin/RegistrationRequests'));
const AdminPermissions = lazy(() => import('./pages/admin/AdminPermissions'));
const AdminUserFields = lazy(() => import('./pages/admin/AdminUserFields'));
const AdminApplicationFields = lazy(() => import('./pages/admin/AdminApplicationFields'));

// Public Registration Landing
const RegisterLanding = lazy(() => import('./pages/register/RegisterLanding'));

// Public ISO Certification Landing (Shareable ISO Links)
const IsoLanding = lazy(() => import('./pages/iso/IsoLanding'));
const IsoStandardLanding = lazy(() => import('./pages/iso/IsoStandardLanding'));
const IsoHubLanding = lazy(() => import('./pages/iso/IsoHubLanding'));

// Public Compliance Audit service page — the non-ISO counterpart to
// /iso/:slug (SOC, GDPR, PCI DSS, HIPAA, …). Content, price and checkout.
const ComplianceLanding = lazy(() => import('./pages/compliance/ComplianceLanding'));
const Blog = lazy(() => import('./pages/blog/Blog'));
const BlogPost = lazy(() => import('./pages/blog/BlogPost'));
const BlogCategories = lazy(() => import('./pages/blog/BlogCategories'));

// Dashboard Pages
const Dashboard = lazy(() => import('./pages/dashboard/Dashboard'));
const MainDashboard = lazy(() => import('./pages/dashboard/MainDashboard'));
const DepartmentPage = lazy(() => import('./pages/dashboard/DepartmentPage'));
const ModulePage = lazy(() => import('./pages/dashboard/ModulePage'));
const Sales = lazy(() => import('./pages/admin/Sales'));
const Settings = lazy(() => import('./pages/settings/Settings'));
const Notifications = lazy(() => import('./pages/notifications/Notifications'));
const ApplicationForm = lazy(() => import('./pages/client/ApplicationForm'));
const PaymentPlaceholder = lazy(() => import('./pages/client/PaymentPlaceholder'));
const StartPayment = lazy(() => import('./pages/client/StartPayment'));
const GapAnalysis = lazy(() => import('./pages/client/GapAnalysis'));
const MyCertificates = lazy(() => import('./pages/client/MyCertificates'));
const InternalAudits = lazy(() => import('./pages/client/InternalAudits'));
const Referrals = lazy(() => import('./pages/referrals/Referrals'));
const ReferralProgramDashboard = lazy(() => import('./pages/referrals/ReferralProgramDashboard'));
const ReferralCommissions = lazy(() => import('./pages/referrals/ReferralCommissions'));
const ReferralCoupons = lazy(() => import('./pages/referrals/ReferralCoupons'));
const ReferralMaterials = lazy(() => import('./pages/referrals/ReferralMaterials'));
const ReferralTemplates = lazy(() => import('./pages/referrals/ReferralTemplates'));
const ReferralTraining = lazy(() => import('./pages/referrals/ReferralTraining'));
const ReferralMarketing = lazy(() => import('./pages/referrals/ReferralMarketing'));
const Contacts = lazy(() => import('./pages/referrals/Contacts'));
const PartnerContract = lazy(() => import('./pages/partner/PartnerContract'));

// Lightweight fallback shown while a route's chunk is being fetched. Kept tiny
// and theme-aware (transparent background) so it doesn't flash a black screen.
function RouteFallback() {
  return (
    <div
      style={{
        display: 'flex',
        minHeight: '60vh',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      aria-busy="true"
    />
  );
}

function AppRoutes() {
  // Public routes render immediately — they don't wait for the Supabase auth
  // session to resolve. Auth-gated routes still wait via <ProtectedRoute>,
  // which renders its own loading spinner. This is what removes the long
  // black "Loading..." screen on first visit to the landing page.
  return (
    <Suspense fallback={<RouteFallback />}>
        <Routes>
          {/* ---- Public Landing Page ---- */}
          <Route path="/" element={<LandingPage />} />

          {/* ---- Public Registration Landing ---- */}
          <Route path="/register/:type" element={<RegisterLanding />} />

          {/* ---- Public ISO Certification Landing (per-ISO shareable links) ---- */}
          <Route path="/iso/:slug" element={<IsoLanding />} />

          {/* ---- SEO landing pages for the four flagship standards (client brief, 26 Nov 2026) ---- */}
          <Route path="/iso-certification" element={<IsoHubLanding />} />
          <Route path="/iso-9001-certification" element={<IsoStandardLanding slug="iso-9001" />} />
          <Route path="/iso-14001-certification" element={<IsoStandardLanding slug="iso-14001" />} />
          <Route path="/iso-45001-certification" element={<IsoStandardLanding slug="iso-45001" />} />
          <Route path="/iso-27001-certification" element={<IsoStandardLanding slug="iso-iec-27001" />} />

          {/* ---- Public Compliance Audit service pages ---- */}
          <Route path="/compliance/:slug" element={<ComplianceLanding />} />

          {/* ---- Public anonymous Gap Analysis quiz ---- */}
          {/* ---- SMEs: the original home page with every certification. The new
              home page (/) links here from its SMEs segment. ---- */}
          <Route path="/sme" element={<SmeLanding />} />

          {/* ---- MICRO companies (1-9 employees) landing page ---- */}
          <Route path="/micro" element={<MicroLanding />} />
          <Route path="/qms" element={<ModuleLanding module="qms" />} />
          <Route path="/erp" element={<ModuleLanding module="erp" />} />
          {/* The "What's your budget?" special offer for MICRO companies (shared on social media and LinkedIn). */}
          <Route path="/micro/budget" element={<MicroBudget />} />

          <Route path="/gap-analysis" element={<PublicGapAnalysis />} />

          {/* ---- Public "all certifications" listing (gap-analysis → proceed) ---- */}
          <Route path="/certifications" element={<Certifications />} />

          {/* ---- Public blog: article list with categories and search, and one page per article ---- */}
          <Route path="/blog" element={<Blog />} />
          <Route path="/blog/categories" element={<BlogCategories />} />
          <Route path="/blog/:slug" element={<BlogPost />} />

          {/* ---- Public legal pages (linked from signup + footer) ---- */}
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="/terms" element={<TermsOfService />} />

          {/* ---- Public pay-first checkout (no signup gate) ---- */}
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/checkout/success" element={<Checkout />} />
          {/* Alias: old links that pointed at the removed auth gate now land on
              the new frictionless checkout. */}
          <Route path="/start-checkout" element={<Checkout />} />

          {/* ---- Auth Routes ---- */}
          <Route element={<AuthLayout />}>
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<SignUp />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/unsubscribe" element={<Unsubscribe />} />
          </Route>

          {/* ---- OAuth Callback ---- */}
          <Route path="/auth/callback" element={<AuthCallback />} />

          {/* ---- Unauthorized ---- */}
          <Route path="/unauthorized" element={<Unauthorized />} />

          {/* ---- Protected Dashboard Routes ---- */}
          <Route element={
            <ProtectedRoute>
              <DashboardLayout />
            </ProtectedRoute>
          }>
            {/* Generic Dashboard (Fallback) */}
            <Route path="/dashboard" element={<Dashboard />} />

            {/* Main Dashboard — Super Admin overview landing (category boxes).
                The role "Certification dashboard" above is kept intact. */}
            <Route path="/main-dashboard" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <MainDashboard />
              </ProtectedRoute>
            } />

            {/* MICRO offer requests (Super Admin): approve or decline, the company is told by email. */}
            <Route path="/admin/micro-offers" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <AdminMicroOffers />
              </ProtectedRoute>
            } />

            {/* One page per department (Super Admin): lists everything under it. */}
            <Route path="/department/:slug" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <DepartmentPage />
              </ProtectedRoute>
            } />

            {/* Landing page of a non-department module (Sales CRM, Operations SRM): dashboard + its pages. */}
            <Route path="/module/:slug" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <ModulePage />
              </ProtectedRoute>
            } />

            <Route path="/partner-agreement" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.CLIENT]}>
                <PartnerAgreement />
              </ProtectedRoute>
            } />

            {/* Partner leads, sales and commission. Row security decides what each account sees. */}
            <Route path="/partner-sales" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.CLIENT]}>
                <PartnerSales />
              </ProtectedRoute>
            } />

            {/* Country Licensed Partners registry (14 Dec). */}
            <Route path="/admin/licensed-partners" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <LicensedPartners />
              </ProtectedRoute>
            } />

            {/* Lora and Monica agent screens (13 Dec). */}
            {['lora', 'monica'].map((agent) => (
              <Route key={agent} path={`/agents/${agent}`} element={
                <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                  <AgentPage key={agent} agent={agent} />
                </ProtectedRoute>
              } />
            ))}

            {/* The ISMS developer's only screen; the Super Admin follows the work here. */}
            <Route path="/isms-workspace" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.ISMS_DEVELOPER]}>
                <IsmsWorkspace />
              </ProtectedRoute>
            } />

            {/* CRM (phase59): Super Admin and CRM interns. RLS is the real guard. */}
            {['/crm', '/crm/:section'].map((path) => (
              <Route key={path} path={path} element={
                <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.CRM_INTERN]}>
                  <Crm />
                </ProtectedRoute>
              } />
            ))}

            {/* Admin — Sales / revenue overview (Super Admin) */}
            <Route path="/admin/sales" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <Sales />
              </ProtectedRoute>
            } />

            {/* Admin — Invoices & Receipts.
                A regional admin is admitted deliberately: RLS on invoices /
                payment_receipts and the server-side scope check on the
                issue-invoice / issue-receipt actions both restrict them to
                their own region, so this is not a cross-region leak. */}
            <Route path="/admin/billing" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN]}>
                <AdminBilling />
              </ProtectedRoute>
            } />

            {/* Role-Specific Dashboards */}
            <Route path="/admin/dashboard" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN]}>
                <Dashboard />
              </ProtectedRoute>
            } />
            <Route path="/auditor/dashboard" element={
              <ProtectedRoute allowedRoles={[ROLES.AUDITOR]}>
                <Dashboard />
              </ProtectedRoute>
            } />
            <Route path="/auditor/client-reviews" element={
              <ProtectedRoute allowedRoles={[ROLES.AUDITOR]}>
                <InternalAudits />
              </ProtectedRoute>
            } />
            <Route path="/cert-body/dashboard" element={
              <ProtectedRoute allowedRoles={[ROLES.CERTIFICATION_BODY]}>
                <Dashboard />
              </ProtectedRoute>
            } />
            {/* Menu pages that are designed but not built yet (client, 8 Nov). Each item flagged `soon` in
                config/sidebarModules.js gets a "coming soon" page, for the roles that see the menu. */}
            {comingSoonItems().map((item) => (
              <Route key={item.path} path={item.path} element={
                <ProtectedRoute allowedRoles={MODULE_MENU_ROLES}>
                  <ModuleComingSoon item={item} />
                </ProtectedRoute>
              } />
            ))}

            <Route path="/client/dashboard" element={
              <ProtectedRoute allowedRoles={[ROLES.CLIENT]}>
                <Dashboard />
              </ProtectedRoute>
            } />
            <Route path="/client/apply" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.CREATE_CERTIFICATION}>
                <ApplicationForm />
              </ProtectedRoute>
            } />
            <Route path="/client/apply/:applicationId" element={
              <ProtectedRoute allowedRoles={[ROLES.CLIENT]}>
                <ApplicationForm />
              </ProtectedRoute>
            } />
            <Route path="/client/start-payment" element={
              <ProtectedRoute allowedRoles={[ROLES.CLIENT]}>
                <StartPayment />
              </ProtectedRoute>
            } />
            <Route path="/client/gap-analysis" element={
              <ProtectedRoute allowedRoles={[ROLES.CLIENT]}>
                <GapAnalysis />
              </ProtectedRoute>
            } />
            <Route path="/client/checkout/:applicationId" element={
              <ProtectedRoute allowedRoles={[ROLES.CLIENT]}>
                <PaymentPlaceholder />
              </ProtectedRoute>
            } />
            <Route path="/client/certificates" element={
              <ProtectedRoute allowedRoles={[ROLES.CLIENT]}>
                <MyCertificates />
              </ProtectedRoute>
            } />
            <Route path="/client/internal-audits" element={
              <ProtectedRoute allowedRoles={[ROLES.CLIENT]}>
                <InternalAudits />
              </ProtectedRoute>
            } />

            {/* Admin User Management — manage_users permission */}
            <Route path="/admin/users" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.MANAGE_USERS}>
                <AdminUsers />
              </ProtectedRoute>
            } />

            {/* Admin — All Applications */}
            <Route path="/admin/applications" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.VIEW_ALL_CERTIFICATIONS}>
                <AdminApplications />
              </ProtectedRoute>
            } />

            {/* Admin — Companies */}
            <Route path="/admin/companies" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.VIEW_COMPANIES}>
                <AdminCompanies />
              </ProtectedRoute>
            } />

            {/* Admin — Regional Admins */}
            <Route path="/admin/regional-admins" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.CREATE_ADMINS}>
                <AdminRegionalAdmins />
              </ProtectedRoute>
            } />

            {/* Admin — Auditors */}
            <Route path="/admin/auditors" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.MANAGE_AUDITORS}>
                <AdminAuditors />
              </ProtectedRoute>
            } />

            {/* Admin — Certification Body user accounts */}
            <Route path="/admin/cert-bodies" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.MANAGE_BODIES}>
                <AdminCertBodies />
              </ProtectedRoute>
            } />

            {/* Admin — Certification Bodies Registry (separate from CB user accounts) */}
            <Route path="/admin/cb-registry" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.MANAGE_BODIES}>
                <CertificationBodiesRegistry />
              </ProtectedRoute>
            } />

            {/* Admin — Accreditation Bodies (master list) */}
            <Route path="/admin/accreditation-bodies" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.MANAGE_BODIES}>
                <AdminAccreditationBodies />
              </ProtectedRoute>
            } />

            {/* Admin — Countries (linked to regions) */}
            <Route path="/admin/countries" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <AdminCountries />
              </ProtectedRoute>
            } />

            {/* Admin — Outreach: cold emails to schools and universities */}
            <Route path="/admin/outreach" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <AdminOutreach />
              </ProtectedRoute>
            } />

            {/* Technical agent: uptime checks and the error log. */}
            <Route path="/admin/error-log" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <ErrorLog />
              </ProtectedRoute>
            } />

            {/* Admin — Notifications & Automation: what was sent, to whom, and the controls */}
            <Route path="/admin/notifications" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <AdminNotifications />
              </ProtectedRoute>
            } />

            {/* Admin — Discount Coupons */}
            <Route path="/admin/coupons" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <AdminCoupons />
              </ProtectedRoute>
            } />

            {/* Admin — Referral Commission Tiers */}
            <Route path="/admin/commission-tiers" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <AdminCommissionTiers />
              </ProtectedRoute>
            } />

            {/* Admin — Consultancy Partners (performance + agreement) */}
            <Route path="/admin/consultancies" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN]}>
                <AdminConsultancies />
              </ProtectedRoute>
            } />

            {/* Admin — author/send/finalize per-contractor agreements (phase42) */}
            <Route path="/admin/contractors" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN]}>
                <AdminContractors />
              </ProtectedRoute>
            } />

            {/* Contractor — main dashboard (phase45), matching the client's mockup */}
            <Route path="/contractor/dashboard" element={
              <ProtectedRoute allowedRoles={[ROLES.CONTRACTOR]}>
                <ContractorDashboard />
              </ProtectedRoute>
            } />

            {/* Contractor — view and sign their own contract */}
            <Route path="/contractor/contract" element={
              <ProtectedRoute allowedRoles={[ROLES.CONTRACTOR]}>
                <ContractorContract />
              </ProtectedRoute>
            } />

            {/* Contractor — sidebar items from the client's mockup with no real
                page behind them yet (client agreement, 28 Oct: visual-only for
                now, not faked data). */}
            {[
              ['/contractor/projects', 'Open Projects'],
              ['/contractor/deliverables', 'Deliverable Queue'],
              ['/contractor/schedule', 'My Schedule'],
              ['/contractor/hours', 'Hours & Milestones'],
              ['/contractor/scorecard', 'Performance Scorecard'],
              ['/contractor/kpi', 'KPI Tracking'],
              ['/contractor/ledger', 'Financial Ledger'],
            ].map(([path, title]) => (
              <Route key={path} path={path} element={
                <ProtectedRoute allowedRoles={[ROLES.CONTRACTOR]}>
                  <ComingSoon title={title} />
                </ProtectedRoute>
              } />
            ))}

            {/* Finance ERP: Chart of Accounts (Super Admin only) */}
            <Route path="/finance/chart-of-accounts" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <AdminChartOfAccounts />
              </ProtectedRoute>
            } />

            {/* Finance ERP: journals, trial balance, general ledger (Super Admin only) */}
            <Route path="/finance/journals" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <AdminJournals />
              </ProtectedRoute>
            } />
            <Route path="/finance/documents" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <DocumentRegister />
              </ProtectedRoute>
            } />
            <Route path="/support/docs" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <SystemGuide />
              </ProtectedRoute>
            } />
            <Route path="/finance/statements" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <FinancialStatements />
              </ProtectedRoute>
            } />

            {/* QMS core (ISO 9001), Super Admin only */}
            {[['overview', <QmsOverview />], ['documents', <QmsDocuments />], ['capa', <QmsCapa />], ['audits', <QmsAudits />], ['companion', <QmsCompanion />], ['risks', <QmsRisks />], ['management-review', <QmsReview />], ['suppliers', <QmsSuppliers />], ['training', <QmsTraining />], ['equipment', <QmsEquipment />], ['feedback', <QmsFeedback />], ['audit-pack', <QmsAuditPack />]].map(([seg, page]) => (
              <Route key={seg} path={`/qms/${seg}`} element={
                <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                  {page}
                </ProtectedRoute>
              } />
            ))}

            {/* Finance — approve/reject contractor payment requests (phase44) */}
            <Route path="/finance/payments" element={
              <ProtectedRoute allowedRoles={[ROLES.FINANCE, ROLES.SUPER_ADMIN]}>
                <FinancePayments />
              </ProtectedRoute>
            } />

            {/* Admin — Referral Partners (who they introduced, what they earned).
                Distinct from /referrals, which is a partner's OWN dashboard. */}
            <Route path="/admin/referral-partners" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN]}>
                <AdminReferralPartners />
              </ProtectedRoute>
            } />

            {/* Admin — Shareable Links */}
            <Route path="/admin/shareable-links" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.MANAGE_USERS}>
                <ShareableLinks />
              </ProtectedRoute>
            } />

            {/* Admin — Referral payouts. Was a tab inside Settings until that
                page became My Profile only (12 Sep). Super Admin only, as the
                tab was: it marks commission as paid. */}
            <Route path="/admin/payouts" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <AdminPayouts />
              </ProtectedRoute>
            } />

            {/* Admin — Investor registry (phase35).
                166 venture funds the client asked to be able to review inside
                the platform. Super Admin only: this is commercially sensitive
                research, and a country admin has no use for a global fund list.
                The table's RLS enforces the same thing server-side. */}
            <Route path="/admin/investors" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <AdminInvestors />
              </ProtectedRoute>
            } />

            {/* Admin — Outreach briefing documents (phase32).
                Super Admin only: this decides what leaves the platform as an
                attachment under the company's name, globally. A regional admin
                changing it would change every other region's mail too. */}
            <Route path="/admin/outreach-docs" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <AdminOutreachDocs />
              </ProtectedRoute>
            } />

            {/* Admin — Registration Requests */}
            <Route path="/admin/registrations" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.MANAGE_USERS}>
                <RegistrationRequests />
              </ProtectedRoute>
            } />

            {/* Admin — Roles & Permissions (super admin only) */}
            <Route path="/admin/permissions" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <AdminPermissions />
              </ProtectedRoute>
            } />

            {/* Admin — Custom User Fields (super admin only) */}
            <Route path="/admin/user-fields" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <AdminUserFields />
              </ProtectedRoute>
            } />

            {/* Admin — Custom Application Fields (super admin only) */}
            <Route path="/admin/application-fields" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                <AdminApplicationFields />
              </ProtectedRoute>
            } />

            {/* Application Details — admins, auditors, and CBs can all view */}
            <Route path="/admin/applications/:id" element={
              <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.AUDITOR, ROLES.CERTIFICATION_BODY]}>
                <ApplicationDetails />
              </ProtectedRoute>
            } />

            {/* Profile — accessible to all authenticated users */}
            <Route path="/profile" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.MANAGE_SETTINGS}>
                <Settings />
              </ProtectedRoute>
            } />

            {/* Notifications */}
            <Route path="/notifications" element={
              <ProtectedRoute>
                <Notifications />
              </ProtectedRoute>
            } />

            {/* ---- Referral Program Dashboard (client, 6 Sep) ----
                A landing grid of boxes — Notifications, Clients, Commissions,
                Coupons, Marketing Material, Ready Email templates — modelled on
                the Super Admin's Main Dashboard, with one screen behind each
                box. /referrals stays the Clients screen so every link, bookmark
                and email that already points at it still lands somewhere real.

                All six share the same gate as /referrals itself: holding
                VIEW_REFERRALS is what makes someone a partner here. Repeating
                the permission on each route rather than nesting keeps the gate
                visible at the line that grants access. */}
            <Route path="/referral-dashboard" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.VIEW_REFERRALS}>
                <ReferralProgramDashboard />
              </ProtectedRoute>
            } />

            {/* Referral dashboard — referral partners (and super admin oversight) */}
            <Route path="/referrals" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.VIEW_REFERRALS}>
                <Referrals />
              </ProtectedRoute>
            } />

            <Route path="/referrals/commissions" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.VIEW_REFERRALS}>
                <ReferralCommissions />
              </ProtectedRoute>
            } />

            <Route path="/referrals/coupons" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.VIEW_REFERRALS}>
                <ReferralCoupons />
              </ProtectedRoute>
            } />

            <Route path="/referrals/materials" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.VIEW_REFERRALS}>
                <ReferralMaterials />
              </ProtectedRoute>
            } />

            <Route path="/referrals/templates" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.VIEW_REFERRALS}>
                <ReferralTemplates />
              </ProtectedRoute>
            } />

            {/* Training — the client asked for it as the FIRST box on the
                partner dashboard (7 Sep). The content is written into the
                platform rather than uploaded, so there is nothing to configure
                before it works. */}
            <Route path="/referrals/training" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.VIEW_REFERRALS}>
                <ReferralTraining />
              </ProtectedRoute>
            } />

            {/* Marketing Tools — pick a client and a standard, tick the letter,
                the company profile and the standard's brochure, and send. Also
                the destination of the Auto Proposal box: the client described
                one action twice, and one composer is what keeps the two
                descriptions from drifting apart. */}
            <Route path="/referrals/marketing" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.VIEW_REFERRALS}>
                <ReferralMarketing />
              </ProtectedRoute>
            } />
            <Route path="/referrals/contacts" element={
              <ProtectedRoute requiredPermission={PERMISSIONS.VIEW_REFERRALS}>
                <Contacts />
              </ProtectedRoute>
            } />

            {/* Partner inbox — client replies to partner mail (phase33).
                The route only decides WHO may open the page; WHICH threads they
                see is decided by the RLS policies, so a Country Admin and a
                partner can share this route safely.

                Gated by ROLE, not by VIEW_REFERRALS. A regional admin does NOT
                hold that permission — so gating on it would have locked the
                Country Admin out of the very inbox the client named them for,
                while RLS happily returned their region's threads to a page
                they could never open. */}
            <Route path="/messages" element={
              <ProtectedRoute allowedRoles={[
                ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.REFERRAL, ROLES.CONSULTANCY,
              ]}>
                <Messages />
              </ProtectedRoute>
            } />

            {/* Partner agreement — electronic contract signing. One agreement
                per partner role (client, 2 Aug); the server serves each role
                its own contract, so all four partner roles share this route. */}
            <Route path="/partner/contract" element={
              <ProtectedRoute allowedRoles={[ROLES.CONSULTANCY, ROLES.REFERRAL, ROLES.AUDITOR, ROLES.REGIONAL_ADMIN]}>
                <PartnerContract />
              </ProtectedRoute>
            } />

            {/* Settings — admin only */}
            {/* /settings and /profile were two routes onto one page (12 Sep).
                The page is My Profile now; this keeps old bookmarks and links
                landing somewhere real instead of on a 404. */}
            <Route path="/settings" element={<Navigate to="/profile" replace />} />
          </Route>

          {/* ---- Redirect Catch-All ---- */}
          {/* certify.cx/<country> for partner countries. Named routes always win over this one,
              and a country with no active partner goes home like any unknown address. */}
          <Route path="/:countrySlug" element={<CountryPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    </Suspense>
  );
}

// Scrolls to the element named by the URL hash. The browser only does this on a
// full page load, and the routes here are lazy-loaded, so a link such as
// /sme#standards followed from another page would otherwise land at the top.
// Retries briefly because the target mounts after its chunk arrives.
function HashScroll() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) return undefined;
    const id = decodeURIComponent(hash.slice(1));
    let tries = 0;
    const timer = setInterval(() => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ block: 'start' });
        clearInterval(timer);
      } else if (++tries > 25) {
        clearInterval(timer);
      }
    }, 100);
    return () => clearInterval(timer);
  }, [pathname, hash]);
  return null;
}

// Google One Tap on every public page. Login / sign-up render their own (they know the stakeholder type), and
// the auth pages are skipped so the popup never fights a form or the callback.
const ONE_TAP_SKIP = ['/login', '/signup', '/forgot-password', '/reset-password', '/auth'];
function GlobalOneTap() {
  const { pathname } = useLocation();
  if (!GOOGLE_ONE_TAP_ENABLED || ONE_TAP_SKIP.some((p) => pathname === p || pathname.startsWith(p + '/'))) return null;
  return <GoogleOneTap />;
}

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <ErrorBoundary>
            <HashScroll />
            <AppRoutes />
            <LanguageSuggestionPopup />
            <GlobalOneTap />
            <BlackFriday />
            <ComingSoonModal />
            <ReferralPromo />
          </ErrorBoundary>
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
