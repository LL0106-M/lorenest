import {setupFolders,folderOptions} from './folders.js';
import {setupFolderReview} from './folder-review.js';
import {setupNotes} from './notes.js';
import {knowledgeSources,knowledgeTopics} from './model.js';
import {setupCollectionWindow,animatePaper} from './motion.js';
import {createLibraryClient,libraryRequest} from './library-client.js';
import {setupImports,coverNode} from './imports.js';
import {setupAI} from './ai-ui.js';
import {platformNames,topics,storageKey,createItem,addItem,matchingEvidence,decodeState,encodeState,exportMarkdown,commitState,currentEvidence} from './model.js';
const $=s=>document.querySelector(s);
const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
const library=createLibraryClient();let state={items:[],notes:[],feeds:[],jobs:[],revision:-1},readOnly=false,imports;
const evidenceViews=[];let collectionWindow=null,notesUI=null,foldersUI=null;const knownCards=new Set();let firstCardRender=true;
let legacyRaw=null;try{legacyRaw=window.lorenestCloud?null:localStorage.getItem(storageKey);}catch{}
try{state=await library.load();}catch{readOnly=true;if(legacyRaw)try{state={...state,...decodeState(legacyRaw)};}catch{}$('#storage-error').hidden=false;$('#storage-error').textContent='本机后台未连接，当前为只读。请启动服务后刷新；未保存的输入请先导出。';}
let featuredIndex=0,readerId=null,readerTab='summary';
let view='library',topic='全部',activeId=null,noteId=null,undo=null,toastTimer;
function paperMotion(node,frames,options={}){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches||!node.animate)return Promise.resolve();
 return node.animate(frames,{duration:300,easing:'cubic-bezier(.2,.7,.2,1)',...options}).finished.catch(()=>{});
}
function acceptSnapshot(next,force=false){
 if(next.revision<=state.revision)return;
 if(!force&&($('#detail-dialog').open||$('#note-dialog').open||$('#reader-dialog').open||$('#folder-dialog').open||$('#archive-dialog')?.open)){imports?.render(next);renderTaskDock(next);return;}
 state=next;render();
}
async function persist(next){if(readOnly)throw new Error('后台未连接，暂时无法保存');const saved=await library.commit(state,next);acceptSnapshot(saved,true);}
async function refreshLibrary(){try{const latest=await library.load();imports?.render(latest);acceptSnapshot(latest);if(readOnly){readOnly=false;$('#storage-error').hidden=true;}}catch{$('#import-progress').textContent='后台连接中断。已保存任务将在服务重新启动后继续。';}}
function toast(message,undoAction=null){clearTimeout(toastTimer);undo=undoAction;$('#toast span').textContent=message;$('#undo-button').hidden=!undo;$('#toast').hidden=false;toastTimer=setTimeout(()=>{$('#toast').hidden=true;undo=null;},undo?15000:5000);}
$('#undo-button').onclick=async()=>{try{if(undo)await undo();toast('已恢复收藏');}catch(e){toast(e.message);}};
function setView(next){view=next;$('#task-dock').hidden=next==='chat'||next==='notes';const library=next==='library'||next==='inbox';$('#library-view').hidden=!library;$('#chat-view').hidden=next!=='chat';$('#notes-view').hidden=next!=='notes';document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));$('#page-name').textContent={library:'知识库',inbox:'收件箱',chat:'对话',notes:'我的笔记'}[view];$('#library-title').textContent=view==='inbox'?'给新收藏，一个开始。':'我的藏书室';$('#library-description').textContent=view==='inbox'?'补充一点正文，让收藏变得可以搜索和使用。':'把看过的世界，整理成自己的书。';$('.daily-card').hidden=view==='inbox';$('.library-save').hidden=view==='inbox';$('.reading-disclosure').hidden=view==='inbox';$('.featured-section').hidden=view==='inbox';$('.library-heading').hidden=view!=='inbox';$('#list-heading').textContent=view==='inbox'?'待补充正文':'我的知识库';$('.mobile-add').hidden=view==='chat'||view==='notes';render();void paperMotion(document.querySelector('.view:not([hidden])'),[{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'translateY(0)'}],{duration:350});window.scrollTo(0,0);}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));$('.brand').onclick=e=>{e.preventDefault();setView('library');};
function sourceNode(item){const s=el('span','source');s.append(el('span','source-mark '+item.platform,{xiaohongshu:'红',bilibili:'B',wechat:'微',web:'↗'}[item.platform]),el('span','',platformNames[item.platform]));return s;}
function empty(container,title,description,action,label){const n=el('div','empty-state');n.append(el('h3','',title),el('p','',description));if(action){const b=el('button','secondary',label);b.onclick=action;n.append(b);}container.append(n);}
function render(){
  foldersUI?.render();
  if(!knowledgeTopics(state).includes(topic))topic='全部';
  renderFeatured();renderTaskDock();collectionWindow?.update(state.items);
  imports?.render(state);
  for(const entry of evidenceViews){if(!currentEvidence([entry.evidence],knowledgeSources(state)).length){entry.button.disabled=true;entry.button.replaceChildren(el('span','','来源已删除或正文已修改，请重新查找。'));}}
  $('#pending-count').textContent=state.items.filter(i=>!i.body.trim()).length;
  const grid=$('#card-grid');grid.replaceChildren();const search=$('#search').value.trim().toLowerCase(),platform=$('#platform-filter').value;
  const filtered=state.items.filter(i=>(!foldersUI||foldersUI.matches(i))&&(view!=='inbox'||!i.body.trim())&&(topic==='全部'||i.topic===topic)&&(platform==='all'||i.platform===platform)&&[i.title,i.body,i.note,i.summary,(i.tags||[]).join(' ')].join(' ').toLowerCase().includes(search));
  $('#item-count').textContent=filtered.length+' 条';
  for(const [cardIndex,item] of filtered.entries()){const card=el('button','collection-card');card.type='button';card.setAttribute('aria-label','打开收藏：'+item.title);const top=el('div','card-top');top.append(el('span','card-index',String(cardIndex+1).padStart(2,'0')),sourceNode(item));if(item.demo)top.append(el('span','demo-tag','演示资料'));card.append(coverNode(item),top,el('h3','',item.title),el('p','card-excerpt',item.summary|| (item.body?item.body.split('\n').filter(t=>!t.startsWith('这是用于体验')).join(' '):(item.message||'尚未读取到正文和配图。请重试或补入原图。'))));const bottom=el('div','card-bottom');bottom.append(el('span','tag',item.topic),el('span','',item.body?(item.demo?'示例内容':item.summary?'已整理':item.coverage==='excerpt'?'原文片段':'已获取正文'):'待补正文'));const tags=el('div','card-tags');for(const t of (item.tags||[]).slice(0,3))tags.append(el('span','tag','#'+t));card.append(tags,bottom);card.onclick=()=>openReader(item.id);grid.append(card);if(!firstCardRender&&!knownCards.has(item.id))animatePaper(card);}
  const filteredNotes=view==='inbox'||!['all','notes'].includes(platform)?[]:state.notes.filter(n=>(!foldersUI||foldersUI.matches(n))&&(topic==='全部'||(n.topic||'未分类')===topic)&&[n.title,n.body,n.topic,...(n.tags||[])].join(' ').toLowerCase().includes(search));
  for(const n of filteredNotes){const card=el('button','collection-card note-card');card.type='button';card.append(el('span','eyebrow','个人笔记 · '+(n.topic||'未分类')),el('h3','',n.title),el('p','card-excerpt',n.summary||n.body),el('small','',(n.tags||[]).map(t=>'#'+t).join(' · ')));card.onclick=()=>openNote(n);grid.append(card);}
  $('#item-count').textContent=`${filtered.length} 条收藏 · ${filteredNotes.length} 篇笔记`;
  if(!filtered.length&&!filteredNotes.length)empty(grid,search||topic!=='全部'||platform!=='all'?'没有找到相关收藏':view==='inbox'?'收件箱已经整理好了':'从一条好内容开始',search?'换一个关键词，或调整筛选条件。':'可以添加链接，再补充值得留下的正文。',openAdd,'添加收藏');
  state.items.forEach(i=>knownCards.add(i.id));firstCardRender=false;
  const filters=$('#topic-filters');filters.replaceChildren();for(const t of knowledgeTopics(state)){const b=el('button',t===topic?'selected':'',t);b.setAttribute('aria-pressed',String(t===topic));b.onclick=()=>{topic=t;render();};filters.append(b);}
  const scope=$('#chat-scope'),old=scope.value;scope.replaceChildren(new Option('全部收藏与笔记','all'));for(const i of knowledgeSources(state).filter(i=>i.body.trim()))scope.append(new Option((i.demo?'[演示] ':'')+i.title,i.id));scope.value=[...scope.options].some(o=>o.value===old)?old:'all';
  notesUI?.render(state);
}
$('#search').addEventListener('focus',()=>{$('.filter-row').hidden=false;});
$('#search').addEventListener('input',render);$('#platform-filter').onchange=render;
function renderFeatured(){
 const box=$('#featured-reading');box.replaceChildren();
 $('#reading-date').textContent=new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric'});
 const readable=state.items.filter(i=>i.body.trim()),items=readable.length?readable:state.items;
 $('#next-reading').disabled=items.length<2;
 $('#previous-reading').disabled=items.length<2;
 $('#reading-position').textContent=items.length?`${featuredIndex%items.length+1} / ${items.length}`:'0 / 0';
 if(!items.length){empty(box,'给今天，留一页好内容','收下一篇文章，再慢慢读懂它。',openAdd,'添加第一条收藏');return;}
 const item=items[featuredIndex%items.length],art=coverNode(item);art.classList.add('featured-cover');
 const copy=el('div','featured-copy');copy.append(el('h3','',item.title),sourceNode(item),el('p','',item.summary||item.body?.slice(0,150)||'链接已保存。补充正文后，可以生成摘要并与 Ori 讨论。'));
 if(item.demo)copy.querySelector('.source').append(el('small','',' · 演示资料'));
 const read=el('button','primary',item.body?'阅读这篇':'查看这条收藏');read.onclick=()=>openReader(item.id);copy.append(read);box.append(art,copy);
}
function renderTaskDock(snapshot=state){
 const jobs=snapshot.jobs||[],active=jobs.filter(j=>['queued','running','retry'].includes(j.status)),blocked=jobs.filter(j=>['failed','needs_input'].includes(j.status));
 $('#task-dock').classList.toggle('working',active.length>0);
 $('#task-title').textContent=active.length?'正在整理 '+active.length+' 项':blocked.length?blocked.length+' 项需要补充':jobs.some(j=>j.status==='done')?'整理已完成':jobs.length?'任务已取消':'收下一条好内容';
 const running=active.find(j=>j.status==='running')||active[0];
 $('#task-subtitle').textContent=running?(running.status==='queued'?'已进入队列 · 等待处理':running.status==='retry'?'暂时未完成 · 等待重试':running.phase==='analyze'?'正文已保存 · AI 整理中':'任务已保存 · 获取内容中'):blocked.length?'查看原因，补充正文或重试':jobs.length?'打开查看任务记录':'链接、博客、文件，都从这里开始';
}
function openReader(id){
 const item=state.items.find(i=>i.id===id);if(!item){toast('这条资料已移出收藏');return;}
 readerId=id;readerTab=item.summary?'summary':'original';$('#reader-title').textContent=item.title;$('#reader-source').replaceChildren(sourceNode(item));renderReader();$('#reader-dialog').showModal();
}
function renderReader(){
 const item=state.items.find(i=>i.id===readerId);if(!item)return;
 for(const [id,tab] of [['read-summary','summary'],['read-original','original'],['read-thought','thought']])$('#'+id).setAttribute('aria-selected',String(readerTab===tab));
 $('#reader-content').setAttribute('aria-labelledby',readerTab==='summary'?'read-summary':readerTab==='original'?'read-original':'read-thought');
 $('#reader-content').textContent=readerTab==='summary'?(item.summary||'这篇资料还没有摘要。可以在「编辑与整理」中生成。'):readerTab==='original'?(item.body||'当前只保存了链接。可以在「编辑与整理」中补充正文或重试读取。'):(item.note||'这里还没有你的想法。在「编辑与整理」中，留下一句自己的理解。');
 if(readerTab==='original'&&item.images?.length){const gallery=el('div','reader-images');for(const [index,cover] of item.images.entries()){const figure=el('figure');figure.append(coverNode({...item,cover}),el('figcaption','',`原图 ${index+1}`));gallery.append(figure);}$('#reader-content').append(gallery);}
 $('#reader-label').textContent=readerTab==='summary'?'AI 生成 · 请结合原文判断':readerTab==='original'?(item.demo?'原创演示资料':item.imageText?'正文与图片 AI 识别结果 · 请核对原图':item.coverage==='excerpt'?'已保存的原文片段，非完整原文':'已保存正文'):'个人记录 · 与 AI 摘要分别保存';
 $('#reader-ask').disabled=!item.body.trim();
}
for(const [id,tab] of [['read-summary','summary'],['read-original','original'],['read-thought','thought']])$('#'+id).onclick=()=>{readerTab=tab;renderReader();void paperMotion($('#reader-content'),[{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'translateY(0)'}]);};
$('.reader-tabs').onkeydown=e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const buttons=[...$('.reader-tabs').querySelectorAll('button')],index=buttons.indexOf(document.activeElement),next=buttons[(index+(e.key==='ArrowRight'?1:2))%3];next.click();next.focus();};
$('#reader-edit').onclick=()=>{$('#reader-dialog').close();openDetail(readerId);};
$('#reader-ask').onclick=()=>{$('#reader-dialog').close();setView('chat');$('#chat-scope').value=readerId;$('#answer-mode').value='ai';$('#answer-mode').dispatchEvent(new Event('change'));$('#question').focus();};
$('#task-dock').onclick=()=>openAdd();
$('#jump-search').onclick=()=>{setView('library');$('#search').scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});$('#search').focus({preventScroll:true});};
$('.mobile-wordmark').onclick=e=>{e.preventDefault();setView('library');};
$('.library-heading').hidden=true;
function openAdd(){imports.open();}

document.querySelectorAll('[data-add]').forEach(b=>b.onclick=openAdd);document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
function openDetail(id){$('#analysis-result').replaceChildren();const i=state.items.find(i=>i.id===id);if(!i){toast('这条来源已移出收藏');return;}activeId=id;$('#detail-dialog').dataset.itemId=id;$('#saved-analysis').hidden=!i.summary;$('#saved-summary').textContent=i.summary||'';$('#saved-tags').textContent=(i.tags||[]).map(t=>'#'+t).join(' · ');$('#detail-source').replaceChildren(sourceNode(i));$('#detail-title').value=i.title;$('#detail-topic').value=i.topic;folderOptions($('#detail-folder'),state.folders||[],i.folderId);$('#detail-body').value=i.body;$('#detail-note').value=i.note;$('#detail-state').textContent=i.demo?'演示资料':i.message||(i.body?'已保存正文':'仅保存链接');$('#body-label').textContent=i.demo?'原创示例 · 非平台原文':({web:'网页提取',rss:'RSS 内容 · 可能为摘要',file:'导入文件',clip:'浏览器剪藏'}[i.provenance]||'用户补充');$('#original-link').href=i.url;$('#original-link').hidden=i.demo||new URL(i.url).hostname==='local.shizhi.invalid';$('#detail-error').textContent='';$('#detail-dialog').showModal();}
function currentDraft(){const i=state.items.find(i=>i.id===activeId);if(!i)throw new Error('收藏不存在');const title=$('#detail-title').value.trim();if(!title)throw new Error('请填写标题');return {...i,...(i.body!==$('#detail-body').value?{summary:'',tags:[],analysisStatus:'stale',provenance:'user',coverage:'user',status:$('#detail-body').value.trim()?'ready':'needs_input',message:$('#detail-body').value.trim()?'用户补充或修改的正文':'等待补充正文'}:{}),title,folderId:$('#detail-folder').value||null,topic:$('#detail-topic').value,body:$('#detail-body').value,note:$('#detail-note').value};}
async function saveDetail(){const draft=currentDraft();await persist({...state,items:state.items.map(i=>i.id===activeId?draft:i)});const saved=state.items.find(i=>i.id===activeId);if(!saved||saved.body!==draft.body||saved.title!==draft.title)throw new Error('后台已更新这篇资料，请重新打开后核对；当前输入可以先导出。');return saved;}
$('#detail-form').onsubmit=async e=>{e.preventDefault();try{await saveDetail();$('#detail-dialog').close();toast('修改已保存到本机数据库');}catch(err){$('#detail-error').textContent=err.message;}};
$('#ask-item').onclick=async()=>{try{const i=await saveDetail();if(!i.body.trim())throw new Error('请先补充正文，再查找这篇内容');$('#detail-dialog').close();setView('chat');$('#chat-scope').value=i.id;$('#question').focus();}catch(err){$('#detail-error').textContent=err.message;}};
function download(filename,text,type='text/markdown;charset=utf-8'){const blob=new Blob([text],{type});const url=URL.createObjectURL(blob);const a=el('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
$('#export-item').onclick=()=>{try{download('拾知-收藏.md',exportMarkdown(currentDraft()));toast('已发起 Markdown 导出');}catch(e){$('#detail-error').textContent=e.message;}};
$('#delete-item').onclick=async()=>{try{const removed=state.items.find(i=>i.id===activeId);await persist({...state,items:state.items.filter(i=>i.id!==activeId)});$('#detail-dialog').close();toast('已移出收藏，15 秒内可撤销',async()=>{if(!state.items.some(i=>i.id===removed.id))await persist({...state,items:[removed,...state.items]});});}catch(e){$('#detail-error').textContent=e.message;}};
let turningPage=false,swipeStart=null,suppressReadingClick=false;
async function turnReading(direction=1){
 const readable=state.items.filter(i=>i.body.trim()),count=(readable.length?readable:state.items).length;
 if(turningPage||count<2)return;
 turningPage=true;
 const box=$('#featured-reading');
 try{
  await paperMotion(box,[{opacity:1,transform:'translateX(0) rotateY(0)'},{opacity:0,transform:`translateX(${-direction*30}px) rotateY(${-direction*7}deg)`}],{duration:150});
  featuredIndex=(featuredIndex+direction+count)%count;renderFeatured();
  await paperMotion(box,[{opacity:0,transform:`translateX(${direction*30}px) rotateY(${direction*7}deg)`},{opacity:1,transform:'translateX(0) rotateY(0)'}]);
 }finally{turningPage=false;}
}
$('#next-reading').onclick=()=>void turnReading();
$('#previous-reading').onclick=()=>void turnReading(-1);
$('#featured-reading').addEventListener('keydown',e=>{
 if(e.target!==e.currentTarget||!['ArrowLeft','ArrowRight'].includes(e.key))return;
 e.preventDefault();void turnReading(e.key==='ArrowLeft'?-1:1);
});
$('#featured-reading').addEventListener('pointerdown',e=>{
 suppressReadingClick=false;
 if(!e.isPrimary||e.button!==0||e.target.closest('button,a'))return;
 swipeStart={id:e.pointerId,x:e.clientX,y:e.clientY};
});
$('#featured-reading').addEventListener('pointerup',e=>{
 if(!swipeStart||e.pointerId!==swipeStart.id)return;
 const dx=e.clientX-swipeStart.x,dy=e.clientY-swipeStart.y;swipeStart=null;
 if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5){suppressReadingClick=true;void turnReading(dx<0?1:-1);}
});
$('#featured-reading').addEventListener('pointercancel',()=>{swipeStart=null;});
$('#featured-reading').addEventListener('click',e=>{if(suppressReadingClick){e.preventDefault();e.stopPropagation();suppressReadingClick=false;}},true);
$('#connection-button').onclick=$('#storage-info').onclick=()=>$('#connections-dialog').showModal();
$('#export-all').onclick=async()=>{try{download('拾知-知识库备份.json',JSON.stringify(await library.load()),'application/json');toast('已导出资料、笔记和订阅设置');}catch(e){toast(e.message);}};
function localAsk(question){const messages=$('#messages');if($('.chat-welcome')){messages.replaceChildren();evidenceViews.length=0;}messages.append(el('div','question-bubble',question));const evidence=matchingEvidence(knowledgeSources(state),question,$('#chat-scope').value);const answer=el('div','answer');answer.append(el('b','',evidence.length?'资料匹配 · 原文摘录，非 AI 回答':'没有匹配的正文'));if(!evidence.length)answer.append(el('p','','试试更短的关键词，或先给收藏补充正文。当前按关键词匹配，暂不理解语义或生成答案。'));for(const [index,entry] of evidence.entries()){const source=knowledgeSources(state).find(i=>i.id===entry.id);const ref=el('button','evidence');ref.append(el('span','',entry.text),el('small','',`[${index+1}] ${source.demo?'演示资料 · ':''}${entry.title} ↗`));ref.onclick=()=>source.kind==='note'?openNote(state.notes.find(n=>n.id===source.noteId)):openDetail(entry.id);evidenceViews.push({evidence:entry,button:ref});answer.append(ref);}if(evidence.length){const b=el('button','secondary','整理成笔记');b.onclick=()=>{const remaining=currentEvidence(evidence,knowledgeSources(state));if(!remaining.length){toast('引用来源已失效，请重新查找');return;}openNote({title:question+' · 资料摘录',body:remaining.map((e,n)=>{const i=knowledgeSources(state).find(i=>i.id===e.id);return `[${n+1}] ${e.title}${i.demo?'（演示资料）':''}\n${e.text}\n来源：${i.demo?'本地原创演示':i.url}`;}).join('\n\n')+'\n\n我的理解：\n'});};answer.append(b);}messages.append(answer);messages.scrollTop=messages.scrollHeight;}
$('#chat-form').onsubmit=e=>{e.preventDefault();const q=$('#question').value.trim();if(q){ask(q);if($('#answer-mode').value==='search')$('#question').value='';}};document.querySelectorAll('[data-question]').forEach(b=>b.onclick=()=>ask(b.dataset.question));
function openNote(note={}){notesUI.open(note);}
foldersUI=setupFolders({getState:()=>state,persist,renderLibrary:render,toast});
setupFolderReview({getState:()=>state,reload:async()=>{acceptSnapshot(await library.load(),true);return state;},persist,toast});
notesUI=setupNotes({getState:()=>state,persist,toast,download});
imports=setupImports({getState:()=>state,acceptSnapshot,refresh:refreshLibrary,toast,openDetail});
$('.header-add').onclick=()=>{location.href='/capture';};
const captureLinks=el('p','help');
const quickLink=el('a','','随手收下');quickLink.href='/capture';
const deviceLink=el('a','','连接扩展与手机收集入口');deviceLink.href='/capture-settings.html';
captureLinks.append(quickLink,document.createTextNode(' · '),deviceLink);$('#connections-dialog .ai-settings').before(captureLinks);
const ai=setupAI({getState:()=>state,getDraft:currentDraft,saveDetail,openDetail,openNote,toast,saveAnalysis:async(snapshot,a)=>{const current=state.items.find(i=>i.id===snapshot.id);if(current?.body!==snapshot.body)return;await persist({...state,items:state.items.map(i=>i.id===snapshot.id?{...i,summary:a.summary,tags:a.tags,analysisStatus:"ready",analysisModel:a.model}:i)});$("#saved-analysis").hidden=false;$("#saved-summary").textContent=a.summary;$("#saved-tags").textContent=a.tags.map(t=>"#"+t).join(" · ");}});
function ask(question){if($('#answer-mode').value==='ai')void ai.ask(question);else localAsk(question);}
collectionWindow=setupCollectionWindow({openCollection:()=>state.items.length?openReader(state.items[0].id):openAdd(),openNote:()=>openNote(),openChat:()=>setView('chat')});
render();


setInterval(()=>{if(!document.hidden)void refreshLibrary();},2500);
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('close',()=>void refreshLibrary()));
$('#migrate-local').onclick=async()=>{try{
 const raw=localStorage.getItem(storageKey);if(!raw)throw new Error('没有找到旧浏览器资料');const old=decodeState(raw);let feeds=[];try{feeds=JSON.parse(localStorage.getItem('shizhi-subscriptions-v1')||'[]');}catch{}
 const result=await libraryRequest('migrate',{...old,feeds});acceptSnapshot(result,true);localStorage.setItem('shizhi-migrated-raw',raw);$('#migration-banner').hidden=true;toast('已合并 '+result.added+' 条记录，浏览器原件保留');
}catch(e){toast(e.message);}};
$('#export-legacy').onclick=()=>{try{download('拾知-旧浏览器备份.json',localStorage.getItem(storageKey)||'{}','application/json');}catch(e){toast(e.message);}};
try{if(legacyRaw&&legacyRaw!==localStorage.getItem('shizhi-migrated-raw')){const old=decodeState(legacyRaw);if(old.items.length||old.notes.length){$('#migration-banner').hidden=false;$('#migration-count').textContent=`发现旧浏览器资料：${old.items.length} 条收藏、${old.notes.length} 篇笔记。可复制到本机数据库，原件保留。`;}}}catch{$('#migration-banner').hidden=false;$('#migration-count').textContent='旧资料无法自动读取，请先导出旧浏览器备份。';}
$('#restore-backup').onchange=async event=>{const file=event.target.files[0];event.target.value='';if(!file)return;try{if(file.size>16*1024*1024)throw new Error('备份超过 16 MB，请分批恢复');const data=JSON.parse(await file.text());const result=await libraryRequest('migrate',data);acceptSnapshot(result,true);toast('备份已合并，新增 '+result.added+' 条；不会删除现有资料');}catch(e){toast(e.message);}};
