import {describe,it,expect} from 'vitest';
import {createPrototypeServer} from '../src/prototype/server.js';
import {createAiService} from '../src/ai/service.js';
import type {AddressInfo} from 'node:net';
async function run(fn:(url:string)=>Promise<void>){const server=createPrototypeServer(createAiService({provider:'disabled',model:'',apiKey:'',baseUrl:''}));await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));try{await fn('http://127.0.0.1:'+(server.address() as AddressInfo).port);}finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}}
const headers=(url:string)=>({'Origin':url,'X-Shizhi-Request':'1','Content-Type':'application/json'});
describe('import HTTP',()=>{
 it('rejects cross origin and missing header',()=>run(async url=>{for(const h of [{'Origin':'https://evil.example'},{'Origin':url}]){const r=await fetch(url+'/api/import/file',{method:'POST',headers:h,body:'{}'});expect(r.status).toBe(403);}}));
 it('imports file text through actual route',()=>run(async url=>{const r=await fetch(url+'/api/import/file',{method:'POST',headers:headers(url),body:JSON.stringify({name:'note.md',content:'# Real route\nTest body'})});expect(r.status).toBe(200);expect((await r.json()).entries[0].body).toContain('Test body');}));
 it('blocks loopback link and cover retrieval',()=>run(async url=>{const link=await fetch(url+'/api/import/link',{method:'POST',headers:headers(url),body:JSON.stringify({url})});expect((await link.json()).status).toBe('needs_input');const cover=await fetch(url+'/api/import/cover',{method:'POST',headers:headers(url),body:JSON.stringify({url})});expect(cover.status).toBe(400);}));
 it('rejects malformed requests and wrong methods',()=>run(async url=>{expect((await fetch(url+'/api/import/file')).status).toBe(405);const r=await fetch(url+'/api/import/file',{method:'POST',headers:headers(url),body:'{'});expect(r.status).toBe(400);}));
});
