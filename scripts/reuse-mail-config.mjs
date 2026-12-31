import {readFile,writeFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
// Explicit source path, allowlisted fields only. Never print or copy unrelated keys.
const source=process.argv[2];if(!source)throw new Error('请指定已有项目的 .env 路径');
const previous=parseEnv(await readFile(source,'utf8'));
const account=previous.CAREERPILOT_SMTP_ACCOUNT,code=previous.CAREERPILOT_SMTP_AUTHORIZATION_CODE;
if(account!=='careerpilot@163.com'||!code||/[\r\n"]/.test(code))throw new Error('未找到预期的发件账户或可用授权码，未修改配置');
let content=await readFile('.env','utf8').catch(()=> '');
for(const [name,value] of Object.entries({LORENEST_SMTP_ACCOUNT:account,LORENEST_SMTP_AUTHORIZATION_CODE:code})){
 const line=name+'="'+value+'"';const pattern=new RegExp('^'+name+'=.*$','m');
 content=pattern.test(content)?content.replace(pattern,()=>line):content+'\n'+line+'\n';
}
await writeFile('.env',content,{mode:0o600});console.log('已将指定 SMTP 账户与授权码复制至 LoreNest 本地 .env；未显示凭证，未改动来源项目。');
