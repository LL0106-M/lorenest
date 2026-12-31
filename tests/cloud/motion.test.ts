import {it,expect,vi,afterEach} from 'vitest';
import {JSDOM} from 'jsdom';
import {setupCollectionWindow,animatePaper} from '../../web/motion.js';
let dom:JSDOM;
afterEach(()=>{dom?.window.close();vi.unstubAllGlobals();});
it('opens the shutters accessibly and connects each object to its real action',()=>{
 dom=new JSDOM('<div class="daily-card"><img class="story-art"></div>');vi.stubGlobal('document',dom.window.document);
 const read=vi.fn(),note=vi.fn(),chat=vi.fn();const controller=setupCollectionWindow({openCollection:read,openNote:note,openChat:chat})!;
 const room=dom.window.document.querySelector('.window-room') as HTMLElement,toggle=dom.window.document.querySelector('.window-cord') as HTMLButtonElement;
 expect(room.inert).toBe(true);expect(toggle.getAttribute('aria-expanded')).toBe('false');toggle.click();expect(room.inert).toBe(false);expect(toggle.getAttribute('aria-expanded')).toBe('true');
 controller.update([]);expect(dom.window.document.querySelector('.window-book')?.getAttribute('aria-label')).toBe('添加第一篇收藏');
 for(const sel of ['.window-book','.window-envelope','.window-orbit'])(dom.window.document.querySelector(sel) as HTMLButtonElement).click();
 expect(read).toHaveBeenCalledOnce();expect(note).toHaveBeenCalledOnce();expect(chat).toHaveBeenCalledOnce();toggle.click();expect(room.inert).toBe(true);
});
it('respects reduced motion for paper arrival',()=>{vi.stubGlobal('matchMedia',()=>({matches:true}));const animate=vi.fn();animatePaper({animate});expect(animate).not.toHaveBeenCalled();});
