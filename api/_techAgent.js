// Technical agent: checks the site around the clock, keeps an error log, and explains new errors in
// plain words. It never edits code or deploys anything: a person applies the suggested fix.
import { createHash } from 'node:crypto';
import { getAdmin, verifyAdmin } from './_verifyAdmin.js';
import { notifyAdmins } from './_notifyAdmins.js';
import { APP_URL } from './_appUrl.js';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
const HOUR = 60 * 60 * 1000;
const FLOOD_LIMIT = 300; // new kinds of error per hour, so a bug or an attacker cannot fill the table

const cut = (v, n) => String(v ?? '').slice(0, n);

// A report from a browser. The address loses its query and fragment (they can hold tokens), and
// nothing about the person is stored.
export function normalizeReport(body = {}) {
  const message = cut(body.message, 300).trim();
  if (!message) return null;
  let url = '';
  try { const u = new URL(String(body.url || ''), APP_URL); url = u.origin + u.pathname; } catch { url = ''; }
  const details = cut(body.stack, 2000) || null;
  const level = ['warning', 'error', 'critical'].includes(body.level) ? body.level : 'error';
  const path = url.replace(/^https?:\/\/[^/]+/, '');
  const fingerprint = createHash('sha1').update(`browser|${message.slice(0, 160)}|${path}`).digest('hex');
  return { source: 'browser', level, message, details, url, fingerprint };
}

// One row per kind of error; a repeat only raises the count (and reopens a resolved one).
export async function recordError(db, entry, now = new Date()) {
  const { data: found } = await db.from('error_logs').select('id, occurrences, status').eq('fingerprint', entry.fingerprint).maybeSingle();
  if (found) {
    await db.from('error_logs').update({
      occurrences: found.occurrences + 1, last_seen: now.toISOString(), status: 'open',
      ...(entry.details ? { details: entry.details } : {}),
    }).eq('id', found.id);
    return { id: found.id, isNew: found.status === 'resolved' };
  }
  const { count } = await db.from('error_logs').select('id', { count: 'exact', head: true }).gte('first_seen', new Date(now - HOUR).toISOString());
  if ((count || 0) >= FLOOD_LIMIT) return { id: null, isNew: false, dropped: true };
  const { data, error } = await db.from('error_logs').insert({ ...entry, first_seen: now.toISOString(), last_seen: now.toISOString() }).select('id').maybeSingle();
  if (error && error.code !== '23505') throw new Error(error.message);
  return { id: data?.id || null, isNew: true };
}

const targets = () => {
  const host = new URL(APP_URL).host.replace(/^www\./, '');
  return [
    { name: 'Website (certify.cx)', url: `https://${host}/`, accept: (s) => s < 400 },
    { name: 'Website (www.certify.cx)', url: `https://www.${host}/`, accept: (s) => s < 400 },
    { name: 'Country page (/india)', url: `https://${host}/india`, accept: (s) => s < 400 },
    // A 4xx here is a normal "bad request"; a 5xx or no answer means the server functions are broken.
    { name: 'Server functions (/api)', url: `https://${host}/api/user`, accept: (s) => s < 500 },
    ...(process.env.VITE_SUPABASE_URL ? [{
      name: 'Database (Supabase)', url: `${process.env.VITE_SUPABASE_URL}/auth/v1/health`,
      headers: { apikey: process.env.VITE_SUPABASE_ANON_KEY || '' }, accept: (s) => s < 400,
    }] : []),
  ];
};

async function probe(t, fetchImpl) {
  const started = Date.now();
  try {
    const res = await fetchImpl(t.url, { redirect: 'follow', headers: t.headers, signal: AbortSignal.timeout(15000) });
    const status = res.status;
    return { ok: t.accept(status), status, ms: Date.now() - started, detail: t.accept(status) ? null : `HTTP ${status}` };
  } catch (e) {
    const detail = e?.name === 'TimeoutError' ? 'No answer in 15 seconds' : (e?.cause?.code || e?.message);
    return { ok: false, status: null, ms: Date.now() - started, detail: cut(detail, 160) };
  }
}

// A failed address is tried once more before it counts, so one lost packet is not an outage.
export async function runHealthChecks(db, { fetchImpl = fetch, notify = notifyAdmins, now = new Date(), pause = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const results = [];
  for (const t of targets()) {
    let r = await probe(t, fetchImpl);
    if (!r.ok) { await pause(4000); r = await probe(t, fetchImpl); }
    results.push({ target: t.name, ...r });
  }
  await db.from('health_checks').insert(results.map((r) => ({ target: r.target, ok: r.ok, status_code: r.status, ms: r.ms, detail: r.detail })));
  // Thirty days of checks are enough.
  await db.from('health_checks').delete().lt('created_at', new Date(now - 30 * 24 * HOUR).toISOString());

  const down = results.filter((r) => !r.ok);
  for (const r of down) {
    const entry = {
      source: 'health', level: 'critical', message: `${r.target} is not reachable`,
      details: r.detail, url: null,
      fingerprint: createHash('sha1').update(`health|${r.target}`).digest('hex'),
    };
    await recordError(db, entry, now);
    const { data: row } = await db.from('error_logs').select('id, last_alerted_at').eq('fingerprint', entry.fingerprint).maybeSingle();
    if (row && (!row.last_alerted_at || now - new Date(row.last_alerted_at) > HOUR)) {
      await notify(db, {
        title: `Website problem: ${r.target}`, region: 'super-admin-only',
        message: `${r.target} did not answer correctly (${r.detail || 'no detail'}). See the Error Log page.`,
      });
      await db.from('error_logs').update({ last_alerted_at: now.toISOString() }).eq('id', row.id);
    }
  }
  // An address that works again closes its own "not reachable" entry.
  for (const r of results.filter((x) => x.ok)) {
    await db.from('error_logs').update({ status: 'resolved' })
      .eq('fingerprint', createHash('sha1').update(`health|${r.target}`).digest('hex')).eq('status', 'open');
  }
  return { checked: results.length, down: down.length, results };
}

export async function writeDiagnosis(prompt) {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'your_gemini_api_key_here') throw new Error('Gemini API key is not configured');
  const res = await fetch(`${GEMINI_URL}?key=${key}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: 'You are the technical agent of Certify.cx, a React and Supabase website on Vercel. Explain an error to a non-technical manager in at most 60 words: the likely cause, then the fix a developer should try. Do not invent facts. Plain English.' }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 1024 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini request failed (${res.status})`);
  return cut((await res.json())?.candidates?.[0]?.content?.parts?.[0]?.text, 700).trim();
}

// Explains up to five new errors per run. A failure here never stops the checks.
export async function diagnoseNewErrors(db, { write = writeDiagnosis } = {}) {
  const { data } = await db.from('error_logs').select('id, source, message, details, url').is('diagnosis', null).eq('status', 'open').order('last_seen', { ascending: false }).limit(5);
  let done = 0;
  for (const e of data || []) {
    try {
      const text = await write(`Source: ${e.source}\nPage: ${e.url || 'n/a'}\nError: ${e.message}\nDetails: ${cut(e.details, 800) || 'none'}`);
      if (text) { await db.from('error_logs').update({ diagnosis: text }).eq('id', e.id); done += 1; }
    } catch (err) { console.error('[tech] diagnosis skipped', err?.message); break; }
  }
  return done;
}

export async function runTechAgent(db) {
  const health = await runHealthChecks(db);
  const explained = await diagnoseNewErrors(db);
  const summary = `${health.checked - health.down} of ${health.checked} checks passed, ${explained} error(s) explained.`;
  // Only a problem or a new explanation is written to the run list; every check is in health_checks.
  if (health.down > 0 || explained > 0) await db.from('agent_runs').insert({ agent: 'tech', trigger: 'schedule', ok: health.down === 0, summary });
  return { ...health, explained, summary };
}

// Scheduled: skipped when the Super Admin has switched the agent off. Never throws.
export async function runTechAgentIfEnabled() {
  try {
    const db = getAdmin();
    const { data } = await db.from('agent_settings').select('enabled').eq('agent', 'tech').maybeSingle();
    if (data && data.enabled === false) return null;
    return await runTechAgent(db);
  } catch (e) {
    console.error('[tech] scheduled run failed', e?.message);
    return null;
  }
}

// Called by the GitHub Actions workflow every 15 minutes, with the shared secret.
export async function handleHealthJob(req, res) {
  const secret = process.env.OUTREACH_CRON_SECRET;
  const auth = req.headers?.authorization || req.headers?.Authorization || '';
  if (!secret || auth !== `Bearer ${secret}`) return res.status(401).json({ error: 'Unauthorized' });
  const out = await runTechAgentIfEnabled();
  return res.status(200).json(out ? { ok: out.down === 0, checked: out.checked, down: out.down, explained: out.explained } : { ok: true, skipped: true });
}

// Actions: 'log-error' (public, from any browser, tightly limited) and 'tech-run' (Super Admin).
export async function handleTechAction(req, res) {
  const { action } = req.body || {};
  if (action === 'log-error') {
    const entry = normalizeReport(req.body);
    if (!entry) return res.status(400).json({ error: 'Nothing to log' });
    try { await recordError(getAdmin(), entry); } catch (e) { console.error('[tech] log-error failed', e?.message); }
    return res.status(204).end();
  }
  const auth = await verifyAdmin(req, { requireSuperAdmin: true });
  if (auth.error) return res.status(auth.status).json({ error: auth.error });
  if (action === 'tech-run') {
    const db = getAdmin();
    const out = await runHealthChecks(db);
    const explained = await diagnoseNewErrors(db);
    await db.from('agent_runs').insert({ agent: 'tech', trigger: 'manual', ok: out.down === 0, summary: `${out.checked - out.down} of ${out.checked} checks passed, ${explained} error(s) explained.` });
    return res.status(200).json({ checked: out.checked, down: out.down, explained });
  }
  return res.status(400).json({ error: 'Unknown action' });
}
