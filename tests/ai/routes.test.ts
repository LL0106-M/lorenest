import {describe,it,expect,vi} from 'vitest';
import {createPrototypeServer} from '../../src/prototype/server.js';
import {createAiService} from '../../src/ai/service.js';
import type {AddressInfo} from 'node:net';
async function withServer(run:(url:string)=>Promise<void>){const ai=createAiService({provider:'disabled',model:'',apiKey:'TOP_SECRET',baseUrl:''});const server=createPrototypeServer(ai);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));try{await run('http://127.0.0.1:'+(server.address() as AddressInfo).port);}finally{await new Promise<void>((r,e)=>server.close(x=>x?e(x):r()));}}
describe('AI HTTP boundary',()=>{
 it('returns truthful disabled status without secrets',()=>withServer(async url=>{const r=await fetch(url+'/api/ai/status');expect(r.status).toBe(200);const text=await r.text();expect(text).not.toContain('TOP_SECRET');expect(JSON.parse(text).configured).toBe(false);}));
 it('denies cross-origin POSTs and requests without the explicit header',()=>withServer(async url=>{for(const headers of ([{'Origin':'https://evil.example','X-Shizhi-Request':'1'},{'Origin':url}] as Record<string,string>[])){const r=await fetch(url+'/api/ai/analyze',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:'{}'});expect(r.status).toBe(403);}}));
 it('returns 503 instead of fake analysis when model is not configured',()=>withServer(async url=>{const r=await fetch(url+'/api/ai/analyze',{method:'POST',headers:{'Content-Type':'application/json','Origin':url,'X-Shizhi-Request':'1'},body:JSON.stringify({id:'1',title:'t',body:'正文',demo:false})});expect(r.status).toBe(503);}));
 it('rejects malformed JSON and oversized payloads',()=>withServer(async url=>{const headers={'Content-Type':'application/json','Origin':url,'X-Shizhi-Request':'1'};const bad=await fetch(url+'/api/ai/chat',{method:'POST',headers,body:'{'});expect(bad.status).toBe(400);const large=await fetch(url+'/api/ai/chat',{method:'POST',headers,body:JSON.stringify({body:'a'.repeat(2*1024*1024)})});expect(large.status).toBe(413);}));
 it('keeps private files unreachable and enables only same-origin browser connections',()=>withServer(async url=>{expect((await fetch(url+'/.env')).status).toBe(404);expect((await fetch(url+'/')).headers.get('content-security-policy')).toContain("connect-src 'self'");}));
});
