// One owner-approved, exact ordered migration transaction; no generic dispatch.
// Preserve current 2.0 runtime, encrypted storage, secrets, limits and existing routes.
// Public rollback precedes owner rollback. No unknown-allocation overwrite.
import assert from "node:assert/strict";
import {createHash,createHmac} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFileSync,writeFileSync,mkdirSync,readdirSync,lstatSync} from "node:fs";
import {join,resolve} from "node:path";
import {verifyChecks,githubReader} from "../../plugins/znect-ci-bridge/deploy/public/build.mjs";
import {audit,selfTest as catalogSelfTest} from "./cibridge-native-catalog-audit.mjs";
const G=Object.freeze({"operation":"native_ordered_cutover","request_id":"owner-native-2-0-cutover-20261207-03","source_sha":"41eaae218266f994867aa947437d132e7a9634ee","engineering_run":47768080525,"baseline_version":"459327a0-7e85-4be2-9d71-3a3726cbb199","baseline_deployment":"3a586c9e-4ab8-4c4d-bc06-bc55d656cd0c","candidate_version":"88390283-1302-45be-a9c6-b5cc6350f6f9","public_version":"605e3e1d-34f4-439f-ab51-e6ed877499a5","public_deployment":"3123e14c-520a-450b-8f89-61a3ebd7b92d","public_source":"32b18c7ac1b18e43fbdd69fde8b4be2838c90745","public_prior_version":"eca0ff70-bfd7-4dcb-b852-d15b70c4e5f8"});
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",req=".github/znect-cloudflare-request.json",root=resolve("plugins/znect-ci-bridge"),worker="znect-ci-bridge",publicWorker="znect-ci-bridge-public-candidate",origin="https://"+worker+".znect699.workers.dev",publicOrigin="https://"+publicWorker+".znect699.workers.dev",old=G.baseline_version,next=G.candidate_version,publicOld=G.public_version;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,sha=/^[a-f0-9]{40}$/;
const need=(v,c)=>{if(!v)throw Error(c);};
const safe=e=>/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"operation_failed_inspect";
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const hash=v=>createHash("sha256").update(Buffer.isBuffer(v)?v:JSON.stringify(canon(v))).digest("hex");
function parse(q){need(q&&Object.keys(q).length===Object.keys(G).length+1&&Object.entries(G).every(([k,v])=>q[k]===v)&&sha.test(q.prepared_sha||""),"grant_denied");return q;}
function git(args){return execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"}}).trim();}
function guard(){
 const h=git(["rev-parse","HEAD"]),q=parse(JSON.parse(readFileSync(req,"utf8"))),age=Date.now()-Number(git(["show","-s","--format=%ct",h]))*1000;
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===h&&age>=0&&age<25*60000,"context_or_expired");
 need(git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===h+"\trefs/heads/"+branch&&git(["rev-parse","HEAD^"])===q.prepared_sha&&git(["diff","--name-only",h+"^",h])===req&&git(["status","--porcelain","--untracked-files=no"])==="","stale_request");
 git(["merge-base","--is-ancestor",G.source_sha,h]);
 const changed=git(["diff","--name-only",G.source_sha,h,"--","plugins/znect-ci-bridge"]).split("\n").filter(Boolean);
 need(changed.every(x=>/^plugins\/znect-ci-bridge\/(?:documentation|research)\//.test(x)),"accepted_source_changed");return h;
}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function budget(deadline,max=45000){const left=deadline-Date.now();need(left>0,"operation_deadline");return Math.max(1,Math.min(max,left));}
const only=id=>[{version_id:id,percentage:100}];
const stage=(a,b)=>[{version_id:a,percentage:100},{version_id:b,percentage:0}];
const eqRows=(a,b)=>Array.isArray(a)&&a.length===b.length&&new Set(a.map(x=>x.version_id)).size===a.length&&b.every(y=>a.some(x=>x.version_id===y.version_id&&x.percentage===y.percentage));
function allocation(list,expected){const d=list?.deployments?.[0];need(d?.id===expected.id&&eqRows(d.versions,expected.versions),"allocation_drift");return d;}
function newState(id,versions,previous){need(uuid.test(id||"")&&id!==previous,"deployment_identity");return {id,versions};}
const originalOwner={id:G.baseline_deployment,versions:only(old)},originalPublic={id:G.public_deployment,versions:only(publicOld)};
const secrets=["CIRCLECI_TOKEN","MCP_ACCESS_TOKEN","WEB_ACCESS_TOKEN","ZNECT_PRIVATE_RELAY_ENABLED","ZNECT_PRIVATE_RELAY_GITHUB_TOKEN","ZNECT_PRIVATE_RELAY_PILOT","ZNECT_PROJECT_REGISTRY","ZNECT_RELAY_POLICY"],keep=[...secrets,"EVENT_STORE","MCP_RATE_LIMITER"];
function bindings(v){const a=v.bindings??v.resources?.bindings,b=Array.isArray(a)?a:a&&typeof a==="object"?Object.entries(a).map(([name,value])=>({...value,name})):null;need(Array.isArray(b)&&b.every(x=>typeof x.name==="string"&&typeof x.type==="string")&&new Set(b.map(x=>x.name)).size===b.length,"binding_shape");need(b.map(x=>x.name).sort().join(",")===[...keep].sort().join(","),"binding_inventory");const m=new Map(b.map(x=>[x.name,x]));need(secrets.every(n=>m.get(n)?.type==="secret_text"),"secret_binding");const d=m.get("EVENT_STORE"),r=m.get("MCP_RATE_LIMITER");need(d?.type==="durable_object_namespace"&&d.class_name==="BuildEventStore"&&/^[a-f0-9]{32}$/i.test(d.namespace_id||"")&&(!d.script_name||d.script_name===worker)&&!d.environment&&!d.dispatch_namespace,"namespace_drift");need(r?.type==="ratelimit"&&String(r.namespace_id)==="2026111101"&&r.simple?.limit===60&&r.simple?.period===60&&!r.simple?.mitigation_timeout,"limiter_drift");return hash(b.map(x=>x.type==="secret_text"?{name:x.name,type:x.type}:x).sort((a,b)=>a.name.localeCompare(b.name)));}
function proof(a,b){need(a.id===old&&a.annotations?.["workers/tag"]==="ae2f6f0a9cbbef3b6bfecf8254539b43756d84aa"&&a.migration_tag==="v1","baseline_identity");need(b.id===next&&b.annotations?.["workers/tag"]===G.source_sha&&b.annotations?.["workers/message"]==="owner-native-2-0-named-upload-20261207-01","candidate_identity");const fp=bindings(a);need(bindings(b)===fp,"binding_drift");for(const k of ["compatibility_date","compatibility_flags","limits","placement","cache_options","usage_model","tail_consumers"])need(hash(a[k]??null)===hash(b[k]??null),"runtime_drift");need(b.migration_tag==null||b.migration_tag==="v1","migration_drift");need(!b.migrations||!Object.keys(b.migrations).length,"migration_drift");need(b.main_module==="index.js"&&b.modules?.length===1,"module_inventory");const m=b.modules[0];need(m.name==="index.js"&&m.content_type==="application/javascript+module"&&typeof m.content_base64==="string","module_shape");const code=Buffer.from(m.content_base64,"base64");need(code.length===2416720&&hash(code)==="c352d8d021db88cec780e5463359466f623bbc1ac6927d5f78f4eaf781249f65","module_drift");return fp;}
function identity(x,mode){need(x?.service==="znect-ci-bridge"&&x.product_version==="2.0.0"&&x.active_mode===mode&&x.client_authentication==="verified_for_this_request"&&x.permissions==="read-only"&&x.provider_connectivity==="not_checked"&&x.ai_client_connection==="not_checked"&&x.connection_modes?.length===2&&x.connection_modes.includes("standard")&&x.connection_modes.includes("mcp")&&x.diagnostic_protocol?.artifact_catalog_versions?.includes(2),"wrong_identity");}
async function readJson(r){const chunks=[];let n=0;try{for await(const chunk of r.body){n+=chunk.length;need(n<=65536,"response_limit");chunks.push(chunk);}const raw=Buffer.concat(chunks).toString("utf8");if(r.headers.get("content-type")?.includes("text/event-stream")){for(const line of raw.split(/\r?\n/)){if(line.startsWith("data:")){const d=JSON.parse(line.slice(5));if(d.id===1)return d;}}throw Error("rpc_missing");}return JSON.parse(raw);}catch(e){if(e?.message==="response_limit"||e?.message==="rpc_missing")throw e;throw Error("invalid_response");}}
function rpcInfo(d){need(d?.id===1&&!d.error&&!d.result?.isError&&typeof d.result?.content?.[0]?.text==="string","rpc_error");try{return JSON.parse(d.result.content[0].text);}catch{throw Error("rpc_shape");}}
const publicKeep=["PUBLIC_SESSION_KEY","PUBLIC_SESSION_STORE","PUBLIC_QUOTA_STORE","PUBLIC_ADMISSION_LIMITER","PUBLIC_READ_LIMITER"],marker="ZNECT_PUBLIC_SOURCE_SHA",legacy="LEGACY_BRIDGE";
function rows(v){
 const a=v?.bindings??v?.resources?.bindings,b=Array.isArray(a)?a:a&&typeof a==="object"?Object.entries(a).map(([name,value])=>({...value,name})):null;
 need(Array.isArray(b)&&b.every(x=>typeof x.name==="string"&&typeof x.type==="string")&&new Set(b.map(x=>x.name)).size===b.length,"binding_shape");
 return b.map(x=>x.type==="secret_text"?{name:x.name,type:x.type}:x).sort((a,b)=>a.name.localeCompare(b.name));
}
function bindingProof(v,isOld){
 const b=rows(v),expected=[...publicKeep,marker,legacy].sort(),m=new Map(b.map(x=>[x.name,x]));
 need(b.map(x=>x.name).sort().join(",")===expected.join(","),"binding_inventory");
 need(m.get("PUBLIC_SESSION_KEY")?.type==="secret_text","secret_binding");
 for(const [name,cls] of [["PUBLIC_SESSION_STORE","PublicSessionStore"],["PUBLIC_QUOTA_STORE","PublicQuotaStore"]]){
  const x=m.get(name);need(x?.type==="durable_object_namespace"&&x.class_name===cls&&/^[a-f0-9]{32}$/i.test(x.namespace_id||"")&&(!x.script_name||x.script_name===publicWorker)&&!x.environment&&!x.dispatch_namespace,"namespace_drift");
 }
 need(m.get("PUBLIC_SESSION_STORE").namespace_id!==m.get("PUBLIC_QUOTA_STORE").namespace_id,"namespace_overlap");
 for(const [name,id] of [["PUBLIC_ADMISSION_LIMITER","2026112701"],["PUBLIC_READ_LIMITER","2026112702"]]){
  const x=m.get(name);need(x?.type==="ratelimit"&&String(x.namespace_id)===id&&x.simple?.limit===60&&x.simple?.period===60&&!x.simple.mitigation_timeout,"limiter_drift");
 }
 need(m.get(marker)?.type==="plain_text"&&m.get(marker).text===(isOld?G.public_source:G.source_sha),"marker_drift");
  {const x=m.get(legacy);need(x?.type==="service"&&x.service==="znect-ci-bridge"&&(!x.environment||x.environment==="production")&&(isOld?!x.entrypoint:x.entrypoint==="ZnectNativeReadV2"),"service_drift");}
 return hash(b.filter(x=>publicKeep.includes(x.name)));
}
function runtime(v,isOld){
 need(/^2026-11-11(?:T00:00:00(?:\.000)?Z)?$/.test(v.compatibility_date||"")&&Array.isArray(v.compatibility_flags)&&v.compatibility_flags.length===1&&v.compatibility_flags[0]==="nodejs_compat","runtime_drift");
 need(isOld?v.migration_tag==="public-v2":v.migration_tag===undefined||v.migration_tag===null||v.migration_tag==="public-v2","migration_drift");
 need(!v.migrations||!Object.keys(v.migrations).length,"unexpected_migrations");
 if(v.exports){need(typeof v.exports==="object"&&!Array.isArray(v.exports),"exports_shape");for(const [n,e] of Object.entries(v.exports)){need(e&&(e.state===undefined||e.state==="created"),"lifecycle_change");if(e.type==="durable-object")need(["PublicSessionStore","PublicQuotaStore"].includes(n)&&e.storage==="sqlite"&&!e.container,"namespace_change");else need(e.type==="worker"&&n==="default","entrypoint_change");}}
 need(!v.assets&&!v.containers?.length,"unsupported_resources");
 return {compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"]};
}
function payload(v,code){
 need(v.id===publicOld&&v.annotations?.["workers/tag"]===G.public_source,"baseline_identity");bindingProof(v,true);
 const rt=runtime(v,true);need(Buffer.isBuffer(code)&&code.length>100000&&code.length<=12*1024*1024,"module_size");
 const result={...rt,main_module:"index.js",bindings:[...publicKeep.map(name=>({name,type:"inherit",old_name:name,version_id:publicOld})),{name:marker,type:"plain_text",text:G.source_sha},{name:legacy,type:"service",service:"znect-ci-bridge",entrypoint:"ZnectNativeReadV2"}],annotations:{"workers/tag":G.source_sha,"workers/message":G.request_id},modules:[{name:"index.js",content_type:"application/javascript+module",content_base64:code.toString("base64")}]};
 for(const k of ["limits","placement","cache_options","usage_model","tail_consumers"])if(v[k]!==undefined&&v[k]!==null)result[k]=v[k];
 need(result.bindings.filter(x=>x.name===legacy&&x.type==="service"&&x.service==="znect-ci-bridge"&&x.entrypoint==="ZnectNativeReadV2").length===1&&!("migrations" in result)&&!("exports" in result),"unsafe_payload");return result;
}
function confirm(a,b,id,code){
 need(uuid.test(id)&&id!==publicOld&&id!==G.public_prior_version&&b.id===id&&b.annotations?.["workers/tag"]===G.source_sha&&b.annotations?.["workers/message"]===G.request_id,"uploaded_identity");
 runtime(b,false);need(bindingProof(a,true)===bindingProof(b,false),"storage_bindings_changed");
 for(const k of ["limits","placement","cache_options","usage_model","tail_consumers"])need(hash(a[k]??null)===hash(b[k]??null),"runtime_settings_changed");
 need(b.main_module==="index.js"&&Array.isArray(b.modules)&&b.modules.length===1,"module_inventory");
 const m=b.modules[0];need(m.name==="index.js"&&m.content_type==="application/javascript+module"&&typeof m.content_base64==="string"&&Buffer.from(m.content_base64,"base64").equals(code),"module_changed");
}
const dir=()=>{need(typeof process.env.RUNNER_TEMP==="string"&&process.env.RUNNER_TEMP.startsWith("/"),"runner_temp");return join(process.env.RUNNER_TEMP,"cibridge-native-cutover");};
function prepare(){
 const head=guard(),d=dir();mkdirSync(d,{mode:0o700});const cfg=join(d,"wrangler.json"),out=join(d,"bundle");
 writeFileSync(cfg,JSON.stringify({name:publicWorker,main:join(root,"src/public-worker.ts"),compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],durable_objects:{bindings:[{name:"PUBLIC_SESSION_STORE",class_name:"PublicSessionStore"},{name:"PUBLIC_QUOTA_STORE",class_name:"PublicQuotaStore"}]},migrations:[{tag:"public-v1",new_sqlite_classes:["PublicSessionStore"]},{tag:"public-v2",new_sqlite_classes:["PublicQuotaStore"]}],ratelimits:[{name:"PUBLIC_ADMISSION_LIMITER",namespace_id:"2026112701",simple:{limit:60,period:60}},{name:"PUBLIC_READ_LIMITER",namespace_id:"2026112702",simple:{limit:60,period:60}}]}),{flag:"wx",mode:0o600});
 try{execFileSync(join(root,"node_modules/.bin/wrangler"),["deploy","--config",cfg,"--dry-run","--outdir",out],{cwd:root,env:{PATH:process.env.PATH,HOME:process.env.HOME,CI:"true",WRANGLER_SEND_METRICS:"false"},stdio:"pipe",timeout:360000,maxBuffer:8*1024*1024});}catch{throw Error("bundle_failed");}
 const entries=readdirSync(out,{withFileTypes:true}),js=entries.filter(x=>x.isFile()&&x.name.endsWith(".js"));
 need(js.length===1&&entries.every(x=>x.isFile()&&(/\.(?:js|map)$/.test(x.name)||x.name==="README.md")),"module_inventory");
 const code=readFileSync(join(out,js[0].name));need(code.length>100000&&code.length<=12*1024*1024,"module_size");
 writeFileSync(join(d,"index.js"),code,{flag:"wx",mode:0o600});
 writeFileSync(join(d,"manifest.json"),JSON.stringify({head,source:G.source_sha,sha256:hash(code),bytes:code.length}),{flag:"wx",mode:0o600});
 console.log("NATIVE_CUTOVER_BUNDLE "+JSON.stringify({source:G.source_sha,bytes:code.length,sha256:hash(code),old_code_used:false}));
}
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
const rpcBody=(name,args)=>({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}});
const tools=new Set(["get_bridge_info","list_projects","list_recent_runs","get_run_details","get_job_details","list_job_artifacts","get_job_artifact","get_job_logs"]);
const route=/^\/api\/v1\/(?:bridge|projects|runs(?:\/[a-f0-9-]{36})?|jobs\/[a-f0-9-]{36}(?:\/(?:artifacts|artifact|logs))?)$/i;
function makeClient(web,mcp,outerDeadline=Infinity){
 const deadline=Math.min(Date.now()+420000,outerDeadline);let webCalls=0,mcpCalls=0,lastFailure=null;
 async function call(path,params,token,body,expected=[200]){
  need((body?path==="/mcp"&&tools.has(body.params.name):route.test(path)),"route_denied");
  need(Date.now()<deadline,"audit_deadline");
  if(body)need(++mcpCalls<=48,"mcp_call_budget");else need(++webCalls<=48,"web_call_budget");
  const url=new URL(path,origin);for(const [k,v] of Object.entries(params||{}))url.searchParams.set(k,String(v));need(url.origin===origin,"origin_denied");
  const headers={Accept:"application/json, text/event-stream",...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":body.params.name}:{})};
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

const fixtureProjects=[{name:"Native migration continuity fixture",repository:"https://github.com/Znect-god/znect-build",circleProject:"gh/Znect-god/znect-build"}];
function projectFixture(data){const p=data?.projects;need(p?.length===1&&p[0].name===fixtureProjects[0].name&&p[0].connections?.length===1&&p[0].connections[0].provider==="circleci","fixture_scope");return p[0].id+":"+p[0].connections[0].id;}
function scope(data){const p=data?.projects?.filter(x=>x.id==="znect-build");need(p?.length===1,"build_scope");const c=p[0].connections?.filter(x=>x.provider==="circleci");need(c?.length===1&&typeof c[0].id==="string","build_connection");return p[0].id+":"+c[0].id;}
function fixtureKeys(pat){return Object.fromEntries(["web","mcp","temp"].map(mode=>[mode,createHmac("sha256",pat).update("znect/cibridge/migration/"+G.request_id+"/"+mode).digest("hex")]));}
function publicClient(web,mcp,pat,fetcher=fetch,deadline=()=>Infinity){
 let calls=0;
 async function call(path,method="GET",key,body,expected=200,override){
  need(++calls<=100,"public_call_budget");
  need(/^\/(?:health|public\/connection\/(?:web|mcp)(?:\/(?:check|verify))?|public\/session|api\/v1\/(?:bridge|projects)|mcp)$/.test(path),"public_path");
  const isMcp=path==="/mcp";if(isMcp)need(body&&["list_projects","get_bridge_info"].includes(body.params?.name),"public_rpc");
  need(!override||uuid.test(override),"public_override");
  const headers={Origin:publicOrigin,Accept:"application/json, text/event-stream",...(key?{Authorization:"Bearer "+key}:{}),...(body?{"Content-Type":"application/json"}:{}),...(isMcp?{"MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":body.params.name}:{}),...(override?{"Cloudflare-Workers-Version-Overrides":publicWorker+'="'+override+'"'}:{})};
  const r=await fetcher(publicOrigin+path,{method,headers,body:body?JSON.stringify(body):undefined,redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(budget(deadline(),45000))});
  if(!(Array.isArray(expected)?expected:[expected]).includes(r.status)){await r.body?.cancel();throw Error("public_http_"+r.status);}
  if(r.status!==200&&r.status!==201){await r.body?.cancel();return {status:r.status};}
  const chunks=[];let n=0;for await(const chunk of r.body){n+=chunk.length;need(n<=1000000,"public_response_limit");chunks.push(chunk);}
  const raw=Buffer.concat(chunks).toString("utf8");let data;
  // Creation response intentionally contains only newly issued temporary capabilities.
  if(path!=="/public/session")need(!raw.includes(web)&&!raw.includes(mcp)&&!raw.includes(pat),"public_secret_leak");
  if(r.headers.get("content-type")?.includes("text/event-stream")){for(const l of raw.split(/\r?\n/))if(l.startsWith("data:")){const x=JSON.parse(l.slice(5));if(x.id===1){data=x;break;}}}else data=JSON.parse(raw);
  need(data&&typeof data==="object","public_response");return {status:r.status,data};
 }
 async function mode(mode,key,tool,override,expected=200){const isMcp=mode==="mcp",r=await call(isMcp?"/mcp":tool==="get_bridge_info"?"/api/v1/bridge":"/api/v1/projects",isMcp?"POST":"GET",key,isMcp?rpcBody(tool,{}):undefined,expected,override);if(expected!==200)return r.status;return isMcp?rpcInfo(r.data):r.data;}
 async function info(mode,key,override){identity(await modeCall(mode,key,"get_bridge_info",override),mode==="web"?"standard":"mcp");}
 const modeCall=mode;
 async function health(version,source,override){const h=(await call("/health","GET",undefined,undefined,200,override)).data;need(h.status==="ok"&&h.product_version===version&&h.configured_source_sha===source&&h.legacy_backend==="available","public_wrong_runtime");}
 return {call,mode,info,health,count:()=>calls};
}
// Migration preserves the exact already active, independently reviewed policy;
// product attribution/scheduled-delivery release acceptance is a separate gate.
const inheritedPolicyDigest="cb97cd5c26b73efd450197908699ad06051c00bd36da3374cd17b3df432f5019";
function verifiedInheritedPolicy(x,comparison){
 need(x?.schema_version===1&&x.policy_state==="valid"&&x.relay_enabled===true&&x.route_count===5&&x.bound_route_count===0&&x.registered_route_count===5&&x.shared_main_route_count===0&&x.source_attribution==="unverified","relay_policy_unverified");
 need(comparison&&Object.keys(comparison).join(",")==="policy_matches"&&comparison.policy_matches===true,"relay_policy_digest_mismatch");
 return {policy_state:"valid",route_count:5,bound_route_count:0,registered_route_count:5,shared_main_route_count:0,relay_enabled:true,reviewed_archive_digest_matches:true,source_attribution:"unverified"};
}
async function policy(web,override,deadline=Infinity){
 const h={Authorization:"Bearer "+web,Accept:"application/json",...(override?{"Cloudflare-Workers-Version-Overrides":worker+'="'+override+'"'}:{})};
 async function read(headers,kind){const r=await fetch(origin+"/internal/relay-policy-status",{method:"GET",headers,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(budget(deadline,20000))});if(r.status!==200){await r.body?.cancel();throw Error("relay_policy_"+kind+"_http_"+r.status);}return readJson(r);}
 return verifiedInheritedPolicy(await read(h,"summary"),await read({...h,"x-znect-expected-policy-sha256":inheritedPolicyDigest},"digest"));
}

async function ownerInfo(web,mcp,override,deadline=Infinity){
 for(const [mode,key,expected] of [["standard",web,200],["mcp",mcp,200],["standard",mcp,401],["mcp",web,401],["standard",null,401],["mcp",null,401]]){
  const isMcp=mode==="mcp",headers={Accept:"application/json, text/event-stream",...(key?{Authorization:"Bearer "+key}:{}),...(override?{"Cloudflare-Workers-Version-Overrides":worker+'="'+override+'"'}:{}),...(isMcp?{"Content-Type":"application/json","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":"get_bridge_info"}:{})};
  const r=await fetch(origin+(isMcp?"/mcp":"/api/v1/bridge"),{method:isMcp?"POST":"GET",headers,...(isMcp?{body:JSON.stringify(rpcBody("get_bridge_info",{}))}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(budget(deadline,20000))});
  if(r.status!==expected){await r.body?.cancel();throw Error("owner_identity_http_"+r.status);}if(expected!==200){await r.body?.cancel();continue;}const x=await readJson(r);identity(isMcp?rpcInfo(x):x,mode);
 }
}
// An exact normal allocation can take time to reach the request location.
// Retry only explicit 404, never authentication, throttle, wrong identity,
// policy digest/count mismatch or provider-data errors.
async function readyOwner(verify,checkAllocation,observed,sleep=pause){
 for(let attempt=1;attempt<=4;attempt++){
  await sleep(attempt===1?5000:3000);await checkAllocation();
  try{const p=await verify();observed.push({attempt,status:"verified_2_0"});return p;}
  catch(e){const code=safe(e);observed.push({attempt,status:code});if(!["owner_identity_http_404","relay_policy_summary_http_404","relay_policy_digest_http_404"].includes(code)||attempt===4)throw e;}
 }
 throw Error("owner_readiness_exhausted");
}
// Rollback never overwrites an unrelated allocation; never restore owner while
// public is not verified on its prior allocation. The orchestration tests below
// exercise this exact recovery function with injected failure/drift.
async function recover(state,ops,report){
 let publicSafe=false;
 try{await ops.ensure("public",state.public);if(state.public.id!==originalPublic.id){state.public=await ops.move("public",state.public,only(publicOld),true);report.public_restored=state.public.id;}await ops.ensure("public",state.public);publicSafe=eqRows(state.public.versions,only(publicOld));}catch(e){report.public_restore_failure=safe(e);}
 if(publicSafe){try{await ops.ensure("owner",state.owner);if(state.owner.id!==originalOwner.id){state.owner=await ops.move("owner",state.owner,only(old),true);report.owner_restored=state.owner.id;}await ops.ensure("owner",state.owner);report.rollback_verified=eqRows(state.owner.versions,only(old));}catch(e){report.owner_restore_failure=safe(e);}}
 return publicSafe&&report.rollback_verified===true;
}
async function selfTest(){
 let n=await catalogSelfTest();const check=async f=>{await f();n++;};
 await check(()=>assert.equal(parse({...G,prepared_sha:"a".repeat(40)}).operation,G.operation));
 await check(()=>assert.throws(()=>parse({...G,prepared_sha:"a".repeat(40),extra:1}),/grant_denied/));
 await check(()=>assert.throws(()=>parse({...G,prepared_sha:"a".repeat(40),candidate_version:old}),/grant_denied/));
 await check(()=>assert.throws(()=>allocation({deployments:[{id:originalOwner.id,versions:only(next)}]},originalOwner),/allocation_drift/));
 await check(()=>assert.throws(()=>allocation({deployments:[{id:originalOwner.id,versions:[...only(old),...only(old)]}]},originalOwner),/allocation_drift/));
 await check(()=>assert.equal(fixtureKeys("fixture-pat").web.length,64));
 await check(()=>assert.equal(new Set(Object.values(fixtureKeys("fixture-pat"))).size,3));
 const mock=(failPublic=false)=>{const order=[];let count=0;return {order,ensure:async(w,s)=>{if(failPublic&&w==="public")throw Error("allocation_drift");},move:async(w,s,rows)=>{order.push(w);return {id:"fixture-"+(++count),versions:rows};}};};
 await check(async()=>{let m=mock(),r={},s={owner:{id:"owner-new",versions:only(next)},public:{id:"public-new",versions:only("candidate")}};assert.equal(await recover(s,m,r),true);assert.deepEqual(m.order,["public","owner"]);});
 await check(async()=>{let m=mock(true),r={},s={owner:{id:"owner-new",versions:only(next)},public:{id:"public-new",versions:only("candidate")}};assert.equal(await recover(s,m,r),false);assert.deepEqual(m.order,[]);});
 await check(async()=>{let m=mock(),r={},s={owner:{...originalOwner},public:{...originalPublic}};assert.equal(await recover(s,m,r),true);assert.deepEqual(m.order,[]);});
 const a={id:publicOld,annotations:{"workers/tag":G.public_source},compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],migration_tag:"public-v2",bindings:[{name:publicKeep[0],type:"secret_text",text:"never_include_secret"},{name:publicKeep[1],type:"durable_object_namespace",class_name:"PublicSessionStore",namespace_id:"a".repeat(32)},{name:publicKeep[2],type:"durable_object_namespace",class_name:"PublicQuotaStore",namespace_id:"b".repeat(32)},{name:publicKeep[3],type:"ratelimit",namespace_id:"2026112701",simple:{limit:60,period:60}},{name:publicKeep[4],type:"ratelimit",namespace_id:"2026112702",simple:{limit:60,period:60}},{name:marker,type:"plain_text",text:G.public_source},{name:legacy,type:"service",service:"znect-ci-bridge"}]};
 const code=Buffer.alloc(100001,65),body=payload(a,code),id="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",b={...a,id,annotations:body.annotations,main_module:"index.js",modules:body.modules,migration_tag:null,bindings:a.bindings.map(x=>x.name===marker?{...x,text:G.source_sha}:x.name===legacy?{...x,entrypoint:"ZnectNativeReadV2"}:x)};
 await check(()=>assert.equal(body.bindings.filter(x=>x.type==="inherit").length,5));
 await check(()=>assert(!JSON.stringify(body).includes("never_include_secret")&&!body.migrations&&!body.exports));
 await check(()=>confirm(a,b,id,code));
 await check(()=>assert.throws(()=>confirm(a,{...b,bindings:b.bindings.map(x=>x.name===legacy?{...x,entrypoint:"default"}:x)},id,code),/service_drift/));
 await check(()=>assert.throws(()=>confirm(a,{...b,bindings:b.bindings.filter(x=>x.name!==legacy)},id,code),/binding_inventory/));
 await check(()=>assert.throws(()=>confirm(a,{...b,bindings:b.bindings.map(x=>x.name===publicKeep[1]?{...x,namespace_id:"c".repeat(32)}:x)},id,code),/storage_bindings_changed/));
 await check(()=>assert.throws(()=>payload({...a,migration_tag:"public-v3"},code),/migration_drift/));
 await check(()=>assert.throws(()=>budget(Date.now()-1000),/operation_deadline/));
 await check(()=>assert(budget(Infinity,1000)===1000));
 const p={schema_version:1,policy_state:"valid",relay_enabled:true,route_count:5,bound_route_count:0,registered_route_count:5,shared_main_route_count:0,source_attribution:"unverified"};
 await check(()=>assert(verifiedInheritedPolicy(p,{policy_matches:true}).reviewed_archive_digest_matches));
 await check(()=>assert.throws(()=>verifiedInheritedPolicy(p,{policy_matches:false}),/relay_policy_digest_mismatch/));
 await check(()=>assert.throws(()=>verifiedInheritedPolicy({...p,registered_route_count:4},{policy_matches:true}),/relay_policy_unverified/));
 await check(()=>assert.throws(()=>verifiedInheritedPolicy({...p,bound_route_count:5},{policy_matches:true}),/relay_policy_unverified/));
 await check(()=>assert.throws(()=>verifiedInheritedPolicy(p,{policy_matches:true,extra:1}),/relay_policy_digest_mismatch/));
 await check(async()=>{let calls=0,alloc=0;const obs=[];const v=await readyOwner(async()=>{if(++calls<3)throw Error("relay_policy_digest_http_404");return "ok";},async()=>{alloc++;},obs,async()=>{});assert.equal(v,"ok");assert.equal(calls,3);assert.equal(alloc,3);assert.equal(obs.length,3);});
 await check(async()=>{for(const err of ["owner_identity_http_401","owner_identity_http_429","wrong_identity","relay_policy_digest_mismatch","relay_policy_unverified"]){let calls=0;await assert.rejects(readyOwner(async()=>{calls++;throw Error(err);},async()=>{},[],async()=>{}),new RegExp(err));assert.equal(calls,1);}});
 await check(async()=>{let calls=0;await assert.rejects(readyOwner(async()=>{calls++;throw Error("relay_policy_summary_http_404");},async()=>{},[],async()=>{}),/relay_policy_summary_http_404/);assert.equal(calls,4);});
 await check(async()=>{let calls=0;await assert.rejects(readyOwner(async()=>{calls++;},async()=>{throw Error("allocation_drift");},[],async()=>{}),/allocation_drift/);assert.equal(calls,0);});
 console.log("NATIVE_CUTOVER_FIXTURES "+n+"/"+n+" PASS");
}
async function execute(){
 const head=guard(),d=dir(),file=join(d,"index.js"),mf=join(d,"manifest.json");need(lstatSync(file).isFile()&&lstatSync(mf).isFile(),"bundle_missing");const code=readFileSync(file),manifest=JSON.parse(readFileSync(mf,"utf8"));need(manifest.head===head&&manifest.source===G.source_sha&&manifest.sha256===hash(code)&&manifest.bytes===code.length,"bundle_drift");
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN,web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN,pat=process.env.CIRCLECI_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{32}$/i.test(account||"")&&typeof token==="string"&&token.length>0&&/^[a-f0-9]{64}$/.test(web||"")&&/^[a-f0-9]{64}$/.test(mcp||"")&&web!==mcp&&/^[!-~]{8,512}$/.test(pat||"")&&pat!==web&&pat!==mcp,"credentials_missing");
 const api="https://api.cloudflare.com/client/v4/accounts/"+account,state={owner:{...originalOwner},public:{...originalPublic}},report={request_id:G.request_id,source_sha:G.source_sha,engineering_run:G.engineering_run,checks:[],cleanup:{},complete:false,owner_active:false,public_active:false,rollback_verified:false,manual_inspection_required:false,cloud_writes:0,public_module_sha256:hash(code),public_module_bytes:code.length};
 const keys=fixtureKeys(pat);need(!Object.values(keys).includes(web)&&!Object.values(keys).includes(mcp),"fixture_collision");
 let deadline=Date.now()+12*60000;const pub=publicClient(web,mcp,pat,fetch,()=>deadline),owned=new Set();let temp=false,uploaded=null,fp=null,pfp=null,phase="preflight",uncertain=false;
 const pass=x=>report.checks.push(x);
 function paths(which){const w=which==="owner"?worker:publicWorker;return {script:"/workers/scripts/"+w,version:"/workers/workers/"+w+"/versions"};}
 async function call(which,kind,id,body){
  need(which==="owner"||which==="public","worker_denied");const {script,version}=paths(which);let path;
  if(kind==="deployments")path=script+"/deployments?per_page=1";
  else if(kind==="latest")path=script+"/versions?per_page=1";
  else if(kind==="schedules"||kind==="subdomain")path=script+"/"+kind;
  else if(kind==="version"){const allowed=which==="owner"?[old,next]:[publicOld,G.public_prior_version,uploaded];need(uuid.test(id||"")&&allowed.includes(id),"version_denied");path=version+"/"+id+"?include=modules";}
  else if(kind==="deploy"&&body){need(report.cloud_writes<10,"write_budget");path=script+"/deployments";}
  else if(kind==="upload"&&which==="public"&&body&&!uploaded){need(report.cloud_writes<10,"write_budget");path=version+"?deploy=false";}
  else throw Error("cloud_path_denied");
  if(body)report.cloud_writes++;
  const r=await fetch(api+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(budget(deadline,body?60000:20000))});
  if(!r.ok){let codes=[];try{const x=await r.json();codes=(x.errors??[]).map(e=>e.code).filter(Number.isSafeInteger).slice(0,5);}catch{}report.last_cloud_error={kind,worker:which,status:r.status,codes};throw Error("cloud_http_"+r.status);}
  const x=await r.json();need(x.success===true&&x.result,"cloud_response");return x.result;
 }
 async function ensure(which,expected){return allocation(await call(which,"deployments"),expected);}
 async function move(which,from,rows,rollback=false){
  if(!rollback){guard();need(deadline-Date.now()>90000,"insufficient_execution_budget");}await ensure(which,from);const allowed=which==="owner"?[only(next),stage(old,next),only(old)]:[only(uploaded),stage(publicOld,uploaded),only(publicOld)];
  need(rows.every(x=>uuid.test(x.version_id||""))&&allowed.some(x=>eqRows(rows,x)),"deployment_payload");
  if(rollback)need(eqRows(rows,only(which==="owner"?old:publicOld)),"rollback_payload");
  let x;try{x=await call(which,"deploy",null,{strategy:"percentage",versions:rows});}catch(e){try{await ensure(which,from);}catch{uncertain=true;}throw e;}
  let s;try{s=newState(x.id,rows,from.id);}catch(e){uncertain=true;throw e;}state[which]=s;report[which+"_last_deployment"]=s.id;await ensure(which,s);return s;
 }
 const ops={ensure,move};
 async function resources(){
  const [a,b,l,s,h,pa,pl,ps,ph]=await Promise.all([call("owner","version",old),call("owner","version",next),call("owner","latest"),call("owner","schedules"),call("owner","subdomain"),call("public","version",publicOld),call("public","latest"),call("public","schedules"),call("public","subdomain")]);
  need(l.items?.[0]?.id===next&&s.schedules?.length===1&&s.schedules[0].cron==="* * * * *"&&h.enabled===true&&h.previews_enabled===true,"owner_routing_drift");
  need(pl.items?.[0]?.id===(uploaded??G.public_prior_version)&&ps.schedules?.length===0&&ph.enabled===true&&ph.previews_enabled===false,"public_routing_drift");
  need(pa.id===publicOld&&pa.annotations?.["workers/tag"]===G.public_source,"public_baseline");runtime(pa,true);
  return {owner:proof(a,b),public:bindingProof(pa,true),publicMetadata:pa};
 }
 async function checkResources(){const r=await resources();need(r.owner===fp&&r.public===pfp,"resources_drift");return r.publicMetadata;}
 async function cleanup(){
  if(temp){try{await pub.call("/public/session","DELETE",keys.temp,undefined,[204,401]);await pub.mode("web",keys.temp,"list_projects",undefined,401);temp=false;report.cleanup.temporary=true;}catch{report.cleanup.temporary=false;}}
  for(const mode of [...owned]){try{await pub.call("/public/connection/"+mode,"DELETE",keys[mode],undefined,[204,401]);await pub.call("/public/connection/"+mode+"/check","POST",keys[mode],undefined,401);owned.delete(mode);report.cleanup[mode]=true;}catch{report.cleanup[mode]=false;}}
 }
 try{
  need(await verifyChecks(G.source_sha,githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||""))===G.engineering_run,"engineering_run_changed");pass("engineering_pin");
  await ensure("owner",state.owner);await ensure("public",state.public);let pre=await resources();fp=pre.owner;pfp=pre.public;pass("exact_allocations_and_resources");
  // Only a disposable, uniquely derived migration fixture is written to the old
  // public storage. Never alter existing user keys. No old CI report/log reads.
  phase="old_storage_fixture";await pub.health("1.0.0",G.public_source);
  for(const mode of ["web","mcp"]){await pub.call("/public/connection/"+mode+"/check","POST",keys[mode],undefined,401);owned.add(mode);const z=(await pub.call("/public/connection/"+mode,"POST",undefined,{circleToken:pat,projects:fixtureProjects,accessToken:keys[mode],retain:true},201)).data;need(z.saved===true&&z.mode===mode&&z.retention==="until_deleted","fixture_save");}
  const initial=projectFixture(await pub.mode("web",keys.web,"list_projects"));need(projectFixture(await pub.mode("mcp",keys.mcp,"list_projects"))===initial,"fixture_scope_mismatch");pass("old_wire_saved_fixture");
  phase="owner_policy_preview";guard();await ensure("public",state.public);await checkResources();await move("owner",state.owner,stage(old,next));await pause(5000);await ownerInfo(web,mcp,next,deadline);const policyBefore=await policy(web,next,deadline);report.preserved_policy=policyBefore;pass("owner_preview_policy_and_identity");
  phase="owner_cutover";await ensure("public",state.public);await checkResources();await move("owner",state.owner,only(next));report.owner_readiness=[];const normalPolicy=await readyOwner(async()=>{await ownerInfo(web,mcp,undefined,deadline);return policy(web,undefined,deadline);},async()=>{await ensure("owner",state.owner);await ensure("public",state.public);},report.owner_readiness);need(hash(normalPolicy)===hash(policyBefore),"relay_policy_drift");report.owner_active=true;pass("owner_active_2_0");
  phase="owner_provider_parity";const ac=makeClient(web,mcp,deadline);report.owner_catalog=await audit(ac);need(report.owner_catalog.complete,"owner_catalog_incomplete");pass("owner_provider_catalog_artifact_log_parity");
  phase="old_public_default_compatibility";const ow=scope(await ac.read("/api/v1/projects",{})),om=scope(await ac.rpc("list_projects",{}));need(ow===om,"owner_scope_mismatch");need(scope(await pub.mode("web",web,"list_projects"))===ow&&scope(await pub.mode("mcp",mcp,"list_projects"))===ow,"public_default_incompatible");await pub.mode("web",mcp,"list_projects",undefined,401);await pub.mode("mcp",web,"list_projects",undefined,401);pass("active_old_public_default_compatibility");
  phase="public_upload";guard();await ensure("owner",state.owner);await ensure("public",state.public);const pa=await checkResources(),body=payload(pa,code);let created;try{created=await call("public","upload",null,body);need(uuid.test(created.id||"")&&created.id!==publicOld&&created.id!==G.public_prior_version,"uploaded_identity");}catch(e){uncertain=true;throw e;}uploaded=created.id;report.public_candidate_version=uploaded;await pause(3000);confirm(pa,await call("public","version",uploaded),uploaded,code);await checkResources();pass("public_named_upload_exact_storage");
  phase="public_zero_preview";await ensure("owner",state.owner);await move("public",state.public,stage(publicOld,uploaded));await pause(5000);await pub.health("2.0.0",G.source_sha,uploaded);
  for(const [mode,key] of [["web",web],["mcp",mcp],["web",keys.web],["mcp",keys.mcp]])await pub.info(mode,key,uploaded);
  need(projectFixture(await pub.mode("web",keys.web,"list_projects",uploaded))===initial&&projectFixture(await pub.mode("mcp",keys.mcp,"list_projects",uploaded))===initial,"saved_fixture_mismatch");
  await pub.info("web","circleci-web:"+pat,uploaded);await pub.info("mcp","circleci-mcp:"+pat,uploaded);
  await pub.mode("web",mcp,"get_bridge_info",uploaded,401);await pub.mode("mcp",web,"get_bridge_info",uploaded,401);pass("public_named_rpc_saved_direct_preview");
  phase="public_cutover";await ensure("owner",state.owner);await checkResources();await move("public",state.public,only(uploaded));await pause(5000);await pub.health("2.0.0",G.source_sha);
  for(const [mode,key] of [["web",web],["mcp",mcp],["web",keys.web],["mcp",keys.mcp],["web","circleci-web:"+pat],["mcp","circleci-mcp:"+pat]])await pub.info(mode,key);
  for(const [mode,key] of [["web",mcp],["mcp",web],["web",keys.mcp],["mcp",keys.web],["web",null],["mcp",null],["web","circleci-mcp:"+pat],["mcp","circleci-web:"+pat]])await pub.mode(mode,key,"get_bridge_info",undefined,401);
  need(projectFixture(await pub.mode("web",keys.web,"list_projects"))===initial&&projectFixture(await pub.mode("mcp",keys.mcp,"list_projects"))===initial,"saved_fixture_mismatch");
  pass("public_active_2_0_independent_modes");
  phase="temporary_and_revocation";await pub.call("/public/connection/web/check","POST",keys.temp,undefined,401);temp=true;const t=(await pub.call("/public/session","POST",undefined,{circleToken:pat,projects:fixtureProjects,remember:false,manualWebToken:keys.temp},201)).data;need(/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(t.webToken||"")&&/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(t.mcpToken||""),"temporary_fixture");
  await pub.info("web",t.webToken);await pub.info("mcp",t.mcpToken);await pub.call("/public/session","DELETE",keys.temp,undefined,204);temp=false;report.cleanup.temporary=true;
  await pub.mode("web",t.webToken,"get_bridge_info",undefined,401);await pub.mode("mcp",t.mcpToken,"get_bridge_info",undefined,401);
  await pub.info("web",keys.web);await pub.info("mcp",keys.mcp);await pub.call("/public/connection/web","DELETE","circleci-web:"+pat,undefined,401);await pub.call("/public/connection/mcp","DELETE","circleci-mcp:"+pat,undefined,401);await pub.call("/public/connection/web","DELETE",keys.web,undefined,204);await pub.mode("web",keys.web,"get_bridge_info",undefined,401);owned.delete("web");report.cleanup.web=true;await pub.info("mcp",keys.mcp);await pub.call("/public/connection/mcp","DELETE",keys.mcp,undefined,204);await pub.mode("mcp",keys.mcp,"get_bridge_info",undefined,401);owned.delete("mcp");report.cleanup.mcp=true;await pub.info("web",web);await pub.info("mcp",mcp);await pub.info("web","circleci-web:"+pat);await pub.info("mcp","circleci-mcp:"+pat);pass("temporary_revoked_saved_independent_cleanup");
  phase="final";await ensure("owner",state.owner);await ensure("public",state.public);const p=await checkResources();confirm(p,await call("public","version",uploaded),uploaded,code);await pub.health("2.0.0",G.source_sha);need(owned.size===0&&!temp,"cleanup_incomplete");
  need(!uncertain,"uncertain_cloud_write");report.public_active=true;report.complete=true;pass("final_allocations_and_module");
 }catch(e){report.failure={phase,code:safe(e)};deadline=Date.now()+5*60000;const ok=await recover(state,ops,report);report.owner_active=ok?false:null;report.public_active=ok?false:null;if(ok){try{await cleanup();await pub.health("1.0.0",G.public_source);const a=scope(await pub.mode("web",web,"list_projects")),b=scope(await pub.mode("mcp",mcp,"list_projects"));need(a===b,"rollback_key_mismatch");report.restored_keys_verified=true;}catch(e){report.rollback_key_failure=safe(e);}}report.pending_fixture_modes=[...owned];report.pending_temporary_fixture=temp;report.manual_inspection_required=uncertain||!ok||owned.size!==0||temp||!report.restored_keys_verified;}
 report.public_calls=pub.count();report.owner_allocation=state.owner;report.public_allocation=state.public;report.named_rpc_hosted_verified=report.complete;report.physical_device_verified=false;report.all_user_records_verified=false;report.release_certified=false;console.log("NATIVE_ORDERED_CUTOVER "+JSON.stringify(report));if(!report.complete)process.exitCode=1;
}
async function main(){if(process.argv[2]==="--self-test"){await selfTest();return;}if(process.argv[2]==="--validate-request"){guard();console.log("NATIVE_CUTOVER_REQUEST_VALIDATED");return;}if(process.argv[2]==="--prepare"){prepare();return;}need(process.argv[2]==="--execute"&&process.argv.length===3,"argument_denied");await execute();}
main().catch(e=>{console.error("NATIVE_ORDERED_CUTOVER_FAILED "+safe(e));process.exitCode=1;});
