import {describe,it,expect,vi,afterEach} from 'vitest';
import {JSDOM} from 'jsdom';
import {capturePage} from '../browser-extension/capture-page.js';
import {normalizeEndpoint,sendCapture} from '../browser-extension/client.js';
afterEach(()=>vi.unstubAllGlobals());
describe('extension capture boundaries',()=>{
 it('keeps article text but strips unrelated page controls',()=>{const d=new JSDOM('<title>T</title><article><p>Original</p><button>Ignore</button><script>SECRET</script></article>',{url:'https://example.org/a'});vi.stubGlobal('window',d.window);vi.stubGlobal('document',d.window.document);vi.stubGlobal('location',d.window.location);expect(capturePage()).toMatchObject({title:'T',body:'Original',kind:'page'});d.window.close();});
 it('never clips video-page comments as a transcript',()=>{const d=new JSDOM('<title>Video</title><main>description comments recommendations</main>',{url:'https://www.bilibili.com/video/BV12345'});vi.stubGlobal('window',d.window);vi.stubGlobal('document',d.window.document);vi.stubGlobal('location',d.window.location);expect(capturePage().body).toBe('');d.window.close();});
 it('requires HTTPS for remote servers and disallows credentials in URLs',()=>{expect(normalizeEndpoint('http://127.0.0.1:4173/')).toBe('http://127.0.0.1:4173');expect(normalizeEndpoint('https://example.org')).toBe('https://example.org');for(const address of ['http://example.org','https://user:password@example.org','https://example.org/path','https://example.org?token=x'])expect(()=>normalizeEndpoint(address)).toThrow();});
 it('uses a write credential without cookies and does not follow redirects',async()=>{const f=vi.fn(async(..._args:any[])=>new Response(JSON.stringify({itemId:'i',message:'Saved'}),{status:202}));await sendCapture('http://127.0.0.1:4173','token',{requestId:'test'},f);expect(f.mock.calls[0]![1]).toMatchObject({redirect:'error',credentials:'omit',headers:{Authorization:'Bearer token'}});});
 it('treats invalid acknowledgements as failure so pending data is retained',async()=>{await expect(sendCapture('http://localhost:4173','token',{},async()=>new Response('{}'))).rejects.toThrow(/编号/);});
});
