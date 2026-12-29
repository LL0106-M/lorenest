import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {z} from 'zod';
import {KnowledgeStore,StoreError} from '../library/store.js';
import {createItem,addItem} from '../../web/model.js';
import {coverRef} from '../import/service.js';

const inputSchema=z.object({
 requestId:z.string().min(8).max(100).regex(/^[\w-]+$/),
 url:z.string().max(10000).default(''),text:z.string().max(10000).default(''),
 title:z.string().max(200).default(''),body:z.string().max(100000).default(''),
 cover:z.string().max(350000).default(''),kind:z.enum(['link','page','selection']).default('link'),
 analyze:z.boolean().default(false)
});
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
export type CaptureReceipt={itemId:string;jobId:string|null;duplicate:boolean;coverage:string;message:string};
export class CaptureService{
 constructor(private store:KnowledgeStore){}
 devices(){return this.store.captureDevices();}
 issue(label:string){
  const checked=z.string().trim().min(1).max(80).parse(label);
  const id=randomUUID(),token='lnc_'+randomBytes(32).toString('base64url');
  this.store.addCaptureDevice(id,checked,digest(token));return {id,label:checked,token};
 }
 revoke(id:string){this.store.revokeCaptureDevice(z.string().min(1).max(100).parse(id));}
 authorize(token:string){
  if(!/^lnc_[A-Za-z0-9_-]{43}$/.test(token))throw new StoreError('设备凭证无效或已撤销，请重新连接',401);
  const id=this.store.captureDevice(digest(token));if(!id)throw new StoreError('设备凭证无效或已撤销，请重新连接',401);return id;
 }
 submit(input:unknown,client:string):CaptureReceipt{
  const p=inputSchema.parse(input),key=client+':'+p.requestId,fingerprint=digest(JSON.stringify(p));
  const candidate=createItem(p.url||p.text);
  return this.store.transaction(()=>{
   const old=this.store.captureReceipt(key);
   if(old){if(old.fingerprint!==fingerprint)throw new StoreError('请求编号重复且内容不同，请重新提交',409);if(!this.store.get('item',old.result.itemId))throw new StoreError('这条收藏已删除，请使用新的收集操作',410);return old.result;}
   const match=addItem(this.store.records('item') as any,candidate);
   if(match.duplicate){
    const existing=this.store.get('item',match.id)!;
    const result={itemId:match.id,jobId:null,duplicate:true,coverage:existing.coverage||'unknown',message:'已经收下过，保留现有正文与想法'};
    this.store.saveCaptureReceipt(key,fingerprint,result);return result;
   }
   if(this.store.records('item').length>=2000)throw new StoreError('收藏已达 2,000 条上限');
   const video=candidate.platform==='bilibili';
   const metadataOnly=video&&p.kind==='page';
   const body=p.kind==='link'||metadataOnly?'':p.body.trim();
   const coverage=metadataOnly?'metadata_only':body?(p.kind==='selection'?'excerpt':'clipped'):'link_only';
   const message=metadataOnly?'已保存视频资料卡；页面文字不是字幕，请补充字幕':body?(p.kind==='selection'?'用户选择的原文片段，非全文':'浏览器可见正文，请核对完整性'):'链接已保存，等待读取正文';
   const item={...candidate,title:p.title.trim()||candidate.title,body,cover:coverRef(p.cover,candidate.url),coverage,provenance:p.kind==='link'?'web':'clip',status:body?'ready':'needs_input',message};
   this.store.put('item',item);
   const job=this.store.enqueue('entry',{entry:{url:item.url,title:item.title},analyze:p.analyze},item.id);
   const result={itemId:item.id,jobId:job.id,duplicate:false,coverage,message:'已收下；'+(metadataOnly?'视频正文待补充':p.analyze?'后台将读取并由 AI 整理':'后台将读取正文')};
   this.store.saveCaptureReceipt(key,fingerprint,result);return result;
  });
 }
}
