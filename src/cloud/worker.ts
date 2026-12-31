import {CloudStore} from './store.js';
import {importLink} from '../import/service.js';
import {createAiService,type AiService} from '../ai/service.js';
export async function processOne(store:CloudStore,ai:AiService=createAiService(),readLink=importLink){
 const job=await store.command('claim');if(!job)return;
 const base={id:job.id,token:job.lease_token};let item=await store.item(job.item_id);
 const expected=()=>({body:item?.body,title:item?.title,topic:item?.topic});
 const finish=(status:string,message:string,patch?:unknown)=>store.command('finish',{...base,status,message,expected:expected(),...(patch?{patch}:{})});
 try{
  if(!item){await finish('cancelled','来源已删除');return;}
  if(!item.body.trim()){
   if(item.coverage==='metadata_only'){await finish('needs_input','视频资料卡已保存，尚无字幕');return;}
   const data=await readLink(item.url);const before=expected();
   if(!await store.command('stage',{...base,expected:before,patch:{...data,url:item.url}}))return;
   item=await store.item(job.item_id);if(!item)return;
   if(!item.body.trim()){await finish('needs_input','链接已保存，尚未取得正文，请补充');return;}
  }
  if(!job.payload.analyze){await finish('done','原文已保存');return;}
  if(item.body.length>20000){await finish('needs_input','原文已保存，超过单次摘要 20,000 字限制',{analysisStatus:'needs_split'});return;}
  const result=await store.withAi(()=>ai.analyze({id:item.id,title:item.title,body:item.body,demo:item.demo}));
  await finish('done','摘要、标签和原文已保存',{summary:result.summary,tags:result.tags,topic:item.topic==='未分类'?result.topic:item.topic,analysisModel:result.model,analysisStatus:'ready'});
 }catch{await finish(job.attempts<3?'retry':'failed','整理暂未完成；已保存资料保留，可稍后重试',{analysisStatus:job.attempts<3?'retry':'failed'}).catch(()=>{});}
}
