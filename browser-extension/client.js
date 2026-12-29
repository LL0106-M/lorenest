export function normalizeEndpoint(value){
 const url=new URL(value);
 if(url.username||url.password||url.search||url.hash||url.pathname!=='/')throw new Error('服务地址只填写协议、域名和端口');
 if(url.protocol!=='https:'&&!(url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname)))throw new Error('远程服务必须使用 HTTPS；本机可使用 HTTP');
 return url.origin;
}
export async function sendCapture(endpoint,token,payload,fetcher=fetch){
 const response=await fetcher(normalizeEndpoint(endpoint)+'/api/capture',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(payload),redirect:'error',credentials:'omit',signal:AbortSignal.timeout(15000)});
 let data;try{data=await response.json();}catch{throw new Error('服务未返回有效回执，请检查地址和服务状态');}
 if(!response.ok)throw new Error(data.error||'收集失败，内容已保留');
 if(typeof data.itemId!=='string')throw new Error('回执缺少收藏编号，内容已保留');
 return data;
}
