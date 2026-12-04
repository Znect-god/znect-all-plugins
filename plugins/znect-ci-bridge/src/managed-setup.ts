import {parsePublicGithubInput,type PublicGithubInput} from "./github-actions-config.mjs";
// Opt-in first-run setup for a NEW self-hosted Worker. No Cloudflare management API.
import { parseProjectRegistry,isCircleCiProjectSlug } from "./registry";
import { resolveCircleCiProject,listCircleCiRuns,CircleCiV3HttpError } from "./circleci-v3";
import { NetworkBudget,CircleCiRateLimitError } from "./network-budget";
import { safeEqual } from "./security";
import { setupHtml,manageHtml } from "./setup-ui";
import {initBrowserSessionStorage,browserSessionStorage} from "./browser-session";
import {discoveryInput,discoverCatalog,DiscoveryError} from "./project-discovery";
type Limiter={limit(options:{key:string}):Promise<{success:boolean}>};
export interface SetupEnv {
 ZNECT_SETUP_ADMIN_TOKEN?:string; SETUP_STORE?:DurableObjectNamespace;
 ZNECT_PROJECT_REGISTRY?:string; CIRCLECI_TOKEN?:string; WEB_ACCESS_TOKEN?:string; MCP_ACCESS_TOKEN?:string;
 ZNECT_GITHUB_ACTIONS_ENABLED?:string; ZNECT_GITHUB_ACTIONS_CREDENTIALS?:string; ZNECT_GITHUB_ACTIONS_BINARY_DOWNLOADS?:string;
 CIRCLECI_WEBHOOK_SECRET?:string; ZNECT_PRIVATE_RELAY_ENABLED?:string; ZNECT_RELAY_POLICY?:string; ZNECT_PRIVATE_RELAY_PILOT?:string;
 ZNECT_PRIVATE_RELAY_GITHUB_TOKEN?:string; API_RATE_LIMITER?:Limiter; MCP_RATE_LIMITER?:Limiter;
}
type Configuration={CIRCLECI_TOKEN:string;WEB_ACCESS_TOKEN:string;MCP_ACCESS_TOKEN?:string;ZNECT_PROJECT_REGISTRY:string};
type Encrypted={iv:string;data:string};
type Stored={config:Configuration;revision:string};
const enc=new TextEncoder();
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"}});
const secret=(v:unknown,min:number):v is string=>typeof v==="string"&&v.length>=min&&v.length<=512&&/^[!-~]+$/.test(v);
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
export function setupEnabled(env:SetupEnv){
 return typeof env.ZNECT_SETUP_ADMIN_TOKEN==="string"&&env.ZNECT_SETUP_ADMIN_TOKEN.length>0&&
 !env.CIRCLECI_TOKEN&&!env.WEB_ACCESS_TOKEN&&!env.MCP_ACCESS_TOKEN&&!env.CIRCLECI_WEBHOOK_SECRET&&
 env.ZNECT_GITHUB_ACTIONS_ENABLED===undefined&&env.ZNECT_GITHUB_ACTIONS_CREDENTIALS===undefined&&env.ZNECT_GITHUB_ACTIONS_BINARY_DOWNLOADS===undefined&&
 env.ZNECT_PROJECT_REGISTRY===undefined&&!Object.keys(env).some(k=>k.startsWith("ZNECT_PROJECT_REGISTRY_PART_")||k.startsWith("ZNECT_RELAY_POLICY_PART_"))&&
 !env.ZNECT_RELAY_POLICY&&!env.ZNECT_PRIVATE_RELAY_PILOT&&!env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN&&
 (!env.ZNECT_PRIVATE_RELAY_ENABLED||env.ZNECT_PRIVATE_RELAY_ENABLED==="false");
}
function parseLink(raw:unknown,host:string){
 if(typeof raw!=="string"||raw.length>1024)throw Error("invalid_link");
 let u:URL;try{u=new URL(raw);}catch{throw Error("invalid_link");}
 if(u.protocol!=="https:"||u.hostname!==host||u.username||u.password||u.port||u.hash)throw Error("invalid_link");
 return u;
}
export function normalizeRepository(raw:unknown){
 const u=parseLink(raw,"github.com");
 const match=/^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/?$/.exec(u.pathname);
 if(!match||u.search||[match[1],match[2]].some(v=>v==="."||v===".."))throw Error("invalid_repository");
 const name=match[2].replace(/\.git$/,"");
 if(!name||name==="."||name==="..")throw Error("invalid_repository");
 return match[1]+"/"+name;
}
export function normalizeCircleProject(raw:unknown){
 if(typeof raw!=="string")throw Error("invalid_circleci_project");
 if(isCircleCiProjectSlug(raw))return raw;
 const u=parseLink(raw,"app.circleci.com");
 const match=/^\/(?:pipelines|settings\/project)\/(github|gh|circleci)\/([^/]+)\/([^/]+)\/?$/.exec(u.pathname);
 if(!match)throw Error("use_exact_circleci_slug");
 const slug=(match[1]==="github"?"gh":match[1])+"/"+match[2]+"/"+match[3];
 if(!isCircleCiProjectSlug(slug))throw Error("invalid_circleci_project");
 return slug;
}
export function validateSetup(value:unknown,combined:boolean,admin:string):Configuration{
 if(!object(value)||Object.keys(value).some(k=>!["circleToken","webToken","mcpToken","projects"].includes(k))||!secret(value.circleToken,8)||!secret(value.webToken,32)||!Array.isArray(value.projects)||value.projects.length<1||value.projects.length>10)throw Error("invalid_setup");
 if(combined?!secret(value.mcpToken,32):value.mcpToken!==undefined)throw Error("invalid_setup");
 if(new Set([admin,value.circleToken,value.webToken,...(combined?[value.mcpToken]:[])]).size!==(combined?4:3))throw Error("tokens_must_be_distinct");
 const projects=value.projects.map((p,i)=>{
  if(!object(p)||Object.keys(p).some(k=>!["name","repository","circleProject"].includes(k))||typeof p.name!=="string")throw Error("invalid_project");
  const repository=normalizeRepository(p.repository),slug=normalizeCircleProject(p.circleProject);
  if(/^(?:gh|github)\//.test(slug)&&slug.split("/").slice(1).join("/").toLowerCase()!==repository.toLowerCase())throw Error("repository_slug_mismatch");
  return {id:"project-"+(i+1),name:p.name.trim(),repositories:[{fullName:repository}],components:[],connections:[{id:"circleci",provider:"circleci",projectSlug:slug}]};
 });
 if(new Set(projects.map(p=>p.repositories[0].fullName.toLowerCase())).size!==projects.length)throw Error("duplicate_repository");
 const registry=JSON.stringify({version:1,projects});
 parseProjectRegistry(registry);
 return {CIRCLECI_TOKEN:value.circleToken,WEB_ACCESS_TOKEN:value.webToken,...(combined?{MCP_ACCESS_TOKEN:value.mcpToken as string}:{}),ZNECT_PROJECT_REGISTRY:registry};
}
export function validateUpdate(value:unknown,combined:boolean,admin:string,current:Configuration){
 if(!object(value)||Object.keys(value).some(k=>!["revision","projects","removeIds","circleToken","webToken","mcpToken"].includes(k))||!Array.isArray(value.projects)||value.projects.length<1||value.projects.length>200||!Array.isArray(value.removeIds)||value.removeIds.some(v=>typeof v!=="string"))throw Error("invalid_update");
 const old=parseProjectRegistry(current.ZNECT_PROJECT_REGISTRY).projects,oldById=new Map(old.map(p=>[p.id,p]));
 if(old.some(p=>p.repositories.length!==1||p.components.length!==0||p.connections.length!==1||p.connections[0].id!=="circleci"||p.connections[0].provider!=="circleci"))throw Error("complex_registry_not_supported");
 const circleToken=value.circleToken===undefined?current.CIRCLECI_TOKEN:value.circleToken;
 const webToken=value.webToken===undefined?current.WEB_ACCESS_TOKEN:value.webToken;
 const mcpToken=value.mcpToken===undefined?current.MCP_ACCESS_TOKEN:value.mcpToken;
 if(!secret(circleToken,8)||!secret(webToken,32)||(combined?!secret(mcpToken,32):mcpToken!==undefined)||new Set([admin,circleToken,webToken,...(combined?[mcpToken]:[])]).size!==(combined?4:3))throw Error("invalid_tokens");
 const seen=new Set<string>();
 const projects=value.projects.map(p=>{
  if(!object(p)||Object.keys(p).some(k=>!["id","name","repository","circleProject"].includes(k))||typeof p.name!=="string")throw Error("invalid_project");
  const id=p.id===undefined?"project-"+crypto.randomUUID():p.id;
  if(typeof id!=="string"||(p.id!==undefined&&!oldById.has(id))||seen.has(id))throw Error("invalid_id");
  seen.add(id);
  const repository=normalizeRepository(p.repository),slug=normalizeCircleProject(p.circleProject);
  if(/^(?:gh|github)\//.test(slug)&&slug.split("/").slice(1).join("/").toLowerCase()!==repository.toLowerCase())throw Error("repository_slug_mismatch");
  return {id,name:p.name.trim(),repositories:[{fullName:repository}],components:[],connections:[{id:"circleci",provider:"circleci",projectSlug:slug}]};
 });
 const missing=old.filter(p=>!seen.has(p.id)).map(p=>p.id),removed=new Set(value.removeIds);
 if(removed.size!==value.removeIds.length||missing.length!==removed.size||missing.some(id=>!removed.has(id)))throw Error("explicit_removal_required");
 if(new Set(projects.map(p=>p.repositories[0].fullName.toLowerCase())).size!==projects.length)throw Error("duplicate_repository");
 const registry=JSON.stringify({version:1,projects});
 const parsed=parseProjectRegistry(registry);
 const verify=parsed.projects.filter(p=>{
  const before=oldById.get(p.id);
  return circleToken!==current.CIRCLECI_TOKEN||!before||before.repositories[0].fullName!==p.repositories[0].fullName||before.connections[0].projectSlug!==p.connections[0].projectSlug;
 });
 if(verify.length>10)throw Error("verification_batch_limit");
 return {config:{CIRCLECI_TOKEN:circleToken,WEB_ACCESS_TOKEN:webToken,...(combined?{MCP_ACCESS_TOKEN:mcpToken as string}:{}),ZNECT_PROJECT_REGISTRY:registry},verify};
}
async function digest(text:string){
 return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(text))),v=>v.toString(16).padStart(2,"0")).join("");
}
export class VerificationError extends Error {
 readonly code:string;readonly httpStatus:number|null;readonly retryAfterSeconds:number|null;
 constructor(readonly projectNumber:number,readonly stage:"project"|"runs",e:unknown){
  super("CircleCI project verification failed");
  this.httpStatus=e instanceof CircleCiV3HttpError?e.status:e instanceof CircleCiRateLimitError?429:null;
  this.retryAfterSeconds=e instanceof CircleCiRateLimitError?e.retryAfterSeconds:null;
  const msg=e instanceof Error?e.message:"";
  this.code=this.httpStatus===401?"circleci_token_invalid":this.httpStatus===403?"circleci_access_denied":this.httpStatus===404?"circleci_not_found":this.httpStatus===429?"rate_limited":this.httpStatus===400?"circleci_request_rejected":this.httpStatus!==null?"circleci_upstream_error":/pagination|cursor/i.test(msg)?"circleci_pagination_invalid":/identity|ownership|does not belong|mismatch/i.test(msg)?"circleci_identity_invalid":"circleci_verification_failed";
 }
}
export async function verifyProjects(config:Configuration,projects:ReturnType<typeof parseProjectRegistry>["projects"]){
 const budget=new NetworkBudget({requests:45,bytes:4*1024*1024,ms:45000});
 const all=parseProjectRegistry(config.ZNECT_PROJECT_REGISTRY).projects;
 for(const p of projects){
  const slug=p.connections[0].projectSlug!,number=all.findIndex(row=>row.id===p.id)+1;
  let id:string;
  try{id=(await resolveCircleCiProject(config.CIRCLECI_TOKEN,slug,budget)).id;}
  catch(e){throw new VerificationError(number,"project",e);}
  try{await listCircleCiRuns(config.CIRCLECI_TOKEN,id,1,budget,slug);}
  catch(e){throw new VerificationError(number,"runs",e);}
 }
}
async function key(admin:string){
 return crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",enc.encode("znect-setup-v1\0"+admin)),{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
const b64=(b:Uint8Array)=>btoa(Array.from(b,x=>String.fromCharCode(x)).join(""));
const bytes=(s:string)=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
export async function seal(config:Configuration,admin:string):Promise<Encrypted>{
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const data=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode("znect-setup-v1")},await key(admin),enc.encode(JSON.stringify(config)));
 return {iv:b64(iv),data:b64(new Uint8Array(data))};
}
export async function unseal(value:Encrypted,admin:string):Promise<Configuration>{
 const raw=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes(value.iv),additionalData:enc.encode("znect-setup-v1")},await key(admin),bytes(value.data));
 const config=JSON.parse(new TextDecoder().decode(raw)) as Configuration;
 if(!secret(config.CIRCLECI_TOKEN,8)||!secret(config.WEB_ACCESS_TOKEN,32)||(config.MCP_ACCESS_TOKEN!==undefined&&!secret(config.MCP_ACCESS_TOKEN,32)))throw Error("invalid_stored_configuration");
 parseProjectRegistry(config.ZNECT_PROJECT_REGISTRY);
 return config;
}
// Independent public GitHub Web payload. Legacy managed configuration cannot
// decrypt this record, even given the same locator key; no fake CircleCI PAT.
const githubSessionDomain=(mode:"web"|"mcp",saved=false)=>"znect-public-github-"+mode+(saved?"-saved":"")+"-v1";
export async function sealGithubSession(value:PublicGithubInput,admin:string,mode:"web"|"mcp"="web",saved=false):Promise<Encrypted>{
 const GITHUB_SESSION_DOMAIN=githubSessionDomain(mode,saved);
 const config=parsePublicGithubInput(value),iv=crypto.getRandomValues(new Uint8Array(12));
 const data=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(GITHUB_SESSION_DOMAIN)},await key(GITHUB_SESSION_DOMAIN+"\0"+admin),enc.encode(JSON.stringify(config)));
 return {iv:b64(iv),data:b64(new Uint8Array(data))};
}
export async function unsealGithubSession(value:Encrypted,admin:string,mode:"web"|"mcp"="web",saved=false):Promise<PublicGithubInput>{
 const GITHUB_SESSION_DOMAIN=githubSessionDomain(mode,saved);
 const raw=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes(value.iv),additionalData:enc.encode(GITHUB_SESSION_DOMAIN)},await key(GITHUB_SESSION_DOMAIN+"\0"+admin),bytes(value.data));
 return parsePublicGithubInput(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw)));
}
// No public route forwards arbitrary requests to this object. Ciphertext only.
export class SetupConfigurationStore {
 private readonly sql:SqlStorage;
 constructor(state:DurableObjectState){
  this.sql=state.storage.sql;
  this.sql.exec("CREATE TABLE IF NOT EXISTS setup_config (id INTEGER PRIMARY KEY CHECK(id=1), ciphertext TEXT NOT NULL)");
  initBrowserSessionStorage(this.sql);
 }
 async fetch(request:Request){
  if(new URL(request.url).pathname.startsWith("/browser-session/"))return browserSessionStorage(request,this.sql);
  if(new URL(request.url).pathname!=="/configuration")return new Response(null,{status:404});
  if(request.method==="GET"){
   const row=this.sql.exec("SELECT ciphertext FROM setup_config WHERE id=1").toArray()[0];
   return row?new Response(String(row.ciphertext),{headers:{"content-type":"application/json"}}):new Response(null,{status:404});
  }
  if(request.method!=="POST"&&request.method!=="PUT")return new Response(null,{status:405});
  const body=await request.text();
  if(body.length>100000)return new Response(null,{status:413});
  let v:unknown;try{v=JSON.parse(body);}catch{return new Response(null,{status:400});}
  const validEnvelope=(e:unknown)=>object(e)&&Object.keys(e).length===2&&typeof e.iv==="string"&&/^[A-Za-z0-9+/]{16}$/.test(e.iv)&&typeof e.data==="string"&&/^[A-Za-z0-9+/]+=*$/.test(e.data);
  if(request.method==="POST"){
   if(!validEnvelope(v))return new Response(null,{status:400});
   const inserted=this.sql.exec("INSERT OR IGNORE INTO setup_config (id,ciphertext) VALUES (1,?) RETURNING id",body).toArray();
   return new Response(null,{status:inserted.length===1?201:409});
  }
  if(!object(v)||Object.keys(v).length!==2||typeof v.expected!=="string"||!/^[a-f0-9]{64}$/.test(v.expected)||!validEnvelope(v.envelope))return new Response(null,{status:400});
  const old=this.sql.exec("SELECT ciphertext FROM setup_config WHERE id=1").toArray()[0];
  if(!old||await digest(String(old.ciphertext))!==v.expected)return new Response(null,{status:409});
  const changed=this.sql.exec("UPDATE setup_config SET ciphertext=? WHERE id=1 AND ciphertext=? RETURNING id",JSON.stringify(v.envelope),String(old.ciphertext)).toArray();
  return new Response(null,{status:changed.length===1?204:409});
 }
}
function stub(env:SetupEnv){
 if(!secret(env.ZNECT_SETUP_ADMIN_TOKEN,32)||!env.SETUP_STORE)throw Error("setup_not_provisioned");
 return env.SETUP_STORE.get(env.SETUP_STORE.idFromName("configuration-v1"));
}
export async function managedConfiguration(env:SetupEnv):Promise<Stored|null>{
 const r=await stub(env).fetch("https://setup-store/configuration");
 if(r.status===404)return null;
 if(!r.ok)throw Error("setup_store_unavailable");
 const raw=await r.text();
 return {config:await unseal(JSON.parse(raw) as Encrypted,env.ZNECT_SETUP_ADMIN_TOKEN!),revision:await digest(raw)};
}
async function boundedBody(request:Request){
 if(!request.body)throw Error("invalid_setup");
 const reader=request.body.getReader(),chunks:Uint8Array[]=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>98304){await reader.cancel();throw Error("body_limit");}chunks.push(value);}}finally{reader.releaseLock();}
 const joined=new Uint8Array(total);let offset=0;for(const c of chunks){joined.set(c,offset);offset+=c.length;}
 return JSON.parse(new TextDecoder().decode(joined));
}
export async function setupRequest(request:Request,env:SetupEnv,combined:boolean,current:Stored|null):Promise<Response>{
 const url=new URL(request.url),path=url.pathname;
 const html=(body:string)=>new Response(body,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer","content-security-policy":"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}});
 if(request.method==="GET"&&path==="/setup")return current?Response.redirect(url.origin+"/",303):html(setupHtml(combined));
 if(request.method==="GET"&&path==="/setup/manage")return current?html(manageHtml(combined)):Response.redirect(url.origin+"/setup",303);
 if(!["/setup/complete","/setup/manage/read","/setup/manage/save","/setup/discover"].includes(path)||request.method!=="POST")return json({error:"not_found"},404);
 if(path==="/setup/complete"&&current)return json({error:"already_configured"},409);
 if(path!=="/setup/complete"&&path!=="/setup/discover"&&!current)return json({error:"setup_required"},409);
 if(url.protocol!=="https:"||request.headers.get("origin")!==url.origin||!/^application\/json(?:;|$)/i.test(request.headers.get("content-type")||""))return json({error:"invalid_request"},403);
 const limiter=env.API_RATE_LIMITER||env.MCP_RATE_LIMITER;
 if(!limiter)return json({error:"setup_not_provisioned"},503);
 const supplied=/^Bearer (.+)$/.exec(request.headers.get("authorization")||"")?.[1]||"";
 const authorized=secret(supplied,32)&&await safeEqual(supplied,env.ZNECT_SETUP_ADMIN_TOKEN!);
 try{if(!(await limiter.limit({key:authorized?"setup-admin":"setup-ip-"+await digest(request.headers.get("cf-connecting-ip")||"unknown")})).success)return json({error:"rate_limited"},429);}catch{return json({error:"setup_not_provisioned"},503);}
 if(!authorized)return json({error:"unauthorized"},401);
 if(path==="/setup/discover"){
  let input:ReturnType<typeof discoveryInput>;
  try{input=discoveryInput(await boundedBody(request));}catch{return json({error:"invalid_discovery"},400);}
  const token=input.circleToken??current?.config.CIRCLECI_TOKEN;
  if(!secret(token,8)||token===supplied||token===current?.config.WEB_ACCESS_TOKEN||token===current?.config.MCP_ACCESS_TOKEN)return json({error:"invalid_discovery"},400);
  try{return json(await discoverCatalog(token,input,{...current?.config,ZNECT_SETUP_ADMIN_TOKEN:supplied}));}
  catch(e){if(e instanceof DiscoveryError)return json({error:e.code,stage:e.stage,upstream_status:e.httpStatus},e.httpStatus===429?429:422);return json({error:"circleci_discovery_failed"},422);}
 }
 if(path==="/setup/manage/read"&&current){
  const projects=parseProjectRegistry(current.config.ZNECT_PROJECT_REGISTRY).projects.map(p=>({id:p.id,name:p.name,repository:"https://github.com/"+p.repositories[0].fullName,circleProject:p.connections[0].projectSlug}));
  return json({revision:current.revision,projects,combined});
 }
 let config:Configuration,verify:ReturnType<typeof parseProjectRegistry>["projects"];
 try{
  const body=await boundedBody(request);
  if(current){
   if(!object(body)||body.revision!==current.revision)return json({error:"stale_configuration"},409);
   const update=validateUpdate(body,combined,env.ZNECT_SETUP_ADMIN_TOKEN!,current.config);
   config=update.config;verify=update.verify;
  }else{
   config=validateSetup(body,combined,env.ZNECT_SETUP_ADMIN_TOKEN!);
   verify=parseProjectRegistry(config.ZNECT_PROJECT_REGISTRY).projects;
  }
 }catch(e){return json({error:e instanceof Error&&e.message==="verification_batch_limit"?"verification_batch_limit":"invalid_configuration"},400);}
 try{await verifyProjects(config,verify);}catch(e){if(e instanceof VerificationError)return json({error:e.code,project_number:e.projectNumber,stage:e.stage,upstream_status:e.httpStatus},e.httpStatus===429?429:422);return json({error:"circleci_verification_failed"},422);}
 try{
  const envelope=await seal(config,env.ZNECT_SETUP_ADMIN_TOKEN!);
  const r=await stub(env).fetch("https://setup-store/configuration",{method:current?"PUT":"POST",body:JSON.stringify(current?{expected:current.revision,envelope}:envelope)});
  if(r.status===409)return json({error:current?"stale_configuration":"already_configured"},409);
  if(r.status!==(current?204:201))return json({error:"setup_store_unavailable"},503);
  return json({configured:true,next:"/"},current?200:201);
 }catch{return json({error:"setup_store_unavailable"},503);}
}
export async function resolveSetup<T extends SetupEnv>(request:Request,env:T,combined:boolean):Promise<{env:T;response?:Response;managed?:boolean}>{
 const url=new URL(request.url);
 const setupPath=url.pathname==="/setup"||url.pathname.startsWith("/setup/");
 if(!setupEnabled(env))return setupPath?{env,response:json({error:"not_found"},404)}:{env};
 try{
  const config=await managedConfiguration(env);
  if(setupPath)return {env,response:await setupRequest(request,env,combined,config)};
  if(!config){
   if(request.method==="GET"&&(url.pathname==="/"||combined&&url.pathname==="/connect/mcp"))return {env,response:Response.redirect(url.origin+"/setup",303)};
   if(url.pathname==="/health")return {env};
   return {env,response:json({error:"setup_required"},503)};
  }
  // Existing event store uses deployment-time registry: no webhook/relay in managed mode.
  if(url.pathname==="/webhooks/circleci")return {env,response:json({error:"webhook_not_configured"},503)};
  return {env:{...env,...config.config},managed:true};
 }catch{return {env,response:json({error:"setup_unavailable"},503)};}
}
