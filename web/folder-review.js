import {folderOptions,folderPath} from './folders.js';
const directoryKey=state=>JSON.stringify((state.folders||[]).map(f=>({id:f.id,name:f.name,parentId:f.parentId})).sort((a,b)=>a.id.localeCompare(b.id)));
const canonical=value=>JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
export function archiveCandidates(state){return [...state.items.map(record=>({kind:'item',record})),...state.notes.map(record=>({kind:'note',record}))].filter(({record:r})=>!r.folderId&&r.body?.trim()&&r.body.length<=20000&&r.coverage!=='metadata_only');}
export function archivePlan(state,rows,expectedDirectory){
 if(directoryKey(state)!==expectedDirectory)throw new Error('文件夹已经变化，请重新生成建议。');
 const next={...state,items:[...state.items],notes:[...state.notes]},moves=[];
 for(const row of rows){if(!row.selected||!row.folderId)continue;const field=row.kind==='item'?'items':'notes',index=next[field].findIndex(r=>r.id===row.record.id),current=next[field][index];
  if(!current||canonical(current)!==canonical(row.record)||current.folderId)throw new Error('资料已经修改或归档，请重新生成建议，避免覆盖人工调整。');
  if(!(state.folders||[]).some(f=>f.id===row.folderId))throw new Error('目标文件夹已不存在。');
  const after={...current,folderId:row.folderId,folderAssignment:'ai-confirmed'};next[field][index]=after;moves.push({field,before:structuredClone(current),after:structuredClone(after)});
 }
 return {next,moves};
}
export function undoArchive(state,moves){const next={...state,items:[...state.items],notes:[...state.notes]};for(const {field,before,after} of moves){const index=next[field].findIndex(r=>r.id===after.id);if(index<0||canonical(next[field][index])!==canonical(after))throw new Error('资料已有后续修改，未撤销，请在编辑器中调整目录。');next[field][index]=before;}return next;}
export function setupFolderReview({getState,reload,persist,toast}){
 const dialog=document.createElement('dialog');dialog.id='archive-dialog';dialog.setAttribute('aria-labelledby','archive-title');
 dialog.innerHTML=`<div class="dialog-header"><h2 id="archive-title">让 AI 帮你归档</h2><button type="button" id="archive-close" class="icon-button" aria-label="关闭">×</button></div><p class="help">根据正文推荐已有文件夹，确认后才移动。已归档的资料保持原位。每批最多 10 条，每条使用一次 AI 调用。</p><p class="help">所选正文和目录名称将发送到已配置的模型服务。</p><p id="archive-status" role="status"></p><div class="archive-toolbar"><button id="archive-run" class="primary" type="button">生成目录建议</button><button id="archive-stop" class="secondary" type="button" hidden>停止后续分析</button></div><div id="archive-results"></div><div class="archive-footer"><button id="archive-apply" type="button" class="primary" disabled>确认归档</button><small>可改选目录，也可取消勾选暂不处理。</small></div>`;
 document.body.append(dialog);const $=id=>dialog.querySelector('#'+id);
 const trigger=document.createElement('button');trigger.type='button';trigger.className='secondary';trigger.id='folder-ai';trigger.textContent='AI 帮我归档';document.querySelector('.folder-heading').append(trigger);
 let busy=false,stopping=false,rows=[],directory='',saving=false;
 const updateApply=()=>{const count=rows.filter(r=>r.selected&&r.folderId).length;$('archive-apply').disabled=busy||saving||!count;$('archive-apply').textContent=count?`确认归档 ${count} 条`:'确认归档';};
 const status=text=>$('archive-status').textContent=text;
 function draw(){const box=$('archive-results');box.replaceChildren();for(const row of rows){const card=document.createElement('section');card.className='archive-proposal';const title=document.createElement('h3');title.textContent=(row.kind==='note'?'笔记 · ':'收藏 · ')+row.record.title;const explanation=document.createElement('p');explanation.textContent=row.error||row.result.explanation;card.append(title,explanation);
  if(row.result){const badge=document.createElement('small');badge.textContent=row.result.folderId?`建议：${folderPath(getState().folders||[],row.result.folderId)} · ${row.result.confidence==='high'?'匹配较明确':'请重点核对'}`:'暂未找到合适目录，保留在未归档';card.append(badge);const label=document.createElement('label'),checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=row.selected;checkbox.setAttribute('aria-label','归档 '+row.record.title);checkbox.onchange=()=>{row.selected=checkbox.checked;updateApply();};label.append(checkbox,document.createTextNode('归档到'));const select=document.createElement('select');select.setAttribute('aria-label',row.record.title+' 的文件夹');folderOptions(select,getState().folders||[],row.folderId);select.onchange=()=>{row.folderId=select.value||null;row.selected=!!row.folderId;checkbox.checked=row.selected;updateApply();};label.append(select);card.append(label);}box.append(card);}updateApply();}
 trigger.onclick=()=>{if(!busy&&!saving&&!rows.length){draw();const count=archiveCandidates(getState()).length;status(!(getState().folders||[]).length?'请先在知识库新建文件夹，再回来生成建议。':count?`有 ${count} 条资料可以推荐归档。本批最多处理 10 条；无正文或超过 20,000 字的资料暂不参与。`:'没有可处理的未归档正文。可以先收藏内容或写一篇笔记。');$('archive-run').disabled=!(getState().folders||[]).length||!count;}dialog.showModal();};
 $('archive-close').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{if(busy)stopping=true;});
 $('archive-stop').onclick=()=>{stopping=true;$('archive-stop').disabled=true;status('当前一条完成后停止，已经生成的建议会保留。');};
 $('archive-run').onclick=async()=>{if(busy||saving)return;busy=true;stopping=false;rows=[];draw();$('archive-run').disabled=true;$('archive-stop').hidden=false;$('archive-stop').disabled=false;
  try{const state=await reload();directory=directoryKey(state);const candidates=archiveCandidates(state).slice(0,10);if(!(state.folders||[]).length)throw new Error('请先创建文件夹。');
   for(const candidate of candidates){if(stopping)break;status(`正在分析 ${rows.length+1}/${candidates.length} · ${candidate.record.title}`);
    try{const response=await fetch('/api/ai/folder-suggestion',{method:'POST',headers:{'Content-Type':'application/json','X-Shizhi-Request':'1'},body:JSON.stringify({kind:candidate.kind,id:candidate.record.id}),signal:AbortSignal.timeout(100000)});const result=await response.json();if(!response.ok)throw new Error(result.error||'目录推荐失败');rows.push({...candidate,result,folderId:result.folderId,selected:!!result.folderId&&result.confidence==='high'});draw();}
    catch(e){rows.push({...candidate,error:e.message,selected:false});draw();throw e;}
   }status(`${stopping?'已停止后续分析。':''}已生成 ${rows.filter(r=>r.result).length} 条建议，核对后点击确认。资料尚未移动。`);
  }catch(e){status(`分析未全部完成：${e.message} 已有建议仍可确认，原文保持不变。`);}finally{busy=false;$('archive-stop').hidden=true;$('archive-run').disabled=false;updateApply();}
 };
 $('archive-apply').onclick=async()=>{if(busy||saving)return;saving=true;updateApply();$('archive-run').disabled=true;
  try{const state=await reload(),{next,moves}=archivePlan(state,rows,directory);if(!moves.length)return;await persist(next);rows=[];draw();dialog.close();toast(`已归档 ${moves.length} 条资料，15 秒内可撤销`,async()=>{await persist(undoArchive(await reload(),moves));});}
  catch(e){status(e.message+' 尚未完成本次归档。');}finally{saving=false;$('archive-run').disabled=false;updateApply();}
 };
 return {open:()=>trigger.click()};
}
