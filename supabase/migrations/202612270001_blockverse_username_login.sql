-- Blockverse username/password account profiles.
create schema if not exists private;

create table if not exists public.blockverse_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  email text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint blockverse_profiles_username_format check (username ~ '^[a-z0-9_]{3,20}$')
);

create unique index if not exists blockverse_profiles_username_lower_uidx
  on public.blockverse_profiles (lower(username));

alter table public.blockverse_profiles enable row level security;
revoke all on public.blockverse_profiles from anon;
grant select, update on public.blockverse_profiles to authenticated;

drop policy if exists "Users can read their own Blockverse profile" on public.blockverse_profiles;
create policy "Users can read their own Blockverse profile"
  on public.blockverse_profiles for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own Blockverse profile" on public.blockverse_profiles;
create policy "Users can update their own Blockverse profile"
  on public.blockverse_profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create or replace function private.handle_new_blockverse_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_username text;
begin
  requested_username := lower(coalesce(new.raw_user_meta_data ->> 'username', ''));
  if requested_username !~ '^[a-z0-9_]{3,20}$' then
    requested_username := 'player_' || substr(replace(new.id::text, '-', ''), 1, 12);
  end if;
  insert into public.blockverse_profiles (user_id, username, email)
  values (new.id, requested_username, new.email)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function private.handle_new_blockverse_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created_blockverse_profile on auth.users;
create trigger on_auth_user_created_blockverse_profile
  after insert on auth.users
  for each row execute function private.handle_new_blockverse_user();

insert into public.blockverse_profiles (user_id, username, email)
select u.id, 'player_' || substr(replace(u.id::text, '-', ''), 1, 12), u.email
from auth.users u
where u.email is not null
on conflict (user_id) do nothing;
