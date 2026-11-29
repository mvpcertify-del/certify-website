import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_RULES, FINDERS, dayDiff, dateKey, renderTemplate, runNotificationEngine } from '../../api/_notifyEngine.js';

// ISO 9001:2026 internal audit reminders for clients (phase56).

const DAY = 86400000;
const NOW = new Date('2026-11-30T09:00:00Z');
const ahead = (n) => dateKey(new Date(NOW.getTime() + n * DAY));
const rule = (key) => DEFAULT_RULES.find((r) => r.key === key);

// A tiny in-memory stand-in for the Supabase query builder: the select/filter calls the finders use.
function fakeDb(tables) {
  return {
    from(name) {
      const filters = [];
      const b = {
        select() { return b; },
        eq(c, v) { filters.push((r) => r[c] === v); return b; },
        gte(c, v) { filters.push((r) => r[c] >= v); return b; },
        lte(c, v) { filters.push((r) => r[c] <= v); return b; },
        in(c, arr) { filters.push((r) => arr.includes(r[c])); return b; },
        then(resolve) { resolve({ data: (tables[name] || []).filter((r) => filters.every((f) => f(r))), error: null }); },
      };
      return b;
    },
  };
}
const run = (key, tables) => FINDERS[key]({ supabase: fakeDb(tables), now: NOW, rule: rule(key) });

test('the five audit rules exist, go to a client and use all three channels', () => {
  for (const key of ['audit_upcoming', 'audit_overdue', 'audit_action_due', 'audit_action_overdue', 'audit_programme_gap']) {
    const r = rule(key);
    assert.ok(r, key);
    assert.equal(r.recipient_role, 'client');
    assert.deepEqual(r.channels, ['in_app', 'email', 'whatsapp']);
    assert.equal(r.templates.en.path, '/client/internal-audits');
    assert.equal(typeof FINDERS[key], 'function');
  }
});

test('dayDiff and dateKey work on plain dates', () => {
  assert.equal(dayDiff('2026-12-07', '2026-11-30'), 7);
  assert.equal(dayDiff('2026-11-30', '2026-12-03'), -3);
  assert.equal(dateKey(NOW), '2026-11-30');
});

test('audit_upcoming: reminds at 14, 7 and 1 day, never for a finished or far-off audit', async () => {
  const rows = [
    { id: 'a14', client_id: 'c1', title: 'Q4 audit', planned_date: ahead(14), status: 'planned' },
    { id: 'a9', client_id: 'c1', title: 'Process audit', planned_date: ahead(9), status: 'planned' },
    { id: 'a1', client_id: 'c2', title: 'Supplier audit', planned_date: ahead(1), status: 'in_progress' },
    { id: 'done', client_id: 'c1', title: 'Done', planned_date: ahead(3), status: 'completed' },
    { id: 'far', client_id: 'c1', title: 'Far', planned_date: ahead(40), status: 'planned' },
    { id: 'today', client_id: 'c1', title: 'Today', planned_date: ahead(0), status: 'planned' },
  ];
  const out = await run('audit_upcoming', { client_audits: rows });
  const byId = Object.fromEntries(out.map((o) => [o.entityId, o.bucket]));
  assert.deepEqual(byId, { a14: 14, a9: 14, a1: 1 });
  const msg = renderTemplate(rule('audit_upcoming'), { bucket: 1, vars: out.find((o) => o.entityId === 'a1').vars });
  assert.match(msg.title, /tomorrow: Supplier audit/);
});

test('audit_overdue: due today at 0, then 3, 7 and 14 days late; not completed audits', async () => {
  const rows = [
    { id: 'd0', client_id: 'c1', title: 'A', planned_date: ahead(0), status: 'planned' },
    { id: 'd2', client_id: 'c1', title: 'B', planned_date: ahead(-2), status: 'planned' },
    { id: 'd8', client_id: 'c1', title: 'C', planned_date: ahead(-8), status: 'in_progress' },
    { id: 'old', client_id: 'c1', title: 'D', planned_date: ahead(-90), status: 'planned' },
    { id: 'fin', client_id: 'c1', title: 'E', planned_date: ahead(-5), status: 'completed' },
    { id: 'fut', client_id: 'c1', title: 'F', planned_date: ahead(2), status: 'planned' },
  ];
  const out = await run('audit_overdue', { client_audits: rows });
  const byId = Object.fromEntries(out.map((o) => [o.entityId, o.bucket]));
  assert.deepEqual(byId, { d0: 0, d2: 0, d8: 7 });
  assert.match(renderTemplate(rule('audit_overdue'), { bucket: 0, vars: {} }).title, /due today/);
  assert.match(renderTemplate(rule('audit_overdue'), { bucket: 7, vars: { audit: 'C', days: 8 } }).title, /overdue/);
});

test('audit_action_due: only open nonconformities, with the audit title and clause in the message', async () => {
  const findings = [
    { id: 'f1', client_id: 'c1', audit_id: 'au1', clause: '7.5', kind: 'minor_nc', statement: 'Records not controlled', action_due: ahead(3), action_status: 'open' },
    { id: 'f2', client_id: 'c1', audit_id: 'au1', clause: '8.4', kind: 'conformity', statement: 'Fine', action_due: ahead(3), action_status: 'open' },
    { id: 'f3', client_id: 'c1', audit_id: 'au1', clause: '9.1', kind: 'major_nc', statement: 'Closed already', action_due: ahead(3), action_status: 'closed' },
    { id: 'f4', client_id: 'c1', audit_id: 'au1', clause: '6.1', kind: 'major_nc', statement: 'Too far', action_due: ahead(30), action_status: 'open' },
  ];
  const out = await run('audit_action_due', { client_audit_findings: findings, client_audits: [{ id: 'au1', title: 'Q4 audit' }] });
  assert.equal(out.length, 1);
  assert.equal(out[0].entityId, 'f1');
  assert.equal(out[0].bucket, 3);
  const msg = renderTemplate(rule('audit_action_due'), { bucket: 3, vars: out[0].vars });
  assert.match(msg.message, /Clause 7\.5: Records not controlled \(from Q4 audit\)/);
});

test('audit_action_overdue: due today and late, never a closed action', async () => {
  const findings = [
    { id: 'o0', client_id: 'c1', audit_id: 'au1', clause: '7.1', kind: 'minor_nc', statement: 'Today', action_due: ahead(0), action_status: 'open' },
    { id: 'o5', client_id: 'c1', audit_id: 'au1', clause: '7.2', kind: 'major_nc', statement: 'Late', action_due: ahead(-5), action_status: 'open' },
    { id: 'oc', client_id: 'c1', audit_id: 'au1', clause: '7.3', kind: 'major_nc', statement: 'Closed', action_due: ahead(-5), action_status: 'closed' },
  ];
  const out = await run('audit_action_overdue', { client_audit_findings: findings, client_audits: [{ id: 'au1', title: 'Q4' }] });
  const byId = Object.fromEntries(out.map((o) => [o.entityId, o.bucket]));
  assert.deepEqual(byId, { o0: 0, o5: 3 });
});

test('audit_programme_gap: nudges a client with no audit for a year and none planned, once a month', async () => {
  const rows = [
    { client_id: 'stale', status: 'completed', planned_date: ahead(-400), completed_date: ahead(-400), created_at: ahead(-420) },
    { client_id: 'fresh', status: 'completed', planned_date: ahead(-30), completed_date: ahead(-30), created_at: ahead(-60) },
    { client_id: 'planned', status: 'completed', planned_date: ahead(-400), completed_date: ahead(-400), created_at: ahead(-420) },
    { client_id: 'planned', status: 'planned', planned_date: ahead(20), completed_date: null, created_at: ahead(-1) },
    { client_id: 'never', status: 'planned', planned_date: ahead(-380), completed_date: null, created_at: ahead(-390) },
  ];
  const out = await run('audit_programme_gap', { client_audits: rows });
  const ids = out.map((o) => o.userId).sort();
  assert.deepEqual(ids, ['never', 'stale']);
  assert.equal(out.find((o) => o.userId === 'stale').bucket, Math.floor(400 / 30));
  assert.match(renderTemplate(rule('audit_programme_gap'), { bucket: 13, vars: out[0].vars }).message, /Clause 9\.2/);
});

test('the engine sends each audit reminder once, to the client, on all three channels', async () => {
  const sent = [];
  const logged = new Set();
  const db = {
    from(name) {
      let mode = 'select'; let payload = null; const filters = [];
      const b = {
        select() { return b; },
        insert(p) { mode = 'insert'; payload = p; return b; },
        update() { mode = 'update'; return b; },
        eq(c, v) { filters.push((r) => r[c] === v); return b; },
        in(c, a) { filters.push((r) => a.includes(r[c])); return b; },
        gte(c, v) { filters.push((r) => r[c] >= v); return b; },
        lte(c, v) { filters.push((r) => r[c] <= v); return b; },
        maybeSingle() { return Promise.resolve({ data: { id: 'c1', email: 'c@example.com', phone: '+971500000000' }, error: null }); },
        then(resolve) {
          if (name === 'notification_log' && mode === 'insert') {
            if (logged.has(payload.event_id)) return resolve({ error: { code: '23505', message: 'duplicate key' } });
            logged.add(payload.event_id);
            return resolve({ error: null });
          }
          if (mode !== 'select') return resolve({ error: null });
          const rows = name === 'client_audits'
            ? [{ id: 'a1', client_id: 'c1', title: 'Q4 audit', planned_date: ahead(7), status: 'planned' }] : [];
          return resolve({ data: rows.filter((r) => filters.every((f) => f(r))), error: null });
        },
      };
      return b;
    },
  };
  const deliver = async ({ rule: r, candidate }) => { sent.push([r.key, candidate.userId, candidate.bucket, r.channels.join('+')]); return { in_app: 'sent', email: 'sent', whatsapp: 'sent' }; };
  const opts = { supabase: db, now: NOW, rules: [rule('audit_upcoming')], deliver };
  const first = await runNotificationEngine(opts);
  const second = await runNotificationEngine(opts);
  assert.equal(first.rules.audit_upcoming.sent, 1);
  assert.equal(second.rules.audit_upcoming.duplicates, 1);
  assert.deepEqual(sent, [['audit_upcoming', 'c1', 7, 'in_app+email+whatsapp']]);
});
