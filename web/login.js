const $=id=>document.getElementById(id);
const form=$('login-form'),status=$('login-status'),password=$('password'),identity=$('email');
let mode='login',busy=false;
const cooldowns=new Map();
function switchMode(next){
 if(busy)return;mode=next;form.reset();status.textContent='';password.type='password';$('toggle-password').setAttribute('aria-pressed','false');$('toggle-password').setAttribute('aria-label','显示密码');
 const login=mode==='login',signup=mode==='signup';
 $('identity-label').textContent=login?'用户名 / 邮箱':'邮箱';identity.type=login?'text':'email';identity.placeholder=login?'输入用户名或邮箱':'输入已获邀请的邮箱';identity.autocomplete=login?'username':'email';
 $('username-field').hidden=!signup;$('username').required=signup;$('username').disabled=!signup;
 $('code-field').hidden=login;$('code').required=!login;$('code').disabled=login;
 password.autocomplete=login?'current-password':'new-password';password.minLength=login?1:10;password.maxLength=128;password.placeholder=login?'输入密码':'至少 10 位，包含字母及数字或符号';
 document.querySelector('.auth-links').hidden=!login;
 $('login-submit').textContent=login?'登录':signup?'验证并创建账户':'重置密码';
 $('switch-copy').textContent=login?'还没有账户？':'已有账户？';$('switch-mode').textContent=login?'创建账户':'返回登录';
 document.querySelector('h1').textContent=login?'欢迎来到 LoreNest':signup?'让知识有个家':'找回你的知识角落';
 document.title='LoreNest · '+(login?'登录':signup?'注册':'找回密码');tick();
}
$('toggle-password').onclick=()=>{const show=password.type==='password';password.type=show?'text':'password';$('toggle-password').setAttribute('aria-pressed',String(show));$('toggle-password').setAttribute('aria-label',show?'隐藏密码':'显示密码');};
$('switch-mode').onclick=()=>switchMode(mode==='login'?'signup':'login');
document.querySelector('[data-auth-help="recovery"]').onclick=()=>switchMode('recovery');
async function request(path,payload){const r=await fetch('/api/auth/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Shizhi-Request':'1'},body:JSON.stringify(payload),signal:AbortSignal.timeout(30000)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'服务暂不可用，请稍后重试');return d;}
function address(){return identity.value.trim().toLowerCase();}
function tick(){const remaining=Math.max(0,Math.ceil(((cooldowns.get(address())||0)-Date.now())/1000));$('send-code').disabled=busy||remaining>0;$('send-code').textContent=remaining?remaining+' 秒后重发':'获取验证码';}
setInterval(tick,1000);identity.addEventListener('input',tick);
function setBusy(value){busy=value;$('login-submit').disabled=value;$('switch-mode').disabled=value;form.setAttribute('aria-busy',String(value));tick();}
function showError(error){status.textContent=error.name==='TimeoutError'?'请求超时，邮件可能仍在发送，请稍后检查邮箱。':error.message;}
$('send-code').onclick=async()=>{
 if(!identity.reportValidity()||(mode==='signup'&&!$('username').reportValidity()))return;
 const email=address();setBusy(true);status.textContent='正在发送验证码…';
 try{const d=await request('request-code',{purpose:mode,email,...(mode==='signup'?{username:$('username').value.trim()}: {})});cooldowns.set(email,Date.now()+d.retryAfter*1000);status.textContent=d.message;$('code').focus();}catch(e){showError(e);}finally{setBusy(false);}
};
form.onsubmit=async e=>{
 e.preventDefault();if(busy)return;
 if(mode!=='login'&&(!/[a-zA-Z]/.test(password.value)||!/[^a-zA-Z]/.test(password.value))){status.textContent='密码需包含字母及数字或符号。';return;}
 setBusy(true);status.textContent=mode==='login'?'正在登录…':'正在验证…';
 try{
  const d=await request(mode==='login'?'login':mode==='signup'?'register':'reset-password',mode==='login'?{identifier:identity.value.trim(),password:password.value}:{email:address(),password:password.value,code:$('code').value,...(mode==='signup'?{username:$('username').value.trim()}: {})});
  if(mode==='login'){location.replace('/');return;}
  const email=address();setBusy(false);switchMode('login');identity.value=email;status.textContent=d.message;password.focus();
 }catch(error){showError(error);}finally{setBusy(false);}
};
switchMode('login');
