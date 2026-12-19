import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import mencra, { slugify, validSignature } from '../../api/_mencra.js';
import { toPost } from '../../src/content/blog/markdown.js';

const reply = () => ({ code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });
const sign = (raw) => `sha256=${createHmac('sha256', 'k').update(raw).digest('hex')}`;
const send = async (raw, signature) => {
  process.env.MENCRA_WEBHOOK_SECRET = 'k';
  const res = reply();
  await mencra({ method: 'POST', url: '/api/mencra-content', headers: { 'x-mencra-signature': signature } }, res, async () => raw);
  return res;
};

test('only a correctly signed request is accepted', async () => {
  const ping = '{"type":"ping"}';
  assert.equal((await send(ping, sign(ping))).code, 200);
  assert.equal((await send(ping, 'sha256=00')).code, 401);
  assert.equal((await send(ping, undefined)).code, 401);
  assert.ok(!validSignature(`${ping} `, sign(ping), 'k'));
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
