export async function captureRequest(path,payload){
 const response=await fetch('/api/capture'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Shizhi-Request':'1'},body:JSON.stringify(payload),signal:AbortSignal.timeout(20000)});
 let data;try{data=await response.json();}catch{throw new Error('接收服务没有响应，输入已保留，请稍后重试');}
 if(!response.ok)throw new Error(data.error||'没有收下，请重试');return data;
}
