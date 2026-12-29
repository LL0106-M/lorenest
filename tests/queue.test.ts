import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {describe,it,expect,vi} from 'vitest';
import {KnowledgeStore} from '../src/library/store.js';
import {ImportQueue} from '../src/library/queue.js';
const entry={url:'https://example.org/a',title:'Source',body:'Original text',cover:'',author:'',publishedAt:'',status:'ready',coverage:'extracted',provenance:'web',message:'Read'};
function setup(overrides:any={}){const store=new KnowledgeStore(':memory:');const deps={readLink:vi.fn(async()=>entry),readFeed:vi.fn(async()=>({title:'Feed',entries:[entry]})),readFile:vi.fn(async()=>({entries:[entry]})),analyze:vi.fn(async()=>({summary:'Summary',topic:'产品思考',tags:['tag'],model:'test'})),...overrides};return {store,deps,queue:new ImportQueue(store,deps)};}
describe('durable import worker',()=>{
 it('persists source and analysis without browser involvement',async()=>{const c=setup();const j=c.store.enqueue('entry',{entry:{url:entry.url},analyze:true});await c.queue.tick();expect(c.store.job(j.id).status).toBe('done');expect(c.store.snapshot().items[0]!).toMatchObject({body:'Original text',summary:'Summary'});c.store.close();});
 it('retries analysis without refetching source',async()=>{const c=setup({analyze:vi.fn().mockRejectedValueOnce(new Error('temporary')).mockResolvedValue({summary:'Recovered',tags:[],topic:'未分类',model:'test'})});const j=c.store.enqueue('entry',{entry:{url:entry.url},analyze:true});await c.queue.tick();expect(c.store.job(j.id)).toMatchObject({status:'retry',phase:'analyze'});expect(c.store.snapshot().items[0]!.body).toBe('Original text');c.store.updateJob(j.id,{nextRun:0});await c.queue.tick();expect(c.deps.readLink).toHaveBeenCalledTimes(1);expect(c.store.job(j.id).status).toBe('done');c.store.close();});
 it('leaves blocked pages pending instead of treating them as knowledge',async()=>{const c=setup({readLink:async()=>({...entry,body:'',status:'needs_input',retryable:false,message:'访问受限'})});const j=c.store.enqueue('entry',{entry:{url:entry.url},analyze:true});await c.queue.tick();expect(c.store.job(j.id).status).toBe('needs_input');expect(c.deps.analyze).not.toHaveBeenCalled();c.store.close();});
 it('does not resurrect a deleted source after an in-flight fetch',async()=>{let release:any;const c=setup({readLink:()=>new Promise(r=>release=r)});c.store.enqueue('entry',{entry:{url:entry.url},analyze:false});const work=c.queue.tick();const i=c.store.snapshot().items[0]!;c.store.mutate([{kind:'item',id:i.id,before:i,after:null}]);release(entry);await work;expect(c.store.snapshot().items).toHaveLength(0);c.store.close();});
 it('keeps user edits made while analysis runs',async()=>{let release:any;const c=setup({analyze:()=>new Promise(r=>release=r)});const j=c.store.enqueue('entry',{entry,analyze:true});const work=c.queue.tick();const i=c.store.snapshot().items[0]!;c.store.patch('item',i.id,{body:'My edited text'});release({summary:'Stale',topic:'未分类',tags:[],model:'test'});await work;expect(c.store.snapshot().items[0]!.summary).not.toBe('Stale');expect(c.store.job(j.id).status).toBe('needs_input');c.store.close();});
 it('expands file jobs transactionally and drops raw upload after completion',async()=>{const c=setup();const j=c.store.enqueue('file',{name:'a.md',content:'Original text',analyze:false});await c.queue.tick();expect(c.store.job(j.id).payload.content).toBeUndefined();await c.queue.tick();expect(c.store.snapshot().items).toHaveLength(1);c.store.close();});
 it('schedules RSS without an open browser',async()=>{const c=setup();c.store.put('feed',{id:'f',url:'https://example.org/feed',title:'Feed',enabled:true,analyze:false,nextRun:0});await c.queue.tick();await c.queue.tick();expect(c.store.snapshot().items).toHaveLength(1);expect(c.deps.readFeed).toHaveBeenCalledTimes(1);c.store.close();});
});

describe('interrupted stage recovery',()=>{
 it('resumes persisted analysis after reopening SQLite without fetching again',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'shizhi-recovery-'));let release:any;
  try{
   const path=join(dir,'db.sqlite');const first=new KnowledgeStore(path);
   const old=new ImportQueue(first,{readLink:async()=>entry,readFeed:async()=>({title:'F',entries:[]}),readFile:async()=>({entries:[]}),analyze:()=>new Promise(r=>release=r)});
   const job=first.enqueue('entry',{entry,analyze:true});const pending=old.tick();expect(first.job(job.id).phase).toBe('analyze');old.stop();release({summary:'Discard after shutdown',tags:[],topic:'未分类',model:'test'});await pending;first.close();
   const restored=new KnowledgeStore(path);restored.recover();const readLink=vi.fn(async()=>entry);
   const worker=new ImportQueue(restored,{readLink,readFeed:async()=>({title:'F',entries:[]}),readFile:async()=>({entries:[]}),analyze:async()=>({summary:'Resumed',tags:[],topic:'未分类',model:'test'})});await worker.tick();
   expect(readLink).not.toHaveBeenCalled();expect(restored.job(job.id).status).toBe('done');expect(restored.snapshot().items[0]!.summary).toBe('Resumed');restored.close();
  }finally{rmSync(dir,{recursive:true,force:true});}
 });
 it('stops after three AI failures while retaining source text',async()=>{
  const c=setup({analyze:vi.fn(async()=>{throw new Error('temporary');})});const j=c.store.enqueue('entry',{entry,analyze:true});
  for(let n=0;n<3;n++){await c.queue.tick();c.store.updateJob(j.id,{nextRun:0});}
  expect(c.deps.analyze).toHaveBeenCalledTimes(3);expect(c.store.job(j.id).status).toBe('failed');expect(c.store.snapshot().items[0]!.body).toBe('Original text');c.store.close();
 });
});
