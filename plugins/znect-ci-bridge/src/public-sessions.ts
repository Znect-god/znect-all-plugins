import {createFinalReadAllowance} from "./streamguard-oauth-read-allowance";
import {matchesOAuthParent} from "./streamguard-oauth-gate";
import {parsePublicGithubInput,publicGithubReadPath,type PublicGithubInput} from "./github-actions-config.mjs";
import {GithubActionsMetadataReader,GithubActionsReadError} from "./providers/github-actions.mjs";
import {NetworkBudget} from "./network-budget";
// Public sessions remain isolated; optional native owner service authenticates its own keys.
import {seal,unseal,sealGithubSession,unsealGithubSession,validateSetup,verifyProjects,VerificationError} from "./managed-setup";
import {parseProjectRegistry} from "./registry";
import {safeEqual,redactKnownSecrets,type ArtifactTransferAdmission} from "./security";
import {createArtifactAdmission,artifactTransferRoute,fullLogTransferRoute,boundedQuotaJson as body,PUBLIC_DAILY_QUOTA,PUBLIC_ARTIFACT_LIMITS,type QuotaKind} from "./artifact-admission";
export {PUBLIC_DAILY_QUOTA,PUBLIC_ARTIFACT_LIMITS,PublicQuotaStore} from "./artifact-admission";
import {directCredential,isDirectCredential,directRegistry,DirectProviderError} from "./public-direct";
import {discoveryInput,discoverCatalog,DiscoveryError} from "./project-discovery";
import {callNativeRead,nativeWebReadAllowed,nativeMcpReadAllowed,NATIVE_SERVICE_ORIGIN,type NativeReadService} from "./native-service";
type Config=ReturnType<typeof validateSetup>&{PUBLIC_MANUAL_WEB_ALIAS?:string;PUBLIC_MANUAL_MCP_ALIAS?:string;DIRECT_CATALOG_COMPLETE?:boolean;ZNECT_GITHUB_ACTIONS_ENABLED?:"true";ZNECT_GITHUB_ACTIONS_CREDENTIALS?:string};
type Limiter={limit(options:{key:string}):Promise<{success:boolean}>};
export interface PublicSessionEnv {
 PUBLIC_SESSION_STORE:DurableObjectNamespace;
 PUBLIC_QUOTA_STORE:DurableObjectNamespace;
 PUBLIC_SESSION_KEY:string;
 PUBLIC_ADMISSION_LIMITER:Limiter;
 PUBLIC_ARTIFACT_DOWNLOADS?:string;
 PUBLIC_FULL_LOG_EXPORTS?:string;
 PUBLIC_GITHUB_ACTIONS_ENABLED?:string;
 PUBLIC_GITHUB_ACTIONS_MCP_ENABLED?:string;
 PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED?:string;
 PUBLIC_GITHUB_ACTIONS_BINARY_DOWNLOADS?:string;
 // Historical binding name, native named RPC protocol only. No secrets copied.
 LEGACY_BRIDGE?:NativeReadService;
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
async function capability(env:PublicSessionEnv,id:string,mode:"web"|"mcp"|"github-web"|"github-mcp"|"github-saved-web"|"github-saved-mcp"){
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
const securityModeFor=(path:string):"web"|"mcp"|null=>path==="/public/security/web"?"web":path==="/public/security/mcp"?"mcp":null;
// A local authenticated observation, not a provider probe or an external-client
// receipt. No key, locator, project name, repository or global usage is emitted.
function publicSecurityStatus(mode:"web"|"mcp",provider:"circleci"|"github-actions",persistent:boolean,expires?:number){
 return json({schema:"public-security-v1",service:"znect-ci-bridge-public",mode,provider,
  bridge_authentication:"verified_for_this_request",provider_connectivity:"not_checked",external_client_connection:"not_checked",
  retention:persistent?"until_deleted":"temporary",expires_at:persistent?null:new Date(expires!).toISOString(),
  provider_expiry_verified:false,permissions:"read-only",revocation_scope:provider==="circleci"&&!persistent?"paired_session":"this_connection",
  quota_policy:{scope:"shared_public_service",window:"utc_day",daily_limits:PUBLIC_DAILY_QUOTA,artifact_limits:PUBLIC_ARTIFACT_LIMITS,remaining:"not_disclosed"}});
}
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
type Stored={expires:number;envelope:Awaited<ReturnType<typeof seal>>};
type SavedConnection={envelope:Awaited<ReturnType<typeof seal>>};
// Internal OAuth delegation only. Never parsed from a network header, query or body.
// Pin the exact sealed record, including manual-key generations, not just its alias.
export type PublicMcpDelegation={expectedRevision?:string;expectedProvider?:"circleci"|"github-actions";expectedExpiresAt?:number|null;observe?:(proof:{revision:string;provider:"circleci"|"github-actions";expiresAt:number|null})=>void;redactionOnlySecrets?:readonly string[]; registerFinalParent?:(verify:(stop:AbortSignal)=>Promise<number>)=>void; onBoundedOAuthLog?:(provider:"circleci"|"github-actions",phase:"begin"|"success"|"error")=>void; onMaterializedOAuthLog?:(provider:"circleci"|"github-actions")=>void};
async function checkDelegation(d:PublicMcpDelegation|undefined,mode:"web"|"mcp",supplied:string,stored:Stored,provider:"circleci"|"github-actions",persistent:boolean):Promise<boolean>{
 if(!d)return true;
 if(mode!=="mcp")return false;
 const revision=await hash(JSON.stringify(["public-oauth-connection-v1",supplied,stored.envelope.iv,stored.envelope.data]));
 if(d.expectedRevision!==undefined&&(!hex.test(d.expectedRevision)||!await safeEqual(revision,d.expectedRevision)))return false;
 if(!matchesOAuthParent(d.expectedProvider,d.expectedExpiresAt,provider,persistent?null:stored.expires))return false;
 d.observe?.({revision,provider,expiresAt:persistent?null:stored.expires});
 return true;
}

 // One final parent closure per initially admitted request. Fixed paths:
 // direct/shared saved: 1 read; shared temporary or legacy saved: <=3;
 // legacy temporary: <=5. No retry or additional public admission.
 // It cannot fetch provider data, allocate another admission or be invoked by
 // an external client. No existing initial quota/limiter checks removed.
 function installFinalParent(d:PublicMcpDelegation|undefined,r:Request,mode:"web"|"mcp",lookup:(stop:AbortSignal,read:FinalRead)=>Promise<Response>,maxReads:number,original:{envelope:{iv:string;data:string};expires?:number},persistent:boolean,enabled:()=>boolean=()=>true){
  if(!d?.expectedRevision||!d.registerFinalParent||mode!=="mcp"||r.method!=="POST"||new URL(r.url).pathname!=="/mcp")return;
  let remaining=1;
  d.registerFinalParent(async stop=>{
   if(remaining!==1)return 503;remaining=0;
   const valid=()=>!r.signal.aborted&&!stop.aborted&&enabled()&&(persistent||Number.isSafeInteger(original.expires)&&original.expires!>Date.now());
   if(!valid())return 401;
   const allowance=createFinalReadAllowance(maxReads,stop);
   const read:FinalRead=async(object,path)=>{allowance.take();const result=await object.fetch(path);if(stop.aborted){try{void result.body?.cancel().catch(()=>{});}catch{}throw Error("final_parent_stopped");}return result;};
   try{
    const response=await lookup(stop,read);
    if(stop.aborted){try{void response.body?.cancel().catch(()=>{});}catch{}return 503;}
    if(!response.ok){try{void response.body?.cancel().catch(()=>{});}catch{}return response.status===401||response.status===404?401:503;}
    const current=await response.json<Stored>();
    if(!current?.envelope||typeof current.envelope.iv!=="string"||typeof current.envelope.data!=="string")return 503;
    if(!allowance.finish())return 503;
    return valid()&&current.envelope.iv===original.envelope.iv&&current.envelope.data===original.envelope.data&&(persistent||current.expires===original.expires&&current.expires>Date.now())?204:401;
   }catch{return 503;}finally{allowance.close();}
  });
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
type FinalRead=(object:ReturnType<typeof stub>,path:string)=>Promise<Response>;
async function existingManual(env:PublicSessionEnv,alias:string,stop?:AbortSignal,finalRead?:FinalRead){
 const object=stub(env,alias);
 const read=async(path:string)=>{if(stop?.aborted)throw Error("final_parent_stopped");const r=await (finalRead?finalRead(object,path):object.fetch(path));if(stop?.aborted){try{void r.body?.cancel().catch(()=>{});}catch{}throw Error("final_parent_stopped");}return r;};
 const connection=await read("https://public-session/connection");
 if(connection.ok)return {object,connection,pointer:null};
 if(connection.status!==401&&connection.status!==404)throw Error("session_store_unavailable");
 const found=await read("https://public-session/alias");
 if(found.ok)return {object,connection,pointer:await found.json<{id:string;expires:number}>()};
 if(found.status!==401&&found.status!==404)throw Error("session_store_unavailable");
 return {object,connection,pointer:null};
}
 // Resolve only the originally authorized locator. Shared record precedence
 // is identical to initial authorization. No new public proof, quota,
 // rate-limiter, provider request or arbitrary locator is admitted.
 async function finalManualRecord(env:PublicSessionEnv,shared:string,selected:string,stop:AbortSignal,read:FinalRead,pointer?:{id:string;expires:number}):Promise<Response>{
  const check=()=>{if(stop.aborted)throw Error("final_parent_stopped");};
  const discard=(r:Response)=>{try{void r.body?.cancel().catch(()=>{});}catch{}};
  check();let lookup=await existingManual(env,shared,stop,read);check();
  if(selected!==shared){
   if(lookup.connection.ok||lookup.pointer){discard(lookup.connection);return denied();}
   discard(lookup.connection);check();lookup=await existingManual(env,selected,stop,read);check();
  }
  if(!pointer){if(lookup.connection.ok)return lookup.connection;discard(lookup.connection);return denied();}
  if(lookup.connection.ok){discard(lookup.connection);return denied();}
  discard(lookup.connection);
  if(!lookup.pointer||lookup.pointer.id!==pointer.id||lookup.pointer.expires!==pointer.expires||lookup.pointer.expires<=Date.now())return denied();
  check();return read(stub(env,pointer.id),"https://public-session/session");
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
type Dispatch=(request:Request,config:Config,artifactAdmission?:ArtifactTransferAdmission,logExportAdmission?:ArtifactTransferAdmission)=>Promise<Response>;
// Optional and disabled by default. Only verified session/config reaches this
// closure. HMAC by actual provider credential prevents one PAT from multiplying
// bandwidth via additional local sessions, without storing a PAT or raw hash.
function artifactAdmissionFor(request:Request,env:PublicSessionEnv,config:Config,verify:()=>Promise<boolean>,expires?:number,keepCleanup?:(task:Promise<void>)=>void):ArtifactTransferAdmission|undefined{
 if(env.PUBLIC_ARTIFACT_DOWNLOADS!=="true"||!artifactTransferRoute(request))return undefined;
 return createArtifactAdmission(env.PUBLIC_QUOTA_STORE,env.PUBLIC_SESSION_KEY,config.CIRCLECI_TOKEN,verify,expires,keepCleanup);
}
function logExportAdmissionFor(request:Request,env:PublicSessionEnv,config:Config,verify:()=>Promise<boolean>,expires?:number,keepCleanup?:(task:Promise<void>)=>void):ArtifactTransferAdmission|undefined{
 if(env.PUBLIC_FULL_LOG_EXPORTS!=="true"||!fullLogTransferRoute(request))return undefined;
 return createArtifactAdmission(env.PUBLIC_QUOTA_STORE,env.PUBLIC_SESSION_KEY,config.CIRCLECI_TOKEN,verify,expires,keepCleanup);
}
// No cookies, URL credentials, setup-admin routes, OAuth or event-store fallback.
// Explicitly scoped delegation: the original bridge, not CircleCI, validates
// an unregistered raw Web/MCP key. Never send a provider PAT or a session key.
export async function legacyRead(request:Request,env:PublicSessionEnv,mode:"web"|"mcp",supplied:string):Promise<Response>{
 const invalid=()=>json({error:"bridge_key_not_registered_or_expired"},401);
 if(!env.LEGACY_BRIDGE||!hex.test(supplied)||supplied===env.PUBLIC_SESSION_KEY)return invalid();
 const source=new URL(request.url);
 if(mode==="web"&&!nativeWebReadAllowed(source.pathname,request.method,source.search))return invalid();
 if(mode==="mcp"&&!nativeMcpReadAllowed(source.pathname==="/browser/mcp"?"/mcp":source.pathname,request.method,source.search))return invalid();
 const blocked=await quota(env,"read");if(blocked)return blocked;
 const target=new URL(NATIVE_SERVICE_ORIGIN);
 target.pathname=mode==="mcp"?"/mcp":source.pathname;
 target.search=source.search;
 const headers=new Headers({Authorization:"Bearer "+supplied});
 for(const name of ["accept","content-type","mcp-protocol-version","mcp-session-id","mcp-method","mcp-name","last-event-id"]){const v=request.headers.get(name);if(v)headers.set(name,v);}
 // No cookies, Access assertions, forwarded identity, arbitrary destinations or redirects.
 try{
  const result=await callNativeRead(env.LEGACY_BRIDGE,new Request(new Request(target,request),{headers,redirect:"manual"}));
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

// Independent GitHub-only Web/MCP capabilities. Persistent storage requires
// separate explicit consent and opt-in. No legacy/manual/direct delegation.
const GITHUB_SESSION_PATH="/public/github-actions/session",GITHUB_MCP_SESSION_PATH="/public/github-actions/mcp/session",GITHUB_WEB_SAVED_PATH="/public/github-actions/web/connection",GITHUB_MCP_SAVED_PATH="/public/github-actions/mcp/connection",githubWebPattern=/^gha-(web|mcp|saved-web|saved-mcp):([a-f0-9]{64})\.([a-f0-9]{64})$/;
const githubScope={projectId:"project-1",connectionId:"github-actions"};
async function githubModeCapability(env:PublicSessionEnv,id:string,mode:"web"|"mcp",saved=false){
 const domain=saved?(mode==="web"?"github-saved-web":"github-saved-mcp"):(mode==="web"?"github-web":"github-mcp");
 return "gha-"+(saved?"saved-":"")+mode+":"+await capability(env,id,domain);
}
function githubSessionConfig(value:PublicGithubInput,accessToken:string,mode:"web"|"mcp"):Config{
 const registry=JSON.stringify({version:1,projects:[{id:githubScope.projectId,name:value.repository,repositories:[{fullName:value.repository}],components:[],connections:[{id:githubScope.connectionId,provider:"github-actions",repository:value.repository,repositoryId:value.repositoryId}]}]});
 parseProjectRegistry(registry);
 const credentials=JSON.stringify({version:1,connections:[{...githubScope,token:value.token}]});
 if(redactKnownSecrets(value.repository,{ZNECT_GITHUB_ACTIONS_CREDENTIALS:credentials,WEB_ACCESS_TOKEN:accessToken})!==value.repository)throw Error("unsafe_repository_label");
 return {CIRCLECI_TOKEN:"",WEB_ACCESS_TOKEN:mode==="web"?accessToken:"",...(mode==="mcp"?{MCP_ACCESS_TOKEN:accessToken}:{}),ZNECT_PROJECT_REGISTRY:registry,ZNECT_GITHUB_ACTIONS_ENABLED:"true",ZNECT_GITHUB_ACTIONS_CREDENTIALS:credentials};
}
async function githubPublicSession(request:Request,env:PublicSessionEnv,dispatch:Dispatch,supplied:string,keepCleanup?:(task:Promise<void>)=>void,delegation?:PublicMcpDelegation):Promise<Response>{
 const url=new URL(request.url),path=url.pathname,sessionPath=path===GITHUB_SESSION_PATH||path===GITHUB_MCP_SESSION_PATH,connectionPath=path===GITHUB_WEB_SAVED_PATH||path===GITHUB_MCP_SAVED_PATH,management=sessionPath||connectionPath,create=management&&request.method==="POST",revoke=management&&request.method==="DELETE";
 const persistent=connectionPath||!management&&supplied.startsWith("gha-saved-");
 const mode=path===GITHUB_MCP_SESSION_PATH||path===GITHUB_MCP_SAVED_PATH||!management&&(supplied.startsWith("gha-mcp:")||supplied.startsWith("gha-saved-mcp:"))?"mcp":"web";
 const domain=(persistent?"saved-":"")+mode;
 const securityMode=securityModeFor(path),securityRead=securityMode!==null;
 if(securityRead&&securityMode!==mode)return denied();
 const binary=/^\/api\/v1\/github-actions\/artifacts\/gha-artifact:[1-9][0-9]*:[1-9][0-9]*\/(?:download|descriptor)$/.test(path);
 const binaryEnabled=env.PUBLIC_ARTIFACT_DOWNLOADS==="true"&&env.PUBLIC_GITHUB_ACTIONS_BINARY_DOWNLOADS==="true";
 if(management&&!create&&!revoke)return json({error:"method_not_allowed"},405);
 const browserMcp=path==="/browser/mcp"&&request.method==="POST";
 const mcpRoute=(path==="/mcp"&&["GET","POST","DELETE"].includes(request.method)||browserMcp)&&!url.search;
 // Disable creation/read via deployment flag; revocation remains available.
 if(!revoke&&(env.PUBLIC_GITHUB_ACTIONS_ENABLED!=="true"||mode==="mcp"&&env.PUBLIC_GITHUB_ACTIONS_MCP_ENABLED!=="true"||persistent&&env.PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED!=="true"))return json({error:"github_actions_not_enabled"},404);
 if(!create&&!revoke&&!securityRead&&(mode==="web"?(request.method!=="GET"||!publicGithubReadPath(path)&&!(binary&&binaryEnabled)):!mcpRoute))return denied();
 if(browserMcp&&(!secureOrigin(request,url)||request.headers.get("x-znect-browser")!=="1"))return json({error:"invalid_request"},403);
 if(mode==="mcp"&&mcpRoute&&request.headers.has("origin")&&!secureOrigin(request,url))return json({error:"invalid_request"},403);
 if((create||revoke)&&(!secureOrigin(request,url)||url.search))return json({error:"invalid_request"},403);
 if(create&&(request.headers.has("authorization")||!/^application\/json(?:;|$)/i.test(request.headers.get("content-type")||"")))return json({error:"invalid_request"},403);
 try{
  const bucket=create?"create:":revoke?"revoke:":"access:";
  if(!(await env.PUBLIC_ADMISSION_LIMITER.limit({key:await hash(bucket+(request.headers.get("cf-connecting-ip")||"unknown"))})).success)return json({error:"rate_limited"},429);
  if(create){
   let value:PublicGithubInput;try{
    const input=await body(request,4096);
    if(persistent){
     if(!record(input)||input.retain!==true)throw Error("explicit retention required");
     const {retain,...credentials}=input;value=parsePublicGithubInput(credentials);
     // Installation tokens expire quickly and cannot form a saved connection.
     if(!value.token.startsWith("github_pat_"))throw Error("saved token unsupported");
    }else value=parsePublicGithubInput(input);
    if(value.token===env.PUBLIC_SESSION_KEY)throw Error("invalid");
   }catch{return json({error:"invalid_configuration"},400);}
   const id=random(),access=await githubModeCapability(env,id,mode,persistent);
   // Validate registry and labels before any upstream or store allocation.
   try{githubSessionConfig(value,access,mode);}catch{return json({error:"invalid_configuration"},400);}
   const blocked=await quota(env,"setup");if(blocked)return blocked;
   try{
    const reader=new GithubActionsMetadataReader({...value,...githubScope},{budget:new NetworkBudget({requests:3,bytes:2*1024*1024,ms:20000}),signal:request.signal});
    await reader.listRuns(githubScope,1);
   }catch(error){
    if(error instanceof GithubActionsReadError&&error.code==="rate_limited"){
     const response=json({error:"github_actions_rate_limited"},429);
     if(error.retryAfterSeconds!==null&&Number.isSafeInteger(error.retryAfterSeconds)&&error.retryAfterSeconds>=0)response.headers.set("retry-after",String(error.retryAfterSeconds));return response;
    }
    // A fixed diagnostic vocabulary, never upstream response text, URL or token.
    const reason=error instanceof GithubActionsReadError&&["invalid_configuration","github_credential_required","scope_mismatch","repository_identity_mismatch","network_unavailable","cancelled","redirect_denied","access_unavailable","upstream_unavailable","response_limit","invalid_provider_response","invalid_pagination"].includes(error.code)?error.code:"verification_unavailable";
    return json({error:"github_actions_access_not_verified",reason},422);
   }
   if(request.signal.aborted)return json({error:"session_unavailable"},503);
   const expires=Date.now()+SHORT,envelope=await sealGithubSession(value,key(env,id),mode,persistent);
   const saved=await stub(env,id).fetch("https://public-session/"+(persistent?"connection":"session"),{method:"POST",body:JSON.stringify(persistent?{envelope}:{expires,envelope})});
   if(saved.status!==201)return json({error:"session_store_unavailable"},503);
   return json({provider:"github-actions",mode,...(mode==="web"?{webToken:access}:{mcpToken:access}),...(persistent?{saved:true,retention:"until_deleted",provider_expiry_verified:false}:{expiresAt:new Date(expires).toISOString()})},201);
  }
  const match=githubWebPattern.exec(supplied);
  if(!match||match[1]!==domain||!await safeEqual(supplied,await githubModeCapability(env,match[2],mode,persistent)))return denied();
  const id=match[2],object=stub(env,id),storagePath="https://public-session/"+(persistent?"connection":"session"),saved=await object.fetch(storagePath);
  if(saved.status===401||saved.status===404)return denied();
  if(!saved.ok)return json({error:"session_store_unavailable"},503);
  const stored=await saved.json<Stored>();
  if(!persistent&&(!Number.isSafeInteger(stored.expires)||stored.expires<=Date.now()||stored.expires>Date.now()+SHORT))return denied();
  let config:Config,value:PublicGithubInput;
  try{value=await unsealGithubSession(stored.envelope,key(env,id),mode,persistent);config=githubSessionConfig(value,supplied,mode);}catch{return denied();}
  if(revoke){const result=await object.fetch(storagePath,{method:"DELETE",...(persistent?{body:JSON.stringify({expectedIv:stored.envelope.iv})}:{})});return result.status===204?new Response(null,{status:204,headers:{"cache-control":"no-store"}}):result.status===409?json({error:"connection_changed"},409):denied();}
  if(!await checkDelegation(delegation,mode,supplied,stored,"github-actions",persistent))return denied();
  const blocked=await quota(env,"read");if(blocked)return blocked;
  if(securityRead)return publicSecurityStatus(mode,"github-actions",persistent,stored.expires);
  installFinalParent(delegation,request,mode,(_stop,read)=>read(object,storagePath),1,stored,persistent,()=>env.PUBLIC_GITHUB_ACTIONS_ENABLED==="true"&&env.PUBLIC_GITHUB_ACTIONS_MCP_ENABLED==="true"&&(!persistent||env.PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED==="true"));
  // Bound each MCP POST to a single JSON-RPC object, no batch amplification.
  if(mode==="mcp"&&request.method==="POST"){
   if(!/^application\/json(?:;|$)/i.test(request.headers.get("content-type")||""))return json({error:"invalid_request"},415);
   let message:unknown;try{message=await body(request,65536);}catch{return json({error:"invalid_request"},400);}
   if(!record(message)||message.jsonrpc!=="2.0"||typeof message.method!=="string")return json({error:"invalid_request"},400);
   const target=new URL(request.url),headers=new Headers(request.headers);
   if(browserMcp){target.pathname="/mcp";headers.delete("origin");headers.delete("x-znect-browser");}
   headers.delete("content-length");headers.delete("transfer-encoding");
   request=new Request(target,{method:"POST",headers,body:JSON.stringify(message),signal:request.signal});
  }
  // Binary admission exists only for this exact authenticated Web route.
  // Never create a second owner/quota by hashing a Bridge session capability.
  // Keep the existing provider-credential HMAC and shared global quota.
  if(binary&&mode==="web"&&binaryEnabled){
   const verify=async()=>{
    if(env.PUBLIC_GITHUB_ACTIONS_ENABLED!=="true"||env.PUBLIC_ARTIFACT_DOWNLOADS!=="true"||env.PUBLIC_GITHUB_ACTIONS_BINARY_DOWNLOADS!=="true"||persistent&&env.PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED!=="true")return false;
    const current=await object.fetch(storagePath);
    if(!current.ok)return false;
    const record=await current.json<Stored>();
    return (persistent||record.expires===stored.expires&&record.expires>Date.now())&&record.envelope.iv===stored.envelope.iv&&record.envelope.data===stored.envelope.data;
   };
   return await dispatch(request,config,createArtifactAdmission(env.PUBLIC_QUOTA_STORE,env.PUBLIC_SESSION_KEY,value.token,verify,persistent?undefined:stored.expires,keepCleanup));
  }
  // No binary admission for MCP, legacy or other read routes.
  return await dispatch(request,config);
 }catch{return json({error:"session_unavailable"},503);}
}
// Only the exact authenticated session config reaches an existing read-only handler.
export async function publicSessionFetch(request:Request,env:PublicSessionEnv,dispatch:Dispatch,keepCleanup?:(task:Promise<void>)=>void,allowLegacy=true,delegation?:PublicMcpDelegation):Promise<Response>{
 const url=new URL(request.url),path=url.pathname;
 if(url.protocol!=="https:"||!hex.test(env.PUBLIC_SESSION_KEY||"")||!env.PUBLIC_SESSION_STORE||!env.PUBLIC_QUOTA_STORE||!env.PUBLIC_ADMISSION_LIMITER)return json({error:"public_sessions_unavailable"},503);
 if(url.searchParams.has("token")||url.searchParams.has("access_token")||request.headers.has("cookie"))return json({error:"unsupported_credentials"},400);
 const securityMode=securityModeFor(path),securityRead=securityMode!==null;
 if(securityRead&&(url.search||request.headers.has("origin")&&!secureOrigin(request,url)))return json({error:"invalid_request"},403);
 if(securityRead&&request.method!=="GET")return json({error:"method_not_allowed"},405);
 const githubSupplied=/^Bearer ([^ ]+)$/.exec(request.headers.get("authorization")||"")?.[1]||"";
 if(delegation){
  if(path!=="/public/security/mcp"&&(path!=="/mcp"||!delegation.expectedRevision)||url.search||isDirectCredential(githubSupplied))return denied();
  allowLegacy=false;
 }
 if(path===GITHUB_SESSION_PATH||path===GITHUB_MCP_SESSION_PATH||path===GITHUB_WEB_SAVED_PATH||path===GITHUB_MCP_SAVED_PATH||githubSupplied.startsWith("gha-web:")||githubSupplied.startsWith("gha-mcp:")||githubSupplied.startsWith("gha-saved-web:")||githubSupplied.startsWith("gha-saved-mcp:"))return githubPublicSession(request,env,dispatch,githubSupplied,keepCleanup,delegation);
 if(path.startsWith("/api/v1/github-actions/"))return denied();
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
 if(!webRoute&&!mcpRoute&&!revoke&&!deleteConnection&&!verifyConnection&&!checkConnection&&!securityRead)return json({error:"not_found"},404);
 if((revoke||deleteConnection||verifyConnection||checkConnection)&&(!secureOrigin(request,url)||url.search))return json({error:"invalid_request"},403);
 const supplied=/^Bearer ([^ ]+)$/.exec(request.headers.get("authorization")||"")?.[1]||"",match=tokenPattern.exec(supplied);
 try{
  // Rate-limit before object lookup to prevent unauthenticated namespace churn.
  if(!(await env.PUBLIC_ADMISSION_LIMITER.limit({key:await hash((revoke||deleteConnection?"revoke:":"access:")+ (request.headers.get("cf-connecting-ip")||"unknown"))})).success)return json({error:"rate_limited"},429);
  const mode=securityMode??checkMode??verifyMode??connectionMode??(mcpRoute?"mcp":"web");let id:string,alias:string|undefined,sharedAlias:string|undefined,manualPointerExpiry:number|undefined;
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
   return await dispatch(verifiedRequest,config,artifactAdmissionFor(verifiedRequest,env,config,async()=>true,undefined,keepCleanup),logExportAdmissionFor(verifiedRequest,env,config,async()=>true,undefined,keepCleanup));
  }
  if((deleteConnection||verifyConnection)&&!hex.test(supplied))return denied();
  if(match){id=match[1];if(!await safeEqual(supplied,await capability(env,id,mode)))return denied();}
  else if(hex.test(supplied)&&supplied!==env.PUBLIC_SESSION_KEY){
   // Revocation has a separate edge bucket, not the shared daily read/manual quota.
   if(!revoke&&!deleteConnection){const limited=await quota(env,"manual");if(limited)return limited;}
   alias=await manualAlias(env,supplied,"shared");sharedAlias=alias;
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
    if(!await checkDelegation(delegation,mode,supplied,saved as Stored,"circleci",true))return denied();
    const blocked=await quota(env,"read");if(blocked)return blocked;
    if(securityRead)return publicSecurityStatus(mode,"circleci",true);
    // Legacy locators require shared-first precedence resolution again.
    installFinalParent(delegation,request,mode,(stop,read)=>alias===sharedAlias?read(permanent,"https://public-session/connection"):finalManualRecord(env,sharedAlias!,alias!,stop,read),alias===sharedAlias?1:3,saved,true);
    const headers=new Headers(request.headers);headers.set("authorization","Bearer "+(mode==="mcp"?config.MCP_ACCESS_TOKEN:config.WEB_ACCESS_TOKEN));
    if(browserMcp){const target=new URL(request.url);target.pathname="/mcp";headers.delete("origin");headers.delete("x-znect-browser");return await dispatch(new Request(new Request(target,request),{headers}),config);}
    const verifiedRequest=new Request(request,{headers});
    const verify=async()=>{
      const current=await permanent.fetch("https://public-session/connection");
      if(!current.ok)return false;
      const record=await current.json<SavedConnection>();return record.envelope.iv===saved.envelope.iv;
    };
    return await dispatch(verifiedRequest,config,artifactAdmissionFor(verifiedRequest,env,config,verify,undefined,keepCleanup),logExportAdmissionFor(verifiedRequest,env,config,verify,undefined,keepCleanup));
   }
   if(connection.status!==401&&connection.status!==404)return json({error:"session_store_unavailable"},503);
   if(deleteConnection||verifyConnection)return denied();
   if(!pointer){if(allowLegacy&&(webRoute||mcpRoute)&&!revoke&&!deleteConnection&&!verifyConnection&&!checkConnection)return legacyRead(request,env,mode,supplied);return json({error:"bridge_key_not_registered_or_expired"},401);}if(!hex.test(pointer.id)||pointer.expires<=Date.now())return denied();id=pointer.id;manualPointerExpiry=pointer.expires;}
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
  if(!await checkDelegation(delegation,mode,supplied,stored,"circleci",false))return denied();
  const blocked=await quota(env,"read");if(blocked)return blocked;
  if(securityRead)return publicSecurityStatus(mode,"circleci",false,stored.expires);
  // Recheck manual alias precedence and exact pointer before the stored session.
  installFinalParent(delegation,request,mode,(stop,read)=>alias?finalManualRecord(env,sharedAlias!,alias,stop,read,{id,expires:manualPointerExpiry!}):read(object,"https://public-session/session"),alias?(alias===sharedAlias?3:5):1,stored,false);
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
  return await dispatch(request,config,artifactAdmissionFor(request,env,config,verify,stored.expires,keepCleanup),logExportAdmissionFor(request,env,config,verify,stored.expires,keepCleanup));
 }catch{return json({error:"session_unavailable"},503);}
}
