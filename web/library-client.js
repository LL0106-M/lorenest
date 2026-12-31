export async function libraryRequest(path,payload){
 const options=payload===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json','X-Shizhi-Request':'1'},body:JSON.stringify(payload)};
 const response=await fetch('/api/library/'+path,{...options,signal:AbortSignal.timeout(30000)});
 let data;try{data=await response.json();}catch{throw new Error('本机服务未响应，请确认服务已启动。');}
 if(!response.ok)throw new Error(data.error||'保存失败，输入已保留');return data;
}
export function recordChanges(before,next){
 const changes=[];
 for(const [field,kind] of [['items','item'],['notes','note'],['folders','folder']]){
  const old=new Map((before[field]||[]).map(i=>[i.id,i])),fresh=new Map((next[field]||[]).map(i=>[i.id,i]));
  for(const id of new Set([...old.keys(),...fresh.keys()])){const a=old.get(id)||null,b=fresh.get(id)||null;if(JSON.stringify(a)!==JSON.stringify(b))changes.push({kind,id,before:a,after:b});}
 }
 return changes;
}
export function createLibraryClient(){return {load:()=>libraryRequest('state'),commit:async(before,next)=>{const changes=recordChanges(before,next);return changes.length?libraryRequest('mutate',{changes}):libraryRequest('state');}};}
