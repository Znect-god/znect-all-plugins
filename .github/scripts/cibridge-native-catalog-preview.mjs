// One bounded native 2.0 acceptance run. No runtime transplant, legacy fallback,
// new provider token, upload, storage migration or production activation.
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {verifyChecks,githubReader} from "../../plugins/znect-ci-bridge/deploy/public/build.mjs";
import {audit,selfTest} from "./cibridge-native-catalog-audit.mjs";
const G=Object.freeze({"operation":"native_catalog_preview","request_id":"owner-native-catalog-v2-preview-20261207-02","source_sha":"c968be5bf32eab363ff47732b3cb9f57821a31d3","engineering_sha":"799b606174dfa46af16ebbab8989622393eda23a","baseline_version":"459327a0-7e85-4be2-9d71-3a3726cbb199","baseline_deployment":"1f7dbc0f-b8c7-42c3-813f-94fe3c944136","uploaded_version":"85ad8198-3930-44bd-90c2-157bde607877"});
const req=".github/znect-cloudflare-request.json",repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",worker="znect-ci-bridge",origin="https://"+worker+".znect699.workers.dev",old=G.baseline_version,next=G.uploaded_version;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,sha=/^[a-f0-9]{40}$/;
const need=(v,c)=>{if(!v)throw Error(c);};
const safe=e=>/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"operation_failed_inspect";
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const hash=v=>createHash("sha256").update(Buffer.isBuffer(v)?v:JSON.stringify(canon(v))).digest("hex");
function parseGrant(q){need(q&&Object.keys(q).length===Object.keys(G).length+1&&Object.entries(G).every(([k,v])=>q[k]===v)&&sha.test(q.prepared_sha||""),"grant_denied");return q;}
function git(args){return execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"}}).trim();}
function guard(){
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head,"context");
 const q=parseGrant(JSON.parse(readFileSync(req,"utf8")));
 need(git(["rev-parse","HEAD^"])===q.prepared_sha&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch&&git(["diff","--name-only",head+"^",head])===req&&git(["status","--porcelain","--untracked-files=no"])==="","stale_request");
 const roots=["plugins/znect-ci-bridge/src","plugins/znect-ci-bridge/package.json","plugins/znect-ci-bridge/package-lock.json","plugins/znect-ci-bridge/tsconfig.json","plugins/znect-ci-bridge/test"];
 git(["merge-base","--is-ancestor",G.source_sha,G.engineering_sha]);git(["merge-base","--is-ancestor",G.engineering_sha,head]);
 need(git(["diff","--name-only",G.engineering_sha,head,"--",...roots])==="","reviewed_source_changed");
 need(git(["diff","--name-only",G.source_sha,G.engineering_sha,"--",...roots])==="plugins/znect-ci-bridge/src/read-api.ts\nplugins/znect-ci-bridge/test/artifact-catalog.test.ts","candidate_delta_changed");
 need(git(["rev-parse",G.engineering_sha+":plugins/znect-ci-bridge/src/read-api.ts"])==="0d76562afe5ff175f62eeed7db944cc319c3c909"&&git(["rev-parse",G.engineering_sha+":plugins/znect-ci-bridge/test/artifact-catalog.test.ts"])==="9e3df495d79cdbd9b8e243518cc82eefdcde9c59","engineering_blob_changed");
}
const oldOnly=()=>({strategy:"percentage",versions:[{version_id:old,percentage:100}]});
const zero=()=>({strategy:"percentage",versions:[{version_id:old,percentage:100},{version_id:next,percentage:0}]});
function allocation(list,id,stage=false){
 const d=list?.deployments?.[0],v=d?.versions;need(d?.id===id&&Array.isArray(v)&&v.length===(stage?2:1)&&v.filter(x=>x.version_id===old&&x.percentage===100).length===1&&(!stage||v.filter(x=>x.version_id===next&&x.percentage===0).length===1),"allocation_drift");
}
const secretNames=["CIRCLECI_TOKEN","MCP_ACCESS_TOKEN","WEB_ACCESS_TOKEN","ZNECT_PRIVATE_RELAY_ENABLED","ZNECT_PRIVATE_RELAY_GITHUB_TOKEN","ZNECT_PRIVATE_RELAY_PILOT","ZNECT_PROJECT_REGISTRY","ZNECT_RELAY_POLICY"];
function bindings(v){
 const a=v?.bindings??v?.resources?.bindings,b=Array.isArray(a)?a:a&&typeof a==="object"?Object.entries(a).map(([name,value])=>({...value,name})):null;
 need(Array.isArray(b)&&b.every(x=>typeof x.name==="string"&&typeof x.type==="string")&&new Set(b.map(x=>x.name)).size===b.length,"binding_shape");
 need(b.map(x=>x.name).sort().join(",")===[...secretNames,"EVENT_STORE","MCP_RATE_LIMITER"].sort().join(","),"binding_inventory_drift");
 const m=new Map(b.map(x=>[x.name,x]));
 need(secretNames.every(n=>m.get(n)?.type==="secret_text"),"secret_binding_drift");
 const ns=m.get("EVENT_STORE"),lim=m.get("MCP_RATE_LIMITER");
 need(ns?.type==="durable_object_namespace"&&ns.class_name==="BuildEventStore"&&/^[a-f0-9-]{32,36}$/i.test(ns.namespace_id||"")&&(!ns.script_name||ns.script_name===worker)&&lim?.type==="ratelimit","namespace_drift");
 return b.map(x=>x.type==="secret_text"?{name:x.name,type:x.type}:x).sort((a,b)=>a.name.localeCompare(b.name));
}
function resourceProof(a,b){
 need(a.id===old&&a.annotations?.["workers/tag"]==="ae2f6f0a9cbbef3b6bfecf8254539b43756d84aa"&&a.migration_tag==="v1","baseline_changed");
 need(b.id===next&&b.annotations?.["workers/tag"]===G.source_sha&&b.annotations?.["workers/message"]==="owner-key-inheritance-upload-original-20261207-01","candidate_identity");
 const fp=hash(bindings(a));need(hash(bindings(b))===fp,"bindings_changed");
 for(const k of ["compatibility_date","compatibility_flags","limits","placement","cache_options","usage_model","tail_consumers"])need(hash(a[k]??null)===hash(b[k]??null),"runtime_settings_changed");
 need(b.migration_tag===undefined||b.migration_tag===null||b.migration_tag==="v1","migration_changed");need(!b.migrations||!Object.keys(b.migrations).length,"migration_changed");
 need(b.main_module==="index.js"&&Array.isArray(b.modules)&&b.modules.length===1,"module_inventory");
 const m=b.modules[0];need(m.name==="index.js"&&m.content_type==="application/javascript+module"&&typeof m.content_base64==="string","module_identity");
 const code=Buffer.from(m.content_base64,"base64");need(code.length===2412136&&hash(code)==="a25d6f6f9b4655e7b1668de4ca547dab500383e3f4044b24414fd347f418b62b","module_changed");
 return fp;
}
function identity(w,m){need(w?.product_version==="2.0.0"&&m?.product_version==="2.0.0"&&w.active_mode==="standard"&&m.active_mode==="mcp"&&w.client_authentication==="verified_for_this_request"&&m.client_authentication==="verified_for_this_request","wrong_runtime");}
// Read only bounded error metadata; never emit the provider message or raw response.
async function errorInfo(r){
 const out={http:r.status,code:null,classification:null,upstream_http:null};
 if(!r.headers.get("content-type")?.includes("application/json")){await r.body?.cancel();return out;}
 let reader;
 try{
  reader=r.body?.getReader();if(!reader)return out;let size=0;const chunks=[];
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8192)return out;chunks.push(value);}
  const x=JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const allowed=new Set(["job_detail_unavailable","job_detail_identity","job_project_ownership","job_workflow_ownership","job_provider_not_found","job_provider_auth","job_provider_budget","job_provider_rate_limit","job_artifact_legacy_limit","job_artifact_inventory_limit","job_artifact_metadata","job_artifact_pagination","job_artifact_ownership","artifact_catalog_snapshot_changed","artifact_catalog_identity_invalid"]);
  if(allowed.has(x.code))out.code=x.code;
  // The earlier exact candidate predates the new fixed error codes.
  const messages=new Map([
   ["CircleCI job returned more than 100 artifacts; refusing an unbounded response.","legacy_artifact_limit"],
   ["CircleCI API v3 returned an invalid artifacts collection.","artifact_metadata"],
   ["Artifact inventory exceeds the bounded collection limit.","inventory_shape_or_limit"],
   ["Invalid or duplicate artifact inventory identity.","artifact_metadata"],
   ["Invalid CircleCI legacy artifact pagination.","artifact_pagination"],
   ["CircleCI legacy artifact pagination limit.","artifact_pagination"],
   ["CircleCI legacy artifact job identity mismatch.","artifact_ownership"],
   ["CircleCI legacy artifact job scope mismatch.","artifact_ownership"]
  ]);
  if(messages.has(x.error))out.classification=messages.get(x.error);
  if(x.provider_error==="circleci_upstream_error"&&Number.isInteger(x.upstream_http)&&x.upstream_http>=500&&x.upstream_http<=599)out.upstream_http=x.upstream_http;
 }catch{}finally{if(reader)try{await reader.cancel();}catch{}}
 return out;
}
// Routing propagation may briefly return 404 immediately after a verified zero-traffic stage.
// Only that identity endpoint status is eligible for a bounded retry. Never retry auth,
// throttling, wrong-runtime identity, catalog operations or use an unpinned endpoint.
async function awaitIdentity(client,onAttempt,pause=ms=>new Promise(r=>setTimeout(r,ms))){
 for(let i=1;i<=4;i++){
  await pause(3000);
  try{identity(await client.read("/api/v1/bridge",{}),await client.rpc("get_bridge_info",{}));onAttempt({attempt:i,status:"verified_2_0"});return;}
  catch(e){if(e?.message==="bridge_http_404"){onAttempt({attempt:i,status:"preview_404"});if(i<4)continue;}throw e;}
 }
 throw Error("preview_identity_unavailable");
}
const rpcBody=(name,args)=>({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}});
const tools=new Set(["get_bridge_info","list_projects","list_recent_runs","get_run_details","get_job_details","list_job_artifacts","get_job_artifact","get_job_logs"]);
const route=/^\/api\/v1\/(?:bridge|projects|runs(?:\/[a-f0-9-]{36})?|jobs\/[a-f0-9-]{36}(?:\/(?:artifacts|artifact|logs))?)$/i;
function makeClient(web,mcp){
 const deadline=Date.now()+420000;let webCalls=0,mcpCalls=0,lastFailure=null;
 async function call(path,params,token,body,expected=[200]){
  need((body?path==="/mcp"&&tools.has(body.params.name):route.test(path)),"route_denied");
  need(Date.now()<deadline,"audit_deadline");
  if(body)need(++mcpCalls<=48,"mcp_call_budget");else need(++webCalls<=48,"web_call_budget");
  const url=new URL(path,origin);for(const [k,v] of Object.entries(params||{}))url.searchParams.set(k,String(v));need(url.origin===origin,"origin_denied");
  const headers={Accept:"application/json, text/event-stream","Cloudflare-Workers-Version-Overrides":worker+'="'+next+'"',...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":body.params.name}:{})};
  const r=await fetch(url,{method:body?"POST":"GET",headers,...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(Math.max(1,Math.min(45000,deadline-Date.now())))});
  if(!expected.includes(r.status)){lastFailure={route:body?body.params.name:path.replace(/[a-f0-9-]{36}/ig,"JOB"),...await errorInfo(r)};throw Error("bridge_http_"+r.status);}
  if(expected.length>1){
   if(expected.includes(200)){if(r.status===200){await r.body?.cancel();return {http:200,code:null,classification:null,upstream_http:null};}return errorInfo(r);}
   await r.body?.cancel();return r.status;
  }
  const chunks=[];let n=0;for await(const chunk of r.body){n+=chunk.length;need(n<=1000000,"response_limit");chunks.push(chunk);}
  const raw=Buffer.concat(chunks).toString("utf8");need(!raw.includes(web)&&!raw.includes(mcp),"secret_leak");
  if(r.headers.get("content-type")?.includes("text/event-stream")){for(const line of raw.split(/\r?\n/)){if(line.startsWith("data:")){const d=JSON.parse(line.slice(5));if(d.id===1)return d;}}throw Error("mcp_response_missing");}
  return JSON.parse(raw);
 }
 async function rpc(name,args){const d=await call("/mcp",{},mcp,rpcBody(name,args));need(d.id===1&&!d.error&&!d.result?.isError&&typeof d.result?.content?.[0]?.text==="string","mcp_error");return JSON.parse(d.result.content[0].text);}
 return {read:(path,args)=>call(path,args,web),rpc,legacy:(path,args)=>call(path,args,web,undefined,[200,502]),negative:async()=>{need(await call("/api/v1/projects",{},null,undefined,[401,403])===401,"anonymous_web");need(await call("/api/v1/projects",{},mcp,undefined,[401,403])===401,"wrong_mode_web");need(await call("/mcp",{},web,rpcBody("list_projects",{}),[401,403])===401,"wrong_mode_mcp");need(await call("/mcp",{},null,rpcBody("list_projects",{}),[401,403])===401,"anonymous_mcp");},counts:()=>({web:webCalls,mcp:mcpCalls}),lastFailure:()=>lastFailure,clearFailure:()=>{lastFailure=null;}};
}
async function main(){
 if(process.argv[2]==="--self-test"){
  const n=await selfTest();let count=n;
  const check=(f)=>{need(f(),"self_test_failed");count++;};
  check(()=>parseGrant({...G,prepared_sha:"a".repeat(40)}).operation==="native_catalog_preview");
  for(const q of [{...G,prepared_sha:"a".repeat(40),extra:1},{...G,prepared_sha:"a".repeat(40),uploaded_version:old},{...G,prepared_sha:"wrong"}]){let denied=false;try{parseGrant(q);}catch{denied=true;}check(()=>denied);}
  allocation({deployments:[{id:G.baseline_deployment,versions:oldOnly().versions}]},G.baseline_deployment);count++;
  allocation({deployments:[{id:G.baseline_deployment,versions:zero().versions}]},G.baseline_deployment,true);count++;
  let denied=false;try{allocation({deployments:[{id:G.baseline_deployment,versions:[{version_id:next,percentage:100}]}]},G.baseline_deployment);}catch{denied=true;}check(()=>denied);
  const overflow=await errorInfo(Response.json({code:"job_detail_unavailable",error:"CircleCI job returned more than 100 artifacts; refusing an unbounded response."},{status:502}));
  check(()=>overflow.classification==="legacy_artifact_limit"&&overflow.upstream_http===null);
  const unknown=await errorInfo(Response.json({code:"private_raw_code",error:"private raw data",upstream_http:503},{status:502}));
  check(()=>unknown.code===null&&unknown.classification===null&&unknown.upstream_http===null);
  const outage=await errorInfo(Response.json({provider_error:"circleci_upstream_error",upstream_http:503},{status:502}));
  check(()=>outage.upstream_http===503);
  let attempts=0;const observed=[],w={product_version:"2.0.0",active_mode:"standard",client_authentication:"verified_for_this_request"},m={...w,active_mode:"mcp"};
  await awaitIdentity({read:async()=>{if(++attempts<3)throw Error("bridge_http_404");return w;},rpc:async()=>m},v=>observed.push(v),async()=>{});
  check(()=>attempts===3&&observed.map(x=>x.status).join(",")==="preview_404,preview_404,verified_2_0");
  for(const err of ["bridge_http_401","bridge_http_403","bridge_http_429","wrong_runtime"]){let calls=0,stopped=false;try{await awaitIdentity({read:async()=>{calls++;throw Error(err);},rpc:async()=>m},()=>{},async()=>{});}catch(e){stopped=e.message===err;}check(()=>calls===1&&stopped);}
  let calls=0,stopped=false;try{await awaitIdentity({read:async()=>{calls++;throw Error("bridge_http_404");},rpc:async()=>m},()=>{},async()=>{});}catch(e){stopped=e.message==="bridge_http_404";}check(()=>calls===4&&stopped);
  console.log("NATIVE_CATALOG_FIXTURES "+count+"/"+count+" PASS");return;
 }
 guard();need(process.argv.length===2,"argument_denied");
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN,web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{32}$/i.test(account||"")&&typeof token==="string"&&token.length>0&&/^[a-f0-9]{64}$/.test(web||"")&&/^[a-f0-9]{64}$/.test(mcp||"")&&web!==mcp,"credentials_missing");
 const api="https://api.cloudflare.com/client/v4/accounts/"+account,script="/workers/scripts/"+worker,version="/workers/workers/"+worker+"/versions";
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
 const result={request_id:G.request_id,source_sha:G.source_sha,engineering_sha:G.engineering_sha,preview_version:next,active_version:old,stage_deployment:null,restored_deployment:null,checks:[],restored_verified:false,complete:false,activated:false,production_traffic_changed:false,provider_api_token_used:false,legacy_runtime_reads:0};
 let stage=null,fp=null,c=null;const pass=n=>result.checks.push(n);
 try{
  const get=githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||"");
  need(await verifyChecks(G.source_sha,get)===47719859202&&await verifyChecks(G.engineering_sha,get)===47757223756,"engineering_run_changed");pass("engineering_pins");
  await call(script+"/deployments?per_page=1").then(x=>allocation(x,G.baseline_deployment));fp=await resources();pass("exact_module_and_bindings");
  guard();await call(script+"/deployments?per_page=1").then(x=>allocation(x,G.baseline_deployment));need(await resources()===fp,"resource_drift");guard();
  const d=await call(script+"/deployments",zero());need(uuid.test(d.id||"")&&d.id!==G.baseline_deployment,"stage_identity");stage=d.id;result.stage_deployment=stage;await call(script+"/deployments?per_page=1").then(x=>allocation(x,stage,true));pass("zero_traffic");
  c=makeClient(web,mcp);
  // No fallback or automatic retry when the native candidate does not identify itself.
  result.readiness=[];await awaitIdentity(c,e=>result.readiness.push(e));c.clearFailure();pass("native_2_0_existing_keys");
  await c.negative();pass("anonymous_and_wrong_mode_denied");
  result.evidence=await audit(c,e=>{result.evidence=e;});need(result.evidence.complete,"catalog_text_log_acceptance_incomplete");pass("paired_catalog_text_log");
  await call(script+"/deployments?per_page=1").then(x=>allocation(x,stage,true));need(await resources()===fp,"resource_drift");pass("resources_unchanged");
 }catch(e){result.failure=safe(e);}
 finally{
  if(c){result.calls=c.counts();if(c.lastFailure())result.http_failure=c.lastFailure();}
  if(stage){
   try{
    await call(script+"/deployments?per_page=1").then(x=>allocation(x,stage,true));
    const r=await call(script+"/deployments",oldOnly());need(uuid.test(r.id||"")&&r.id!==stage,"restore_identity");result.restored_deployment=r.id;
    await call(script+"/deployments?per_page=1").then(x=>allocation(x,r.id));need(await resources()===fp,"resource_drift");result.restored_verified=true;pass("restored_old_allocation");
   }catch(e){result.restore_failure=safe(e);}
  }
 }
 result.manual_inspection_required=writeCount>0&&!result.restored_verified;result.complete=!result.failure&&result.restored_verified&&result.checks.length===8;
 console.log("NATIVE_CATALOG_PREVIEW "+JSON.stringify(result));if(!result.complete)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("NATIVE_CATALOG_PREVIEW_FAILED "+safe(e));process.exitCode=1;});
