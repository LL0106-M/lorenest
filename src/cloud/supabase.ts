import {createClient,type SupabaseClient} from '@supabase/supabase-js';

export type SupabaseConfig={url:string;publishableKey:string};
export function readSupabaseConfig(env:NodeJS.ProcessEnv=process.env):SupabaseConfig{
 const raw=env.SUPABASE_URL?.trim(),publishableKey=env.SUPABASE_PUBLISHABLE_KEY?.trim();
 if(!raw||!publishableKey)throw new Error('请配置 SUPABASE_URL 和 SUPABASE_PUBLISHABLE_KEY');
 let url:URL;try{url=new URL(raw);}catch{throw new Error('SUPABASE_URL 格式不正确');}
 if(url.protocol!=='https:'||!(/^[a-z0-9-]+\.supabase\.co$/).test(url.hostname)||url.port||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw new Error('请使用 Supabase 托管项目的 HTTPS 根地址');
 if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey))throw new Error('请使用 Publishable key；不要填 Secret、service_role 或模型密钥');
 return {url:url.origin,publishableKey};
}

// Each incoming user request gets an isolated client. No admin key or shared session.
export async function connectUser(config:SupabaseConfig,accessToken:string,fetcher:typeof fetch=fetch):Promise<{userId:string;client:SupabaseClient}>{
 if(!accessToken||accessToken.length>16384||/[\s\r\n]/.test(accessToken))throw new Error('需要有效登录会话');
 const client=createClient(config.url,config.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:'Bearer '+accessToken},fetch:fetcher}});
 let result;try{result=await client.auth.getUser(accessToken);}catch{throw new Error('无法验证登录状态，请重新登录');}
 if(result.error||!result.data.user?.id)throw new Error('登录已失效，请重新登录');
 return {userId:result.data.user.id,client};
}

export async function checkSupabase(config:SupabaseConfig,fetcher:typeof fetch=fetch){
 const client=createClient(config.url,config.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:fetcher}});
 const {error}=await client.from('ln_records').select('id').limit(1);
 if(!error)throw new Error('匿名请求获得了资料表访问权限，请先修复数据库授权');
 if(error.code!=='42501')throw new Error('尚未确认资料表匿名访问被拒绝，请检查项目连接和迁移是否完成');
 return {connected:true,anonymousAccess:'denied' as const,message:'连接可达，匿名读取被拒绝；登录用户隔离仍需 SQL 验收'};
}
