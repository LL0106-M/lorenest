import type {SupabaseClient} from '@supabase/supabase-js';
import {createAiService,type AiService} from '../ai/service.js';
import {CloudStore} from './store.js';
import {processOne} from './worker.js';
type Options={client:SupabaseClient;intervalMs?:number;aiFactory?:()=>AiService;process?:typeof processOne;onError?:(error:unknown)=>void};
export function createDispatcher({client,intervalMs=5000,aiFactory=()=>createAiService(),process=processOne,onError=()=>{}}:Options){
 let stopped=false,started=false,timer:ReturnType<typeof setTimeout>|undefined,active:Promise<void>|null=null;
 async function run(){const {data,error}=await client.rpc('ln_due_owners',{batch_size:8});if(error)throw new Error('后台任务调度暂不可用');for(const entry of data||[]){if(stopped)break;try{await process(new CloudStore(client,entry.owner_id),aiFactory());}catch(e){onError(e);}}}
 function tick(){if(stopped)return Promise.resolve();if(active)return active;active=run().catch(onError).finally(()=>{active=null;});return active;}
 function schedule(){if(stopped)return;timer=setTimeout(()=>{void tick().finally(schedule);},intervalMs);timer.unref();}
 return {tick,start(){if(started||stopped)return;started=true;void tick().finally(schedule);},async stop(){stopped=true;if(timer)clearTimeout(timer);await active;}};
}
