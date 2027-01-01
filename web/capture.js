import {captureRequest} from './capture-api.js';
import {readImageFiles} from './image-input.js';
const $=id=>document.getElementById(id),key='lorenest-capture-draft'+(window.lorenestUserId?':'+window.lorenestUserId:'');
let pending=null,busy=false,preparedImages=null;
try{$('capture-analyze').checked=localStorage.getItem('lorenest-capture-auto-ai')==='true';}catch{}
$('capture-analyze').addEventListener('change',()=>{try{localStorage.setItem('lorenest-capture-auto-ai',String($('capture-analyze').checked));}catch{}});
const params=new URLSearchParams(location.search);
const shared=[params.get('url'),params.get('text')].filter(Boolean).join('\n');
try{const saved=JSON.parse(sessionStorage.getItem(key)||'null');if(saved){pending=saved.hadImages?null:saved;$('capture-text').value=saved.text;$('capture-title').value=saved.title;$('capture-body').value=saved.body;$('capture-analyze').checked=saved.analyze;if(saved.hadImages)$('capture-image-info').textContent='链接已恢复；请重新选择图片后提交。';}}catch{}
if(shared){$('capture-text').value=shared.slice(0,10000);$('capture-title').value=(params.get('title')||'').slice(0,200);$('capture-body').value='';pending=null;history.replaceState(null,'',location.pathname);}
const draft=()=>({text:$('capture-text').value.trim(),title:$('capture-title').value.trim(),body:$('capture-body').value.trim(),kind:$('capture-body').value.trim()||$('capture-images').files.length?'selection':'link',analyze:$('capture-analyze').checked});
function remember(){const data=draft();const previous=pending&&(({requestId,...rest})=>rest)(pending);if(JSON.stringify(previous)!==JSON.stringify(data))pending={requestId:crypto.randomUUID(),...data};try{sessionStorage.setItem(key,JSON.stringify({...pending,hadImages:$('capture-images').files.length>0}));}catch{}return pending;}
$('capture-images').addEventListener('change',()=>{pending=null;preparedImages=null;const n=$('capture-images').files.length;$('capture-image-info').textContent=n?`已选 ${n} 张。图片将压缩上传；开启 AI 后识别图中文字。`:'链接读取受限时，可在手机保存原图或截图后补入；最多 6 张，每张 10 MB。';remember();});
$('capture-form').addEventListener('input',remember);
remember();
fetch('/api/ai/status').then(r=>{if(!r.ok)throw new Error();return r.json();}).then(info=>{$('capture-ai-info').textContent=info.configured?`使用 ${info.model}。开启后，正文和图片将发送至已配置的模型服务。`:'尚未配置 AI，仍可收下与读取正文。';if(!info.configured){$('capture-analyze').checked=false;$('capture-analyze').disabled=true;}}).catch(()=>{$('capture-ai-info').textContent='暂时无法确认模型状态。可先关闭 AI 整理，仅收下资料。';});
$('capture-form').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const fields=[...$('capture-form').querySelectorAll('input,textarea,button')],disabled=fields.map(f=>f.disabled);fields.forEach(f=>f.disabled=true);$('capture-status').textContent='正在可靠保存…';
 try{const data=remember();if(preparedImages===null)preparedImages=await readImageFiles(Array.from($('capture-images').files));const result=await captureRequest('',{...data,images:preparedImages});$('capture-status').textContent=result.message;$('capture-success').hidden=false;$('capture-form').hidden=true;try{sessionStorage.removeItem(key);}catch{}pending=null;preparedImages=null;}
 catch(e){$('capture-status').textContent=e.name==='TimeoutError'?'回执超时，输入已保留。直接重试不会重复收下。':e.message;}
 finally{busy=false;fields.forEach((f,i)=>f.disabled=disabled[i]);}
};
$('capture-another').onclick=()=>{$('capture-form').reset();try{$('capture-analyze').checked=!$('capture-analyze').disabled&&localStorage.getItem('lorenest-capture-auto-ai')==='true';}catch{}$('capture-form').hidden=false;$('capture-success').hidden=true;$('capture-status').textContent='';$('capture-image-info').textContent='可从相册选择原图或截图；最多 6 张，每张 10 MB。';pending=null;preparedImages=null;remember();$('capture-text').focus();};
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
