import {createClient,type SupabaseClient,type User} from '@supabase/supabase-js';
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {readSupabaseConfig} from './supabase.js';
export class CloudError extends Error{constructor(message:string,public status=400){super(message);}}
export function cloudConfig(env:NodeJS.ProcessEnv=process.env){
 const db=readSupabaseConfig(env),secret=env.SUPABASE_SECRET_KEY||'';
 const allowedEmails=[...new Set((env.APP_ALLOWED_EMAILS||env.APP_OWNER_EMAIL||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean))];
 let origin:URL;try{origin=new URL(env.APP_ORIGIN||env.RENDER_EXTERNAL_URL||'');}catch{throw new Error('请配置 APP_ORIGIN，或由 Render 提供 RENDER_EXTERNAL_URL');}
 if(origin.pathname!=='/'||origin.search||origin.hash||origin.username||origin.password||!(origin.protocol==='https:'||(env.CLOUD_DEV==='1'&&origin.protocol==='http:'&&origin.hostname==='127.0.0.1')))throw new Error('APP_ORIGIN 必须是部署站点的 HTTPS 根地址');
 if(!secret.startsWith('sb_secret_')||!allowedEmails.length||!allowedEmails.every(email=>z.email().safeParse(email).success))throw new Error('请配置服务端 SUPABASE_SECRET_KEY 和 APP_ALLOWED_EMAILS');
 return {...db,secret,allowedEmails,origin:origin.origin,secure:origin.protocol==='https:'};
}
export type CloudConfig=ReturnType<typeof cloudConfig>;
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(url:RequestInfo|URL,init?:RequestInit)=>fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(15000)})}};
export function cloudClients(c:CloudConfig){return {auth:createClient(c.url,c.publishableKey,options),admin:createClient(c.url,c.secret,options)};}
export const tokenHash=(token:string)=>createHash('sha256').update(token).digest('hex');
export function allowed(c:CloudConfig,email?:string){return !!email&&c.allowedEmails.includes(email.trim().toLowerCase());}
export function verified(c:CloudConfig,user:User|null|undefined){return !!user?.id&&!!user.email_confirmed_at&&allowed(c,user.email);}
export function accessCookie(token:string,seconds:number,secure:boolean){if(!/^[A-Za-z0-9_.-]*$/.test(token))throw new CloudError('登录会话格式异常',502);return `ln_access=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.max(0,Math.floor(seconds))}${secure?'; Secure':''}`;}
export function cookieToken(req:Request){return (req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('ln_access='))?.slice(10)||'';}
export async function authenticate(client:SupabaseClient,req:Request,c:CloudConfig,admin:SupabaseClient){
 const token=cookieToken(req);if(!token||token.length>16000)throw new CloudError('请先登录',401);
 const {data,error}=await client.auth.getUser(token);
 if(error||!verified(c,data.user))throw new CloudError('登录已失效或账号无权访问',401);
 const session=await admin.from('ln_web_sessions').select('owner_id').eq('token_hash',tokenHash(token)).eq('owner_id',data.user!.id).gt('expires_at',new Date().toISOString()).maybeSingle();
 if(session.error)throw new CloudError('暂时无法验证会话，请稍后重试',503);
 if(!session.data)throw new CloudError('登录已失效，请重新登录',401);
 return data.user!.id;
}
