// Native 2.0 owner-only inactive upload. Existing infrastructure, new exact
// source; no old code, credential export, migrations, allocation or public writes.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFileSync,writeFileSync,mkdirSync,readdirSync,lstatSync} from "node:fs";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {verifyChecks,githubReader} from "../../plugins/znect-ci-bridge/deploy/public/build.mjs";
import {parseSealedGrant} from "../../plugins/znect-ci-bridge/scripts/sealed-relay.mjs";
const G=Object.freeze({"operation":"native_workflow_pagination_upload","request_id":"native-owner-ai-r21-catalog-upload-20261210-01","source_sha":"86de9bc7bbe881a2ef358cfa99069c21873c05e9","baseline_version":"c5cb7f6f-1db7-47ed-8823-529684b089ac","baseline_deployment":"2a17a191-8b1d-41bd-84f8-b03e25988b31","baseline_source":"67a2965885edb5604065209c2aeda8cfc8790c31","prior_version":"c5cb7f6f-1db7-47ed-8823-529684b089ac","engineering_run":48562246778});
const ARTIFACT=Object.freeze({"run":48564099750,"id":16413683171,"source":"3b699d331ef76639c7a8b1c6a9d9c46e79779f55","module_sha256":"b2f8f8503ecdbca0447011e2485ca59a30acd69e624829ba8f9664c774841857","module_bytes":2543681,"zip_digest":"sha256:f6adc0283bc6906e6f55ca72bca98ec61c9619473b0e126fe9cfc3b91279089d"});
const worker="znect-ci-bridge",repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",req=".github/znect-cloudflare-request.json",root=resolve("plugins/znect-ci-bridge");
const flag="ZNECT_OWNER_FULL_LOG_EXPORTS",old=G.baseline_version,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,sha=/^[a-f0-9]{40}$/;
const need=(x,c)=>{if(!x)throw Error(c);};
const safe=e=>/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"operation_failed_inspect";
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const hash=v=>createHash("sha256").update(Buffer.isBuffer(v)?v:JSON.stringify(canon(v))).digest("hex");
function parse(q){need(q&&Object.keys(q).length===Object.keys(G).length+1&&Object.entries(G).every(([k,v])=>q[k]===v)&&sha.test(q.prepared_sha||""),"grant_denied");return q;}
function git(args){return execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"}}).trim();}
function guard(){
 const head=git(["rev-parse","HEAD"]),q=parse(JSON.parse(readFileSync(req,"utf8")));
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head&&Date.now()/1000-Number(git(["log","-1","--format=%ct"]))<=3600&&Date.now()/1000-Number(git(["log","-1","--format=%ct"]))>=-30,"context");
 need(git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch&&git(["rev-parse","HEAD^"])===q.prepared_sha&&git(["diff","--name-only",head+"^",head])===req&&git(["status","--porcelain","--untracked-files=no"])==="","stale_request");
 git(["merge-base","--is-ancestor",G.source_sha,head]);
 // The only allowed post-gate plugin edits are these three exact checkpoint blobs.
 const docs={
  "plugins/znect-ci-bridge/documentation/ASSISTANT_SESSION_HANDOFF.md":"595a20d329b22ab7d796b49e26db6edbb45dd717",
  "plugins/znect-ci-bridge/documentation/IMPLEMENTATION_ROADMAP.md":"52798f1b8f335dab7c5bd1938bbfff7814e7fff3",
  "plugins/znect-ci-bridge/documentation/AUTONOMOUS_AI_REPORT_HISTORY.md":"f6946cd452cf9c9df5202e6d958dfddb2225e5ce"
 };
 const modified=git(["diff","--name-only",G.source_sha,head,"--","plugins/znect-ci-bridge"]).split("\n").filter(Boolean);
 need(modified.length===Object.keys(docs).length&&modified.every(p=>Object.hasOwn(docs,p)&&git(["rev-parse",head+":"+p])===docs[p]),"accepted_source_changed");
 return head;
}
const secrets=["CIRCLECI_TOKEN","MCP_ACCESS_TOKEN","WEB_ACCESS_TOKEN","ZNECT_PRIVATE_RELAY_ENABLED","ZNECT_PRIVATE_RELAY_GITHUB_TOKEN","ZNECT_PRIVATE_RELAY_PILOT","ZNECT_PROJECT_REGISTRY","ZNECT_RELAY_POLICY"],grantName="ZNECT_RELAY_SEALED_GRANT",keep=[...secrets,"EVENT_STORE","MCP_RATE_LIMITER",grantName];
function rows(v){
 const a=v?.bindings??v?.resources?.bindings,b=Array.isArray(a)?a:a&&typeof a==="object"?Object.entries(a).map(([name,value])=>({...value,name})):null;
 need(Array.isArray(b)&&b.every(x=>typeof x.name==="string"&&typeof x.type==="string")&&new Set(b.map(x=>x.name)).size===b.length,"binding_shape");
 return b.map(x=>x.type==="secret_text"?{name:x.name,type:x.type}:x).sort((a,b)=>a.name.localeCompare(b.name));
}
function expiredGrant(row){
 need(row?.type==="plain_text","grant_binding_type");
 const g=parseSealedGrant(row.text);
 need(g?.schema_version===2&&g.request_id==="sealed-owner-multipart-20261210-01"&&g.route_id==="central-main"&&g.run_id==="93910297-a58e-4cbe-aebe-1bcc39b172a6"&&g.destination_repository==="Znect-god/znect-build"&&g.destination_branch==="ci-reports"&&g.bridge_origin==="https://znect-ci-bridge.znect699.workers.dev"&&g.expires_at==="2026-12-10T10:00:00.000Z"&&Date.now()>=Date.parse(g.expires_at),"existing_grant_changed");
}
function bindingProof(v,enabled=false){
 const b=rows(v),m=new Map(b.map(x=>[x.name,x]));need(b.map(x=>x.name).sort().join(",")===[...keep,...(enabled?[flag]:[])].sort().join(","),"binding_inventory");
 if(enabled)need(m.get(flag)?.type==="plain_text"&&m.get(flag)?.text==="true","report_flag_changed");
 for(const n of secrets)need(m.get(n)?.type==="secret_text","secret_binding");
 expiredGrant(m.get(grantName));
 const d=m.get("EVENT_STORE"),r=m.get("MCP_RATE_LIMITER");
 need(d?.type==="durable_object_namespace"&&d.class_name==="BuildEventStore"&&/^[a-f0-9]{32}$/i.test(d.namespace_id||"")&&(!d.script_name||d.script_name===worker)&&!d.environment&&!d.dispatch_namespace,"namespace_drift");
 need(r?.type==="ratelimit"&&String(r.namespace_id)==="2026111101"&&r.simple?.limit===60&&r.simple?.period===60&&!r.simple.mitigation_timeout,"limiter_drift");
 return hash(b.filter(x=>x.name!==flag));
}
function runtime(v,isOld){
 need(/^2026-11-11(?:T00:00:00(?:\.000)?Z)?$/.test(v.compatibility_date||"")&&Array.isArray(v.compatibility_flags)&&v.compatibility_flags.length===1&&v.compatibility_flags[0]==="nodejs_compat","runtime_drift");
 need(isOld?v.migration_tag==="v1":v.migration_tag===undefined||v.migration_tag===null||v.migration_tag==="v1","migration_drift");
 need(!v.migrations||!Object.keys(v.migrations).length,"unexpected_migrations");
 if(v.exports){need(typeof v.exports==="object"&&!Array.isArray(v.exports),"exports_shape");for(const [n,e] of Object.entries(v.exports)){need(e&&(e.state===undefined||e.state==="created"),"lifecycle_change");if(e.type==="durable-object")need(n==="BuildEventStore"&&e.storage==="sqlite"&&!e.container,"namespace_change");else need(e.type==="worker"&&(n==="default"||n==="ZnectNativeReadV2"),"entrypoint_change");}}
 need(!v.assets&&!v.containers?.length,"unsupported_resources");return {compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"]};
}
function payload(v,code){
 need(v.id===old&&v.annotations?.["workers/tag"]===G.baseline_source,"baseline_identity");bindingProof(v,true);
 const rt=runtime(v,true);need(Buffer.isBuffer(code)&&code.length>100000&&code.length<=12*1024*1024,"module_size");
 const result={...rt,main_module:"index.js",bindings:[...keep.map(name=>({name,type:"inherit",old_name:name,version_id:old})),{name:flag,type:"plain_text",text:"true"}],annotations:{"workers/tag":G.source_sha,"workers/message":G.request_id},modules:[{name:"index.js",content_type:"application/javascript+module",content_base64:code.toString("base64")}]};
 for(const k of ["limits","placement","cache_options","usage_model","tail_consumers"])if(v[k]!==undefined&&v[k]!==null)result[k]=v[k];
 need(result.bindings.filter(x=>x.name!==flag).every(x=>x.type==="inherit"&&x.version_id===old)&&result.bindings.filter(x=>x.name===flag).length===1&&!("migrations" in result)&&!("exports" in result),"unsafe_payload");return result;
}
function confirm(a,b,id,code){
 need(uuid.test(id)&&id!==old&&id!==G.prior_version&&b.id===id&&b.annotations?.["workers/tag"]===G.source_sha&&b.annotations?.["workers/message"]===G.request_id,"uploaded_identity");
 runtime(b,false);need(bindingProof(a,true)===bindingProof(b,true),"bindings_changed");
 for(const k of ["limits","placement","cache_options","usage_model","tail_consumers"])need(hash(a[k]??null)===hash(b[k]??null),"runtime_settings_changed");
 need(b.main_module==="index.js"&&Array.isArray(b.modules)&&b.modules.length===1,"module_inventory");
 const m=b.modules[0];need(m.name==="index.js"&&m.content_type==="application/javascript+module"&&typeof m.content_base64==="string"&&Buffer.from(m.content_base64,"base64").equals(code),"module_changed");
 return b.exports?.ZnectNativeReadV2?.type==="worker";
}
function allocation(list){const d=list?.deployments?.[0];need(d?.id===G.baseline_deployment&&d.versions?.length===1&&d.versions[0].version_id===old&&d.versions[0].percentage===100,"allocation_drift");}
function selfTest(){
 const publicBytes=Buffer.from("synthetic-public-recipient-fixture"),g={schema_version:2,request_id:"sealed-owner-multipart-20261210-01",route_id:"central-main",run_id:"93910297-a58e-4cbe-aebe-1bcc39b172a6",product_id:"fixture",recipe_sha:"a".repeat(40),source_sha:"b".repeat(40),destination_repository:"Znect-god/znect-build",destination_branch:"ci-reports",bridge_origin:"https://znect-ci-bridge.znect699.workers.dev",expires_at:"2026-12-10T10:00:00.000Z",recipient_spki:publicBytes.toString("base64"),recipient_sha256:hash(publicBytes)};
 const a={id:old,annotations:{"workers/tag":G.baseline_source},compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],migration_tag:"v1",bindings:[...secrets.map(name=>({name,type:"secret_text",text:"never_include_secret"})),{name:grantName,type:"plain_text",text:JSON.stringify(g)},{name:"EVENT_STORE",type:"durable_object_namespace",class_name:"BuildEventStore",namespace_id:"a".repeat(32)},{name:"MCP_RATE_LIMITER",type:"ratelimit",namespace_id:"2026111101",simple:{limit:60,period:60}},{name:flag,type:"plain_text",text:"true"}],exports:{BuildEventStore:{type:"durable-object",storage:"sqlite",state:"created"}}};
 const code=Buffer.alloc(100001,65),p=payload(a,code),id="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",b={...a,id,annotations:p.annotations,bindings:[...a.bindings],main_module:"index.js",modules:p.modules,migration_tag:null,exports:{...a.exports,default:{type:"worker"},ZnectNativeReadV2:{type:"worker"}}};
 let n=0;const check=f=>{f();n++;};
 check(()=>assert.equal(p.bindings.length,12));check(()=>assert(p.bindings.filter(x=>x.name!==flag).every(x=>x.type==="inherit"&&x.version_id===old)&&!JSON.stringify(p).includes("never_include_secret")&&!p.migrations&&!p.exports));check(()=>assert.equal(confirm(a,b,id,code),true));
 check(()=>assert.equal(confirm(a,{...b,exports:a.exports},id,code),false));
 check(()=>assert.throws(()=>confirm(a,{...b,exports:{...b.exports,Unexpected:{type:"worker"}}},id,code),/entrypoint_change/));
 check(()=>assert.throws(()=>confirm(a,{...b,bindings:b.bindings.map(x=>x.name==="EVENT_STORE"?{...x,namespace_id:"b".repeat(32)}:x)},id,code),/bindings_changed/));
 check(()=>assert.throws(()=>payload({...a,migration_tag:"v2"},code),/migration_drift/));
 check(()=>assert.throws(()=>payload({...a,bindings:a.bindings.slice(1)},code),/binding_inventory/));
 check(()=>assert.throws(()=>payload({...a,id:"ffffffff-ffff-4fff-8fff-ffffffffffff"},code),/baseline_identity/));
 check(()=>assert.throws(()=>confirm(a,{...b,modules:[{...b.modules[0],content_base64:"YQ=="}]},id,code),/module_changed/));
 check(()=>assert.throws(()=>parse({...G,prepared_sha:"a".repeat(40),extra:true}),/grant_denied/));
 check(()=>assert.throws(()=>allocation({deployments:[{id:G.baseline_deployment,versions:[{version_id:old,percentage:0}]}]}),/allocation_drift/));
 check(()=>assert(p.bindings.some(x=>x.name===grantName&&x.type==="inherit")&&!JSON.stringify(p).includes(g.recipient_spki)));
 check(()=>assert.throws(()=>payload({...a,bindings:a.bindings.filter(x=>x.name!==grantName)},code),/binding_inventory/));
 check(()=>assert.throws(()=>payload({...a,bindings:a.bindings.map(x=>x.name===grantName?{...x,text:JSON.stringify({...g,expires_at:"2026-12-11T10:00:00.000Z"})}:x)},code),/existing_grant_changed/));
 check(()=>assert.throws(()=>confirm(a,{...b,bindings:b.bindings.map(x=>x.name===grantName?{...x,text:JSON.stringify({...g,product_id:"changed"})}:x)},id,code),/bindings_changed/));
 check(()=>assert.throws(()=>confirm(a,{...b,bindings:b.bindings.filter(x=>x.name!==flag)},id,code),/binding_inventory/));
 check(()=>assert.throws(()=>confirm(a,{...b,bindings:b.bindings.map(x=>x.name===flag?{...x,text:"false"}:x)},id,code),/report_flag_changed/));
 check(()=>assert.throws(()=>payload({...a,bindings:a.bindings.filter(x=>x.name!==flag)},code),/binding_inventory/));
 check(()=>assert.throws(()=>payload({...a,bindings:a.bindings.map(x=>x.name===flag?{...x,text:"false"}:x)},code),/report_flag_changed/));
 console.log("NATIVE_OWNER_UPLOAD_FIXTURES "+n+"/"+n+" PASS");
}
const dir=()=>{need(typeof process.env.RUNNER_TEMP==="string"&&process.env.RUNNER_TEMP.startsWith("/"),"runner_temp");return join(process.env.RUNNER_TEMP,"cibridge-native-owner-relay-diagnostics");};
function prepare(){
 const head=guard(),d=dir(),input=join(process.env.RUNNER_TEMP,"cibridge-reviewed-owner-artifact");
 const entries=readdirSync(input,{withFileTypes:true});
 need(entries.length===2&&entries.every(x=>x.isFile()&&["index.js","manifest.json"].includes(x.name)),"artifact_inventory");
 const code=readFileSync(join(input,"index.js")),m=JSON.parse(readFileSync(join(input,"manifest.json"),"utf8"));
 need(code.length===ARTIFACT.module_bytes&&hash(code)===ARTIFACT.module_sha256&&m.source_sha===G.source_sha&&m.engineering_run===G.engineering_run&&m.module_sha256===ARTIFACT.module_sha256&&m.module_bytes===ARTIFACT.module_bytes&&m.native_entry_blob==="b29f2af75b743dfe4de483b0f82f5c47443174db"&&m.lock_blob==="46be5d17752d8de8b5ea8bd2956902a8b7f976c2"&&m.deployment_authorized===false&&m.live_verified===false&&m.cloud_writes===0,"artifact_identity");
 need(code.includes("/api/v3/runs/search")&&code.includes("ZnectNativeReadV2")&&code.includes("owner-artifact-quota-v1")&&code.includes("ZNECT_OWNER_ARTIFACT_DOWNLOADS")&&code.includes("ZNECT_OWNER_FULL_LOG_EXPORTS")&&code.includes("observed-run-export-v1"),"module_shape");
 mkdirSync(d,{mode:0o700});writeFileSync(join(d,"index.js"),code,{flag:"wx",mode:0o600});writeFileSync(join(d,"manifest.json"),JSON.stringify({head,source:G.source_sha,sha256:hash(code),bytes:code.length}),{flag:"wx",mode:0o600});
 console.log("NATIVE_OWNER_BUNDLE "+JSON.stringify({source:G.source_sha,bytes:code.length,sha256:hash(code),artifact_id:ARTIFACT.id,old_code_used:false}));
}
// Keep the shared CI reader unchanged. Only these two immutable public artifact
// provenance endpoints are admitted, with the existing job's read-only token.
async function artifactRead(path,token,fetcher=fetch){
 need(path==="runs/"+ARTIFACT.run||path==="runs/"+ARTIFACT.run+"/artifacts?per_page=100","artifact_endpoint_denied");
 need(typeof token==="string"&&!/[\r\n]/.test(token),"artifact_credential_invalid");
 const headers={Accept:"application/vnd.github+json","User-Agent":"Znect-Owner-Artifact-Check"};
 if(token.trim())headers.Authorization="Bearer "+token.trim();
 let r;try{r=await fetcher("https://api.github.com/repos/"+repo+"/actions/"+path,{method:"GET",headers,redirect:"error",signal:AbortSignal.timeout(20000)});}catch{throw Error("artifact_network_unavailable");}
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("artifact_http_"+r.status);}
 let n=0;const chunks=[];for await(const chunk of r.body){n+=chunk.length;need(n<=1024*1024,"artifact_metadata_limit");chunks.push(chunk);}
 try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("artifact_metadata_invalid");}
}
async function artifactSelfTest(){
 let n=0,calls=0;
 const fake=async(url,options)=>{calls++;assert.equal(options.method,"GET");assert.equal(options.redirect,"error");assert.equal(options.headers.Authorization,"Bearer fixture-read-token");return Response.json({ok:true,url});};
 for(const path of ["runs/"+ARTIFACT.run,"runs/"+ARTIFACT.run+"/artifacts?per_page=100"]){assert.equal((await artifactRead(path,"fixture-read-token",fake)).url,"https://api.github.com/repos/"+repo+"/actions/"+path);n++;}
 for(const path of ["runs/1","runs/"+ARTIFACT.run+"/logs","https://example.invalid","runs/"+ARTIFACT.run+"/artifacts?per_page=101"]){await assert.rejects(artifactRead(path,"fixture-read-token",fake),/artifact_endpoint_denied/);n++;}
 assert.equal(calls,2);n++;
 await assert.rejects(artifactRead("runs/"+ARTIFACT.run,"fixture-read-token",async()=>new Response("denied",{status:403})),/artifact_http_403/);n++;
 await assert.rejects(artifactRead("runs/"+ARTIFACT.run,"fixture-read-token",async()=>new Response("not json")),/artifact_metadata_invalid/);n++;
 console.log("NATIVE_OWNER_ARTIFACT_READ_FIXTURES "+n+"/"+n+" PASS");
}
async function upload(){
 const head=guard(),d=dir(),file=join(d,"index.js"),mf=join(d,"manifest.json");need(lstatSync(file).isFile()&&lstatSync(mf).isFile(),"bundle_missing");const code=readFileSync(file),manifest=JSON.parse(readFileSync(mf,"utf8"));
 need(manifest.head===head&&manifest.source===G.source_sha&&manifest.sha256===hash(code)&&manifest.bytes===code.length&&hash(code)===ARTIFACT.module_sha256&&code.length===ARTIFACT.module_bytes,"bundle_drift");
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
 need(/^[a-f0-9]{32}$/i.test(account||"")&&typeof token==="string"&&token.length>0,"cloud_credentials");
 const api="https://api.cloudflare.com/client/v4/accounts/"+account,script="/workers/scripts/"+worker,version="/workers/workers/"+worker+"/versions";let wrote=false,uploaded=null;
 async function call(path,body){
  const read=[script+"/deployments?per_page=1",script+"/versions?per_page=1",script+"/schedules",script+"/subdomain",version+"/"+old].includes(path)||(uploaded&&path===version+"/"+uploaded+"?include=modules");
  need(body?path===version+"?deploy=false"&&!wrote:read,"cloud_path_denied");if(body)wrote=true;
  const r=await fetch(api+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(body?60000:20000)});
  if(!r.ok){let codes=[];try{const x=await r.json();codes=(x.errors??[]).map(e=>e.code).filter(Number.isSafeInteger).slice(0,5);}catch{}if(body)console.log("NATIVE_OWNER_UPLOAD_HTTP "+JSON.stringify({status:r.status,codes}));throw Error("cloud_http_"+r.status);}
  const chunks=[];let n=0;for await(const chunk of r.body){n+=chunk.length;need(n<=18*1024*1024,"response_limit");chunks.push(chunk);}const x=JSON.parse(Buffer.concat(chunks).toString("utf8"));need(x.success===true&&x.result,"cloud_response");return x.result;
 }
 async function baseline(latest){
  allocation(await call(script+"/deployments?per_page=1"));need((await call(script+"/versions?per_page=1")).items?.[0]?.id===latest,"latest_drift");
  const [s,h,v]=await Promise.all([call(script+"/schedules"),call(script+"/subdomain"),call(version+"/"+old)]);
  need(s.schedules?.length===1&&s.schedules[0].cron==="* * * * *"&&h.enabled===true&&h.previews_enabled===true,"routing_drift");runtime(v,true);bindingProof(v,true);need(v.id===old&&v.annotations?.["workers/tag"]===G.baseline_source,"baseline_identity");return v;
 }
 const result={source:G.source_sha,request_id:G.request_id,active_version:old,baseline_deployment:G.baseline_deployment,uploaded_version:null,module_sha256:hash(code),module_bytes:code.length,activated:false,production_traffic_changed:false,secret_values_exported:false,complete:false};
 try{
  const get=githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||"");
  need(await verifyChecks(G.source_sha,get)===G.engineering_run,"engineering_run_changed");
  const arun=await artifactRead("runs/"+ARTIFACT.run,process.env.ZNECT_GITHUB_CI_READ_TOKEN||""),arts=await artifactRead("runs/"+ARTIFACT.run+"/artifacts?per_page=100",process.env.ZNECT_GITHUB_CI_READ_TOKEN||"");
  need(arun.head_sha===ARTIFACT.source&&arun.head_branch===branch&&arun.status==="completed"&&arun.conclusion==="success"&&arun.head_repository?.full_name===repo&&Array.isArray(arts.artifacts)&&arts.artifacts.filter(x=>x.id===ARTIFACT.id&&x.expired===false&&x.digest===ARTIFACT.zip_digest&&x.name==="cibridge-native-owner-offline-86de9bc").length===1,"artifact_provenance");
  const a=await baseline(G.prior_version),body=payload(a,code);guard();need(bindingProof(await baseline(G.prior_version),true)===bindingProof(a,true),"baseline_drift");guard();
  const created=await call(version+"?deploy=false",body);need(uuid.test(created.id||"")&&created.id!==old&&created.id!==G.prior_version,"uploaded_identity");uploaded=created.id;result.uploaded_version=uploaded;
  await new Promise(r=>setTimeout(r,3000));const b=await call(version+"/"+uploaded+"?include=modules");result.named_export_metadata_observed=confirm(a,b,uploaded,code);need(bindingProof(await baseline(uploaded),true)===bindingProof(a,true),"baseline_drift");
  result.bindings_preserved=true;result.inactive_report_flag_enabled=true;result.module_verified=true;result.complete=true;result.named_rpc_hosted_verified=false;
 }catch(e){result.failure=safe(e);result.manual_inspection_required=wrote;}
 console.log("NATIVE_OWNER_UPLOAD "+JSON.stringify(result));if(!result.complete)process.exitCode=1;
}
async function main(){if(process.argv[2]==="--self-test"){selfTest();await artifactSelfTest();return;}if(process.argv[2]==="--prepare"){prepare();return;}need(process.argv.length===2,"argument_denied");await upload();}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("NATIVE_OWNER_UPLOAD_FAILED "+safe(e));process.exitCode=1;});
