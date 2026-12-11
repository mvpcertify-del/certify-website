// What each department dashboard shows (client, 11 Dec). Every number is counted from
// records that already exist; nothing is entered twice. Each tile, card and row carries a
// `to`, so pressing an indicator opens the page that holds the records behind it.
//
import { getRequiredDocsForISO } from '../../utils/requiredDocs';

// A department is: the tables it reads, and a builder that turns those rows into
// tiles + cards. Adding a department is adding one entry here.

const money = (n) => `$${Math.round(n).toLocaleString()}`;
const pretty = (v) => (v == null || v === '' ? 'Not set' : String(v).replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()));

const ymd = (d) => d.toISOString().slice(0, 10);
const addDays = (today, n) => { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d; };

// [label, count] for the last 6 calendar months, or the sum of `amount` when asked.
function perMonth(rows, today, amount) {
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - (5 - i));
    const key = d.toISOString().slice(0, 7);
    const inMonth = rows.filter((r) => (r.created_at || '').slice(0, 7) === key);
    return [d.toLocaleString('en', { month: 'short', timeZone: 'UTC' }), amount ? Math.round(inMonth.reduce((s, r) => s + Number(r[amount] || 0), 0)) : inMonth.length];
  });
}

function perDay(rows, today) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    return [d.toLocaleString('en', { weekday: 'short', timeZone: 'UTC' }), rows.filter((r) => (r.created_at || '').slice(0, 10) === ymd(d)).length];
  });
}

// [label, count, link] sorted high to low.
function rankBy(rows, field, to, label = pretty) {
  const counts = rows.reduce((m, r) => { const v = r[field] ?? ''; return { ...m, [v]: (m[v] || 0) + 1 }; }, {});
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([v, n]) => [label(v), n, typeof to === 'function' ? to(v) : to]);
}

// One row per service (application) a client has added, with where it stands and what is
// still missing. A new service the client adds appears here on its own. Documents are counted
// by number (uploaded against the standard's required list), because uploads are not tagged
// to a named document.
const STAGES = {
  awaiting_registration: ['Registration', 0],
  pending: ['Submitted', 1], awaiting_payment: ['Submitted', 1], payment_received: ['Submitted', 1],
  in_review: ['Under review', 2], audit_scheduled: ['Audit scheduled', 3], approved: ['Certified', 4],
  rejected: ['Closed', 0],
};

function clientServices(apps, docs) {
  return apps.map((a) => {
    const [stage, step] = STAGES[a.status] || ['Submitted', 1];
    const missing = [];
    const notes = [];
    const closed = a.status === 'approved' || a.status === 'rejected';
    const paid = ['paid', 'verified'].includes(a.payment_status);
    const waiting = a.payment_status === 'awaiting_verification';
    const paymentDue = !closed && !paid && !waiting && (a.status === 'awaiting_payment' || ['pending', 'unpaid'].includes(a.payment_status));

    if (a.status === 'awaiting_registration') missing.push({ kind: 'Registration', text: 'Complete company registration', to: `/client/apply/${a.id}` });
    if (paymentDue) missing.push({ kind: 'Payment', text: 'Payment due', to: `/client/checkout/${a.id}` });
    if (waiting && !closed) notes.push(a.payment_method === 'subscription_12m' ? 'Awaiting management approval of the 12-month plan' : 'Awaiting payment confirmation');

    const required = getRequiredDocsForISO(a.recommended_iso).length;
    if (!closed && !paymentDue && a.status !== 'awaiting_registration' && required) {
      const left = Math.max(0, required - docs.filter((d) => d.application_id === a.id).length);
      if (left) missing.push({ kind: 'Documents', text: `${left} of ${required} documents still to upload`, to: '/client/dashboard' });
    }
    return { id: a.id, name: a.recommended_iso || 'Application', stage, step, missing, notes };
  });
}

const ratio = (title, value, total, caption, to) => ({ title, value, total, caption, to, details: [['Done', value], ['All', total]] });

export const DEPARTMENT_INSIGHTS = {
  // The client's own dashboard (client, 12 Dec: "every client should have the new dashboard
  // activated"). A fifth source value names the column that holds the signed-in client's id,
  // so each client sees only their own records.
  client: {
    sources: {
      apps: ['applications', 'id,status,created_at,certification_status,recommended_iso,payment_status,payment_method', null, null, 'client_id'],
      certs: ['certificates', 'status,created_at', null, null, 'client_id'],
      docs: ['documents', 'status,application_id', null, null, 'client_id'],
      notes: ['notifications', 'type,created_at,read', null, null, 'user_id'],
    },
    build: (d, today) => {
      const services = clientServices(d.apps, d.docs);
      const missing = services.reduce((n, s) => n + s.missing.length, 0);
      return {
        services,
        tiles: [
          { label: 'My services', value: services.length, hint: 'every service you have added', to: '/client/apply', tone: 'a' },
          { label: 'Missing items', value: missing, hint: 'payments, registration, documents', to: '#services', tone: 'c' },
          { label: 'Certified', value: services.filter((s) => s.step === 4).length, to: '/client/certificates', tone: 'b' },
          { label: 'Unread notifications', value: d.notes.filter((n) => !n.read).length, to: '/notifications', tone: 'd' },
        ],
        area: { title: 'My services added, last 6 months', points: perMonth(d.apps, today), to: '/client/apply' },
        gauge: ratio('Services certified', services.filter((s) => s.step === 4).length, services.length, 'of my services', '/client/certificates'),
        bars: { title: 'Notifications, last 7 days', points: perDay(d.notes, today), to: '/notifications' },
        ranks: [
          { title: 'Services by stage', rows: rankBy(services, 'stage', '/client/dashboard', (v) => v), to: '/client/dashboard' },
          { title: 'Missing items by type', rows: rankBy(services.flatMap((s) => s.missing), 'kind', '/client/dashboard', (v) => v), to: '/client/dashboard' },
          { title: 'Certificates by status', rows: rankBy(d.certs, 'status', '/client/certificates'), to: '/client/certificates' },
        ],
      };
    },
  },

  marketing: {
    sources: {
      outreach: ['outreach_leads', 'status,created_at,country'],
      chat: ['sara_leads', 'created_at,source'],
      refs: ['referrals', 'status,created_at'],
      affiliates: ['profiles', 'created_at,country', { role: 'referral' }],
      offers: ['micro_offer_requests', 'status,created_at'],
    },
    build: (d, today) => ({
      tiles: [
        { label: 'Outreach leads', value: d.outreach.length, to: '/admin/outreach', tone: 'a' },
        { label: 'Affiliates', value: d.affiliates.length, to: '/admin/referral-partners', tone: 'b' },
        { label: 'Website chat leads', value: d.chat.length, to: '/crm/leads', tone: 'c' },
        { label: 'Micro offer requests', value: d.offers.length, to: '/admin/micro-offers', tone: 'd' },
      ],
      area: { title: 'Outreach leads, last 6 months', points: perMonth(d.outreach, today), to: '/admin/outreach' },
      gauge: ratio('Referrals converted', d.refs.filter((r) => r.status === 'converted').length, d.refs.length, 'of all referrals', '/referral-dashboard'),
      bars: { title: 'New leads and affiliates, last 7 days', points: perDay([...d.outreach, ...d.chat, ...d.affiliates], today), to: '/admin/outreach' },
      ranks: [
        { title: 'Outreach by status', rows: rankBy(d.outreach, 'status', '/admin/outreach'), to: '/admin/outreach' },
        { title: 'Affiliates by country', rows: rankBy(d.affiliates, 'country', '/admin/referral-partners'), to: '/admin/referral-partners' },
        { title: 'Micro offers by status', rows: rankBy(d.offers, 'status', '/admin/micro-offers'), to: '/admin/micro-offers' },
      ],
    }),
  },

  'customer-service': {
    sources: {
      clients: ['profiles', 'created_at,country', { role: 'client' }],
      chat: ['sara_leads', 'created_at'],
      offers: ['micro_offer_requests', 'status,created_at'],
      notes: ['notifications', 'type,created_at,read'],
      acts: ['crm_activities', 'status,type,created_at,due_date'],
    },
    build: (d, today) => ({
      tiles: [
        { label: 'Clients', value: d.clients.length, to: '/admin/companies', tone: 'a' },
        { label: 'Open follow-ups', value: d.acts.filter((a) => a.status === 'open').length, to: '/crm/activities?status=open', tone: 'b' },
        { label: 'Unread notifications', value: d.notes.filter((n) => !n.read).length, to: '/notifications', tone: 'c' },
        { label: 'Enquiries', value: d.chat.length + d.offers.length, hint: 'chat and micro offers', to: '/crm/leads', tone: 'd' },
      ],
      area: { title: 'New clients, last 6 months', points: perMonth(d.clients, today), to: '/admin/companies' },
      gauge: ratio('Follow-ups done', d.acts.filter((a) => a.status === 'done').length, d.acts.length, 'of all follow-ups', '/crm/activities'),
      bars: { title: 'Enquiries, last 7 days', points: perDay([...d.chat, ...d.offers], today), to: '/crm/leads' },
      ranks: [
        { title: 'Clients by country', rows: rankBy(d.clients, 'country', '/admin/companies'), to: '/admin/companies' },
        { title: 'Follow-ups by type', rows: rankBy(d.acts, 'type', (v) => `/crm/activities?type=${v}`), to: '/crm/activities' },
        { title: 'Notifications by type', rows: rankBy(d.notes, 'type', '/notifications'), to: '/notifications' },
      ],
    }),
  },

  operations: {
    sources: {
      apps: ['applications', 'status,certification_status,created_at'],
      pros: ['profiles', 'role,approval_status,created_at,country', null, ['auditor', 'certification_body']],
      cbs: ['certification_bodies', 'status,country,created_at'],
    },
    build: (d, today) => ({
      tiles: [
        { label: 'Applications', value: d.apps.length, to: '/admin/applications', tone: 'a' },
        { label: 'Auditors', value: d.pros.filter((p) => p.role === 'auditor').length, to: '/admin/auditors', tone: 'b' },
        { label: 'Certification Bodies', value: d.cbs.length, to: '/admin/cert-bodies', tone: 'c' },
        { label: 'Awaiting approval', value: d.pros.filter((p) => p.approval_status === 'pending').length, to: '/admin/registrations', tone: 'd' },
      ],
      area: { title: 'Applications, last 6 months', points: perMonth(d.apps, today), to: '/admin/applications' },
      gauge: ratio('Certifications approved', d.apps.filter((a) => a.certification_status === 'approved').length, d.apps.length, 'of all applications', '/admin/applications'),
      bars: { title: 'New applications, last 7 days', points: perDay(d.apps, today), to: '/admin/applications' },
      ranks: [
        { title: 'Applications by status', rows: rankBy(d.apps, 'certification_status', '/admin/applications'), to: '/admin/applications' },
        { title: 'Certification Bodies by country', rows: rankBy(d.cbs, 'country', '/admin/cb-registry'), to: '/admin/cb-registry' },
        { title: 'Registrations by approval', rows: rankBy(d.pros, 'approval_status', '/admin/registrations'), to: '/admin/registrations' },
      ],
    }),
  },

  administration: {
    sources: {
      users: ['profiles', 'role,created_at,country,approval_status,is_active'],
      notes: ['notifications', 'type,created_at,read'],
    },
    build: (d, today) => ({
      tiles: [
        { label: 'Users', value: d.users.length, to: '/admin/users', tone: 'a' },
        { label: 'Active users', value: d.users.filter((u) => u.is_active !== false).length, to: '/admin/users', tone: 'b' },
        { label: 'Awaiting approval', value: d.users.filter((u) => u.approval_status === 'pending').length, to: '/admin/registrations', tone: 'c' },
        { label: 'Countries', value: new Set(d.users.map((u) => u.country).filter(Boolean)).size, to: '/admin/countries', tone: 'd' },
      ],
      area: { title: 'New users, last 6 months', points: perMonth(d.users, today), to: '/admin/users' },
      gauge: ratio('Users active', d.users.filter((u) => u.is_active !== false).length, d.users.length, 'of all users', '/admin/users'),
      bars: { title: 'New users, last 7 days', points: perDay(d.users, today), to: '/admin/users' },
      ranks: [
        { title: 'Users by role', rows: rankBy(d.users, 'role', '/admin/users'), to: '/admin/users' },
        { title: 'Users by country', rows: rankBy(d.users, 'country', '/admin/users'), to: '/admin/users' },
        { title: 'Approval status', rows: rankBy(d.users, 'approval_status', '/admin/registrations'), to: '/admin/registrations' },
      ],
    }),
  },

  finance: {
    sources: {
      pays: ['payments', 'amount,status,created_at,payment_type,currency'],
      payouts: ['contractor_payments', 'status,amount,created_at'],
    },
    build: (d, today) => {
      const paid = d.pays.filter((p) => p.status === 'paid');
      return {
        tiles: [
          { label: 'Paid', value: money(paid.reduce((s, p) => s + Number(p.amount || 0), 0)), hint: `${paid.length} payments`, to: '/admin/billing', tone: 'a' },
          { label: 'Pending payments', value: d.pays.filter((p) => p.status === 'pending').length, to: '/admin/billing', tone: 'c' },
          { label: 'Failed payments', value: d.pays.filter((p) => p.status === 'failed').length, to: '/admin/billing', tone: 'd' },
          { label: 'Contractor payouts to approve', value: d.payouts.filter((p) => p.status === 'pending').length, to: '/finance/payments', tone: 'b' },
        ],
        area: { title: 'Paid in, last 6 months ($)', points: perMonth(paid, today, 'amount'), to: '/admin/billing' },
        gauge: ratio('Payments completed', paid.length, d.pays.length, 'of all payments', '/admin/billing'),
        bars: { title: 'Payments, last 7 days', points: perDay(d.pays, today), to: '/admin/billing' },
        ranks: [
          { title: 'Payments by status', rows: rankBy(d.pays, 'status', '/admin/billing'), to: '/admin/billing' },
          { title: 'Payments by type', rows: rankBy(d.pays, 'payment_type', '/admin/billing'), to: '/admin/billing' },
          { title: 'Contractor payments by status', rows: rankBy(d.payouts, 'status', '/finance/payments'), to: '/finance/payments' },
        ],
      };
    },
  },
};
