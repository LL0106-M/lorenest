import {KnowledgeStore} from '../library/store.js';
import {ImportQueue,queueDependencies,type QueueDeps} from '../library/queue.js';
import {handleLibrary} from '../library/routes.js';
import { createServer } from 'node:http';
import {createAiService,type AiService} from '../ai/service.js';
import {handleImport} from '../import/routes.js';
import {handleAi} from '../ai/routes.js';
import { readFile } from 'node:fs/promises';
import {CaptureService} from '../capture/service.js';
import {handleCapture} from '../capture/routes.js';
const assets: Record<string,{file:string;type:string}> = {
  '/assets/lorenest-reading.webp':{file:'assets/lorenest-reading.webp',type:'image/webp'},
  '/bookshop.css':{file:'bookshop.css',type:'text/css'},
  '/login.html':{file:'login.html',type:'text/html; charset=utf-8'},
  '/login.js':{file:'login.js',type:'text/javascript'},
  '/assets/lorenest-logo-white.webp':{file:'assets/lorenest-logo-white.webp',type:'image/webp'},
  '/assets/lorenest-bookshop.webp':{file:'assets/lorenest-bookshop.webp',type:'image/webp'},
  '/assets/eye.svg':{file:'assets/eye.svg',type:'image/svg+xml'},
  '/capture':{file:'capture.html',type:'text/html'},
  '/capture.html':{file:'capture.html',type:'text/html'},
  '/capture.css':{file:'capture.css',type:'text/css'},
  '/capture.js':{file:'capture.js',type:'text/javascript'},
  '/capture-api.js':{file:'capture-api.js',type:'text/javascript'},
  '/capture-settings.html':{file:'capture-settings.html',type:'text/html'},
  '/capture-settings.js':{file:'capture-settings.js',type:'text/javascript'},
  '/manifest.webmanifest':{file:'manifest.webmanifest',type:'application/manifest+json'},
  '/sw.js':{file:'sw.js',type:'text/javascript'},
  '/design-review.html':{file:'design-review.html',type:'text/html'},
  '/design-review.css':{file:'design-review.css',type:'text/css'},
  '/assets/design-reference.png':{file:'assets/design-reference.png',type:'image/png'},
  '/':{file:'index.html',type:'text/html'},
  '/index.html':{file:'index.html',type:'text/html'},
  '/ai-ui.js':{file:'ai-ui.js',type:'text/javascript'},
  '/library-client.js':{file:'library-client.js',type:'text/javascript'},
  '/imports.js':{file:'imports.js',type:'text/javascript'},
  '/imports.css':{file:'imports.css',type:'text/css'},
  '/folders.js':{file:'folders.js',type:'text/javascript'},
  '/assets/lorenest-clipper.zip':{file:'assets/lorenest-clipper.zip',type:'application/zip'},
  '/folder-review.js':{file:'folder-review.js',type:'text/javascript'},
  '/notes.js':{file:'notes.js',type:'text/javascript'},
  '/motion.js':{file:'motion.js',type:'text/javascript'},
  '/app.js':{file:'app.js',type:'text/javascript'},
  '/share-links.js':{file:'share-links.js',type:'text/javascript'},
  '/image-input.js':{file:'image-input.js',type:'text/javascript'},
  '/model.js':{file:'model.js',type:'text/javascript'},
  '/assets/forest-leaves.jpg':{file:'assets/forest-leaves.jpg',type:'image/jpeg'},
  '/assets/tray.svg':{file:'assets/tray.svg',type:'image/svg+xml'},
  '/assets/books.svg':{file:'assets/books.svg',type:'image/svg+xml'},
  '/assets/chat-circle.svg':{file:'assets/chat-circle.svg',type:'image/svg+xml'},
  '/assets/note-pencil.svg':{file:'assets/note-pencil.svg',type:'image/svg+xml'},
  '/assets/plus.svg':{file:'assets/plus.svg',type:'image/svg+xml'},
  '/assets/magnifying-glass.svg':{file:'assets/magnifying-glass.svg',type:'image/svg+xml'},
  '/assets/arrow-up-right.svg':{file:'assets/arrow-up-right.svg',type:'image/svg+xml'},
  '/assets/arrow-up.svg':{file:'assets/arrow-up.svg',type:'image/svg+xml'},
  '/assets/x.svg':{file:'assets/x.svg',type:'image/svg+xml'},
  '/assets/sliders-horizontal.svg':{file:'assets/sliders-horizontal.svg',type:'image/svg+xml'},
  '/assets/sparkle.svg':{file:'assets/sparkle.svg',type:'image/svg+xml'},
  '/assets/bookmark-simple.svg':{file:'assets/bookmark-simple.svg',type:'image/svg+xml'},
  '/narrative.css':{file:'narrative.css',type:'text/css'},
  '/assets/ink-window.png':{file:'assets/ink-window.png',type:'image/png'},
  '/assets/reading-atlas.png':{file:'assets/reading-atlas.png',type:'image/png'},
  '/styles.css':{file:'styles.css',type:'text/css'},
};
export function resolveAsset(path:string){return Object.hasOwn(assets,path)?assets[path]!:null;}
export function createPrototypeServer(ai:AiService=createAiService(),store=new KnowledgeStore(':memory:'),deps:QueueDeps=queueDependencies(ai)){const queue=new ImportQueue(store,deps);const server=createServer(async(req,res)=>{
  if(!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host||'')){res.writeHead(403);res.end('Forbidden');return;}
  if(req.url?.startsWith('/api/capture')){await handleCapture(req,res,new CaptureService(store));return;}
  if(req.headers.authorization){res.writeHead(403,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'收集凭证不能访问知识库或模型管理'}));return;}
  if(req.url?.startsWith('/api/library/')){await handleLibrary(req,res,store);return;}
  if(req.url?.startsWith('/api/import/')){await handleImport(req,res);return;}
  if(req.url?.startsWith('/api/')){await handleAi(req,res,ai,store);return;}
  if(!['GET','HEAD'].includes(req.method||'')){res.writeHead(405);res.end();return;}
  const asset=resolveAsset((req.url||'/').split('?')[0]!);
  if(!asset){res.writeHead(404);res.end('Not found');return;}
  try{const data=await readFile(new URL('../../web/'+asset.file,import.meta.url));res.writeHead(200,{
    'Content-Type':asset.type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'",
    'Referrer-Policy':'no-referrer',
  });res.end(req.method==='HEAD'?undefined:data);}catch{res.writeHead(500);res.end('Unable to load preview');}
});server.on('listening',()=>queue.start());server.on('close',()=>{queue.stop();store.close();});return server;}
