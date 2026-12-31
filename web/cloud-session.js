// Cloud build only: authenticate before starting either application module.
const response=await fetch('/api/auth/session',{cache:'no-store'});
if(!response.ok){
 if(response.status===401)location.replace('/login.html');
 else document.body.replaceChildren(Object.assign(document.createElement('p'),{textContent:'云端服务暂不可用，请稍后刷新或检查部署配置。'}));
 throw new Error('Cloud session unavailable');
}
window.lorenestCloud=true;
const session=await response.json();window.lorenestUserId=session.userId;
// Bind requests to this tab's original identity. A changed account must reload first.
const nativeFetch=window.fetch.bind(window),owner=window.lorenestUserId;
window.fetch=async(input,init={})=>{
 const url=new URL(typeof input==='string'?input:input.url||input.href,location.href);
 if(url.origin!==location.origin||!url.pathname.startsWith('/api/'))return nativeFetch(input,init);
 const headers=new Headers(init.headers||(input instanceof Request?input.headers:undefined));headers.set('X-LoreNest-User',owner);
 const r=await nativeFetch(input,{...init,headers});
 if(r.status===401||r.status===409&&r.headers.get('X-LoreNest-Session')==='changed'){location.replace('/login.html');throw new Error('登录已变化，请重新登录');}return r;
};
try{if(sessionStorage.getItem('lorenest-session-owner')!==owner){sessionStorage.removeItem('lorenest-capture-draft');sessionStorage.removeItem('shizhi-pending-clip');sessionStorage.setItem('lorenest-session-owner',owner);}}catch{}
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
const $=s=>document.querySelector(s);
for(const selector of ['#import-more','#migration-banner','#restore-backup']){
 const node=$(selector);if(node)(selector==='#restore-backup'?node.closest('label'):node).style.display='none';
}
const background=session.backgroundProcessing==='continuous'?'服务运行期间，关闭页面后后台仍会继续整理；服务重启后恢复未完成任务。':'当前部署按请求推进任务；未完成时可重新打开知识库继续。';
const help=$('#connections-dialog > p.help');if(help)help.textContent='资料保存在你的云端知识库。'+background+' 扩展连接已开放，批量与 RSS 尚未开放。';
const configHelp=$('.ai-settings p.help:last-child');if(configHelp)configHelp.textContent='模型由站点所有者在服务端配置，密钥不会发送到浏览器。';
const captureIntro=$('.capture-shell .intro');if(captureIntro&&!$('#device-form'))captureIntro.textContent='粘贴链接或分享文案。'+background;
const logout=document.createElement('button');logout.textContent='退出登录';logout.className='secondary cloud-logout';
logout.onclick=async()=>{const r=await fetch('/api/auth/logout',{method:'POST',headers:{'Content-Type':'application/json','X-Shizhi-Request':'1'},body:'{}'});if(r.ok)location.replace('/login.html');};(document.querySelector('#connections-dialog')||document.body).append(logout);
