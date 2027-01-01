import {it,expect,vi,afterEach} from 'vitest';
import {JSDOM} from 'jsdom';
import {readFile} from 'node:fs/promises';
const readImages=vi.hoisted(()=>vi.fn());
vi.mock('../../web/image-input.js',()=>({readImageFiles:readImages}));
let dom:JSDOM;
afterEach(()=>{dom?.window.close();vi.unstubAllGlobals();vi.resetModules();readImages.mockReset();});
async function setup(){
 dom=new JSDOM(await readFile('web/capture.html','utf8'),{url:'https://example.org/capture'});
 for(const key of ['window','document','location','history','sessionStorage','localStorage','navigator'])vi.stubGlobal(key,(dom.window as any)[key]);
 const payloads:any[]=[];let fail=true;
 vi.stubGlobal('fetch',vi.fn(async(url:string,options:any)=>{if(url==='/api/ai/status')return Response.json({configured:true,model:'test'});payloads.push(JSON.parse(options.body));if(fail)throw new Error('连接中断');return Response.json({message:'已补全原收藏',enriched:true});}));
 await import('../../web/capture.js');
 const doc=dom.window.document,input=doc.getElementById('capture-images') as HTMLInputElement;
 const link=doc.getElementById('capture-text') as HTMLInputElement;link.value='https://www.xiaohongshu.com/explore/abc123';
 const choose=(name:string)=>{Object.defineProperty(input,'files',{configurable:true,value:[new dom.window.File(['image'],name,{type:'image/png'})]});input.dispatchEvent(new dom.window.Event('change'));};
 return {doc,input,payloads,choose,success:()=>{fail=false;},submit:()=> (doc.getElementById('capture-form') as any).onsubmit({preventDefault(){}})};
}
it('sends phone images as a clip and retries with identical bytes and receipt without storing images in session storage',async()=>{
 const f=await setup();expect(f.input).not.toBeNull();f.choose('phone.png');readImages.mockResolvedValue(['data:image/jpeg;base64,phone']);
 (f.doc.getElementById('capture-analyze') as HTMLInputElement).checked=true;
 await f.submit();await f.submit();
 expect(f.payloads).toHaveLength(2);expect(f.payloads[0]).toEqual(f.payloads[1]);
 expect(f.payloads[0]).toMatchObject({kind:'selection',images:['data:image/jpeg;base64,phone'],analyze:true});
 expect(readImages).toHaveBeenCalledTimes(1);expect(JSON.stringify(dom.window.sessionStorage)).not.toContain('base64');
 f.success();await f.submit();expect(f.doc.getElementById('capture-status')?.textContent).toBe('已补全原收藏');
});
it('uses a new receipt and image bytes after the phone selection changes',async()=>{
 const f=await setup();f.choose('one.png');readImages.mockResolvedValueOnce(['one']);await f.submit();
 f.choose('two.png');readImages.mockResolvedValueOnce(['two']);await f.submit();
 expect(f.payloads[0].requestId).not.toBe(f.payloads[1].requestId);expect(f.payloads[1].images).toEqual(['two']);
});
it('keeps the phone form available when image preparation fails',async()=>{
 const f=await setup();f.choose('bad.png');readImages.mockRejectedValue(new Error('图片读取失败'));await f.submit();
 expect(f.payloads).toHaveLength(0);expect(f.doc.getElementById('capture-status')?.textContent).toContain('图片读取失败');
 expect((f.doc.getElementById('capture-form') as HTMLFormElement).hidden).toBe(false);expect(f.input.disabled).toBe(false);
});
