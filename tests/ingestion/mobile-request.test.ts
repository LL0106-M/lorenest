import {it,expect} from 'vitest';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {nodeTransport} from '../../src/ingestion/safe-fetch.js';

it('requests mobile share content for XHS hosts while keeping other targets unchanged',async()=>{
 const server=createServer((req,res)=>{res.setHeader('content-type','text/html');res.end(/Mobile/.test(req.headers['user-agent']||'')?'mobile-note':'desktop-or-bot');});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const port=(server.address() as {port:number}).port;
 try{
  for(const host of ['www.xiaohongshu.com','xhslink.com','www.rednote.com']){
   const response=await nodeTransport(new URL(`http://${host}:${port}/shared`),{address:'127.0.0.1',family:4,maxBytes:1000,signal:AbortSignal.timeout(3000)});
   expect(response.body,host).toBe('mobile-note');
  }
  const other=await nodeTransport(new URL(`http://xiaohongshu.com.example.org:${port}/shared`),{address:'127.0.0.1',family:4,maxBytes:1000,signal:AbortSignal.timeout(3000)});
  expect(other.body).toBe('desktop-or-bot');
 }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
});
