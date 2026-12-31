-- Apply after the foundation migration. Pre-release runtime; service_role only.
begin;
alter table public.ln_records add column if not exists source_key text;
create unique index if not exists ln_record_source on public.ln_records(owner_id,source_key) where kind='item' and source_key is not null;
create table if not exists public.ln_owner_state (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 revision bigint not null default 0,
 ai_day date not null default current_date,
 ai_count integer not null default 0,
 ai_until timestamptz,
 ai_token uuid
);
alter table public.ln_owner_state enable row level security;
revoke all on public.ln_owner_state from public,anon,authenticated;
grant all on public.ln_owner_state to service_role;

create or replace function public.ln_cloud_command(o uuid, operation text, p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare s public.ln_owner_state; j public.ln_jobs; r jsonb; c jsonb; d jsonb; existing_id text; receipt public.ln_capture_receipts; token uuid;
begin
 if o is null then raise exception '缺少用户'; end if;
 insert into public.ln_owner_state(owner_id) values(o) on conflict do nothing;
 select * into s from public.ln_owner_state where owner_id=o for update;
 if operation='snapshot' then
  return jsonb_build_object('version',2,'revision',s.revision,'cloud',true,
   'items',coalesce((select jsonb_agg(data order by created_at desc) from public.ln_records where owner_id=o and kind='item'),'[]'::jsonb),
   'notes',coalesce((select jsonb_agg(data order by created_at desc) from public.ln_records where owner_id=o and kind='note'),'[]'::jsonb),
   'feeds','[]'::jsonb,'jobs',coalesce((select jsonb_agg(x) from (select id,kind,item_id as "itemId",status,phase,message,extract(epoch from created_at)*1000 as "createdAt",extract(epoch from updated_at)*1000 as "updatedAt",coalesce(payload->>'title','整理任务') as title from public.ln_jobs where owner_id=o order by created_at desc limit 100)x),'[]'::jsonb));
 elsif operation='mutate' then
  for c in select * from jsonb_array_elements(p->'changes') loop
   select data into d from public.ln_records where owner_id=o and kind=c->>'kind' and id=c->>'id';
   if coalesce(d,'null'::jsonb) is distinct from c->'before' then raise exception '资料已变化，请刷新后重试'; end if;
   if c->'after'='null'::jsonb then
    delete from public.ln_records where owner_id=o and kind=c->>'kind' and id=c->>'id';
    if c->>'kind'='item' then update public.ln_jobs set status='cancelled',message='来源已删除',updated_at=now() where owner_id=o and item_id=c->>'id' and status in ('queued','retry','running'); end if;
   else
    insert into public.ln_records(owner_id,kind,id,data,source_key) values(o,c->>'kind',c->>'id',c->'after',c->>'source_key') on conflict(owner_id,kind,id) do update set data=excluded.data,source_key=excluded.source_key,revision=ln_records.revision+1;
   end if;
  end loop;
 elsif operation='capture' then
  select * into receipt from public.ln_capture_receipts where owner_id=o and client_id='web' and request_id=p->>'requestId';
  if found then
   if receipt.fingerprint<>p->>'fingerprint' then raise exception '请求编号已用于其他内容'; end if;
   if not exists(select 1 from public.ln_records where owner_id=o and kind='item' and id=receipt.result->>'itemId') then raise exception '收藏已删除，请重新收集'; end if;
   return receipt.result;
  end if;
  select id into existing_id from public.ln_records where owner_id=o and kind='item' and source_key=p->>'source_key';
  if found then
   r=jsonb_build_object('itemId',existing_id,'duplicate',true,'message','已经收下过，保留现有正文与想法');
  else
   insert into public.ln_records(owner_id,kind,id,data,source_key) values(o,'item',p->'item'->>'id',p->'item',p->>'source_key');
   insert into public.ln_jobs(owner_id,kind,item_id,payload) values(o,'entry',p->'item'->>'id',jsonb_build_object('analyze',p->'analyze','title',p->'item'->>'title')) returning * into j;
   r=jsonb_build_object('itemId',j.item_id,'jobId',j.id,'duplicate',false,'message','已收下，后台继续读取与整理');
  end if;
  delete from public.ln_capture_receipts where owner_id=o and created_at<now()-interval '30 days';
  if (select count(*) from public.ln_capture_receipts where owner_id=o)>=10000 then raise exception '收集次数过多，请稍后再试'; end if;
  insert into public.ln_capture_receipts values(o,'web',p->>'requestId',p->>'fingerprint',r,now());
 elsif operation='retry' then
  select data into d from public.ln_records where owner_id=o and kind='item' and id=p->>'id';
  if not found then raise exception '来源不存在'; end if;
  if exists(select 1 from public.ln_jobs where owner_id=o and item_id=p->>'id' and status in ('queued','retry','running')) then raise exception '资料正在处理'; end if;
  insert into public.ln_jobs(owner_id,kind,item_id,payload) values(o,'entry',p->>'id',jsonb_build_object('analyze',p->'analyze','title',d->>'title'));
 elsif operation='claim' then
  if exists(select 1 from public.ln_jobs where owner_id=o and status='running' and lease_until>now()) then return 'null'::jsonb; end if;
  select * into j from public.ln_jobs where owner_id=o and ((status in ('queued','retry') and next_run<=now()) or (status='running' and lease_until<now())) order by created_at limit 1 for update;
  if not found then return 'null'::jsonb; end if;
  if j.attempts>=3 then update public.ln_jobs set status='failed',message='多次中断，请手动重试',updated_at=now() where owner_id=o and id=j.id; update public.ln_owner_state set revision=revision+1 where owner_id=o; return 'null'::jsonb; end if;
  update public.ln_jobs set status='running',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '180 seconds',message='正在整理',updated_at=now() where owner_id=o and id=j.id returning * into j;
  update public.ln_owner_state set revision=revision+1 where owner_id=o;
  return to_jsonb(j);
 elsif operation in ('stage','finish') then
  select * into j from public.ln_jobs where owner_id=o and id=(p->>'id')::uuid and status='running' and lease_token=(p->>'token')::uuid and lease_until>now() for update;
  if not found then return 'false'::jsonb; end if;
  select data into d from public.ln_records where owner_id=o and kind='item' and id=j.item_id;
  if d is null or (p ? 'expected' and (d->>'body' is distinct from p->'expected'->>'body' or d->>'title' is distinct from p->'expected'->>'title' or d->>'topic' is distinct from p->'expected'->>'topic')) then
   update public.ln_jobs set status='needs_input',message='来源已变化，未覆盖修改；可手动重试',updated_at=now() where owner_id=o and id=j.id;
   update public.ln_owner_state set revision=revision+1 where owner_id=o;
   return 'false'::jsonb;
  end if;
  if p ? 'patch' then update public.ln_records set data=data||(p->'patch'),revision=revision+1 where owner_id=o and kind='item' and id=j.item_id; end if;
  if operation='stage' then update public.ln_jobs set phase='analyze',message='原文已保存，等待 AI',updated_at=now() where owner_id=o and id=j.id;
  else update public.ln_jobs set status=p->>'status',message=left(p->>'message',500),next_run=now()+interval '30 seconds',updated_at=now(),lease_until=null where owner_id=o and id=j.id;
  end if;
 elsif operation='cancel' then
  update public.ln_jobs set status='cancelled',message='已取消，已保存资料保留',updated_at=now() where owner_id=o and id=(p->>'id')::uuid and status in ('queued','retry','running');
 elsif operation='ai_acquire' then
  if s.ai_until>now() then raise exception 'AI 正在处理其他请求，请稍后重试'; end if;
  if s.ai_day=current_date and s.ai_count>=50 then raise exception '已达到每天 50 次模型调用上限'; end if;
  token=gen_random_uuid();
  update public.ln_owner_state set ai_day=current_date,ai_count=case when ai_day=current_date then ai_count+1 else 1 end,ai_token=token,ai_until=now()+interval '120 seconds' where owner_id=o;
  return to_jsonb(token);
 elsif operation='ai_release' then
  update public.ln_owner_state set ai_until=null,ai_token=null where owner_id=o and ai_token=(p->>'token')::uuid;
  return 'true'::jsonb;
 else raise exception '不支持的操作';
 end if;
 if (select coalesce(sum(octet_length(data::text)),0) from public.ln_records where owner_id=o)>2000000 then raise exception '私人测试版资料总量超过 2 MB，请先导出并精简资料'; end if;
 if (select count(*) from public.ln_records where owner_id=o)>2000 then raise exception '资料超过 2000 条上限'; end if;
 if (select count(*) from public.ln_jobs where owner_id=o and status in ('queued','retry','running'))>100 then raise exception '待处理任务超过 100 条'; end if;
 delete from public.ln_jobs where owner_id=o and id in (select id from public.ln_jobs where owner_id=o and status in ('done','cancelled','failed','needs_input') order by created_at desc offset 100);
 update public.ln_owner_state set revision=revision+1 where owner_id=o;
 return coalesce(r,'true'::jsonb);
end $$;
revoke all on function public.ln_cloud_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.ln_cloud_command(uuid,text,jsonb) to service_role;
commit;
