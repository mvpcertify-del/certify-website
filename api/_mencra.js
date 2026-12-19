// MenCra (mencra.com) publishes blog articles here: POST /api/mencra-content, plus /sitemap-mencra.xml.
// Both are rewritten to api/auth-email-hook (?fn=mencra), because the plan's serverless function limit is reached.
// Environment: MENCRA_WEBHOOK_SECRET, VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Table: supabase/phase67_mencra_blog.sql

import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { POSTS } from '../src/content/blog/posts.js';

const SITE = 'https://certify.cx';

export function validSignature(raw, header, secret) {
  const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`);
  const got = Buffer.from(String(header || ''));
  return got.length === expected.length && timingSafeEqual(got, expected);
}

export const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'article';

const httpsImages = (images) => (Array.isArray(images) ? images : [])
  .filter((i) => typeof i?.url === 'string' && i.url.startsWith('https://'))
  .slice(0, 8)
  .map((i) => ({ slot: String(i.slot || ''), url: i.url, alt: String(i.alt || ''), anchor: i.anchor ? String(i.anchor) : null }));

// Created on demand: this module is loaded by the sign-up email hook, which must not fail if a variable is missing.
const db = () => createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function sitemap(res) {
  const { data } = await db().from('mencra_posts').select('slug, updated_at').eq('published', true).limit(5000);
  const urls = (data || []).map((p) => `  <url><loc>${SITE}/blog/${encodeURIComponent(p.slug)}</loc><lastmod>${p.updated_at.slice(0, 10)}</lastmod></url>`);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
}

export default async function mencra(req, res, readRawBody) {
  if (req.method === 'GET' && (req.query?.sitemap || req.url?.includes('sitemap'))) return sitemap(res);
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const secret = process.env.MENCRA_WEBHOOK_SECRET;
  if (!secret) return res.status(500).json({ error: 'MENCRA_WEBHOOK_SECRET is not set' });

  const raw = await readRawBody(req);
  if (!validSignature(raw, req.headers['x-mencra-signature'], secret)) return res.status(401).json({ error: 'Invalid signature' });

  let data;
  try { data = JSON.parse(raw); } catch { return res.status(400).json({ error: 'Invalid JSON' }); }
  if (data.type === 'ping') return res.status(200).json({ ok: true });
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
    return res.status(500).json({ error: 'Could not save the article' });
  }
}
