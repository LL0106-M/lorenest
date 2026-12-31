export function extractShareUrls(input){
 const text=input.replace(/\\([_&?=()[\]])/g,'$1').replace(/&amp;/g,'&');
 const urls=[];
 for(let value of text.match(/https?:\/\/[^\s<>"'\[\]，。！？；、“”]+/giu)||[]){
  value=value.replace(/[.,!?;:，。！？；：、）】》\\]+$/u,'');
  while(value.endsWith(')')&&(value.match(/\)/g)||[]).length>(value.match(/\(/g)||[]).length)value=value.slice(0,-1);
  let url;try{url=new URL(value);}catch{continue;}
  if(url.username||url.password)throw new Error('请使用不含账号信息的链接');
  if(!urls.includes(url.href))urls.push(url.href);
 }
 return urls;
}
export function shareTitle(input){const match=input.match(/【([^\n【】]{1,300})】/u);return match?match[1].split(/\s+-\s+|\s*\|\s*/)[0].trim().slice(0,200):'';}
