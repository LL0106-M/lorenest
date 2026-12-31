-- Apply after folders-runtime.sql. Keeps existing records and ownership rules.
-- Temporary bounded inline images for the invite-only beta; migrate media to
-- private object storage before increasing the library limit further.
begin;
alter table public.ln_records drop constraint ln_records_check;
alter table public.ln_records add constraint ln_records_check check (
 jsonb_typeof(data)='object' and octet_length(data::text)<=2000000
 and jsonb_typeof(data->'id') is not distinct from 'string' and data->>'id'=id
);
do $$
declare definition text;
 old_limit text := $quota$)>2000000 then raise exception '私人测试版资料总量超过 2 MB，请先导出并精简资料'$quota$;
 new_limit text := $quota$)>20000000 then raise exception '内测版资料总量超过 20 MB，请先导出并精简资料'$quota$;
begin
 definition := pg_get_functiondef('public.ln_cloud_command_base(uuid,text,jsonb)'::regprocedure);
 if position(old_limit in definition)=0 then raise exception 'Unexpected cloud quota definition'; end if;
 execute replace(definition,old_limit,new_limit);
end $$;
commit;
