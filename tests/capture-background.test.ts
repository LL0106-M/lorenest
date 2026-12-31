import {it,expect,vi} from 'vitest';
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
