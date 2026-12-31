import {folderOptions} from './folders.js';
import {knowledgeTopics} from './model.js';
const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
export async function noteRequest(payload){const r=await fetch('/api/ai/note',{method:'POST',headers:{'Content-Type':'application/json','X-Shizhi-Request':'1'},body:JSON.stringify(payload),signal:AbortSignal.timeout(100000)});const data=await r.json();if(!r.ok)throw new Error(data.error||'AI 暂时不可用');return data;}
export function setupNotes({getState,persist,toast,download}){
 let id=null,busy=false,archiving=false,suggestion=null;
 const draft=()=>({title:$('note-title').value.trim(),body:$('note-body').value.trim()});
 function lock(value){busy=value;for(const n of $('note-form').querySelectorAll('input,textarea,select,button:not([data-close])'))n.disabled=value;$('note-form').setAttribute('aria-busy',String(value));}
 function open(note={}){if(busy){toast('当前笔记正在处理，请稍候');return;}id=note.id||null;suggestion=null;$('note-title').value=note.title||'';folderOptions($('note-folder'),getState().folders||[],note.folderId);$('note-body').value=note.body||'';$('note-topic').value=note.topic||'';$('note-tags').value=(note.tags||[]).join('、');$('note-auto-classify').checked=!note.topic||note.topic==='未分类';$('note-instruction').value='';$('note-error').textContent='';$('note-ai-preview').hidden=true;const list=$('note-topics');list.replaceChildren();for(const t of knowledgeTopics(getState()).filter(t=>t!=='全部')){const o=document.createElement('option');o.value=t;list.append(o);}$('note-dialog').showModal();}
 $('note-topic').oninput=()=>{$('note-auto-classify').checked=false;};
 $('note-ai-run').onclick=async()=>{if(busy)return;const before=draft(),instruction=$('note-instruction').value.trim(),action=$('note-ai-action').value;lock(true);$('note-error').textContent='AI 正在协助写作…';$('note-ai-preview').hidden=true;
  try{const data=await noteRequest({...before,instruction,action});suggestion={data,before,action};$('note-ai-text').textContent=data.body;$('note-ai-meta').textContent=`建议归入「${data.topic}」 · ${(data.tags||[]).join('、')} · ${data.model}`;$('note-ai-preview').hidden=false;$('note-error').textContent='先核对草稿，再选择采用；尚未修改原文。';}
  catch(e){$('note-error').textContent=e.message;}finally{lock(false);}
 };
 $('note-ai-apply').onclick=()=>{if(!suggestion)return;const {before,data,action}=suggestion;if(JSON.stringify(draft())!==JSON.stringify(before)){ $('note-error').textContent='正文已经修改，请重新生成，避免覆盖你的修改。';return;}
  $('note-title').value=before.title||data.title;$('note-body').value=action==='continue'?before.body+'\n\n'+data.body:data.body;$('note-topic').value=data.topic;$('note-tags').value=data.tags.join('、');$('note-auto-classify').checked=true;$('note-ai-preview').hidden=true;$('note-error').textContent='已填入编辑区，点击保存后入库。';suggestion=null;
 };
 $('note-form').onsubmit=async event=>{event.preventDefault();if(busy)return;const {title,body}=draft();if(!title||!body)return;const topic=$('note-topic').value.trim()||'未分类',tags=[...new Set($('note-tags').value.split(/[、,，]/).map(t=>t.trim()).filter(Boolean))];if(tags.length>6||tags.some(t=>t.length>24)){ $('note-error').textContent='最多 6 个标签，每个最多 24 字。';return;}
  const auto=$('note-auto-classify').checked,original=getState().notes.find(n=>n.id===id),saved={...original,id:id||crypto.randomUUID(),title,body,topic,tags,folderId:$('note-folder').value||null,createdAt:original?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
  if(original?.body!==body||original?.title!==title){delete saved.summary;saved.analysisStatus='pending';}
  lock(true);$('note-error').textContent='正在保存笔记…';let stored=false;
  try{await persist({...getState(),notes:original?getState().notes.map(n=>n.id===saved.id?saved:n):[saved,...getState().notes]});stored=true;id=saved.id;
   if(auto){$('note-error').textContent='笔记已保存，AI 正在分类…';const data=await noteRequest({action:'classify',title,body});await applyClassification(saved,data);}
   $('note-dialog').close();toast(auto?'笔记已保存并归入主题':'笔记已保存到知识库');
  }catch(e){$('note-error').textContent=(stored?'正文已保存，AI 分类未完成，可稍后重试。':'保存失败，输入已保留。')+' '+e.message;}
  finally{lock(false);}
 };
 async function applyClassification(original,data){const current=getState().notes.find(n=>n.id===original.id);if(!current||current.body!==original.body||current.title!==original.title||current.topic!==original.topic)throw new Error('笔记已修改，本次分类未覆盖新内容');await persist({...getState(),notes:getState().notes.map(n=>n.id===original.id?{...n,topic:data.topic,tags:data.tags,summary:data.summary,analysisStatus:'ready',analysisModel:data.model}:n)});}
 $('archive-notes').onclick=async()=>{if(archiving||busy)return;const pending=getState().notes.filter(n=>!n.topic||n.topic==='未分类').slice(0,20);if(!pending.length){$('notes-status').textContent='没有未分类笔记；可以打开笔记修改主题。';return;}
  archiving=true;$('archive-notes').disabled=true;let done=0;
  try{for(const note of pending){$('notes-status').textContent=`正在分类 ${done+1}/${pending.length} · ${note.title}`;const data=await noteRequest({action:'classify',title:note.title,body:note.body});await applyClassification(note,data);done++;}$('notes-status').textContent=`已分类 ${done} 篇笔记，可按主题浏览。`;}
  catch(e){$('notes-status').textContent=`已完成 ${done} 篇，其余保留原样。${e.message}`;}finally{archiving=false;$('archive-notes').disabled=false;}
 };
 $('new-note').onclick=()=>open();$('export-note').onclick=()=>download('LoreNest-笔记.md','# '+$('note-title').value+'\n\n主题：'+($('note-topic').value||'未分类')+'\n标签：'+$('note-tags').value+'\n\n'+$('note-body').value);
 function render(state=getState()){
  const query=$('notes-search').value.trim().toLowerCase(),box=$('notes-grid');box.replaceChildren();const notes=state.notes.filter(n=>[n.title,n.body,n.topic,...(n.tags||[])].join(' ').toLowerCase().includes(query));
  for(const topic of knowledgeTopics({items:[],notes}).filter(t=>t!=='全部')){const group=el('section','','note-group'),heading=el('h2',topic),list=el('div','','note-group-list'),matches=notes.filter(n=>(n.topic||'未分类')===topic);heading.append(el('small',' '+matches.length+' 篇'));group.append(heading,list);
   for(const note of matches){const card=el('button','','note-archive-card');card.type='button';card.append(el('h3',note.title),el('p',note.summary||note.body.slice(0,150)),el('small',(note.tags||[]).map(t=>'#'+t).join(' · ')||'点击编辑笔记'));card.onclick=()=>open(note);list.append(card);}box.append(group);}
  if(!notes.length)box.append(el('p',query?'没有匹配的笔记':'从一句想法开始，也可以让 AI 帮你起草。','empty-state'));
 }
 $('notes-search').oninput=()=>render();return {open,render};
}
