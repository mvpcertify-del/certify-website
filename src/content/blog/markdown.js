// Markdown → the block list the blog pages render (see posts.js). Only text goes through, so no HTML or script can.

const safeHref = (href) => (/^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(href) ? href : null);

/** Keeps **bold** and [links](url) for RichText; unsafe links become their words, images and other marks are dropped. */
export const inline = (s) => String(s)
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, (_, words, href) => (safeHref(href) ? `[${words}](${href})` : words))
  .replace(/__(.+?)__/g, '**$1**')
  .replace(/`([^`]+)`/g, '$1')
  .trim();

export const plain = (s) => inline(s).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*+/g, '');

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c));

export function toBlocks(md, title = '') {
  const lines = String(md || '').replace(/\r/g, '').split('\n');
  const blocks = [];
  let para = [];
  const flush = () => { const x = inline(para.join(' ')); if (x) blocks.push({ t: 'p', x }); para = []; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    const item = line.match(/^([-*+]|\d+[.)])\s+(.*)$/);
    if (!line || /^([-*_])\1{2,}$/.test(line) || line.startsWith('```')) flush();
    else if (heading) {
      flush();
      const x = plain(heading[2]);
      // The page already shows the title as its headline.
      if (x && !(blocks.length === 0 && x.toLowerCase() === title.toLowerCase())) blocks.push({ t: heading[1].length <= 2 ? 'h2' : 'h3', x });
    } else if (item) {
      flush();
      const t = /\d/.test(item[1]) ? 'ol' : 'ul';
      const last = blocks[blocks.length - 1];
      if (last?.t === t) last.items.push(inline(item[2])); else blocks.push({ t, items: [inline(item[2])] });
    } else if (line.startsWith('>')) {
      flush();
      blocks.push({ t: 'note', x: inline(line.replace(/^>\s*/, '')) });
    } else if (line.startsWith('|') && /^\|?[\s:|-]+\|?$/.test((lines[i + 1] || '').trim()) && (lines[i + 1] || '').includes('-')) {
      flush();
      const head = cells(line).map(plain);
      const rows = [];
      for (i += 2; i < lines.length && lines[i].trim().startsWith('|'); i++) rows.push(cells(lines[i]));
      i--;
      blocks.push({ t: 'table', head, rows });
    } else para.push(line);
  }
  flush();
  return blocks;
}

/** A row of mencra_posts as a blog post. */
export function toPost(row) {
  const body = toBlocks(row.body_md, row.title);
  const images = Array.isArray(row.images) ? row.images : [];
  const hero = images.find((i) => i.slot === 'hero') || null;
  for (const image of images) {
    if (image === hero) continue;
    const at = body.findIndex((b) => (b.t === 'h2' || b.t === 'h3') && image.anchor && b.x.toLowerCase() === plain(image.anchor.replace(/^#+\s*/, '')).toLowerCase());
    body.splice(at < 0 ? body.length : at + 1, 0, { t: 'img', src: image.url, alt: image.alt });
  }
  const first = plain(body.find((b) => b.t === 'p')?.x || '');
  return {
    slug: row.slug,
    title: row.title,
    excerpt: first.length > 160 ? `${first.slice(0, 157).trim()}…` : first,
    category: 'insights',
    date: row.created_at.slice(0, 10),
    minutes: Math.max(1, Math.round(String(row.body_md).split(/\s+/).length / 200)),
    image: hero,
    body,
  };
}
