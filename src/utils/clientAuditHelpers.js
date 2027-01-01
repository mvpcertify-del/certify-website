export const AUDIT_STANDARDS = [
  { value: 'ISO/IEC 27001:2022', label: 'ISO/IEC 27001:2022 (ISMS)' },
  { value: 'ISO 9001:2026', label: 'ISO 9001:2026 (QMS)' },
  { value: 'ISO 14001', label: 'ISO 14001 (EMS)' },
  { value: 'SOC 2', label: 'SOC 2' },
];

export const FINDING_TYPES = [
  ['conformity', 'Conformity'],
  ['observation', 'Observation'],
  ['minor_nc', 'Minor nonconformity'],
  ['major_nc', 'Major nonconformity'],
  ['opportunity', 'Opportunity for improvement'],
];

export const isNonconformity = (kind) => kind === 'minor_nc' || kind === 'major_nc';

export function createReviewExpiry(days, baseTime = Date.now()) {
  const duration = Number(days);
  if (![7, 30, 90].includes(duration)) throw new RangeError('Review access must be 7, 30, or 90 days.');
  return new Date(baseTime + duration * 86400000).toISOString();
}

export function parseClauseReferences(value) {
  return [...new Set(String(value || '').split(',').map((item) => item.trim()).filter(Boolean))];
}

export function validateClosure({ root_cause, corrective_action, closure_verification } = {}) {
  if (!String(root_cause || '').trim()) return 'Record the root cause before closing this nonconformity.';
  if (!String(corrective_action || '').trim()) return 'Record the corrective action before closing this nonconformity.';
  if (!String(closure_verification || '').trim()) return 'Record the effectiveness or closure verification before closing this nonconformity.';
  return '';
}
