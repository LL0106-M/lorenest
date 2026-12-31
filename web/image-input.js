export async function readImageFiles(files){
 if(files.length>6)throw new Error('每次最多补入 6 张原图');
 const results=[];
 for(const file of files){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10*1024*1024)throw new Error('请使用 10 MB 以内的 PNG、JPEG 或 WebP 图片');
  const image=new Image();
  try{
   image.src=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('图片读取失败'));reader.readAsDataURL(file);});await image.decode();const ratio=Math.min(1,1280/Math.max(image.naturalWidth,image.naturalHeight));
   const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
   const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   let data='';for(const quality of [.8,.6,.4,.25]){data=canvas.toDataURL('image/jpeg',quality);if(data.length<=145000)break;}
   if(data.length>145000)throw new Error('图片细节过多，请裁剪后重试');results.push(data);
  }finally{image.src='';}
 }
 return results;
}
