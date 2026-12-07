import test from 'node:test';
import assert from 'node:assert/strict';
import { CAMPAIGN_PACE, runOutreachSend } from '../../api/_outreachEngine.js';
import { outreachMailConfig } from '../../api/_outreachMail.js';

test('campaign pace: one email every 20 minutes, first email at any hour, no warm-up limit', () => {
  assert.deepEqual(CAMPAIGN_PACE, { minGapMinutes: 20, anyHourFirst: true, skipWarmup: true });
});

test('a Gmail mailbox reads replies from imap.gmail.com and ignores the spaces in an app password', () => {
  const cfg = outreachMailConfig({ OUTREACH_SMTP_HOST: 'smtp.gmail.com', OUTREACH_SMTP_USER: 'a@gmail.com', OUTREACH_SMTP_PASS: 'abcd efgh ijkl mnop' });
  assert.equal(cfg.imapHost, 'imap.gmail.com');
  assert.equal(cfg.pass, 'abcdefghijklmnop');
  assert.equal(cfg.configured, true);
});

test('another host keeps its own IMAP host and password as typed', () => {
  const cfg = outreachMailConfig({ OUTREACH_SMTP_HOST: 'mail.example.com', OUTREACH_SMTP_USER: 'a@example.com', OUTREACH_SMTP_PASS: 'a b' });
  assert.equal(cfg.imapHost, 'mail.example.com');
  assert.equal(cfg.pass, 'a b');
});

// Minimal stand-in for the queries runOutreachSend makes, with a controllable clock.
function world(leadCount) {
  const events = [];
  const leads = Array.from({ length: leadCount }, (_, i) => ({ id: `l${i}`, email: `l${i}@uni.example`, institution_name: `Uni ${i}`, country: 'Egypt', timezone: 'Africa/Cairo', status: 'new', step: 0, message_ids: [], unsubscribe_token: 't', created_at: String(i) }));
  const settings = { id: 1, mode: 'live', daily_cap: 40, hourly_cap: 6, calendly_url: 'https://calendly.com/x', live_approved_at: '2026-01-01' };
  const sent = [];
  let clock = new Date();
  const db = {
    from(name) {
      let op = 'select'; let payload; const f = [];
      const b = {
        select() { return b; }, order() { return b; }, limit() { return b; }, lte() { return b; }, gte() { return b; },
        eq(c, v) { f.push((r) => r[c] === v); return b; }, in(c, a) { f.push((r) => a.includes(r[c])); return b; },
        update(p) { op = 'update'; payload = p; return b; }, insert(p) { op = 'insert'; payload = p; return b; },
        maybeSingle() { return Promise.resolve({ data: settings, error: null }); },
        then(res) {
          const table = { outreach_leads: leads, outreach_events: events, outreach_suppressions: [], outreach_settings: [settings] }[name];
          if (op === 'insert') { events.push({ ...payload, created_at: clock.toISOString() }); return res({ error: null }); }
          const rows = table.filter((r) => f.every((x) => x(r)));
          if (op === 'update') { rows.forEach((r) => Object.assign(r, payload)); return res({ data: rows, error: null }); }
          return res({ data: rows, error: null });
        },
      };
      return b;
    },
  };
  const mail = { configured: true, user: 'support.certify@gmail.com', async send(m) { sent.push({ to: m.to, at: clock }); } };
  const run = (at) => { clock = at; return runOutreachSend({ supabase: db, mail, now: at, ...CAMPAIGN_PACE }); };
  return { run, sent, leads };
}

test('a run every 10 minutes sends one email every 20 minutes, at night too, beyond the warm-up limit', async () => {
  const w = world(30);
  const start = Date.parse('2026-12-07T20:00:00Z'); // 10 pm in Cairo: outside business hours
  for (let i = 0; i < 61; i += 1) await w.run(new Date(start + i * 10 * 60000));
  assert.equal(w.sent.length, 30);
  assert.equal(new Set(w.sent.map((s) => s.to)).size, 30);
  const gaps = w.sent.slice(1).map((s, i) => (s.at - w.sent[i].at) / 60000);
  assert.ok(gaps.every((g) => g === 20), `gaps: ${gaps.join(',')}`);
});

test('two runs close together never send twice', async () => {
  const w = world(5);
  const t = Date.parse('2026-12-07T08:00:00Z');
  await w.run(new Date(t));
  const again = await w.run(new Date(t + 60000));
  assert.equal(again.skipped, 'gap');
  assert.equal(w.sent.length, 1);
});

test('answers can be sent to another address than the sending mailbox', () => {
  const cfg = outreachMailConfig({ OUTREACH_SMTP_HOST: 'h', OUTREACH_SMTP_USER: 'midhat@certify.wiki', OUTREACH_SMTP_PASS: 'x', OUTREACH_REPLY_TO: 'support.certify@gmail.com' });
  assert.equal(cfg.replyTo, 'support.certify@gmail.com');
  assert.equal(outreachMailConfig({}).replyTo, '');
});
