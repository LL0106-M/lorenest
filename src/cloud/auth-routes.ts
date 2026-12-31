import {z} from 'zod';
import {randomBytes} from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';
import {CloudError,allowed,verified,accessCookie,cookieToken,tokenHash,type CloudConfig} from './auth.js';
const email=z.email().max(254).transform(v=>v.trim().toLowerCase());
const username=z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9_]{2,23}$/,'用户名需为 3–24 位字母、数字或下划线，以字母开头');
const password=z.string().min(10).max(128).refine(v=>/[a-zA-Z]/.test(v)&&/[^a-zA-Z]/.test(v),'密码需至少 10 位，包含字母及数字或符号');
const code=z.string().regex(/^\d{6}$/);
const reply=(value:unknown,headers:Record<string,string>={})=>Response.json(value,{headers:{'Cache-Control':'no-store',...headers}});
export async function handleAuth(route:string,req:Request,p:unknown,c:CloudConfig,clients:{auth:SupabaseClient;admin:SupabaseClient}):Promise<Response|null>{
 if(!route.startsWith('/api/auth/')||route==='/api/auth/session')return null;
 if(req.method!=='POST')throw new CloudError('不支持的请求方法',405);
 const {auth,admin}=clients;
 async function throttle(id:string,action:string){const r=await admin.rpc('ln_auth_throttle',{identifier:id,action});if(r.error)throw new CloudError('认证服务暂不可用，请稍后重试',503);if(r.data!==true)throw new CloudError(action==='send'?'发送过于频繁，请至少等待 60 秒后再试。':'尝试次数过多，请稍后再试。',429);}
 async function nameAvailable(name:string,userId?:string){const r=await admin.from('ln_profiles').select('owner_id').eq('username',name).maybeSingle();if(r.error)throw new CloudError('用户名服务暂不可用',503);if(r.data&&r.data.owner_id!==userId)throw new CloudError('这个用户名已被使用，请换一个',409);}
 if(route==='/api/auth/login'){
  const q=z.object({identifier:z.string().trim().min(1).max(254).optional(),email:email.optional(),password:z.string().min(1).max(200)}).strict().refine(q=>!!q.identifier!==!!q.email).parse(p);
  const id=(q.identifier||q.email!).toLowerCase();await throttle(id,'login');let address=id;
  if(!id.includes('@')){
   const parsed=username.safeParse(id);if(!parsed.success)throw new CloudError('用户名、邮箱或密码不正确',401);
   const profile=await admin.from('ln_profiles').select('owner_id').eq('username',id).maybeSingle();
   if(profile.error)throw new CloudError('登录服务暂不可用',503);
   if(!profile.data)throw new CloudError('用户名、邮箱或密码不正确',401);
   const owner=await admin.auth.admin.getUserById(profile.data.owner_id);address=owner.data.user?.email?.toLowerCase()||'';
  }
  if(!allowed(c,address))throw new CloudError('用户名、邮箱或密码不正确',401);
  const {data,error}=await auth.auth.signInWithPassword({email:address,password:q.password});
  if(error||!data.session||!verified(c,data.user))throw new CloudError('用户名、邮箱或密码不正确，或邮箱尚未验证',401);
  const saved=await admin.from('ln_web_sessions').upsert({token_hash:tokenHash(data.session.access_token),owner_id:data.user!.id,expires_at:new Date(Date.now()+data.session.expires_in*1000).toISOString()});
  if(saved.error)throw new CloudError('登录会话保存失败，请稍后重试',503);
  await admin.from('ln_web_sessions').delete().lt('expires_at',new Date().toISOString());
  return reply({ok:true},{'Set-Cookie':accessCookie(data.session.access_token,data.session.expires_in,c.secure)});
 }
 if(route==='/api/auth/logout'){
  const token=cookieToken(req);if(token){const r=await admin.from('ln_web_sessions').delete().eq('token_hash',tokenHash(token));if(r.error)throw new CloudError('退出失败，请重试',503);}
  return reply({ok:true},{'Set-Cookie':accessCookie('',0,c.secure)});
 }
 if(route==='/api/auth/request-code'){
  const q=z.discriminatedUnion('purpose',[
   z.object({purpose:z.literal('signup'),email,username}).strict(),
   z.object({purpose:z.literal('recovery'),email}).strict(),
  ]).parse(p);
  await throttle(q.email,'send');
  const generic={ok:true,retryAfter:60,expiresIn:600,message:'如果邮箱已获内测资格且符合操作条件，验证码将发送到邮箱。请检查收件箱与垃圾邮件。'};
  if(!allowed(c,q.email))return reply(generic);
  if(q.purpose==='signup')await nameAvailable(q.username);
  const result=q.purpose==='signup'?await auth.auth.signUp({email:q.email,password:randomBytes(32).toString('base64url')+'a1!'}):await auth.auth.resetPasswordForEmail(q.email);
  if(result.error){
   if(['user_already_exists','email_exists','user_not_found'].includes(result.error.code||''))return reply(generic);
   if(result.error.status===429)throw new CloudError('邮件发送达到频率限制，请稍后再试',429);
   throw new CloudError('验证码暂未发出，请稍后重试或联系管理员检查邮箱服务',502);
  }
  return reply(generic);
 }
 if(route==='/api/auth/register'){
  const q=z.object({email,username,password,code}).strict().parse(p);await throttle(q.email,'verify');
  if(!allowed(c,q.email))throw new CloudError('验证码无效、已过期或邮箱无内测资格',400);
  await nameAvailable(q.username);
  const {data,error}=await auth.auth.verifyOtp({email:q.email,token:q.code,type:'signup'});
  if(error||!data.session||!verified(c,data.user)||data.user!.email!.toLowerCase()!==q.email)throw new CloudError('验证码无效或已过期，请重新获取',400);
  // Set the password only after proving mailbox ownership, eliminating pre-signup password claims.
  const updated=await auth.auth.updateUser({password:q.password});
  if(updated.error)throw new CloudError('邮箱已验证，但密码设置未完成，请使用找回密码继续',502);
  const profile=await admin.from('ln_profiles').insert({owner_id:data.user!.id,username:q.username});
  if(profile.error&&profile.error.code!=='23505')throw new CloudError('账户已创建，请使用邮箱登录；用户名暂未保存',503);
  await auth.auth.signOut({scope:'global'});
  return reply({ok:true,message:profile.error?'注册成功，用户名已被占用，请使用邮箱登录。':'注册成功，请使用用户名或邮箱和密码登录。'});
 }
 if(route==='/api/auth/reset-password'){
  const q=z.object({email,password,code}).strict().parse(p);await throttle(q.email,'verify');
  if(!allowed(c,q.email))throw new CloudError('验证码无效、已过期或邮箱无内测资格',400);
  const {data,error}=await auth.auth.verifyOtp({email:q.email,token:q.code,type:'recovery'});
  if(error||!data.session||!verified(c,data.user)||data.user!.email!.toLowerCase()!==q.email)throw new CloudError('验证码无效或已过期，请重新获取',400);
  const revoked=await admin.from('ln_web_sessions').delete().eq('owner_id',data.user!.id);
  if(revoked.error)throw new CloudError('会话撤销失败，密码未修改，请重新获取验证码后重试',503);
  const result=await auth.auth.updateUser({password:q.password});
  if(result.error)throw new CloudError('密码未修改，请使用不同的新密码，重新获取验证码后重试',400);
  await auth.auth.signOut({scope:'global'});
  return reply({ok:true,message:'密码已重置，旧登录会话已退出，请重新登录。'},{'Set-Cookie':accessCookie('',0,c.secure)});
 }
 throw new CloudError('认证接口不存在',404);
}
