import {knowledgeSources} from './model.js';
const $=s=>document.querySelector(s);
const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
async function request(path,payload){
 const response=await fetch('/api/ai/'+path,payload===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json','X-Shizhi-Request':'1'},body:JSON.stringify(payload),signal:AbortSignal.timeout(100000)});
 let data;try{data=await response.json();}catch{throw new Error('后端暂时不可用，请刷新页面或重启服务。');}
 if(!response.ok)throw new Error(data.error||'AI 请求失败');return data;
}
const cleanItem=i=>({id:i.id,title:i.title,body:i.body,demo:i.demo});
export function setupAI({getState,getDraft,saveDetail,openDetail,openNote,toast,saveAnalysis}){
 let info=null,chatBusy=false,analysisBusy=false,history=[],lastScope='all';
 function displayInfo(data){info=data;$('#ai-chat-status').textContent=data.configured?'AI · '+data.model:'AI 尚未配置';$('#ai-chat-info').textContent=data.message+'。'+(data.configured?'按选取的正文片段回答，可能未覆盖全部资料。'+data.dataUse:'可继续使用原文关键词检索。');$('#ai-settings-status').textContent=(data.configured?data.provider+' / '+data.model+'：':'')+data.message+(data.configured?'。'+data.dataUse:'。选择本地 Ollama 或云端服务后配置。');}
 async function refresh(){try{displayInfo(await request('status'));}catch(e){$('#ai-chat-status').textContent='无法连接后端';$('#ai-settings-status').textContent=e.message;$('#ai-chat-info').textContent='原文关键词检索仍然可用。';}}
 $('#ai-check').onclick=async()=>{const button=$('#ai-check');button.disabled=true;button.textContent='正在检测…';try{displayInfo(await request('check',{}));}catch(e){$('#ai-settings-status').textContent=e.message;}finally{button.disabled=false;button.textContent='检测模型连接';}};
 $('#answer-mode').onchange=()=>{const aiMode=$('#answer-mode').value==='ai';$('#question').placeholder=aiMode?'问问你的收藏，例如：如何评估 RAG？':'输入关键词，例如：评估、面试、笔记';$('#question').setAttribute('aria-label',aiMode?'向知识库提问':'查找资料关键词');$('#chat-form button').setAttribute('aria-label',aiMode?'发送问题':'查找资料');};
 function ensureConfigured(){if(!info?.configured)throw new Error('AI 尚未配置。请在“内容来源与连接”中查看状态；也可以切换原文关键词检索。');}
 function unchanged(snapshot){try{const draft=getDraft();return $('#detail-dialog').open&&draft.id===snapshot.id&&draft.body===snapshot.body&&draft.title===snapshot.title;}catch{return false;}}
 $('#analyze-item').onclick=async()=>{
  if(analysisBusy)return;
  const button=$('#analyze-item'),result=$('#analysis-result');result.replaceChildren();$('#detail-error').textContent='';
  try{
   ensureConfigured();const draft=getDraft();if(!draft.body.trim())throw new Error('请先补充正文，只有链接无法分析。');if(draft.body.length>20000)throw new Error('单次分析最多 20,000 字，请先拆成较短资料。');
   const snapshot=await saveDetail();analysisBusy=true;button.disabled=true;button.textContent='正在阅读正文…';
   const analysis=await request('analyze',getState().cloud?{id:snapshot.id}:cleanItem(snapshot));if(!unchanged(snapshot)){toast('正文或所选资料已变化，请重新分析。');return;}
   if(saveAnalysis)await saveAnalysis(snapshot,analysis);
   const heading=el('b','','AI 摘要 · '+analysis.model),summary=el('p','ai-summary',analysis.summary),meta=el('p','help','建议主题：'+analysis.topic+' · 标签：'+(analysis.tags.join('、')||'无'));
   result.append(heading,summary,meta,el('p','help','AI 建议可能有误，请核对正文后采用。'));
   const apply=el('button','secondary','采用主题建议');apply.type='button';apply.onclick=()=>{if(!unchanged(snapshot)){result.replaceChildren(el('p','form-error','正文已变化，请重新分析。'));return;}$('#detail-topic').value=analysis.topic;toast('已填入主题建议，点击“保存修改”后生效');};
   const note=el('button','secondary','摘要另存为笔记');note.type='button';note.onclick=()=>{if(!unchanged(snapshot)){toast('正文已变化，请重新分析');return;}$('#detail-dialog').close();openNote({title:snapshot.title+' · AI 摘要',body:analysis.summary+'\n\n标签：'+analysis.tags.join('、')+'\n来源：'+(snapshot.demo?'原创演示资料':snapshot.url)+'\n模型：'+analysis.model+'\n\n我的理解：\n'});};result.append(apply,note);
  }catch(e){$('#detail-error').textContent=e.name==='TimeoutError'?'模型请求超时，请稍后重试。':e.message;}finally{analysisBusy=false;button.disabled=false;button.textContent='保存正文并生成 AI 摘要';}
 };
 async function ask(question){
  if(chatBusy){toast('请等待当前回答完成');return;}
  try{ensureConfigured();}catch(e){toast(e.message);return;}
  const scope=$('#chat-scope').value;if(scope!==lastScope){history=[];lastScope=scope;}
  const items=knowledgeSources(getState()).filter(i=>i.body.trim()&&(scope==='all'||i.id===scope)).map(cleanItem);
  if(!items.length){toast('这个范围内没有正文，请先为收藏补充内容');return;}
  const payload={question,...(getState().cloud?{}:{items}),history:history.slice(-6),scope};if(new Blob([JSON.stringify(payload)]).size>2*1024*1024){toast('资料较多，请先选择单篇资料再提问');return;}
  $('#question').value='';const messages=$('#messages');if($('.chat-welcome'))messages.replaceChildren();messages.append(el('div','question-bubble',question));const answer=el('div','answer');answer.append(el('p','','正在查阅相关正文…'));messages.append(answer);
  chatBusy=true;const send=$('#chat-form button');send.disabled=true;
  try{
   const data=await request('chat',payload);
   const valid=()=>data.citations.every(c=>knowledgeSources(getState()).some(i=>i.id===c.itemId&&i.body===items.find(s=>s.id===c.itemId)?.body&&i.body.includes(c.quote)));
   if(!valid())throw new Error('引用来源已修改或删除，请重新提问。');
   answer.replaceChildren(el('b','',data.grounded?'AI 回答 · '+data.model:'资料不足'),el('p','ai-answer',data.answer));
   for(const citation of data.citations){const ref=el('button','evidence');ref.type='button';ref.append(el('span','',citation.quote),el('small','',`[${citation.sourceId}] ${citation.demo?'演示资料 · ':''}${citation.title}`));ref.onclick=()=>{if(!valid()){toast('引用来源已变化，请重新提问');return;}const source=knowledgeSources(getState()).find(i=>i.id===citation.itemId);if(source?.kind==='note')openNote(getState().notes.find(n=>n.id===source.noteId));else openDetail(citation.itemId);};answer.append(ref);}
   if(data.grounded){answer.append(el('p','help','引文已核对原文；AI 的解读仍需你判断。'));const note=el('button','secondary','整理成笔记');note.onclick=()=>{if(!valid()){toast('引用来源已变化，请重新提问');return;}openNote({title:question.slice(0,170)+' · AI 回答',body:data.answer+'\n\n引用来源：\n'+data.citations.map(c=>{const i=knowledgeSources(getState()).find(x=>x.id===c.itemId);return `[${c.sourceId}] ${c.title}\n${c.quote}\n${i.demo?'原创演示资料':i.url}`;}).join('\n\n')+'\n\n模型：'+data.model+'\n\n我的理解：\n'});};answer.append(note);history.push({role:'user',content:question},{role:'assistant',content:data.answer});history=history.slice(-6);}
  }catch(e){answer.replaceChildren(el('p','form-error',e.name==='TimeoutError'?'模型响应超时，请稍后重试。':e.message));}finally{chatBusy=false;send.disabled=false;messages.scrollTop=messages.scrollHeight;}
 }
 void refresh();return {ask};
}
