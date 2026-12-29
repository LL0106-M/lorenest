import type {IncomingMessage,ServerResponse} from 'node:http';
import {safeFetch} from '../ingestion/safe-fetch.js';
import {httpUrl,importLink,parseFeed,parseFile} from './service.js';
const limit=8*1024*1024;
function reply(res:ServerResponse,status:number,data:unknown){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
export async function handleImport(req:IncomingMessage,res:ServerResponse){
 const path=req.url?.split('?')[0];
 if(!['/api/import/link','/api/import/feed','/api/import/file','/api/import/cover'].includes(path||'')){reply(res,404,{error:'接口不存在'});return;}
 if(req.method!=='POST'){reply(res,405,{error:'仅支持 POST'});return;}
 if(req.headers.origin!=='http://'+req.headers.host||req.headers['x-shizhi-request']!=='1'||(req.headers['sec-fetch-site']&&!['same-origin','none'].includes(String(req.headers['sec-fetch-site'])))){reply(res,403,{error:'仅允许本站导入'});return;}
 if(!req.headers['content-type']?.startsWith('application/json')){reply(res,415,{error:'需要 JSON 请求'});return;}
 if(Number(req.headers['content-length'])>limit){reply(res,413,{error:'文件过大'});return;}
 try{
  let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>limit){reply(res,413,{error:'文件过大'});return;}chunks.push(c);}
  const p=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(path==='/api/import/file'){
   if(typeof p.name!=='string'||p.name.length>300||typeof p.content!=='string')throw new Error('文件参数不正确');
   reply(res,200,await parseFile(p.name,p.content,p.url));return;
  }
  if(typeof p.url!=='string'||p.url.length>10000||!httpUrl(p.url))throw new Error('链接格式不正确');
  if(path==='/api/import/link'){reply(res,200,await importLink(p.url));return;}
  const result=await safeFetch(p.url,undefined,path==='/api/import/cover');
  if(!result.ok)throw new Error('读取失败：'+result.reason);
  if(path==='/api/import/feed'){reply(res,200,parseFeed(result.body,result.finalUrl));return;}
  const b=Buffer.from(result.body,'latin1');
  const mime=b.subarray(0,3).equals(Buffer.from([255,216,255]))?'image/jpeg':b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'?'image/webp':b.toString('ascii',0,6).match(/^GIF8[79]a$/)?'image/gif':'';
  if(!mime||b.length>1024*1024)throw new Error('封面不是支持的图片或超过 1 MB');
  reply(res,200,{data:'data:'+mime+';base64,'+b.toString('base64')});
 }catch(e){reply(res,400,{error:e instanceof SyntaxError?'内容格式不正确':e instanceof Error?e.message:'导入失败'});}
}
