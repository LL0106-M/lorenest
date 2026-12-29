// Injected as a standalone function: keep all dependencies inside it.
export function capturePage(){
 const selection=window.getSelection()?.toString().trim();
 const root=document.querySelector('#js_content,article,main,[role="main"]');
 const clone=root?.cloneNode(true);
 clone?.querySelectorAll('script,style,nav,footer,header,form,iframe,button').forEach(n=>n.remove());
 const meta=key=>document.querySelector(`meta[property="${key}"],meta[name="${key}"]`)?.content||'';
 const video=/(^|\.)bilibili\.com$/.test(location.hostname)||location.hostname==='b23.tv';
 return {url:location.href,title:(meta('og:title')||document.title).slice(0,200),body:(selection||(video?'':clone?.textContent)||'').trim().slice(0,100000),kind:selection?'selection':'page',cover:meta('og:image')||meta('twitter:image')||root?.querySelector('img')?.src||''};
}
