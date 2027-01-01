import {it,expect} from 'vitest';
import {parsePage} from '../../src/import/service.js';
const url='https://www.rednote.com/discovery/item/abc123';
const state={noteData:{data:{noteData:{noteId:'abc123',title:'测试标题',desc:'需要保留的原始正文',imageList:[{urlDefault:'https://images.example/1.jpg'}],user:{nickName:'作者'}}}}};
it('reads the matching note and gallery after an official rednote redirect',()=>{
 const p=parsePage('<title>测试标题 - rednote</title><main>推荐导航</main><script>window.__INITIAL_STATE__='+JSON.stringify(state)+'</script>',url);
 expect(p).toMatchObject({title:'测试标题',body:'需要保留的原始正文',imageCount:1,author:'作者'});
});
it('ignores malformed page CSS without losing serialized note content',()=>{
 const p=parsePage('<style>.bad{padding:calc(constant(safe-area-inset-bottom,$SAFE-AREA-INSET-BOTTOM) + 0px)}</style><div class="bad" style="width:calc(unknown(1,$bad))">导航</div><script>window.__INITIAL_STATE__='+JSON.stringify(state)+'</script>',url);
 expect(p.body).toBe('需要保留的原始正文');expect(p.images).toEqual(['https://images.example/1.jpg']);
});
it('does not collect recommendations when the redirected note id does not match',()=>{
 expect(parsePage('<main>其他推荐内容</main><script>window.__INITIAL_STATE__='+JSON.stringify(state)+'</script>',url.replace('abc123','other')).body).toBe('');
});
