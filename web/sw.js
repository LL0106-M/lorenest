// No knowledge-library or credential responses are cached.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 if(event.request.mode!=='navigate'||event.request.method!=='GET')return;
 event.respondWith(fetch(event.request).catch(()=>new Response('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LoreNest · 暂时离线</title><body><h1>暂时连不上收集服务</h1><p>这次分享还未保存。请保留原链接，连接恢复后重试。</p></body></html>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8'}})));
});
