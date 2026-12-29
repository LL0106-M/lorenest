import {describe,it,expect,vi} from 'vitest';
import {readConfig,createAiService,retrieve,validateAnswer} from '../../src/ai/service.js';
const item={id:'a',title:'RAG 评估',body:'检索评估需要核查引用出处。\n必须记录失败样本。',demo:false};
const config={provider:'ollama' as const,baseUrl:'http://127.0.0.1:11434',model:'qwen3:4b',apiKey:''};
const reply=(data:unknown)=>vi.fn(async()=>new Response(JSON.stringify({message:{content:JSON.stringify(data)}})));
describe('AI configuration and boundaries',()=>{
 it('is disabled without explicit configuration',()=>expect(readConfig({}).provider).toBe('disabled'));
 it('requires HTTPS and secret for remote compatible services',()=>{expect(()=>readConfig({AI_PROVIDER:'compatible',AI_BASE_URL:'http://example.com/v1',AI_MODEL:'qwen',AI_API_KEY:'secret'})).toThrow();expect(()=>readConfig({AI_PROVIDER:'compatible',AI_BASE_URL:'https://example.com/v1',AI_MODEL:'qwen'})).toThrow();});
 it('does not allow remote Ollama masquerading as local',()=>expect(()=>readConfig({AI_PROVIDER:'ollama',AI_BASE_URL:'https://example.com',AI_MODEL:'qwen'})).toThrow());
 it('does not send empty material to a provider',async()=>{const call=reply({});await expect(createAiService(config,call).analyze({...item,body:''})).rejects.toThrow();expect(call).not.toHaveBeenCalled();});
 it('validates classifier output instead of accepting arbitrary categories',async()=>{const service=createAiService(config,reply({summary:'摘要',topic:'错误类别',tags:['RAG']}));await expect(service.analyze(item)).rejects.toThrow();});
 it('returns suggestions with no writes and no notes/URLs in model request',async()=>{const call=reply({summary:'检查引用与失败样本。',topic:'AI 学习',tags:['RAG']});const result=await createAiService(config,call).analyze({...item,note:'private',url:'https://secret'});expect(result.topic).toBe('AI 学习');expect(JSON.stringify(call.mock.calls)).not.toContain('private');expect(item.body).toContain('检索评估');});
 it('normalizes provider failures without leaking upstream response',async()=>{const call=vi.fn(async()=>new Response('API_KEY=secret',{status:401}));await expect(createAiService(config,call).analyze(item)).rejects.toThrow('模型服务');});
});
describe('grounded retrieval',()=>{
 it('matches natural Chinese questions via bigrams',()=>expect(retrieve([item],'怎样核查引用？')[0]?.itemId).toBe('a'));
 it('returns no unrelated or empty evidence',()=>expect(retrieve([item,{...item,id:'b',body:''}],'香蕉产量')).toEqual([]));
 it('bounds evidence size',()=>expect(retrieve([{...item,body:'评估'.repeat(40000)}],'评估').reduce((n,e)=>n+e.text.length,0)).toBeLessThanOrEqual(12000));
 it('rejects fabricated source IDs or altered quotes',()=>{const sources=retrieve([item],'引用');expect(()=>validateAnswer({answer:'答案',citations:[{sourceId:'S99',quote:'原文'}]},sources)).toThrow();expect(()=>validateAnswer({answer:'答案',citations:[{sourceId:'S1',quote:'杜撰引文'}]},sources)).toThrow();});
 it('requires citations for generated answers',()=>expect(()=>validateAnswer({answer:'答案',citations:[]},retrieve([item],'引用'))).toThrow());
 it('attaches server-owned metadata to valid exact quotes',()=>{const sources=retrieve([item],'引用');const result=validateAnswer({answer:'需要核查出处。',citations:[{sourceId:'S1',quote:'核查引用出处'}]},sources);expect(result.citations[0]?.itemId).toBe('a');});
 it('skips generation with no retrieval matches',async()=>{const call=reply({});const result=await createAiService(config,call).chat({question:'香蕉产量',items:[item],history:[]});expect(result.grounded).toBe(false);expect(call).not.toHaveBeenCalled();});
});
describe('provider contracts and scoped questions',()=>{
 it('uses compatible endpoint with server-side auth and strips untrusted fields',async()=>{
  const calls:Array<{url:string;init:RequestInit|undefined}>=[];
  const call:typeof fetch=async(url,init)=>{calls.push({url:String(url),init});return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({summary:'摘要',topic:'AI 学习',tags:['评估']})}}]}));};
  await createAiService({provider:'compatible',baseUrl:'https://example.com/v1',apiKey:'secret',model:'qwen'},call).analyze({...item,apiKey:'attacker',note:'private-note'});
  expect(calls[0]?.url).toBe('https://example.com/v1/chat/completions');expect(new Headers(calls[0]?.init?.headers).get('Authorization')).toBe('Bearer secret');expect(calls[0]?.init?.body).not.toContain('private-note');
 });
 it('supports a generic question about one explicitly selected item',async()=>{const result=await createAiService(config,reply({answer:'需要核查引用。 [S1]',citations:[{sourceId:'S1',quote:'核查引用出处'}]})).chat({question:'这篇讲什么',scope:'a',items:[item],history:[]});expect(result.grounded).toBe(true);});
 it('never uses material outside the explicit scope',async()=>{const call=reply({});const result=await createAiService(config,call).chat({question:'引用',scope:'missing',items:[item]});expect(result.grounded).toBe(false);expect(call).not.toHaveBeenCalled();});
 it('rejects non-JSON model output',async()=>{const call:typeof fetch=async()=>new Response(JSON.stringify({message:{content:'not JSON'}}));await expect(createAiService(config,call).analyze(item)).rejects.toThrow('解析');});
 it('rejects excessively long analysis rather than silently truncating',async()=>{const call=reply({});await expect(createAiService(config,call).analyze({...item,body:'字'.repeat(20001)})).rejects.toThrow('20,000');expect(call).not.toHaveBeenCalled();});
 it('reports missing model instead of marking connection ready',async()=>{const call:typeof fetch=async()=>new Response(JSON.stringify({models:[{name:'other'}]}));expect((await createAiService(config,call).check()).available).toBe(false);});
});
