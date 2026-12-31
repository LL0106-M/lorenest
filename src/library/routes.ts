import type {IncomingMessage,ServerResponse} from 'node:http';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {KnowledgeStore,StoreError,type Change} from './store.js';
import {httpUrl} from '../import/service.js';
const limit=16*1024*1024;
const url=z.string().max(10000).refine(v=>Boolean(httpUrl(v)));
const entry=z.object({url,title:z.string().max(200).optional(),body:z.string().max(100000).optional(),cover:z.string().max(350000).optional(),provenance:z.enum(['web','file','clip','rss','bookmark']).optional(),coverage:z.string().max(100).optional(),message:z.string().max(1000).optional()});
const changes=z.array(z.object({kind:z.enum(['item','note','feed','folder']),id:z.string().min(1).max(200),before:z.record(z.string(),z.unknown()).nullable(),after:z.record(z.string(),z.unknown()).nullable()})).max(500);
function reply(res:ServerResponse,status:number,data:unknown){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
export async function handleLibrary(req:IncomingMessage,res:ServerResponse,store:KnowledgeStore){
 const path=req.url?.split('?')[0];const expected='http://'+req.headers.host;
 if((req.headers.origin&&req.headers.origin!==expected)||(req.headers['sec-fetch-site']&&!['same-origin','none'].includes(String(req.headers['sec-fetch-site'])))){reply(res,403,{error:'仅允许本站访问知识库'});return;}
 if(path==='/api/library/state'&&req.method==='GET'){reply(res,200,store.snapshot());return;}
 if(req.method!=='POST'){reply(res,405,{error:'仅允许 POST'});return;}
 if(req.headers.origin!==expected||req.headers['x-shizhi-request']!=='1'){reply(res,403,{error:'仅允许本站修改知识库'});return;}
 if(!req.headers['content-type']?.startsWith('application/json')){reply(res,415,{error:'需要 JSON 请求'});return;}
 if(Number(req.headers['content-length'])>limit){reply(res,413,{error:'资料超过 16 MB，请分批导入'});return;}
 try{
  const chunks:Buffer[]=[];let size=0;for await(const c of req){size+=c.length;if(size>limit){reply(res,413,{error:'资料过大'});return;}chunks.push(c);}
  const p=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(path==='/api/library/mutate'){reply(res,200,store.mutate(changes.parse(p.changes) as Change[]));return;}
  if(path==='/api/library/migrate'){reply(res,200,store.migrate(p));return;}
  if(path==='/api/library/jobs'){
   const data=z.object({entries:z.array(entry).min(1).max(100),analyze:z.boolean()}).parse(p);
   const jobs=store.transaction(()=>data.entries.map(e=>store.enqueue('entry',{entry:e,analyze:data.analyze})));
   reply(res,202,{ids:jobs.map(j=>j.id),...store.snapshot()});return;
  }
  if(path==='/api/library/retry-item'){
   const data=z.object({id:z.string().max(200),analyze:z.boolean()}).parse(p);const item=store.get('item',data.id);if(!item)throw new StoreError('资料不存在');
   if(store.jobs().some(j=>j.itemId===data.id&&['queued','running','retry'].includes(j.status)))throw new StoreError('这篇资料正在处理');
   store.enqueue('entry',{entry:{url:item.url},analyze:data.analyze},data.id);reply(res,202,store.snapshot());return;
  }
  if(path==='/api/library/import-file'){
   const data=z.object({name:z.string().min(1).max(300),content:z.string().max(7*1024*1024),analyze:z.boolean()}).parse(p);
   const bytes=/\.pdf$/i.test(data.name)?Buffer.byteLength(data.content,'base64'):Buffer.byteLength(data.content,'utf8');if(bytes>5*1024*1024)throw new StoreError('文件超过 5 MB');
   const j=store.enqueue('file',data);reply(res,202,{ids:[j.id],...store.snapshot()});return;
  }
  if(path==='/api/library/job-action'){
   const data=z.object({id:z.string().max(200),action:z.enum(['retry','cancel'])}).parse(p);store[data.action](data.id);reply(res,200,store.snapshot());return;
  }
  if(path==='/api/library/feed'){
   const data=z.object({action:z.enum(['add','refresh','remove','toggle']),url:url.optional(),id:z.string().max(200).optional(),enabled:z.boolean().optional(),analyze:z.boolean().optional()}).parse(p);
   if(data.action==='add'){
    if(!data.url)throw new StoreError('请提供订阅地址');if(store.records('feed').some(f=>f.url===data.url))throw new StoreError('这个订阅源已存在');if(store.records('feed').length>=50)throw new StoreError('最多 50 个订阅源');
    const f={id:randomUUID(),url:data.url,title:data.url.slice(0,300),enabled:data.enabled??true,analyze:data.analyze??false,nextRun:Date.now()+900000};
    store.transaction(()=>{store.put('feed',f);store.enqueue('feed',{feedId:f.id,url:f.url,analyze:f.analyze});});
   }else{
    const f=data.id?store.get('feed',data.id):null;if(!f)throw new StoreError('订阅源不存在');
    if(data.action==='remove')store.mutate([{kind:'feed',id:f.id,before:f,after:null}]);
    if(data.action==='toggle')store.patch('feed',f.id,{enabled:data.enabled??!f.enabled,analyze:data.analyze??f.analyze});
    if(data.action==='refresh'){if(store.jobs().some(j=>j.kind==='feed'&&j.payload.feedId===f.id&&['queued','running','retry'].includes(j.status)))throw new StoreError('这个订阅正在刷新');store.enqueue('feed',{feedId:f.id,url:f.url,analyze:f.analyze});}
   }
   reply(res,200,store.snapshot());return;
  }
  reply(res,404,{error:'接口不存在'});
 }catch(e){reply(res,e instanceof StoreError?e.status:400,{error:e instanceof z.ZodError?'提交的资料格式不正确':e instanceof SyntaxError?'JSON 格式不正确':e instanceof Error?e.message:'保存失败'});}
}
