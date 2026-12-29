import type {IncomingMessage,ServerResponse} from 'node:http';
import {z} from 'zod';
import {StoreError} from '../library/store.js';
import type {CaptureService} from './service.js';
function reply(res:ServerResponse,status:number,value:unknown){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));}
export async function handleCapture(req:IncomingMessage,res:ServerResponse,capture:CaptureService){
 const path=req.url?.split('?')[0],expected='http://'+req.headers.host;
 const local=req.headers.origin===expected&&req.headers['x-shizhi-request']==='1'&&(!req.headers['sec-fetch-site']||['same-origin','none'].includes(String(req.headers['sec-fetch-site'])));
 try{
  let client='local';
  if(!local){
   if(path!=='/api/capture'||req.method!=='POST')throw new StoreError('设备凭证仅可收集内容，不能访问其他功能',403);
   if(req.headers.origin&&!String(req.headers.origin).startsWith('chrome-extension://'))throw new StoreError('不接受外部网页的收集请求',403);
   client=capture.authorize(String(req.headers.authorization||'').replace(/^Bearer /,''));
  }
  if(path==='/api/capture/devices'&&req.method==='GET'){reply(res,200,{devices:capture.devices()});return;}
  if(req.method!=='POST'){reply(res,405,{error:'需要 POST 请求'});return;}
  if(!req.headers['content-type']?.startsWith('application/json'))throw new StoreError('需要 JSON 请求',415);
  const limit=700000;let size=0;const chunks:Buffer[]=[];
  if(Number(req.headers['content-length'])>limit)throw new StoreError('收集内容过大，请只选取需要的正文',413);
  for await(const chunk of req){size+=chunk.length;if(size>limit)throw new StoreError('收集内容过大，请只选取需要的正文',413);chunks.push(chunk);}
  const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(path==='/api/capture/list'){reply(res,200,{devices:capture.devices()});return;}
  if(path==='/api/capture'){reply(res,202,capture.submit(body,client));return;}
  if(path==='/api/capture/devices'){reply(res,201,capture.issue(body.label));return;}
  if(path==='/api/capture/revoke'){capture.revoke(body.id);reply(res,200,{devices:capture.devices()});return;}
  reply(res,404,{error:'收集接口不存在'});
 }catch(e){reply(res,e instanceof StoreError?e.status:400,{error:e instanceof z.ZodError?'收集信息格式不正确':e instanceof SyntaxError?'JSON 格式不正确':e instanceof Error?e.message:'收集失败'});}
}
