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

const { ISO_LANDINGS, ISO_LANDING_LIST, ISO_HUB_PATH } = await imp('src/content/isoLandings.js');
const { LANDINGS } = await imp('src/content/moduleLandings.js');
const { POSTS, CATEGORIES } = await imp('src/content/blog/posts.js');
const { ISO_CATALOG_LIST } = await imp('src/utils/isoCatalog.js');
const { COMPLIANCE_SERVICE_LIST } = await imp('src/utils/complianceServices.js');

const sec = (h, ...blocks) => ({ h, blocks });
const P = (x) => ({ p: x });
const UL = (items) => ({ ul: items });
const pages = [];
const add = (path, title, description, h1, sections = [], lead = '') => pages.push({ path, title: brand(title), description: brand(description), h1: brand(h1), lead: brand(lead), sections });

// Home
add('/', 'Certify.cx™ — Global Compliance Marketplace',
  'Certify.cx™ is the Global Compliance Marketplace: connect with accredited certification bodies, start with a free ISO gap analysis and get certified, anytime, anywhere.',
  'Global Compliance Marketplace',
  [
    sec('One platform for compliance', P(en.landing.heroTagline + '.')),
    sec('Start here', UL(['Free ISO readiness gap analysis: /gap-analysis', 'ISO certification: /iso-certification', 'Compliance audits: /certifications', 'Quality management system (QMS): /qms', 'ERP: /erp'])),
  ], en.landing.heroSubtitle);

// ISO hub + four flagship standards
add(ISO_HUB_PATH, 'ISO Certification: ISO 9001, 14001, 45001 and 27001 | Certify.cx™',
  'Choose the right ISO certification for your business: ISO 9001 quality, ISO 14001 environment, ISO 45001 health and safety, ISO/IEC 27001 information security. Free gap analysis and expert guidance from Certify.cx™.',
  'ISO Certification', [
    sec('Choose your standard', UL(ISO_LANDING_LIST.map((o) => `${o.display} ${o.name}: ${o.path}`))),
    sec('How it works', P('Start with a free gap analysis, prepare with expert guidance, and complete an independent audit by an accredited certification body.')),
  ], 'Choose the right ISO certification for your business and prepare with trusted providers on Certify.cx™.');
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
  add(`/iso/${s.slug}`, `${s.fullCode} ${name} Certification | Certify.cx™`, `${desc} Get ${s.fullCode} certification support through trusted providers on Certify.cx™.`, `${s.fullCode} ${name}`, [
    sec('About this standard', P(desc)),
    sec('Next steps', UL(['Free ISO readiness gap analysis: /gap-analysis', 'All ISO certifications: /iso-certification', 'Register your company: /signup'])),
  ], desc);
}

// Compliance audits
for (const c of COMPLIANCE_SERVICE_LIST) {
  const key = c.titleKey.split('.')[1]; const dkey = c.descKey.split('.')[1];
  const name = en.compliance[key]; const desc = en.compliance[dkey];
  add(`/compliance/${c.slug}`, `${name} | Certify.cx™ Compliance Audits`, `${desc}`.slice(0, 200), name, [
    sec('What you get', P(desc), P(`Regulator or framework owner: ${c.regulator}.`)),
    sec('Explore more', UL(['All certifications and audits: /certifications', 'Free ISO readiness gap analysis: /gap-analysis'])),
  ], desc);
}

// Certifications, gap analysis, MICRO
add('/certifications', 'Certifications and Compliance Audits | Certify.cx™', 'Browse ISO certifications and compliance audits (SOC, GDPR, PCI DSS, HIPAA, HITRUST and more) available through Certify.cx™.', 'Certifications', [
  sec('ISO standards', UL(ISO_CATALOG_LIST.map((s) => `${s.fullCode}: /iso/${s.slug}`))),
  sec('Compliance audits', UL(COMPLIANCE_SERVICE_LIST.map((c) => `${en.compliance[c.titleKey.split('.')[1]]}: /compliance/${c.slug}`))),
], en.certifications.subtitle);
add('/gap-analysis', 'Free ISO Readiness Gap Analysis | Certify.cx™', 'Answer a few quick questions to see how ready your organisation is for ISO certification. Free gap analysis from Certify.cx™.', 'Free ISO Readiness Gap Analysis', [
  sec('How it works', P(en.gapAnalysis.subtitle), P('Your result shows where your management system stands today, so you can plan the work before the certification audit.')),
  sec('Next steps', UL(['Choose an ISO standard: /iso-certification', 'Quality management system software: /qms'])),
], en.gapAnalysis.subtitle);
add('/micro/budget', 'Certify.cx™ MICRO Offer | Certify.cx™', 'The Certify.cx™ MICRO launch offer has ended. Explore ISO certification and compliance solutions on Certify.cx™.', 'The MICRO offer has ended', [
  sec('What next', UL(['ISO certification: /iso-certification', 'Free gap analysis: /gap-analysis'])),
], 'Thank you for your interest. This launch offer is no longer available.');

// QMS and ERP
for (const m of Object.values(LANDINGS)) {
  add(m.path, `${m.name}: ${m.title} | Certify.cx™`, m.lead.slice(0, 200), m.title, [
    sec(m.featuresTitle || 'Features', UL(m.features.map((f) => `${f.title}: ${f.text}`))),
    sec(m.stepsTitle || 'How it works', UL(m.steps.map(([t, x]) => `${t}: ${x}`))),
    ...(m.note ? [sec('Good to know', P(m.note))] : []),
  ], m.lead);
}

// Blog
add('/blog', 'Certify.cx™ Blog: ISO Certification Guides', 'Practical guides to ISO certification: costs, requirements, steps and timelines, written by the Certify.cx™ Editorial Team.', 'Certify.cx™ Blog', [
  sec('Articles', UL(POSTS.map((p) => `${p.title}: /blog/${p.slug}`))),
], 'Practical guides to ISO certification from the Certify.cx™ Editorial Team.');
add('/blog/categories', 'Blog Categories | Certify.cx™', 'Browse Certify.cx™ blog articles by category: ISO 9001, ISO 14001, ISO 27001 and certification guidance.', 'Blog Categories', [
  sec('Categories', UL(Object.values(CATEGORIES).map((c) => (typeof c === 'string' ? c : c.label || c.name || c.title)).filter(Boolean))),
  sec('Articles', UL(POSTS.map((p) => `${p.title}: /blog/${p.slug}`))),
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
  add(`/blog/${p.slug}`, `${p.title} | Certify.cx™`, p.excerpt, p.title, sections, p.excerpt);
}

// Register, account and legal pages
const reg = { auditor: 'auditor', 'certification-body': 'certificationBody', consultancy: 'consultancy', referral: 'referral' };
for (const [slug, key] of Object.entries(reg)) {
  const s = en.stakeholder[key];
  add(`/register/${slug}`, `Join as ${s.singular} | Certify.cx™`, s.desc, `Register as ${s.singular}`, [sec('Benefits', UL(s.benefits || []))], s.desc);
}
add('/login', 'Sign in | Certify.cx™', 'Sign in to your Certify.cx™ account to manage certifications, audits and compliance work.', 'Sign in to Certify.cx™', [], 'Access your Certify.cx™ dashboard.');
add('/signup', 'Create your account | Certify.cx™', 'Create a Certify.cx™ account to start a free ISO gap analysis and connect with trusted certification providers.', 'Create your Certify.cx™ account', [], 'Start your compliance journey with Certify.cx™.');
add('/privacy', 'Privacy Policy | Certify.cx™', 'How Certify.cx™ collects, uses and protects personal information.', 'Privacy Policy', [], 'How Certify.cx™ collects, uses and protects personal information.');
add('/terms', 'Terms of Service | Certify.cx™', 'The terms that apply when you use Certify.cx™.', 'Terms of Service', [], 'The terms that apply when you use Certify.cx™.');

// ---------- write files ----------
const template = readFileSync(join(dist, 'index.html'), 'utf8');
const assets = readdirSync(join(dist, 'assets'));
const NAV = [['/', 'Home'], ['/iso-certification', 'ISO certification'], ['/iso-9001-certification', 'ISO 9001'], ['/iso-14001-certification', 'ISO 14001'], ['/iso-45001-certification', 'ISO 45001'], ['/iso-27001-certification', 'ISO 27001'], ['/certifications', 'All certifications'], ['/gap-analysis', 'Free gap analysis'], ['/qms', 'QMS'], ['/erp', 'ERP'], ['/blog', 'Blog'], ['/privacy', 'Privacy'], ['/terms', 'Terms']];
const linkify = (t) => esc(t).replace(/(?:^|[:\s])(\/[a-z0-9][a-z0-9\-/]*)(?=\s*$|[.,)])/gi, (m, p) => m.replace(p, `<a href="${p}">${p}</a>`));
const block = (b) => b.p ? `<p>${esc(b.p)}</p>` : b.h3 ? `<h3>${esc(b.h3)}</h3>` : b.ul ? `<ul>${b.ul.map((i) => { const m = String(i).match(/^(.*?):?\s*(\/[a-z0-9][a-z0-9\-/]*)$/i); return m ? `<li><a href="${m[2]}">${esc(m[1] || m[2])}</a></li>` : `<li>${esc(i)}</li>`; }).join('')}</ul>` : '';
function body(pg) {
  return `<div id="seo-static"><style>#seo-static{max-width:860px;margin:0 auto;padding:28px 20px 48px;font:16px/1.65 Inter,system-ui,-apple-system,Segoe UI,sans-serif;color:#111;background:#fff}#seo-static a{color:#0e9f6e}#seo-static h1{font-size:2rem;line-height:1.2;margin:.6em 0 .4em}#seo-static h2{font-size:1.3rem;margin:1.6em 0 .4em}#seo-static h3{font-size:1.05rem;margin:1.2em 0 .3em}#seo-static nav a{margin-right:14px;white-space:nowrap}@media(prefers-color-scheme:dark){#seo-static{background:#171717;color:#f3f3f3}}</style>` +
    `<header><a href="/"><strong>Certify.cx™</strong></a></header><main><h1>${esc(pg.h1)}</h1>${pg.lead ? `<p>${esc(pg.lead)}</p>` : ''}` +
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
for (const pg of pages) {
  if (titles.has(pg.title)) throw new Error(`Duplicate title: ${pg.title} (${pg.path} and ${titles.get(pg.title)})`);
  titles.set(pg.title, pg.path);
  const out = pg.path === '/' ? join(dist, 'index.html') : join(dist, pg.path, 'index.html');
  if (pg.path !== '/') mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, render(pg)); n++;
}
console.log(`prerender-seo: wrote ${n} pages with unique titles, canonicals and H1.`);
