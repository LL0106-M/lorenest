import {describe,it,expect} from 'vitest';
import type {AddressInfo} from 'node:net';
import {createPrototypeServer} from '../src/prototype/server.js';
import {createAiService} from '../src/ai/service.js';
import {KnowledgeStore} from '../src/library/store.js';
const input={requestId:'request-test-001',url:'https://example.org/article',body:'Original body.',kind:'page',analyze:false};
async function run(test:(base:string,store:KnowledgeStore)=>Promise<void>){const store=new KnowledgeStore(':memory:');const server=createPrototypeServer(createAiService({provider:'disabled',model:'',apiKey:'',baseUrl:''}),store,{readLink:async()=>{throw new Error('not expected');},readFeed:async()=>({title:'',entries:[]}),readFile:async()=>({entries:[]}),analyze:async()=>{throw new Error('not expected');}});await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+(server.address() as AddressInfo).port;try{await test(base,store);}finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}}
function post(base:string,path:string,payload:unknown,headers:Record<string,string>={Origin:base,'X-Shizhi-Request':'1'}){return fetch(base+'/api/capture'+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(payload)});}
describe('capture HTTP permissions and persistence',()=>{
 it('allows same-origin capture and returns only a receipt',()=>run(async(base,store)=>{const r=await post(base,'',input);expect(r.status).toBe(202);const data=await r.json();expect(data).toHaveProperty('itemId');expect(data).not.toHaveProperty('items');expect(store.get('item',data.itemId)?.body).toBe(input.body);}));
 it('rejects anonymous, cross-site and non-JSON writes',()=>run(async base=>{expect((await post(base,'',input,{})).status).toBe(401);expect((await post(base,'',input,{Origin:'https://evil.example','X-Shizhi-Request':'1'})).status).toBe(403);expect((await fetch(base+'/api/capture',{method:'POST',headers:{Origin:base,'X-Shizhi-Request':'1','Content-Type':'text/plain'},body:JSON.stringify(input)})).status).toBe(415);}));
 it('allows a device to submit but not list, read library, or manage devices; revocation is immediate',()=>run(async base=>{
  const issued=await post(base,'/devices',{label:'Test extension'});expect(issued.status).toBe(201);const d=await issued.json();const headers={Authorization:'Bearer '+d.token};
  expect((await post(base,'',input,headers)).status).toBe(202);
  expect((await post(base,'',{...input,requestId:'extension-request'}, {...headers,Origin:'chrome-extension://test-extension'})).status).toBe(202);
  expect((await post(base,'/list',{},headers)).status).toBe(403);
  expect((await post(base,'/devices',{label:'Another'},headers)).status).toBe(403);
  expect((await fetch(base+'/api/library/state',{headers})).status).toBe(403);
  expect((await post(base,'/revoke',{id:d.id})).status).toBe(200);
  expect((await post(base,'',input,headers)).status).toBe(401);
 }));
 it('does not mutate on a share GET and serves the receiving UI and manifest',()=>run(async(base,store)=>{const r=await fetch(base+'/capture?text=https%3A%2F%2Fexample.org');expect(r.status).toBe(200);expect(await r.text()).toContain('capture-form');expect(store.records('item')).toHaveLength(0);const m=await(await fetch(base+'/manifest.webmanifest')).json();expect(m.share_target.method).toBe('GET');expect((await fetch(base+'/sw.js')).status).toBe(200);}));
 it('rejects oversized and malformed input without creating tasks',()=>run(async(base,store)=>{expect((await post(base,'',{...input,body:'a'.repeat(100001)})).status).toBe(400);expect((await post(base,'',{...input,text:'a'.repeat(700001)})).status).toBe(413);expect(store.jobs()).toHaveLength(0);}));
});
