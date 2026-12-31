import {it,expect,vi} from 'vitest';
it('uploads actual compressed XHS image bytes instead of relying on another cloud image fetch',async()=>{
 let clicked:any,sent:any;let data:any={endpoint:'https://lorenest.example',token:'lnc_'+'A'.repeat(43),analyze:true,pending:[]};
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6J9sAAAAASUVORK5CYII=','base64');
 const fetcher=vi.fn(async(url:any,init:any)=>{if(String(url).includes('xhscdn.com'))return new Response(png,{headers:{'content-type':'image/png'}});sent=JSON.parse(init.body);return Response.json({itemId:'one',message:'已收到'});});
 vi.stubGlobal('fetch',fetcher);vi.stubGlobal('createImageBitmap',async()=>({width:400,height:400,close:()=>{}}));
 vi.stubGlobal('OffscreenCanvas',class{getContext(){return {fillRect(){},drawImage(){},fillStyle:''};}async convertToBlob(){return new Blob([new Uint8Array([255,216,255,0])],{type:'image/jpeg'});}});
 vi.stubGlobal('chrome',{permissions:{contains:async()=>true},storage:{local:{get:async()=>structuredClone(data),set:async(value:any)=>{data={...data,...structuredClone(value)};}}},scripting:{executeScript:async()=>[{result:{url:'https://www.xiaohongshu.com/explore/abc123',title:'图文笔记',body:'正文',kind:'page',images:['https://sns-webpic-qc.xhscdn.com/test.jpg']}}]},action:{setBadgeText:async()=>{},setTitle:async()=>{},onClicked:{addListener:(fn:any)=>{clicked=fn;}}},runtime:{id:'test',getURL:(p:string)=>'chrome-extension://test/'+p,onMessage:{addListener:()=>{}}}});
 try{vi.resetModules();await import('../browser-extension/background.js');clicked({id:1,url:'https://www.xiaohongshu.com/explore/abc123'});await vi.waitFor(()=>expect(sent).toBeDefined());expect(sent.images[0]).toMatch(/^data:image\/jpeg;base64,/);expect(sent.cover).toBe(sent.images[0]);expect(fetcher.mock.calls[0]?.[1]).toMatchObject({credentials:'omit',redirect:'error'});}finally{vi.unstubAllGlobals();vi.resetModules();}
});
it('does not switch collection credentials while an old account has pending clips',async()=>{
 let handler:any;const oldToken='lnc_'+'A'.repeat(43),nextToken='lnc_'+'B'.repeat(43);let data:any={endpoint:'https://lorenest.example',token:oldToken,pending:[{endpoint:'https://lorenest.example',payload:{requestId:'pending-001'}}]};
 vi.stubGlobal('chrome',{storage:{local:{get:async()=>structuredClone(data),set:async(value:any)=>{data={...data,...structuredClone(value)};}}},action:{onClicked:{addListener:()=>{}}},runtime:{id:'test',getURL:(p:string)=>'chrome-extension://test/'+p,onMessage:{addListener:(fn:any)=>handler=fn}}});
 try{vi.resetModules();await import('../browser-extension/background.js');const msg=(token:string)=>new Promise<any>(resolve=>handler({type:'settings',endpoint:data.endpoint,token,analyze:true},{id:'test',url:'chrome-extension://test/options.html'},resolve));expect((await msg(nextToken)).ok).toBe(false);expect(data.token).toBe(oldToken);expect(data.pending).toHaveLength(1);expect((await msg(oldToken)).ok).toBe(true);data.pending=[];expect((await msg(nextToken)).ok).toBe(true);}finally{vi.unstubAllGlobals();vi.resetModules();}
});
it('lets users remove a permanently failed entry and send the remaining queue',async()=>{
 const payload=(requestId:string)=>({requestId,url:'https://example.org/'+requestId});
 let data:any={endpoint:'http://127.0.0.1:4173',token:'test',pending:[{endpoint:'http://127.0.0.1:4173',payload:payload('failed')},{endpoint:'http://127.0.0.1:4173',payload:payload('valid')}]};
 let handler:any;
 const fetcher=vi.fn(async(_url:any,init:any)=>JSON.parse(init.body).requestId==='failed'?new Response(JSON.stringify({error:'Deleted'}),{status:410}):new Response(JSON.stringify({itemId:'saved',message:'Saved'}),{status:202}));
 vi.stubGlobal('fetch',fetcher);
 vi.stubGlobal('chrome',{storage:{local:{get:async()=>structuredClone(data),set:async(value:any)=>{data={...data,...structuredClone(value)};}}},action:{setBadgeText:async()=>{},setTitle:async()=>{},onClicked:{addListener:()=>{}}},runtime:{id:'test',getURL:(p:string)=>'chrome-extension://test/'+p,onMessage:{addListener:(fn:any)=>handler=fn}}});
 try{await import('../browser-extension/background.js');const message=(msg:any)=>new Promise<any>(resolve=>handler(msg,{id:'test',url:'chrome-extension://test/options.html'},resolve));expect((await message({type:'retry'})).ok).toBe(false);expect(data.pending).toHaveLength(2);expect((await message({type:'remove',requestId:'failed'})).ok).toBe(true);expect(data.pending[0].payload.requestId).toBe('valid');expect(await message({type:'retry'})).toMatchObject({ok:true,sent:1});expect(data.pending).toHaveLength(0);}finally{vi.unstubAllGlobals();}
});
