// Actual existing key acceptance of complete 2.0 Combined code, 0% traffic.
// No user key registration, provider PAT, storage migration or promotion.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {PROFILES,plan} from "./cibridge-key-inheritance.mjs";
import {client,probe} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
import {verifyChecks,githubReader} from "../../plugins/znect-ci-bridge/deploy/public/build.mjs";
const G=Object.freeze({"operation":"original_preview","request_id":"owner-key-inheritance-diagnostic-original-20261207-01","source_sha":"c968be5bf32eab363ff47732b3cb9f57821a31d3","baseline_version":"459327a0-7e85-4be2-9d71-3a3726cbb199","baseline_deployment":"01362bd3-c1dd-4439-978c-9007ccb1c712","uploaded_version":"85ad8198-3930-44bd-90c2-157bde607877"});
const P=PROFILES[0],req=".github/znect-cloudflare-request.json",origin="https://"+P.worker+".znect699.workers.dev",old=P.active,next=G.uploaded_version;
const planHash="5ecbf04c928fbe52d9fbf15a7eda659bc69c52f1a28502dc1d7afb898c006786";
const moduleHash="a25d6f6f9b4655e7b1668de4ca547dab500383e3f4044b24414fd347f418b62b",moduleBytes=2412136;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const need=(v,c)=>{if(!v)throw Error(c);};
const safe=e=>/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"operation_failed_inspect";
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const hash=v=>createHash("sha256").update(Buffer.isBuffer(v)?v:JSON.stringify(canon(v))).digest("hex");
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function grant(q){need(q&&Object.keys(q).length===Object.keys(G).length&&Object.entries(G).every(([k,v])=>q[k]===v),"grant_denied");return q;}
function git(args){return execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"}}).trim();}
function guard(){
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head,"context");
 need(git(["ls-remote","https://github.com/Znect-god/znect-all-plugins.git","refs/heads/ci-bridge-2.0"])===head+"\trefs/heads/ci-bridge-2.0"&&git(["diff","--name-only",head+"^",head])===req&&git(["status","--porcelain","--untracked-files=no"])==="","stale_request");
 grant(JSON.parse(readFileSync(req,"utf8")));git(["merge-base","--is-ancestor",G.source_sha,head]);
 need(git(["diff","--name-only",G.source_sha,head,"--","plugins/znect-ci-bridge/src","plugins/znect-ci-bridge/package.json","plugins/znect-ci-bridge/package-lock.json","plugins/znect-ci-bridge/tsconfig.json","plugins/znect-ci-bridge/test"])==="","accepted_runtime_changed");
}
const oldOnly=()=>({strategy:"percentage",versions:[{version_id:old,percentage:100}]});
const zero=()=>({strategy:"percentage",versions:[{version_id:old,percentage:100},{version_id:next,percentage:0}]});
function allocation(list,id,stage=false){
 const d=list?.deployments?.[0],v=d?.versions;need(d?.id===id&&Array.isArray(v)&&v.length===(stage?2:1)&&v.filter(x=>x.version_id===old&&x.percentage===100).length===1&&(!stage||v.filter(x=>x.version_id===next&&x.percentage===0).length===1),"allocation_drift");
}
function normalizedBindings(v){
 const a=v?.bindings??v?.resources?.bindings,b=Array.isArray(a)?a:a&&typeof a==="object"?Object.entries(a).map(([name,value])=>({...value,name})):null;
 need(Array.isArray(b)&&b.every(x=>typeof x.name==="string"&&typeof x.type==="string")&&new Set(b.map(x=>x.name)).size===b.length,"binding_shape");
 return b.map(x=>x.type==="secret_text"?{name:x.name,type:x.type}:x).sort((a,b)=>a.name.localeCompare(b.name));
}
function resourceProof(a,b){
 need(hash(plan(P,a))===planHash&&a.migration_tag==="v1","baseline_changed");
 need(b.id===next&&b.annotations?.["workers/tag"]===G.source_sha&&b.annotations?.["workers/message"]==="owner-key-inheritance-upload-original-20261207-01","candidate_identity");
 need(hash(normalizedBindings(a))===hash(normalizedBindings(b)),"bindings_changed");
 for(const k of ["compatibility_date","compatibility_flags","limits","placement","cache_options","usage_model","tail_consumers"])need(hash(a[k]??null)===hash(b[k]??null),"runtime_settings_changed");
 need(b.migration_tag===undefined||b.migration_tag===null||b.migration_tag==="v1","migration_changed");
 need(!b.migrations||!Object.keys(b.migrations).length,"migration_changed");
 need(b.main_module==="index.js"&&Array.isArray(b.modules)&&b.modules.length===1,"module_inventory");
 const m=b.modules[0];need(m.name==="index.js"&&m.content_type==="application/javascript+module"&&typeof m.content_base64==="string","module_identity");const code=Buffer.from(m.content_base64,"base64");need(code.length===moduleBytes&&hash(code)===moduleHash,"module_changed");
 return hash(normalizedBindings(a));
}
function registry(d){
 need(Array.isArray(d?.projects)&&d.projects.length>0&&d.projects.length<=200,"catalog_shape");
 return d.projects.map(p=>{need(typeof p.id==="string"&&typeof p.name==="string"&&Array.isArray(p.connections),"catalog_shape");return {id:p.id,name:p.name,connections:p.connections.map(c=>{need(typeof c.id==="string"&&typeof c.provider==="string","catalog_shape");return {id:c.id,provider:c.provider};}).sort((a,b)=>a.id.localeCompare(b.id))};}).sort((a,b)=>a.id.localeCompare(b.id));
}
const rpc=(name,args={})=>({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}});
function identity(w,m){need(w?.product_version==="2.0.0"&&m?.product_version==="2.0.0"&&w.active_mode==="standard"&&m.active_mode==="mcp"&&w.client_authentication==="verified_for_this_request"&&m.client_authentication==="verified_for_this_request","wrong_runtime");}
async function keyRead(c){const w=registry(await c.call("/api/v1/projects",c.web)),m=registry(await c.rpc("list_projects",{}));need(hash(w)===hash(m),"catalog_mismatch");return w;}
function routeName(path){
 if(path==="/mcp")return "mcp";
 if(path==="/api/v1/runs")return "runs";
 if(/^\/api\/v1\/runs\/[a-f0-9-]{36}$/i.test(path))return "run_details";
 if(/^\/api\/v1\/jobs\/[a-f0-9-]{36}$/i.test(path))return "job_details";
 const m=/^\/api\/v1\/jobs\/[a-f0-9-]{36}\/(artifacts|artifact|logs)$/i.exec(path);
 if(m)return "job_"+m[1];if(path==="/api/v1/report")return "report";
 if(path==="/api/v1/projects")return "projects";if(path==="/health")return "health";
 return "other";
}
async function errorInfo(response){
 const out={http:response.status,provider_error:null,upstream_http:null,code:null,retryable:false};
 if(!response.headers.get("content-type")?.includes("application/json"))return out;
 const copy=response.clone(),reader=copy.body?.getReader();if(!reader)return out;
 try{
  let n=0,parts=[];for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>8192)return out;parts.push(value);}
  const x=JSON.parse(Buffer.concat(parts).toString("utf8"));
  if(x.provider_error==="circleci_upstream_error"&&Number.isInteger(x.upstream_http)&&x.upstream_http>=500&&x.upstream_http<=599){out.provider_error=x.provider_error;out.upstream_http=x.upstream_http;out.retryable=x.retryable===true;}
  if(typeof x.code==="string"&&/^(?:job_(?:detail_identity|project_ownership|workflow_ownership|step_shape|execution_(?:shape|index|steps|limit|array_entries|object_keys|outer_type)|provider_(?:not_found|auth|budget|rate_limit)|detail_unavailable)|diagnostics_(?:run_ownership|run_ownership_limit|run_detail_identity|workflow_ownership|legacy_workflows_(?:unavailable|pagination|limit|identity|malformed)|resource_not_found|provider_(?:authentication|authorization)|network_budget|(?:run|workflows|processing)_(?:pagination|failed)))$/.test(x.code))out.code=x.code;
  return out;
 }catch{return out;}finally{try{void reader.cancel().catch(()=>{});}catch{}}
}
async function diagnosedProbe(web,mcp,result){
 const originalFetch=globalThis.fetch;let failed=null,trace=[];
 try{
  globalThis.fetch=async (input,init)=>{
   const response=await originalFetch(input,init),u=new URL(typeof input==="string"?input:input.url);
   const headers=new Headers(init?.headers);
   if(u.origin===origin&&headers.has("Cloudflare-Workers-Version-Overrides")){
    const route=routeName(u.pathname);let tool=null;
    if(route==="mcp"){const name=headers.get("Mcp-Name");if(["list_projects","list_recent_runs","get_run_details","list_job_artifacts","get_job_artifact","get_job_logs","get_bridge_info"].includes(name))tool=name;}
    const item={route,tool,http:response.status};trace.push(item);
    if(!response.ok&&response.status!==401){const info=await errorInfo(response);failed={input,init,info:{...item,...info}};}
   }
   return response;
  };
  return await probe(origin,web,mcp,true,undefined,next);
 }catch(e){
  result.diagnostic={trace:trace.slice(-40),failure:failed?.info??null,baseline_same_request:null};
  // Compare only the exact failing read when the candidate returned 502.
  // Never retry rate limits, credentials, or mutate the active service.
  if(failed?.info.http===502){
   try{
    const headers=new Headers(failed.init?.headers);headers.delete("Cloudflare-Workers-Version-Overrides");
    const r=await originalFetch(failed.input,{...failed.init,headers,signal:AbortSignal.timeout(25000)});
    result.diagnostic.baseline_same_request=await errorInfo(r);await r.body?.cancel().catch(()=>{});
   }catch{result.diagnostic.baseline_same_request={network:"unavailable"};}
  }
  throw e;
 }finally{globalThis.fetch=originalFetch;}
}
async function main(){
 if(process.argv[2]==="--self-test"){
  assert.doesNotThrow(()=>allocation({deployments:[{id:G.baseline_deployment,versions:oldOnly().versions}]},G.baseline_deployment));
  assert.doesNotThrow(()=>allocation({deployments:[{id:G.baseline_deployment,versions:zero().versions}]},G.baseline_deployment,true));
  assert.throws(()=>allocation({deployments:[{id:G.baseline_deployment,versions:[{version_id:next,percentage:100}]}]},G.baseline_deployment),/allocation_drift/);
  assert.throws(()=>grant({...G,uploaded_version:P.latest}),/grant_denied/);
  assert.throws(()=>identity({product_version:"1.0.0"},{product_version:"2.0.0"}),/wrong_runtime/);
  assert.throws(()=>registry({projects:[]}),/catalog_shape/);
  console.log("NATIVE_KEY_PREVIEW_FIXTURES 6/6 PASS");return;
 }
 guard();need(process.argv.length===2,"argument_denied");
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN,web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{32}$/i.test(account||"")&&typeof token==="string"&&token.length>0&&/^[a-f0-9]{64}$/.test(web||"")&&/^[a-f0-9]{64}$/.test(mcp||"")&&web!==mcp,"credentials_missing");
 const api="https://api.cloudflare.com/client/v4/accounts/"+account,script="/workers/scripts/"+P.worker,version="/workers/workers/"+P.worker+"/versions";
 let writeCount=0;
 async function call(path,body){
  const read=[script+"/deployments?per_page=1",script+"/versions?per_page=1",script+"/schedules",script+"/subdomain",version+"/"+old,version+"/"+next+"?include=modules"].includes(path);
  const write=body&&path===script+"/deployments"&&((writeCount===0&&hash(body)===hash(zero()))||(writeCount===1&&hash(body)===hash(oldOnly())));
  need(body?write:read,"cloud_path_denied");if(body)writeCount++;
  const r=await fetch(api+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(!r.ok){await r.body?.cancel();throw Error("cloud_http_"+r.status);}
  const x=await r.json();need(x.success===true&&x.result,"cloud_response");return x.result;
 }
 async function resources(){
  const [a,b,l,s,h]=await Promise.all([call(version+"/"+old),call(version+"/"+next+"?include=modules"),call(script+"/versions?per_page=1"),call(script+"/schedules"),call(script+"/subdomain")]);
  need(l.items?.[0]?.id===next&&s.schedules?.length===1&&s.schedules[0].cron==="* * * * *"&&h.enabled===true&&h.previews_enabled===true,"routing_drift");return resourceProof(a,b);
 }
 const result={request_id:G.request_id,source_sha:G.source_sha,active_version:old,preview_version:next,stage_deployment:null,restored_deployment:null,checks:[],restored_verified:false,complete:false,activated:false,production_traffic_changed:false,provider_api_token_used:false};
 let stage=null,ref=null,fp=null;
 const pass=n=>result.checks.push(n);
 try{
  need(await verifyChecks(G.source_sha,githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||""))===47719859202,"engineering_run_changed");
  await call(script+"/deployments?per_page=1").then(x=>allocation(x,G.baseline_deployment));fp=await resources();pass("exact_module_and_bindings");
  const baseline=client(origin,web,mcp);ref=await keyRead(baseline);pass("baseline_catalog");
  guard();await call(script+"/deployments?per_page=1").then(x=>allocation(x,G.baseline_deployment));need(await resources()===fp,"resource_drift");guard();
  const d=await call(script+"/deployments",zero());need(uuid.test(d.id||"")&&d.id!==G.baseline_deployment,"stage_identity");stage=d.id;result.stage_deployment=stage;await call(script+"/deployments?per_page=1").then(x=>allocation(x,stage,true));pass("zero_traffic");
  const preview=client(origin,web,mcp,next);let observed=false;
  for(let i=0;i<4;i++){try{identity(await preview.call("/api/v1/bridge",web),await preview.rpc("get_bridge_info",{}));observed=true;break;}catch(e){if(i===3)throw e;await pause(3000);}}
  need(observed,"wrong_runtime");pass("native_2_0_web_mcp_identity");
  need(hash(await keyRead(preview))===hash(ref),"catalog_changed");pass("existing_web_key");pass("existing_mcp_key");pass("exact_catalog");
  await preview.call("/api/v1/projects",null,undefined,[401]);await preview.call("/api/v1/projects",mcp,undefined,[401]);await preview.call("/mcp",web,rpc("list_projects"),[401]);await preview.call("/mcp",null,rpc("list_projects"),[401]);pass("anonymous_and_wrong_mode_denied");
  const evidence=await diagnosedProbe(web,mcp,result);
  need(evidence.report.runs>0&&evidence.report.nonempty>0&&evidence.report.downloaded>0&&evidence.report.log_chars>0,"artifact_log_not_verified");
  result.evidence=evidence.report;pass("run_detail_log_artifact_parity");
  await call(script+"/deployments?per_page=1").then(x=>allocation(x,stage,true));need(await resources()===fp,"resource_drift");pass("resources_unchanged");
 }catch(e){result.failure=safe(e);}
 finally{
  if(stage){
   try{
    await call(script+"/deployments?per_page=1").then(x=>allocation(x,stage,true));
    const r=await call(script+"/deployments",oldOnly());need(uuid.test(r.id||"")&&r.id!==stage,"restore_identity");result.restored_deployment=r.id;
    await call(script+"/deployments?per_page=1").then(x=>allocation(x,r.id));need(await resources()===fp,"resource_drift");await pause(3000);
    need(hash(await keyRead(client(origin,web,mcp)))===hash(ref),"baseline_catalog_changed");result.restored_verified=true;pass("restored_old_allocation_and_keys");
   }catch(e){result.restore_failure=safe(e);}
  }
 }
 result.manual_inspection_required=writeCount>0&&!result.restored_verified;result.complete=!result.failure&&result.restored_verified&&result.checks.length===11;
 console.log("NATIVE_KEY_PREVIEW "+JSON.stringify(result));if(!result.complete)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("NATIVE_KEY_PREVIEW_FAILED "+safe(e));process.exitCode=1;});
