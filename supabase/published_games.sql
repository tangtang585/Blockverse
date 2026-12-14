-- Run this once in Supabase Dashboard -> SQL Editor.
create table if not exists public.published_games (
  id text primary key,
  name text not null check (char_length(name) between 1 and 60),
  description text not null default '',
  world jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists published_games_created_at_idx
  on public.published_games (created_at desc);
alter table public.published_games enable row level security;
drop policy if exists "Anyone can view published games" on public.published_games;
create policy "Anyone can view published games"
  on public.published_games for select
  to anon, authenticated
  using (true);
-- Do not add public insert/update/delete policies. The Render server uses
-- SUPABASE_SERVICE_ROLE_KEY privately for publishing and can bypass RLS.
