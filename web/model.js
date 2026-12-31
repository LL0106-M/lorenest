import {validateFolder} from './folders.js';
import {extractShareUrls,shareTitle} from './share-links.js';
export const platformNames = {xiaohongshu:'小红书',bilibili:'哔哩哔哩',wechat:'微信公众号',web:'网页'};
export const topics = ['全部','AI 学习','产品思考','内容创作','未分类'];
export const storageKey = 'shizhi-prototype-v1';
function validUrl(value) {
  const url = new URL(value);
  if (!['https:','http:'].includes(url.protocol) || url.username || url.password) throw new Error('请使用不含账号信息的 HTTP 或 HTTPS 链接');
  return url;
}
function platformOf(host) {
  const under = domain => host === domain || host.endsWith('.'+domain);
  if(under('xiaohongshu.com') || under('xhslink.com')) return 'xiaohongshu';
  if(under('bilibili.com') || under('b23.tv')) return 'bilibili';
  if(host==='mp.weixin.qq.com') return 'wechat';
  return 'web';
}
export function createItem(input, topic='未分类') {
  if(typeof input !== 'string' || input.length>10000) throw new Error('分享内容请控制在 10,000 字以内');
  const urls=extractShareUrls(input);
  if(urls.length>1) throw new Error('一次添加一个链接，请先选择要保存的内容');
  if(!urls.length) throw new Error('请粘贴完整的 HTTP 或 HTTPS 分享链接');
  const url=validUrl(urls[0]); const platform=platformOf(url.hostname.toLowerCase().replace(/\.$/,''));
  return {id:crypto.randomUUID(),url:url.href,originalUrl:url.href,title:shareTitle(input)||platformNames[platform]+'收藏',platform,topic,body:'',note:'',demo:false,createdAt:new Date().toISOString()};
}
export function identity(item) {
  const url=validUrl(item.url);
  if(item.platform==='bilibili' && url.pathname.match(/\/video\/(BV[\w]+)/i)) return 'bili:'+url.pathname.match(/\/video\/(BV[\w]+)/i)[1];
  if(item.platform==='xiaohongshu' && url.pathname.match(/\/(?:explore|discovery\/item)\/([a-z0-9]+)/i)) return 'xhs:'+url.pathname.match(/\/(?:explore|discovery\/item)\/([a-z0-9]+)/i)[1];
  url.hash=''; return url.href;
}
export function addItem(items,item) {
  const existing=items.find(i=>identity(i)===identity(item));
  return existing ? {items,duplicate:true,id:existing.id} : {items:[item,...items],duplicate:false,id:item.id};
}
export function matchingEvidence(items,question,scope='all') {
  const query=question.trim().toLowerCase(); if(!query) return [];
  const terms=query.match(/[a-z0-9]+|[\u4e00-\u9fff]+/g)||[];
  return items.filter(i=>scope==='all'||i.id===scope).flatMap(i=>(i.body||'').split(/\n+/).filter(Boolean).map(text=>({id:i.id,title:i.title,text,score:terms.reduce((sum,t)=>sum+(text.toLowerCase().includes(t)?t.length:0),0)})))
    .filter(e=>e.score>0).sort((a,b)=>b.score-a.score).slice(0,5).map(({score,...entry})=>entry);
}
export function encodeState(state) {return JSON.stringify({version:1,items:state.items,notes:state.notes,...(state.folders?{folders:state.folders}:{})});}
export function decodeState(raw) {
  const s=JSON.parse(raw);
  if(s.version!==1 || !Array.isArray(s.items)||s.items.length>2000||!Array.isArray(s.notes)||s.notes.length>2000) throw new Error('本机数据格式无法读取');
  const ids=new Set();
  for(const i of s.items) {
    if(!i || ['id','url','title','platform','topic','body','note','createdAt'].some(k=>typeof i[k]!=='string') || typeof i.demo!=='boolean' || !(i.platform in platformNames) || ids.has(i.id) || i.body.length>100000 || i.title.length>200) throw new Error('收藏记录格式无法读取');
    validUrl(i.url); ids.add(i.id);
    for(const key of ['originalUrl','resolvedUrl'])if(i[key]!==undefined)validUrl(i[key]);
    if(i.images!==undefined){if(!Array.isArray(i.images)||i.images.length>6||i.images.some(v=>typeof v!=='string'||v.length>350000)||i.images.join('').length>900000)throw new Error('配图格式无法读取');for(const v of i.images)if(!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(v))validUrl(v);}
    if(i.cover!==undefined&&(typeof i.cover!=='string'||i.cover.length>350000))throw new Error('封面格式无法读取');
    if(i.cover&&!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(i.cover))validUrl(i.cover);
    if(i.summary!==undefined&&(typeof i.summary!=='string'||i.summary.length>2000))throw new Error('摘要格式无法读取');
    if(i.tags!==undefined&&(!Array.isArray(i.tags)||i.tags.length>6||i.tags.some(t=>typeof t!=='string'||t.length>24)))throw new Error('标签格式无法读取');
  }
  for(const n of s.notes) if(!n || ['id','title','body','createdAt'].some(k=>typeof n[k]!=='string')||n.body.length>100000) throw new Error('笔记格式无法读取');
  for(const n of s.notes){
    if(n.title.length>200||(n.topic!==undefined&&(typeof n.topic!=='string'||n.topic.length>24)))throw new Error('笔记分类格式不正确');
    if(n.summary!==undefined&&(typeof n.summary!=='string'||n.summary.length>2000))throw new Error('笔记摘要格式不正确');
    if(n.tags!==undefined&&(!Array.isArray(n.tags)||n.tags.length>6||n.tags.some(t=>typeof t!=='string'||!t.trim()||t.length>24)))throw new Error('笔记标签格式不正确');
  }
  const folders=s.folders||[];if(!Array.isArray(folders)||folders.length>200)throw new Error('文件夹格式不正确');folders.forEach(validateFolder);
  for(const r of [...s.items,...s.notes])if(r.folderId!=null&&(typeof r.folderId!=='string'||!r.folderId||r.folderId.length>200))throw new Error('文件夹编号不正确');
  return {items:s.items,notes:s.notes,...(s.folders?{folders}:{})};
}
export function exportMarkdown(item) {
  return `# ${item.title}\n\n来源：${item.url}\n分类：${item.topic}\n材料：${item.demo?'演示资料':'用户提供'}\n\n${item.body||'尚未取得正文'}\n\n## 我的想法\n\n${item.note||'暂无记录'}\n`;
}
export function demoState() {
  const make=(id,platform,title,topic,body,note)=>({id,platform,title,topic,body,note,url:'https://example.com/demo/'+id,demo:true,createdAt:'2026-12-29T08:00:00Z'});
  return {items:[
    make('demo-eval','xiaohongshu','AI 面试，如何说清一次评估？','AI 学习','这是用于体验的原创演示资料，不是平台原文。\n面试中解释 AI 评估，可以从任务目标、样本来源和评估指标三个方面展开。\n离线测试要记录失败案例；上线后还需要观察真实用户反馈。\n指标变化需要结合样本分布解释，不能只报一个总分。','下次练习：用自己做的产品讲一个评估案例。'),
    make('demo-product','bilibili','从一个小问题开始，做出第一个产品','产品思考','这是用于体验的原创演示资料，不是视频字幕。\n产品的第一版先解决一个明确问题，让用户完成一条完整的任务流程。\n记录用户在哪里停下来，比不断增加功能更有帮助。\n每次修改后回到真实使用场景，验证它是否减少了操作。',''),
    make('demo-notes','wechat','让收藏变成可以反复使用的知识','内容创作','这是用于体验的原创演示资料，不是公众号原文。\n收藏时写一句为什么保存，可以帮助日后重新理解材料。\n把阅读笔记与原文区分开，给每个观点保留来源。\n输出之前回看证据，确认引用支持自己的结论。','')
  ],notes:[]};
}

export function commitState(storage, expectedRaw, next) {
  if(storage.getItem(storageKey)!==expectedRaw) throw new Error('其他页面已更新本机数据，请先导出当前修改，再刷新页面后重试');
  const raw=encodeState(next);decodeState(raw);
  storage.setItem(storageKey,raw);return raw;
}
export function currentEvidence(entries,items) {
  return entries.filter(e=>items.some(i=>i.id===e.id && i.body.split(/\n+/).includes(e.text)));
}

export function knowledgeTopics(state){return ['全部',...new Set([...state.items,...(state.notes||[])].map(i=>i.topic?.trim()||'未分类'))].sort((a,b)=>a==='全部'?-1:b==='全部'?1:a==='未分类'?1:b==='未分类'?-1:a.localeCompare(b,'zh-CN'));}
export function knowledgeSources(state){return [...state.items,...(state.notes||[]).map(n=>({...n,id:'note:'+n.id,kind:'note',noteId:n.id,demo:false,url:'个人笔记',coverage:'original'}))];}
