// Read-only key-continuity preflight: no credential values, writes or legacy data relay.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
const requestId="owner-key-continuity-preflight-20261207-01",requestPath=".github/znect-cloudflare-request.json";
const workers=["znect-ci-bridge","znect-ci-bridge-public-candidate","znect-ci-bridge-public-e6-oauth-staging"];
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,sha=/^[a-f0-9]{40}$/,hex=/^[a-f0-9]{64}$/;
const need=(v,c)=>{if(!v)throw Error(c);};
const git=a=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"}}).trim();
function guard(){
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head,"context");
 need(git(["ls-remote","https://github.com/Znect-god/znect-all-plugins.git","refs/heads/ci-bridge-2.0"])===head+"\trefs/heads/ci-bridge-2.0"&&git(["diff","--name-only",head+"^",head])===requestPath,"stale_request");
 const q=JSON.parse(readFileSync(requestPath,"utf8"));need(q.operation==="inspect"&&q.request_id===requestId&&Object.keys(q).length===2,"request_denied");
}
function bindings(v){
 let a=v?.resources?.bindings;
 if(!Array.isArray(a)&&a&&typeof a==="object")a=Object.entries(a).map(([name,b])=>({...b,name}));
 need(Array.isArray(a)&&a.every(b=>typeof b.name==="string"&&typeof b.type==="string")&&new Set(a.map(b=>b.name)).size===a.length,"bindings_invalid");return a;
}
function view(v,id){
 need(v.id===id,"version_identity");
 const a=bindings(v),get=n=>a.find(b=>b.name===n),ns=n=>{const b=get(n);return b?.type==="durable_object_namespace"&&/^[a-f0-9]{32}$/i.test(b.namespace_id||"")?b.namespace_id:null;};
 const secret=n=>get(n)?.type==="secret_text",tag=v.annotations?.["workers/tag"];
 return {version:id,source:sha.test(tag||"")?tag:null,session_key:secret("PUBLIC_SESSION_KEY"),static_web:secret("WEB_ACCESS_TOKEN"),static_mcp:secret("MCP_ACCESS_TOKEN"),provider:secret("CIRCLECI_TOKEN"),registry:secret("ZNECT_PROJECT_REGISTRY"),legacy_service:get("LEGACY_BRIDGE")?.type==="service",session_namespace:ns("PUBLIC_SESSION_STORE"),quota_namespace:ns("PUBLIC_QUOTA_STORE"),event_namespace:ns("EVENT_STORE"),migration:v.resources?.script_runtime?.migration_tag??null,script_hash:/^[a-f0-9]{64}$/i.test(v.resources?.script?.etag||"")?v.resources.script.etag:null};
}
function active(list){const d=list?.deployments?.[0];need(uuid.test(d?.id||"")&&d.versions?.length===1&&d.versions[0].percentage===100&&uuid.test(d.versions[0].version_id),"allocation_not_single");return {deployment:d.id,version:d.versions[0].version_id};}
function same(a,b){return a!==null&&a===b;}
function safeView(v){const {session_namespace,quota_namespace,event_namespace,...r}=v;return {...r,session_namespace_present:!!session_namespace,quota_namespace_present:!!quota_namespace,event_namespace_present:!!event_namespace};}
function selfTest(){
 const id="a".repeat(8)+"-aaaa-aaaa-aaaa-"+"a".repeat(12),v={id,annotations:{"workers/tag":"b".repeat(40)},resources:{bindings:[{name:"PUBLIC_SESSION_KEY",type:"secret_text",text:"DO_NOT_PRINT"},{name:"PUBLIC_SESSION_STORE",type:"durable_object_namespace",namespace_id:"c".repeat(32)}]}};
 const p=view(v,id);assert(p.session_key&&p.session_namespace==="c".repeat(32));assert(!JSON.stringify(safeView(p)).includes("DO_NOT_PRINT")&&!JSON.stringify(safeView(p)).includes("c".repeat(32)));assert.throws(()=>view(v,"wrong"));assert.throws(()=>bindings({resources:{bindings:[v.resources.bindings[0],v.resources.bindings[0]]}}));assert.throws(()=>active({deployments:[{id,versions:[{version_id:id,percentage:0}]}]}));assert(!same(null,null));console.log("CONTINUITY_FIXTURES PASS");
}
async function cloud(){
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
 need(/^[a-f0-9]{32}$/i.test(account||"")&&typeof token==="string"&&token.length>0,"cloud_credentials");
 async function get(worker,path){
  need(workers.includes(worker)&&/^\/(?:deployments\?per_page=1|versions\?per_page=1|versions\/[a-f0-9-]{36}|subdomain|schedules)$/.test(path),"path_denied");
  const r=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/scripts/"+worker+path,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
  if(!r.ok){await r.body?.cancel();throw Error("cloud_http_"+r.status);}
  const x=await r.json();need(x.success===true&&x.result,"cloud_response");return x.result;
 }
 const result={workers:[],comparison:null,mutated:false};
 const records=[];
 for(const worker of workers){
  try{
   const a=active(await get(worker,"/deployments?per_page=1"));
   const latest=(await get(worker,"/versions?per_page=1")).items?.[0]?.id;need(uuid.test(latest||""),"latest_invalid");
   const v=view(await get(worker,"/versions/"+a.version),a.version),l=view(await get(worker,"/versions/"+latest),latest);
   const routing=await get(worker,"/subdomain"),schedules=await get(worker,"/schedules");
   need(JSON.stringify(active(await get(worker,"/deployments?per_page=1")))===JSON.stringify(a),"deployment_changed");
   need((await get(worker,"/versions?per_page=1")).items?.[0]?.id===latest,"latest_changed");
   records.push({worker,v,l});result.workers.push({worker,deployment:a.deployment,active:safeView(v),latest:safeView(l),same_session_namespace:same(v.session_namespace,l.session_namespace),same_event_namespace:same(v.event_namespace,l.event_namespace),workers_dev:routing.enabled===true,previews:routing.previews_enabled===true,schedules:Array.isArray(schedules.schedules)?schedules.schedules.length:null});
  }catch(e){result.workers.push({worker,error:safe(e)});}
 }
 const old=records.find(r=>r.worker===workers[1]),staging=records.find(r=>r.worker===workers[2]);
 if(old&&staging)result.comparison={old_and_staging_share_session_namespace:same(old.v.session_namespace,staging.v.session_namespace),old_and_staging_share_quota_namespace:same(old.v.quota_namespace,staging.v.quota_namespace),secret_values_read:false};
 console.log("KEY_CONTINUITY_METADATA "+JSON.stringify(result));if(result.workers.some(w=>w.error))process.exitCode=1;
}
const rpc={jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"list_projects",arguments:{},_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}};
async function checkKeys(){
 const keys={web:process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp:process.env.LEGACY_MCP_ACCEPTANCE_TOKEN};
 need(hex.test(keys.web||"")&&hex.test(keys.mcp||"")&&keys.web!==keys.mcp,"protected_key_pair_unavailable");
 const out={mode:"read_only_migration_preflight",results:[],mutated:false};
 for(const worker of workers){
  const origin="https://"+worker+".znect699.workers.dev";
  try{
   const h=await fetch(origin+"/health",{redirect:"error",signal:AbortSignal.timeout(15000)});need(h.ok,"health_failed");const health=await h.json();
   const row={worker,version:/^\d+\.\d+\.\d+$/.test(health.product_version||"")?health.product_version:null,source:sha.test(health.configured_source_sha||"")?health.configured_source_sha:null,legacy:["not_configured","available","unavailable"].includes(health.legacy_backend)?health.legacy_backend:null,modes:{}};
   for(const mode of ["web","mcp"]){
    const m=mode==="mcp";
    const r=await fetch(origin+(m?"/mcp":"/api/v1/projects"),{method:m?"POST":"GET",headers:{Authorization:"Bearer "+keys[mode],Accept:m?"application/json, text/event-stream":"application/json",...(m?{"Content-Type":"application/json","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":"list_projects"}:{})},...(m?{body:JSON.stringify(rpc)}:{}),redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(25000)});
    let count=null,valid=false;
    if(r.ok){let n=0,parts=[];for await(const c of r.body){n+=c.length;need(n<=500000,"response_limit");parts.push(c);}let d,raw=Buffer.concat(parts).toString("utf8");if(m&&r.headers.get("content-type")?.includes("text/event-stream")){for(const l of raw.split(/\r?\n/))if(l.startsWith("data:")){const x=JSON.parse(l.slice(5));if(x.id===1){d=x;break;}}}else d=JSON.parse(raw);
     if(m){need(d?.id===1&&!d.error&&!d.result?.isError&&typeof d.result?.content?.[0]?.text==="string","rpc_shape");d=JSON.parse(d.result.content[0].text);}
     valid=Array.isArray(d?.projects);count=valid?d.projects.length:null;
    }else await r.body?.cancel();
    row.modes[mode]={http:r.status,catalog_valid:valid,project_count:count};
   }
   out.results.push(row);
  }catch(e){out.results.push({worker,error:safe(e)});}
 }
 console.log("KEY_CONTINUITY_AUTH "+JSON.stringify(out));if(out.results.some(r=>r.error))process.exitCode=1;
}
function safe(e){return /^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"operation_failed";}
async function main(){if(process.argv[2]==="--self-test"){selfTest();return;}guard();if(process.argv[2]==="metadata")await cloud();else if(process.argv[2]==="auth")await checkKeys();else throw Error("argument_denied");}
main().catch(e=>{console.error("KEY_CONTINUITY_FAILED "+safe(e));process.exitCode=1;});
