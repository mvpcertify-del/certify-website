// Lora (leads) and Monica (marketing content). Runs on the existing daily cron and from the
// "Run now" button. Nothing here emails a lead or publishes anything: Monica's drafts wait for
// the CEO, and posting is done by a person.
import { getAdmin, verifyAdmin } from './_verifyAdmin.js';
import { notifyAdmins } from './_notifyAdmins.js';
import { isDisposableEmail } from './_disposableEmail.js';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const BATCH = 100;

const clean = (v) => String(v || '').trim();
const goodEmail = (e) => EMAIL_RE.test(clean(e)) && !isDisposableEmail(clean(e));

async function must(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data || [];
}

// Lora: people who showed interest on Certify.cx but have not gone ahead become CRM leads.
export async function runLora(db) {
  const known = new Set((await must(db.from('crm_leads').select('email').limit(10000)))
    .map((l) => clean(l.email).toLowerCase()).filter(Boolean));
  const [clients, applications, offers] = await Promise.all([
    must(db.from('profiles').select('id, full_name, email, company_name, country').eq('role', 'client').order('created_at', { ascending: false }).limit(1000)),
    must(db.from('applications').select('client_id').limit(10000)),
    must(db.from('micro_offer_requests').select('contact_name, email, company_name, phone, standard, status').order('created_at', { ascending: false }).limit(500)),
  ]);
  const applied = new Set(applications.map((a) => a.client_id));
  const found = [
    ...offers.filter((o) => o.status !== 'declined').map((o) => ({
      name: clean(o.contact_name), company: o.company_name, email: o.email, phone: o.phone, standards: o.standard, source: 'lora: micro offer',
    })),
    ...clients.filter((c) => !applied.has(c.id)).map((c) => ({
      name: clean(c.full_name), company: c.company_name, email: c.email, country: c.country, source: 'lora: signed up, no application',
    })),
  ];

  let added = 0;
  for (const lead of found) {
    const email = clean(lead.email).toLowerCase();
    if (added >= BATCH || !goodEmail(email) || known.has(email)) continue;
    known.add(email);
    const { error } = await db.from('crm_leads').insert({ ...lead, name: lead.name || clean(lead.company) || email, email });
    if (!error) added += 1;
    else if (error.code !== '23505') throw new Error(error.message);
  }

  const waiting = await must(db.from('crm_leads').select('id, email, status').is('shared_with_monica_at', null).limit(1000));
  const ids = waiting.filter((l) => goodEmail(l.email) && !['unqualified', 'converted'].includes(l.status)).slice(0, BATCH).map((l) => l.id);
  if (ids.length) await must(db.from('crm_leads').update({ shared_with_monica_at: new Date().toISOString() }).in('id', ids));
  return `${added} new lead(s) added, ${ids.length} shared with Monica.`;
}

const RULES = `You write marketing drafts for Certify.cx™, a Global Compliance Marketplace for ISO certification and compliance audits.
Rules: plain professional English. No invented statistics, client names, prices, discounts, guarantees or accreditation claims.
No promise that certification is certain. Write the product name as Certify.cx™.
Answer as JSON: {"title": "...", "body": "..."}. Body under 130 words.`;

export async function writeWithGemini(prompt) {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'your_gemini_api_key_here') throw new Error('Gemini API key is not configured');
  const res = await fetch(`${GEMINI_URL}?key=${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: RULES }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.8, maxOutputTokens: 2048, responseMimeType: 'application/json' },
    }),
  });
  if (!res.ok) throw new Error(`Gemini request failed (${res.status})`);
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

function parseDraft(text) {
  const draft = JSON.parse(text);
  const title = clean(draft.title).slice(0, 160);
  const body = clean(draft.body).slice(0, 3000);
  if (!title || !body) throw new Error('The AI returned an empty draft');
  return { title, body };
}

// Only totals go to the AI, never names or addresses.
const top = (rows, key) => {
  const counts = {};
  rows.forEach((r) => { const v = clean(r[key]).slice(0, 40); if (v) counts[v] = (counts[v] || 0) + 1; });
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 3).join(', ');
};

export async function runMonica(db, { write = writeWithGemini, notify = notifyAdmins, now = new Date() } = {}) {
  const items = await must(db.from('agent_content').select('id, title, body, channel, status, ceo_feedback, created_at, shared_with_sara_at').order('created_at', { ascending: false }).limit(200));
  let redone = 0;
  for (const item of items.filter((i) => i.status === 'changes_requested').slice(0, 3)) {
    const draft = parseDraft(await write(
      `Rewrite this ${item.channel} draft following the CEO feedback.\nTitle: ${item.title}\nText: ${item.body}\nCEO feedback: ${item.ceo_feedback || ''}`));
    await must(db.from('agent_content').update({ ...draft, status: 'pending_ceo' }).eq('id', item.id));
    redone += 1;
  }

  // One new draft a day, and none while something is still waiting for the CEO.
  let written = 0;
  const waiting = items.some((i) => i.status === 'pending_ceo' || i.status === 'changes_requested');
  const recent = items.some((i) => now - new Date(i.created_at) < 20 * 60 * 60 * 1000);
  if (!waiting && !recent) {
    const leads = await must(db.from('crm_leads').select('country, standards').not('shared_with_monica_at', 'is', null).limit(500));
    const channel = items[0]?.channel === 'linkedin' ? 'facebook' : 'linkedin';
    const draft = parseDraft(await write(
      `Write one ${channel} post for companies that may need ISO certification.\nMain countries of current leads: ${top(leads, 'country') || 'not known'}.\nStandards asked about: ${top(leads, 'standards') || 'ISO 9001'}.\nDo not repeat these earlier titles: ${items.slice(0, 10).map((i) => i.title).join(' | ') || 'none'}.`));
    await must(db.from('agent_content').insert({ ...draft, channel, status: 'pending_ceo' }));
    written = 1;
  }

  const hand = items.filter((i) => i.status === 'posted' && !i.shared_with_sara_at).map((i) => i.id);
  if (hand.length) await must(db.from('agent_content').update({ shared_with_sara_at: now.toISOString() }).in('id', hand));

  if (written + redone > 0) {
    await notify(db, {
      title: 'Monica: content is waiting for your approval',
      message: `${written + redone} draft(s) are ready on the Monica page.`,
      region: 'super-admin-only',
    });
  }
  return `${written} new draft(s), ${redone} rewritten after feedback, ${hand.length} handed to Sara.`;
}

const RUNNERS = { lora: runLora, monica: runMonica };

async function runOne(db, agent, trigger) {
  let ok = true;
  let summary;
  try {
    summary = await RUNNERS[agent](db);
  } catch (e) {
    ok = false;
    summary = String(e?.message || e).slice(0, 300);
    console.error(`[agents] ${agent} failed`, summary);
  }
  await db.from('agent_runs').insert({ agent, trigger, ok, summary });
  return { agent, ok, summary };
}

// Daily cron: only agents that are switched on. Never throws, so the other jobs still run.
export async function runAgentsIfEnabled() {
  try {
    const db = getAdmin();
    const on = await must(db.from('agent_settings').select('agent').eq('enabled', true));
    const out = [];
    for (const agent of ['lora', 'monica']) {
      if (on.some((s) => s.agent === agent)) out.push(await runOne(db, agent, 'schedule'));
    }
    return out;
  } catch (e) {
    console.error('[agents] scheduled run skipped', e?.message);
    return [];
  }
}

export async function handleAgentAction(req, res) {
  const auth = await verifyAdmin(req, { requireSuperAdmin: true });
  if (auth.error) return res.status(auth.status).json({ error: auth.error });
  const { agent } = req.body || {};
  if (req.body?.action !== 'agent-run' || !Object.hasOwn(RUNNERS, agent)) {
    return res.status(400).json({ error: 'Unknown agent action' });
  }
  const result = await runOne(getAdmin(), agent, 'manual');
  return res.status(result.ok ? 200 : 500).json(result.ok ? result : { error: result.summary });
}
