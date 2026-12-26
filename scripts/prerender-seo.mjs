// Post-build step: writes a real HTML file for every public page, so Google, Bing and AI crawlers that do NOT run
// JavaScript still get a unique title, description, canonical link, one H1, real text and links to other pages.
// The React app replaces this content the moment it loads (createRoot clears #root), so visitors see no difference.
//
// Content comes from the same data the pages use (src/content/*, isoCatalog, complianceServices, en.json), so it cannot
// drift from the live pages. The brand is always written "Certify.cx™" (trademark kept).
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const imp = (p) => import(pathToFileURL(join(root, p)).href);
const en = JSON.parse(readFileSync(join(root, 'src/i18n/locales/en.json'), 'utf8'));
const SITE = 'https://certify.cx';
const BRAND = 'Certify.cx™';
const brand = (s) => String(s ?? '').replace(/Certify\.cx(?!™)/g, BRAND);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…');

const { fitTitle, fitDescription, isoTitle, blogTitle } = await imp('src/config/seoTitles.js');
const { ISO_LANDINGS, ISO_LANDING_LIST, ISO_HUB_PATH } = await imp('src/content/isoLandings.js');
const { LANDINGS } = await imp('src/content/moduleLandings.js');
const { POSTS, CATEGORIES } = await imp('src/content/blog/posts.js');
const { ISO_CATALOG_LIST } = await imp('src/utils/isoCatalog.js');
const { COMPLIANCE_SERVICE_LIST } = await imp('src/utils/complianceServices.js');

const sec = (h, ...blocks) => ({ h, blocks });
const P = (x) => ({ p: x });
const UL = (items) => ({ ul: items });
const pages = [];

const STEPS = [1, 2, 3, 4].map((i) => `${en.landing[`step${i}Title`]}: ${en.landing[`step${i}Desc`]}`);
const HOW = sec('How certification works', UL(STEPS), P('Every package starts with a free gap analysis. The audit itself and the certification decision are made independently by an accredited certification body, never by Certify.cx™.'));
const WHY = sec('Why Certify.cx™', UL(['benefitGlobal', 'benefitFast', 'benefitSecure', 'benefitTracking', 'benefitAuditors', 'benefitRegion'].map((k) => `${en.landing[`${k}Title`]}: ${en.landing[`${k}Desc`]}`)));
const SCOPE = {
  'iso-9001': 'ISO 9001 sets out requirements for a quality management system: understanding customer needs, controlling your processes and improving continually.',
  'iso-14001': 'ISO 14001 specifies requirements for an environmental management system, helping an organisation manage its environmental responsibilities, reduce its impact and meet legal obligations.',
  'iso-45001': 'ISO 45001 specifies requirements for an occupational health and safety management system, to prevent work-related injury and ill health and provide safe workplaces.',
  'iso-22000': 'ISO 22000 sets requirements for a food safety management system that applies to any organisation in the food chain, from farm to fork.',
  'iso-21001': 'ISO 21001 specifies requirements for a management system for educational organizations, focused on the needs of learners and other beneficiaries.',
  'iso-iec-27001': 'ISO/IEC 27001 specifies requirements for an information security management system (ISMS): assessing and treating information security risks in a systematic way.',
  'iso-iec-27701': 'ISO/IEC 27701 extends an information security management system into a privacy information management system, for organisations that process personal data.',
  'iso-iec-42001': 'ISO/IEC 42001 specifies requirements for an artificial intelligence management system, for organisations that develop, provide or use AI.',
  'iso-50001': 'ISO 50001 specifies requirements for an energy management system to improve energy performance, efficiency and use.',
  'iso-37001': 'ISO 37001 specifies requirements for an anti-bribery management system to help an organisation prevent, detect and respond to bribery.',
  'iso-22301': 'ISO 22301 specifies requirements for a business continuity management system, to prepare for, respond to and recover from disruptive incidents.',
  'iso-13485': 'ISO 13485 specifies quality management system requirements for organisations involved in the lifecycle of medical devices.',
};
const PROVIDES = sec('What Certify.cx™ provides', UL(['A free gap analysis to see where you stand', 'One all-inclusive package per standard, paid once', 'A dashboard to follow your application from start to finish', 'Certificates and renewal reminders', 'Independent audits by accredited certification bodies']));
const WHAT_CERT = sec('What certification involves', UL(['A documentation review followed by an on-site or remote implementation audit, carried out by an independent certification body.', 'A certificate that is typically valid for three years, with surveillance audits in between and a recertification audit at the end of the cycle.', 'Most ISO management system standards share the same high-level structure, so several standards can be combined into one management system.']));
const NETWORK = sec('The Certify.cx™ partner network', P('Certify.cx™ works with auditors, certification bodies, consultancies, referral partners and contractors. Pick the role that fits you:'), UL(['Auditors: /register/auditor', 'Certification bodies: /register/certification-body', 'Consultancies: /register/consultancy', 'Referral partners: /register/referral']));
// Plain-text body of a legal page that is written as simple JSX (headings, paragraphs, lists).
function legalSections(file) {
  const src = readFileSync(join(root, file), 'utf8');
  const main = src.slice(src.indexOf('<h1>'));
  const dec = (t) => t.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&apos;|&#39;/g, "'").replace(/\{' '\}/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const out = []; let cur = null;
  for (const m of main.matchAll(/<h2>([\s\S]*?)<\/h2>|<p[^>]*>([\s\S]*?)<\/p>|<li>([\s\S]*?)<\/li>/g)) {
    if (m[1] !== undefined) { cur = sec(dec(m[1])); out.push(cur); }
    else { if (!cur) { cur = sec(''); out.push(cur); } const t = dec(m[2] ?? m[3]); if (!t || /[{}]/.test(t)) continue; if (m[3] !== undefined) { const last = cur.blocks[cur.blocks.length - 1]; if (last?.ul) last.ul.push(t); else cur.blocks.push(UL([t])); } else cur.blocks.push(P(t)); }
  }
  return out;
}
const add = (path, title, description, h1, sections = [], lead = '') => pages.push({ path, title: fitTitle(brand(title)), description: fitDescription(description), h1: brand(h1), lead: brand(lead), sections });

// Home
add('/', 'Certify.cx™ — Global Compliance Marketplace',
  'Certify.cx™ is the Global Compliance Marketplace: connect with accredited certification bodies, start with a free ISO gap analysis and get certified, anytime, anywhere.',
  'Global Compliance Marketplace',
  [
    sec('One platform for compliance', P(en.landing.heroTagline + '.')),
    HOW, WHY,
    sec('Standards and audits', P('Certify.cx™ supports 12 ISO standards (ISO 9001, ISO 14001, ISO 45001, ISO 22000, ISO 21001, ISO/IEC 27001, ISO/IEC 27701, ISO/IEC 42001, ISO 50001, ISO 37001, ISO 22301 and ISO 13485) and 8 compliance audit engagements: SOC, GDPR, PCI DSS, CCPA and CPRA, HITRUST, HIPAA and HITECH, GMP, and CE marking.')),
    sec('Start here', UL(['Free ISO readiness gap analysis: /gap-analysis', 'ISO certification: /iso-certification', 'Compliance audits: /certifications', 'Quality management system (QMS): /qms', 'ERP: /erp'])),
  ], en.landing.heroSubtitle);

// ISO hub + four flagship standards
add(ISO_HUB_PATH, 'ISO Certification: ISO 9001, 14001, 45001 and 27001 | Certify.cx™',
  'Choose the right ISO certification for your business: ISO 9001 quality, ISO 14001 environment, ISO 45001 health and safety, ISO/IEC 27001 information security. Free gap analysis and expert guidance from Certify.cx™.',
  'ISO Certification', [
    sec('Choose your standard', UL(ISO_LANDING_LIST.map((o) => `${o.display} ${o.name}: ${o.path}`))),
    HOW,
    sec('The four flagship standards', ...ISO_LANDING_LIST.flatMap((o) => [{ h3: `${o.display} ${o.name}` }, P(o.lead)])),
    sec('More standards', UL(ISO_CATALOG_LIST.filter((x) => !ISO_LANDINGS[x.slug]).map((x) => `${x.fullCode}: /iso/${x.slug}`))),
  ], 'Choose the right ISO certification for your business and prepare with trusted providers on Certify.cx™. Start with a free gap analysis, get expert guidance, then complete an independent audit by an accredited certification body. Compare the four flagship standards below, or browse all twelve.');
for (const d of Object.values(ISO_LANDINGS)) {
  add(d.path, d.title, d.description, `${d.display} ${d.name}`.replace(/\s+/g, ' ').trim(), [
    sec(d.benefitsTitle || `Why ${d.display} certification?`, UL(d.benefits.map(([t, x]) => `${t}: ${x}`))),
    sec(d.requirementsTitle || `What ${d.display} asks of your organisation`, UL(d.requirements.map(([t, x]) => `${t}: ${x}`))),
    sec('Who it is for', P(d.forWho)),
    sec('Frequently asked questions', ...d.faqs.flatMap(([q, a]) => [{ h3: q }, P(a)])),
  ], `${d.lead} ${d.intro}`);
}

// Other ISO standards
for (const s of ISO_CATALOG_LIST) {
  if (ISO_LANDINGS[s.slug]) { /* flagship pages exist, but /iso/:slug is its own URL */ }
  const name = en.iso[`${s.titleKey.split('.')[1]}`] ?? s.code;
  const desc = en.iso[`${s.descKey.split('.')[1]}`] ?? '';
  add(`/iso/${s.slug}`, isoTitle(s.slug, s.fullCode, name), `${desc} Get ${s.fullCode} certification support through trusted providers on Certify.cx™.`, `${s.fullCode} ${name}`, [
    sec('About this standard', P(SCOPE[s.slug] || desc), P(desc)),
    HOW, WHAT_CERT, PROVIDES,
    sec('Related standards', UL(ISO_CATALOG_LIST.filter((x) => x.slug !== s.slug).map((x) => `${x.fullCode}: /iso/${x.slug}`))),
    sec('Next steps', UL(['Free ISO readiness gap analysis: /gap-analysis', 'All ISO certifications: /iso-certification', 'Register your company: /signup'])),
  ], desc);
}

// Compliance audits
for (const c of COMPLIANCE_SERVICE_LIST) {
  const key = c.titleKey.split('.')[1]; const dkey = c.descKey.split('.')[1];
  const name = en.compliance[key]; const desc = en.compliance[dkey];
  add(`/compliance/${c.slug}`, `${name} | Certify.cx™ Compliance Audits`, `${desc}`.slice(0, 200), name, [
    sec('About this engagement', P(desc), P(`Framework owner: ${c.regulator}.`)),
    sec("What's included", UL([1, 2, 3, 4, 5].map((i) => en.compliance[`included${i}`]))),
    sec('How it works', UL([1, 2, 3, 4].map((i) => en.compliance[`step${i}`]))),
    sec('Pricing', P(en.compliance.priceNote)), PROVIDES,
    sec('Other compliance audits', UL(COMPLIANCE_SERVICE_LIST.filter((x) => x.slug !== c.slug).map((x) => `${en.compliance[x.titleKey.split('.')[1]]}: /compliance/${x.slug}`))),
    sec('Explore more', UL(['All certifications and audits: /certifications', 'Free ISO readiness gap analysis: /gap-analysis'])),
  ], desc);
}

// Certifications, gap analysis, MICRO
add('/certifications', 'Certifications and Compliance Audits | Certify.cx™', 'Browse ISO certifications and compliance audits (SOC, GDPR, PCI DSS, HIPAA, HITRUST and more) available through Certify.cx™.', 'Certifications', [
  sec('ISO standards', ...ISO_CATALOG_LIST.flatMap((s) => [{ h3: `${s.fullCode} ${en.iso[s.titleKey.split('.')[1]]}` }, P(SCOPE[s.slug]), UL([`Details: /iso/${s.slug}`])])),
  sec('Compliance audits', ...COMPLIANCE_SERVICE_LIST.flatMap((c) => [{ h3: en.compliance[c.titleKey.split('.')[1]] }, P(en.compliance[c.descKey.split('.')[1]]), UL([`Details: /compliance/${c.slug}`])])),
], en.certifications.subtitle);
add('/gap-analysis', 'Free ISO Readiness Gap Analysis | Certify.cx™', 'Answer a few quick questions to see how ready your organisation is for ISO certification. Free gap analysis from Certify.cx™.', 'Free ISO Readiness Gap Analysis', [
  sec('How it works', P(en.gapAnalysis.subtitle), P('Your result shows where your management system stands today, so you can plan the work before the certification audit.')),
  sec('The questions', P('The public gap analysis is a short check against ISO 9001. It asks five questions, for example:'), UL([1, 2, 3, 4, 5].map((i) => en.gapAnalysis[`q${i}`]).filter(Boolean))),
  HOW,
  sec('Next steps', UL(['Choose an ISO standard: /iso-certification', 'Quality management system software: /qms'])),
], `${en.gapAnalysis.subtitle} Your result shows where your management system stands today, so you can plan the work before the certification audit. The public check takes about a minute and needs no signup.`);
add('/micro/budget', 'Certify.cx™ MICRO Offer | Certify.cx™', 'The Certify.cx™ MICRO launch offer has ended. Explore ISO certification and compliance solutions on Certify.cx™.', 'The MICRO offer has ended', [
  sec('What happened', P('The MICRO launch offer offered ISO 9001 certification at a special price for companies with 1 to 9 employees. It ran until 21 December 2026 and has now ended.')),
  HOW, PROVIDES,
  sec('Standards we support', P('Certify.cx™ supports ISO 9001, ISO 14001, ISO 45001, ISO 22000, ISO 21001, ISO/IEC 27001, ISO/IEC 27701, ISO/IEC 42001, ISO 50001, ISO 37001, ISO 22301 and ISO 13485.')),
  sec('What next', UL(['ISO certification: /iso-certification', 'Free gap analysis: /gap-analysis'])),
], 'Thank you for your interest. This launch offer is no longer available.');

// QMS and ERP
for (const m of Object.values(LANDINGS)) {
  add(m.path, `${m.badge} | Certify.cx™`, m.lead.slice(0, 200), m.title, [
    sec(m.featuresTitle || 'Features', UL(m.features.map((f) => `${f.title}: ${f.text}`))),
    sec(m.stepsTitle || 'How it works', UL(m.steps.map(([t, x]) => `${t}: ${x}`))),
    ...(m.note ? [sec('Good to know', P(m.note))] : []),
  ], m.lead);
}

// Blog
add('/blog', 'Certify.cx™ Blog: ISO Certification Guides', 'Practical guides to ISO certification: costs, requirements, steps and timelines, written by the Certify.cx™ Editorial Team.', 'Certify.cx™ Blog', [
  sec('Articles', ...POSTS.flatMap((p) => [{ h3: p.title }, P(p.excerpt), UL([`Read the guide: /blog/${p.slug}`])])),
], 'Practical guides to ISO certification from the Certify.cx™ Editorial Team.');
add('/blog/categories', 'Blog Categories: ISO Certification Guides | Certify.cx™', 'Browse Certify.cx™ blog articles by category: ISO 9001, ISO 14001, ISO 27001 and certification guidance.', 'Blog Categories', [
  sec('Categories', UL(Object.values(CATEGORIES).map((c) => (typeof c === 'string' ? c : c.label || c.name || c.title)).filter(Boolean))),
  sec('Articles', ...POSTS.flatMap((p) => [{ h3: p.title }, P(p.excerpt), UL([`Read the guide: /blog/${p.slug}`])])),
]);
for (const p of POSTS) {
  const body = p.body.flatMap((b) => {
    if (b.t === 'p' || b.t === 'note') return [P(b.x)];
    if (b.t === 'h2') return [{ h: b.x, split: true }];
    if (b.t === 'h3') return [{ h3: b.x }];
    if (b.t === 'ul') return [UL(b.items)];
    return [];
  });
  const sections = []; let cur = sec('Key facts', UL(p.keyFacts || []));
  sections.push(cur);
  for (const b of body) { if (b.split) { cur = sec(b.h); sections.push(cur); } else cur.blocks.push(b); }
  if (p.faq?.length) sections.push(sec('Frequently asked questions', ...p.faq.flatMap((f) => (Array.isArray(f) ? [{ h3: f[0] }, P(f[1])] : [{ h3: f.q }, P(f.a)]))));
  add(`/blog/${p.slug}`, blogTitle(p), p.excerpt, p.title, sections, p.excerpt);
}

// Register, account and legal pages
const reg = { auditor: 'auditor', 'certification-body': 'certificationBody', consultancy: 'consultancy', referral: 'referral' };
for (const [slug, key] of Object.entries(reg)) {
  const s = en.stakeholder[key];
  add(`/register/${slug}`, `Join as ${s.singular} | Certify.cx™ Partner Network`, s.desc, `Register as ${s.singular}`, [sec('Benefits', UL(s.benefits || [])), sec('Rules and requirements', UL(s.rules || [])), NETWORK, sec('About Certify.cx™', P(en.landing.heroSubtitle), P('Audits and certification decisions are made independently by accredited providers.')), sec('Next steps', UL(['Create your account: /signup', 'Sign in: /login']))], s.desc);
}
add('/login', 'Sign in to Your Account | Certify.cx™', 'Sign in to your Certify.cx™ account to manage certifications, audits and compliance work.', 'Sign in to Certify.cx™', [sec('With your account you can', UL(['Follow your certification application from start to finish', 'Upload documents and track audit progress', 'Download certificates and get renewal reminders', 'Message your auditor or certification body'])), sec('About Certify.cx™', P(en.landing.heroSubtitle)), sec('Need help?', P('Write to support@certify.cx and the Certify.cx™ team will help you get into your account.')), sec('New here?', UL(['Create your account: /signup', 'Free ISO readiness gap analysis: /gap-analysis']))], 'Access your Certify.cx™ dashboard.');
add('/signup', 'Create your account | Certify.cx™', 'Create a Certify.cx™ account to start a free ISO gap analysis and connect with trusted certification providers.', 'Create your Certify.cx™ account', [HOW, WHY, sec('Already registered?', UL(['Sign in: /login'])), sec('Not sure which standard?', UL(['Free ISO readiness gap analysis: /gap-analysis', 'Compare ISO standards: /iso-certification']))], 'Start your compliance journey with Certify.cx™.');
add('/privacy', 'Privacy Policy: How We Protect Your Data | Certify.cx™', 'How Certify.cx™ collects, uses, shares and protects personal information, and the rights you have over your data.', 'Privacy Policy', legalSections('src/pages/legal/PrivacyPolicy.jsx'), 'How Certify.cx™ collects, uses and protects personal information.');
add('/terms', 'Terms of Service for Using Certify.cx™', 'The terms that apply when you use the Certify.cx™ platform and its certification management services.', 'Terms of Service', legalSections('src/pages/legal/TermsOfService.jsx'), 'The terms that apply when you use Certify.cx™.');

// ---------- write files ----------
const template = readFileSync(join(dist, 'index.html'), 'utf8');
const assets = readdirSync(join(dist, 'assets'));
const NAV = [['/', 'Home'], ['/iso-certification', 'ISO certification'], ['/iso-9001-certification', 'ISO 9001'], ['/iso-14001-certification', 'ISO 14001'], ['/iso-45001-certification', 'ISO 45001'], ['/iso-27001-certification', 'ISO 27001'], ['/certifications', 'All certifications'], ['/gap-analysis', 'Free gap analysis'], ['/qms', 'QMS'], ['/erp', 'ERP'], ['/blog', 'Blog'], ['/blog/categories', 'Blog categories'], ['/register/auditor', 'Join as auditor'], ['/register/certification-body', 'Join as certification body'], ['/register/consultancy', 'Join as consultancy'], ['/register/referral', 'Become a referral partner'], ['/micro/budget', 'MICRO offer'], ['/login', 'Sign in'], ['/signup', 'Create account'], ['/privacy', 'Privacy'], ['/terms', 'Terms']];
const linkify = (t) => esc(t).replace(/(?:^|[:\s])(\/[a-z0-9][a-z0-9\-/]*)(?=\s*$|[.,)])/gi, (m, p) => m.replace(p, `<a href="${p}">${p}</a>`));
const block = (b) => b.p ? `<p>${esc(b.p)}</p>` : b.h3 ? `<h3>${esc(b.h3)}</h3>` : b.ul ? `<ul>${b.ul.map((i) => { const m = String(i).match(/^(.*?):?\s*(\/[a-z0-9][a-z0-9\-/]*)$/i); return m ? `<li><a href="${m[2]}">${esc(m[1] || m[2])}</a></li>` : `<li>${esc(i)}</li>`; }).join('')}</ul>` : '';
function body(pg) {
  return `<div id="seo-static"><style>#seo-static{max-width:860px;margin:0 auto;padding:28px 20px 48px;font:16px/1.65 Inter,system-ui,-apple-system,Segoe UI,sans-serif;color:#111;background:#fff}#seo-static a{color:#0e9f6e}#seo-static h1{font-size:2rem;line-height:1.2;margin:.6em 0 .4em}#seo-static h2{font-size:1.3rem;margin:1.6em 0 .4em}#seo-static h3{font-size:1.05rem;margin:1.2em 0 .3em}#seo-static nav a{margin-right:14px;white-space:nowrap}@media(prefers-color-scheme:dark){#seo-static{background:#171717;color:#f3f3f3}}</style>` +
    `<header><a href="/"><strong>Certify.cx™</strong></a></header><main><h1>${esc(pg.h1)}</h1>${pg.lead ? `<p>${esc(pg.lead)}</p>` : ''}` +
    (pg.path === '/' && assets.find((f) => /^home-sara-.*\.webp$/.test(f)) ? `<img src="/assets/${assets.find((f) => /^home-sara-.*\.webp$/.test(f))}" alt="Sara, your AI compliance assistant" width="630" height="776" fetchpriority="high" style="display:block;width:100%;max-width:320px;height:auto;margin:16px auto">` : '') +
    pg.sections.map((s) => `<section>${s.h ? `<h2>${esc(s.h)}</h2>` : ''}${s.blocks.map(block).join('')}</section>`).join('') +
    `</main><nav aria-label="Explore Certify.cx™"><h2>Explore Certify.cx™</h2><p>${NAV.map(([h, l]) => `<a href="${h}">${l}</a>`).join(' ')}</p></nav></div>`;
}
function render(pg) {
  const url = SITE + (pg.path === '/' ? '/' : pg.path);
  let h = template;
  const set = (re, val) => { if (!re.test(h)) throw new Error(`template is missing ${re} for ${pg.path}`); h = h.replace(re, () => val); };
  set(/<title>[\s\S]*?<\/title>/, `<title>${esc(pg.title)}</title>`);
  set(/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${esc(pg.description)}" />`);
  set(/<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${esc(pg.title)}" />`);
  set(/<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${esc(pg.description)}" />`);
  set(/<meta property="og:url" content="[^"]*"\s*\/?>/, `<meta property="og:url" content="${url}" />`);
  set(/<meta name="twitter:title" content="[^"]*"\s*\/?>/, `<meta name="twitter:title" content="${esc(pg.title)}" />`);
  set(/<meta name="twitter:description" content="[^"]*"\s*\/?>/, `<meta name="twitter:description" content="${esc(pg.description)}" />`);
  set(/<\/title>/, `</title>\n    <link rel="canonical" href="${url}" />`);
  if (pg.path === '/') {
    // Home: start downloading the hero picture and the home page code right away, instead of after the app has started.
    const hero = assets.find((f) => /^home-sara-.*\.webp$/.test(f));
    const chunk = assets.find((f) => /^LandingPage-.*\.js$/.test(f));
    const hints = [hero && `<link rel="preload" as="image" href="/assets/${hero}" type="image/webp" fetchpriority="high" />`, chunk && `<link rel="modulepreload" crossorigin href="/assets/${chunk}" />`].filter(Boolean).join('\n    ');
    if (hints) set(/<\/title>/, `</title>\n    ${hints}`);
  }
  set(/<div id="root"><\/div>/, `<div id="root">${body(pg)}</div>`);
  return h;
}

const titles = new Map(); let n = 0;
for (const pg of pages) { if (pg.title.length < 30 || pg.title.length > 60) throw new Error(`Title length ${pg.title.length} (needs 30 to 60): ${pg.path} ${pg.title}`); if (pg.description.length < 70 || pg.description.length > 160) throw new Error(`Description length ${pg.description.length} (needs 70 to 160): ${pg.path}`); }
for (const pg of pages) {
  if (titles.has(pg.title)) throw new Error(`Duplicate title: ${pg.title} (${pg.path} and ${titles.get(pg.title)})`);
  titles.set(pg.title, pg.path);
  const out = pg.path === '/' ? join(dist, 'index.html') : join(dist, pg.path, 'index.html');
  if (pg.path !== '/') mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, render(pg)); n++;
}
console.log(`prerender-seo: wrote ${n} pages with unique titles, canonicals and H1.`);
