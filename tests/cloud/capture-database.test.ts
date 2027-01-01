import {it,expect,beforeAll,afterAll,vi} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {prepareCapture} from '../../src/cloud/input.js';
import {createDispatcher} from '../../src/cloud/dispatcher.js';
let db:PGlite;
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',hash='a'.repeat(64);let device:any;
async function rpc(name:string,owner:string,operation:string,p:any={}){return (await db.query<{r:any}>(`select public.${name}($1::uuid,$2,$3::jsonb) as r`,[owner,operation,JSON.stringify(p)])).rows[0]!.r;}
const cmd=(owner:string,operation:string,p:any={})=>rpc('ln_device_command',owner,operation,p);
const cloud=(owner:string,operation:string,p:any={})=>rpc('ln_cloud_command',owner,operation,p);
const input=(requestId='capture-one',url='https://example.org/a')=>prepareCapture({requestId,url,title:'剪藏测试',body:'一段用户主动收集的网页正文。',kind:'page',analyze:true});
beforeAll(async()=>{db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;insert into auth.users values('${a}'),('${b}');`);for(const file of ['supabase/migrations/202612300001_lorenest_foundation.sql','supabase/cloud-runtime.sql','supabase/folders-runtime.sql','supabase/capture-runtime.sql'])await db.exec(await readFile(file,'utf8'));},60000);
afterAll(async()=>db?.close());
it('completes an existing link-only capture from a browser clip atomically and idempotently',async()=>{
 if(existsSync('supabase/clip-runtime.sql'))await db.exec(await readFile('supabase/clip-runtime.sql','utf8'));
 if(existsSync('supabase/clip-images-runtime.sql'))await db.exec(await readFile('supabase/clip-images-runtime.sql','utf8'));
 const url='https://www.xiaohongshu.com/explore/abc123';
 const old=prepareCapture({requestId:'link-before-clip',url,analyze:false});old.item.note='我的想法';
 const receipt=await cloud(b,'capture',old);
 const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6J9sAAAAASUVORK5CYII=';
 const clip=prepareCapture({requestId:'full-browser-clip',url,title:'真正的笔记',body:'在浏览器里读取的正文',images:[png],kind:'page',analyze:true});
 const result=await cloud(b,'capture',clip);
 expect(result).toMatchObject({itemId:receipt.itemId,duplicate:false,enriched:true});expect(await cloud(b,'capture',clip)).toEqual(result);
 const state=await cloud(b,'snapshot');expect(state.items).toHaveLength(1);expect(state.items[0]).toMatchObject({id:receipt.itemId,title:'真正的笔记',body:'在浏览器里读取的正文',images:[png],note:'我的想法'});
 expect(state.jobs.filter((j:any)=>j.status==='queued')).toHaveLength(1);expect(state.jobs.find((j:any)=>j.id===receipt.jobId).status).toBe('cancelled');
 const edited={...state.items[0],body:'我的编辑'};await cloud(b,'mutate',{changes:[{kind:'item',id:receipt.itemId,before:state.items[0],after:edited,source_key:old.source_key}]});
 await cloud(b,'capture',prepareCapture({requestId:'another-clip',url,body:'不能覆盖已有编辑',kind:'page'}));expect((await cloud(b,'snapshot')).items[0].body).toBe('我的编辑');
 // Keep the other tests' owner fixtures empty.
 await cloud(b,'mutate',{changes:[{kind:'item',id:receipt.itemId,before:edited,after:null}]});
});
it.each(['missing','failed'] as const)('repairs %s images without replacing text or personal metadata',async(imageState)=>{
 const url='https://www.xiaohongshu.com/explore/textonly?xsec_token=original';
 const old=prepareCapture({requestId:'text-before-images',url,title:'我的标题',body:'我编辑过的正文',kind:'page'});
 Object.assign(old.item,{note:'个人想法',topic:'学习',originalUrl:url});
 if(imageState==='failed')Object.assign(old.item,{images:['https://sns-img.xhscdn.com/unread.jpg'],imageReadStatus:'failed'});
 old.requestId+='-'+imageState;
 const first=await cloud(b,'capture',old);
 const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6J9sAAAAASUVORK5CYII=';
 const clip=prepareCapture({requestId:'images-after-text',url,title:'站点标题',body:'原站正文',images:[png],kind:'page',analyze:true});
 clip.requestId+='-'+imageState;
 try{
  const result=await cloud(b,'capture',clip);
  expect(result).toMatchObject({itemId:first.itemId,enriched:true,duplicate:false});
  expect(await cloud(b,'capture',clip)).toEqual(result);
  const state=await cloud(b,'snapshot');const saved=state.items.find((i:any)=>i.id===first.itemId);
  expect(saved).toMatchObject({body:'我编辑过的正文',title:'我的标题',note:'个人想法',topic:'学习',url,originalUrl:url,images:[png],imageReadStatus:'pending'});
  expect(state.jobs.filter((j:any)=>j.itemId===first.itemId&&j.status==='queued')).toHaveLength(1);
  const again=await cloud(b,'capture',{...clip,requestId:'same-images-again-'+imageState});
  expect(again.duplicate).toBe(true);
  expect((await cloud(b,'snapshot')).jobs.filter((j:any)=>j.itemId===first.itemId&&j.status==='queued')).toHaveLength(1);
  expect((await cloud(a,'snapshot')).items).toEqual([]);
 }finally{
  const saved=(await cloud(b,'snapshot')).items.find((i:any)=>i.id===first.itemId);
  await cloud(b,'mutate',{changes:[{kind:'item',id:first.itemId,before:saved,after:null}]});
 }
});
it.each(['pending','ready'])('does not replace %s images on recapture',async(status)=>{
 const url='https://www.xiaohongshu.com/explore/keepimages';
 const original=prepareCapture({requestId:'keep-images-'+status,url,body:'已有正文',images:['https://sns-img.xhscdn.com/original.jpg'],kind:'page'});
 if(status==='ready')Object.assign(original.item,{imageReadStatus:'ready',imageText:'已有图片识别结果'});
 const first=await cloud(b,'capture',original);
 try{
  const result=await cloud(b,'capture',prepareCapture({requestId:'replace-images-'+status,url,body:'新正文',images:['data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6J9sAAAAASUVORK5CYII='],kind:'page',analyze:true}));
  expect(result.duplicate).toBe(true);
  const state=await cloud(b,'snapshot');expect(state.items.find((i:any)=>i.id===first.itemId)).toEqual(original.item);
  expect(state.jobs.filter((j:any)=>j.itemId===first.itemId)).toHaveLength(1);
 }finally{
  const saved=(await cloud(b,'snapshot')).items.find((i:any)=>i.id===first.itemId);
  await cloud(b,'mutate',{changes:[{kind:'item',id:first.itemId,before:saved,after:null}]});
 }
});
it('issues owner-scoped devices without disclosing hashes in listings',async()=>{device=await cmd(a,'issue',{label:'Chrome',hash});expect((await cmd(a,'list')).devices[0]).toMatchObject({id:device.id,label:'Chrome'});expect(JSON.stringify(await cmd(a,'list'))).not.toContain(hash);expect((await cmd(b,'list')).devices).toEqual([]);});
it('captures and deduplicates retries atomically in the device owner library',async()=>{const p={deviceId:device.id,hash,capture:input()};const receipt=await cmd(a,'capture',p);expect(await cmd(a,'capture',p)).toEqual(receipt);expect((await cloud(a,'snapshot')).items[0].body).toContain('主动收集');expect((await cloud(a,'snapshot')).jobs).toHaveLength(1);expect((await cloud(b,'snapshot')).items).toEqual([]);await expect(cmd(b,'capture',p)).rejects.toThrow(/无效或已撤销/);await expect(cmd(a,'capture',{...p,capture:input('capture-one','https://example.org/other')})).rejects.toThrow(/编号/);});
it('isolates device receipt IDs from normal web capture IDs',async()=>{await cloud(a,'capture',input('capture-one','https://example.org/web'));expect((await cloud(a,'snapshot')).items).toHaveLength(2);});
it('revocation is owner-scoped and checked again when accepting a capture',async()=>{await cmd(b,'revoke',{id:device.id});expect((await cmd(a,'list')).devices).toHaveLength(1);await cmd(a,'revoke',{id:device.id});await expect(cmd(a,'capture',{deviceId:device.id,hash,capture:input('capture-late')})).rejects.toThrow(/已撤销/);expect((await cmd(a,'list')).devices).toEqual([]);});
it('keeps device and scheduler RPCs service-only',async()=>{await db.exec('set role authenticated');try{await expect(cmd(a,'list')).rejects.toThrow(/permission denied/);await expect(db.query('select * from ln_due_owners(8)')).rejects.toThrow(/permission denied/);}finally{await db.exec('reset role');}});
it('processes queued work without any browser requests, and prevents overlapping ticks',async()=>{
 const client:any={rpc:async(name:string,args:any)=>{try{if(name==='ln_due_owners')return {data:(await db.query('select * from ln_due_owners($1)',[args.batch_size])).rows,error:null};return {data:await cloud(args.o,args.operation,args.p),error:null};}catch(error){return {data:null,error};}},from:()=>{const eqs:any={};const q:any={select:()=>q,eq:(k:string,v:any)=>{eqs[k]=v;return q;},maybeSingle:async()=>({data:(await db.query('select data from ln_records where owner_id=$1 and kind=$2 and id=$3',[eqs.owner_id,eqs.kind,eqs.id])).rows[0]||null,error:null})};return q;}};
 const analyze=vi.fn(async()=>({summary:'测试摘要',topic:'AI 学习',tags:['测试'],model:'mock'})),errors=vi.fn();const runner=createDispatcher({client,aiFactory:()=>({analyze} as any),onError:errors});const first=runner.tick();expect(runner.tick()).toBe(first);await first;await runner.tick();await runner.stop();expect(errors).not.toHaveBeenCalled();expect(analyze).toHaveBeenCalledTimes(2);const saved=await cloud(a,'snapshot');expect(saved.items.every((i:any)=>i.summary==='测试摘要')).toBe(true);expect(saved.jobs.every((j:any)=>j.status==='done')).toBe(true);
});
it('respects retry times and active leases, but recovers expired jobs',async()=>{await cloud(b,'capture',input('schedule-check','https://example.org/schedule'));await db.exec(`update ln_jobs set next_run=now()+interval '1 hour' where owner_id='${b}'`);expect((await db.query('select * from ln_due_owners(8)')).rows).toEqual([]);await db.exec(`update ln_jobs set next_run=now()-interval '1 second' where owner_id='${b}'`);const job=await cloud(b,'claim');expect(job).toBeTruthy();expect((await db.query('select * from ln_due_owners(8)')).rows).toEqual([]);await db.exec(`update ln_jobs set lease_until=now()-interval '1 second' where owner_id='${b}'`);expect((await db.query('select * from ln_due_owners(8)')).rows).toEqual([{owner_id:b}]);const lease=await cloud(b,'ai_acquire');expect((await db.query('select * from ln_due_owners(8)')).rows).toEqual([]);await cloud(b,'ai_release',{token:lease});});
