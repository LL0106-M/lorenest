import {safeFetch} from '../ingestion/safe-fetch.js';
import {coverRef} from './service.js';
export function imageRefs(values:unknown,base:string):string[]{
 if(values===undefined)return [];
 if(!Array.isArray(values)||values.length>6||values.some(v=>typeof v!=='string')||values.join('').length>900000)throw new Error('每次最多 6 张图片，压缩后总大小不能超过 900 KB');
 return [...new Set(values.map(value=>{const result=coverRef(value,base);if(!result)throw new Error('图片格式或地址不正确');return result;}))];
}
export async function loadImages(refs:string[],fetcher= safeFetch){
 return Promise.all(refs.map(async(url,index)=>{
  if(url.startsWith('data:'))return {index,data:url};
  const r=await fetcher(url,undefined,true);if(!r.ok)return {index,data:'',error:'图片读取受限'};
  const bytes=Buffer.from(r.body,'latin1');if(bytes.length>1024*1024)return {index,data:'',error:'图片过大，请上传压缩后的原图'};
  const mime=bytes.subarray(0,3).equals(Buffer.from([255,216,255]))?'jpeg':bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'png':bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'?'webp':/^GIF8[79]a$/.test(bytes.toString('ascii',0,6))?'gif':'';
  return mime?{index,data:'data:image/'+mime+';base64,'+bytes.toString('base64')}:{index,data:'',error:'不是可识别的图片'};
 }));
}
