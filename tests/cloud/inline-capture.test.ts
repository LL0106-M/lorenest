import {it,expect,vi,afterEach} from 'vitest';
import {JSDOM} from 'jsdom';
import {readFile} from 'node:fs/promises';
import {setupImports} from '../../web/imports.js';
let dom:JSDOM;
afterEach(()=>{dom?.window.close();vi.unstubAllGlobals();});
async function setup(cloud=false){
 dom=new JSDOM(await readFile('web/index.html','utf8'),{url:'http://localhost/'});
 vi.stubGlobal('document',dom.window.document);vi.stubGlobal('sessionStorage',dom.window.sessionStorage);
 vi.stubGlobal('window',dom.window);(dom.window as any).lorenestCloud=cloud;
 const doc=dom.window.document,dialog=doc.querySelector('#import-dialog') as any;dialog.showModal=()=>dialog.setAttribute('open','');dialog.close=()=>dialog.removeAttribute('open');
 let state:any={items:[],jobs:[],feeds:[]};const detail=vi.fn();
 const refresh=vi.fn(async()=>{});
 const controller=setupImports({getState:()=>state,acceptSnapshot:(s:any)=>{state=s;},refresh,toast:vi.fn(),openDetail:detail});
 const submit=()=>((doc.querySelector('#quick-capture-form') as any).onsubmit({preventDefault(){}}));
 return {doc,dialog,controller,submit,detail,setState:(s:any)=>{state=s;controller.render(s);}};
}
it('opens directly on a link field and renders result without navigation',async()=>{
 const f=await setup();f.controller.open();expect(f.doc.activeElement?.id).toBe('quick-link');
 expect(f.doc.querySelector('#import-history')?.hasAttribute('open')).toBe(false);
 (f.doc.querySelector('#quick-link') as HTMLTextAreaElement).value='https://example.org/post';
 const fetcher=vi.fn(async(_url:string,_options:unknown)=>Response.json({itemId:'one',jobId:'job'}));vi.stubGlobal('fetch',fetcher);
 await f.submit();expect(fetcher.mock.calls[0]?.[0]).toBe('/api/capture');
 f.setState({items:[{id:'one',title:'实际标题',summary:'实际摘要',tags:['阅读']}],jobs:[{id:'job',status:'done',message:'摘要和原文已保存'}],feeds:[]});
 expect(f.doc.querySelector('#quick-title')?.textContent).toBe('实际标题');expect(f.doc.querySelector('#quick-summary')?.textContent).toBe('实际摘要');
 (f.doc.querySelector('#quick-view') as HTMLButtonElement).click();expect(f.detail).toHaveBeenCalledWith('one');expect(f.dialog.hasAttribute('open')).toBe(false);
});
it('preserves input and idempotency key after a failed request',async()=>{
 const f=await setup();const input=f.doc.querySelector('#quick-link') as HTMLTextAreaElement;input.value='https://example.org/post';
 const payloads:any[]=[];vi.stubGlobal('fetch',vi.fn(async(_url:any,options:any)=>{payloads.push(JSON.parse(options.body));throw new Error('连接中断');}));
 await f.submit();expect(input.value).toContain('example.org');expect(f.doc.querySelector('#quick-status')?.textContent).toContain('输入已保留');
 await f.submit();expect(payloads[0].requestId).toBe(payloads[1].requestId);
});
it('shows incomplete extraction as requiring source text instead of success',async()=>{
 const f=await setup();(f.doc.querySelector('#quick-link') as HTMLTextAreaElement).value='https://example.org/post';vi.stubGlobal('fetch',vi.fn(async()=>Response.json({itemId:'one',jobId:'job'})));await f.submit();
 f.setState({items:[{id:'one',title:'受限文章',body:''}],jobs:[{id:'job',status:'needs_input',message:'尚未取得正文，请补充'}],feeds:[]});
 expect(f.doc.querySelector('#quick-status')?.textContent).toContain('尚未取得正文');expect(f.doc.querySelector('#quick-view')?.textContent).toBe('查看并补充');
});
it('keeps failed extraction and recovery visible when the same link is saved again',async()=>{
 const f=await setup(true);
 (f.doc.querySelector('#quick-link') as HTMLTextAreaElement).value='https://www.xiaohongshu.com/explore/abc123';
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({itemId:'one',duplicate:true,message:'已收藏'})));
 await f.submit();
 f.setState({items:[{id:'one',platform:'xiaohongshu',title:'未读到的笔记',body:'',images:[]}],jobs:[{id:'old-job',itemId:'one',status:'needs_input',message:'尚未取得正文和图片，请补充原图'}],feeds:[]});
 expect(f.doc.querySelector('#quick-status')?.textContent).toContain('尚未取得正文和图片');
 expect(f.doc.querySelector('#quick-view')?.textContent).toBe('查看并补充');
 expect((f.doc.querySelector('#quick-clip') as HTMLElement).hidden).toBe(false);
});
