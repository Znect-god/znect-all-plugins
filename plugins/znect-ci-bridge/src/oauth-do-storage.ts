// Narrow KV-compatible storage contract used by pinned OAuth Provider 1.4.0.
// No external endpoint. Dedicated object ID in the existing quota namespace.
// SQLite is authoritative; no caching, no cross-session/provider data.
import {boundedQuotaJson} from "./artifact-admission";
const MAX_RECORDS=512,MAX_BYTES=8*1024*1024,MAX_VALUE=64*1024,MAX_TTL=8*86400;
const encoder=new TextEncoder(),bytes=(s:string)=>encoder.encode(s).byteLength;
const object=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const keyOK=(x:unknown):x is string=>typeof x==="string"&&x.length>0&&bytes(x)<=512&&!/[\x00-\x1f\x7f]/.test(x);
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{"cache-control":"no-store"}});
type Row={name:string;value:string;expires:number;meta:string|null;size:number};
export async function oauthStorageRequest(state:DurableObjectState,request:Request):Promise<Response>{
 if(request.method!=="POST")return json({error:"method"},405);
 let q:unknown;try{q=await boundedQuotaJson(request,MAX_VALUE*2+4096);}catch{return json({error:"invalid"},400);}
 if(!object(q)||!["get","put","delete","list"].includes(String(q.op)))return json({error:"invalid"},400);
 if(q.op!=="list"&&!keyOK(q.key))return json({error:"invalid"},400);
 try{return await state.blockConcurrencyWhile(async()=>{
  const sql=state.storage.sql,now=Math.floor(Date.now()/1000);
  sql.exec("CREATE TABLE IF NOT EXISTS oauth_records(name TEXT PRIMARY KEY,value TEXT NOT NULL,expires INTEGER NOT NULL,meta TEXT,size INTEGER NOT NULL)");
  if(q.op==="get"){
   const rows=sql.exec<Row>("SELECT name,value,expires,meta,size FROM oauth_records WHERE name=? AND expires>?",q.key as string,now).toArray();
   return json({value:rows[0]?.value??null});
  }
  if(q.op==="delete"){sql.exec("DELETE FROM oauth_records WHERE name=?",q.key as string);return json({ok:true});}
  if(q.op==="list"){
   const prefix=q.prefix??"",cursor=q.cursor??"",limit=q.limit??1000;
   if(typeof prefix!=="string"||prefix!==""&&!keyOK(prefix)||typeof cursor!=="string"||cursor!==""&&!keyOK(cursor)||typeof limit!=="number"||!Number.isInteger(limit)||limit<1||limit>1000)return json({error:"invalid"},400);
   const rows=sql.exec<Pick<Row,"name"|"expires"|"meta">>("SELECT name,expires,meta FROM oauth_records WHERE expires>? AND substr(name,1,?)=? AND name>? ORDER BY name LIMIT ?",now,prefix.length,prefix,cursor,limit+1).toArray(),page=rows.slice(0,limit);
   return json({keys:page.map(r=>({name:r.name,expiration:r.expires,...(r.meta===null?{}:{metadata:JSON.parse(r.meta)})})),list_complete:rows.length<=limit,...(rows.length>limit?{cursor:page[page.length-1].name}:{})});
  }
  if(typeof q.value!=="string"||bytes(q.value)>MAX_VALUE||!object(q.options))return json({error:"invalid"},400);
  const options=q.options;
  if(Object.keys(options).some(k=>!["expiration","expirationTtl","metadata"].includes(k))||options.expiration!==undefined&&options.expirationTtl!==undefined)return json({error:"invalid"},400);
  // Pinned provider can write nonexpiring cached/client records. This staging
  // profile bounds them too; registration is disabled and grants expire <=7d.
  const exp=options.expiration??(typeof options.expirationTtl==="number"?now+options.expirationTtl:now+MAX_TTL);
  if(typeof exp!=="number"||!Number.isSafeInteger(exp)||exp<=now||exp>now+MAX_TTL)return json({error:"invalid"},400);
  const meta=options.metadata===undefined?null:JSON.stringify(options.metadata);
  if(meta!==null&&(typeof meta!=="string"||bytes(meta)>1024))return json({error:"invalid"},400);
  const size=bytes(q.key as string)+bytes(q.value)+(meta===null?0:bytes(meta));
  sql.exec("DELETE FROM oauth_records WHERE expires<=?",now);
  const usage=sql.exec<{count:number;total:number}>("SELECT count(*) AS count,coalesce(sum(size),0) AS total FROM oauth_records WHERE name<>?",q.key as string).one();
  if(usage.count>=MAX_RECORDS||usage.total+size>MAX_BYTES)return json({error:"storage_limit"},429);
  sql.exec("INSERT INTO oauth_records(name,value,expires,meta,size) VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value,expires=excluded.expires,meta=excluded.meta,size=excluded.size",q.key as string,q.value,exp,meta,size);
  return json({ok:true});
 });}catch{return json({error:"storage_unavailable"},503);}
}
// The library only uses these four methods in the configured CIMD/PKCE profile.
// Unsupported overloads fail closed; this is not a general KV emulation API.
export function oauthDOStorage(namespace:DurableObjectNamespace):KVNamespace{
 const stub=namespace.get(namespace.idFromName("public-oauth-storage-v1"));
 const invoke=async(q:Record<string,unknown>)=>{
  const r=await stub.fetch("https://public-quota/oauth-storage-v1",{method:"POST",body:JSON.stringify(q)});
  if(!r.ok){await r.body?.cancel();throw Error("OAuth storage unavailable");}
  return await r.json() as {value?:string|null;keys?:unknown[];list_complete?:boolean;cursor?:string;ok?:boolean};
 };
 const adapter={
  async get(key:string,options?:string|{type?:string;cacheTtl?:number}){const type=typeof options==="string"?options:options?.type??"text";if(!["text","json"].includes(type))throw Error("Unsupported OAuth storage type");const r=await invoke({op:"get",key});if(r.value===null)return null;if(typeof r.value!=="string")throw Error("Invalid OAuth storage response");return type==="json"?JSON.parse(r.value):r.value;},
  async put(key:string,value:string,options:KVNamespacePutOptions={}){if(typeof value!=="string")throw Error("Unsupported OAuth storage value");await invoke({op:"put",key,value,options});},
  async delete(key:string){await invoke({op:"delete",key});},
  async list(options:KVNamespaceListOptions={}){return invoke({op:"list",...options});}
 };
 return adapter as unknown as KVNamespace;
}
