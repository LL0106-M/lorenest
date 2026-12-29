import {libraryRequest} from './library-client.js';
import {createItem,addItem} from './model.js';
export async function importRequest(route,payload){const response=await fetch('/api/import/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-Shizhi-Request':'1'},body:JSON.stringify(payload),signal:AbortSignal.timeout(route==='file'?60000:20000)});const data=await response.json();if(!response.ok)throw new Error(data.error||'导入失败');return data;}
const $=s=>document.querySelector(s),node=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
const cache=new Map();let imageQueue=Promise.resolve();
export function coverNode(item){const box=node('div','', 'cover-box');if(!item.cover){const art=document.createElement('img');art.src='/assets/reading-atlas.png';art.alt='';art.loading='lazy';box.classList.add('illustrated-cover');box.append(art,node('span','拾知 · 文摘','cover-caption'));return box;}
 const image=document.createElement('img');image.alt='';image.loading='lazy';image.decoding='async';box.append(image);box.classList.add('has-cover');
 image.onerror=()=>{box.replaceChildren(node('span',item.title.slice(0,38),'cover-title'));box.classList.remove('has-cover');};
 if(item.cover.startsWith('data:image/')){image.src=item.cover;return box;}
 if(!cache.has(item.cover)){const task=imageQueue.then(()=>importRequest('cover',{url:item.cover})).catch(()=>null);cache.set(item.cover,task);imageQueue=task.then(()=>{});if(cache.size>80)cache.delete(cache.keys().next().value);}
 cache.get(item.cover).then(data=>{if(!image.isConnected)return;if(data)image.src=data.data;else image.onerror();});return box;
}
export function setupImports({getState,acceptSnapshot,refresh,toast,openDetail}){
 let sending=false,lastSnapshot={feeds:[],jobs:[]};
 const labels={queued:'排队中',running:'处理中',retry:'等待重试',done:'已完成',needs_input:'待补充',failed:'失败',cancelled:'已取消'};
 async function action(path,payload){const result=await libraryRequest(path,payload);acceptSnapshot(result);render(result);return result;}
 const button=(label,fn)=>{const b=node('button',label,'secondary');b.type='button';b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){toast(e.message);}finally{b.disabled=false;}};return b;};
 function render(snapshot=getState()){
  lastSnapshot=snapshot;const feeds=$('#feed-list');feeds.replaceChildren();
  for(const f of snapshot.feeds||[]){const row=node('div','','feed-row'),info=node('div');info.append(node('b',f.title||f.url),node('small',f.error||(f.checked?'上次检查 '+new Date(f.checked).toLocaleString():'等待首次检查')));
   const enabled=document.createElement('input');enabled.type='checkbox';enabled.checked=f.enabled;enabled.setAttribute('aria-label','自动更新 '+f.title);enabled.onchange=async()=>{try{await action('feed',{action:'toggle',id:f.id,enabled:enabled.checked});}catch(e){enabled.checked=!enabled.checked;toast(e.message);}};
   row.append(info,enabled,button('刷新',()=>action('feed',{action:'refresh',id:f.id})),button('移除',()=>action('feed',{action:'remove',id:f.id})));feeds.append(row);
  }
  if(!(snapshot.feeds||[]).length)feeds.append(node('p','还没有订阅源。支持 RSS、Atom 和 OPML。','help'));
  const jobs=snapshot.jobs||[],active=jobs.filter(j=>['queued','running','retry'].includes(j.status));
  $('#import-stop').hidden=!active.some(j=>j.status==='queued'||j.status==='retry');
  $('#import-progress').textContent=active.length?`${active.length} 个后台任务处理中。可以关闭网页；本机服务需保持运行。`:'后台任务已保存。服务运行时会继续整理和检查订阅。';
  const list=$('#import-results');list.replaceChildren();
  for(const j of jobs.slice(0,100)){const row=node('div','','import-result'),text=node('div');text.append(node('b',j.title||'导入任务'),node('small',(labels[j.status]||j.status)+' · '+j.message));const controls=node('div','','task-actions');
   if(j.itemId&&(snapshot.items||[]).some(i=>i.id===j.itemId))controls.append(button('查看',()=>openDetail(j.itemId)));
   if(['failed','needs_input','cancelled'].includes(j.status))controls.append(button('重试',()=>action('job-action',{id:j.id,action:'retry'})));
   if(['queued','running','retry'].includes(j.status))controls.append(button('取消',()=>action('job-action',{id:j.id,action:'cancel'})));
   row.append(text,controls);list.append(row);
  }
 }
 async function submit(fn){if(sending)return;sending=true;$('#import-start').disabled=true;$('#import-files').disabled=true;try{await fn();toast('已交给后台处理，关闭网页后仍会继续');}catch(e){toast(e.message);}finally{sending=false;$('#import-start').disabled=false;$('#import-files').disabled=false;}}
 function open(){ $('#import-dialog').showModal();render();$('#import-links').focus();void refresh();}
 document.querySelectorAll('[data-import]').forEach(b=>b.onclick=open);
 $('#import-start').onclick=()=>submit(async()=>{
  const urls=[...new Set(($('#import-links').value.match(/https?:\/\/[^\s<>"\[\]，。；！、（）]+/gi)||[]).map(u=>u.replace(/[)）]+$/,'')))];
  if(!urls.length||urls.length>100)throw new Error('请输入 1～100 条链接');urls.forEach(u=>createItem(u));
  await action('jobs',{entries:urls.map(url=>({url})),analyze:$('#import-auto-ai').checked});$('#import-links').value='';
 });
 $('#import-stop').onclick=async()=>{for(const j of lastSnapshot.jobs.filter(j=>['queued','retry'].includes(j.status))){try{await action('job-action',{id:j.id,action:'cancel'});}catch(e){toast(e.message);}}};
 $('#feed-add').onclick=()=>submit(async()=>{await action('feed',{action:'add',url:$('#feed-url').value.trim(),enabled:$('#feed-auto').checked,analyze:$('#import-auto-ai').checked});$('#feed-url').value='';});
 $('#feed-auto').checked=true;
 $('#import-files').onchange=async event=>{const files=[...event.target.files];event.target.value='';await submit(async()=>{
  for(const file of files){if(file.size>5*1024*1024)throw new Error(file.name+' 超过 5 MB');const content=/\.pdf$/i.test(file.name)?await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(file);}):await file.text();await action('import-file',{name:file.name,content,analyze:$('#import-auto-ai').checked});}
 });};
 $('#retry-import').onclick=async()=>{try{const id=$('#detail-dialog').dataset.itemId,item=getState().items.find(i=>i.id===id);if(!item)return;const job=lastSnapshot.jobs.find(j=>j.itemId===id&&['failed','needs_input','cancelled'].includes(j.status));if(job){await action('job-action',{id:job.id,action:'retry'});toast('已提交后台重试');}else{await action('retry-item',{id:item.id,analyze:$('#import-auto-ai').checked});toast('已交给后台整理，已有正文不会被覆盖');}}catch(e){toast(e.message);}};
 const clip=sessionStorage.getItem('shizhi-pending-clip');if(clip){try{const data=JSON.parse(clip);open();$('#clip-review').hidden=false;$('#clip-review-title').textContent=data.title||'网页剪藏';$('#clip-review-body').textContent=String(data.body||'').slice(0,1000);$('#clip-confirm').onclick=()=>submit(async()=>{await action('import-file',{name:'clip.json',content:clip,analyze:$('#import-auto-ai').checked});sessionStorage.removeItem('shizhi-pending-clip');$('#clip-review').hidden=true;});}catch{toast('剪藏内容无法读取');}}
 return {open,render};
}
