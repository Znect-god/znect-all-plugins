// Owner-approved one-time NEW isolated Worker. No billing changes, no KV,
// production bindings, existing-worker replacement, or arbitrary CLI commands.
import {execFileSync} from "node:child_process";
import {mkdtempSync,writeFileSync,rmSync,readdirSync,readFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {randomBytes} from "node:crypto";
import {stagingWorker} from "./oauth-staging-preflight.mjs";
export const stagingSource="3efe10b6123f9c83d7c579e4885e019237963602";
export const createRequestId="e6-oauth-staging-admin-token-20261205";
export const stagingOrigin="https://"+stagingWorker+".znect699.workers.dev";
export const stagingRateIds=["2026120521","2026120522"];
const hex=/^[a-f0-9]{32}$/i,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function isStagingCreate(value){
 // Grant consumed successfully in CI 47445527042; no further create authorized.
 return false;
}
export function stagingConfig(main){
 if(typeof main!=="string"||!main.startsWith("/")||!main.endsWith("/src/public-worker.ts"))throw Error("Invalid staging source path");
 return {name:stagingWorker,main,compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat","enable_request_signal","global_fetch_strictly_public"],
 workers_dev:true,preview_urls:false,observability:{enabled:false},vars:{ZNECT_PUBLIC_SOURCE_SHA:stagingSource,PUBLIC_OAUTH_ENABLED:"true",PUBLIC_OAUTH_ORIGIN:stagingOrigin,PUBLIC_OAUTH_STORAGE:"durable-object",PUBLIC_OAUTH_CLIENT_IDS:JSON.stringify(["https://chatgpt.com/oauth/client.json"]),PUBLIC_GITHUB_ACTIONS_ENABLED:"true",PUBLIC_GITHUB_ACTIONS_MCP_ENABLED:"true"},
 durable_objects:{bindings:[{name:"PUBLIC_SESSION_STORE",class_name:"PublicSessionStore"},{name:"PUBLIC_QUOTA_STORE",class_name:"PublicQuotaStore"}]},
 migrations:[{tag:"public-v1",new_sqlite_classes:["PublicSessionStore"]},{tag:"public-v2",new_sqlite_classes:["PublicQuotaStore"]}],
 ratelimits:stagingRateIds.map((namespace_id,i)=>({name:i===0?"PUBLIC_ADMISSION_LIMITER":"PUBLIC_READ_LIMITER",namespace_id,simple:{limit:60,period:60}}))};
}
function cloudGet({account,token},fetcher=fetch){
 if(!hex.test(account||"")||typeof token!=="string"||!token.trim())throw Error("Cloudflare credentials unavailable");
 const base="https://api.cloudflare.com/client/v4/accounts/"+account;
 return async path=>{
  let r;try{r=await fetcher(base+path,{method:"GET",redirect:"error",cache:"no-store",headers:{authorization:"Bearer "+token,accept:"application/json"},signal:AbortSignal.timeout(15000)});}catch{throw Error("Cloudflare read unavailable");}
  if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("Cloudflare read HTTP "+r.status);}
  const data=await r.json();if(data?.success!==true||!data.result||typeof data.result!=="object")throw Error("Cloudflare response invalid");return data;
 };
}
export async function inspectNewTarget(credentials,fetcher=fetch){
 const get=cloudGet(credentials,fetcher);
 const [scripts,subdomain]=await Promise.all([get("/workers/scripts"),get("/workers/subdomain")]);
 if(subdomain.result.subdomain!=="znect699")throw Error("Unexpected account workers.dev subdomain");
 if(!Array.isArray(scripts.result)||scripts.result.length>=100||scripts.result_info&&scripts.result_info.total_count!==scripts.result.length||!scripts.result.every(x=>typeof x.id==="string"&&/^[a-z0-9-]{1,63}$/.test(x.id)))throw Error("Worker inventory incomplete");
 const names=scripts.result.map(x=>x.id);
 if(new Set(names).size!==names.length||names.includes(stagingWorker))throw Error("Staging Worker already exists; no replacement");
 // All existing active worker rate-limit bindings must be known, no reuse.
 for(const name of names){
  const prefix="/workers/scripts/"+name,deployments=(await get(prefix+"/deployments?per_page=1")).result.deployments;
  const versions=deployments?.[0]?.versions;
  if(!Array.isArray(versions)||!versions.length||versions.some(v=>!uuid.test(v.version_id||"")))throw Error("Active Worker versions not verified");
  for(const v of versions){
   const version=(await get(prefix+"/versions/"+v.version_id)).result;
   const raw=version.resources?.bindings;
   const bindings=Array.isArray(raw)?raw:raw&&typeof raw==="object"?Object.values(raw):null;
   if(!bindings||bindings.some(b=>!b||typeof b.type!=="string"))throw Error("Existing bindings not verified");
   if(bindings.some(b=>b.type==="ratelimit"&&stagingRateIds.includes(String(b.namespace_id))))throw Error("Rate namespace already in use");
  }
 }
 return {workers:names.length,target_absent:true,rate_ids_distinct:true,subdomain_verified:true};
}
export function validateStagingVersion(version,source=stagingSource){
 if(!/^[a-f0-9]{40}$/.test(source))throw Error("Invalid staging source");
 const raw=version.resources?.bindings,bindings=Array.isArray(raw)?raw:raw&&typeof raw==="object"?Object.entries(raw).map(([name,b])=>({...b,name})):null;
 if(!bindings||new Set(bindings.map(b=>b.name)).size!==bindings.length)throw Error("Staging binding inventory invalid");
 const cfg=stagingConfig("/fixture/src/public-worker.ts"),allowed=new Set([...Object.keys(cfg.vars),"PUBLIC_SESSION_KEY","PUBLIC_SESSION_STORE","PUBLIC_QUOTA_STORE","PUBLIC_ADMISSION_LIMITER","PUBLIC_READ_LIMITER"]);
 if(bindings.length!==allowed.size||bindings.some(b=>!allowed.has(b.name)))throw Error("Unexpected staging binding");
 const find=name=>bindings.find(b=>b.name===name);
 for(const [name,value] of Object.entries(cfg.vars)){const b=find(name);if(b?.type!=="plain_text"||b.text!==(name==="ZNECT_PUBLIC_SOURCE_SHA"?source:value))throw Error("Staging variable mismatch");}
 if(find("PUBLIC_SESSION_KEY")?.type!=="secret_text")throw Error("Staging secret missing");
 const objects=cfg.durable_objects.bindings.map(x=>find(x.name));
 if(objects.some((b,i)=>b?.type!=="durable_object_namespace"||b.class_name!==cfg.durable_objects.bindings[i].class_name||!hex.test(b.namespace_id||"")||b.script_name&&b.script_name!==stagingWorker||b.environment&&b.environment!=="production")||objects[0].namespace_id===objects[1].namespace_id)throw Error("Staging namespace isolation invalid");
 for(const r of cfg.ratelimits){const b=find(r.name);if(b?.type!=="ratelimit"||String(b.namespace_id)!==r.namespace_id||b.simple?.limit!==60||b.simple?.period!==60)throw Error("Staging rate limit mismatch");}
 const runtime=version.resources?.script_runtime;
 if(runtime?.migration_tag!=="public-v2"||!Array.isArray(runtime.compatibility_flags)||runtime.compatibility_flags.length!==cfg.compatibility_flags.length||cfg.compatibility_flags.some(flag=>!runtime.compatibility_flags.includes(flag)))throw Error("Staging runtime mismatch");
 return true;
}
export async function inspectCreated(credentials,fetcher=fetch){
 const get=cloudGet(credentials,fetcher),prefix="/workers/scripts/"+stagingWorker;
 const deployed=(await get(prefix+"/deployments?per_page=1")).result.deployments?.[0];
 if(!uuid.test(deployed?.id||"")||deployed.versions?.length!==1||deployed.versions[0].percentage!==100||!uuid.test(deployed.versions[0].version_id||""))throw Error("Staging deployment unverified");
 const id=deployed.versions[0].version_id;
 const [v,s,c]=await Promise.all([get(prefix+"/versions/"+id),get(prefix+"/subdomain"),get(prefix+"/schedules")]);
 if(v.result.id!==id||s.result.enabled!==true||s.result.previews_enabled!==false||!Array.isArray(c.result.schedules)||c.result.schedules.length!==0)throw Error("Staging hosted metadata mismatch");
 validateStagingVersion(v.result);
 return {deployment_id:deployed.id,version_id:id,bindings_verified:true,isolated_sqlite:true,no_cron:true};
}
export async function probeStaging(fetcher=fetch){
 const get=path=>fetcher(stagingOrigin+path,{method:"GET",redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(15000)});
 const h=await get("/health"),m=await get("/.well-known/oauth-authorization-server"),r=await get("/.well-known/oauth-protected-resource/mcp/oauth"),deny=await get("/mcp/oauth");
 if(h.status!==200||m.status!==200||r.status!==200||deny.status!==401)throw Error("Staging live probe status mismatch");
 const health=await h.json(),meta=await m.json(),resource=await r.json(),challenge=deny.headers.get("www-authenticate")||"";
 await deny.body?.cancel();
 if(health.configured_source_sha!==stagingSource||health.legacy_backend!=="not_configured"||meta.issuer!==stagingOrigin||meta.token_endpoint!==stagingOrigin+"/oauth/token"||meta.authorization_response_iss_parameter_supported!==true||resource.resource!==stagingOrigin+"/mcp/oauth"||!resource.authorization_servers?.includes(stagingOrigin)||!challenge.includes(stagingOrigin+"/.well-known/oauth-protected-resource/mcp/oauth"))throw Error("Staging live discovery mismatch");
 return {health:true,source_verified:true,issuer:true,resource:true,unauthenticated_denied:true,actual_client_verified:false};
}
// Do not retain or print CLI text. Extract only documented numeric error
// codes and fixed diagnostic categories from the ephemeral child output.
export function stagingCliDiagnostic(error){
 const raw=String(error?.stderr??"").slice(-65536)+"\n"+String(error?.stdout??"").slice(-65536);
 const clean=raw.replace(/\x1b\[[0-9;]*m/g,"");
 const codes=[...new Set([...clean.matchAll(/\bcode\s*[:=]\s*([0-9]{3,8})\b/gi)].map(m=>Number(m[1])))].slice(0,8);
 const http=[...new Set([...clean.matchAll(/\bHTTP(?:\/[0-9.]+)?\s+([45][0-9]{2})\b/gi)].map(m=>Number(m[1])))].slice(0,5);
 const categories=[
 ["authorization",/authentication error|not authorized|unauthori[sz]ed|permission denied|access denied|insufficient permissions|forbidden/i],
 ["worker_size",/worker.{0,60}(?:size limit|too large)|script.{0,60}(?:size limit|too large)|maximum (?:compressed )?(?:script|worker) size/i],
 ["plan_limit",/upgrade.{0,80}(?:plan|paid)|free plan|workers paid|subscription|account limit/i],
 ["durable_objects",/durable object|new_sqlite_classes|migration/i],
 ["secret_configuration",/secrets-file|secret binding|required secret/i],
 ["subdomain",/workers\.dev|subdomain/i],
 ["configuration",/invalid configuration|invalid binding|invalid argument|invalid compatibility|invalid flag/i],
 ["build",/build failed|could not resolve|esbuild/i],
 ["api_request",/request to (?:the )?cloudflare api|api request failed/i],
 ["network",/fetch failed|network error|ETIMEDOUT|ECONNRESET|ENOTFOUND/i]
 ].filter(([,pattern])=>pattern.test(clean)).map(([category])=>category);
 return {exit_status:Number.isInteger(error?.status)?error.status:null,codes,http,categories};
}
// The Wrangler dry-run creates the same tested bundle; official script upload
// API supplies a single initial migration for the two new SQLite classes.
// No version of an existing Worker is ever replaced.
export function stagingUploadMetadata(secret){
 if(!/^[a-f0-9]{64}$/.test(secret||""))throw Error("Invalid generated staging secret");
 const cfg=stagingConfig("/fixture/src/public-worker.ts");
 return {main_module:"index.js",compatibility_date:cfg.compatibility_date,compatibility_flags:cfg.compatibility_flags,observability:{enabled:false},logpush:false,
 bindings:[...Object.entries(cfg.vars).map(([name,text])=>({name,type:"plain_text",text})),{name:"PUBLIC_SESSION_KEY",type:"secret_text",text:secret},...cfg.durable_objects.bindings.map(b=>({...b,type:"durable_object_namespace"})),...cfg.ratelimits.map(b=>({...b,type:"ratelimit"}))],
 migrations:{new_tag:"public-v2",new_sqlite_classes:["PublicSessionStore","PublicQuotaStore"]},annotations:{"workers/tag":stagingSource}};
}
async function cloudWrite(credentials,method,suffix,body,fetcher){
 if(!hex.test(credentials.account||"")||!credentials.token||!["PUT","POST"].includes(method)||suffix!==""&&suffix!=="/subdomain"||method==="PUT"&&suffix!==""||method==="POST"&&suffix!=="/subdomain")throw Error("Invalid staging operation");
 const url="https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers/scripts/"+stagingWorker+suffix;
 let r;try{r=await fetcher(url,{method,headers:{authorization:"Bearer "+credentials.token,accept:"application/json",...(suffix?{"content-type":"application/json"}:{})},body,redirect:"error",signal:AbortSignal.timeout(60000)});}catch{throw Error("Staging API outcome unknown; reconcile inventory");}
 let data;try{data=await r.json();}catch{data=null;}
 const errors=Array.isArray(data?.errors)?data.errors:[],codes=errors.map(e=>e?.code).filter(n=>Number.isSafeInteger(n)&&n>=0&&n<=99999999).slice(0,8);
 const categories=stagingCliDiagnostic({stderr:errors.map(e=>typeof e?.message==="string"?e.message.slice(0,1000):"").join("\n")}).categories;
 console.log(JSON.stringify({e6_staging_api:{operation:suffix?"route_enable":"script_upload",http:r.status,codes,categories,success:r.ok&&data?.success===true}}));
 if(!r.ok||data?.success!==true)throw Error("Staging API refused operation; inspect before retry");
}
async function checkedVersionBeforeRoute(credentials,fetcher){
 const get=cloudGet(credentials,fetcher),prefix="/workers/scripts/"+stagingWorker;
 const deployment=(await get(prefix+"/deployments?per_page=1")).result.deployments?.[0];
 if(!uuid.test(deployment?.id||"")||deployment.versions?.length!==1||deployment.versions[0].percentage!==100||!uuid.test(deployment.versions[0].version_id||""))throw Error("New staging deployment unverified");
 const id=deployment.versions[0].version_id;
 const version=(await get(prefix+"/versions/"+id)).result;
 if(version.id!==id||version.annotations?.["workers/tag"]!==stagingSource)throw Error("Staging source annotation mismatch");
 validateStagingVersion(version);
}
export async function createOAuthStaging({credentials,root,guard,verify,fetcher=fetch,run=execFileSync}){
 await verify();guard();
 const before=await inspectNewTarget(credentials,fetcher);console.log(JSON.stringify({e6_staging_preflight:before}));
 const dir=mkdtempSync(join(tmpdir(),"cibridge-e6-"));
 const config=join(dir,"wrangler.json"),output=join(dir,"bundle"),cli=join(root,"node_modules/.bin/wrangler");
 try{
  writeFileSync(config,JSON.stringify(stagingConfig(resolve(root,"src/public-worker.ts"))),{mode:0o600,flag:"wx"});
  // No cloud credentials are passed to bundler. No actual secrets on disk.
  const env={PATH:process.env.PATH,HOME:process.env.HOME,CI:"true",WRANGLER_SEND_METRICS:"false"};
  try{run(cli,["deploy","--config",config,"--dry-run","--outdir",output],{cwd:root,env,stdio:"pipe",timeout:600000,maxBuffer:8*1024*1024});}catch(e){console.log(JSON.stringify({e6_staging_cli_failed:"dry_run",...stagingCliDiagnostic(e)}));throw Error("Staging bundle failed");}
  const files=readdirSync(output,{withFileTypes:true}),modules=files.filter(x=>x.isFile()&&x.name.endsWith(".js"));
  if(modules.length!==1||files.some(x=>x.isDirectory()||!x.isFile()||!/\.(?:js|map)$/.test(x.name)&&x.name!=="README.md"))throw Error("Unexpected staging bundle modules");
  const code=readFileSync(join(output,modules[0].name));if(!code.length||code.length>10*1024*1024)throw Error("Staging bundle bounds");
  const metadata=stagingUploadMetadata(randomBytes(32).toString("hex")),body=new FormData();
  body.append("metadata",new Blob([JSON.stringify(metadata)],{type:"application/json"}),"metadata.json");
  body.append("index.js",new Blob([code],{type:"application/javascript+module"}),"index.js");
  await verify();guard();await inspectNewTarget(credentials,fetcher);guard();
  await cloudWrite(credentials,"PUT","",body,fetcher);
  // Only enable the new fixed test route after validating its actual deployed
  // source annotation and isolated binding inventory. Never touch other routes.
  await checkedVersionBeforeRoute(credentials,fetcher);guard();
  await cloudWrite(credentials,"POST","/subdomain",JSON.stringify({enabled:true,previews_enabled:false}),fetcher);
  const receipt=await inspectCreated(credentials,fetcher),live=await probeStaging(fetcher);
  console.log(JSON.stringify({e6_oauth_staging_created:{source_sha:stagingSource,origin:stagingOrigin,...receipt,...live,production_changed:false,kv_created:false}}));
  return {receipt,live};
 }finally{rmSync(dir,{recursive:true,force:true});}
}
