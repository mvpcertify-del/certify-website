// Lifecycle email + in-app notification dispatcher.
//
// Fired from the frontend at key milestones (payment confirmed, application
// received, audit scheduled, audit completed). The recipient is ALWAYS derived
// server-side from the application's client_id — the request body only carries
// the applicationId and the event name, never an email address, so a caller
// cannot redirect a notification to an arbitrary inbox.
//
// Auth model:
//   - client events  (payment_confirmed, application_received): the caller must
//     be the application's own client, or a staff member.
//   - staff events   (audit_scheduled, audit_completed, certificate_issued):
//     the caller must be staff (admin / auditor / certification body).
//
// Email failures are reported but the in-app notification is still attempted,
// so the customer sees the update in-app even if email delivery hiccups.

import { createClient } from '@supabase/supabase-js';
import { sendViaResend } from './_resendClient.js';
import { sendWhatsApp } from './_notifyWhatsApp.js';
import { notifyAdmins } from './_notifyAdmins.js';
import {
  paymentConfirmationEmail,
  applicationReceivedEmail,
  auditScheduledEmail,
  auditCompletedEmail,
  certificateIssuedEmail,
  renewalReminderEmail,
} from './_emailTemplates.js';
import { APP_URL } from './_appUrl.js';
import { draftWeeklyInvestorCampaign } from './_investorCampaigns.js';
import { applyContractorTaskDecision } from './_contractorTaskScoring.js';
import { handleOdooAdminAction, runOdooSyncIfEnabled } from './_odooAdmin.js';
import { runNotificationEngine } from './_notifyEngine.js';
import { handleNotifyAdminAction } from './_notifyAdmin.js';
import { handleOutreachAction } from './_outreachAdmin.js';
import { handleMicroOfferAction } from './_microOffer.js';
import { handleAgentAction, runAgentsIfEnabled } from './_agents.js';
import { handleTechAction, handleHealthJob, runTechAgentIfEnabled } from './_techAgent.js';
import { handleCoaAction } from './_financeCoa.js';
import { handleGlAction } from './_financeGl.js';
import { handleQmsAction } from './_qms.js';
import { runOutreachSend, runOutreachReplies, unsubscribeByToken, CAMPAIGN_PACE } from './_outreachEngine.js';
import { createMailer } from './_outreachMail.js';

const supabaseAdmin = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
);

// Was APP_PUBLIC_URL — an unset value built a relative "/dashboard" href (dead
// inside a mail client) and the value that WAS set pointed at a host with no
// valid certificate. See api/_appUrl.js.
const APP_PUBLIC_URL = APP_URL;

const STAFF_ROLES = new Set(['super_admin', 'regional_admin', 'auditor', 'certification_body']);
const CLIENT_EVENTS = new Set(['payment_confirmed', 'application_received']);
const STAFF_EVENTS = new Set(['audit_scheduled', 'audit_completed', 'certificate_issued']);

async function authenticate(req) {
  const auth = req.headers?.authorization || req.headers?.Authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : null;
  if (!token) {
    const err = new Error('Missing Authorization bearer token');
    err.status = 401;
    throw err;
  }
  const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
  if (userErr || !userData?.user) {
    const err = new Error('Invalid or expired token');
    err.status = 401;
    throw err;
  }
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('id, role')
    .eq('id', userData.user.id)
    .maybeSingle();
  return { id: userData.user.id, role: profile?.role || null };
}

export default async function handler(req, res) {
  // GET = Vercel Cron. Two independent jobs share this route (the 12-function
  // Hobby cap means a new file per cron isn't an option — see CLAUDE.md) and
  // are told apart by a ?job= query param set per-entry in vercel.json's
  // crons array; the daily renewal reminder is the unmarked default so its
  // existing URL keeps working unchanged.
  if (req.method === 'GET') {
    const job = new URL(req.url, 'http://localhost').searchParams.get('job');
    // Uptime and error checks, called every 15 minutes by .github/workflows/health.yml.
    if (job === 'health') return handleHealthJob(req, res);
    if (job === 'investor-campaign-draft') {
      return await handleInvestorCampaignDraftCron(req, res);
    }
    // Cold outreach (api/_outreachEngine.js). Called hourly by the GitHub Actions workflow with its own secret,
    // OUTREACH_CRON_SECRET (Vercel's cron is once a day on this plan, too coarse for sending in each country's
    // business hours). The answer carries counts only, never an address.
    if (job === 'outreach-send' || job === 'outreach-replies') {
      const secret = process.env.OUTREACH_CRON_SECRET;
      const auth = req.headers?.authorization || req.headers?.Authorization || '';
      if (!secret || auth !== `Bearer ${secret}`) return res.status(401).json({ error: 'Unauthorized' });
      try {
        const mail = createMailer();
        const out = job === 'outreach-send'
          ? await runOutreachSend({ supabase: supabaseAdmin, mail, ...CAMPAIGN_PACE })
          : await runOutreachReplies({ supabase: supabaseAdmin, mail });
        return res.status(200).json(out);
      } catch (e) {
        console.error('[outreach] job failed', job, e?.message || e);
        return res.status(500).json({ ok: false, error: 'Outreach job failed' });
      }
    }
    // Manual check of the notification engine, same CRON_SECRET as the crons. With dry=1 it only
    // counts who would be messaged (nothing is logged or sent); `rule` limits it to one rule.
    if (job === 'notify-engine') {
      const secret = process.env.CRON_SECRET;
      const auth = req.headers?.authorization || req.headers?.Authorization || '';
      if (!secret || auth !== `Bearer ${secret}`) return res.status(401).json({ error: 'Unauthorized' });
      const params = new URL(req.url, 'http://localhost').searchParams;
      const summary = await runNotificationEngine({
        supabase: supabaseAdmin, dryRun: params.get('dry') === '1', only: params.get('rule') || null,
      });
      return res.status(200).json(summary);
    }
    // Odoo accounting mirror (MVP). A strict no-op unless ODOO_SYNC_ENABLED is
    // 'true' and the database switch is on; it rides the daily cron because the
    // Hobby plan allows no further cron schedules.
    await runOdooSyncIfEnabled();
    // No ?job=contractor-task-deadlines entry: Vercel's Hobby plan caps the
    // number of cron SCHEDULES too (separately from the 12-function limit
    // CLAUDE.md already warns about), and this project is already at 2. The
    // sweep rides the existing unmarked daily cron below instead of adding a
    // 3rd vercel.json entry.
    return await handleRenewalCron(req, res);
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  // One-click unsubscribe (RFC 8058): mail apps POST here when someone presses their own "Unsubscribe" button.
  // POST only, because a GET could be triggered by a link scanner opening the email.
  {
    const q = new URL(req.url, 'http://localhost').searchParams;
    if (q.get('job') === 'unsubscribe') {
      const out = await unsubscribeByToken(supabaseAdmin, q.get('t'));
      return res.status(out.ok ? 200 : 404).json({ ok: out.ok });
    }
  }
  // Cold outreach: the Super Admin page, and the public unsubscribe page.
  if (typeof req.body?.action === 'string' && req.body.action.startsWith('outreach-')) {
    return handleOutreachAction(req, res);
  }

  // Finance ERP, Chart of Accounts (Super Admin only; the handler checks the caller).
  if (typeof req.body?.action === 'string' && req.body.action.startsWith('coa-')) {
    return handleCoaAction(req, res);
  }
  // QMS core, ISO 9001 (Super Admin only; the handler checks the caller).
  if (typeof req.body?.action === 'string' && req.body.action.startsWith('qms-')) {
    return handleQmsAction(req, res);
  }
  // Finance ERP, journals and ledger reports (Super Admin only).
  if (typeof req.body?.action === 'string' && req.body.action.startsWith('gl-')) {
    return handleGlAction(req, res);
  }
  // MICRO "What's your budget?" offer: the public request form, and the Super Admin decision.
  if (typeof req.body?.action === 'string' && req.body.action.startsWith('micro-offer-')) {
    return handleMicroOfferAction(req, res);
  }

  // Technical agent: browsers report errors here (public, limited), and the Super Admin runs a check.
  if (req.body?.action === 'log-error' || (typeof req.body?.action === 'string' && req.body.action.startsWith('tech-'))) {
    return handleTechAction(req, res);
  }
  // AI agents Lora and Monica, "Run now" (Super Admin only; the handler checks the caller).
  if (typeof req.body?.action === 'string' && req.body.action.startsWith('agent-')) {
    return handleAgentAction(req, res);
  }

  // Odoo admin actions (test connection, sync now, retry). Super Admin only;
  // handled in api/_odooAdmin.js, which verifies the caller itself.
  if (typeof req.body?.action === 'string' && req.body.action.startsWith('odoo-')) {
    return handleOdooAdminAction(req, res);
  }
  // Notifications & Automation page (Super Admin): proof of what was sent, and the on/off controls.
  if (typeof req.body?.action === 'string' && req.body.action.startsWith('notify-admin-')) {
    return handleNotifyAdminAction(req, res);
  }

  try {
    const caller = await authenticate(req);
    const { applicationId, event } = req.body || {};

    if (!applicationId || !event) {
      return res.status(400).json({ error: 'Missing applicationId or event' });
    }
    if (!CLIENT_EVENTS.has(event) && !STAFF_EVENTS.has(event)) {
      return res.status(400).json({ error: `Unknown event: ${event}` });
    }

    // ---- Load the application + its client's contact details ----
    const { data: application, error: appErr } = await supabaseAdmin
      .from('applications')
      .select('id, client_id, company_name, recommended_iso, selected_package, total_amount')
      .eq('id', applicationId)
      .maybeSingle();
    if (appErr || !application) {
      return res.status(404).json({ error: 'Application not found' });
    }

    const isStaff = STAFF_ROLES.has(caller.role);
    const isOwner = caller.id === application.client_id;

    if (STAFF_EVENTS.has(event) && !isStaff) {
      return res.status(403).json({ error: 'Staff access required for this event' });
    }
    if (CLIENT_EVENTS.has(event) && !isOwner && !isStaff) {
      return res.status(403).json({ error: 'Not authorized for this application' });
    }

    const { data: clientProfile } = await supabaseAdmin
      .from('profiles')
      .select('id, email, full_name, name, region, phone, notifications_enabled')
      .eq('id', application.client_id)
      .maybeSingle();

    if (!clientProfile?.email) {
      return res.status(404).json({ error: 'Client email not found' });
    }

    const name = clientProfile.full_name || clientProfile.name || null;
    const companyName = application.company_name || null;
    const isoStandard = application.recommended_iso || null;
    const packageName = application.selected_package || null;
    const amount = application.total_amount != null ? application.total_amount : null;
    const dashboardUrl = `${APP_PUBLIC_URL}/dashboard`;

    // ---- Build the email for this event ----
    let email;
    let notifTitle;
    if (event === 'payment_confirmed') {
      email = paymentConfirmationEmail({ name, companyName, amount, isoStandard, packageName, dashboardUrl });
      notifTitle = 'Payment received';
    } else if (event === 'application_received') {
      email = applicationReceivedEmail({ name, companyName, isoStandard, dashboardUrl });
      notifTitle = 'Application received';
    } else if (event === 'audit_scheduled') {
      email = auditScheduledEmail({ name, companyName, isoStandard, dashboardUrl });
      notifTitle = 'Audit scheduled';
    } else if (event === 'audit_completed') {
      email = auditCompletedEmail({ name, companyName, isoStandard, dashboardUrl });
      notifTitle = 'Audit completed';
    } else if (event === 'certificate_issued') {
      // Look up the certificate number for the body, if one exists yet.
      const { data: cert } = await supabaseAdmin
        .from('certificates')
        .select('certificate_number')
        .eq('application_id', applicationId)
        .maybeSingle();
      email = certificateIssuedEmail({
        name, companyName, isoStandard,
        certificateNumber: cert?.certificate_number || null,
        dashboardUrl,
      });
      notifTitle = 'Certificate issued';
    }

    // Respect the per-user switch (Super Admin can turn a user's notifications
    // off). Admin-side alerts further below are NOT gated by this — they target
    // admins, not this client.
    const clientWantsNotifs = clientProfile.notifications_enabled !== false;

    // ---- Send the email (report failure but don't abort the notification) ----
    let emailSent = false;
    let emailError = null;
    if (clientWantsNotifs) {
      try {
        await sendViaResend({ to: clientProfile.email, subject: email.subject, html: email.html, text: email.text });
        emailSent = true;
      } catch (err) {
        emailError = err.message || 'email send failed';
        console.error(`notify-event(${event}): email failed`, emailError);
      }

      // ---- In-app notification for the client (best-effort) ----
      try {
        await supabaseAdmin.from('notifications').insert({
          user_id: application.client_id,
          type: 'system',
          title: notifTitle,
          message: email.subject,
        });
      } catch (err) {
        console.error(`notify-event(${event}): notification insert failed`, err?.message);
      }

      // ---- WhatsApp (best-effort, no-op until a provider is configured) ----
      if (clientProfile.phone) {
        await sendWhatsApp({ to: clientProfile.phone, text: `${notifTitle}: ${email.subject}` });
      }
    }

    // Admin-side alerts (best-effort) for the events admins care about.
    if (event === 'payment_confirmed') {
      await notifyAdmins(supabaseAdmin, {
        title: 'Payment received',
        message: `${companyName || name || 'A client'} paid${amount ? ` $${amount}` : ''}${isoStandard ? ` for ${isoStandard}` : ''}.`,
        region: clientProfile.region || null,
      });
    } else if (event === 'application_received') {
      await notifyAdmins(supabaseAdmin, {
        title: 'New certification request',
        message: `${companyName || name || 'A client'} submitted a certification application${isoStandard ? ` for ${isoStandard}` : ''}.`,
        region: clientProfile.region || null,
      });
    }

    return res.status(200).json({ success: true, emailSent, ...(emailError ? { emailError } : {}) });
  } catch (err) {
    const status = err.status || 500;
    console.error('notify-event error:', err);
    return res.status(status).json({ error: err.message || 'Internal Server Error' });
  }
}

// Daily cron: email clients whose certificate expires within 30 days and that
// haven't been reminded yet. Idempotent via certificates.renewal_reminded_at.
// Authenticated by the CRON_SECRET that Vercel Cron sends as a Bearer token.
async function handleRenewalCron(req, res) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers?.authorization || req.headers?.Authorization || '';
  if (!secret || auth !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const now = new Date();

  // The notification engine (reminders for every stakeholder). A failure here must never stop the
  // renewal sweep and the contractor sweep below. Once the engine has run, it also covers certificate
  // expiry (90, 60 and 30 days), so the older single 30-day sweep stands down to avoid a double email.
  let engine = null;
  try {
    engine = await runNotificationEngine({ supabase: supabaseAdmin, now });
  } catch (e) {
    console.error('notification engine failed', e?.message);
  }
  const engineCoversCertificates = !!(engine?.ok && engine.persisted
    && engine.rules?.certificate_expiry && engine.rules.certificate_expiry.enabled !== false
    && !engine.rules.certificate_expiry.error);

  const horizon = new Date(now);
  horizon.setDate(horizon.getDate() + 30);

  let certs = [];
  if (!engineCoversCertificates) {
    const { data, error } = await supabaseAdmin
      .from('certificates')
      .select('id, client_id, company_name, iso_standard, certificate_number, expires_at')
      .eq('status', 'active')
      .lte('expires_at', horizon.toISOString())
      .is('renewal_reminded_at', null);

    if (error) {
      console.error('renewal cron: query failed', error.message);
      return res.status(500).json({ error: error.message });
    }
    certs = data || [];
  }

  let reminded = 0;
  for (const cert of certs) {
    try {
      const { data: prof } = await supabaseAdmin
        .from('profiles')
        .select('email, full_name, name')
        .eq('id', cert.client_id)
        .maybeSingle();

      if (prof?.email) {
        const { subject, html, text } = renewalReminderEmail({
          name: prof.full_name || prof.name || null,
          companyName: cert.company_name,
          isoStandard: cert.iso_standard,
          certificateNumber: cert.certificate_number,
          expiresOn: cert.expires_at ? String(cert.expires_at).slice(0, 10) : null,
          dashboardUrl: `${APP_PUBLIC_URL}/dashboard`,
        });
        await sendViaResend({ to: prof.email, subject, html, text });
        await supabaseAdmin.from('notifications').insert({
          user_id: cert.client_id,
          type: 'system',
          title: 'Certificate renewal due',
          message: subject,
        });
      }

      // Mark as reminded even if the client had no email, so we don't re-scan it daily.
      await supabaseAdmin
        .from('certificates')
        .update({ renewal_reminded_at: now.toISOString() })
        .eq('id', cert.id);
      reminded++;
    } catch (e) {
      console.error('renewal cron: cert failed', cert.id, e?.message);
    }
  }

  // Rides this same daily cron rather than its own vercel.json entry — see
  // the comment on the GET dispatch above. Independent of the renewal sweep
  // above; a failure in one must never block the other.
  const missed = await sweepOverdueContractorTasks();
  const agents = await runAgentsIfEnabled();
  const tech = await runTechAgentIfEnabled();

  return res.status(200).json({ success: true, reminded, contractorTasksMissed: missed, notifications: engine, agents, tech: tech && { checked: tech.checked, down: tech.down } });
}

// Marks every contractor_tasks row whose deadline has passed with no
// completed review as 'missed' at 0%, and fires the email/in-app
// notifications — see api/_contractorTaskScoring.js. Returns the count
// swept. Errors on an individual task are logged and skipped, not thrown,
// so one bad row can't stop the rest of the sweep (or the renewal cron that
// calls this).
async function sweepOverdueContractorTasks() {
  const today = new Date().toISOString().slice(0, 10);

  const { data: overdue, error } = await supabaseAdmin
    .from('contractor_tasks')
    .select('*')
    .in('status', ['pending', 'submitted'])
    .lt('deadline_date', today);

  if (error) {
    console.error('contractor task deadline sweep: query failed', error.message);
    return 0;
  }

  let missed = 0;
  for (const task of overdue || []) {
    try {
      await applyContractorTaskDecision(supabaseAdmin, task, 'missed');
      missed++;
    } catch (e) {
      console.error('contractor task deadline sweep: task failed', task.id, e?.message);
    }
  }
  return missed;
}

// Weekly cron (Monday 01:00 Gulf Standard Time = Sunday 21:00 UTC — see
// vercel.json): AI-drafts a new investor-update email and notifies the Super
// Admin it's ready to review. Deliberately does NOT send it — client, 11 Oct,
// explicit: an AI-written draft must be reviewed before 150 real investors
// ever see it. Reuses the same CRON_SECRET check as the renewal reminder;
// both are the same trusted caller (Vercel Cron), so there's no reason for a
// second secret.
async function handleInvestorCampaignDraftCron(req, res) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers?.authorization || req.headers?.Authorization || '';
  if (!secret || auth !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const campaign = await draftWeeklyInvestorCampaign(supabaseAdmin);
  if (!campaign) {
    // Logged in detail inside draftWeeklyInvestorCampaign already. 200, not
    // 500: this is a soft failure (no draft this week) that Vercel Cron
    // retrying hourly would not fix — the next Monday's run is the real retry.
    return res.status(200).json({ success: false, reason: 'draft generation failed, see logs' });
  }

  await notifyAdmins(supabaseAdmin, {
    title: 'New investor campaign draft ready for review',
    message: `This week's AI-drafted investor update ("${campaign.subject}") is waiting in Investors -> Campaigns. Nothing is sent until you review and press Send.`,
    // The button opens this very draft (Investors > Campaigns), not the general dashboard.
    actionUrl: `${APP_URL}/admin/investors?tab=campaigns&campaign=${encodeURIComponent(campaign.id)}`,
    actionLabel: 'Review campaign draft',
  });

  return res.status(200).json({ success: true, campaignId: campaign.id });
}
