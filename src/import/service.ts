import {createHash} from 'node:crypto';
import {Readability} from '@mozilla/readability';
import {JSDOM} from 'jsdom';
import {parse,serialize,type DefaultTreeAdapterMap} from 'parse5';
// Imported styles are not article content. Strip them before JSDOM's CSS parser,
// while preserving script text needed to read serialized public note data.
const parseHTML=(html:string)=>{
 const tree=parse(html);
 function clean(node:DefaultTreeAdapterMap['node']){
  if('attrs' in node)node.attrs=node.attrs.filter(a=>a.name!=='style');
  if('childNodes' in node){node.childNodes=node.childNodes.filter(n=>!('tagName' in n&&n.tagName==='style'));node.childNodes.forEach(clean);}
  if('content' in node)clean(node.content);
 }
 clean(tree);return new JSDOM(serialize(tree)).window;
};
import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {safeFetch,type FetchResult} from '../ingestion/safe-fetch.js';
import {xhsPage} from './xiaohongshu.js';
export type Imported={url:string;title:string;body:string;cover:string;author:string;publishedAt:string;status:string;coverage:string;provenance:string;message:string;images?:string[];imageCount?:number};
export function httpUrl(value:string,base?:string){if(!value.trim())return '';try{const u=new URL(value,base);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:'';}catch{return '';}}
export function coverRef(value:string,base:string){
 if(value.startsWith('data:')){
  if(value.length>350000||!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(value))return '';
  const b=Buffer.from(value.split(',')[1]||'','base64');
  const mime=b.subarray(0,3).equals(Buffer.from([255,216,255]))?'jpeg':b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'png':b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'?'webp':/^GIF8[79]a$/.test(b.toString('ascii',0,6))?'gif':'';
  return mime&&value.startsWith('data:image/'+mime+';')?value:'';
 }
 return httpUrl(value,base);
}
function text(html:string){const {document}=parseHTML('<html><body>'+html+'</body></html>');document.querySelectorAll('script,style,iframe,object,template').forEach(n=>n.remove());return document.body.textContent?.trim()||'';}
function empty(url:string):Imported{return {url,title:new URL(url).hostname,body:'',cover:'',author:'',publishedAt:'',status:'needs_input',coverage:'link_only',provenance:'web',message:'仅保存链接，尚未取得正文'};}
export function parsePage(html:string,url:string):Imported{
 const item=empty(url);const {document}=parseHTML(html);
 const pageUrl=new URL(url);
 if(/(^|\.)(rednote|xiaohongshu)\.com$/.test(pageUrl.hostname)&&/^\/(website-login|login)(\/|$)/.test(pageUrl.pathname)){
  item.title='';item.message='小红书将访问跳转到了登录或验证页面，尚未读取到这篇笔记的正文和图片。手机可在收集页粘贴原链接并选择相册原图或截图，开启 AI 识别；电脑也可使用扩展。';return item;
 }
 const meta=(key:string)=>document.querySelector(`meta[property="${key}"],meta[name="${key}"]`)?.getAttribute('content')||'';
 item.title=(meta('og:title')||document.querySelector('title')?.textContent||document.querySelector('h1')?.textContent||item.title).trim().slice(0,200);
 item.cover=coverRef(meta('og:image')||meta('twitter:image'),url);
 item.author=meta('author').slice(0,200);item.publishedAt=meta('article:published_time').slice(0,100);
 const pageText=(document.body?.textContent||'').trim();
 const gateTitle=/^(安全验证|验证码|just a moment[.!…]*|access denied|verify you are human|sign in to continue|登录后查看|文章已删除|内容不存在)$/i.test(item.title.trim());
 const gateBody=pageText.length<300&&/^(请完成验证码|请先登录|登录后查看|verify you are human|sign in to continue)/i.test(pageText);
 if(gateTitle||gateBody){item.message='页面需要登录、验证或已不可用，请提供正文';return item;}
 const source=new URL(url);
 if(/(^|\.)(xiaohongshu|rednote)\.com$/.test(source.hostname)){
  const note=xhsPage(document as unknown as Document,url);
  if(!note){item.title='';item.cover='';item.message='小红书未返回这篇笔记的可读内容。手机可在收集页粘贴原链接并补入相册原图或截图识别；电脑也可使用扩展。';return item;}
  item.title=note.title.trim().slice(0,200);item.body=note.body.trim().slice(0,100000);item.author=note.author.slice(0,200);
  const images=[...new Set(note.images.map((v:string)=>coverRef(v,url)).filter(Boolean))];item.imageCount=images.length;item.images=images.slice(0,6);item.cover=item.images[0]||item.cover;
  item.status=item.body||item.images.length?'ready':'needs_input';item.coverage=item.body?'extracted':'images_only';item.message=item.images.length?'已取得笔记配图，图片内容尚待识别':'已取得笔记文字';return item;
 }
 if((source.hostname==='bilibili.com'||source.hostname.endsWith('.bilibili.com'))&&source.pathname.includes('/video/')){item.coverage='metadata_only';item.message='已保存视频标题与封面；页面文字不是字幕，请导入字幕或转写正文';return item;}
 document.querySelectorAll('script,style,iframe,object,template,nav,footer,header,form').forEach(n=>n.remove());
 const article=document.querySelector('#js_content,article,main,[role="main"]');
 const images=[...new Set([...article?.querySelectorAll('img')||[]].map(n=>coverRef(n.getAttribute('data-src')||n.getAttribute('src')||'',url)).filter(Boolean))];item.imageCount=images.length;item.images=images.slice(0,6);
 if(!item.cover)item.cover=coverRef(article?.querySelector('img')?.getAttribute('src')||article?.querySelector('img')?.getAttribute('data-src')||'',url);
 try{const result=new Readability(document as unknown as Document).parse();item.body=(result?.textContent||article?.textContent||'').trim();}catch{item.body=article?.textContent?.trim()||'';}
 if(item.body){const over=item.body.length>100000;item.body=item.body.slice(0,100000);item.coverage=over?'truncated':'extracted';item.status='ready';item.message=over?'正文超过 100,000 字，已截取；分析前请拆分':'已提取网页正文，请核对完整性';}
 return item;
}
const array=(v:any):any[]=>v===undefined?[]:Array.isArray(v)?v:[v];
const str=(v:any):string=>typeof v==='string'?v:typeof v==='number'?String(v):v?.['#text']?String(v['#text']):'';
export function parseFeed(xml:string,url:string){
 if(xml.length>5*1024*1024||/<!DOCTYPE|<!ENTITY/i.test(xml)||XMLValidator.validate(xml)!==true)throw new Error('订阅文件格式不正确');
 const data=new XMLParser({ignoreAttributes:false,attributeNamePrefix:'@',processEntities:true,parseTagValue:false}).parse(xml);
 const root=data.rss?.channel||data.feed;if(!root)throw new Error('这个地址没有返回 RSS 或 Atom，请填写订阅源地址');
 const entries:Imported[]=[];
 for(const e of array(root.item||root.entry).slice(0,100)){
  const links=array(e.link);const link=links.find(l=>l?.['@href']&&(!l['@rel']||l['@rel']==='alternate'));
  const href=httpUrl(link?.['@href']||str(e.link)||str(e.guid),url);if(!href)continue;
  const item=empty(href);item.title=str(e.title).slice(0,200)||item.title;
  const content=str(e['content:encoded'])||str(e.content)||str(e.description)||str(e.summary);
  item.body=text(content).slice(0,100000);item.coverage='excerpt';item.provenance='rss';item.status=item.body?'ready':'needs_input';item.message='订阅提供的内容，尚未核对原文完整性';
  const media=array(e['media:content']).find(m=>m?.['@url']);
  item.cover=coverRef(e['media:thumbnail']?.['@url']||media?.['@url']||parseHTML('<html><body>'+content+'</body></html>').document.querySelector('img')?.getAttribute('src')||'',href);
  item.author=str(e['dc:creator'])||str(e.author?.name)||str(e.author);item.publishedAt=str(e.pubDate)||str(e.published)||str(e.updated);entries.push(item);
 }
 return {title:str(root.title)||new URL(url).hostname,entries};
}
export async function importLink(url:string,fetcher:(u:string)=>Promise<FetchResult>=safeFetch){
 const normalized=httpUrl(url);if(!normalized)throw new Error('请提供有效的 HTTP 或 HTTPS 链接');
 const result=await fetcher(normalized);if(!result.ok)return {...empty(normalized),retryable:['timeout','http_error'].includes(result.reason),message:'未能读取网页（'+result.reason+'），链接已保留，可导入文件或补充正文'};
 if(!/text\/html|application\/xhtml\+xml/i.test(result.contentType))return {...empty(normalized),message:'此链接不是可解析的 HTML 文章，请使用文件导入'};
 return parsePage(result.body,result.finalUrl);
}
export async function parseFile(name:string,content:string,base='https://local.shizhi.invalid/file/'):Promise<{entries:Imported[]}>{
 if(content.length>7*1024*1024)throw new Error('文件过大，最大 5 MB');
 const supplied=httpUrl(base);const url=(!supplied||new URL(supplied).hostname==='local.shizhi.invalid')?'https://local.shizhi.invalid/file/'+createHash('sha256').update(content).digest('hex'):supplied;
 if(/\.(opml|xml)$/i.test(name)&&/<opml[\s>]/i.test(content)){
  if(/<!DOCTYPE|<!ENTITY/i.test(content))throw new Error('不支持的 OPML');
  const {document}=parseHTML(content);return {entries:[...document.querySelectorAll('outline[xmlurl]')].map(n=>({...empty(httpUrl(n.getAttribute('xmlurl')||'')||url),title:n.getAttribute('title')||n.getAttribute('text')||'订阅源',provenance:'subscription'})).filter(i=>i.url!==url)};
 }
 if(/\.(xml|rss|atom)$/i.test(name))return parseFeed(content,url);
 if(/\.json$/i.test(name)){
  const data=JSON.parse(content);if(data.format!=='shizhi-clip-v1'||!httpUrl(data.url)||typeof data.body!=='string')throw new Error('JSON 仅支持拾知剪藏文件');
  return {entries:[{...empty(data.url),title:String(data.title||'网页剪藏').slice(0,200),body:data.body.slice(0,100000),cover:coverRef(data.cover||'',data.url),status:data.body.trim()?'ready':'needs_input',coverage:'clipped',provenance:'clip',message:'由浏览器剪藏，请核对选取范围'}]};
 }
 if(/\.html?$/i.test(name)){
  const {document}=parseHTML(content);if(/NETSCAPE-Bookmark-file|<dl[\s>]/i.test(content))return {entries:[...document.querySelectorAll('a[href]')].map(a=>{const href=httpUrl(a.getAttribute('href')||'');return href?{...empty(href),title:(a.textContent||href).slice(0,200),provenance:'bookmark'}:null;}).filter((x):x is Imported=>!!x).slice(0,500)};
  const origin=httpUrl(document.querySelector('link[rel="canonical"]')?.getAttribute('href')||'')||url;
  return {entries:[{...parsePage(content,origin),provenance:'file'}]};
 }
 let body=content;
 if(/\.pdf$/i.test(name)){
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task=getDocument({data:new Uint8Array(Buffer.from(content,'base64')),useSystemFonts:true});
  let pdf;try{pdf=await task.promise;if(pdf.numPages>100)throw new Error('PDF 最多支持 100 页，请拆分');const pages=[];for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i);const t=await page.getTextContent();pages.push(t.items.map(v=>'str' in v?v.str:'').join(' '));}body=pages.join('\n\n');}finally{await task.destroy();}
  if(!body.trim())throw new Error('PDF 没有可提取的文字，扫描件需要先进行 OCR');
 }else if(!/\.(md|markdown|txt)$/i.test(name))throw new Error('支持 HTML、书签 HTML、Markdown、TXT、PDF、RSS、OPML 和拾知剪藏 JSON');
 if(body.length>100000)throw new Error('正文超过 100,000 字，请拆分文件');
 return {entries:[{...empty(url),title:name.slice(0,200),body,coverage:'file',status:body.trim()?'ready':'needs_input',provenance:'file',message:'用户导入文件'}]};
}
