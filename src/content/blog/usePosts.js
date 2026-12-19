// The blog's articles: the ones written in posts.js plus the ones MenCra published (table mencra_posts).
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { POSTS } from './posts';
import { toPost } from './markdown';

export default function usePosts() {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    let alive = true;
    // If the table is missing or unreachable, the written articles still show.
    supabase.from('mencra_posts').select('slug, title, body_md, images, created_at').eq('published', true).order('created_at', { ascending: false }).limit(200)
      .then(({ data }) => { if (alive) setRows(data || []); }, () => { if (alive) setRows([]); });
    return () => { alive = false; };
  }, []);
  const posts = useMemo(() => [...POSTS, ...(rows || []).map(toPost)].sort((a, b) => b.date.localeCompare(a.date)), [rows]);
  return { posts, loading: rows === null };
}
