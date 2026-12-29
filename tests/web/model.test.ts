import { describe, it, expect } from 'vitest';
import { createItem, addItem, matchingEvidence, decodeState, encodeState, exportMarkdown } from '../../web/model.js';

describe('mobile knowledge data', () => {
  it('extracts a shared URL and recognizes the platform', () => {
    expect(createItem('推荐 https://b23.tv/abc。', '学习')).toMatchObject({ platform: 'bilibili', url: 'https://b23.tv/abc', topic: '学习', body: '', demo: false });
  });
  it('keeps required share parameters', () => {
    expect(createItem('https://www.xiaohongshu.com/explore/a?xsec_token=abc&xsec_source=share').url).toContain('xsec_token=abc');
  });
  it('does not silently select from multiple links', () => {
    expect(() => createItem('https://b23.tv/a https://mp.weixin.qq.com/s/b')).toThrow('一次添加一个');
  });
  it('requires a valid http link and rejects credentials', () => {
    expect(() => createItem('javascript:alert(1)')).toThrow();
    expect(() => createItem('https://user:pass@example.com')).toThrow();
  });
  it('does not mistake a lookalike domain for a platform', () => {
    expect(createItem('https://bilibili.com.evil.example/a').platform).toBe('web');
  });
  it('keeps one item when Bilibili tracking varies', () => {
    const first = createItem('https://www.bilibili.com/video/BVabc/?spm_id_from=one');
    expect(addItem([first], createItem('https://www.bilibili.com/video/BVabc/?spm_id_from=two'))).toMatchObject({ duplicate: true, items: [first] });
  });
  it('matches only body evidence and preserves source ids', () => {
    const link = {...createItem('https://b23.tv/a'),title:'AI 面试'};
    const body = {...createItem('https://b23.tv/b'),body:'AI 面试需要说明评估指标。\n另外保存测试样本。'};
    expect(matchingEvidence([link,body], '面试')).toEqual([{id:body.id,title:body.title,text:'AI 面试需要说明评估指标。'}]);
    expect(matchingEvidence([body], '不存在的知识')).toEqual([]);
  });
  it('respects a selected source', () => {
    const a={...createItem('https://b23.tv/a'),body:'面试材料 A'};
    const b={...createItem('https://b23.tv/b'),body:'面试材料 B'};
    expect(matchingEvidence([a,b],'面试',b.id).map((e:any)=>e.id)).toEqual([b.id]);
  });
  it('roundtrips local content and rejects malformed state', () => {
    const state={items:[createItem('https://b23.tv/a')],notes:[]};
    expect(decodeState(encodeState(state))).toEqual(state);
    expect(()=>decodeState('{broken')).toThrow();
    expect(()=>decodeState('{"version":1,"items":[{"id":"bad"}],"notes":[]}')).toThrow();
  });
  it('rejects unsafe source URLs in restored records', () => {
    const item={...createItem('https://b23.tv/a'),url:'javascript:alert(1)'};
    expect(()=>decodeState(JSON.stringify({version:1,items:[item],notes:[]}))).toThrow();
  });
  it('exports supplied body without inventing a summary', () => {
    const item={...createItem('https://b23.tv/a'),body:'用户提供的原文',title:'我的收藏'};
    expect(exportMarkdown(item)).toContain('用户提供的原文');
    expect(exportMarkdown({...item,body:''})).toContain('尚未取得正文');
  });
});

import { commitState, currentEvidence } from '../../web/model.js';
describe('review regression',()=>{
  it('rejects multiple links separated by Chinese punctuation',()=>{expect(()=>createItem('https://b23.tv/a，https://mp.weixin.qq.com/s/b')).toThrow('一次添加一个');});
  it('separates Chinese prose after a share URL',()=>{expect(createItem('推荐 https://b23.tv/a。这个值得看').url).toBe('https://b23.tv/a');});
  it('does not overwrite a newer tab snapshot',()=>{
    const initial=encodeState({items:[],notes:[]});let raw=initial;
    const storage={getItem:()=>raw,setItem:(_key:string,value:string)=>{raw=value;}};
    const newer={items:[createItem('https://example.com/new')],notes:[]};
    commitState(storage,initial,newer);
    expect(()=>commitState(storage,initial,{items:[],notes:[]})).toThrow('其他页面');
    expect(decodeState(raw)).toEqual(newer);
  });
  it('removes deleted or edited evidence from a previous answer',()=>{
    const item={...createItem('https://example.com/a'),body:'旧资料正文'};
    const evidence=matchingEvidence([item],'资料');
    expect(currentEvidence(evidence,[])).toEqual([]);
    expect(currentEvidence(evidence,[{...item,body:'已经改写'}])).toEqual([]);
    expect(currentEvidence(evidence,[item])).toEqual(evidence);
  });
});

describe('storage write/read consistency',()=>{
  it('rejects an oversized library before replacing stored content',()=>{
    let raw=encodeState({items:[],notes:[]});const initial=raw;
    const storage={getItem:()=>raw,setItem:(_key:string,v:string)=>{raw=v;}};
    const template=createItem('https://example.com/a');
    expect(()=>commitState(storage,raw,{items:Array.from({length:2001},(_,n)=>({...template,id:String(n)})),notes:[]})).toThrow();
    expect(raw).toBe(initial);
  });
});
