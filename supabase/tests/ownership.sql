-- Run in a TEST Supabase project as postgres, after the foundation migration.
-- All fixtures and writes roll back. Errors fail the check; do not commit it.
begin;
select set_config('lorenest.test_a',gen_random_uuid()::text,true);
select set_config('lorenest.test_b',gen_random_uuid()::text,true);
insert into auth.users(id,aud,role,email) values
 (current_setting('lorenest.test_a')::uuid,'authenticated','authenticated',current_setting('lorenest.test_a')||'@example.invalid'),
 (current_setting('lorenest.test_b')::uuid,'authenticated','authenticated',current_setting('lorenest.test_b')||'@example.invalid');
do $$ begin
 if has_table_privilege('anon','public.ln_records','SELECT') then raise exception 'Anonymous SELECT must be revoked'; end if;
 if has_table_privilege('authenticated','public.ln_capture_devices','SELECT') then raise exception 'Device hashes exposed'; end if;
 if has_table_privilege('authenticated','public.ln_jobs','INSERT') then raise exception 'Direct queue writes allowed'; end if;
 if exists(select 1 from pg_class where oid in ('public.ln_records'::regclass,'public.ln_jobs'::regclass,'public.ln_capture_devices'::regclass,'public.ln_capture_receipts'::regclass) and not relrowsecurity) then raise exception 'RLS missing'; end if;
end $$;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('lorenest.test_a'),'role','authenticated')::text,true);
set local role authenticated;
insert into public.ln_records(owner_id,kind,id,data) values(auth.uid(),'note','rls-fixture','{"id":"rls-fixture","body":"private test"}');
do $$ begin
 if not exists(select 1 from public.ln_records where id='rls-fixture') then raise exception 'Owner cannot read own data'; end if;
 begin
  update public.ln_records set owner_id=current_setting('lorenest.test_b')::uuid where id='rls-fixture';
  raise exception 'Changing ownership was allowed';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('lorenest.test_b'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare n integer; begin
 if exists(select 1 from public.ln_records where id='rls-fixture') then raise exception 'Cross-user read'; end if;
 update public.ln_records set data='{"id":"rls-fixture","body":"overwritten"}' where id='rls-fixture';
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Cross-user update'; end if;
 delete from public.ln_records where id='rls-fixture';
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Cross-user delete'; end if;
 begin
  insert into public.ln_records(owner_id,kind,id,data) values(current_setting('lorenest.test_a')::uuid,'note','forged','{"id":"forged"}');
  raise exception 'Cross-user insert';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
rollback;
