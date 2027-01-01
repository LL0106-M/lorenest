-- Apply after clip-runtime.sql. Safe to reapply; preserves the original delegate.
begin;
create or replace function public.ln_cloud_command(o uuid,operation text,p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
<<clip>>
declare result jsonb; saved jsonb; updated jsonb; job_id uuid;
 add_body boolean; add_images boolean; incoming_images jsonb;
begin
 -- Receipt validation and owner lock are shared with the existing capture path.
 result=public.ln_cloud_command_before_clip(o,operation,p);
 if operation='capture' and result->>'duplicate'='true' and p->'item'->>'provenance'='clip' then
  select data into saved from public.ln_records where owner_id=o and kind='item' and id=result->>'itemId' for update;
  if saved is null then return result; end if;
  incoming_images=coalesce(p->'item'->'images','[]'::jsonb);
  add_body=length(trim(coalesce(saved->>'body','')))=0 and length(trim(coalesce(p->'item'->>'body','')))>0;
  -- Repair missing images, or failed URL downloads with actual browser bytes.
  -- Never automatically replace existing OCR evidence or successfully saved images.
  add_images=jsonb_array_length(incoming_images)>0 and length(coalesce(saved->>'imageText',''))=0 and (
   coalesce(jsonb_array_length(saved->'images'),0)=0 or (
    coalesce(saved->>'imageReadStatus','')='failed' and incoming_images is distinct from saved->'images'
    and not exists(select 1 from jsonb_array_elements_text(incoming_images) image where image not like 'data:image/%')
   )
  );
  if not (add_body or add_images) then return result; end if;
  updated=saved;
  if add_body then
   updated=updated||jsonb_build_object('title',p->'item'->>'title','body',p->'item'->>'body',
    'coverage',p->'item'->>'coverage','provenance','clip','status',p->'item'->>'status');
  end if;
  if add_images then
   updated=updated||jsonb_build_object('images',incoming_images,
    'imageCount',greatest(jsonb_array_length(incoming_images),coalesce((p->'item'->>'imageCount')::integer,0),coalesce((saved->>'imageCount')::integer,0)),
    'cover',incoming_images->>0,'imageReadRefs','','imageText','','imageReadStatus','pending');
  end if;
  updated=updated||jsonb_build_object('summary','','tags','[]'::jsonb,'analysisStatus','pending','message','已从浏览器补入图文，等待整理');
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
 return result;
end $$;
revoke all on function public.ln_cloud_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.ln_cloud_command(uuid,text,jsonb) to service_role;
commit;
