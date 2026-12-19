import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import mencra, { refusal, slugify } from '../../api/_mencra.js';
import { toPost } from '../../src/content/blog/markdown.js';

const pair = generateKeyPairSync('ed25519');
const publicKey = pair.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
const signed = (raw) => sign(null, Buffer.from(raw), pair.privateKey).toString('base64');
const ping = (account = 'me', sentAt = new Date().toISOString()) => JSON.stringify({ type: 'ping', account, sentAt });
const send = async (raw, header, storage = async () => null) => {
  const res = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await mencra({ method: 'POST', url: '/api/mencra-content', headers: { 'x-mencra-signature-ed25519': header } }, res, async () => raw, { publicKey, account: 'me', storageProblem: storage });
  return res;
};

test('only a fresh request signed for this account is accepted', async () => {
  const raw = ping();
  assert.equal((await send(raw, signed(raw))).code, 200);
  assert.equal((await send(raw, Buffer.alloc(64).toString('base64'))).code, 401);
  assert.equal((await send(raw, undefined)).code, 401);
  const other = ping('someone-else');
  assert.equal((await send(other, signed(other))).code, 401);
  const old = ping('me', '2020-01-01T00:00:00Z');
  assert.match(refusal(old, signed(old), { publicKey, account: 'me' }), /older/);
});

test('a test fails, with the reason, while the table is missing', async () => {
  const raw = ping();
  const res = await send(raw, signed(raw), async () => 'no table');
  assert.equal(res.code, 500);
  assert.equal(res.body.error, 'no table');
});

test('markdown becomes blog blocks without HTML or unsafe links', () => {
  const post = toPost({
    slug: 'a', title: 'My Title', created_at: '2026-12-19T00:00:00Z',
    body_md: '# My Title\n\nHello **world** [bad](javascript:alert(1)) [ok](/blog)\n\n## Steps\n- one\n- two\n\n| A | B |\n|---|---|\n| 1 | 2 |',
    images: [{ slot: 'hero', url: 'https://x/h.png', alt: 'h' }, { slot: 'inline', url: 'https://x/i.png', alt: 'i', anchor: 'Steps' }],
  });
  assert.deepEqual(post.body.map((b) => b.t), ['p', 'h2', 'img', 'ul', 'table']);
  assert.ok(!post.body[0].x.includes('javascript:'));
  assert.ok(post.body[0].x.includes('[ok](/blog)'));
  assert.equal(post.image.url, 'https://x/h.png');
  assert.equal(slugify('ISO 9001: Cost & Steps!'), 'iso-9001-cost-steps');
});
