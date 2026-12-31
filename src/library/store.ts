import {validateFolders} from '../../web/folders.js';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {z} from 'zod';
import {decodeState} from '../../web/model.js';
export type Kind='item'|'note'|'feed'|'folder';
export type RecordData=Record<string,any>;
export type Change={kind:Kind;id:string;before:RecordData|null;after:RecordData|null};
export type Job={id:string;kind:'entry'|'file'|'feed';payload:any;itemId:string|null;status:string;phase:string;attempts:number;nextRun:number;message:string;createdAt:number;updatedAt:number};
export class StoreError extends Error{constructor(message:string,public status=400){super(message);}}
const http=z.string().max(10000).refine(v=>{try{const u=new URL(v);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password;}catch{return false;}});
const feedSchema=z.object({id:z.string().min(1).max(200),url:http,title:z.string().max(300),enabled:z.boolean(),analyze:z.boolean(),nextRun:z.number().finite(),checked:z.string().max(100).optional(),error:z.string().max(1000).optional()}).passthrough();
function validate(kind:Kind,data:RecordData,id:string){
 if(data.id!==id||id.length>200||!id||JSON.stringify(data).length>500000)throw new StoreError('记录格式不正确');
 if(kind==='feed'){feedSchema.parse(data);return;}
 decodeState(JSON.stringify({version:1,items:kind==='item'?[data]:[],notes:kind==='note'?[data]:[],folders:kind==='folder'?[data]:[]}));
}
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export class KnowledgeStore{
 private db:DatabaseSync;
 constructor(public path:string){
  if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});
  this.db=new DatabaseSync(path);
  this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
   CREATE TABLE IF NOT EXISTS records(kind TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(kind,id));
   CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,kind TEXT NOT NULL,payload TEXT NOT NULL,itemId TEXT,status TEXT NOT NULL,phase TEXT NOT NULL,attempts INTEGER NOT NULL,nextRun INTEGER NOT NULL,message TEXT NOT NULL,createdAt INTEGER NOT NULL,updatedAt INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY);
   CREATE TABLE IF NOT EXISTS capture_devices(id TEXT PRIMARY KEY,label TEXT NOT NULL,tokenHash TEXT NOT NULL UNIQUE,createdAt INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS capture_receipts(id TEXT PRIMARY KEY,fingerprint TEXT NOT NULL,result TEXT NOT NULL,createdAt INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS meta(id INTEGER PRIMARY KEY,revision INTEGER NOT NULL);
   INSERT OR IGNORE INTO meta VALUES(1,0);`);
 }
 private bump(){this.db.exec('UPDATE meta SET revision=revision+1 WHERE id=1');}
 transaction<T>(fn:()=>T):T{this.db.exec('BEGIN IMMEDIATE');try{const out=fn();this.db.exec('COMMIT');return out;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 records(kind:Kind):RecordData[]{return (this.db.prepare('SELECT data FROM records WHERE kind=? ORDER BY rowid DESC').all(kind) as {data:string}[]).map(r=>JSON.parse(r.data));}
 get(kind:Kind,id:string):RecordData|null{const r=this.db.prepare('SELECT data FROM records WHERE kind=? AND id=?').get(kind,id) as {data:string}|undefined;return r?JSON.parse(r.data):null;}
 put(kind:Kind,data:RecordData){validate(kind,data,data.id);this.db.prepare('INSERT INTO records(kind,id,data) VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data').run(kind,data.id,JSON.stringify(data));this.bump();}
 patch(kind:Kind,id:string,patch:RecordData){const old=this.get(kind,id);if(!old)return null;const next={...old,...patch,id};this.put(kind,next);return next;}
 snapshot(){return {version:2,revision:Number(this.db.prepare('SELECT revision FROM meta WHERE id=1').get()!.revision),items:this.records('item'),notes:this.records('note'),folders:this.records('folder'),feeds:this.records('feed'),jobs:this.jobs().map(({payload,...j})=>({...j,title:payload.entry?.title||payload.entry?.url||payload.name||payload.url||'导入任务'}))};}
 mutate(changes:Change[]){
  if(!Array.isArray(changes)||changes.length>500)throw new StoreError('一次最多修改 500 条记录');
  return this.transaction(()=>{
   const seen=new Set<string>();
   for(const c of changes){if(!['item','note','feed','folder'].includes(c.kind)||typeof c.id!=='string'||seen.has(c.kind+c.id))throw new StoreError('修改请求格式不正确');seen.add(c.kind+c.id);if(!equal(this.get(c.kind,c.id),c.before))throw new StoreError('资料已被其他页面或后台任务修改。你的输入已保留，请重新打开最新资料后合并。',409);if(c.after)validate(c.kind,c.after,c.id);}
   for(const c of changes){if(c.after)this.put(c.kind,c.after);else{this.db.prepare('DELETE FROM records WHERE kind=? AND id=?').run(c.kind,c.id);if(c.kind==='item'){this.db.prepare("UPDATE jobs SET status='cancelled',message='来源已删除',updatedAt=? WHERE itemId=? AND status IN ('queued','running','retry')").run(Date.now(),c.id);}this.bump();}}
   for(const kind of ['item','note','feed','folder'] as Kind[])if(this.records(kind).length>(kind==='feed'?50:2000))throw new StoreError('资料数量超出本机版本限制');
   validateFolders(this.snapshot());return this.snapshot();
  });
 }
 migrate(input:any){
  const checked=decodeState(JSON.stringify({version:1,items:input.items,notes:input.notes,folders:input.folders||[]}));validateFolders(checked);
  const feeds=Array.isArray(input.feeds)?input.feeds.slice(0,50):[];
  const receipt=createHash('sha256').update(JSON.stringify({items:checked.items,notes:checked.notes,folders:checked.folders,feeds})).digest('hex');
  return this.transaction(()=>{
   if(this.db.prepare('SELECT id FROM receipts WHERE id=?').get(receipt))return {added:0,...this.snapshot()};
   let added=0;
   for(const folder of checked.folders||[]){const old=this.get('folder',folder.id);if(equal(old,folder))continue;if(old)throw new StoreError('备份文件夹与现有目录冲突，未导入任何资料；请核对后重试');this.put('folder',folder);added++;}
   for(const [kind,values] of [['item',checked.items],['note',checked.notes]] as [Kind,RecordData[]][]){for(const data of values){const old=this.get(kind,data.id);if(equal(old,data))continue;const copy=old?{...data,id:randomUUID(),title:(data.title+' · 迁移副本').slice(0,200)}:data;this.put(kind,copy);added++;}}
   for(const f of feeds){if(typeof f.url!=='string'||this.records('feed').some(x=>x.url===f.url))continue;this.put('feed',{id:randomUUID(),url:f.url,title:String(f.title||f.url).slice(0,300),enabled:Boolean(f.enabled),analyze:Boolean(f.analyze),nextRun:Date.now()+900000});added++;}
   for(const kind of ['item','note','feed','folder'] as Kind[])if(this.records(kind).length>(kind==='feed'?50:2000))throw new StoreError('合并后的资料超过数量限制');
   validateFolders(this.snapshot());this.db.prepare('INSERT INTO receipts(id) VALUES(?)').run(receipt);return {added,...this.snapshot()};
  });
 }
 enqueue(kind:Job['kind'],payload:any,itemId:string|null=null){
  if(this.jobs().filter(j=>['queued','running','retry'].includes(j.status)).length>=1000)throw new StoreError('待处理任务过多，请等待或取消一些任务');
  const bytes=Number(this.db.prepare("SELECT COALESCE(SUM(length(payload)),0) AS size FROM jobs WHERE status IN ('queued','running','retry')").get()!.size);
  if(bytes+JSON.stringify(payload).length>32*1024*1024)throw new StoreError('待处理资料超过 32 MB，请等待部分任务完成');
  this.db.exec("DELETE FROM jobs WHERE id IN (SELECT id FROM jobs WHERE status IN ('done','cancelled') ORDER BY createdAt DESC LIMIT -1 OFFSET 200)");
  const now=Date.now();const j:Job={id:randomUUID(),kind,payload,itemId,status:'queued',phase:'extract',attempts:0,nextRun:now,message:'等待后台处理',createdAt:now,updatedAt:now};
  this.db.prepare('INSERT INTO jobs VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(j.id,j.kind,JSON.stringify(j.payload),j.itemId,j.status,j.phase,j.attempts,j.nextRun,j.message,j.createdAt,j.updatedAt);
  this.bump();return j;
 }
 job(id:string):Job{const r=this.db.prepare('SELECT * FROM jobs WHERE id=?').get(id) as RecordData|undefined;if(!r)throw new StoreError('任务不存在',404);return {...r,payload:JSON.parse(r.payload)} as Job;}
 jobs():Job[]{return (this.db.prepare('SELECT * FROM jobs ORDER BY createdAt DESC,rowid DESC').all() as RecordData[]).map(r=>({...r,payload:JSON.parse(r.payload)}) as Job);}
 updateJob(id:string,patch:Partial<Omit<Job,'id'|'kind'|'createdAt'>>){const j={...this.job(id),...patch,updatedAt:Date.now()};this.db.prepare('UPDATE jobs SET payload=?,itemId=?,status=?,phase=?,attempts=?,nextRun=?,message=?,updatedAt=? WHERE id=?').run(JSON.stringify(j.payload),j.itemId,j.status,j.phase,j.attempts,j.nextRun,j.message,j.updatedAt,id);this.bump();return j;}
 nextJob(now=Date.now()){const r=this.db.prepare("SELECT id FROM jobs WHERE status IN ('queued','retry') AND nextRun<=? ORDER BY nextRun,createdAt LIMIT 1").get(now);return r?this.job(String(r.id)):undefined;}
 recover(){this.db.prepare("UPDATE jobs SET status='queued',message='服务重启，继续未完成阶段',nextRun=? WHERE status='running'").run(Date.now());this.bump();}
 cancel(id:string){const job=this.job(id);if(['done','cancelled'].includes(job.status))return;this.updateJob(id,{status:'cancelled',message:'已取消；已保存的正文保留'});}
 retry(id:string){const job=this.job(id);if(!['failed','needs_input','cancelled'].includes(job.status))throw new StoreError('任务正在处理中或已完成');if(job.itemId&&!this.get('item',job.itemId))throw new StoreError('来源已删除，请重新导入');this.updateJob(id,{status:'queued',attempts:0,nextRun:Date.now(),message:'等待重试'});}
 backup(){if(this.path===':memory:'||Number(this.db.prepare('SELECT COUNT(*) AS n FROM records').get()!.n)===0)return null;const folder=join(dirname(this.path),'backups');mkdirSync(folder,{recursive:true});const path=join(folder,'knowledge-'+new Date().toISOString().slice(0,10)+'.sqlite');if(!existsSync(path))this.db.exec("VACUUM INTO '"+path.replace(/'/g,"''")+"'");return path;}
 close(){this.db.close();}
 captureDevices(){return this.db.prepare('SELECT id,label,createdAt FROM capture_devices ORDER BY createdAt DESC').all();}
 addCaptureDevice(id:string,label:string,tokenHash:string){if(this.captureDevices().length>=20)throw new StoreError('最多连接 20 个设备，请先撤销旧设备');this.db.prepare('INSERT INTO capture_devices VALUES(?,?,?,?)').run(id,label,tokenHash,Date.now());}
 captureDevice(tokenHash:string){const row=this.db.prepare('SELECT id FROM capture_devices WHERE tokenHash=?').get(tokenHash);return row?String(row.id):null;}
 revokeCaptureDevice(id:string){this.db.prepare('DELETE FROM capture_devices WHERE id=?').run(id);}
 captureReceipt(id:string){const row=this.db.prepare('SELECT fingerprint,result FROM capture_receipts WHERE id=?').get(id);return row?{fingerprint:String(row.fingerprint),result:JSON.parse(String(row.result))}:null;}
 saveCaptureReceipt(id:string,fingerprint:string,result:unknown){
  this.db.prepare('DELETE FROM capture_receipts WHERE createdAt<?').run(Date.now()-30*86400000);
  if(Number(this.db.prepare('SELECT COUNT(*) AS n FROM capture_receipts').get()!.n)>=10000)throw new StoreError('收集回执已达上限，请稍后再试',429);
  this.db.prepare('INSERT INTO capture_receipts VALUES(?,?,?,?)').run(id,fingerprint,JSON.stringify(result),Date.now());
 }
}
