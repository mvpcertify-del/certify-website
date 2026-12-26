// Page titles for search results. Google cuts a title after about 60 characters, and a title under 30 wastes space,
// so every title goes through fitTitle. Used by the page components (runtime) and by scripts/prerender-seo.mjs (build),
// so the title a crawler reads in the HTML is the same one a visitor's tab shows.
export const BRAND = 'Certify.cx™';
const SUFFIX = / \| Certify\.cx™ — Global Compliance Marketplace$/;

export function fitTitle(raw, max = 60) {
  let t = String(raw ?? '').replace(/Certify\.cx(?!™)/g, BRAND).replace(SUFFIX, ` | ${BRAND}`);
  if (t.length <= max) return t;
  const parts = t.split(' | ');
  if (parts.length > 2 && parts[parts.length - 1].includes('Certify.cx')) {
    const brand = parts.pop();
    while (parts.length > 1 && `${parts.join(' | ')} | ${brand}`.length > max) parts.pop();
    t = `${parts.join(' | ')} | ${brand}`;
  }
  if (t.length <= max) return t;
  const i = t.lastIndexOf(' | ');
  const head = i > 0 ? t.slice(0, i) : t;
  const tail = i > 0 ? t.slice(i) : '';
  return `${head.slice(0, max - tail.length - 1).replace(/\s+\S*$/, '')}…${tail}`;
}

// Shorter names where the full standard name would not fit in a title.
const ISO_SHORT = {
  'iso-21001': 'Education Management',
  'iso-iec-27001': 'Information Security',
  'iso-iec-27701': 'Privacy Management',
  'iso-22301': 'Business Continuity',
  'iso-13485': 'Medical Devices QMS',
};
export const isoTitle = (slug, fullCode, name) => fitTitle(`${fullCode} | ${ISO_SHORT[slug] || name} | ${BRAND}`);

const BLOG = {
  'how-to-get-iso-9001-certification-step-by-step-guide': 'ISO 9001 Certification: Step-by-Step Guide',
  'iso-14001-certification-cost-requirements-steps-timeline': 'ISO 14001 Certification: Cost, Steps, Timeline',
  'iso-27001-certification-cost-requirements-steps-timeline': 'ISO 27001 Certification: Cost, Steps, Timeline',
};
export const blogTitle = (post) => fitTitle(`${BLOG[post.slug] || post.title} | ${BRAND}`);

// Descriptions: Google shows about 70 to 160 characters. Cut at the last full sentence that fits, else at a word.
export function fitDescription(raw, max = 160) {
  const d = String(raw ?? '').replace(/Certify\.cx(?!™)/g, BRAND).replace(/\s+/g, ' ').trim();
  if (d.length <= max) return d;
  const cut = d.slice(0, max);
  const sentence = cut.match(/^(.*[.!?])\s/);
  if (sentence && sentence[1].length >= 90) return sentence[1];
  return `${cut.slice(0, max - 1).replace(/[\s,;:—-]+\S*$/, '')}…`;
}
