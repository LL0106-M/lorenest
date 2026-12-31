import type {IncomingMessage,ServerResponse} from 'node:http';
import {AiError,type AiService} from './service.js';
import {suggestOwnedFolder} from './folder-suggestion.js';
import type {KnowledgeStore} from '../library/store.js';
const maxBytes=2*1024*1024;
function json(res:ServerResponse,status:number,value:unknown){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));}
async function body(req:IncomingMessage){let size=0;const chunks:Buffer[]=[];for await(const chunk of req){size+=chunk.length;if(size>maxBytes)throw new AiError('提交的资料过多，请选择单篇资料后重试。',413);chunks.push(Buffer.from(chunk));}try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new AiError('请求不是有效 JSON。');}}
export async function handleAi(req:IncomingMessage,res:ServerResponse,service:AiService,store?:KnowledgeStore){
 const path=(req.url||'/').split('?')[0];
 if(!['/api/ai/status','/api/ai/check','/api/ai/analyze','/api/ai/chat','/api/ai/note','/api/ai/folder-suggestion'].includes(path||'')){json(res,404,{error:'接口不存在'});return;}
 const expected='http://'+req.headers.host;
 if(req.headers.origin&&req.headers.origin!==expected){json(res,403,{error:'仅允许本站请求'});return;}
 if(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'&&req.headers['sec-fetch-site']!=='none'){json(res,403,{error:'仅允许本站请求'});return;}
 if(path==='/api/ai/status'&&req.method==='GET'){json(res,200,service.status());return;}
 if(req.method!=='POST'){json(res,405,{error:'请求方法不支持'});return;}
 if(req.headers.origin!==expected||req.headers['x-shizhi-request']!=='1'){json(res,403,{error:'仅允许本站发起 AI 操作'});return;}
 if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'只接受 JSON 请求'});return;}
 const length=Number(req.headers['content-length']||0);if(length>maxBytes){json(res,413,{error:'提交的资料过多，请选择单篇资料后重试。'});return;}
 try{const payload=await body(req);if(path==='/api/ai/folder-suggestion'){if(!store)throw new AiError('知识库未连接',503);json(res,200,await suggestOwnedFolder(payload,async()=>store.snapshot(),input=>service.suggestFolder(input)));return;}const result=path==='/api/ai/note'?await service.assistNote(payload):path==='/api/ai/check'?await service.check():path==='/api/ai/analyze'?await service.analyze(payload):await service.chat(payload);json(res,200,result);}catch(e){json(res,e instanceof AiError?e.status:500,{error:e instanceof AiError?e.message:'AI 请求失败，请稍后重试。'});}
}
