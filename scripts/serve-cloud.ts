import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {loadEnvFile} from 'node:process';
import {resolve,sep,extname} from 'node:path';
import {Readable} from 'node:stream';
import {productionHandler} from '../src/cloud/handler.js';
import {cloudConfig,cloudClients} from '../src/cloud/auth.js';
import {createDispatcher} from '../src/cloud/dispatcher.js';
if(process.env.NODE_ENV!=='production'&&existsSync('.env'))loadEnvFile('.env');
const config=cloudConfig(),port=Number(process.env.PORT||4173),origin=config.origin;
if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid PORT');
const pending=new Set<Promise<unknown>>();
const handler=productionHandler(p=>{pending.add(p);void p.finally(()=>pending.delete(p)).catch(()=>{});},process.env.CLOUD_WORKER_ENABLED==='0'?'request':'continuous');
const dispatcher=createDispatcher({client:cloudClients(config).admin,onError:()=>console.error('后台任务暂未完成，将在下一轮重试。')});
const root=resolve('dist');
if(!existsSync(resolve(root,'index.html'))||!existsSync(resolve(root,'login.html')))throw new Error('请先运行 npm run build:cloud');
const mime:Record<string,string>={'.zip':'application/zip','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.ico':'image/x-icon','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
const server=createServer(async(req,res)=>{
 try{
 const url=new URL(req.url||'/',origin);
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('Cache-Control','no-store');
 if(url.pathname==='/healthz'){
  if(!['GET','HEAD'].includes(req.method||'')){res.writeHead(405,{Allow:'GET, HEAD'});res.end();return;}
  res.setHeader('Content-Type','application/json');res.end(req.method==='HEAD'?undefined:JSON.stringify({status:'ok'}));return;
 }
 if(url.pathname.startsWith('/api/')){
  const headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v!==undefined)headers.set(k,Array.isArray(v)?v.join(','):v);
  const body=['GET','HEAD'].includes(req.method||'GET')?undefined:Readable.toWeb(req) as ReadableStream<Uint8Array>;
  const request=new Request(url,{method:req.method,headers,body,duplex:'half'} as RequestInit);
  const response=await handler(request);res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
 }
 if(!['GET','HEAD'].includes(req.method||'')){res.writeHead(405);res.end();return;}
 const pathname=decodeURIComponent(url.pathname),name=pathname==='/'?'index.html':pathname==='/capture'?'capture.html':pathname.slice(1);
 const file=resolve(root,name),type=mime[extname(file)];
 if(!file.startsWith(root+sep)||!type||name.split(/[\\/]/).some(p=>p.startsWith('.'))){res.writeHead(404);res.end();return;}
 if(!(await stat(file)).isFile()){res.writeHead(404);res.end();return;}
 res.setHeader('Content-Type',type);res.end(req.method==='HEAD'?undefined:await readFile(file));
 }catch{if(!res.headersSent)res.writeHead(404);res.end('暂时无法访问');}
});
server.requestTimeout=120000;
server.on('listening',()=>{if(process.env.CLOUD_WORKER_ENABLED!=='0')dispatcher.start();});
server.on('close',()=>void dispatcher.stop());
for(const signal of ['SIGTERM','SIGINT'] as const)process.once(signal,()=>{server.close();void Promise.all([dispatcher.stop(),...pending]).finally(()=>process.exit(0));});
server.listen(port,process.env.CLOUD_DEV==='1'?'127.0.0.1':'0.0.0.0',()=>console.log('LoreNest cloud runtime: '+origin));
