import {waitUntil} from '@vercel/functions';
import {productionHandler} from '../src/cloud/handler.js';
export default {async fetch(request:Request){try{return await productionHandler(p=>waitUntil(p))(request);}catch{return Response.json({error:'部署配置尚未完成，请联系站点所有者'},{status:503,headers:{'Cache-Control':'no-store'}});}}};
