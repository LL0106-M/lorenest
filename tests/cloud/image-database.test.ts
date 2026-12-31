import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {beforeAll,afterAll,it,expect} from 'vitest';
let db:PGlite;
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
async function rpc(owner:string,op:string,p:unknown={}){return (await db.query<{r:any}>('select ln_cloud_command($1::uuid,$2,$3::jsonb) as r',[owner,op,JSON.stringify(p)])).rows[0]!.r;}
beforeAll(async()=>{
 db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;insert into auth.users values('${a}'),('${b}');`);
 for(const file of ['supabase/migrations/202612300001_lorenest_foundation.sql','supabase/cloud-runtime.sql','supabase/folders-runtime.sql','supabase/image-runtime.sql'])await db.exec(await readFile(file,'utf8'));
},60000);
afterAll(async()=>db?.close());
it('stores six compressed images and OCR evidence without losing owner isolation',async()=>{
 const images=Array.from({length:6},(_,i)=>'data:image/jpeg;base64,'+String(i).repeat(144900));
 const item={id:'pictures',title:'图文',url:'https://example.org/note',body:'原文',topic:'未分类',images,cover:images[0]};
 await rpc(a,'capture',{requestId:'image-db-test',fingerprint:'test',item,source_key:'images',analyze:true});
 const j=await rpc(a,'claim');expect(await rpc(a,'stage',{id:j.id,token:j.lease_token,expected:item,patch:{body:'图片识别结果'.repeat(3000),imageText:'图片识别结果'.repeat(3000),imageReadStatus:'ready'}})).toBe(true);
 const state=await rpc(a,'snapshot');expect(state.items[0].images).toEqual(images);expect(state.items[0].imageReadStatus).toBe('ready');expect((await rpc(b,'snapshot')).items).toEqual([]);
});
it('retains per-record and owner capacity limits with transactional rollback',async()=>{
 const change=(id:string,size:number)=>({kind:'item',id,before:null,after:{id,body:'x'.repeat(size)},source_key:id});
 await expect(rpc(b,'mutate',{changes:[change('too-large',2000001)]})).rejects.toThrow();
 await expect(rpc(b,'mutate',{changes:Array.from({length:11},(_,i)=>change('quota-'+i,1900000))})).rejects.toThrow(/20 MB/);
 expect((await rpc(b,'snapshot')).items).toEqual([]);
 await db.exec('set role authenticated');try{await expect(rpc(a,'snapshot')).rejects.toThrow(/permission denied/);}finally{await db.exec('reset role');}
});
