// Injected as a standalone function: keep all dependencies inside it.
export function capturePage(){
 const selection=window.getSelection()?.toString().trim();
 const xhs=/(^|\.)xiaohongshu\.com$/.test(location.hostname);
 // Parse only serialized JSON belonging to this URL; never evaluate page scripts.
 let note=null;
 if(xhs&&!selection){
  const id=location.pathname.match(/\/(?:explore|discovery\/item)\/([a-z0-9]+)/i)?.[1];
  if(id)for(const script of document.querySelectorAll('script')){
   const text=script.textContent||'',at=text.indexOf('__INITIAL_STATE__');
   if(at<0)continue;const begin=text.indexOf('{',at);if(begin<0)continue;
   let depth=0,quoted=false,escaped=false;
   for(let i=begin;i<text.length;i++){
    const char=text[i];
    if(quoted){if(escaped)escaped=false;else if(char==='\\')escaped=true;else if(char==='"')quoted=false;continue;}
    if(char==='"'){quoted=true;continue;}
    if(char==='{')depth++;
    if(char==='}'&&--depth===0){
     try{
      const state=JSON.parse(text.slice(begin,i+1).replace(/"(?:\\.|[^"\\])*"|\bundefined\b/g,value=>value==='undefined'?'null':value));
      const candidate=state?.note?.noteDetailMap?.[id]?.note;
      if(candidate&&(!candidate.noteId||candidate.noteId===id))note=candidate;
     }catch{}
     break;
    }
   }
   if(note)break;
  }
 }
 const root=document.querySelector(xhs?'#detail-desc':'#js_content,article,main,[role="main"]');
 const clone=root?.cloneNode(true);
 clone?.querySelectorAll('script,style,nav,footer,header,form,iframe,button').forEach(n=>n.remove());
 const meta=key=>document.querySelector(`meta[property="${key}"],meta[name="${key}"]`)?.content||'';
 const video=/(^|\.)bilibili\.com$/.test(location.hostname)||location.hostname==='b23.tv';
 const imageUrl=value=>{try{if(typeof value!=='string'||!value.trim())return '';const url=new URL(value,location.href);return /^https?:$/.test(url.protocol)&&!url.username&&!url.password?url.href:'';}catch{return '';}};
 const stateImages=(Array.isArray(note?.imageList)?note.imageList:[]).map(i=>imageUrl(i?.urlDefault||i?.url||i?.infoList?.find(v=>v?.imageScene==='WB_DFT')?.url||i?.urlPre)).filter(Boolean);
 const domImages=[...((xhs?document.querySelector('.note-slider'):root)?.querySelectorAll('img')||[])].map(i=>imageUrl(i.currentSrc)||imageUrl(i.getAttribute('data-src'))||imageUrl(i.getAttribute('src'))).filter(Boolean);
 const allImages=selection||video?[]:[...new Set(stateImages.length?stateImages:domImages)];
 const noteBody=typeof note?.desc==='string'?note.desc:'';
 const noteTitle=typeof note?.title==='string'?note.title:'';
 if(xhs&&!selection&&!root&&!noteBody&&!allImages.length)throw new Error('尚未打开可读的笔记。请先登录小红书并打开笔记详情，再点击收集');
 const images=allImages.slice(0,6);
 return {url:location.href,title:(xhs?noteTitle||document.querySelector('#detail-title')?.textContent||meta('og:title')||document.title:meta('og:title')||document.title).slice(0,200),body:(selection||(video?'':noteBody||clone?.textContent)||'').trim().slice(0,100000),kind:selection?'selection':'page',images,imageCount:Math.min(100,allImages.length),cover:images[0]||meta('og:image')||meta('twitter:image')||root?.querySelector('img')?.src||''};
}
