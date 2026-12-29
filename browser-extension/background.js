chrome.action.onClicked.addListener(async tab=>{
 try{
  if(!tab.id||!/^https?:\/\//.test(tab.url||'')||tab.url.startsWith('http://127.0.0.1:4173'))throw new Error('请在文章页面点击');
  const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
   const selection=window.getSelection()?.toString().trim();const root=document.querySelector('#js_content,article,main,[role="main"]');
   const clone=root?.cloneNode(true);clone?.querySelectorAll('script,style,nav,footer,header,form,iframe,button').forEach(n=>n.remove());
   const meta=key=>document.querySelector(`meta[property="${key}"],meta[name="${key}"]`)?.content||'';
   return {format:'shizhi-clip-v1',url:location.href,title:meta('og:title')||document.title,body:(selection||clone?.textContent||'').trim().slice(0,100000),cover:meta('og:image')||meta('twitter:image')||root?.querySelector('img')?.src||''};
  }});
  if(!result?.result)throw new Error('无法读取页面');
  const target=await chrome.tabs.create({url:'http://127.0.0.1:4173/'});
  let delivered=false;const listener=async(id,info)=>{if(delivered||id!==target.id||info.status!=='complete')return;delivered=true;chrome.tabs.onUpdated.removeListener(listener);try{await chrome.scripting.executeScript({target:{tabId:id},args:[JSON.stringify(result.result)],func:payload=>{sessionStorage.setItem('shizhi-pending-clip',payload);location.reload();}});}catch{await chrome.action.setBadgeText({text:'!'});}};
  chrome.tabs.onUpdated.addListener(listener);const state=await chrome.tabs.get(target.id);if(state.status==='complete')await listener(target.id,{status:'complete'});setTimeout(()=>chrome.tabs.onUpdated.removeListener(listener),20000);await chrome.action.setBadgeText({text:''});
 }catch{await chrome.action.setBadgeText({text:'!'});await chrome.action.setTitle({title:'剪藏失败：请确认在网页内操作且拾知服务已启动'});}
});
