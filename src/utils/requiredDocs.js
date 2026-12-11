// Documents a client is asked to prepare for each standard. Shared by the client dashboard's
// "Required Documents" list and by the dashboard indicators that count what is still missing.
export const ISO_DOCS = {
  '9001': ['Quality Management System Manual', 'Quality Policy Statement', 'Documented Procedures', 'Process Flow Charts', 'Internal Audit Reports', 'Management Review Minutes'],
  '27001': ['Information Security Policy', 'Risk Assessment Report', 'Statement of Applicability', 'Security Procedures Manual', 'Asset Inventory', 'Business Continuity Plan'],
  '14001': ['Environmental Policy', 'Environmental Aspects Register', 'Legal Compliance Register', 'Environmental Management Program', 'Waste Management Procedures', 'Emergency Preparedness Plan'],
  '45001': ['OH&S Policy', 'Hazard Identification & Risk Assessment', 'Legal Compliance Register', 'Emergency Response Procedures', 'Incident Investigation Reports', 'Worker Consultation Records'],
  '22000': ['Food Safety Policy', 'HACCP Plan', 'Prerequisite Programs', 'Flow Diagrams', 'Hazard Analysis Records', 'Traceability Procedures'],
  '13485': ['Quality Manual for Medical Devices', 'Design & Development Files', 'Risk Management File', 'Regulatory Requirements Register', 'Complaint Handling Procedures', 'Post-Market Surveillance Records'],
};

export function getRequiredDocsForISO(isoName) {
  if (!isoName) return [];
  for (const [key, docs] of Object.entries(ISO_DOCS)) {
    if (isoName.includes(key)) return docs;
  }
  return [];
}
