// Optional browser-native download. This is a narrow POST handoff, not a
// credential URL, new provider API, or alternative authorization system.
// Internal gate arguments never originate in request headers or query strings.
import {boundedQuotaJson} from "./artifact-admission";
import {validBinaryArtifactPath,safeEqual} from "./security";
import {readConfigText,loadProjectRegistry} from "./registry";
import {resolveGithubActionsConnection} from "./github-actions-config.mjs";
const TTL=60_000,MAX_FORM=12_288,MAX_TICKET=8192;
const enc=new TextEncoder(),hex=/^[a-f0-9]{64}$/,ids=/^[a-z0-9][a-z0-9-]{1,62}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const issuePath="/artifact-transfer/ticket",redeemPath="/artifact-transfer/redeem";
export const NATIVE_ARTIFACT_INFO={format:"native-post-v1",issue_path:issuePath,redeem_path:redeemPath,expires_in_seconds:60,one_use:true,resume_supported:false} as const;
type CircleSelection={project_id:string;connection_id:string;job_id:string;artifact_path:string;execution:number|null};
type GithubSelection={provider:"github-actions";project_id:string;connection_id:string;artifact_id:string};
type Selection=CircleSelection|GithubSelection;
type CatalogHint={snapshot:string;offset:number};
function githubSelection(s:Selection):s is GithubSelection{return "provider" in s&&s.provider==="github-actions";}
type Auth={mode:"bearer"|"cookie";value:string};
type Ticket={id:string;expires:number;scope:Selection;auth:Auth;binding:string};
export type NativeArtifactGate={expected?:string;capture?:(binding:string)=>void;github?:GithubSelection};
type GateEnv={CIRCLECI_TOKEN?:string;WEB_ACCESS_TOKEN?:string;MCP_ACCESS_TOKEN?:string;ZNECT_SETUP_ADMIN_TOKEN?:string;CIRCLECI_WEBHOOK_SECRET?:string;ZNECT_PROJECT_REGISTRY?:string;ZNECT_GITHUB_ACTIONS_ENABLED?:string;ZNECT_GITHUB_ACTIONS_CREDENTIALS?:string};
type Dispatch=(request:Request,gate:NativeArtifactGate)=>Promise<Response>;
type Options={secret:string;namespace:DurableObjectNamespace;edition:"public"|"standard";dispatch:Dispatch};
const json=(status:number,data:Record<string,unknown>)=>Response.json(data,{status,headers:{"cache-control":"private, no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff","content-security-policy":"default-src 'none'; frame-ancestors 'none'"}});
const denied=()=>json(403,{error:"native_artifact_denied"});
type NativeStage="issue_scope"|"issue_catalog"|"issue_seal"|"redeem_parse"|"redeem_consume"|"redeem_dispatch";
const unavailable=(stage:NativeStage)=>json(503,{error:"native_artifact_unavailable",stage});
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const asHex=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
const b64=(bytes:Uint8Array)=>btoa(Array.from(bytes,b=>String.fromCharCode(b)).join("")).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0));
const sha=async(s:string)=>asHex(await crypto.subtle.digest("SHA-256",enc.encode(s)));
export function isNativeArtifactRoute(request:Request){return [issuePath,redeemPath].includes(new URL(request.url).pathname);}
export function nativeArtifactConfigured(flag:string|undefined,secret:string|undefined,ns:DurableObjectNamespace|undefined):boolean{
 return flag==="true"&&typeof secret==="string"&&hex.test(secret)&&!!ns;
}
export async function nativeArtifactGate(gate:NativeArtifactGate|undefined,env:GateEnv,secret:string):Promise<boolean>{
 if(!gate)return true;
 try{
  if(!env.WEB_ACCESS_TOKEN||[env.CIRCLECI_TOKEN,env.WEB_ACCESS_TOKEN,env.MCP_ACCESS_TOKEN,env.ZNECT_SETUP_ADMIN_TOKEN,env.CIRCLECI_WEBHOOK_SECRET].includes(secret))return false;
  const registry=readConfigText(env,"ZNECT_PROJECT_REGISTRY");
  let parts:unknown[];
  if(gate.github){
   if(env.ZNECT_GITHUB_ACTIONS_ENABLED!=="true")return false;
   const scope=gate.github,config=resolveGithubActionsConnection(loadProjectRegistry(registry),env.ZNECT_GITHUB_ACTIONS_CREDENTIALS,scope.project_id,scope.connection_id,[secret,env.CIRCLECI_TOKEN,env.WEB_ACCESS_TOKEN,env.MCP_ACCESS_TOKEN,env.ZNECT_SETUP_ADMIN_TOKEN,env.CIRCLECI_WEBHOOK_SECRET]);
   parts=["native-artifact-github-binding-v1",config.repositoryId,config.token,env.WEB_ACCESS_TOKEN,registry,scope.project_id,scope.connection_id,scope.artifact_id];
  }else{
   if(!env.CIRCLECI_TOKEN)return false;
   parts=["native-artifact-binding-v1",env.CIRCLECI_TOKEN,env.WEB_ACCESS_TOKEN,registry];
  }
  const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const binding=asHex(await crypto.subtle.sign("HMAC",key,enc.encode(JSON.stringify(parts))));
  if(gate.expected&&!await safeEqual(binding,gate.expected))return false;
  gate.capture?.(binding);return true;
 }catch{return false;}
}
function selection(v:unknown):Selection{
 if(record(v)&&v.provider==="github-actions"){
  if(Object.keys(v).sort().join(",")!=="artifact_id,connection_id,project_id,provider"||typeof v.project_id!=="string"||!ids.test(v.project_id)||typeof v.connection_id!=="string"||!ids.test(v.connection_id)||typeof v.artifact_id!=="string"||!/^gha-artifact:[1-9][0-9]*:[1-9][0-9]*$/.test(v.artifact_id)||v.artifact_id.split(":").slice(1).some(x=>!Number.isSafeInteger(Number(x))||String(Number(x))!==x))throw Error("invalid selection");
  return v as GithubSelection;
 }
 if(!record(v)||Object.keys(v).sort().join(",")!=="artifact_path,connection_id,execution,job_id,project_id"||
 typeof v.project_id!=="string"||!ids.test(v.project_id)||typeof v.connection_id!=="string"||!ids.test(v.connection_id)||
 typeof v.job_id!=="string"||!uuid.test(v.job_id)||typeof v.artifact_path!=="string"||!validBinaryArtifactPath(v.artifact_path)||
 !(v.execution===null||typeof v.execution==="number"&&Number.isSafeInteger(v.execution)&&v.execution>=0&&v.execution<=10000))throw Error("invalid selection");
 return v as Selection;
}
// The page hint is untrusted metadata, not authorization. It is used only
// to independently reread the exact page at ticket issuance, never sealed.
function issueSelection(v:unknown):{scope:Selection;catalog?:CatalogHint}{
 if(!record(v)||!Object.hasOwn(v,"catalog"))return {scope:selection(v)};
 const {catalog,...identity}=v;
 const scope=selection(identity);
 if(githubSelection(scope)||!record(catalog)||Object.keys(catalog).sort().join(",")!=="offset,snapshot"||
 typeof catalog.snapshot!=="string"||!hex.test(catalog.snapshot)||typeof catalog.offset!=="number"||
 !Number.isSafeInteger(catalog.offset)||catalog.offset<0||catalog.offset>=1000||catalog.offset%40!==0)throw Error("invalid catalog hint");
 return {scope,catalog:{snapshot:catalog.snapshot,offset:catalog.offset}};
}
function cookie(request:Request):string|null{
 const prefix="__Host-znect-web-session=",v=(request.headers.get("cookie")??"").split(";").map(s=>s.trim()).filter(s=>s.startsWith(prefix)).map(s=>s.slice(prefix.length));
 return v.length===1&&hex.test(v[0])?v[0]:null;
}
function authValue(request:Request,edition:Options["edition"]):Auth|null{
 const header=request.headers.get("authorization");
 if(header!==null){
  const value=/^Bearer ([!-~]{1,600})$/.exec(header)?.[1];
  return value?{mode:"bearer",value}:null;
 }
 if(edition!=="standard"||request.headers.get("x-znect-browser")!=="1")return null;
 const value=cookie(request);return value?{mode:"cookie",value}:null;
}
async function key(secret:string){
 return crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",enc.encode("znect-native-artifact-key-v1\0"+secret)),{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
const aad=(url:URL,edition:Options["edition"])=>enc.encode("znect-native-artifact-v1\0"+edition+"\0"+url.origin);
async function seal(value:Ticket,url:URL,o:Options){
 const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(url,o.edition)},await key(o.secret),enc.encode(JSON.stringify(value)));
 return "v1."+b64(iv)+"."+b64(new Uint8Array(cipher));
}
async function unseal(raw:string,url:URL,o:Options):Promise<Ticket>{
 if(raw.length>MAX_TICKET||!/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/.test(raw))throw Error("ticket");
 const [,iv,data]=raw.split(".");
 const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(iv),additionalData:aad(url,o.edition)},await key(o.secret),unb64(data));
 const v:unknown=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(plain)),now=Date.now();
 if(!record(v)||Object.keys(v).sort().join(",")!=="auth,binding,expires,id,scope"||
 typeof v.id!=="string"||!hex.test(v.id)||typeof v.binding!=="string"||!hex.test(v.binding)||
 typeof v.expires!=="number"||!Number.isSafeInteger(v.expires)||v.expires<=now||v.expires>now+TTL||
 !record(v.auth)||Object.keys(v.auth).sort().join(",")!=="mode,value"||typeof v.auth.value!=="string"||
 !(v.auth.mode==="bearer"&&/^[!-~]{1,600}$/.test(v.auth.value)||o.edition==="standard"&&v.auth.mode==="cookie"&&hex.test(v.auth.value)))throw Error("ticket");
 return {...v,scope:selection(v.scope)} as Ticket;
}
async function formTicket(request:Request):Promise<string>{
 if(!/^application\/x-www-form-urlencoded(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")??""))throw Error("form");
 const reader=request.body?.getReader();if(!reader)throw Error("form");
 let raw="",n=0;const decoder=new TextDecoder("utf-8",{fatal:true});
 try{for(;;){const r=await reader.read();if(r.done)break;n+=r.value.byteLength;if(n>MAX_FORM){await reader.cancel();throw Error("form");}raw+=decoder.decode(r.value,{stream:true});}raw+=decoder.decode();}
 finally{reader.releaseLock();}
 // Only canonical ASCII ticket characters; no decoded aliases, extra fields or multipart.
 if(!/^ticket=v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/.test(raw))throw Error("form");
 return raw.slice(7);
}
function internal(request:Request,scope:Selection,auth:Auth,operation:"artifacts"|"artifact-download",catalog?:CatalogHint){
 const url=new URL(request.url),prefix=auth.mode==="cookie"?"/browser":"";
 url.pathname=prefix+(githubSelection(scope)?"/api/v1/github-actions/artifacts/"+scope.artifact_id+"/"+(operation==="artifacts"?"descriptor":"download"):"/api/v1/jobs/"+scope.job_id+"/"+operation);
 url.search="";url.searchParams.set("project_id",scope.project_id);url.searchParams.set("connection_id",scope.connection_id);
 if(!githubSelection(scope)){
  if(operation==="artifacts"){url.searchParams.set("download_info","descriptor-v1");if(catalog){url.searchParams.set("catalog_version","2");url.searchParams.set("catalog_limit","40");url.searchParams.set("catalog_offset",String(catalog.offset));url.searchParams.set("catalog_snapshot",catalog.snapshot);}}
  else{url.searchParams.set("artifact_path",scope.artifact_path);if(scope.execution!==null)url.searchParams.set("execution",String(scope.execution));}
 }
 const headers=new Headers({accept:operation==="artifacts"?"application/json":"application/octet-stream"});
 // Preserve only edge rate-limit identity and the exact origin; never forward
 // incoming cookies/credentials to another host or the storage provider.
 for(const name of ["cf-connecting-ip","origin","sec-fetch-site"]){const val=request.headers.get(name);if(val)headers.set(name,val);}
 if(auth.mode==="bearer")headers.set("authorization","Bearer "+auth.value);
 else{headers.set("x-znect-browser","1");headers.set("cookie","__Host-znect-web-session="+auth.value);}
 // This Request is dispatched in-process, never fetched. Workers with the
 // pinned compatibility date reject redirect:"error" at construction.
 // Manual mode plus the explicit response-status gates prevents forwarding.
 return new Request(url,{method:"GET",headers,signal:request.signal,redirect:"manual"});
}
function matching(data:unknown,scope:Selection,catalog?:CatalogHint){
 if(githubSelection(scope))return record(data)&&data.provider==="github-actions"&&data.project_id===scope.project_id&&data.connection_id===scope.connection_id&&data.read_only===true&&record(data.result)&&data.result.artifact_id===scope.artifact_id&&data.result.attempt===null&&data.result.job_id===null&&data.result.format==="github-zip-sha256-v1"&&typeof data.result.sha256==="string"&&/^[a-f0-9]{64}$/.test(data.result.sha256)&&typeof data.result.size==="number"&&Number.isSafeInteger(data.result.size)&&data.result.size>=22&&data.result.size<=3_000_000_000;
 if(!record(data)||data.job_id!==scope.job_id||data.project_id!==scope.project_id||data.connection_id!==scope.connection_id||
 data.read_only!==true||!record(data.artifact_transfer)||data.artifact_transfer.format!=="descriptor-v1"||!Array.isArray(data.artifact_transfer.candidates))return false;
 if(catalog){
  const page=data.artifact_catalog;
  if(data.response_truncated===true||!record(page)||page.format!=="artifact-catalog-v2"||page.snapshot!==catalog.snapshot||page.offset!==catalog.offset||page.page_limit!==40||page.provider_pagination_verified!==true||page.coverage!=="provider_pagination_end_observed"||page.selection_authority!==false||!Array.isArray(data.artifacts)||data.artifacts.length>40)return false;
  const rows=data.artifacts.filter(a=>record(a)&&a.path===scope.artifact_path&&(scope.execution===null||a.execution===scope.execution));
  if(rows.length!==1||(rows[0].execution??null)!==scope.execution)return false;
 }
 return data.artifact_transfer.candidates.filter(c=>record(c)&&c.artifact_path===scope.artifact_path&&c.execution===scope.execution).length===1;
}
export async function handleNativeArtifact(request:Request,o:Options):Promise<Response>{
 const url=new URL(request.url);
 if(request.method!=="POST")return json(405,{error:"native_artifact_post_required"});
 if(url.protocol!=="https:"||url.search||request.headers.get("origin")!==url.origin||
 request.headers.has("sec-fetch-site")&&request.headers.get("sec-fetch-site")!=="same-origin"||
 request.headers.has("range")||request.headers.has("if-range"))return denied();
 let stage:NativeStage=url.pathname===issuePath?"issue_scope":"redeem_parse";
 try{
  if(url.pathname===issuePath){
   if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")??""))return denied();
   const auth=authValue(request,o.edition);if(!auth)return json(401,{error:"native_artifact_auth_required"});
   let scope:Selection,catalog:CatalogHint|undefined;try{({scope,catalog}=issueSelection(await boundedQuotaJson(request,4096)));}catch{return json(400,{error:"invalid_artifact_identity"});}
   let binding="";stage="issue_catalog";
   const r=await o.dispatch(internal(request,scope,auth,"artifacts",catalog),{capture:value=>{binding=value;},...(githubSelection(scope)?{github:scope}:{})});
   if(!r.ok){await r.body?.cancel().catch(()=>{});return json(r.status===429?429:r.status===401?401:r.status===409?409:403,{error:"native_artifact_scope_unavailable"});}
   if(!hex.test(binding)||!matching(await r.json(),scope,catalog))return denied();
   stage="issue_seal";
   const id=asHex(crypto.getRandomValues(new Uint8Array(32)).buffer),expires=Date.now()+TTL;
   const ticket=await seal({id,expires,scope,auth:auth.mode==="cookie"?{mode:"cookie",value:await sha(auth.value)}:auth,binding},url,o);
   if(ticket.length>MAX_TICKET)return denied();
   return json(201,{format:"native-post-v1",ticket,expires_in_seconds:60});
  }
  if(url.pathname!==redeemPath||request.headers.has("authorization")||request.headers.has("x-znect-browser"))return denied();
  let ticket:Ticket;try{ticket=await unseal(await formTicket(request),url,o);}catch{return denied();}
  let auth=ticket.auth;
  if(auth.mode==="cookie"){
   const value=cookie(request);if(!value||!await safeEqual(await sha(value),auth.value))return denied();
   auth={mode:"cookie",value};
  }
  // Atomic one-use consumption before normal authorization/transfer. A
  // failed redemption is not reusable. Expired records are pruned and bounded.
  stage="redeem_consume";
  const ns=o.namespace,stub=ns.get(ns.idFromName("global-daily-v1"));
  const used=await stub.fetch("https://public-quota/native-ticket-consume",{method:"POST",body:JSON.stringify({id:ticket.id,expires:ticket.expires})});
  if(used.status!==204){await used.body?.cancel().catch(()=>{});return used.status===409?json(409,{error:"native_ticket_already_used"}):used.status===429?json(429,{error:"native_ticket_limit"}):unavailable(stage);}
  if(Date.now()>=ticket.expires)return denied();
  stage="redeem_dispatch";
  const response=await o.dispatch(internal(request,ticket.scope,auth,"artifact-download"),{expected:ticket.binding,...(githubSelection(ticket.scope)?{github:ticket.scope}:{})});
  // No redirect, no provider-specific error data. Never claim native resume:
  // browser retry must obtain another ticket, or use explicit REST Range.
  if(response.status!==200||response.headers.get("content-type")!=="application/octet-stream"){
   await response.body?.cancel().catch(()=>{});
   const out=json(response.status===429?429:response.status===401?401:response.status===403?403:502,{error:"native_artifact_download_unavailable"});
   const retry=response.headers.get("retry-after");if(retry&&/^\d{1,8}$/.test(retry))out.headers.set("retry-after",retry);
   return out;
  }
   // Preserve the actual FixedLengthStream response, avoiding a second wrapper
  // that could discard its known body length in a Workers runtime.
  response.headers.delete("etag");response.headers.set("accept-ranges","none");
  return response;
 }catch{return unavailable(stage);}
}
