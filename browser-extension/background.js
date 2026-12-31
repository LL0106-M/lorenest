import {capturePage} from './capture-page.js';
import {normalizeEndpoint,sendCapture} from './client.js';
import {collectImages} from './collect-images.js';

let chain=Promise.resolve();
const serial=fn=>{const next=chain.then(fn);chain=next.catch(()=>{});return next;};
async function badge(text,title){await chrome.action.setBadgeText({text});await chrome.action.setTitle({title});}
async function flush(){
 const {endpoint='http://127.0.0.1:4173',token='',pending=[]}=await chrome.storage.local.get(['endpoint','token','pending']);
 if(!token)throw new Error('请先在扩展设置中连接 LoreNest');
 const base=normalizeEndpoint(endpoint);let sent=0;
 while(pending.length){
  if(pending[0].endpoint!==base)throw new Error('待发送内容属于另一个服务地址，请恢复原地址，或在设置中清空待发送内容');
  await badge('…','正在收下…');
  pending[0].payload=await collectImages(pending[0].payload);
  await chrome.storage.local.set({pending});
  const result=await sendCapture(base,token,pending[0].payload);
  pending.shift();await chrome.storage.local.set({pending});sent++;
  await badge('✓',result.message);
 }
 return {sent};
}
chrome.action.onClicked.addListener(tab=>{
 void serial(async()=>{
  const settings=await chrome.storage.local.get(['endpoint','token','analyze','pending']);
  if(!settings.token){await chrome.runtime.openOptionsPage();return;}
  const endpoint=normalizeEndpoint(settings.endpoint||'http://127.0.0.1:4173');
  if(!tab.id||!/^https?:\/\//.test(tab.url||'')||new URL(tab.url).origin===endpoint)throw new Error('请在要收藏的文章页面点击扩展');
  const pending=settings.pending||[];
  if(pending.length>=20)throw new Error('已有 20 条待发送内容，请在设置中重试或清空');
  const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:capturePage});
  if(!result?.result)throw new Error('无法读取页面，请尝试复制链接');
  pending.push({endpoint,payload:{...result.result,requestId:crypto.randomUUID(),analyze:settings.analyze===true}});
  await chrome.storage.local.set({pending});
  await flush();
 }).catch(async e=>{await badge('!',e.message+'；已收集的待发送内容可在扩展设置中重试');});
});
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
 if(sender.id!==chrome.runtime.id||sender.url!==chrome.runtime.getURL('options.html'))return;
 if(message.type==='retry'){
  void serial(flush).then(result=>respond({ok:true,...result})).catch(async e=>{await badge('!',e.message);respond({ok:false,error:e.message});});return true;
 }
 if(message.type==='remove'){
  void serial(async()=>{const {pending=[]}=await chrome.storage.local.get('pending');await chrome.storage.local.set({pending:pending.filter(p=>p.payload.requestId!==message.requestId)});await badge('','LoreNest · 收下当前页面');}).then(()=>respond({ok:true})).catch(e=>respond({ok:false,error:e.message}));return true;
 }
 if(message.type==='clear'){
  void serial(async()=>{await chrome.storage.local.set({pending:[]});await badge('','LoreNest · 收下当前页面');}).then(()=>respond({ok:true})).catch(e=>respond({ok:false,error:e.message}));return true;
 }
 if(message.type==='settings'){
  void serial(async()=>{const {pending=[],token:oldToken}=await chrome.storage.local.get(['pending','token']);const endpoint=normalizeEndpoint(message.endpoint);if(pending.some(p=>p.endpoint!==endpoint)||pending.length&&oldToken!==message.token)throw new Error('请先发送或清空待发送内容，再切换地址或收集凭证，避免发送到另一个账号');if(!/^lnc_[A-Za-z0-9_-]{43}$/.test(message.token))throw new Error('请填写有效的收集凭证');await chrome.storage.local.set({endpoint,token:message.token,analyze:message.analyze===true});}).then(()=>respond({ok:true})).catch(e=>respond({ok:false,error:e.message}));return true;
 }
});
