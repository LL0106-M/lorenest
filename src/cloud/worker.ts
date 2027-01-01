import {CloudStore} from './store.js';
import {importLink} from '../import/service.js';
import {AiError,createAiService,type AiService} from '../ai/service.js';
import {loadImages,imageRefs} from '../import/images.js';
import {createHash} from 'node:crypto';
export async function processOne(store:CloudStore,ai:AiService=createAiService(),readLink=importLink,readPictures=loadImages){
 const job=await store.command('claim');if(!job)return;
 const base={id:job.id,token:job.lease_token};let item=await store.item(job.item_id);
 const expected=()=>({body:item?.body,title:item?.title,topic:item?.topic});
 const finish=(status:string,message:string,patch?:unknown)=>store.command('finish',{...base,status,message,expected:expected(),...(patch?{patch}:{})});
 try{
  if(!item){await finish('cancelled','来源已删除');return;}
  if(!item.body.trim()){
   if(item.coverage==='metadata_only'&&!item.images?.length){await finish('needs_input','视频资料卡已保存，尚无字幕');return;}
   const data=await readLink(item.url);const before=expected();
   const genericXhs=item.platform==='xiaohongshu'&&['小红书','小红书收藏','www.xiaohongshu.com','xiaohongshu.com'].includes(item.title);
   const title=data.coverage!=='link_only'&&data.title&&data.title!=='小红书'?data.title:genericXhs?'小红书笔记（待读取）':item.title;
   if(!await store.command('stage',{...base,expected:before,patch:{...data,title,images:item.images?.length?item.images:data.images||[],imageCount:item.images?.length?Math.max(item.images.length,item.imageCount||0):data.imageCount||0,cover:item.images?.length?item.cover:data.cover,url:item.originalUrl||item.url,originalUrl:item.originalUrl||item.url,resolvedUrl:data.url}}))return;
   item=await store.item(job.item_id);if(!item)return;
   if(!item.body.trim()&&!item.images?.length){await finish('needs_input',item.message||'未取得正文或配图，请用浏览器扩展收集或补入原图');return;}
  }
  if(!job.payload.analyze){await finish('done',item.images?.length?'资料已保存；图片内容尚未识别':'原文已保存');return;}
  const refs=imageRefs(item.images,item.url),imageKey=createHash('sha256').update(JSON.stringify(refs)).digest('hex');
  if(refs.length&&item.imageReadRefs!==imageKey){
   const pictures=await readPictures(refs),available=pictures.filter(p=>p.data);
   if(!available.length){await finish('needs_input','未能读取配图，请补入原图后重试；已有文字保留',{imageReadStatus:'failed'});return;}
   const result=await store.withAi(()=>ai.readImages(available.map(p=>p.data)));
   const imageText=result.images.sort((a,b)=>a.index-b.index).map(p=>`【图片 ${available[p.index-1]!.index+1} · AI 识别，需核对】\n${p.text}\n画面描述：${p.description}`).join('\n\n');
   const body=[item.body,imageText].filter(Boolean).join('\n\n');
   if(body.length>100000){await finish('needs_input','图文内容过长，请分批导入');return;}
   const patch={body,status:'ready',coverage:item.body?item.coverage:'image_text',imageText,imageSourceBody:item.body,imageReadRefs:imageKey,imageReadStatus:available.length<refs.length?'partial':'ready',imageModel:result.model};
   if(!await store.command('stage',{...base,expected:expected(),patch}))return;
   item=await store.item(job.item_id);if(!item)return;
  }
  if(item.body.length>20000){await finish('needs_input','原文已保存，超过单次摘要 20,000 字限制',{analysisStatus:'needs_split'});return;}
  const result=await store.withAi(()=>ai.analyze({id:item.id,title:item.title,body:item.body,demo:item.demo}));
  const partial=item.imageReadStatus==='partial'||(item.imageCount||0)>(item.images?.length||0);
  await finish(partial?'needs_input':'done',partial?'已整理读取到的内容；部分图片未识别，请补充。':item.images?.length?'正文、图片识别、摘要和标签已保存':'摘要、标签和原文已保存',{message:partial?'部分配图尚未识别，请补充原图':item.images?.length?'已保存正文与图片识别结果，请核对原图':'已保存正文与摘要',summary:result.summary,tags:result.tags,topic:item.topic==='未分类'?result.topic:item.topic,analysisModel:result.model,analysisStatus:'ready'});
 }catch(error){await finish(job.attempts<3?'retry':'failed',error instanceof AiError?error.message+' 已保存资料保留。':'整理暂未完成；已保存资料保留，可稍后重试',{analysisStatus:job.attempts<3?'retry':'failed'}).catch(()=>{});}
}
