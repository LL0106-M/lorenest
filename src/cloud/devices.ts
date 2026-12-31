import {randomBytes} from 'node:crypto';
import {z} from 'zod';
import type {SupabaseClient} from '@supabase/supabase-js';
import {CloudError,tokenHash,verified,type CloudConfig} from './auth.js';
export async function deviceCommand(client:SupabaseClient,owner:string,operation:string,p:unknown={}){const {data,error}=await client.rpc('ln_device_command',{o:owner,operation,p});if(error)throw new CloudError(error.code==='P0001'?error.message:'设备服务暂不可用，请稍后重试',error.code==='P0001'?409:503);return data;}
export async function issueDevice(client:SupabaseClient,owner:string,input:unknown){const {label}=z.object({label:z.string().trim().min(1).max(80)}).strict().parse(input),token='lnc_'+randomBytes(32).toString('base64url');const result=await deviceCommand(client,owner,'issue',{label,hash:tokenHash(token)});return {...result,token};}
export async function authenticateDevice(client:SupabaseClient,authorization:string,c:CloudConfig){
 if(!/^Bearer lnc_[A-Za-z0-9_-]{43}$/.test(authorization))throw new CloudError('设备凭证无效或已撤销，请重新连接',401);
 const hash=tokenHash(authorization.slice(7));const {data,error}=await client.from('ln_capture_devices').select('owner_id,id').eq('token_hash',hash).maybeSingle();
 if(error)throw new CloudError('暂时无法验证设备',503);if(!data)throw new CloudError('设备凭证无效或已撤销，请重新连接',401);
 const user=await client.auth.admin.getUserById(data.owner_id);if(user.error||!verified(c,user.data.user))throw new CloudError('设备所属账号已不可用，请重新登录连接',401);
 return {owner:data.owner_id as string,deviceId:data.id as string,hash};
}
export const extensionOrigin=(origin:string|null)=>!!origin&&/^chrome-extension:\/\/[a-p]{32}$/.test(origin);
