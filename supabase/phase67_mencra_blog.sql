-- Articles published to /blog by MenCra (POST /api/mencra-content). Run once in Supabase → SQL Editor.
create table if not exists public.mencra_posts (
  id         text primary key,
  slug       text not null unique,
  title      text not null,
  body_md    text not null default '',
  images     jsonb not null default '[]',
  published  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.mencra_posts enable row level security;

-- Anyone may read what is published. Only the server (service role) writes.
drop policy if exists "published mencra posts are public" on public.mencra_posts;
create policy "published mencra posts are public" on public.mencra_posts
  for select to anon, authenticated using (published);
