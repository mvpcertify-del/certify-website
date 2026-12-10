// Every CRM screen is described here; Crm.jsx draws them. Adding a field = one line
// here plus the column in a migration.
//
// Field: [key, label, type, options]   type: text (default) | email | url | number | date | area | select | account
// `req` marks required fields, `cols` are the table columns, `filter` the dropdown filter.

export const COUNTRY_HINT = 'e.g. United Arab Emirates';

const LEAD_STATUS = ['new', 'contacted', 'qualified', 'unqualified', 'converted'];
const STAGES = ['qualification', 'needs_analysis', 'proposal', 'negotiation', 'won', 'lost'];
const PROVIDER_TYPES = ['certification_body', 'auditor', 'consultant', 'trainer', 'inspector'];

export const SECTIONS = {
  leads: {
    table: 'crm_leads', title: 'Leads', one: 'Lead', req: ['name'],
    filter: ['status', LEAD_STATUS],
    cols: ['name', 'company', 'email', 'country', 'source', 'status', 'next_follow_up'],
    fields: [
      ['name', 'Contact name'], ['company', 'Company'], ['email', 'Email', 'email'], ['phone', 'Phone / WhatsApp'],
      ['country', 'Country'], ['standards', 'Standards of interest'], ['source', 'Source'],
      ['status', 'Status', 'select', LEAD_STATUS], ['next_follow_up', 'Next follow-up', 'date'], ['notes', 'Notes', 'area'],
    ],
  },
  accounts: {
    table: 'crm_accounts', title: 'Companies / Accounts', one: 'Company', req: ['name'],
    filter: ['status', ['prospect', 'customer', 'inactive']],
    cols: ['name', 'country', 'industry', 'standards', 'status', 'certificate_expiry'],
    fields: [
      ['name', 'Company name'], ['country', 'Country'], ['city', 'City'], ['industry', 'Industry'], ['website', 'Website', 'url'],
      ['email', 'Email', 'email'], ['phone', 'Phone'], ['employees', 'Employees', 'number'], ['locations', 'Locations', 'number'],
      ['standards', 'ISO standards'], ['certification_status', 'Certification status'], ['certificate_expiry', 'Certificate expiry', 'date'],
      ['status', 'Status', 'select', ['prospect', 'customer', 'inactive']], ['source', 'Source'], ['notes', 'Notes', 'area'],
    ],
  },
  contacts: {
    table: 'crm_contacts', title: 'Contacts', one: 'Contact', req: ['name'],
    cols: ['name', 'account_id', 'job_title', 'email', 'phone', 'country'],
    fields: [
      ['name', 'Full name'], ['account_id', 'Company', 'account'], ['job_title', 'Job title'], ['email', 'Email', 'email'],
      ['phone', 'Phone'], ['whatsapp', 'WhatsApp'], ['linkedin', 'LinkedIn', 'url'], ['country', 'Country'], ['notes', 'Notes', 'area'],
    ],
  },
  opportunities: {
    table: 'crm_opportunities', title: 'Sales Pipeline', one: 'Opportunity', req: ['title'],
    filter: ['stage', STAGES],
    cols: ['title', 'account_id', 'stage', 'value', 'currency', 'expected_close'],
    fields: [
      ['title', 'Title'], ['account_id', 'Company', 'account'], ['stage', 'Stage', 'select', STAGES], ['value', 'Value', 'number'],
      ['currency', 'Currency'], ['expected_close', 'Expected close', 'date'], ['standards', 'Standards'], ['notes', 'Notes', 'area'],
    ],
  },
  activities: {
    table: 'crm_activities', title: 'Tasks & Follow-ups', one: 'Activity', req: ['subject'],
    filter: ['status', ['open', 'done', 'cancelled']],
    cols: ['subject', 'type', 'due_date', 'account_id', 'status'],
    fields: [
      ['subject', 'Subject'], ['type', 'Type', 'select', ['task', 'call', 'email', 'meeting', 'whatsapp', 'note']],
      ['status', 'Status', 'select', ['open', 'done', 'cancelled']], ['due_date', 'Due date', 'date'],
      ['account_id', 'Company', 'account'], ['notes', 'Notes', 'area'],
    ],
  },
  providers: {
    table: 'crm_providers', title: 'Certification Bodies, Auditors & Providers', one: 'Provider', req: ['type', 'name'], ops: true,
    filter: ['type', PROVIDER_TYPES],
    cols: ['name', 'type', 'country', 'standards', 'accreditation_body', 'verification_status'],
    fields: [
      ['type', 'Type', 'select', PROVIDER_TYPES], ['name', 'Name'], ['contact_person', 'Contact person'], ['email', 'Email', 'email'],
      ['phone', 'Phone'], ['website', 'Website', 'url'], ['country', 'Country'], ['city', 'City'], ['standards', 'ISO standards'],
      ['iaf_codes', 'IAF codes / sectors'], ['accreditation_body', 'Accreditation body'], ['accreditation_number', 'Accreditation / certificate number'],
      ['accreditation_expiry', 'Accreditation expiry', 'date'], ['qualification', 'Qualification (auditors)'],
      ['source', 'Where found'], ['notes', 'Notes', 'area'],
    ],
  },
};

export const SALES_TABS = ['leads', 'accounts', 'contacts', 'opportunities', 'activities'];

const WORDS = { certification_body: 'Certification Body', needs_analysis: 'Needs analysis', verification_status: 'Approval' };
export const pretty = (v) => (v == null || v === '' ? '' : WORDS[v] || String(v).replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()));
