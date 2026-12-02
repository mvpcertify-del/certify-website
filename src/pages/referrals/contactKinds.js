// Contacts an affiliate keeps (partner_contacts, supabase/phase57): three kinds, four follow-up statuses.
export const CONTACT_KINDS = [
  ['client', 'Clients'],
  ['certification_body', 'Certification bodies'],
  ['auditor', 'Auditors'],
];
export const KIND_ONE = { client: 'Client', certification_body: 'Certification body', auditor: 'Auditor' };

// What the "organisation" field means for each kind.
export const ORG_LABEL = {
  client: 'Company',
  certification_body: 'Certification body name',
  auditor: 'Firm or employer (optional)',
};

export const CONTACT_STATUSES = [
  ['contacted', 'Contacted'],
  ['meeting_booked', 'Meeting booked'],
  ['interested', 'Interested'],
  ['not_interested', 'Not interested'],
];

export const CONTACT_STANDARDS = ['ISO 9001', 'ISO 14001', 'ISO 45001', 'ISO/IEC 27001'];

export const statusLabel = (v) => (CONTACT_STATUSES.find(([k]) => k === v) || [v, v])[1];
