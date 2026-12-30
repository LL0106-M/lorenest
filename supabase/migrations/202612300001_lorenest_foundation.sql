-- Foundation only: apply to a new Supabase project using migrations or SQL Editor.
-- Existing SQLite data is not moved by this migration.
begin;

create table public.ln_records (
 owner_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check (kind in ('item','note','feed')),
 id text not null check (length(id) between 1 and 200),
 data jsonb not null check (jsonb_typeof(data)='object' and octet_length(data::text)<=500000 and jsonb_typeof(data->'id') is not distinct from 'string' and data->>'id'=id),
 revision bigint not null default 1 check (revision>0),
 created_at timestamptz not null default now(),
 primary key(owner_id,kind,id)
);
alter table public.ln_records enable row level security;
create policy records_owner on public.ln_records to authenticated
 using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
revoke all on public.ln_records from public,anon,authenticated;
grant select,insert,update,delete on public.ln_records to authenticated;
grant all on public.ln_records to service_role;

-- Queue writes/claims are reserved for future authenticated server RPCs/workers.
create table public.ln_jobs (
 owner_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null default gen_random_uuid(),
 kind text not null check (kind in ('entry','file','feed')),
 item_id text,
 payload jsonb not null check (jsonb_typeof(payload)='object'),
 status text not null default 'queued' check(status in ('queued','running','retry','done','failed','needs_input','cancelled')),
 phase text not null default 'extract' check(phase in ('extract','analyze')),
 attempts integer not null default 0 check(attempts>=0),
 next_run timestamptz not null default now(),
 lease_until timestamptz,
 lease_token uuid,
 message text not null default '',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(owner_id,id)
);
create index ln_jobs_due on public.ln_jobs(status,next_run);
alter table public.ln_jobs enable row level security;
-- The payload can contain full imported files, so it is not exposed to clients.
revoke all on public.ln_jobs from public,anon,authenticated;
grant all on public.ln_jobs to service_role;

create table public.ln_capture_devices (
 owner_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null default gen_random_uuid(),
 label text not null check(length(label) between 1 and 80),
 token_hash text not null unique,
 created_at timestamptz not null default now(),
 primary key(owner_id,id)
);
alter table public.ln_capture_devices enable row level security;
revoke all on public.ln_capture_devices from public,anon,authenticated;
grant all on public.ln_capture_devices to service_role;

create table public.ln_capture_receipts (
 owner_id uuid not null references auth.users(id) on delete cascade,
 client_id text not null,
 request_id text not null,
 fingerprint text not null,
 result jsonb not null,
 created_at timestamptz not null default now(),
 primary key(owner_id,client_id,request_id)
);
alter table public.ln_capture_receipts enable row level security;
revoke all on public.ln_capture_receipts from public,anon,authenticated;
grant all on public.ln_capture_receipts to service_role;

commit;
