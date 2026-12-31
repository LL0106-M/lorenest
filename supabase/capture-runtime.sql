-- Incremental: apply after folders-runtime.sql. Keep existing owner isolation and capture transactions.
begin;
create or replace function public.ln_device_command(o uuid,operation text,p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare device public.ln_capture_devices; result jsonb;
begin
 if o is null then raise exception '缺少用户'; end if;
 insert into public.ln_owner_state(owner_id) values(o) on conflict do nothing;
 perform 1 from public.ln_owner_state where owner_id=o for update;
 if operation='list' then
  return jsonb_build_object('devices',coalesce((select jsonb_agg(jsonb_build_object('id',id,'label',label,'createdAt',created_at) order by created_at desc) from public.ln_capture_devices where owner_id=o),'[]'::jsonb));
 elsif operation='issue' then
  if (select count(*) from public.ln_capture_devices where owner_id=o)>=20 then raise exception '最多连接 20 个设备，请先撤销旧设备'; end if;
  if p->>'hash' is null or p->>'hash' !~ '^[a-f0-9]{64}$' then raise exception '凭证格式不正确'; end if;
  insert into public.ln_capture_devices(owner_id,label,token_hash) values(o,p->>'label',p->>'hash') returning * into device;
  return jsonb_build_object('id',device.id,'label',device.label);
 elsif operation='revoke' then
  delete from public.ln_capture_devices where owner_id=o and id=(p->>'id')::uuid;
  return 'true'::jsonb;
 elsif operation='capture' then
  -- Recheck under the same owner lock as revocation; a stale authorization cannot submit.
  select * into device from public.ln_capture_devices where owner_id=o and id=(p->>'deviceId')::uuid and token_hash=p->>'hash';
  if not found then raise exception '设备凭证无效或已撤销，请重新连接'; end if;
  -- ':' cannot occur in a browser-supplied requestId, so web and device receipts cannot collide.
  result=public.ln_cloud_command(o,'capture',(p->'capture')||jsonb_build_object('requestId','device:'||device.id::text||':'||(p->'capture'->>'requestId')));
  return result;
 end if;
 raise exception '不支持的设备操作';
end $$;
revoke all on function public.ln_device_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.ln_device_command(uuid,text,jsonb) to service_role;

-- Select a bounded, fair set of owners with runnable jobs, without exposing queued content.
create or replace function public.ln_due_owners(batch_size integer default 8)
returns table(owner_id uuid) language sql security invoker set search_path=public,pg_temp as $$
 select j.owner_id from public.ln_jobs j
 where ((j.status in ('queued','retry') and j.next_run<=now()) or (j.status='running' and j.lease_until<now()))
 and not exists(select 1 from public.ln_jobs active where active.owner_id=j.owner_id and active.status='running' and active.lease_until>now())
 and not exists(select 1 from public.ln_owner_state s where s.owner_id=j.owner_id and s.ai_until>now())
 group by j.owner_id order by min(j.updated_at) limit greatest(1,least(coalesce(batch_size,8),20));
$$;
revoke all on function public.ln_due_owners(integer) from public,anon,authenticated;
grant execute on function public.ln_due_owners(integer) to service_role;
create index if not exists ln_jobs_dispatch on public.ln_jobs(status,next_run,lease_until,owner_id) where status in ('queued','retry','running');
commit;
