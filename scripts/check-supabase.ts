import {existsSync} from 'node:fs';
import {loadEnvFile} from 'node:process';
import {checkSupabase,readSupabaseConfig} from '../src/cloud/supabase.js';
if(existsSync('.env'))loadEnvFile('.env');
try{
 const config=readSupabaseConfig();
 const result=await checkSupabase(config,(url,init)=>fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(10000)}));
 console.log(result.message);
}catch(e){console.error(e instanceof Error?e.message:'Supabase 检查失败');process.exitCode=1;}
