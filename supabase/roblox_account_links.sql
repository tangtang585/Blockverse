-- Roblox account linking for Blockverse.
-- Run after published_games.sql and hybrid_platform.sql.

create table if not exists public.roblox_account_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  roblox_user_id text not null unique check (roblox_user_id ~ '^[0-9]+$'),
  username text not null,
  display_name text not null default '',
  profile_url text not null,
  avatar_url text,
  linked_at timestamptz not null default now()
);

alter table public.roblox_account_links enable row level security;

drop policy if exists "Users can view their own Roblox link" on public.roblox_account_links;
create policy "Users can view their own Roblox link"
  on public.roblox_account_links for select
  to authenticated
  using (auth.uid() = user_id);

-- No client-side insert/update/delete policies. The server validates Supabase
-- sessions and completes Roblox OAuth before writing with its private service key.
