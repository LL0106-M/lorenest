-- Service-only support for invite beta authentication; no credentials or OTPs stored here.
begin;
create table public.ln_profiles (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 username text not null unique check(username ~ '^[a-z][a-z0-9_]{2,23}$'),
 created_at timestamptz not null default now()
);
create table public.ln_web_sessions (
 token_hash text primary key check(length(token_hash)=64),
 owner_id uuid not null references auth.users(id) on delete cascade,
 expires_at timestamptz not null
);
create index ln_web_sessions_owner on public.ln_web_sessions(owner_id);
create table public.ln_auth_limits (
 key text primary key,
 started_at timestamptz not null default now(),
 attempts integer not null default 0,
 last_at timestamptz not null default '-infinity'
);
alter table public.ln_profiles enable row level security;
alter table public.ln_web_sessions enable row level security;
alter table public.ln_auth_limits enable row level security;
revoke all on public.ln_profiles, public.ln_web_sessions, public.ln_auth_limits from public,anon,authenticated;
grant all on public.ln_profiles, public.ln_web_sessions, public.ln_auth_limits to service_role;
-- Prevent bypassing server validation/quotas by writing directly through the Data API.
revoke insert,update,delete on public.ln_records from authenticated;

create or replace function public.ln_auth_throttle(identifier text, action text)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare g ln_auth_limits; e ln_auth_limits; k text; lim integer; period interval;
begin
 if length(identifier)>254 or action not in ('send','verify','login') then return false; end if;
 -- Global row is always locked first to serialize counters across replicas.
 insert into ln_auth_limits(key) values('global:'||action) on conflict do nothing;
 select * into g from ln_auth_limits where key='global:'||action for update;
 if g.started_at<=now()-interval '1 hour' then g.attempts=0;g.started_at=now();end if;
 if g.attempts >= (case when action='send' then 100 else 1000 end) then return false;end if;
 update ln_auth_limits set attempts=g.attempts+1,started_at=g.started_at,last_at=now() where key=g.key;
 k=action||':'||identifier; lim=case when action='send' then 10 else 10 end;
 period=case when action='send' then interval '1 hour' else interval '15 minutes' end;
 insert into ln_auth_limits(key) values(k) on conflict do nothing;
 select * into e from ln_auth_limits where key=k for update;
 if e.started_at<=now()-period then e.attempts=0;e.started_at=now();end if;
 if e.attempts>=lim or (action='send' and e.last_at>now()-interval '60 seconds') then return false;end if;
 update ln_auth_limits set attempts=e.attempts+1,started_at=e.started_at,last_at=now() where key=k;
 delete from ln_auth_limits where last_at<now()-interval '2 days' and key not like 'global:%';
 return true;
end $$;
revoke all on function public.ln_auth_throttle(text,text) from public,anon,authenticated;
grant execute on function public.ln_auth_throttle(text,text) to service_role;
commit;
