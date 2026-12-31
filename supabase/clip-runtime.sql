-- Incremental: apply after folders/capture/image runtimes, once.
-- Browser clips can complete an empty bookmark without replacing user content.
begin;
alter function public.ln_cloud_command(uuid,text,jsonb) rename to ln_cloud_command_before_clip;
create function public.ln_cloud_command(o uuid,operation text,p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
<<clip>>
declare result jsonb; saved jsonb; updated jsonb; job_id uuid;
begin
 -- Includes receipt validation and the owner transaction lock.
 result=public.ln_cloud_command_before_clip(o,operation,p);
 if operation='capture' and result->>'duplicate'='true' and p->'item'->>'provenance'='clip'
 and (length(trim(coalesce(p->'item'->>'body','')))>0 or coalesce(jsonb_array_length(p->'item'->'images'),0)>0) then
  select data into saved from public.ln_records where owner_id=o and kind='item' and id=result->>'itemId' for update;
  -- Existing text, OCR evidence, notes and manual edits must not be overwritten.
  if saved is not null and length(trim(coalesce(saved->>'body','')))=0 then
   updated=saved||jsonb_build_object('title',p->'item'->>'title','body',p->'item'->>'body',
    'images',p->'item'->'images','imageCount',coalesce(p->'item'->'imageCount',to_jsonb(jsonb_array_length(p->'item'->'images'))),
    'cover',p->'item'->>'cover','coverage',p->'item'->>'coverage','provenance','clip',
    'status',p->'item'->>'status','summary','','tags','[]'::jsonb,'imageReadRefs','',
    'imageText','','imageReadStatus','pending','analysisStatus','pending','message','已从浏览器补入图文，等待整理');
   update public.ln_jobs set status='cancelled',lease_until=null,lease_token=null,message='已由浏览器补全资料',updated_at=now()
    where owner_id=o and item_id=result->>'itemId' and status in ('queued','running','retry');
   perform public.ln_cloud_command_before_clip(o,'mutate',jsonb_build_object('changes',jsonb_build_array(jsonb_build_object(
    'kind','item','id',result->>'itemId','before',saved,'after',updated,'source_key',p->>'source_key'))));
   perform public.ln_cloud_command_before_clip(o,'retry',jsonb_build_object('id',result->>'itemId','analyze',p->'analyze'));
   select id into job_id from public.ln_jobs where owner_id=o and item_id=result->>'itemId' and status='queued' order by created_at desc limit 1;
   result=jsonb_build_object('itemId',result->>'itemId','jobId',job_id,'duplicate',false,'enriched',true,'message','已补全原收藏，后台继续识别图片与整理');
   update public.ln_capture_receipts as receipt set result=clip.result
    where receipt.owner_id=o and receipt.client_id='web' and receipt.request_id=p->>'requestId';
  end if;
 end if;
 return result;
end $$;
revoke all on function public.ln_cloud_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.ln_cloud_command(uuid,text,jsonb) to service_role;
commit;
