import type {SupabaseClient} from '@supabase/supabase-js';
import {CloudError} from './auth.js';
export class CloudStore{
 constructor(private client:SupabaseClient,public owner:string){}
 async command(operation:string,p:unknown={}){const {data,error}=await this.client.rpc('ln_cloud_command',{o:this.owner,operation,p});if(error)throw new CloudError(error.code==='P0001'?error.message:'云数据库操作失败，请检查迁移或稍后重试',error.code==='P0001'?409:503);return data;}
 async snapshot(){return this.command('snapshot');}
 async item(id:string){const {data,error}=await this.client.from('ln_records').select('data').eq('owner_id',this.owner).eq('kind','item').eq('id',id).maybeSingle();if(error)throw new CloudError('读取资料失败',503);return data?.data||null;}
 async withAi<T>(fn:()=>Promise<T>){const token=await this.command('ai_acquire');try{return await fn();}finally{await this.command('ai_release',{token}).catch(()=>{});}}
}
