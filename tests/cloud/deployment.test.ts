import {it,expect} from 'vitest';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {cloudConfig} from '../../src/cloud/auth.js';

const base={SUPABASE_URL:'https://deployment-test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',SUPABASE_SECRET_KEY:'sb_secret_test',APP_ALLOWED_EMAILS:'owner@example.com'};

it('uses the platform URL without trusting a request hostname, and prioritizes a custom domain',()=>{
 expect(cloudConfig({...base,RENDER_EXTERNAL_URL:'https://lorenest.onrender.com'})).toMatchObject({origin:'https://lorenest.onrender.com',secure:true});
 expect(cloudConfig({...base,RENDER_EXTERNAL_URL:'https://lorenest.onrender.com',APP_ORIGIN:'https://notes.example.com'}).origin).toBe('https://notes.example.com');
 for(const url of ['http://lorenest.onrender.com','https://lorenest.onrender.com/path','https://user:pass@lorenest.onrender.com','https://lorenest.onrender.com?x=1']){
  expect(()=>cloudConfig({...base,RENDER_EXTERNAL_URL:url})).toThrow();
 }
 expect(()=>cloudConfig({...base,APP_ORIGIN:'not-a-url',RENDER_EXTERNAL_URL:'https://lorenest.onrender.com'})).toThrow();
});

it('starts a production server with platform config, serves health/static files and denies anonymous/cross-site access',async()=>{
 const portServer=createServer();portServer.listen(0,'127.0.0.1');await once(portServer,'listening');
 const port=(portServer.address() as {port:number}).port;await new Promise<void>(resolve=>portServer.close(()=>resolve()));
 const env={...process.env,...base,NODE_ENV:'production',CLOUD_DEV:'0',CLOUD_WORKER_ENABLED:'0',PORT:String(port),APP_ORIGIN:'',RENDER_EXTERNAL_URL:'https://lorenest.onrender.com',AI_PROVIDER:'disabled'};
 const child=spawn(process.execPath,['--import','tsx','scripts/serve-cloud.ts'],{cwd:process.cwd(),env,windowsHide:true,stdio:['ignore','pipe','pipe']});
 let logs='';child.stdout.on('data',data=>{logs+=data;});child.stderr.on('data',data=>{logs+=data;});
 const exited=once(child,'exit');
 const address=`http://127.0.0.1:${port}`;
 try{
  let ready=false;
  for(let i=0;i<100;i++){
   if(child.exitCode!==null)throw new Error('Production startup failed: '+logs);
   try{if((await fetch(address+'/healthz',{signal:AbortSignal.timeout(300)})).ok){ready=true;break;}}catch{}
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  expect(ready,logs).toBe(true);
  const health=await fetch(address+'/healthz');expect(await health.json()).toEqual({status:'ok'});
  expect(health.headers.get('cache-control')).toBe('no-store');
  expect((await fetch(address+'/healthz',{method:'POST'})).status).toBe(405);
  expect(await (await fetch(address+'/healthz',{method:'HEAD'})).text()).toBe('');
  for(const path of ['/login.html','/capture-settings.html','/assets/lorenest-clipper.zip'])expect((await fetch(address+path)).status,path).toBe(200);
  expect((await fetch(address+'/.env')).status).toBe(404);
  expect((await fetch(address+'/api/auth/session')).status).toBe(401);
  expect((await fetch(address+'/api/capture',{method:'POST',headers:{origin:'https://foreign.example','content-type':'application/json','x-shizhi-request':'1'},body:'{}'})).status).toBe(403);
  expect(logs).toContain('https://lorenest.onrender.com');
  expect(logs).not.toContain('sb_secret_test');
 }finally{child.kill();await exited;}
},20000);
