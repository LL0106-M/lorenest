-- Apply after cloud-runtime.sql and auth-runtime.sql. Incremental; existing records are kept.
begin;
alter table public.ln_records drop constraint ln_records_kind_check;
alter table public.ln_records add constraint ln_records_kind_check check(kind in ('item','note','feed','folder'));
alter table public.ln_records add constraint ln_folder_shape check(kind<>'folder' or (
 jsonb_typeof(data->'name') is not distinct from 'string' and length(trim(data->>'name')) between 1 and 40
 and data ? 'parentId' and jsonb_typeof(data->'parentId') in ('null','string')));

alter function public.ln_cloud_command(uuid,text,jsonb) rename to ln_cloud_command_base;
create function public.ln_cloud_command(o uuid,operation text,p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare result jsonb; f record; cursor_id text; seen text[];
begin
 -- The base function holds an owner-scoped transaction lock. Validation and writes are atomic.
 result=public.ln_cloud_command_base(o,operation,p);
 if operation='snapshot' then
  return result||jsonb_build_object('folders',coalesce((select jsonb_agg(data order by created_at) from public.ln_records where owner_id=o and kind='folder'),'[]'::jsonb));
 end if;
 if operation='mutate' then
  if (select count(*) from public.ln_records where owner_id=o and kind='folder')>200 then raise exception '最多创建 200 个文件夹'; end if;
  if exists(select 1 from public.ln_records where owner_id=o and kind='folder' group by data->>'parentId',trim(data->>'name') having count(*)>1) then raise exception '同一目录下已有这个名称'; end if;
  for f in select id,data from public.ln_records where owner_id=o and kind='folder' loop
   seen=array[]::text[];cursor_id=f.id;
   while cursor_id is not null loop
    if cursor_id=any(seen) then raise exception '不能移动到自己或子文件夹中'; end if;
    seen=array_append(seen,cursor_id);
    if cardinality(seen)>8 then raise exception '文件夹最多支持 8 层'; end if;
    select data->>'parentId' into cursor_id from public.ln_records where owner_id=o and kind='folder' and id=cursor_id;
    if not found then raise exception '上级文件夹不存在'; end if;
   end loop;
  end loop;
  if exists(select 1 from public.ln_records r where r.owner_id=o and r.kind in ('item','note') and r.data->>'folderId' is not null and not exists(select 1 from public.ln_records target_folder where target_folder.owner_id=o and target_folder.kind='folder' and target_folder.id=r.data->>'folderId')) then raise exception '目标文件夹不存在，请刷新后重试'; end if;
 end if;
 return result;
end $$;
revoke all on function public.ln_cloud_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.ln_cloud_command(uuid,text,jsonb) to service_role;
commit;
