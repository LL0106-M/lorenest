import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {it,expect} from 'vitest';
it('persists cooldowns, limits verification, and restricts auth tables and writes',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;`);
 for(const path of ['supabase/migrations/202612300001_lorenest_foundation.sql','supabase/cloud-runtime.sql','supabase/auth-runtime.sql']){try{await db.exec(await readFile(path,'utf8'));}catch(e){throw new Error(path+': '+(e as any).message+' position '+(e as any).position,{cause:e});}}
 const call=async(action:string)=>(await db.query<{ok:boolean}>(`select ln_auth_throttle('test@example.com',$1) as ok`,[action])).rows[0]!.ok;
 expect(await call('send')).toBe(true);expect(await call('send')).toBe(false);
 await db.exec(`update ln_auth_limits set last_at=now()-interval '61 seconds' where key='send:test@example.com'`);
 expect(await call('send')).toBe(true);
 for(let i=0;i<10;i++)expect(await call('verify')).toBe(true);
 expect(await call('verify')).toBe(false);
 await db.exec('set role authenticated');
 for(const table of ['ln_profiles','ln_web_sessions','ln_auth_limits'])await expect(db.query('select * from '+table)).rejects.toThrow(/permission denied/);
 await expect(call('send')).rejects.toThrow(/permission denied/);
 await expect(db.exec(`delete from ln_records`)).rejects.toThrow(/permission denied/);
 }finally{await db.close();}
},60000);
