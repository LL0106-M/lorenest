import {knowledgeSources,knowledgeTopics} from '../../web/model.js';
import {attachImages} from './image-attachment.js';
import {suggestOwnedFolder} from '../ai/folder-suggestion.js';
import {authenticateDevice,deviceCommand,issueDevice,extensionOrigin} from './devices.js';
import {z} from 'zod';
import {handleAuth} from './auth-routes.js';
import {createAiService,AiError,type AiService} from '../ai/service.js';
import {CloudError,cloudConfig,cloudClients,authenticate,accessCookie,type CloudConfig} from './auth.js';
import {CloudStore} from './store.js';
import {prepareCapture,prepareChanges} from './input.js';
import {processOne} from './worker.js';
import {safeFetch} from '../ingestion/safe-fetch.js';
import {coverRef} from '../import/service.js';
const json=(value:unknown,status=200,headers:Record<string,string>={})=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
async function readBody(req:Request,limit=2500000){if(!req.headers.get('content-type')?.startsWith('application/json'))throw new CloudError('需要 JSON 请求',415);const reader=req.body?.getReader();if(!reader)return {};const parts:Uint8Array[]=[];let n=0;try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>limit){await reader.cancel();throw new CloudError('请求过大，请分批处理',413);}parts.push(value);}}finally{reader.releaseLock();}try{return JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{throw new CloudError('JSON 格式不正确');}}
export type Runtime={config:CloudConfig;clients:ReturnType<typeof cloudClients>;ai:AiService;schedule:(work:Promise<unknown>)=>void;store?:(owner:string)=>CloudStore;worker?:typeof processOne;backgroundMode?:'continuous'|'request'};
export function createCloudHandler(runtime:Runtime){
 const {config:c,clients,ai,schedule}=runtime;
 const makeStore=runtime.store||((id:string)=>new CloudStore(clients.admin,id));
 const wake=(store:CloudStore)=>schedule((runtime.worker||processOne)(store,ai).catch(()=>{}));
 return async(req:Request)=>{
  let cors:Record<string,string>={};
  try{
   const url=new URL(req.url),route=url.pathname==='/api'||url.pathname==='/api/index'?'/api/'+(url.searchParams.get('route')||''):url.pathname;
   const origin=req.headers.get('origin');
   if(route==='/api/capture'&&extensionOrigin(origin))cors={'Access-Control-Allow-Origin':origin!,'Vary':'Origin'};
   if(req.method==='OPTIONS'&&route==='/api/capture'&&extensionOrigin(origin)&&req.headers.get('access-control-request-method')==='POST')return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'600'}});
   if(!['GET','POST'].includes(req.method))throw new CloudError('不支持的请求方法',405);
   if(req.headers.has('authorization')){
    if(route!=='/api/capture'||req.method!=='POST')throw new CloudError('设备凭证仅可收集内容，不能读取知识库或调用 AI',403);
    if(origin&&!extensionOrigin(origin))throw new CloudError('不接受外部网页的设备请求',403);
    const device=await authenticateDevice(clients.admin,req.headers.get('authorization')!,c);
    const capture=prepareCapture(await readBody(req,1600000));
    const result=await deviceCommand(clients.admin,device.owner,'capture',{deviceId:device.deviceId,hash:device.hash,capture});
    wake(makeStore(device.owner));return json(result,202,cors);
   }
   if(req.method==='POST'&&(req.headers.get('origin')!==c.origin||req.headers.get('x-shizhi-request')!=='1'||(req.headers.get('sec-fetch-site')&&!['same-origin','none'].includes(req.headers.get('sec-fetch-site')!))))throw new CloudError('仅允许本站操作',403);
   if(req.method==='GET'&&req.headers.get('origin')&&req.headers.get('origin')!==c.origin)throw new CloudError('仅允许本站访问',403);
   const p=req.method==='POST'?await readBody(req):{};
   const authResponse=await handleAuth(route,req,p,c,clients);if(authResponse)return authResponse;
   const owner=await authenticate(clients.auth,req,c,clients.admin),store=makeStore(owner);
   if(req.headers.has('x-lorenest-user')&&req.headers.get('x-lorenest-user')!==owner)return json({error:'登录账户已变化，请刷新页面'},409,{'X-LoreNest-Session':'changed'});
   if(route==='/api/auth/session'&&req.method==='GET')return json({authenticated:true,cloud:true,userId:owner,backgroundProcessing:runtime.backgroundMode||'request'});
   if(route==='/api/library/state'&&req.method==='GET'){const state=await store.snapshot();if(state.jobs.some((j:any)=>['queued','retry','running'].includes(j.status)))wake(store);return json(state);}
   if(route==='/api/ai/status'&&req.method==='GET')return json(ai.status());
   if(req.method!=='POST')throw new CloudError('接口不存在',404);
   if(route==='/api/capture/list'){z.object({}).strict().parse(p);return json(await deviceCommand(clients.admin,owner,'list'));}
   if(route==='/api/capture/devices')return json(await issueDevice(clients.admin,owner,p),201);
   if(route==='/api/capture/revoke'){const q=z.object({id:z.uuid()}).strict().parse(p);await deviceCommand(clients.admin,owner,'revoke',q);return json(await deviceCommand(clients.admin,owner,'list'));}
   if(route==='/api/capture'){const result=await store.command('capture',prepareCapture(p));wake(store);return json(result,202);}
   if(route==='/api/library/attach-images'){const result=await attachImages(store,p);wake(store);return json(result,202);}
   if(route==='/api/library/mutate'){await store.command('mutate',{changes:prepareChanges(p.changes)});return json(await store.snapshot());}
   if(route==='/api/library/retry-item'){const q=z.object({id:z.string().min(1).max(200),analyze:z.boolean()}).strict().parse(p);await store.command('retry',q);wake(store);return json(await store.snapshot(),202);}
   if(route==='/api/library/job-action'){
    const q=z.object({id:z.uuid(),action:z.enum(['retry','cancel'])}).parse(p);
    if(q.action==='cancel')await store.command('cancel',{id:q.id});
    else{const job=(await store.snapshot()).jobs.find((j:any)=>j.id===q.id);if(!job?.itemId)throw new CloudError('任务不存在',404);await store.command('retry',{id:job.itemId,analyze:true});wake(store);}
    return json(await store.snapshot());
   }
   if(route==='/api/ai/check')return json(await store.withAi(()=>ai.check()));
   if(route==='/api/ai/folder-suggestion')return json(await suggestOwnedFolder(p,()=>store.snapshot(),input=>store.withAi(()=>ai.suggestFolder(input))));
   if(route==='/api/ai/analyze'){
    const id=z.string().min(1).max(200).parse(p.id),item=await store.item(id);if(!item)throw new CloudError('资料不存在',404);
    const result=await store.withAi(()=>ai.analyze(item));const now=await store.item(id);if(now?.body!==item.body||now?.title!==item.title)throw new CloudError('原文已变化，请重新分析',409);return json(result);
   }
   if(route==='/api/ai/note'){
    const q=z.object({action:z.enum(['draft','polish','continue','classify']),title:z.string().max(200).default(''),body:z.string().max(20000).default(''),instruction:z.string().max(1000).default('')}).strict().parse(p);
    const state=await store.snapshot();return json(await store.withAi(()=>ai.assistNote({...q,categories:knowledgeTopics(state).filter(t=>t!=='全部').slice(0,40)})));
   }
   if(route==='/api/ai/chat'){
    const q=z.object({question:z.string().trim().min(1).max(1000),scope:z.string().max(200).default('all'),history:z.array(z.object({role:z.enum(['user','assistant']),content:z.string().max(6000)})).max(6).default([])}).strict().parse(p);
    const items=knowledgeSources(await store.snapshot()).filter((i:any)=>i.body.trim()&&i.coverage!=='metadata_only'&&(q.scope==='all'||i.id===q.scope));
    const result=await store.withAi(()=>ai.chat({...q,items}));
    const fresh=knowledgeSources(await store.snapshot());
    for(const ref of result.citations){const old=items.find((i:any)=>i.id===ref.itemId),now=fresh.find((i:any)=>i.id===ref.itemId);if(!now||now.body!==old?.body||now.title!==old?.title)throw new CloudError('引用来源已变化，请重新提问',409);}
    return json(result);
   }
   if(route==='/api/import/cover'){
    const address=z.url().max(10000).parse(p.url),r=await safeFetch(address,undefined,true);if(!r.ok)throw new CloudError('封面暂时无法读取');const b=Buffer.from(r.body,'latin1');if(b.length>1024*1024)throw new CloudError('封面过大');let cover='';for(const mime of ['png','jpeg','webp','gif']){cover=coverRef('data:image/'+mime+';base64,'+b.toString('base64'),address);if(cover)break;}if(!cover)throw new CloudError('封面格式不支持');return json({data:cover});
   }
   throw new CloudError('私人测试版暂未开放此入口，请使用“随手收下”保存单条内容',501);
  }catch(e){if(e instanceof CloudError||e instanceof AiError)return json({error:e.message},e.status,cors);if(e instanceof z.ZodError)return json({error:'请求格式不正确'},400,cors);return json({error:'云端服务暂不可用，请检查部署配置或稍后重试'},503,cors);}
 };
}
export function productionHandler(schedule:Runtime['schedule'],backgroundMode:Runtime['backgroundMode']='request'){const config=cloudConfig();const ai=createAiService();return (req:Request)=>createCloudHandler({config,clients:cloudClients(config),ai,schedule,backgroundMode})(req);}
