import test from 'node:test';
import assert from 'node:assert/strict';
import { runLora, runMonica } from '../../api/_agents.js';

// Minimal stand-in for the Supabase query builder used by api/_agents.js.
function fakeDb(tables) {
  return {
    tables,
    from(name) {
      tables[name] ||= [];
      const filters = [];
      let op = null;
      const q = {
        select: () => q, order: () => q, limit: () => q,
        eq: (c, v) => (filters.push((r) => r[c] === v), q),
        is: (c) => (filters.push((r) => r[c] == null), q),
        not: (c) => (filters.push((r) => r[c] != null), q),
        in: (c, v) => (filters.push((r) => v.includes(r[c])), q),
        insert: (row) => (op = () => { tables[name].push({ id: `${name}-${tables[name].length + 1}`, ...row }); return []; }, q),
        update: (values) => (op = () => { tables[name].filter((r) => filters.every((f) => f(r))).forEach((r) => Object.assign(r, values)); return []; }, q),
        then: (resolve) => resolve({ error: null, data: op ? op() : tables[name].filter((r) => filters.every((f) => f(r))) }),
      };
      return q;
    },
  };
}

test('Lora adds only new, usable people who have not applied, and shares them', async () => {
  const db = fakeDb({
    crm_leads: [{ id: 'old', email: 'Known@acme.com', name: 'Known', status: 'new' }],
    profiles: [
      { id: 'c1', role: 'client', email: 'new@beta.com', full_name: 'New', company_name: 'Beta' },
      { id: 'c2', role: 'client', email: 'applied@gamma.com', full_name: 'Applied' },
      { id: 'c3', role: 'client', email: 'known@acme.com', full_name: 'Dup' },
      { id: 'c4', role: 'client', email: 'x@mailinator.com', full_name: 'Throwaway' },
    ],
    applications: [{ client_id: 'c2' }],
    micro_offer_requests: [{ email: 'owner@nile.com', contact_name: 'Hana', company_name: 'Nile', standard: 'ISO 9001', status: 'pending' }],
  });
  assert.equal(await runLora(db), '2 new lead(s) added, 3 shared with Monica.');
  assert.deepEqual(db.tables.crm_leads.map((l) => l.email), ['Known@acme.com', 'owner@nile.com', 'new@beta.com']);
  assert.equal(await runLora(db), '0 new lead(s) added, 0 shared with Monica.');
});

test('Monica writes one draft for CEO approval, then waits', async () => {
  const prompts = [];
  let notified = 0;
  const db = fakeDb({ crm_leads: [{ id: 'l', email: 'secret@acme.com', country: 'India', standards: 'ISO 9001', shared_with_monica_at: 'x' }] });
  const deps = { write: async (p) => (prompts.push(p), '{"title":"T","body":"B"}'), notify: async () => { notified += 1; } };
  await runMonica(db, deps);
  db.tables.agent_content[0].created_at = '2020-01-01';
  await runMonica(db, deps);
  assert.equal(db.tables.agent_content.length, 1);
  assert.equal(db.tables.agent_content[0].status, 'pending_ceo');
  assert.equal(notified, 1);
  assert.ok(!prompts[0].includes('secret@acme.com'));
});

test('Monica rewrites after CEO feedback and never approves or posts', async () => {
  const db = fakeDb({ agent_content: [{ id: 'a', title: 'Old', body: 'Old', channel: 'linkedin', status: 'changes_requested', ceo_feedback: 'shorter', created_at: '2020-01-01' }] });
  await runMonica(db, { write: async () => '{"title":"New","body":"Shorter"}', notify: async () => {} });
  assert.deepEqual([db.tables.agent_content[0].status, db.tables.agent_content[0].body, db.tables.agent_content.length], ['pending_ceo', 'Shorter', 1]);
});

test('an empty AI answer is not saved', async () => {
  const db = fakeDb({});
  await assert.rejects(runMonica(db, { write: async () => '{"title":"","body":""}', notify: async () => {} }));
  assert.equal(db.tables.agent_content.length, 0);
});
