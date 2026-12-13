-- BLOCKVERSE wallet: fictional in-game currencies only.
create table if not exists public.blockverse_wallets (
 user_id uuid primary key references auth.users(id) on delete cascade,
 tix bigint not null default 100 check(tix>=0),
 b_robux bigint not null default 0 check(b_robux>=0),
 avatar_rig text not null default 'R6' check(avatar_rig in ('R6','R15')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.blockverse_wallets enable row level security;
drop policy if exists "Users can read their own BLOCKVERSE wallet" on public.blockverse_wallets;
create policy "Users can read their own BLOCKVERSE wallet" on public.blockverse_wallets
 for select to authenticated using(auth.uid()=user_id);
create or replace function public.bv_create_wallet_for_new_user()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.blockverse_wallets(user_id) values(new.id) on conflict(user_id) do nothing;
 return new;
end; $$;
drop trigger if exists bv_auth_user_wallet on auth.users;
create trigger bv_auth_user_wallet after insert on auth.users
 for each row execute function public.bv_create_wallet_for_new_user();
insert into public.blockverse_wallets(user_id) select id from auth.users on conflict(user_id) do nothing;
create or replace function public.bv_get_wallet()
returns table(tix bigint,b_robux bigint,avatar_rig text)
language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 insert into public.blockverse_wallets(user_id) values(auth.uid()) on conflict do nothing;
 return query select w.tix,w.b_robux,w.avatar_rig from public.blockverse_wallets w where w.user_id=auth.uid();
end; $$;
create or replace function public.bv_convert_tix(p_tix bigint)
returns table(tix bigint,b_robux bigint,avatar_rig text)
language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if p_tix is null or p_tix<10 or p_tix>1000000000 or mod(p_tix,10)<>0 then raise exception 'Enter Tix in multiples of 10.'; end if;
 update public.blockverse_wallets w set tix=w.tix-p_tix,b_robux=w.b_robux+(p_tix/10),updated_at=now()
 where w.user_id=auth.uid() and w.tix>=p_tix;
 if not found then raise exception 'Not enough Tix.'; end if;
 return query select w.tix,w.b_robux,w.avatar_rig from public.blockverse_wallets w where w.user_id=auth.uid();
end; $$;
create or replace function public.bv_set_avatar_rig(p_rig text)
returns text language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if p_rig not in ('R6','R15') then raise exception 'Choose R6 or R15.'; end if;
 update public.blockverse_wallets set avatar_rig=p_rig,updated_at=now() where user_id=auth.uid();
 if not found then raise exception 'Wallet not found. Refresh and try again.'; end if;
 return p_rig;
end; $$;
revoke all on function public.bv_get_wallet() from public;
revoke all on function public.bv_convert_tix(bigint) from public;
revoke all on function public.bv_set_avatar_rig(text) from public;
grant execute on function public.bv_get_wallet() to authenticated;
grant execute on function public.bv_convert_tix(bigint) to authenticated;
grant execute on function public.bv_set_avatar_rig(text) to authenticated;
