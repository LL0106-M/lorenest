export const imageOrigins=['https://*.xhscdn.com/*'];
function imageAddress(value){
 const url=new URL(value);
 if(!['https:','http:'].includes(url.protocol)||!/(^|\.)xhscdn\.com$/.test(url.hostname)||url.username||url.password||url.port)throw new Error('图片不是受支持的小红书配图地址，请在笔记页面重新收集');
 url.protocol='https:';return url.href;
}
async function imageBlob(response){
 if(!response.ok||!/^image\/(jpeg|png|webp|gif)(;|$)/i.test(response.headers.get('content-type')||''))throw new Error('配图未返回可读取的图片，请打开原笔记后重试');
 const reader=response.body?.getReader();if(!reader)throw new Error('配图内容为空');
 const chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>5*1024*1024){await reader.cancel();throw new Error('单张配图超过 5 MB，请改用图片上传');}chunks.push(value);}}finally{reader.releaseLock();}
 return new Blob(chunks,{type:response.headers.get('content-type').split(';')[0]});
}
export async function compressImage(blob){
 const bitmap=await createImageBitmap(blob);
 try{
  if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>40000000)throw new Error('图片尺寸过大，请裁剪后上传');
  const ratio=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
  const canvas=new OffscreenCanvas(Math.max(1,Math.round(bitmap.width*ratio)),Math.max(1,Math.round(bitmap.height*ratio)));
  const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);
  for(const quality of [.8,.6,.4,.25]){
   const bytes=new Uint8Array(await(await canvas.convertToBlob({type:'image/jpeg',quality})).arrayBuffer());
   if(bytes.length>108000)continue;let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return 'data:image/jpeg;base64,'+btoa(binary);
  }
  throw new Error('图片细节过多，请改用裁剪后上传');
 }finally{bitmap.close();}
}
export async function collectImages(payload,{fetcher=fetch,hasPermission=origins=>chrome.permissions.contains({origins})}={}){
 if(!/(^|\.)xiaohongshu\.com$/.test(new URL(payload.url).hostname)||!payload.images?.length)return payload;
 if(payload.images.every(value=>value.startsWith('data:image/')))return payload;
 if(!await hasPermission(imageOrigins))throw new Error('请在扩展设置中启用“同步小红书图片”并保存，然后重新发送');
 if(payload.images.length>6)throw new Error('每次最多收集 6 张配图');
 const images=[];
 for(const value of payload.images){
  if(value.startsWith('data:image/')){images.push(value);continue;}
  const response=await fetcher(imageAddress(value),{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000)});
  images.push(await compressImage(await imageBlob(response)));
 }
 return {...payload,images,imageCount:Math.max(payload.imageCount||0,images.length),cover:images[0]};
}
