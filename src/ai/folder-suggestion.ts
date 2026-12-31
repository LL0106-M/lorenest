import {z} from 'zod';
import {folderPath} from '../../web/folders.js';
import {AiError,type AiService} from './service.js';
const request=z.object({kind:z.enum(['item','note']),id:z.string().min(1).max(200)}).strict();
type Snapshot={items:any[];notes?:any[];folders?:any[]};
export async function suggestOwnedFolder(payload:unknown,snapshot:()=>Promise<Snapshot>,generate:AiService['suggestFolder']){
 const parsed=request.safeParse(payload);if(!parsed.success)throw new AiError('归档请求格式不正确');const {kind,id}=parsed.data;
 const state=await snapshot(),field=kind==='item'?'items':'notes',record=state[field]?.find(r=>r.id===id);
 if(!record)throw new AiError('资料不存在',404);
 if(record.folderId)throw new AiError('这份资料已有目录，保留你的归档；可在编辑器中手动移动。',409);
 if(!record.body?.trim()||record.coverage==='metadata_only')throw new AiError('请先补充正文或字幕，不能只凭链接归档。');
 if(record.body.length>20000)throw new AiError('正文超过 20,000 字，请拆分后归档。',413);
 const paths=(s:Snapshot)=>(s.folders||[]).map(f=>({id:f.id,path:folderPath(s.folders||[],f.id)})).sort((a,b)=>a.id.localeCompare(b.id));
 const folders=paths(state);if(!folders.length)throw new AiError('请先在知识库创建文件夹，再让 AI 推荐归档位置。');
 const result=await generate({title:record.title,body:record.body,folders});
 const fresh=await snapshot();if(JSON.stringify(fresh[field]?.find(r=>r.id===id))!==JSON.stringify(record)||JSON.stringify(paths(fresh))!==JSON.stringify(folders))throw new AiError('资料或目录已变化，请重新生成建议。',409);
 return result;
}
