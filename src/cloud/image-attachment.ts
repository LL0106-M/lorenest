import {z} from 'zod';
import {identity} from '../../web/model.js';
import {CloudError} from './auth.js';
import type {CloudStore} from './store.js';
import {imageRefs} from '../import/images.js';
export async function attachImages(store:CloudStore,value:unknown){
 const p=z.object({id:z.string().min(1).max(200),images:z.array(z.string().max(350000)).min(1).max(6),analyze:z.boolean()}).strict().parse(value);
 const before=await store.item(p.id);if(!before)throw new CloudError('收藏不存在',404);
 let images:string[];try{images=imageRefs(p.images,before.url);}catch(e){throw new CloudError((e as Error).message);}
 const snapshot=await store.snapshot();
 for(const job of snapshot.jobs.filter((j:any)=>j.itemId===p.id&&['queued','running','retry'].includes(j.status)))await store.command('cancel',{id:job.id});
 const body=before.imageText&&before.body.endsWith(before.imageText)?before.body.slice(0,-before.imageText.length).trimEnd():before.body;
 const after={...before,body,images,imageCount:images.length,cover:images[0],imageReadRefs:'',imageText:'',imageReadStatus:'pending',analysisStatus:'pending',summary:'',tags:[]};
 await store.command('mutate',{changes:[{kind:'item',id:p.id,before,after,source_key:identity(after)}]});
 await store.command('retry',{id:p.id,analyze:p.analyze});
 const updated=await store.snapshot();return {itemId:p.id,duplicate:false,jobId:updated.jobs.find((j:any)=>j.itemId===p.id&&['queued','running','retry'].includes(j.status))?.id};
}
