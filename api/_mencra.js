// MenCra (mencra.com) publishes blog articles here: POST /api/mencra-content, plus /sitemap-mencra.xml.
// Both are rewritten to api/auth-email-hook (?fn=mencra), because the plan's serverless function limit is reached.
// MenCra signs with its private key; the two values below are public. Environment: VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
// Table: supabase/phase67_mencra_blog.sql

import { createPublicKey, verify } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { POSTS } from '../src/content/blog/posts.js';

const SITE = 'https://certify.cx';
const MENCRA_PUBLIC_KEY = 'MCowBQYDK2VwAyEAaR8KH9n1anPgd6+7wjtDH64UWwpJMIp2fQPwvi7JPo0=';
const ACCOUNT_ID = '825ae9ad-cea4-4dc3-afc4-489b34041c8f';

/** Why a request is refused, or null when it is MenCra's, for this account, and fresh. */
export function refusal(raw, header, { publicKey = MENCRA_PUBLIC_KEY, account = ACCOUNT_ID, now = Date.now() } = {}) {
  const key = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' });
  if (!verify(null, Buffer.from(raw), key, Buffer.from(String(header || ''), 'base64'))) return 'Invalid signature';
  let data;
  try { data = JSON.parse(raw); } catch { return 'Invalid JSON'; }
  if (data.account !== account) return 'This request is for another MenCra account';
  if (!(Math.abs(now - Date.parse(data.sentAt)) < 600_000)) return 'The request is older than 10 minutes';
  return null;
}

export const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'article';

const httpsImages = (images) => (Array.isArray(images) ? images : [])
  .filter((i) => typeof i?.url === 'string' && i.url.startsWith('https://'))
  .slice(0, 8)
  .map((i) => ({ slot: String(i.slot || ''), url: i.url, alt: String(i.alt || ''), anchor: i.anchor ? String(i.anchor) : null }));

// Created on demand: this module is loaded by the sign-up email hook, which must not fail if a variable is missing.
const db = () => createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function storageProblem() {
  if (!process.env.VITE_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return 'VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set on the website';
  const { error } = await db().from('mencra_posts').select('id').limit(1);
  if (!error) return null;
  console.error('mencra-content storage:', error.message);
  return 'The blog table is not ready: run supabase/phase67_mencra_blog.sql in Supabase SQL Editor';
}

async function sitemap(res) {
  const { data } = await db().from('mencra_posts').select('slug, updated_at').eq('published', true).limit(5000);
  const urls = (data || []).map((p) => `  <url><loc>${SITE}/blog/${encodeURIComponent(p.slug)}</loc><lastmod>${p.updated_at.slice(0, 10)}</lastmod></url>`);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
}

export default async function mencra(req, res, readRawBody, options) {
  if (req.method === 'GET' && (req.query?.sitemap || req.url?.includes('sitemap'))) return sitemap(res);
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const raw = await readRawBody(req);
  const refused = refusal(raw, req.headers['x-mencra-signature-ed25519'], options);
  if (refused) {
    console.error('mencra-content refused:', refused);
    return res.status(401).json({ error: refused });
  }
  const data = JSON.parse(raw);

  // A test also proves an article could be saved, so a missing table shows up now and not at the first publish.
  if (data.type === 'ping') {
    const problem = await (options?.storageProblem ?? storageProblem)();
    return problem ? res.status(500).json({ error: problem }) : res.status(200).json({ ok: true });
  }
  const id = typeof data.id === 'string' ? data.id.trim() : '';
  if (!id) return res.status(400).json({ error: 'Missing id' });

  try {
    const posts = db().from('mencra_posts');
    if (data.action === 'unpublish') {
      const { error } = await posts.update({ published: false, updated_at: new Date().toISOString() }).eq('id', id);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }
    if (!data.title || typeof data.body !== 'string') return res.status(400).json({ error: 'Missing title or body' });

    // The same id keeps its address; a new article never takes the address of an existing one.
    const { data: existing, error: readError } = await db().from('mencra_posts').select('slug').eq('id', id).maybeSingle();
    if (readError) throw readError;
    let slug = existing?.slug;
    if (!slug) {
      slug = slugify(data.title);
      const { data: taken } = await db().from('mencra_posts').select('id').eq('slug', slug).maybeSingle();
      if (taken || POSTS.some((p) => p.slug === slug)) slug = `${slug}-${slugify(id).slice(-8)}`;
    }
    const { error } = await posts.upsert({
      id, slug, title: String(data.title).slice(0, 200), body_md: data.body, images: httpsImages(data.images),
      published: true, updated_at: new Date().toISOString(),
    });
    if (error) throw error;
    return res.status(200).json({ ok: true, url: `${SITE}/blog/${slug}` });
  } catch (err) {
    console.error('mencra-content:', err.message);
    return res.status(500).json({ error: `Could not save the article${err.code ? ` (database code ${err.code})` : ''}` });
  }
}
