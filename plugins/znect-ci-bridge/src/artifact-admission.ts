// Shared private Durable Object and artifact admission; no public/session
// transport dependency. Separate deployment namespaces retain independent quotas.
import {oauthStorageRequest} from "./oauth-do-storage";
import {ARTIFACT_TRANSFER_MAX_BYTES,ARTIFACT_TRANSFER_MAX_MS,ArtifactTransferError,type ArtifactTransferAdmission} from "./security";
const hex=/^[a-f0-9]{64}$/;
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"}});
export async function boundedQuotaJson(request:Request,max=32768):Promise<unknown>{
 const reader=request.body?.getReader();if(!reader)throw Error("missing body");
 const parts:Uint8Array[]=[];let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){await reader.cancel();throw Error("body limit");}parts.push(value);}}
 finally{reader.releaseLock();}
 const joined=new Uint8Array(n);let i=0;for(const part of parts){joined.set(part,i);i+=part.length;}return JSON.parse(new TextDecoder().decode(joined));
}

// A single private global quota object bounds admitted upstream work across
// Cloudflare locations. Fixed UTC-day windows; no credentials or user IDs stored.
export const PUBLIC_DAILY_QUOTA={setup:100,read:3000,manual:3000} as const;
export type QuotaKind=keyof typeof PUBLIC_DAILY_QUOTA;
type QuotaState={day:number;setup:number;read:number;manual?:number};
// Binary admission is deliberately independent of ordinary diagnostic quotas.
// Provisional conservative limits, subject to measured E8 cloud acceptance.
// Owner is a server-derived keyed locator, never a provider token or a user ID.
// Count attempts, reserve exact declared size before delivery, do not refund
// reservations on abort: repeated interrupted downloads cannot evade the cap.
export const PUBLIC_ARTIFACT_LIMITS=Object.freeze({
 concurrent:4,perOwnerConcurrent:1,dailyStarts:100,perOwnerDailyStarts:20,
 dailyBytes:24_000_000_000,perOwnerDailyBytes:6_000_000_000,
 leaseMs:ARTIFACT_TRANSFER_MAX_MS+60_000
});
type ArtifactCounter={starts:number;bytes:number};
type ArtifactLease={owner:string;id:string;expires:number;reserved?:number};
type ArtifactQuotaState={day:number;global:ArtifactCounter;owners:Record<string,ArtifactCounter>;leases:ArtifactLease[]};
const freshArtifactCounter=():ArtifactCounter=>({starts:0,bytes:0});
export class PublicQuotaStore {
 constructor(private state:DurableObjectState){}
 protected get dailyArtifactLimited():boolean{return true;}
 async fetch(request:Request):Promise<Response>{
  const kind=new URL(request.url).pathname.slice(1);
  if(kind==="oauth-storage-v1")return oauthStorageRequest(this.state,request,boundedQuotaJson);
  if(kind==="native-ticket-consume"&&request.method==="POST")return this.consumeNativeTicket(request);
  if(["oauth-read","oauth-mutation","oauth-consent-claim","oauth-code-claim"].includes(kind)&&request.method==="POST")return this.oauthAdmission(request,kind);
  if(["artifact-acquire","artifact-reserve","artifact-release"].includes(kind)&&request.method==="POST")return this.artifact(request,kind);
  if(request.method!=="POST"||(kind!=="setup"&&kind!=="read"&&kind!=="manual"))return json({error:"not_found"},404);
  return this.state.blockConcurrencyWhile(async()=>{
   const day=Math.floor(Date.now()/86400000),previous=await this.state.storage.get<QuotaState>("quota");
   const counter:QuotaState=previous?.day===day?previous:{day,setup:0,read:0};
   if((counter[kind]??0)>=PUBLIC_DAILY_QUOTA[kind])return new Response(null,{status:429,headers:{"retry-after":String(Math.max(1,Math.ceil(((day+1)*86400000-Date.now())/1000)))}});
   counter[kind]=(counter[kind]??0)+1;
   await this.state.storage.put("quota",counter);
   return new Response(null,{status:204});
  });
 }
 // Replay state contains only random IDs and deadlines, no credentials,
 // artifact paths or files. Bounded even if many valid tickets are issued.
 private async oauthAdmission(request:Request,kind:string):Promise<Response>{
  let id:string|undefined;
  if(kind==="oauth-consent-claim"||kind==="oauth-code-claim"){let v:unknown;try{v=await boundedQuotaJson(request,256);}catch{return json({error:"invalid"},400);}if(!record(v)||Object.keys(v).join(",")!=="id"||typeof v.id!=="string"||!hex.test(v.id))return json({error:"invalid"},400);id=v.id;}
  return this.state.blockConcurrencyWhile(async()=>{
   const now=Date.now(),day=Math.floor(now/86400000);
   if(id){
    const slot=kind==="oauth-code-claim"?"oauth-code-replay-v1":"oauth-consent-replay-v1";
    const active=(await this.state.storage.get<Array<{id:string;expires:number}>>(slot)??[]).filter(x=>x.expires>now);
    if(active.some(x=>x.id===id))return json({error:"used"},409);
    if(active.length>=128)return json({error:"limited"},429);
    active.push({id,expires:now+660000});await this.state.storage.put(slot,active);return new Response(null,{status:204});
   }
   const old=await this.state.storage.get<{day:number;read:number;mutation:number}>("oauth-admission-v1");
   const counter=old?.day===day?old:{day,read:0,mutation:0},field=kind==="oauth-read"?"read":"mutation";
   if(counter[field]>=(field==="read"?3000:48))return new Response(null,{status:429,headers:{"retry-after":String(Math.max(1,Math.ceil(((day+1)*86400000-now)/1000)))}});
   counter[field]++;await this.state.storage.put("oauth-admission-v1",counter);return new Response(null,{status:204});
  });
 }
 private async consumeNativeTicket(request:Request):Promise<Response>{
  let value:unknown;try{value=await boundedQuotaJson(request,512);}catch{return json({error:"invalid"},400);}
  if(!record(value)||Object.keys(value).sort().join(",")!=="expires,id"||typeof value.id!=="string"||!hex.test(value.id)||
   typeof value.expires!=="number"||!Number.isSafeInteger(value.expires))return json({error:"invalid"},400);
  const {id,expires}=value as {id:string;expires:number};
  return this.state.blockConcurrencyWhile(async()=>{
   const now=Date.now();if(expires<=now||expires>now+60_000)return json({error:"expired"},403);
   const previous=await this.state.storage.get<Array<{id:string;expires:number}>>("native-ticket-replay-v1")??[];
   const active=previous.filter(x=>x.expires>now);
   if(active.some(x=>x.id===id))return json({error:"used"},409);
   if(active.length>=256)return json({error:"limited"},429);
   active.push({id,expires});await this.state.storage.put("native-ticket-replay-v1",active);
   return new Response(null,{status:204});
  });
 }
 // Internal private namespace only; never route these endpoints from an HTTP
 // client. Serialized global leases avoid races across isolates/regions.
 private async artifact(request:Request,kind:string):Promise<Response>{
  let value:unknown;try{value=await boundedQuotaJson(request,1024);}catch{return json({error:"invalid"},400);}
  const reserve=kind==="artifact-reserve";
  if(!record(value)||Object.keys(value).sort().join(",")!==(reserve?"id,owner,size":"id,owner")||
    typeof value.id!=="string"||!hex.test(value.id)||typeof value.owner!=="string"||!hex.test(value.owner)||
    (reserve&&(typeof value.size!=="number"||!Number.isSafeInteger(value.size)||value.size<0||value.size>ARTIFACT_TRANSFER_MAX_BYTES)))return json({error:"invalid"},400);
  const {id,owner}=value as {id:string;owner:string};
  const limited=(retry:number)=>new Response(null,{status:429,headers:{"retry-after":String(Math.max(1,Math.ceil(retry/1000))),"cache-control":"no-store"}});
  return this.state.blockConcurrencyWhile(async()=>{
   const now=Date.now(),day=Math.floor(now/86400000),previous=await this.state.storage.get<ArtifactQuotaState>("artifact-quota-v1");
   const leases=(previous?.leases??[]).filter(l=>l.expires>now);
   const state:ArtifactQuotaState=previous?.day===day?{...previous,leases}:{day,global:freshArtifactCounter(),owners:{},leases};
   const existing=leases.find(l=>l.id===id);
   if(kind==="artifact-release"){
    if(existing&&existing.owner!==owner)return json({error:"not_found"},404);
    if(existing)state.leases=leases.filter(l=>l.id!==id);
    await this.state.storage.put("artifact-quota-v1",state);return new Response(null,{status:204});
   }
   const limits=PUBLIC_ARTIFACT_LIMITS,ownerCounter=state.owners[owner]??freshArtifactCounter();
   // Only a private deployment's server-selected class can exempt daily totals.
   // Retain prior counters and existing leases for live upgrade/rollback.
   const dailyLimited=this.dailyArtifactLimited;
   const dayRetry=(day+1)*86400000-now;
   if(kind==="artifact-acquire"){
    if(existing)return json({error:"lease_conflict"},409);
    if(dailyLimited&&(state.global.starts>=limits.dailyStarts||ownerCounter.starts>=limits.perOwnerDailyStarts||
      state.global.bytes>=limits.dailyBytes||ownerCounter.bytes>=limits.perOwnerDailyBytes))return limited(dayRetry);
    const mine=leases.filter(l=>l.owner===owner);
    if(mine.length>=limits.perOwnerConcurrent)return limited(Math.min(...mine.map(l=>l.expires))-now);
    if(leases.length>=limits.concurrent)return limited(Math.min(...leases.map(l=>l.expires))-now);
    if(dailyLimited){state.global.starts++;ownerCounter.starts++;state.owners[owner]=ownerCounter;}
    const expires=now+limits.leaseMs;state.leases.push({owner,id,expires});
    await this.state.storage.put("artifact-quota-v1",state);
    return json({expires},201);
   }
   if(!existing||existing.owner!==owner||existing.reserved!==undefined)return json({error:"lease_conflict"},409);
   const size=value.size as number;
   if(dailyLimited){
    if(size>limits.dailyBytes-state.global.bytes||size>limits.perOwnerDailyBytes-ownerCounter.bytes)return limited(dayRetry);
    state.global.bytes+=size;ownerCounter.bytes+=size;state.owners[owner]=ownerCounter;
   }
   existing.reserved=size;
   await this.state.storage.put("artifact-quota-v1",state);return new Response(null,{status:204});
  });
 }
}

// Export only from private deployment entrypoints. Public worker retains
// PublicQuotaStore's default policy. No caller-supplied role or quota switch.
export class OwnerArtifactQuotaStore extends PublicQuotaStore {
 protected override get dailyArtifactLimited():boolean{return false;}
}

export function artifactTransferRoute(request:Request):boolean{
 const path=new URL(request.url).pathname;
 return request.method==="GET"&&(path==="/api/v1/bridge"||/^\/api\/v1\/jobs\/[^/]+\/artifact-download$/.test(path));
}
export function fullLogTransferRoute(request:Request):boolean{
 const path=new URL(request.url).pathname;
 return request.method==="GET"&&(path==="/api/v1/bridge"||/^\/api\/v1\/jobs\/[^/]+\/log-export$/.test(path)||/^\/api\/v1\/runs\/[^/]+\/report-export$/.test(path));
}
// The caller must first authenticate and choose a trusted deployment secret.
export function createArtifactAdmission(namespace:DurableObjectNamespace,secret:string,providerToken:string,verify:()=>Promise<boolean>,expires?:number,keepCleanup?:(task:Promise<void>)=>void,quotaObjectName:"global-daily-v1"|"owner-artifact-quota-v1"="global-daily-v1"):ArtifactTransferAdmission{
 return async signal=>{
  const check=async()=>{try{return !signal.aborted&&(expires===undefined||expires>Date.now())&&await verify();}catch{return false;}};
  if(!await check())throw new ArtifactTransferError(401);
  const enc=new TextEncoder(),key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const mac=await crypto.subtle.sign("HMAC",key,enc.encode("znect-artifact-owner-v1:"+providerToken));
  const owner=Array.from(new Uint8Array(mac),x=>x.toString(16).padStart(2,"0")).join(""),id=random();
  const stub=namespace.get(namespace.idFromName(quotaObjectName));
  const invoke=(op:string,size?:number)=>stub.fetch("https://public-quota/artifact-"+op,{method:"POST",body:JSON.stringify({owner,id,...(size===undefined?{}:{size})})});
  const ensure=(r:Response,status:number)=>{
   if(r.status===status)return;
   if(r.status===429){const retry=r.headers.get("retry-after");throw new ArtifactTransferError(429,retry&&/^\d{1,8}$/.test(retry)?Number(retry):60);}
   throw new ArtifactTransferError(503);
  };
  let owned=false,releaseTask:Promise<void>|undefined,stop:AbortSignal|undefined;
  const release=()=>{
   if(releaseTask)return releaseTask;
   if(!owned)return Promise.resolve();
   stop?.removeEventListener("abort",onAbort);
   releaseTask=(async()=>{try{await invoke("release");}catch{/* durable lease expiry */}})();
   // Only the small lease cleanup is retained, not a long binary transfer.
   // A client disconnect may terminate the invocation before an unretained
   // Durable Object subrequest completes.
   try{keepCleanup?.(releaseTask);}catch{/* expiry remains the fail-safe */}
   return releaseTask;
  };
  const onAbort=()=>{void release();};
  try{
   const acquired=await invoke("acquire");ensure(acquired,201);owned=true;
   const v=await acquired.json<{expires:number}>();
   const remaining=Math.min(ARTIFACT_TRANSFER_MAX_MS,v.expires-Date.now(),expires===undefined?Infinity:expires-Date.now());
   if(!Number.isSafeInteger(remaining)||remaining<=0||signal.aborted)throw new ArtifactTransferError(401);
   const activeStop=AbortSignal.any([signal,AbortSignal.timeout(remaining)]);stop=activeStop;
   activeStop.addEventListener("abort",onAbort,{once:true});
   if(activeStop.aborted){void release();throw new ArtifactTransferError(401);}
   const stillAuthorized=async()=>!activeStop.aborted&&await check();
   return {signal:activeStop,check:stillAuthorized,release,reserve:async size=>{
    if(!await stillAuthorized())throw new ArtifactTransferError(401);
    ensure(await invoke("reserve",size),204);
   }};
  }catch(error){void release();throw error instanceof ArtifactTransferError?error:new ArtifactTransferError(503);}
 };
}
