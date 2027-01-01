import {it,expect,vi} from 'vitest';
import {parsePage} from '../../src/import/service.js';
import {createItem} from '../../web/model.js';
import {imageRefs,loadImages} from '../../src/import/images.js';
import {AiError,createAiService} from '../../src/ai/service.js';
import {processOne} from '../../src/cloud/worker.js';
import {attachImages} from '../../src/cloud/image-attachment.js';
import {prepareCapture} from '../../src/cloud/input.js';
const url='https://www.xiaohongshu.com/discovery/item/abc123?xsec_token=a_b&xsec_source=pc_share';
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6J9sAAAAASUVORK5CYII=';
it('identifies the actual rednote login-error redirect instead of reporting an empty article',()=>{
 const page=parsePage('<title>小红书</title><div id="app"></div>','https://www.rednote.com/website-login/error');
 expect(page.message).toContain('登录');expect(page.message).toContain('扩展');expect(page.body).toBe('');expect(page.cover).toBe('');expect(page.title).toBe('');
});
it('preserves escaped share parameters, original address and supplied title',()=>{
 const item=createItem('12 【阅读笔记 - 作者 | 小红书】 [原文]('+url.replaceAll('_','\\_')+')');
 expect(item.url).toBe(url);expect(item.originalUrl).toBe(url);expect(item.title).toBe('阅读笔记');
 const nested='https://example.org/article?ref=https://other.example/page';expect(createItem(nested).url).toBe(nested);
});
it('reads only the requested note from serialized state, including ordered images',()=>{
 const state={note:{noteDetailMap:{abc123:{note:{noteId:'abc123',title:'正确标题',desc:'笔记正文',imageList:[{urlDefault:'https://images.example/1.jpg'},{urlDefault:'https://images.example/2.jpg'}]}},other:{note:{title:'推荐内容',desc:'不要读取'}}}}};
 const p=parsePage('<title>小红书</title><script>window.__INITIAL_STATE__='+JSON.stringify(state)+';</script>',url);
 expect(p).toMatchObject({title:'正确标题',body:'笔记正文',cover:'https://images.example/1.jpg',imageCount:2,images:['https://images.example/1.jpg','https://images.example/2.jpg']});
});
it('does not mistake a site shell or another note for the collected note',()=>{
 const p=parsePage('<title>小红书</title><main>推荐内容与登录导航</main><script>window.__INITIAL_STATE__={"note":{"noteDetailMap":{"other":{"note":{"desc":"另一篇笔记"}}}}}</script>',url);
 expect(p.body).toBe('');expect(p.title).toBe('');expect(p.message).toContain('未返回');
});
it('does not execute state expressions and bounds the image list',()=>{
 expect(parsePage('<script>window.__INITIAL_STATE__={note:globalThis.evil()}</script>',url).body).toBe('');
 expect(()=>imageRefs(['javascript:alert(1)'],url)).toThrow();expect(()=>imageRefs(Array(7).fill(png),url)).toThrow();
 expect(()=>prepareCapture({requestId:'test-images',url,images:['data:image/svg+xml,hi']})).toThrow();
});
it('does not forward failed or non-image downloads to the model',async()=>{
 const fetcher=vi.fn(async()=>({ok:true,body:'<html>login</html>',contentType:'text/html',status:200,finalUrl:'https://images.example/a'} as const));
 expect((await loadImages(['https://images.example/a'],fetcher))[0]?.data).toBe('');
});
it('sends image bytes to the configured model and validates one result per image',async()=>{
 const fetcher=vi.fn(async(_url:any,_init:any)=>Response.json({choices:[{message:{content:JSON.stringify({images:[{index:1,text:'7429',description:'数字卡片'}]})}}]}));
 const ai=createAiService({provider:'compatible',baseUrl:'https://model.example/v1',model:'vision',apiKey:'test'},fetcher);
 expect((await ai.readImages([png])).images[0]?.text).toBe('7429');
 const payload=JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body));expect(payload.messages[1].content[1].image_url.url).toBe(png);
 const bad=createAiService({provider:'compatible',baseUrl:'https://model.example/v1',model:'vision',apiKey:'test'},async()=>Response.json({choices:[{message:{content:'{"images":[]}'}}]}));await expect(bad.readImages([png])).rejects.toThrow('不完整');
});
function fixture(images=[png]){
 let item:any={...createItem(url),body:'原文',images,topic:'未分类'};const commands:any[]=[];
 const store:any={item:async()=>item,withAi:async(fn:any)=>fn(),command:async(op:string,p:any)=>{commands.push({op,p});if(op==='claim')return {id:'j',lease_token:'t',item_id:item.id,payload:{analyze:true},attempts:1};if(p?.patch)item={...item,...p.patch};return true;}};
 const ai:any={readImages:vi.fn(async()=>({images:[{index:1,text:'图片里的知识',description:'文字卡片'}],model:'test'})),analyze:vi.fn(async()=>({summary:'图文摘要',tags:['图文'],topic:'AI 学习',model:'test'}))};
 return {store,ai,commands,get:()=>item};
}
it('persists original address and image evidence before summarizing',async()=>{
 const f=fixture();await processOne(f.store,f.ai);expect(f.get().url).toBe(url);expect(f.get().imageSourceBody).toBe('原文');expect(f.get().body).toContain('AI 识别，需核对');expect(f.ai.analyze.mock.calls[0][0].body).toContain('图片里的知识');expect(f.commands.at(-1).p.status).toBe('done');
});
it('marks incomplete image coverage and preserves the acquired text',async()=>{
 const f=fixture([png,'https://images.example/missing']);await processOne(f.store,f.ai,undefined,async()=>[{index:0,data:png},{index:1,data:'',error:'blocked'}]);expect(f.get().imageReadStatus).toBe('partial');expect(f.commands.at(-1).p.status).toBe('needs_input');expect(f.get().body).toContain('原文');
});
it('does not overwrite the shared title or original URL with a generic landing page',async()=>{
 const f=fixture([]);f.get().body='';f.get().title='用户提供的标题';await processOne(f.store,f.ai,async()=>({url:'https://www.xiaohongshu.com/',title:'小红书',body:'',cover:'',author:'',publishedAt:'',status:'needs_input',coverage:'link_only',provenance:'web',message:'页面受限'}));expect(f.get().title).toBe('用户提供的标题');expect(f.get().url).toBe(url);expect(f.commands.at(-1).p.message).toBe('页面受限');
});
it('reports curated AI errors while keeping unknown exception details private',async()=>{
 for(const error of [new AiError('模型服务请求失败，请检查模型名称、授权和服务状态。',502),new Error('private upstream detail')]){
  const f=fixture();f.ai.readImages.mockRejectedValue(error);await processOne(f.store,f.ai);
  const message=f.commands.at(-1).p.message;
  expect(message).toContain(error instanceof AiError?error.message:'整理暂未完成');
  expect(message).not.toContain('private upstream detail');expect(f.get().body).toBe('原文');
 }
});
it.each(['initial','setup'])('reads mobile %s state from the matching note without desktop selectors',kind=>{
 const note={noteId:'abc123',title:'手机图文笔记',desc:'手机分享页的正文',user:{nickName:'测试作者'},imageList:[{url:'https://sns-webpic-qc.xhscdn.com/mobile.jpg'}]};
 const state=kind==='initial'?{noteData:{data:{noteData:note}}}:{LAUNCHER_SSR_STORE_PAGE_DATA:{noteData:note}};
 const marker=kind==='initial'?'__INITIAL_STATE__':'__SETUP_SERVER_STATE__';
 const page=parsePage('<title>小红书</title><script>window.'+marker+'='+JSON.stringify(state)+'</script>',url);
 expect(page).toMatchObject({title:'手机图文笔记',body:'手机分享页的正文',author:'测试作者',images:['https://sns-webpic-qc.xhscdn.com/mobile.jpg'],imageCount:1,status:'ready'});
});
it('rejects mobile state for a different note and ignores executable state expressions',()=>{
 const wrong={noteData:{data:{noteData:{noteId:'other',desc:'另一篇正文',imageList:[{url:'https://example.org/other.jpg'}]}}}};
 expect(parsePage('<script>window.__INITIAL_STATE__='+JSON.stringify(wrong)+'</script>',url).body).toBe('');
 expect(parsePage('<script>window.__SETUP_SERVER_STATE__=evil()</script>',url).images||[]).toEqual([]);
});
it('does not replace a title with a hostname after an inaccessible page fetch',async()=>{
 const f=fixture([]);f.get().body='';f.get().title='www.xiaohongshu.com';
 await processOne(f.store,f.ai,async()=>({url,title:'www.xiaohongshu.com',body:'',cover:'',author:'',publishedAt:'',status:'needs_input',coverage:'link_only',provenance:'web',message:'读取受限'}));
 expect(f.get().title).toBe('小红书笔记（待读取）');expect(f.get().url).toBe(url);expect(f.commands.at(-1).p.status).toBe('needs_input');
});
it('attaches only to an owned item, retaining its deduplication identity',async()=>{
 const item={...createItem(url),body:'原文',note:'我的想法'},command=vi.fn(async(_op:string,_p:any)=>true);
 const store:any={item:async()=>item,command,snapshot:async()=>({items:[item],jobs:[{id:'old',itemId:item.id,status:'running'}]})};
 await attachImages(store,{id:item.id,images:[png],analyze:true});expect(command.mock.calls[0]).toEqual(['cancel',{id:'old'}]);expect(command.mock.calls[1]?.[1]).toMatchObject({changes:[{source_key:'xhs:abc123',after:{url,body:'原文',note:'我的想法',images:[png]}}]});
 await expect(attachImages({...store,item:async()=>null},{id:'other',images:[png],analyze:true})).rejects.toThrow('不存在');
});
