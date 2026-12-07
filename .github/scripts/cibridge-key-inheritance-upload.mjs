// Code-only inactive 2.0 update of the existing Combined Worker.
// Exact active-version secret inheritance. No secret export, old-runtime code,
// namespace lifecycle changes, deploy endpoint, scheduling change or activation.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFileSync,writeFileSync,mkdirSync,readdirSync,lstatSync} from "node:fs";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {PROFILES,plan} from "./cibridge-key-inheritance.mjs";
import {verifyChecks,githubReader} from "../../plugins/znect-ci-bridge/deploy/public/build.mjs";
const G=Object.freeze({"operation":"original_upload","request_id":"owner-key-inheritance-upload-original-20261207-01","source_sha":"c968be5bf32eab363ff47732b3cb9f57821a31d3","baseline_version":"459327a0-7e85-4be2-9d71-3a3726cbb199","baseline_deployment":"017b9076-5f46-462d-858f-8aa472dbcf2e"});
const P=PROFILES[0],req=".github/znect-cloudflare-request.json",root=resolve("plugins/znect-ci-bridge");
const origin="https://"+P.worker+".znect699.workers.dev";
const expectedPlan="5ecbf04c928fbe52d9fbf15a7eda659bc69c52f1a28502dc1d7afb898c006786";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const need=(v,c)=>{if(!v)throw Error(c);};
const safe=e=>/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"operation_failed_inspect_before_retry";
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const hash=v=>createHash("sha256").update(typeof v==="string"||Buffer.isBuffer(v)?v:JSON.stringify(canon(v))).digest("hex");
function grant(q){need(q&&Object.keys(q).length===Object.keys(G).length&&Object.entries(G).every(([k,v])=>q[k]===v),"grant_denied");return q;}
function git(args){return execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"}}).trim();}
function guard(){
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head,"context");
 need(git(["ls-remote","https://github.com/Znect-god/znect-all-plugins.git","refs/heads/ci-bridge-2.0"])===head+"\trefs/heads/ci-bridge-2.0"&&git(["diff","--name-only",head+"^",head])===req&&git(["status","--porcelain","--untracked-files=no"])==="","stale_request");
 grant(JSON.parse(readFileSync(req,"utf8")));git(["merge-base","--is-ancestor",G.source_sha,head]);
 need(git(["diff","--name-only",G.source_sha,head,"--","plugins/znect-ci-bridge/src","plugins/znect-ci-bridge/package.json","plugins/znect-ci-bridge/package-lock.json","plugins/znect-ci-bridge/tsconfig.json","plugins/znect-ci-bridge/test"])==="","accepted_runtime_changed");
 return head;
}
function allocation(list){const d=list?.deployments?.[0];need(d?.id===P.deployment&&d.versions?.length===1&&d.versions[0].version_id===P.active&&d.versions[0].percentage===100,"allocation_drift");}
function rows(v){
 const a=v?.bindings??v?.resources?.bindings;
 const b=Array.isArray(a)?a:a&&typeof a==="object"?Object.entries(a).map(([name,value])=>({...value,name})):null;
 need(Array.isArray(b)&&b.every(x=>typeof x.name==="string"&&typeof x.type==="string")&&new Set(b.map(x=>x.name)).size===b.length,"binding_shape");
 return b.map(x=>x.type==="secret_text"?{name:x.name,type:x.type}:x).sort((a,b)=>a.name.localeCompare(b.name));
}
function runtime(v){
 const f=v.compatibility_flags,d=v.compatibility_date;
 need(/^2026-11-11(?:T00:00:00(?:\.000)?Z)?$/.test(d||"")&&Array.isArray(f)&&f.length===1&&f[0]==="nodejs_compat","runtime_drift");
 return {compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"]};
}
function lifecycle(v,active=false){
 if(active)need(v.migration_tag==="v1","migration_tag_drift");
 else need(v.migration_tag===undefined||v.migration_tag===null||v.migration_tag==="v1","migration_tag_drift");
 if(v.migrations!==undefined&&v.migrations!==null)need(typeof v.migrations==="object"&&!Object.keys(v.migrations).length,"unexpected_migrations");
 if(v.exports!==undefined&&v.exports!==null){
  need(typeof v.exports==="object"&&!Array.isArray(v.exports),"exports_shape");
  for(const [name,e] of Object.entries(v.exports)){need(e&&(e.state===undefined||e.state==="created"),"lifecycle_change");
   if(e.type==="durable-object")need(name==="BuildEventStore"&&e.storage==="sqlite"&&!e.container,"namespace_change");
   else need(e.type==="worker"&&name==="default","entrypoint_change");
  }
 }
}
function payload(v,code){
 const p=plan(P,v);need(hash(p)===expectedPlan,"plan_changed");lifecycle(v,true);const rt=runtime(v);
 need(Buffer.isBuffer(code)&&code.length>100000&&code.length<=12*1024*1024,"module_size");
 const result={...rt,main_module:"index.js",bindings:p.bindings,annotations:{"workers/tag":G.source_sha,"workers/message":G.request_id},modules:[{name:"index.js",content_type:"application/javascript+module",content_base64:code.toString("base64")}]};
 // Preserve any existing version-specific runtime parameters, never copy a
 // full version body or secret values. Reject unsupported asset/containers.
 need(!v.assets&&!v.containers?.length,"unsupported_resources");
 for(const key of ["limits","placement","cache_options","usage_model","tail_consumers"])if(v[key]!==undefined&&v[key]!==null)result[key]=v[key];
 need(!("migrations" in result)&&!("exports" in result)&&!result.bindings.some(b=>b.version_id!==P.active||b.type!=="inherit"),"unsafe_payload");
 return result;
}
function confirm(old,next,id,code){
 need(uuid.test(id)&&id!==P.active&&id!==P.latest&&next.id===id&&next.annotations?.["workers/tag"]===G.source_sha&&next.annotations?.["workers/message"]===G.request_id,"uploaded_identity");
 runtime(next);lifecycle(next);need(hash(rows(old))===hash(rows(next)),"bindings_changed");
 for(const key of ["limits","placement","cache_options","usage_model","tail_consumers"])need(hash(old[key]??null)===hash(next[key]??null),"runtime_settings_changed");
 need(next.main_module==="index.js"&&Array.isArray(next.modules)&&next.modules.length===1,"module_inventory");
 const m=next.modules[0];need(m.name==="index.js"&&m.content_type==="application/javascript+module"&&typeof m.content_base64==="string"&&Buffer.from(m.content_base64,"base64").equals(code),"module_changed");
 return true;
}
function fixture(){
 const bindings=P.bindingNames.map(name=>P.secrets.includes(name)?{name,type:"secret_text",text:"never_include_secret"}:name==="MCP_RATE_LIMITER"?{name,type:"ratelimit"}:{name,type:"durable_object_namespace",class_name:"BuildEventStore",namespace_id:"a".repeat(32)});
 return {id:P.active,annotations:{"workers/tag":P.baselineSource},bindings,compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],migration_tag:"v1",exports:{BuildEventStore:{type:"durable-object",storage:"sqlite",state:"created"}}};
}
function selfTest(){
 const old=fixture(),code=Buffer.alloc(100001,65),p=payload(old,code),id="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",next={...old,id,annotations:p.annotations,main_module:"index.js",modules:p.modules,migration_tag:null};
 assert(p.bindings.length===10&&p.bindings.every(x=>x.type==="inherit"&&x.version_id===P.active)&&!("migrations" in p)&&!("exports" in p)&&!JSON.stringify(p).includes("never_include_secret"));
 assert(confirm(old,next,id,code));assert.throws(()=>grant({...G,source_sha:"0".repeat(40)}),/grant_denied/);
 assert.throws(()=>payload({...old,id:P.latest},code),/identity_drift/);
 assert.throws(()=>payload({...old,migration_tag:"v2"},code),/migration_tag_drift/);
 assert.throws(()=>payload({...old,migrations:{new_tag:"v2"}},code),/unexpected_migrations/);
 assert.throws(()=>payload({...old,exports:{BuildEventStore:{type:"durable-object",state:"deleted"}}},code),/lifecycle_change/);
 assert.throws(()=>payload({...old,exports:{Extra:{type:"durable-object",storage:"sqlite"}}},code),/namespace_change/);
 assert.throws(()=>confirm(old,{...next,modules:[{...next.modules[0],content_base64:"YQ=="}]},id,code),/module_changed/);
 assert.throws(()=>confirm(old,{...next,bindings:next.bindings.slice(1)},id,code),/bindings_changed/);
 assert.throws(()=>allocation({deployments:[{id:P.deployment,versions:[{version_id:P.active,percentage:0}]}]}),/allocation_drift/);
 console.log("NATIVE_INHERITANCE_UPLOAD_FIXTURES 11/11 PASS");
}
const outDir=()=>{need(typeof process.env.RUNNER_TEMP==="string"&&process.env.RUNNER_TEMP.startsWith("/"),"runner_temp");return join(process.env.RUNNER_TEMP,"cibridge-key-inheritance-original");};
function prepare(){
 const head=guard(),dir=outDir();mkdirSync(dir,{mode:0o700});
 const cfg=join(dir,"wrangler.json"),out=join(dir,"bundle");
 // Bundle the exact accepted 2.0 Combined entry; existing v1 schema is
 // supplied only for the local dry run. No cloud credentials reach bundler.
 writeFileSync(cfg,JSON.stringify({name:P.worker,main:join(root,"src/index.ts"),compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],durable_objects:{bindings:[{name:"EVENT_STORE",class_name:"BuildEventStore"}]},migrations:[{tag:"v1",new_sqlite_classes:["BuildEventStore"]}],ratelimits:[{name:"MCP_RATE_LIMITER",namespace_id:"2026111101",simple:{limit:60,period:60}}]}),{flag:"wx",mode:0o600});
 try{execFileSync(join(root,"node_modules/.bin/wrangler"),["deploy","--config",cfg,"--dry-run","--outdir",out],{cwd:root,env:{PATH:process.env.PATH,HOME:process.env.HOME,CI:"true",WRANGLER_SEND_METRICS:"false"},stdio:"pipe",timeout:360000,maxBuffer:8*1024*1024});}catch{throw Error("bundle_failed");}
 const entries=readdirSync(out,{withFileTypes:true}),js=entries.filter(x=>x.isFile()&&x.name.endsWith(".js"));
 need(js.length===1&&entries.every(x=>x.isFile()&&(/\.(?:js|map)$/.test(x.name)||x.name==="README.md")),"module_inventory");
 const code=readFileSync(join(out,js[0].name));need(code.length>100000&&code.length<=12*1024*1024,"module_size");
 writeFileSync(join(dir,"index.js"),code,{flag:"wx",mode:0o600});
 writeFileSync(join(dir,"manifest.json"),JSON.stringify({head,source:G.source_sha,sha256:hash(code),bytes:code.length}),{flag:"wx",mode:0o600});
 console.log("NATIVE_INHERITANCE_BUNDLE "+JSON.stringify({source:G.source_sha,bytes:code.length,sha256:hash(code),old_code_used:false}));
}
async function upload(){
 const head=guard(),dir=outDir(),file=join(dir,"index.js"),mf=join(dir,"manifest.json");need(lstatSync(file).isFile()&&lstatSync(mf).isFile(),"bundle_missing");
 const code=readFileSync(file),manifest=JSON.parse(readFileSync(mf,"utf8"));need(manifest.head===head&&manifest.source===G.source_sha&&manifest.sha256===hash(code)&&manifest.bytes===code.length,"bundle_drift");
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
 need(/^[a-f0-9]{32}$/i.test(account||"")&&typeof token==="string"&&token.length>0,"cloud_credentials");
 const api="https://api.cloudflare.com/client/v4/accounts/"+account,script="/workers/scripts/"+P.worker,version="/workers/workers/"+P.worker+"/versions";
 let wrote=false,uploaded=null;
 async function call(path,body){
  const read=path===script+"/deployments?per_page=1"||path===script+"/versions?per_page=1"||path===script+"/schedules"||path===script+"/subdomain"||path===version+"/"+P.active||(uploaded&&path===version+"/"+uploaded+"?include=modules");
  need(body?path===version+"?deploy=false"&&!wrote:read,"cloud_path_denied");
  if(body)wrote=true;
  const r=await fetch(api+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(body?60000:20000)});
  if(!r.ok){let codes=[];try{const x=await r.json();codes=(x.errors??[]).map(e=>e.code).filter(Number.isSafeInteger).slice(0,5);}catch{}if(body)console.log("NATIVE_INHERITANCE_UPLOAD_HTTP "+JSON.stringify({status:r.status,codes}));throw Error("cloud_http_"+r.status);}
  const x=await r.json();need(x.success===true&&x.result,"cloud_response");return x.result;
 }
 async function baseline(expectLatest){
  allocation(await call(script+"/deployments?per_page=1"));
  need((await call(script+"/versions?per_page=1")).items?.[0]?.id===expectLatest,"latest_drift");
  const [s,h,v]=await Promise.all([call(script+"/schedules"),call(script+"/subdomain"),call(version+"/"+P.active)]);
  need(s.schedules?.length===1&&s.schedules[0].cron==="* * * * *"&&h.enabled===true&&h.previews_enabled===true,"routing_drift");lifecycle(v,true);runtime(v);
  need(hash(plan(P,v))===expectedPlan,"plan_changed");return v;
 }
 const result={source:G.source_sha,request_id:G.request_id,active_version:P.active,baseline_deployment:P.deployment,old_latest:P.latest,uploaded_version:null,module_sha256:hash(code),module_bytes:code.length,activated:false,production_traffic_changed:false,secret_values_exported:false,complete:false};
 try{
  const verified=await verifyChecks(G.source_sha,githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||""));need(verified===47719859202,"engineering_run_changed");
  const old=await baseline(P.latest),body=payload(old,code);guard();
  need(hash(rows(await baseline(P.latest)))===hash(rows(old)),"bindings_changed");guard();
  const created=await call(version+"?deploy=false",body);need(uuid.test(created.id||"")&&created.id!==P.active&&created.id!==P.latest,"uploaded_identity");uploaded=created.id;result.uploaded_version=uploaded;
  await new Promise(r=>setTimeout(r,3000));
  const next=await call(version+"/"+uploaded+"?include=modules");confirm(old,next,uploaded,code);
  need(hash(rows(await baseline(uploaded)))===hash(rows(old)),"bindings_changed");
  result.bindings_preserved=true;result.module_verified=true;result.complete=true;
 }catch(e){result.failure=safe(e);result.manual_inspection_required=wrote;}
 console.log("NATIVE_INHERITANCE_UPLOAD "+JSON.stringify(result));if(!result.complete)process.exitCode=1;
}
async function main(){if(process.argv[2]==="--self-test"){selfTest();return;}if(process.argv[2]==="--prepare"){prepare();return;}need(process.argv.length===2,"argument_denied");await upload();}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("NATIVE_INHERITANCE_FAILED "+safe(e));process.exitCode=1;});
