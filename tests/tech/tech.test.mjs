import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeReport, recordError, runHealthChecks, diagnoseNewErrors } from '../../api/_techAgent.js';

// Minimal stand-in for the Supabase query builder used by api/_techAgent.js.
function fakeDb() {
  const tables = {};
  let seq = 0;
  return {
    tables,
    from(name) {
      tables[name] ||= [];
      const filters = [];
      let op = null; let head = false; let single = false;
      const rows = () => tables[name].filter((r) => filters.every((f) => f(r)));
      const q = {
        select: (_c, opts) => { head = !!opts?.head; return q; },
        order: () => q, limit: () => q,
        eq: (c, v) => (filters.push((r) => r[c] === v), q),
        is: (c) => (filters.push((r) => r[c] == null), q),
        gte: (c, v) => (filters.push((r) => r[c] >= v), q),
        lt: (c, v) => (filters.push((r) => r[c] < v), q),
        maybeSingle: () => (single = true, q),
        insert: (row) => (op = () => { [].concat(row).forEach((r) => tables[name].push({ id: `${name}-${++seq}`, occurrences: 1, status: 'open', ...r })); return null; }, q),
        update: (values) => (op = () => { rows().forEach((r) => Object.assign(r, values)); return null; }, q),
        delete: () => (op = () => { tables[name] = tables[name].filter((r) => !filters.every((f) => f(r))); return null; }, q),
        then: (resolve) => {
          const out = op ? op() : null;
          if (head) return resolve({ count: rows().length, error: null });
          if (op) return resolve({ data: out, error: null });
          return resolve({ data: single ? (rows()[0] ? { ...rows()[0] } : null) : rows().map((r) => ({ ...r })), error: null });
        },
      };
      return q;
    },
  };
}
const NOW = new Date('2026-12-15T10:00:00Z');
const answer = (map) => async (url) => {
  const hit = Object.entries(map).find(([k]) => url.includes(k));
  if (hit?.[1] === 'down') throw Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } });
  return { status: hit ? hit[1] : 200 };
};

test('a browser report loses the query and fragment, is cut to size and has a stable fingerprint', () => {
  const a = normalizeReport({ message: 'x'.repeat(900), stack: 's'.repeat(5000), url: 'https://certify.cx/dashboard?token=SECRET#frag', level: 'bogus' });
  assert.equal(a.url, 'https://certify.cx/dashboard');
  assert.equal(a.message.length, 300);
  assert.equal(a.details.length, 2000);
  assert.equal(a.level, 'error');
  assert.equal(a.fingerprint, normalizeReport({ message: 'x'.repeat(900), url: 'https://certify.cx/dashboard?other=1' }).fingerprint);
  assert.equal(normalizeReport({ message: '   ' }), null);
});

test('the same error is one row with a count, and a resolved one reopens', async () => {
  const db = fakeDb();
  const entry = normalizeReport({ message: 'Cannot read x', url: 'https://certify.cx/a' });
  await recordError(db, entry, NOW);
  await recordError(db, entry, NOW);
  assert.equal(db.tables.error_logs.length, 1);
  assert.equal(db.tables.error_logs[0].occurrences, 2);
  db.tables.error_logs[0].status = 'resolved';
  const again = await recordError(db, entry, NOW);
  assert.equal(again.isNew, true);
  assert.equal(db.tables.error_logs[0].status, 'open');
});

test('a down address is logged once, the admins are told once an hour, and recovery closes it', async () => {
  const db = fakeDb();
  const alerts = [];
  const deps = (map, now) => ({ fetchImpl: answer(map), notify: async (_d, a) => alerts.push(a.title), now, pause: async () => {} });
  const first = await runHealthChecks(db, deps({ 'www.': 'down' }, NOW));
  assert.equal(first.down, 1);
  assert.equal(db.tables.health_checks.length, first.checked);
  assert.equal(db.tables.error_logs.length, 1);
  assert.equal(db.tables.error_logs[0].level, 'critical');
  assert.equal(alerts.length, 1);

  await runHealthChecks(db, deps({ 'www.': 'down' }, new Date(NOW.getTime() + 15 * 60000)));
  assert.equal(db.tables.error_logs[0].occurrences, 2);
  assert.equal(alerts.length, 1, 'no second email within the hour');

  await runHealthChecks(db, deps({ 'www.': 'down' }, new Date(NOW.getTime() + 61 * 60000)));
  assert.equal(alerts.length, 2);

  const healed = await runHealthChecks(db, deps({}, new Date(NOW.getTime() + 90 * 60000)));
  assert.equal(healed.down, 0);
  assert.equal(db.tables.error_logs[0].status, 'resolved');
});

test('a server error on the API counts as down, a bad request does not', async () => {
  const db = fakeDb();
  const run = (status) => runHealthChecks(db, { fetchImpl: answer({ '/api/user': status }), notify: async () => {}, now: NOW, pause: async () => {} });
  assert.equal((await run(400)).down, 0);
  assert.equal((await run(500)).down, 1);
});

test('new errors are explained, and a failing AI does not stop the run', async () => {
  const db = fakeDb();
  await recordError(db, normalizeReport({ message: 'A', url: 'https://certify.cx/a' }), NOW);
  await recordError(db, normalizeReport({ message: 'B', url: 'https://certify.cx/b' }), NOW);
  assert.equal(await diagnoseNewErrors(db, { write: async () => 'Likely cause. Try this.' }), 2);
  assert.ok(db.tables.error_logs.every((e) => e.diagnosis));
  await recordError(db, normalizeReport({ message: 'C', url: 'https://certify.cx/c' }), NOW);
  assert.equal(await diagnoseNewErrors(db, { write: async () => { throw new Error('down'); } }), 0);
});
