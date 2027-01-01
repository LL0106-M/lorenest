import {describe,it,expect,vi,afterEach} from 'vitest';
import {JSDOM} from 'jsdom';
import {capturePage} from '../browser-extension/capture-page.js';
import {normalizeEndpoint,sendCapture} from '../browser-extension/client.js';
afterEach(()=>vi.unstubAllGlobals());
describe('extension capture boundaries',()=>{
 it('captures the current note gallery from serialized data before lazy images render',()=>{
  const note={noteId:'abc123',title:'当前笔记',desc:'完整正文',imageList:Array.from({length:8},(_,i)=>({urlDefault:'https://sns-img.xhscdn.com/'+i+'.jpg'}))};
  const state={note:{noteDetailMap:{other:{note:{noteId:'other',title:'推荐笔记',imageList:[{urlDefault:'https://sns-img.xhscdn.com/unrelated.jpg'}]}},abc123:{note}}}};
  const d=new JSDOM('<title>小红书</title><script>window.__INITIAL_STATE__='+JSON.stringify(state)+'</script><div class="note-slider"><img src="https://sns-img.xhscdn.com/0.jpg"></div>',{url:'https://www.xiaohongshu.com/explore/abc123?xsec_token=a_b'});
  vi.stubGlobal('window',d.window);vi.stubGlobal('document',d.window.document);vi.stubGlobal('location',d.window.location);
  try{expect(capturePage()).toMatchObject({title:'当前笔记',body:'完整正文',imageCount:8,url:'https://www.xiaohongshu.com/explore/abc123?xsec_token=a_b',images:Array.from({length:6},(_,i)=>'https://sns-img.xhscdn.com/'+i+'.jpg')});}finally{d.window.close();}
 });
 it('normalizes protocol-relative lazy image URLs in the current gallery',()=>{
  const d=new JSDOM('<div id="detail-desc">正文</div><div class="note-slider"><img data-src="//sns-img.xhscdn.com/lazy.jpg"></div>',{url:'https://www.xiaohongshu.com/explore/abc123'});
  vi.stubGlobal('window',d.window);vi.stubGlobal('document',d.window.document);vi.stubGlobal('location',d.window.location);
  try{expect(capturePage().images).toEqual(['https://sns-img.xhscdn.com/lazy.jpg']);}finally{d.window.close();}
 });
 it('does not execute serialized expressions or use another note as the source',()=>{
  const d=new JSDOM('<script>window.__INITIAL_STATE__={"note":{"noteDetailMap":{"other":{"note":{"desc":"推荐正文"}}}},"bad":globalThis.evil()}</script>',{url:'https://www.xiaohongshu.com/explore/abc123'});
  vi.stubGlobal('window',d.window);vi.stubGlobal('document',d.window.document);vi.stubGlobal('location',d.window.location);
  const evil=vi.fn();vi.stubGlobal('evil',evil);
  try{expect(()=>capturePage()).toThrow(/笔记/);expect(evil).not.toHaveBeenCalled();}finally{d.window.close();}
 });
 it('takes images only from the note gallery and reports when there are more than six',()=>{const d=new JSDOM('<title>小红书</title><div id="detail-title">真实笔记</div><div id="detail-desc">笔记正文</div><img src="https://example.org/avatar.png"><div class="note-slider">'+Array.from({length:8},(_,i)=>'<img src="https://sns-img.xhscdn.com/'+i+'.jpg">').join('')+'</div>',{url:'https://www.xiaohongshu.com/explore/abc123'});vi.stubGlobal('window',d.window);vi.stubGlobal('document',d.window.document);vi.stubGlobal('location',d.window.location);expect(capturePage()).toMatchObject({title:'真实笔记',body:'笔记正文',imageCount:8});expect(capturePage().images).toHaveLength(6);expect(capturePage().images.every((x:string)=>x.includes('xhscdn.com'))).toBe(true);d.window.close();});
 it('keeps article text but strips unrelated page controls',()=>{const d=new JSDOM('<title>T</title><article><p>Original</p><button>Ignore</button><script>SECRET</script></article>',{url:'https://example.org/a'});vi.stubGlobal('window',d.window);vi.stubGlobal('document',d.window.document);vi.stubGlobal('location',d.window.location);expect(capturePage()).toMatchObject({title:'T',body:'Original',kind:'page'});d.window.close();});
 it('never clips video-page comments as a transcript',()=>{const d=new JSDOM('<title>Video</title><main>description comments recommendations</main>',{url:'https://www.bilibili.com/video/BV12345'});vi.stubGlobal('window',d.window);vi.stubGlobal('document',d.window.document);vi.stubGlobal('location',d.window.location);expect(capturePage().body).toBe('');d.window.close();});
 it('requires HTTPS for remote servers and disallows credentials in URLs',()=>{expect(normalizeEndpoint('http://127.0.0.1:4173/')).toBe('http://127.0.0.1:4173');expect(normalizeEndpoint('https://example.org')).toBe('https://example.org');for(const address of ['http://example.org','https://user:password@example.org','https://example.org/path','https://example.org?token=x'])expect(()=>normalizeEndpoint(address)).toThrow();});
 it('uses a write credential without cookies and does not follow redirects',async()=>{const f=vi.fn(async(..._args:any[])=>new Response(JSON.stringify({itemId:'i',message:'Saved'}),{status:202}));await sendCapture('http://127.0.0.1:4173','token',{requestId:'test'},f);expect(f.mock.calls[0]![1]).toMatchObject({redirect:'error',credentials:'omit',headers:{Authorization:'Bearer token'}});});
 it('treats invalid acknowledgements as failure so pending data is retained',async()=>{await expect(sendCapture('http://localhost:4173','token',{},async()=>new Response('{}'))).rejects.toThrow(/编号/);});
});
