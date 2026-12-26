-- Hybrid platform catalog migration.
-- Run after published_games.sql in Supabase SQL Editor.

alter table public.published_games
  add column if not exists platform text not null default 'blockverse',
  add column if not exists roblox_universe_id text,
  add column if not exists roblox_place_id text,
  add column if not exists thumbnail_url text,
  add column if not exists creator_id uuid references auth.users(id) on delete set null;

alter table public.published_games
  drop constraint if exists published_games_platform_check;
alter table public.published_games
  add constraint published_games_platform_check
  check (platform in ('blockverse', 'roblox'));

alter table public.published_games
  drop constraint if exists published_games_roblox_ids_check;
alter table public.published_games
  add constraint published_games_roblox_ids_check
  check (
    (platform = 'blockverse')
    or (
      platform = 'roblox'
      and roblox_universe_id ~ '^[0-9]+$'
      and roblox_place_id ~ '^[0-9]+$'
    )
  );

create index if not exists published_games_platform_created_idx
  on public.published_games (platform, created_at desc);

-- Public discovery remains read-only. Writes stay behind the trusted server.
