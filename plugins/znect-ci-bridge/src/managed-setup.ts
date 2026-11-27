// Opt-in first-run setup for a NEW self-hosted Worker. No Cloudflare management API.
import { parseProjectRegistry,isCircleCiProjectSlug } from "./registry";
import { createCircleCiReadOnlyAdapter } from "./providers/circleci";
import { NetworkBudget } from "./network-budget";
import { safeEqual } from "./security";
import { setupHtml } from "./setup-ui";
type Limiter={limit(options:{key:string}):Promise<{success:boolean}>};
export interface SetupEnv {
 ZNECT_SETUP_ADMIN_TOKEN?:string; SETUP_STORE?:DurableObjectNamespace;
 ZNECT_PROJECT_REGISTRY?:string; CIRCLECI_TOKEN?:string; WEB_ACCESS_TOKEN?:string; MCP_ACCESS_TOKEN?:string;
 CIRCLECI_WEBHOOK_SECRET?:string; ZNECT_PRIVATE_RELAY_ENABLED?:string; ZNECT_RELAY_POLICY?:string; ZNECT_PRIVATE_RELAY_PILOT?:string;
 ZNECT_PRIVATE_RELAY_GITHUB_TOKEN?:string; API_RATE_LIMITER?:Limiter; MCP_RATE_LIMITER?:Limiter;
}
type Configuration={CIRCLECI_TOKEN:string;WEB_ACCESS_TOKEN:string;MCP_ACCESS_TOKEN?:string;ZNECT_PROJECT_REGISTRY:string};
type Encrypted={iv:string;data:string};
const enc=new TextEncoder();
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"}});
const secret=(v:unknown,min:number):v is string=>typeof v==="string"&&v.length>=min&&v.length<=512&&/^[!-~]+$/.test(v);
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
export function setupEnabled(env:SetupEnv){
 return typeof env.ZNECT_SETUP_ADMIN_TOKEN==="string"&&env.ZNECT_SETUP_ADMIN_TOKEN.length>0&&
 !env.CIRCLECI_TOKEN&&!env.WEB_ACCESS_TOKEN&&!env.MCP_ACCESS_TOKEN&&!env.CIRCLECI_WEBHOOK_SECRET&&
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
// No public route forwards arbitrary requests to this object. Ciphertext only.
export class SetupConfigurationStore {
 private readonly sql:SqlStorage;
 constructor(state:DurableObjectState){
  this.sql=state.storage.sql;
  this.sql.exec("CREATE TABLE IF NOT EXISTS setup_config (id INTEGER PRIMARY KEY CHECK(id=1), ciphertext TEXT NOT NULL)");
 }
 async fetch(request:Request){
  if(new URL(request.url).pathname!=="/configuration")return new Response(null,{status:404});
  if(request.method==="GET"){
   const row=this.sql.exec("SELECT ciphertext FROM setup_config WHERE id=1").toArray()[0];
   return row?new Response(String(row.ciphertext),{headers:{"content-type":"application/json"}}):new Response(null,{status:404});
  }
  if(request.method!=="POST")return new Response(null,{status:405});
  const body=await request.text();
  if(body.length>100000)return new Response(null,{status:413});
  let v:unknown;try{v=JSON.parse(body);}catch{return new Response(null,{status:400});}
  if(!object(v)||Object.keys(v).length!==2||typeof v.iv!=="string"||v.iv.length!==16||typeof v.data!=="string"||!/^[A-Za-z0-9+/]+=*$/.test(v.data))return new Response(null,{status:400});
  const inserted=this.sql.exec("INSERT OR IGNORE INTO setup_config (id,ciphertext) VALUES (1,?) RETURNING id",body).toArray();
  return new Response(null,{status:inserted.length===1?201:409});
 }
}
function stub(env:SetupEnv){
 if(!secret(env.ZNECT_SETUP_ADMIN_TOKEN,32)||!env.SETUP_STORE)throw Error("setup_not_provisioned");
 return env.SETUP_STORE.get(env.SETUP_STORE.idFromName("configuration-v1"));
}
export async function managedConfiguration(env:SetupEnv):Promise<Configuration|null>{
 const r=await stub(env).fetch("https://setup-store/configuration");
 if(r.status===404)return null;
 if(!r.ok)throw Error("setup_store_unavailable");
 return unseal(await r.json() as Encrypted,env.ZNECT_SETUP_ADMIN_TOKEN!);
}
async function boundedBody(request:Request){
 if(!request.body)throw Error("invalid_setup");
 const reader=request.body.getReader(),chunks:Uint8Array[]=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>32768){await reader.cancel();throw Error("body_limit");}chunks.push(value);}}finally{reader.releaseLock();}
 const joined=new Uint8Array(total);let offset=0;for(const c of chunks){joined.set(c,offset);offset+=c.length;}
 return JSON.parse(new TextDecoder().decode(joined));
}
export async function setupRequest(request:Request,env:SetupEnv,combined:boolean,configured:boolean):Promise<Response>{
 const url=new URL(request.url);
 if(request.method==="GET"&&url.pathname==="/setup"){
  if(configured)return Response.redirect(url.origin+"/",303);
  return new Response(setupHtml(combined),{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer","content-security-policy":"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}});
 }
 if(url.pathname!=="/setup/complete"||request.method!=="POST")return json({error:"not_found"},404);
 if(configured)return json({error:"already_configured"},409);
 if(url.protocol!=="https:"||request.headers.get("origin")!==url.origin||!/^application\/json(?:;|$)/i.test(request.headers.get("content-type")||""))return json({error:"invalid_request"},403);
 const limiter=env.API_RATE_LIMITER||env.MCP_RATE_LIMITER;
 if(!limiter)return json({error:"setup_not_provisioned"},503);
 try{if(!(await limiter.limit({key:"setup-first-run"})).success)return json({error:"rate_limited"},429);}catch{return json({error:"setup_not_provisioned"},503);}
 const supplied=/^Bearer (.+)$/.exec(request.headers.get("authorization")||"")?.[1]||"";
 if(!secret(supplied,32)||!await safeEqual(supplied,env.ZNECT_SETUP_ADMIN_TOKEN!))return json({error:"unauthorized"},401);
 let config:Configuration;
 try{config=validateSetup(await boundedBody(request),combined,env.ZNECT_SETUP_ADMIN_TOKEN!);}catch{return json({error:"invalid_configuration"},400);}
 try{
  const budget=new NetworkBudget({requests:30,bytes:4*1024*1024,ms:45000});
  for(const p of parseProjectRegistry(config.ZNECT_PROJECT_REGISTRY).projects){
   const c=p.connections[0],adapter=createCircleCiReadOnlyAdapter(config.CIRCLECI_TOKEN,c.projectSlug!,p.id,c.id,budget);
   await adapter.listRuns({projectId:p.id,connectionId:c.id},1);
  }
 }catch{return json({error:"circleci_verification_failed"},422);}
 try{
  const r=await stub(env).fetch("https://setup-store/configuration",{method:"POST",body:JSON.stringify(await seal(config,env.ZNECT_SETUP_ADMIN_TOKEN!))});
  if(r.status===409)return json({error:"already_configured"},409);
  if(r.status!==201)return json({error:"setup_store_unavailable"},503);
  return json({configured:true,next:"/"},201);
 }catch{return json({error:"setup_store_unavailable"},503);}
}
export async function resolveSetup<T extends SetupEnv>(request:Request,env:T,combined:boolean):Promise<{env:T;response?:Response}>{
 const url=new URL(request.url);
 const setupPath=url.pathname==="/setup"||url.pathname==="/setup/complete";
 if(!setupEnabled(env))return setupPath?{env,response:json({error:"not_found"},404)}:{env};
 try{
  const config=await managedConfiguration(env);
  if(setupPath)return {env,response:await setupRequest(request,env,combined,config!==null)};
  if(!config){
   if(request.method==="GET"&&(url.pathname==="/"||combined&&url.pathname==="/connect/mcp"))return {env,response:Response.redirect(url.origin+"/setup",303)};
   if(url.pathname==="/health")return {env};
   return {env,response:json({error:"setup_required"},503)};
  }
  // Existing event store uses deployment-time registry: no webhook/relay in managed mode.
  if(url.pathname==="/webhooks/circleci")return {env,response:json({error:"webhook_not_configured"},503)};
  return {env:{...env,...config}};
 }catch{return {env,response:json({error:"setup_unavailable"},503)};}
}
