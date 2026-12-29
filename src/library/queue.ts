import {randomUUID} from 'node:crypto';
import {KnowledgeStore,type Job,type RecordData} from './store.js';
import {createItem,addItem} from '../../web/model.js';
import {importLink,parseFile,parseFeed,type Imported} from '../import/service.js';
import {safeFetch} from '../ingestion/safe-fetch.js';
import type {AiService} from '../ai/service.js';
export type QueueDeps={readLink:(url:string)=>Promise<Imported & {retryable?:boolean}>;readFeed:(url:string)=>Promise<{title:string;entries:Imported[]}>;readFile:typeof parseFile;analyze:AiService['analyze']};
export function queueDependencies(ai:AiService):QueueDeps{return {readLink:importLink,readFile:parseFile,analyze:input=>ai.analyze(input),readFeed:async url=>{const r=await safeFetch(url);if(!r.ok)throw new Error('订阅读取失败：'+r.reason);return parseFeed(r.body,r.finalUrl);}};}
export class ImportQueue{
 private active=false;private stopped=false;private timer:ReturnType<typeof setInterval>|null=null;
 constructor(private store:KnowledgeStore,private deps:QueueDeps){}
 start(){this.stopped=false;this.store.recover();this.timer=setInterval(()=>{void this.tick();},1000);this.timer.unref();void this.tick();}
 stop(){this.stopped=true;if(this.timer)clearInterval(this.timer);}
 private live(job:Job){return !this.stopped&&this.store.job(job.id).status==='running';}
 private finish(job:Job,status:string,message:string){if(this.live(job))this.store.updateJob(job.id,{status,message});}
 private schedule(){for(const feed of this.store.records('feed')){if(!feed.enabled||feed.nextRun>Date.now())continue;if(this.store.jobs().some(j=>j.kind==='feed'&&j.payload.feedId===feed.id&&['queued','running','retry'].includes(j.status)))continue;this.store.transaction(()=>{this.store.enqueue('feed',{url:feed.url,feedId:feed.id,analyze:feed.analyze});this.store.patch('feed',feed.id,{nextRun:Date.now()+900000});});}}
 async tick(){
  if(this.active||this.stopped)return;this.active=true;
  let job:Job|undefined;
  try{
   this.schedule();job=this.store.nextJob();if(!job)return;
   job=this.store.updateJob(job.id,{status:'running',attempts:job.attempts+1,message:job.phase==='analyze'?'正在生成摘要与标签':'正在读取内容'});
   if(job.kind==='entry')await this.entry(job);else await this.expand(job);
  }catch(error){
   if(job&&this.live(job)){
    const message=(error instanceof Error?error.message:'后台任务失败').slice(0,500);
    const retryable=job.kind==='entry'&&!/blocked_address|too_large|格式|上限|限制|超过/.test(message);
    const latest=this.store.job(job.id);const retry=retryable&&latest.attempts<3;
    if(latest.itemId&&latest.phase==='analyze')this.store.patch('item',latest.itemId,{analysisStatus:retry?'retry':'failed'});
    if(job.kind==='feed'&&job.payload.feedId)this.store.patch('feed',job.payload.feedId,{error:message,checked:new Date().toISOString()});
    this.store.updateJob(job.id,{status:retry?'retry':'failed',nextRun:Date.now()+latest.attempts*5000,message:retry?message+'；稍后自动重试':message});
   }
  }finally{this.active=false;}
 }
 private async entry(job:Job){
  let item=job.itemId?this.store.get('item',job.itemId):null;
  if(!job.itemId){
   const entry=job.payload.entry;const candidate={...createItem(entry.url),...entry};
   const added=addItem(this.store.records('item'),candidate);
   if(added.duplicate){this.finish(job,'done','已收藏，跳过重复');return;}
   if(this.store.records('item').length>=2000)throw new Error('收藏数量已达上限');
   item=candidate;this.store.transaction(()=>{this.store.put('item',candidate);job=this.store.updateJob(job.id,{itemId:candidate.id});});
  }
  if(!item){this.finish(job,'cancelled','来源已删除');return;}
  if(!item.body.trim()&&item.coverage==='metadata_only'){
   this.finish(job,'needs_input','已收下视频资料卡，尚无字幕；请补充正文后重试');return;
  }
  if(job.phase==='extract'){
   if(!item.body.trim()){
    const before={body:item.body,title:item.title};
    const result=await this.deps.readLink(item.url);
    if(!this.live(job))return;
    const current=this.store.get('item',item.id);
    if(!current)return;
    if(current.body!==before.body||current.title!==before.title){this.finish(job,'needs_input','内容已手动修改，停止覆盖；可重试以分析最新正文');return;}
    item=this.store.patch('item',item.id,{...result,url:item.url});
    if(!result.body.trim()){
     if(result.retryable)throw new Error(result.message);
     this.finish(job,'needs_input',result.message);return;
    }
   }
   if(!item)return;
   job=this.store.updateJob(job.id,{phase:'analyze',attempts:1,payload:{entry:{url:item.url,title:item.title},analyze:job.payload.analyze},message:'正文已保存，等待分析'});
  }
  if(!job.payload.analyze){this.finish(job,'done','正文已保存');return;}
  item=this.store.get('item',item.id);if(!item)return;
  if(!item.body.trim()){this.finish(job,'needs_input','正文为空，请补充后重试');return;}
  if(item.body.length>20000){this.store.patch('item',item.id,{analysisStatus:'needs_split'});this.finish(job,'needs_input','正文已保存，超过 AI 单次 20,000 字限制，请拆分');return;}
  const snapshot={body:item.body,title:item.title};
  this.store.patch('item',item.id,{analysisStatus:'processing'});
  const result=await this.deps.analyze({id:item.id,title:item.title,body:item.body,demo:item.demo});
  if(!this.live(job))return;
  const current=this.store.get('item',item.id);if(!current)return;
  if(current.body!==snapshot.body||current.title!==snapshot.title){this.finish(job,'needs_input','正文已修改，未保存旧分析，请重试');return;}
  this.store.transaction(()=>{this.store.patch('item',item!.id,{summary:result.summary,tags:result.tags,topic:current.topic==='未分类'?result.topic:current.topic,analysisModel:result.model,analysisStatus:'ready'});this.finish(job,'done','已整理：正文、摘要、分类和标签已保存');});
 }
 private async expand(job:Job){
  const p=job.payload;
  if(job.kind==='feed'&&p.feedId&&!this.store.get('feed',p.feedId)){this.finish(job,'cancelled','订阅已移除');return;}
  const result=job.kind==='feed'?await this.deps.readFeed(p.url):await this.deps.readFile(p.name,p.content,p.url);
  if(!this.live(job))return;
  if(job.kind==='feed'&&p.feedId&&!this.store.get('feed',p.feedId)){this.finish(job,'cancelled','订阅已移除');return;}
  this.store.transaction(()=>{
   for(const entry of result.entries){
    if(entry.provenance==='subscription'){
     if(this.store.records('feed').some(f=>f.url===entry.url))continue;
     if(this.store.records('feed').length>=50)throw new Error('订阅数量已达上限');
     this.store.put('feed',{id:randomUUID(),url:entry.url,title:entry.title.slice(0,300),enabled:false,analyze:Boolean(p.analyze),nextRun:Date.now()+900000});
    }else{
     const candidate={...createItem(entry.url),...entry};
     if(addItem(this.store.records('item'),candidate).duplicate)continue;
     if(this.store.jobs().some(j=>j.kind==='entry'&&['queued','running','retry'].includes(j.status)&&j.payload.entry?.url===entry.url))continue;
     this.store.enqueue('entry',{entry,analyze:Boolean(p.analyze)});
    }
   }
   if(job.kind==='feed'&&p.feedId)this.store.patch('feed',p.feedId,{title:'title' in result?String(result.title).slice(0,300):p.url,error:'',checked:new Date().toISOString(),nextRun:Date.now()+900000});
   this.store.updateJob(job.id,{status:'done',message:`已读取 ${result.entries.length} 条，后续整理已入队`,payload:job.kind==='file'?{name:p.name,analyze:p.analyze}:p});
  });
 }
}
