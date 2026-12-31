import {it,expect,vi} from 'vitest';
import {collectImages} from '../browser-extension/collect-images.js';
const payload={url:'https://www.xiaohongshu.com/explore/abc123',images:['https://sns-img.xhscdn.com/note.jpg']};
it('requires explicit image permission before fetching and leaves the supplied payload intact',async()=>{
 const fetcher=vi.fn();await expect(collectImages(payload,{fetcher,hasPermission:async()=>false})).rejects.toThrow('同步小红书图片');expect(fetcher).not.toHaveBeenCalled();expect(payload.images[0]).toContain('https:');
});
it('rejects private, unrelated and deceptive image hosts without fetching',async()=>{
 for(const url of ['http://127.0.0.1/a','https://xhscdn.com.evil.example/a','https://user:pass@sns-img.xhscdn.com/a','https://sns-img.xhscdn.com:8443/a']){
  const fetcher=vi.fn();await expect(collectImages({...payload,images:[url]},{fetcher,hasPermission:async()=>true})).rejects.toThrow('配图地址');expect(fetcher).not.toHaveBeenCalled();
 }
});
it('does not treat an HTML login response as an image',async()=>{
 await expect(collectImages(payload,{hasPermission:async()=>true,fetcher:async()=>new Response('<html>Login</html>',{headers:{'content-type':'text/html'}})})).rejects.toThrow('可读取的图片');
});
it('does not redownload already prepared image bytes on a request retry',async()=>{
 const prepared={...payload,images:['data:image/jpeg;base64,/9j/AA==']},fetcher=vi.fn();expect(await collectImages(prepared,{fetcher,hasPermission:async()=>false})).toBe(prepared);expect(fetcher).not.toHaveBeenCalled();
});
