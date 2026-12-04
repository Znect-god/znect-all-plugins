// Public sessions remain isolated; optional owner-hosted legacy backend authenticates its own keys.
import {seal,unseal,validateSetup,verifyProjects,VerificationError} from "./managed-setup";
import {parseProjectRegistry} from "./registry";
import {safeEqual,ARTIFACT_TRANSFER_MAX_BYTES,ARTIFACT_TRANSFER_MAX_MS,ArtifactTransferError,type ArtifactTransferAdmission} from "./security";
import {directCredential,isDirectCredential,directRegistry,DirectProviderError} from "./public-direct";
import {discoveryInput,discoverCatalog,DiscoveryError} from "./project-discovery";
type Config=ReturnType<typeof validateSetup>&{PUBLIC_MANUAL_WEB_ALIAS?:string;PUBLIC_MANUAL_MCP_ALIAS?:string;DIRECT_CATALOG_COMPLETE?:boolean};
type Limiter={limit(options:{key:string}):Promise<{success:boolean}>};
export interface PublicSessionEnv {
 PUBLIC_SESSION_STORE:DurableObjectNamespace;
 PUBLIC_QUOTA_STORE:DurableObjectNamespace;
 PUBLIC_SESSION_KEY:string;
 PUBLIC_ADMISSION_LIMITER:Limiter;
 PUBLIC_ARTIFACT_DOWNLOADS?:string;
 // Only the owner-hosted candidate has this service binding. No secrets copied.
 LEGACY_BRIDGE?:{fetch(request:Request):Promise<Response>};
}
const hex=/^[a-f0-9]{64}$/,tokenPattern=/^([a-f0-9]{64})\.([a-f0-9]{64})$/;
const SHORT=60*60*1000,LONG=7*24*60*60*1000;
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"}});
// Return only normalized verification metadata, never raw provider messages or credentials.
function verificationFailure(error:unknown):Response{
 if(!(error instanceof VerificationError))return json({error:"circleci_access_not_verified"},422);
 const response=json({error:error.code,project_number:error.projectNumber,stage:error.stage,upstream_status:error.httpStatus},error.httpStatus===429?429:422);
 if(error.httpStatus===429&&error.retryAfterSeconds!==null&&Number.isSafeInteger(error.retryAfterSeconds)&&error.retryAfterSeconds>=0)response.headers.set("retry-after",String(error.retryAfterSeconds));
 return response;
}
// Authenticate the capability before creating a Durable Object lookup. An attacker
// cannot manufacture arbitrary valid object locators without the deployment key.
async function capability(env:PublicSessionEnv,id:string,mode:"web"|"mcp"){
 const enc=new TextEncoder(),key=await crypto.subtle.importKey("raw",enc.encode(env.PUBLIC_SESSION_KEY),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const mac=await crypto.subtle.sign("HMAC",key,enc.encode("znect-public-cap-v1:"+mode+":"+id));
 return id+"."+Array.from(new Uint8Array(mac),x=>x.toString(16).padStart(2,"0")).join("");
}
// Legacy setup generated 32 random bytes, encoded as 64 lowercase hex characters.
// A keyed, domain-separated locator prevents disclosure of the original key.
async function manualAlias(env:PublicSessionEnv,token:string,mode:"web"|"mcp"|"shared"){
 const enc=new TextEncoder(),k=await crypto.subtle.importKey("raw",enc.encode(env.PUBLIC_SESSION_KEY),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const mac=await crypto.subtle.sign("HMAC",k,enc.encode("znect-public-manual-v1:"+mode+":"+token));
 return "manual:"+mode+":"+Array.from(new Uint8Array(mac),x=>x.toString(16).padStart(2,"0")).join("");
}
// New registrations share one atomic object across both modes. Keep the legacy
// mode-specific locator readable for existing connections; do not copy credentials.
const denied=()=>json({error:"session_invalid_or_expired"},401);
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
type Stored={expires:number;envelope:Awaited<ReturnType<typeof seal>>};
type SavedConnection={envelope:Awaited<ReturnType<typeof seal>>};
async function body(request:Request,max=32768):Promise<unknown>{
 const reader=request.body?.getReader();if(!reader)throw Error("missing body");
 const parts:Uint8Array[]=[];let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){await reader.cancel();throw Error("body limit");}parts.push(value);}}
 finally{reader.releaseLock();}
 const joined=new Uint8Array(n);let i=0;for(const part of parts){joined.set(part,i);i+=part.length;}return JSON.parse(new TextDecoder().decode(joined));
}
// A single private global quota object bounds admitted upstream work across
// Cloudflare locations. Fixed UTC-day windows; no credentials or user IDs stored.
export const PUBLIC_DAILY_QUOTA={setup:100,read:3000,manual:3000} as const;
type QuotaKind=keyof typeof PUBLIC_DAILY_QUOTA;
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
 async fetch(request:Request):Promise<Response>{
  const kind=new URL(request.url).pathname.slice(1);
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
 // Internal private namespace only; never route these endpoints from an HTTP
 // client. Serialized global leases avoid races across isolates/regions.
 private async artifact(request:Request,kind:string):Promise<Response>{
  let value:unknown;try{value=await body(request,1024);}catch{return json({error:"invalid"},400);}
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
   const dayRetry=(day+1)*86400000-now;
   if(kind==="artifact-acquire"){
    if(existing)return json({error:"lease_conflict"},409);
    if(state.global.starts>=limits.dailyStarts||ownerCounter.starts>=limits.perOwnerDailyStarts||
      state.global.bytes>=limits.dailyBytes||ownerCounter.bytes>=limits.perOwnerDailyBytes)return limited(dayRetry);
    const mine=leases.filter(l=>l.owner===owner);
    if(mine.length>=limits.perOwnerConcurrent)return limited(Math.min(...mine.map(l=>l.expires))-now);
    if(leases.length>=limits.concurrent)return limited(Math.min(...leases.map(l=>l.expires))-now);
    state.global.starts++;ownerCounter.starts++;state.owners[owner]=ownerCounter;
    const expires=now+limits.leaseMs;state.leases.push({owner,id,expires});
    await this.state.storage.put("artifact-quota-v1",state);
    return json({expires},201);
   }
   if(!existing||existing.owner!==owner||existing.reserved!==undefined)return json({error:"lease_conflict"},409);
   const size=value.size as number;
   if(size>limits.dailyBytes-state.global.bytes||size>limits.perOwnerDailyBytes-ownerCounter.bytes)return limited(dayRetry);
   state.global.bytes+=size;ownerCounter.bytes+=size;state.owners[owner]=ownerCounter;existing.reserved=size;
   await this.state.storage.put("artifact-quota-v1",state);return new Response(null,{status:204});
  });
 }
}
async function quota(env:PublicSessionEnv,kind:QuotaKind):Promise<Response|null>{
 const ns=env.PUBLIC_QUOTA_STORE,stub=ns.get(ns.idFromName("global-daily-v1"));
 const r=await stub.fetch("https://public-quota/"+kind,{method:"POST"});
 if(r.status===204)return null;
 if(r.status===429)return new Response(JSON.stringify({error:"public_daily_quota_exhausted"}),{status:429,headers:{"content-type":"application/json","cache-control":"no-store","retry-after":r.headers.get("retry-after")||"60"}});
 return json({error:"public_quota_unavailable"},503);
}
// Only the private namespace binding can call these methods. One object per
// server-generated session ID; no global catalog or public listing.
export class PublicSessionStore {
 constructor(private state:DurableObjectState){}
 private async clear(){await this.state.storage.deleteAlarm();await this.state.storage.deleteAll();}
 async alarm(){await this.state.blockConcurrencyWhile(async()=>{if(await this.state.storage.get("connection")){await this.state.storage.deleteAlarm();return;}const saved=await this.state.storage.get<Stored>("session")||await this.state.storage.get<{expires:number}>("alias");if(saved&&saved.expires>Date.now()){await this.state.storage.setAlarm(saved.expires);return;}await this.clear();});}
 async fetch(request:Request):Promise<Response>{
  const path=new URL(request.url).pathname;
  // Persistent one-mode connections are separate from expiring session records.
  if(path==="/connection"){
   if(!["GET","POST","DELETE"].includes(request.method))return json({error:"not_found"},404);
   let value:unknown;if(request.method==="POST"){try{value=await body(request,100000);}catch{return json({error:"invalid"},400);}if(!record(value)||!record(value.envelope)||typeof value.envelope.iv!=="string"||typeof value.envelope.data!=="string")return json({error:"invalid"},400);}
   if(request.method==="DELETE"){try{value=await body(request,1024);}catch{return json({error:"invalid"},400);}if(!record(value)||typeof value.expectedIv!=="string"||!value.expectedIv||value.expectedIv.length>256)return json({error:"invalid"},400);}
   return this.state.blockConcurrencyWhile(async()=>{
    const saved=await this.state.storage.get<SavedConnection>("connection");
    if(request.method==="GET")return saved?json(saved):denied();
    if(request.method==="DELETE"){if(!saved)return denied();if(saved.envelope.iv!==(value as {expectedIv:string}).expectedIv)return json({error:"connection_changed"},409);await this.clear();return new Response(null,{status:204});}
    const alias=await this.state.storage.get<{id:string;expires:number}>("alias");
    if(saved||(alias&&alias.expires>Date.now()&&(!record(value)||value.sourceId!==alias.id)))return json({error:"exists"},409);
    await this.state.storage.deleteAlarm();await this.state.storage.delete("alias");
    await this.state.storage.put("connection",{envelope:(value as SavedConnection).envelope});return json({created:true},201);
   });
  }
  if(path==="/alias"){
   if(!["GET","POST","DELETE"].includes(request.method))return json({error:"not_found"},404);
   let value:unknown; if(request.method!=="GET"){try{value=await body(request,1024);}catch{return json({error:"invalid"},400);}if(!record(value)||typeof value.id!=="string"||!hex.test(value.id))return json({error:"invalid"},400);}
   return this.state.blockConcurrencyWhile(async()=>{
    const old=await this.state.storage.get<{id:string;expires:number}>("alias");
    const active=old&&old.expires>Date.now()?old:null;
    if(request.method==="GET")return active?json(active):denied();
    const v=value as {id:string;expires?:number};
    if(request.method==="DELETE"){if(active?.id!==v.id)return denied();await this.clear();return new Response(null,{status:204});}
    if(!Number.isSafeInteger(v.expires)||v.expires!<=Date.now()||v.expires!>Date.now()+LONG)return json({error:"invalid"},400);
    if(active||await this.state.storage.get("connection"))return json({error:"exists"},409);
    await this.state.storage.setAlarm(v.expires!);await this.state.storage.put("alias",{id:v.id,expires:v.expires});return json({created:true},201);
   });
  }
  if(path!=="/session")return json({error:"not_found"},404);
  if(request.method==="POST"){
   let value:unknown;try{value=await body(request,100000);}catch{return json({error:"invalid"},400);}
   if(!record(value)||!Number.isSafeInteger(value.expires)||Number(value.expires)<=Date.now()||Number(value.expires)>Date.now()+LONG||!record(value.envelope)||typeof value.envelope.iv!=="string"||typeof value.envelope.data!=="string")return json({error:"invalid"},400);
   return this.state.blockConcurrencyWhile(async()=>{
    if(await this.state.storage.get("session"))return json({error:"exists"},409);
    await this.state.storage.setAlarm(Number(value.expires));
    await this.state.storage.put("session",value);
    return json({created:true},201);
   });
  }
  if(request.method==="GET"||request.method==="DELETE"){
   return this.state.blockConcurrencyWhile(async()=>{
    const saved=await this.state.storage.get<Stored>("session");
    if(!saved||saved.expires<=Date.now()){if(saved)await this.clear();return denied();}
    if(request.method==="DELETE"){await this.clear();return new Response(null,{status:204});}
    return json(saved);
   });
  }
  return json({error:"not_found"},404);
 }
}
function stub(env:PublicSessionEnv,id:string){return env.PUBLIC_SESSION_STORE.get(env.PUBLIC_SESSION_STORE.idFromName(id));}
function key(env:PublicSessionEnv,id:string){return env.PUBLIC_SESSION_KEY+":"+id;}
async function existingManual(env:PublicSessionEnv,alias:string){
 const object=stub(env,alias),connection=await object.fetch("https://public-session/connection");
 if(connection.ok)return {object,connection,pointer:null};
 if(connection.status!==401&&connection.status!==404)throw Error("session_store_unavailable");
 const found=await object.fetch("https://public-session/alias");
 if(found.ok)return {object,connection,pointer:await found.json<{id:string;expires:number}>()};
 if(found.status!==401&&found.status!==404)throw Error("session_store_unavailable");
 return {object,connection,pointer:null};
}
async function registrationAlias(env:PublicSessionEnv,token:string,mode:"web"|"mcp",source?:{id:string;config:Config}){
 const shared=await manualAlias(env,token,"shared");
 const own=await manualAlias(env,token,mode),opposite=await manualAlias(env,token,mode==="web"?"mcp":"web");
 const other=await existingManual(env,opposite);
 if(other.connection.ok||other.pointer)return null;
 const old=await existingManual(env,own);
 const otherExpected=source?.config[mode==="web"?"PUBLIC_MANUAL_MCP_ALIAS":"PUBLIC_MANUAL_WEB_ALIAS"];
 if(otherExpected===shared||otherExpected===own)return null;
 if(old.connection.ok)return null;
 // Never create a new legacy record, including promotion of an old pointer.
 // Otherwise deletion of that pointer could race a shared-key registration.
 if(old.pointer)return null;
 return shared;
}
function secureOrigin(request:Request,url:URL){return url.protocol==="https:"&&request.headers.get("origin")===url.origin&&(!request.headers.has("sec-fetch-site")||request.headers.get("sec-fetch-site")==="same-origin");}
type Dispatch=(request:Request,config:Config,artifactAdmission?:ArtifactTransferAdmission)=>Promise<Response>;
// Optional and disabled by default. Only verified session/config reaches this
// closure. HMAC by actual provider credential prevents one PAT from multiplying
// bandwidth via additional local sessions, without storing a PAT or raw hash.
function artifactAdmissionFor(request:Request,env:PublicSessionEnv,config:Config,verify:()=>Promise<boolean>,expires?:number):ArtifactTransferAdmission|undefined{
 const path=new URL(request.url).pathname;
 if(env.PUBLIC_ARTIFACT_DOWNLOADS!=="true"||request.method!=="GET"||
   !(path==="/api/v1/bridge"||/^\/api\/v1\/jobs\/[^/]+\/artifact-download$/.test(path)))return undefined;
 return async signal=>{
  const check=async()=>{try{return !signal.aborted&&(expires===undefined||expires>Date.now())&&await verify();}catch{return false;}};
  if(!await check())throw new ArtifactTransferError(401);
  const enc=new TextEncoder(),key=await crypto.subtle.importKey("raw",enc.encode(env.PUBLIC_SESSION_KEY),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const mac=await crypto.subtle.sign("HMAC",key,enc.encode("znect-artifact-owner-v1:"+config.CIRCLECI_TOKEN));
  const owner=Array.from(new Uint8Array(mac),x=>x.toString(16).padStart(2,"0")).join(""),id=random();
  const ns=env.PUBLIC_QUOTA_STORE,stub=ns.get(ns.idFromName("global-daily-v1"));
  const invoke=(op:string,size?:number)=>stub.fetch("https://public-quota/artifact-"+op,{method:"POST",body:JSON.stringify({owner,id,...(size===undefined?{}:{size})})});
  const ensure=(r:Response,status:number)=>{
   if(r.status===status)return;
   if(r.status===429){const retry=r.headers.get("retry-after");throw new ArtifactTransferError(429,retry&&/^\d{1,8}$/.test(retry)?Number(retry):60);}
   throw new ArtifactTransferError(503);
  };
  let released=false,owned=false;
  const release=async()=>{if(released||!owned)return;released=true;try{await invoke("release");}catch{/* lease expiry */}};
  try{
   const acquired=await invoke("acquire");ensure(acquired,201);owned=true;
   const v=await acquired.json<{expires:number}>();
   const remaining=Math.min(ARTIFACT_TRANSFER_MAX_MS,v.expires-Date.now(),expires===undefined?Infinity:expires-Date.now());
   if(!Number.isSafeInteger(remaining)||remaining<=0||signal.aborted)throw new ArtifactTransferError(401);
   const stop=AbortSignal.any([signal,AbortSignal.timeout(remaining)]);
   const stillAuthorized=async()=>!stop.aborted&&await check();
   return {signal:stop,check:stillAuthorized,release,reserve:async size=>{
    if(!await stillAuthorized())throw new ArtifactTransferError(401);
    ensure(await invoke("reserve",size),204);
   }};
  }catch(error){void release();throw error instanceof ArtifactTransferError?error:new ArtifactTransferError(503);}
 };
}
// No cookies, URL credentials, setup-admin routes, OAuth or event-store fallback.
// Explicitly scoped delegation: the original bridge, not CircleCI, validates
// an unregistered raw Web/MCP key. Never send a provider PAT or a session key.
export async function legacyRead(request:Request,env:PublicSessionEnv,mode:"web"|"mcp",supplied:string):Promise<Response>{
 const invalid=()=>json({error:"bridge_key_not_registered_or_expired"},401);
 if(!env.LEGACY_BRIDGE||!hex.test(supplied)||supplied===env.PUBLIC_SESSION_KEY)return invalid();
 const source=new URL(request.url);
 const webPath=/^\/api\/v1\/(?:projects|status|report|runs|events|event-correlations|(?:runs|diagnostics)\/[a-f0-9-]{36}|jobs\/[a-f0-9-]{36}(?:\/(?:details|logs|tests|artifacts|artifact))?)$/i;
 if(mode==="web"&&(request.method!=="GET"||!webPath.test(source.pathname)))return invalid();
 if(mode==="mcp"&&(!["/mcp","/browser/mcp"].includes(source.pathname)||!["GET","POST","DELETE"].includes(request.method)||source.search))return invalid();
 const blocked=await quota(env,"read");if(blocked)return blocked;
 const target=new URL("https://legacy-bridge.internal");
 target.pathname=mode==="mcp"?"/mcp":source.pathname;
 target.search=source.search;
 const headers=new Headers({Authorization:"Bearer "+supplied});
 for(const name of ["accept","content-type","mcp-protocol-version","mcp-session-id","mcp-method","mcp-name","last-event-id"]){const v=request.headers.get(name);if(v)headers.set(name,v);}
 // No cookies, Access assertions, forwarded identity, arbitrary destinations or redirects.
 try{
  const result=await env.LEGACY_BRIDGE.fetch(new Request(new Request(target,request),{headers,redirect:"manual"}));
  if(result.status===401){await result.body?.cancel().catch(()=>{});return invalid();}
  if(result.status===429){const retry=result.headers.get("retry-after");await result.body?.cancel().catch(()=>{});const response=json({error:"rate_limited"},429);if(retry&&/^\d{1,8}$/.test(retry))response.headers.set("retry-after",retry);return response;}
  const type=result.headers.get("content-type")||"";
  // Trust only the fixed authenticated service binding's typed marker.
  // Never relay an arbitrary upstream error body, cookie or header.
  const upstream=result.headers.get("x-znect-upstream-http");
  if(mode==="web"&&result.status===502&&type.includes("application/json")&&upstream&&/^5\d\d$/.test(upstream)){
   await result.body?.cancel().catch(()=>{});
   return json({error:"circleci_upstream_error",provider_error:"circleci_upstream_error",upstream_http:Number(upstream),retryable:true},503);
  }
  if(result.status>=300&&result.status<400||result.status>=500||!([204,202].includes(result.status)||type.includes("application/json")||mode==="mcp"&&type.includes("text/event-stream"))){await result.body?.cancel().catch(()=>{});return json({error:"legacy_bridge_unavailable"},503);}
  const safe=new Headers({"cache-control":"no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"});
  for(const name of ["content-type","mcp-session-id","mcp-protocol-version"]){const v=result.headers.get(name);if(v)safe.set(name,v);}
  return new Response(result.body,{status:result.status,headers:safe});
 }catch{return json({error:"legacy_bridge_unavailable"},503);}
}

// Only the exact authenticated session config reaches an existing read-only handler.
export async function publicSessionFetch(request:Request,env:PublicSessionEnv,dispatch:Dispatch):Promise<Response>{
 const url=new URL(request.url),path=url.pathname;
 if(url.protocol!=="https:"||!hex.test(env.PUBLIC_SESSION_KEY||"")||!env.PUBLIC_SESSION_STORE||!env.PUBLIC_QUOTA_STORE||!env.PUBLIC_ADMISSION_LIMITER)return json({error:"public_sessions_unavailable"},503);
 if(url.searchParams.has("token")||url.searchParams.has("access_token")||request.headers.has("cookie"))return json({error:"unsupported_credentials"},400);
 const checkMode=path==="/public/connection/web/check"?"web":path==="/public/connection/mcp/check"?"mcp":null;
 const verifyMode=path==="/public/connection/web/verify"?"web":path==="/public/connection/mcp/verify"?"mcp":null;
 const connectionMode=path==="/public/connection/web"?"web":path==="/public/connection/mcp"?"mcp":null;
 if((path==="/public/session"||path==="/public/discover"||connectionMode)&&request.method==="POST"){
  if(!secureOrigin(request,url)||!/^application\/json(?:;|$)/i.test(request.headers.get("content-type")||"")||(!connectionMode&&request.headers.has("authorization"))||url.search)return json({error:"invalid_request"},403);
  try{
   if(!(await env.PUBLIC_ADMISSION_LIMITER.limit({key:await hash("create:"+ (request.headers.get("cf-connecting-ip")||"unknown"))})).success)return json({error:"rate_limited"},429);
   let data:unknown;try{data=await body(request);}catch{return json({error:"invalid_configuration"},400);}
   if(path==="/public/discover"){
    let input:ReturnType<typeof discoveryInput>;try{input=discoveryInput(data);}catch{return json({error:"invalid_discovery"},400);}
    if(!input.circleToken||input.circleToken===env.PUBLIC_SESSION_KEY)return json({error:"invalid_discovery"},400);
    const blocked=await quota(env,"setup");if(blocked)return blocked;
    try{return json(await discoverCatalog(input.circleToken,input,{CIRCLECI_TOKEN:input.circleToken}));}
    catch(e){
     if(!(e instanceof DiscoveryError))return json({error:"circleci_discovery_failed"},422);
     const response=json({error:e.code,stage:e.stage,upstream_status:e.httpStatus},e.httpStatus===429?429:422);
     if(e.httpStatus===429&&e.retryAfterSeconds!==null)response.headers.set("retry-after",String(e.retryAfterSeconds));
     return response;
    }
   }
   if(connectionMode){
    const source=request.headers.get("authorization");
    if(source){
     // A valid active Web capability proves ownership of the exact source configuration.
     if(!record(data)||Object.keys(data).some(k=>!["accessToken","retain"].includes(k))||data.retain!==true||typeof data.accessToken!=="string"||!hex.test(data.accessToken)||data.accessToken===env.PUBLIC_SESSION_KEY)return json({error:"invalid_configuration"},400);
     const supplied=/^Bearer ([^ ]+)$/.exec(source)?.[1]||"",match=tokenPattern.exec(supplied);
     if(!match||!await safeEqual(supplied,await capability(env,match[1],"web")))return denied();
     const id=match[1],stored=await stub(env,id).fetch("https://public-session/session");
     if(!stored.ok)return stored.status===401||stored.status===404?denied():json({error:"session_store_unavailable"},503);
     let config:Config;try{const saved=await stored.json<Stored>();if(!Number.isSafeInteger(saved.expires)||saved.expires<=Date.now())return denied();config=await unseal(saved.envelope,key(env,id));}catch{return denied();}
     if(!await safeEqual(supplied,config.WEB_ACCESS_TOKEN)||data.accessToken===config.CIRCLECI_TOKEN)return denied();
     const blocked=await quota(env,"setup");if(blocked)return blocked;
     try{await verifyProjects(config,parseProjectRegistry(config.ZNECT_PROJECT_REGISTRY).projects);}catch(error){return verificationFailure(error);}
     const alias=await registrationAlias(env,data.accessToken,connectionMode,{id,config}),internal=random();
     if(!alias)return json({error:"manual_key_already_registered"},409);
     // Fresh internal credentials, no inherited alias or shared session lifecycle.
     const next:Config={CIRCLECI_TOKEN:config.CIRCLECI_TOKEN,ZNECT_PROJECT_REGISTRY:config.ZNECT_PROJECT_REGISTRY,WEB_ACCESS_TOKEN:await capability(env,internal,"web"),MCP_ACCESS_TOKEN:await capability(env,internal,"mcp"),...(connectionMode==="web"?{PUBLIC_MANUAL_WEB_ALIAS:alias}:{PUBLIC_MANUAL_MCP_ALIAS:alias})};
     const envelope=await seal(next,key(env,alias));
     const result=await stub(env,alias).fetch("https://public-session/connection",{method:"POST",body:JSON.stringify({envelope,sourceId:id})});
     if(result.status===409)return json({error:"manual_key_already_registered"},409);
     if(result.status!==201)return json({error:"session_store_unavailable"},503);
     return json({mode:connectionMode,saved:true,retention:"until_deleted"},201);
    }
    if(!record(data)||Object.keys(data).some(k=>!["circleToken","projects","accessToken","retain"].includes(k))||data.retain!==true||typeof data.accessToken!=="string"||!hex.test(data.accessToken)||data.accessToken===data.circleToken||data.accessToken===env.PUBLIC_SESSION_KEY||data.circleToken===env.PUBLIC_SESSION_KEY)return json({error:"invalid_configuration"},400);
    const internal=random();
    // Verify input before allocating any manual-key lookup objects.
    let config:Config;try{config=validateSetup({circleToken:data.circleToken,projects:data.projects,webToken:await capability(env,internal,"web"),mcpToken:await capability(env,internal,"mcp")},true,key(env,internal));}catch{return json({error:"invalid_configuration"},400);}
    const blocked=await quota(env,"setup");if(blocked)return blocked;
    try{await verifyProjects(config,parseProjectRegistry(config.ZNECT_PROJECT_REGISTRY).projects);}catch(error){return verificationFailure(error);}
    const alias=await registrationAlias(env,data.accessToken,connectionMode);if(!alias)return json({error:"manual_key_already_registered"},409);
    if(connectionMode==="web")config.PUBLIC_MANUAL_WEB_ALIAS=alias;else config.PUBLIC_MANUAL_MCP_ALIAS=alias;
    const envelope=await seal(config,key(env,alias));
    const saved=await stub(env,alias).fetch("https://public-session/connection",{method:"POST",body:JSON.stringify({envelope})});
    if(saved.status===409)return json({error:"manual_key_already_registered"},409);
    if(saved.status!==201)return json({error:"session_store_unavailable"},503);
    return json({mode:connectionMode,saved:true,retention:"until_deleted"},201);
   }
   if(!record(data)||data.circleToken===env.PUBLIC_SESSION_KEY||Object.keys(data).some(k=>!["circleToken","projects","remember","manualWebToken","manualMcpToken"].includes(k))||!(data.remember===undefined||typeof data.remember==="boolean"))return json({error:"invalid_configuration"},400);
   for(const v of [data.manualWebToken,data.manualMcpToken])if(v!==undefined&&(typeof v!=="string"||!hex.test(v)||v===env.PUBLIC_SESSION_KEY||v===data.circleToken))return json({error:"invalid_manual_key"},400);
   if(data.manualWebToken!==undefined&&data.manualWebToken===data.manualMcpToken)return json({error:"invalid_manual_key"},400);
   const id=random(),web=await capability(env,id,"web"),mcp=await capability(env,id,"mcp");
   let config:Config;
   try{config=validateSetup({circleToken:data.circleToken,projects:data.projects,webToken:web,mcpToken:mcp},true,key(env,id));}catch{return json({error:"invalid_configuration"},400);}
   const blocked=await quota(env,"setup");if(blocked)return blocked;
   try{await verifyProjects(config,parseProjectRegistry(config.ZNECT_PROJECT_REGISTRY).projects);}catch(error){return verificationFailure(error);}
   const expires=Date.now()+(data.remember===true?LONG:SHORT);
   for(const [mode,token] of [["web",data.manualWebToken],["mcp",data.manualMcpToken]] as const){
    if(typeof token!=="string")continue;
    const alias=await registrationAlias(env,token,mode);
    if(!alias)return json({error:"manual_key_already_registered"},409);
    if(mode==="web")config.PUBLIC_MANUAL_WEB_ALIAS=alias;else config.PUBLIC_MANUAL_MCP_ALIAS=alias;
   }
   const aliases=[config.PUBLIC_MANUAL_WEB_ALIAS,config.PUBLIC_MANUAL_MCP_ALIAS].filter((v):v is string=>!!v);
   const envelope=await seal(config,key(env,id));
   // Reserve locators first; no manual key can authenticate until the primary session exists.
   try{for(const alias of aliases){const result=await stub(env,alias).fetch("https://public-session/alias",{method:"POST",body:JSON.stringify({id,expires})});if(result.status!==201)throw Error(result.status===409?"alias_conflict":"alias_unavailable");}
    const saved=await stub(env,id).fetch("https://public-session/session",{method:"POST",body:JSON.stringify({expires,envelope})});if(saved.status!==201)throw Error("session_unavailable");
   }catch(e){await Promise.allSettled([stub(env,id).fetch("https://public-session/session",{method:"DELETE"}),...aliases.map(alias=>stub(env,alias).fetch("https://public-session/alias",{method:"DELETE",body:JSON.stringify({id})}))]);return json({error:e instanceof Error&&e.message==="alias_conflict"?"manual_key_already_registered":"session_store_unavailable"},e instanceof Error&&e.message==="alias_conflict"?409:503);}
   return json({webToken:web,mcpToken:mcp,expiresAt:new Date(expires).toISOString()},201);
  }catch{return json({error:"session_unavailable"},503);}
 }
 const browserMcp=path==="/browser/mcp"&&request.method==="POST";
 if(browserMcp&&(!secureOrigin(request,url)||request.headers.get("x-znect-browser")!=="1"||url.search))return json({error:"invalid_request"},403);
 const webRoute=path.startsWith("/api/v1/")&&request.method==="GET",mcpRoute=browserMcp||path==="/mcp"&&["GET","POST","DELETE"].includes(request.method);
 const revoke=path==="/public/session"&&request.method==="DELETE";
 const deleteConnection=!!connectionMode&&request.method==="DELETE",verifyConnection=!!verifyMode&&request.method==="POST",checkConnection=!!checkMode&&request.method==="POST";
 if(!webRoute&&!mcpRoute&&!revoke&&!deleteConnection&&!verifyConnection&&!checkConnection)return json({error:"not_found"},404);
 if((revoke||deleteConnection||verifyConnection||checkConnection)&&(!secureOrigin(request,url)||url.search))return json({error:"invalid_request"},403);
 const supplied=/^Bearer ([^ ]+)$/.exec(request.headers.get("authorization")||"")?.[1]||"",match=tokenPattern.exec(supplied);
 try{
  // Rate-limit before object lookup to prevent unauthenticated namespace churn.
  if(!(await env.PUBLIC_ADMISSION_LIMITER.limit({key:await hash((revoke||deleteConnection?"revoke:":"access:")+ (request.headers.get("cf-connecting-ip")||"unknown"))})).success)return json({error:"rate_limited"},429);
  const mode=checkMode??verifyMode??connectionMode??(mcpRoute?"mcp":"web");let id:string,alias:string|undefined;
  if(isDirectCredential(supplied)){
   // Direct provider PATs are only accepted on read-only data routes, never
   // on session registration, deletion, or saved-key management.
   const token=directCredential(supplied,mode);
   if(!token||token===env.PUBLIC_SESSION_KEY||(!webRoute&&!mcpRoute))return denied();
   const limited=await quota(env,"read");if(limited)return limited;
   let catalog;
   try{catalog=await directRegistry(token);}catch(error){
    if(!(error instanceof DirectProviderError))return json({error:"circleci_catalog_unavailable"},503);
    const response=json({error:error.code,stage:error.stage},error.status);
    if(error.retryAfter!==null)response.headers.set("retry-after",String(error.retryAfter));
    return response;
   }
   // Stable, keyed, mode-separated INTERNAL credentials keep the existing
   // read-handler limiter effective, without storing or exposing provider PATs.
   const locator=(await manualAlias(env,token,"shared")).split(":")[2];
   const web=await capability(env,locator,"web"),mcp=await capability(env,locator,"mcp");
   const config:Config={CIRCLECI_TOKEN:token,WEB_ACCESS_TOKEN:web,MCP_ACCESS_TOKEN:mcp,ZNECT_PROJECT_REGISTRY:catalog.registry,DIRECT_CATALOG_COMPLETE:catalog.complete};
   const headers=new Headers(request.headers);headers.set("authorization","Bearer "+(mode==="mcp"?mcp:web));
   if(browserMcp){const target=new URL(request.url);target.pathname="/mcp";headers.delete("origin");headers.delete("x-znect-browser");return await dispatch(new Request(new Request(target,request),{headers}),config);}
   const verifiedRequest=new Request(request,{headers});
   // The direct PAT was freshly authenticated against CircleCI for this
   // request. No promise of instantaneous upstream PAT revocation in flight.
   return await dispatch(verifiedRequest,config,artifactAdmissionFor(verifiedRequest,env,config,async()=>true));
  }
  if((deleteConnection||verifyConnection)&&!hex.test(supplied))return denied();
  if(match){id=match[1];if(!await safeEqual(supplied,await capability(env,id,mode)))return denied();}
  else if(hex.test(supplied)&&supplied!==env.PUBLIC_SESSION_KEY){
   // Revocation has a separate edge bucket, not the shared daily read/manual quota.
   if(!revoke&&!deleteConnection){const limited=await quota(env,"manual");if(limited)return limited;}
   alias=await manualAlias(env,supplied,"shared");
   let lookup=await existingManual(env,alias);
   if(!lookup.connection.ok&&!lookup.pointer){alias=await manualAlias(env,supplied,mode);lookup=await existingManual(env,alias);}
   const {object:permanent,connection,pointer}=lookup;
   if(connection.ok){
    if(revoke)return denied(); // Temporary-session deletion must not delete a saved connection.
    let config:Config,saved:SavedConnection;try{saved=await connection.json<SavedConnection>();config=await unseal(saved.envelope,key(env,alias));}catch{return denied();}
    if(!await safeEqual(alias,(mode==="mcp"?config.PUBLIC_MANUAL_MCP_ALIAS:config.PUBLIC_MANUAL_WEB_ALIAS)||""))return denied();
    if(verifyConnection)return json({mode,saved:true,retention:"until_deleted",projects:parseProjectRegistry(config.ZNECT_PROJECT_REGISTRY).projects.length});
    if(checkConnection)return json({mode,registered:true,retention:"until_deleted"});
    if(deleteConnection){const result=await permanent.fetch("https://public-session/connection",{method:"DELETE",body:JSON.stringify({expectedIv:saved.envelope.iv})});if(result.status===409)return json({error:"connection_changed"},409);return result.status===204?new Response(null,{status:204,headers:{"cache-control":"no-store"}}):denied();}
    const blocked=await quota(env,"read");if(blocked)return blocked;
    const headers=new Headers(request.headers);headers.set("authorization","Bearer "+(mode==="mcp"?config.MCP_ACCESS_TOKEN:config.WEB_ACCESS_TOKEN));
    if(browserMcp){const target=new URL(request.url);target.pathname="/mcp";headers.delete("origin");headers.delete("x-znect-browser");return await dispatch(new Request(new Request(target,request),{headers}),config);}
    const verifiedRequest=new Request(request,{headers});
    const verify=async()=>{
      const current=await permanent.fetch("https://public-session/connection");
      if(!current.ok)return false;
      const record=await current.json<SavedConnection>();return record.envelope.iv===saved.envelope.iv;
    };
    return await dispatch(verifiedRequest,config,artifactAdmissionFor(verifiedRequest,env,config,verify));
   }
   if(connection.status!==401&&connection.status!==404)return json({error:"session_store_unavailable"},503);
   if(deleteConnection||verifyConnection)return denied();
   if(!pointer){if((webRoute||mcpRoute)&&!revoke&&!deleteConnection&&!verifyConnection&&!checkConnection)return legacyRead(request,env,mode,supplied);return json({error:"bridge_key_not_registered_or_expired"},401);}if(!hex.test(pointer.id)||pointer.expires<=Date.now())return denied();id=pointer.id;}
  else return denied();
  // Expired or revoked capabilities must not drain the global read quota.
  const object=stub(env,id),saved=await object.fetch("https://public-session/session");
  if(saved.status===401||saved.status===404)return denied();
  if(!saved.ok)return json({error:"session_store_unavailable"},503);
  const stored=await saved.json<Stored>();
  if(!Number.isSafeInteger(stored.expires)||stored.expires<=Date.now())return denied();
  let config:Config;try{config=await unseal(stored.envelope,key(env,id));}catch{return denied();}
  const expected=(mode==="mcp"?config.MCP_ACCESS_TOKEN:config.WEB_ACCESS_TOKEN)||"";
  if(alias){if(alias!==(mode==="mcp"?config.PUBLIC_MANUAL_MCP_ALIAS:config.PUBLIC_MANUAL_WEB_ALIAS)||!await safeEqual(expected,await capability(env,id,mode)))return denied();const headers=new Headers(request.headers);headers.set("authorization","Bearer "+expected);request=new Request(request,{headers});}
  else if(!await safeEqual(supplied,expected))return denied();
  if(checkConnection)return json({mode,registered:true,retention:"temporary",expiresAt:new Date(stored.expires).toISOString()});
  if(revoke){const result=await object.fetch("https://public-session/session",{method:"DELETE"});if(result.status!==204)return denied();await Promise.allSettled([config.PUBLIC_MANUAL_WEB_ALIAS,config.PUBLIC_MANUAL_MCP_ALIAS].filter((v):v is string=>!!v).map(a=>stub(env,a).fetch("https://public-session/alias",{method:"DELETE",body:JSON.stringify({id})})));return new Response(null,{status:204,headers:{"cache-control":"no-store"}});}
  const blocked=await quota(env,"read");if(blocked)return blocked;
  if(browserMcp){
   // Exact same-origin HTTPS and explicit bearer capability already checked.
   // Preserve the external MCP route's own origin validation; only this
   // internal browser dispatch strips the validated browser Origin.
   const target=new URL(request.url);target.pathname="/mcp";
   const headers=new Headers(request.headers);headers.delete("origin");headers.delete("x-znect-browser");
   return await dispatch(new Request(new Request(target,request),{headers}),config);
  }
  const verify=async()=>{
   const current=await object.fetch("https://public-session/session");
   if(!current.ok)return false;
   const record=await current.json<Stored>();return record.expires>Date.now()&&record.envelope.iv===stored.envelope.iv;
  };
  return await dispatch(request,config,artifactAdmissionFor(request,env,config,verify,stored.expires));
 }catch{return json({error:"session_unavailable"},503);}
}
