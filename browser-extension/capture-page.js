// Injected as a standalone function: keep all dependencies inside it.
export function capturePage(){
 const selection=window.getSelection()?.toString().trim();
 const xhs=/(^|\.)xiaohongshu\.com$/.test(location.hostname);
 const root=document.querySelector(xhs?'#detail-desc':'#js_content,article,main,[role="main"]');
 const clone=root?.cloneNode(true);
 clone?.querySelectorAll('script,style,nav,footer,header,form,iframe,button').forEach(n=>n.remove());
 const meta=key=>document.querySelector(`meta[property="${key}"],meta[name="${key}"]`)?.content||'';
 const video=/(^|\.)bilibili\.com$/.test(location.hostname)||location.hostname==='b23.tv';
 const allImages=selection||video?[]:[...new Set([...((xhs?document.querySelector('.note-slider'):root)?.querySelectorAll('img')||[])].map(i=>i.currentSrc||i.getAttribute('data-src')||i.src).filter(v=>/^https?:\/\//.test(v)))];
 if(xhs&&!selection&&!root&&!allImages.length)throw new Error('尚未打开可读的笔记。请先登录小红书并打开笔记详情，再点击收集');
 const images=allImages.slice(0,6);
 return {url:location.href,title:(xhs?document.querySelector('#detail-title')?.textContent||meta('og:title')||document.title:meta('og:title')||document.title).slice(0,200),body:(selection||(video?'':clone?.textContent)||'').trim().slice(0,100000),kind:selection?'selection':'page',images,imageCount:Math.min(100,allImages.length),cover:images[0]||meta('og:image')||meta('twitter:image')||root?.querySelector('img')?.src||''};
}
