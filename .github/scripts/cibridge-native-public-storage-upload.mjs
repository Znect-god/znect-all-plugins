// Inactive public native 2.0 storage proof candidate; NOT promotion candidate.
// Inherit exact same-worker public storage/secret/limiters, omit old service binding.
// No provider token or actual user record is read; no migration/deployment endpoint.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFileSync,writeFileSync,mkdirSync,readdirSync,lstatSync} from "node:fs";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {verifyChecks,githubReader} from "../../plugins/znect-ci-bridge/deploy/public/build.mjs";
const G=Object.freeze({"operation":"native_public_storage_upload","request_id":"owner-native-public-storage-upload-20261207-01","source_sha":"ea4af0061a695d82fc7211f378367d2c859c05b5","baseline_version":"605e3e1d-34f4-439f-ab51-e6ed877499a5","baseline_deployment":"3123e14c-520a-450b-8f89-61a3ebd7b92d","baseline_source":"32b18c7ac1b18e43fbdd69fde8b4be2838c90745","prior_version":"c8bff5f3-ffeb-4979-bca0-dcb9e2c661d9","engineering_run":47763224251});
const worker="znect-ci-bridge-public-candidate",repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",req=".github/znect-cloudflare-request.json",root=resolve("plugins/znect-ci-bridge");
const old=G.baseline_version,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,sha=/^[a-f0-9]{40}$/;
const need=(x,c)=>{if(!x)throw Error(c);};
const safe=e=>/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"operation_failed_inspect";
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const hash=v=>createHash("sha256").update(Buffer.isBuffer(v)?v:JSON.stringify(canon(v))).digest("hex");
function parse(q){need(q&&Object.keys(q).length===Object.keys(G).length+1&&Object.entries(G).every(([k,v])=>q[k]===v)&&sha.test(q.prepared_sha||""),"grant_denied");return q;}
function git(args){return execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"}}).trim();}
function guard(){
 const head=git(["rev-parse","HEAD"]),q=parse(JSON.parse(readFileSync(req,"utf8")));
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head,"context");
 need(git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch&&git(["rev-parse","HEAD^"])===q.prepared_sha&&git(["diff","--name-only",head+"^",head])===req&&git(["status","--porcelain","--untracked-files=no"])==="","stale_request");
 git(["merge-base","--is-ancestor",G.source_sha,head]);
 const changes=git(["diff","--name-only",G.source_sha,head,"--","plugins/znect-ci-bridge"]);
 need(changes==="plugins/znect-ci-bridge/deploy/public/github-control.mjs","accepted_source_changed");
 return head;
}
const keep=["PUBLIC_SESSION_KEY","PUBLIC_SESSION_STORE","PUBLIC_QUOTA_STORE","PUBLIC_ADMISSION_LIMITER","PUBLIC_READ_LIMITER"],marker="ZNECT_PUBLIC_SOURCE_SHA",legacy="LEGACY_BRIDGE";
function rows(v){
 const a=v?.bindings??v?.resources?.bindings,b=Array.isArray(a)?a:a&&typeof a==="object"?Object.entries(a).map(([name,value])=>({...value,name})):null;
 need(Array.isArray(b)&&b.every(x=>typeof x.name==="string"&&typeof x.type==="string")&&new Set(b.map(x=>x.name)).size===b.length,"binding_shape");
 return b.map(x=>x.type==="secret_text"?{name:x.name,type:x.type}:x).sort((a,b)=>a.name.localeCompare(b.name));
}
function bindingProof(v,isOld){
 const b=rows(v),expected=[...keep,marker,...(isOld?[legacy]:[])].sort(),m=new Map(b.map(x=>[x.name,x]));
 need(b.map(x=>x.name).sort().join(",")===expected.join(","),"binding_inventory");
 need(m.get("PUBLIC_SESSION_KEY")?.type==="secret_text","secret_binding");
 for(const [name,cls] of [["PUBLIC_SESSION_STORE","PublicSessionStore"],["PUBLIC_QUOTA_STORE","PublicQuotaStore"]]){
  const x=m.get(name);need(x?.type==="durable_object_namespace"&&x.class_name===cls&&/^[a-f0-9]{32}$/i.test(x.namespace_id||"")&&(!x.script_name||x.script_name===worker)&&!x.environment&&!x.dispatch_namespace,"namespace_drift");
 }
 need(m.get("PUBLIC_SESSION_STORE").namespace_id!==m.get("PUBLIC_QUOTA_STORE").namespace_id,"namespace_overlap");
 for(const [name,id] of [["PUBLIC_ADMISSION_LIMITER","2026112701"],["PUBLIC_READ_LIMITER","2026112702"]]){
  const x=m.get(name);need(x?.type==="ratelimit"&&String(x.namespace_id)===id&&x.simple?.limit===60&&x.simple?.period===60&&!x.simple.mitigation_timeout,"limiter_drift");
 }
 need(m.get(marker)?.type==="plain_text"&&m.get(marker).text===(isOld?G.baseline_source:G.source_sha),"marker_drift");
 if(isOld){const x=m.get(legacy);need(x?.type==="service"&&x.service==="znect-ci-bridge"&&(!x.environment||x.environment==="production")&&!x.entrypoint,"service_drift");}
 return hash(b.filter(x=>keep.includes(x.name)));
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
 need(v.id===old&&v.annotations?.["workers/tag"]===G.baseline_source,"baseline_identity");bindingProof(v,true);
 const rt=runtime(v,true);need(Buffer.isBuffer(code)&&code.length>100000&&code.length<=12*1024*1024,"module_size");
 const result={...rt,main_module:"index.js",bindings:[...keep.map(name=>({name,type:"inherit",old_name:name,version_id:old})),{name:marker,type:"plain_text",text:G.source_sha}],annotations:{"workers/tag":G.source_sha,"workers/message":G.request_id},modules:[{name:"index.js",content_type:"application/javascript+module",content_base64:code.toString("base64")}]};
 for(const k of ["limits","placement","cache_options","usage_model","tail_consumers"])if(v[k]!==undefined&&v[k]!==null)result[k]=v[k];
 need(!result.bindings.some(x=>x.name===legacy)&&!("migrations" in result)&&!("exports" in result),"unsafe_payload");return result;
}
function confirm(a,b,id,code){
 need(uuid.test(id)&&id!==old&&id!==G.prior_version&&b.id===id&&b.annotations?.["workers/tag"]===G.source_sha&&b.annotations?.["workers/message"]===G.request_id,"uploaded_identity");
 runtime(b,false);need(bindingProof(a,true)===bindingProof(b,false),"storage_bindings_changed");
 for(const k of ["limits","placement","cache_options","usage_model","tail_consumers"])need(hash(a[k]??null)===hash(b[k]??null),"runtime_settings_changed");
 need(b.main_module==="index.js"&&Array.isArray(b.modules)&&b.modules.length===1,"module_inventory");
 const m=b.modules[0];need(m.name==="index.js"&&m.content_type==="application/javascript+module"&&typeof m.content_base64==="string"&&Buffer.from(m.content_base64,"base64").equals(code),"module_changed");
}
function allocation(list){const d=list?.deployments?.[0];need(d?.id===G.baseline_deployment&&d.versions?.length===1&&d.versions[0].version_id===old&&d.versions[0].percentage===100,"allocation_drift");}
function selfTest(){
 const a={id:old,annotations:{"workers/tag":G.baseline_source},compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],migration_tag:"public-v2",bindings:[{name:keep[0],type:"secret_text",text:"never_include_secret"},{name:keep[1],type:"durable_object_namespace",class_name:"PublicSessionStore",namespace_id:"a".repeat(32)},{name:keep[2],type:"durable_object_namespace",class_name:"PublicQuotaStore",namespace_id:"b".repeat(32)},{name:keep[3],type:"ratelimit",namespace_id:"2026112701",simple:{limit:60,period:60}},{name:keep[4],type:"ratelimit",namespace_id:"2026112702",simple:{limit:60,period:60}},{name:marker,type:"plain_text",text:G.baseline_source},{name:legacy,type:"service",service:"znect-ci-bridge"}]};
 const code=Buffer.alloc(100001,65),p=payload(a,code),id="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",b={...a,id,annotations:p.annotations,main_module:"index.js",modules:p.modules,migration_tag:null,bindings:a.bindings.filter(x=>x.name!==legacy).map(x=>x.name===marker?{...x,text:G.source_sha}:x)};
 let n=0;const check=f=>{f();n++;};
 check(()=>assert.equal(p.bindings.filter(x=>x.type==="inherit").length,5));check(()=>assert(p.bindings.every(x=>x.type==="plain_text"||x.version_id===old)&&!p.bindings.some(x=>x.name===legacy)&&!JSON.stringify(p).includes("never_include_secret")));check(()=>confirm(a,b,id,code));
 check(()=>assert.throws(()=>confirm(a,{...b,bindings:[...b.bindings,a.bindings.at(-1)]},id,code),/binding_inventory/));
 check(()=>assert.throws(()=>confirm(a,{...b,bindings:b.bindings.map(x=>x.name===keep[1]?{...x,namespace_id:"c".repeat(32)}:x)},id,code),/storage_bindings_changed/));
 check(()=>assert.throws(()=>payload({...a,migration_tag:"public-v3"},code),/migration_drift/));
 check(()=>assert.throws(()=>payload({...a,bindings:a.bindings.filter(x=>x.name!==legacy)},code),/binding_inventory/));
 check(()=>assert.throws(()=>payload({...a,id:G.prior_version},code),/baseline_identity/));
 check(()=>assert.throws(()=>confirm(a,{...b,modules:[{...b.modules[0],content_base64:"YQ=="}]},id,code),/module_changed/));
 check(()=>assert.throws(()=>parse({...G,prepared_sha:"a".repeat(40),extra:true}),/grant_denied/));
 check(()=>assert.throws(()=>allocation({deployments:[{id:G.baseline_deployment,versions:[{version_id:old,percentage:0}]}]}),/allocation_drift/));
 console.log("NATIVE_PUBLIC_STORAGE_UPLOAD_FIXTURES "+n+"/"+n+" PASS");
}
const dir=()=>{need(typeof process.env.RUNNER_TEMP==="string"&&process.env.RUNNER_TEMP.startsWith("/"),"runner_temp");return join(process.env.RUNNER_TEMP,"cibridge-native-public-storage");};
function prepare(){
 const head=guard(),d=dir();mkdirSync(d,{mode:0o700});const cfg=join(d,"wrangler.json"),out=join(d,"bundle");
 writeFileSync(cfg,JSON.stringify({name:worker,main:join(root,"src/public-worker.ts"),compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],durable_objects:{bindings:[{name:"PUBLIC_SESSION_STORE",class_name:"PublicSessionStore"},{name:"PUBLIC_QUOTA_STORE",class_name:"PublicQuotaStore"}]},migrations:[{tag:"public-v1",new_sqlite_classes:["PublicSessionStore"]},{tag:"public-v2",new_sqlite_classes:["PublicQuotaStore"]}],ratelimits:[{name:"PUBLIC_ADMISSION_LIMITER",namespace_id:"2026112701",simple:{limit:60,period:60}},{name:"PUBLIC_READ_LIMITER",namespace_id:"2026112702",simple:{limit:60,period:60}}]}),{flag:"wx",mode:0o600});
 try{execFileSync(join(root,"node_modules/.bin/wrangler"),["deploy","--config",cfg,"--dry-run","--outdir",out],{cwd:root,env:{PATH:process.env.PATH,HOME:process.env.HOME,CI:"true",WRANGLER_SEND_METRICS:"false"},stdio:"pipe",timeout:360000,maxBuffer:8*1024*1024});}catch{throw Error("bundle_failed");}
 const entries=readdirSync(out,{withFileTypes:true}),js=entries.filter(x=>x.isFile()&&x.name.endsWith(".js"));
 need(js.length===1&&entries.every(x=>x.isFile()&&(/\.(?:js|map)$/.test(x.name)||x.name==="README.md")),"module_inventory");
 const code=readFileSync(join(out,js[0].name));need(code.length>100000&&code.length<=12*1024*1024,"module_size");
 writeFileSync(join(d,"index.js"),code,{flag:"wx",mode:0o600});
 writeFileSync(join(d,"manifest.json"),JSON.stringify({head,source:G.source_sha,sha256:hash(code),bytes:code.length}),{flag:"wx",mode:0o600});
 console.log("NATIVE_PUBLIC_STORAGE_BUNDLE "+JSON.stringify({source:G.source_sha,bytes:code.length,sha256:hash(code),old_code_used:false}));
}
async function upload(){
 const head=guard(),d=dir(),file=join(d,"index.js"),mf=join(d,"manifest.json");need(lstatSync(file).isFile()&&lstatSync(mf).isFile(),"bundle_missing");const code=readFileSync(file),manifest=JSON.parse(readFileSync(mf,"utf8"));
 need(manifest.head===head&&manifest.source===G.source_sha&&manifest.sha256===hash(code)&&manifest.bytes===code.length,"bundle_drift");
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
 need(/^[a-f0-9]{32}$/i.test(account||"")&&typeof token==="string"&&token.length>0,"cloud_credentials");
 const api="https://api.cloudflare.com/client/v4/accounts/"+account,script="/workers/scripts/"+worker,version="/workers/workers/"+worker+"/versions";let wrote=false,uploaded=null;
 async function call(path,body){
  const read=[script+"/deployments?per_page=1",script+"/versions?per_page=1",script+"/schedules",script+"/subdomain",version+"/"+old].includes(path)||(uploaded&&path===version+"/"+uploaded+"?include=modules");
  need(body?path===version+"?deploy=false"&&!wrote:read,"cloud_path_denied");if(body)wrote=true;
  const r=await fetch(api+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(body?60000:20000)});
  if(!r.ok){let codes=[];try{const x=await r.json();codes=(x.errors??[]).map(e=>e.code).filter(Number.isSafeInteger).slice(0,5);}catch{}if(body)console.log("NATIVE_PUBLIC_STORAGE_UPLOAD_HTTP "+JSON.stringify({status:r.status,codes}));throw Error("cloud_http_"+r.status);}
  const x=await r.json();need(x.success===true&&x.result,"cloud_response");return x.result;
 }
 async function baseline(latest){
  allocation(await call(script+"/deployments?per_page=1"));need((await call(script+"/versions?per_page=1")).items?.[0]?.id===latest,"latest_drift");
  const [s,h,v]=await Promise.all([call(script+"/schedules"),call(script+"/subdomain"),call(version+"/"+old)]);
  need(s.schedules?.length===0&&h.enabled===true&&h.previews_enabled===false,"routing_drift");runtime(v,true);bindingProof(v,true);need(v.id===old&&v.annotations?.["workers/tag"]===G.baseline_source,"baseline_identity");return v;
 }
 const result={source:G.source_sha,request_id:G.request_id,active_version:old,baseline_deployment:G.baseline_deployment,uploaded_version:null,module_sha256:hash(code),module_bytes:code.length,activated:false,production_traffic_changed:false,secret_values_exported:false,old_service_binding_in_candidate:false,complete:false};
 try{
  need(await verifyChecks(G.source_sha,githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||""))===G.engineering_run,"engineering_run_changed");
  const a=await baseline(G.prior_version),body=payload(a,code);guard();need(bindingProof(await baseline(G.prior_version),true)===bindingProof(a,true),"baseline_drift");guard();
  const created=await call(version+"?deploy=false",body);need(uuid.test(created.id||"")&&created.id!==old&&created.id!==G.prior_version,"uploaded_identity");uploaded=created.id;result.uploaded_version=uploaded;
  await new Promise(r=>setTimeout(r,3000));const b=await call(version+"/"+uploaded+"?include=modules");confirm(a,b,uploaded,code);need(bindingProof(await baseline(uploaded),true)===bindingProof(a,true),"baseline_drift");
  result.storage_binding_metadata_verified=true;result.module_verified=true;result.complete=true;
 }catch(e){result.failure=safe(e);result.manual_inspection_required=wrote;}
 console.log("NATIVE_PUBLIC_STORAGE_UPLOAD "+JSON.stringify(result));if(!result.complete)process.exitCode=1;
}
async function main(){if(process.argv[2]==="--self-test"){selfTest();return;}if(process.argv[2]==="--prepare"){prepare();return;}need(process.argv.length===2,"argument_denied");await upload();}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("NATIVE_PUBLIC_STORAGE_UPLOAD_FAILED "+safe(e));process.exitCode=1;});
