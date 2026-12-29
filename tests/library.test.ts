import {describe,it,expect} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {KnowledgeStore} from '../src/library/store.js';
const item={id:'one',url:'https://example.org/a',title:'A',platform:'web',topic:'未分类',body:'Original',note:'',demo:false,createdAt:'2026-12-29T00:00:00Z'};
describe('durable library',()=>{
 it('survives database reopen with source and notes intact',()=>{const dir=mkdtempSync(join(tmpdir(),'shizhi-'));try{let s=new KnowledgeStore(join(dir,'library.sqlite'));s.mutate([{kind:'item',id:item.id,before:null,after:item}]);s.close();s=new KnowledgeStore(join(dir,'library.sqlite'));expect(s.snapshot().items[0]!).toEqual(item);s.close();}finally{rmSync(dir,{recursive:true,force:true});}});
 it('rejects stale edits atomically without erasing other records',()=>{const s=new KnowledgeStore(':memory:');s.mutate([{kind:'item',id:item.id,before:null,after:item}]);s.patch('item',item.id,{note:'Updated'});expect(()=>s.mutate([{kind:'item',id:item.id,before:item,after:{...item,body:'Stale'}}])).toThrow(/修改/);expect(s.snapshot().items[0]!.note).toBe('Updated');s.close();});
 it('migrates idempotently and preserves conflicting notes as copies',()=>{const s=new KnowledgeStore(':memory:');s.migrate({items:[item],notes:[]});s.migrate({items:[item],notes:[]});expect(s.snapshot().items).toHaveLength(1);s.patch('item',item.id,{note:'New'});s.migrate({items:[{...item,note:'Old local note'}],notes:[]});expect(s.snapshot().items).toHaveLength(2);s.close();});
 it('recovers running jobs after restart and cancellation does not resurrect',()=>{const s=new KnowledgeStore(':memory:');const j=s.enqueue('entry',{entry:{url:item.url},analyze:false});s.updateJob(j.id,{status:'running',phase:'analyze'});s.recover();expect(s.job(j.id).status).toBe('queued');expect(s.job(j.id).phase).toBe('analyze');s.cancel(j.id);expect(s.nextJob()).toBeUndefined();s.close();});
 it('rejects invalid record shapes',()=>{const s=new KnowledgeStore(':memory:');expect(()=>s.mutate([{kind:'item',id:'bad',before:null,after:{...item,id:'bad',url:'javascript:alert(1)'}}])).toThrow();s.close();});
});

describe('backup durability',()=>{
 it('creates a readable snapshot without replacing the daily backup',()=>{const dir=mkdtempSync(join(tmpdir(),'shizhi-backup-'));try{const s=new KnowledgeStore(join(dir,'library.sqlite'));expect(s.backup()).toBeNull();s.put('item',item);const file=s.backup()!;s.patch('item',item.id,{note:'Newer'});expect(s.backup()).toBe(file);const saved=new KnowledgeStore(file);expect(saved.snapshot().items[0]!.note).toBe('');saved.close();s.close();}finally{rmSync(dir,{recursive:true,force:true});}});
});
