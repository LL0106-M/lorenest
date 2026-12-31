// Read serialized page data, never execute scripts from a collected page.
function initialState(script:string):any{
 const at=script.indexOf('__INITIAL_STATE__');if(at<0)return null;
 const begin=script.indexOf('{',at);if(begin<0)return null;
 let depth=0,quoted=false,escape=false;
 for(let i=begin;i<script.length;i++){
  const c=script[i];if(quoted){if(escape)escape=false;else if(c==='\\')escape=true;else if(c==='"')quoted=false;continue;}
  if(c==='"'){quoted=true;continue;}if(c==='{')depth++;if(c==='}'&&--depth===0){try{return JSON.parse(script.slice(begin,i+1).replace(/"(?:\\.|[^"\\])*"|\bundefined\b/g,m=>m==='undefined'?'null':m));}catch{return null;}}
 }
 return null;
}
export function xhsPage(document:Document,url:string):{title:string;body:string;images:string[];author:string}|null{
 const id=new URL(url).pathname.match(/\/(?:explore|discovery\/item)\/([a-z0-9]+)/i)?.[1];
 if(!id)return null;
 for(const script of document.querySelectorAll('script')){
  const state:any=initialState(script.textContent||'');const note:any=state?.note?.noteDetailMap?.[id]?.note;
  if(!note||note.noteId&&note.noteId!==id)continue;
  const images=(Array.isArray(note.imageList)?note.imageList:[]).map((v:any)=>v.urlDefault||v.url||v.infoList?.find((i:any)=>i.imageScene==='WB_DFT')?.url||v.urlPre).filter((v:unknown)=>typeof v==='string');
  return {title:typeof note.title==='string'?note.title:'',body:typeof note.desc==='string'?note.desc:'',images,author:typeof note.user?.nickname==='string'?note.user.nickname:''};
 }
 const desc=document.querySelector('#detail-desc');if(!desc)return null;
 return {title:document.querySelector('#detail-title')?.textContent||'',body:desc.textContent||'',author:'',images:[...document.querySelectorAll('.note-slider img,.swiper-slide img')].map(i=>i.getAttribute('src')||i.getAttribute('data-src')||'')};
}
