import {existsSync} from 'node:fs';
import {loadEnvFile} from 'node:process';
import {buildMailSettings} from '../src/cloud/mail-settings.js';
if(existsSync('.env'))loadEnvFile('.env');
async function main(){
 const settings=await buildMailSettings();
 if(!process.argv.includes('--apply')){console.log('邮件配置已准备：LoreNest 拾知；网易 SMTP 465；6 位验证码；有效期 600 秒；重发间隔 60 秒。尚未应用到 Supabase。');return;}
 const token=process.env.SUPABASE_ACCESS_TOKEN;
 if(!token)throw new Error('缺少 SUPABASE_ACCESS_TOKEN 管理令牌；Publishable/Secret API key 不能管理 SMTP 设置');
 const url=new URL(process.env.SUPABASE_URL||'');
 if(url.protocol!=='https:'||!(/^[a-z0-9-]+\.supabase\.co$/).test(url.hostname)||url.username||url.password||url.pathname!=='/'||url.search||url.hash||url.port)throw new Error('Supabase 项目地址不正确');
 const endpoint='https://api.supabase.com/v1/projects/'+url.hostname.split('.')[0]+'/config/auth';
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 const result=await fetch(endpoint,{method:'PATCH',headers,body:JSON.stringify(settings),redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!result.ok)throw new Error('SMTP 配置更新未确认，管理 API 状态码 '+result.status);
 const check=await fetch(endpoint,{headers,redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!check.ok)throw new Error('配置已提交，但读取验收失败，请在控制台核对');
 const current=await check.json() as Record<string,unknown>;
 for(const [key,value] of Object.entries(settings)){if(key!=='smtp_pass'&&current[key]!==value)throw new Error('配置已提交，但验收不一致：'+key);}
 console.log('Supabase 邮件设置已应用并回读核对（密码字段不回显）。尚未进行真实收信验证。');
}
main().catch(error=>{console.error(error instanceof Error&& !/fetch|network/i.test(error.message)?error.message:'配置请求失败，请检查网络后在控制台核对状态');process.exitCode=1;});
