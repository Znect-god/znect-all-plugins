// One-shot inactive 1.0 upload. Explicit inheritance from ACTIVE version, never latest.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {fingerprint as originalFingerprint,deployment,secretNames} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
import {fingerprint as publicFingerprint,validatePublicUploadedVersion} from "../../plugins/znect-ci-bridge/deploy/public/build.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0";
const request=Object.freeze({"operation":"upload-1.0-outage-inactive","request_id":"cibridge-1-outage-upload-20261204","public_source":"4b195f55957cc9f656465434eb3f9d419c8323c3","original_source":"101b1cb14fbacd2c07e56f21ab60e818534d1fd6","validation_run":47368377221,"preflight_run":47370659896});
const plans=[
 {kind:"original",worker:"znect-ci-bridge",source:request.original_source,oldSource:"ae2f6f0a9cbbef3b6bfecf8254539b43756d84aa",oldVersion:"459327a0-7e85-4be2-9d71-3a3726cbb199",oldDeployment:"017b9076-5f46-462d-858f-8aa472dbcf2e",latestVersion:"459327a0-7e85-4be2-9d71-3a3726cbb199",latestSource:"ae2f6f0a9cbbef3b6bfecf8254539b43756d84aa",fp:"733c3a9b8261c764fa1aa3e9012281ee580a36a14abfdb225927750250ec111e",migration:"v1",module:"index.js",fingerprint:originalFingerprint,types:Object.fromEntries([...secretNames.map(n=>[n,"secret_text"]),["EVENT_STORE","durable_object_namespace"],["MCP_RATE_LIMITER","ratelimit"]])},
 {kind:"public",worker:"znect-ci-bridge-public-candidate",source:request.public_source,oldSource:"32b18c7ac1b18e43fbdd69fde8b4be2838c90745",oldVersion:"605e3e1d-34f4-439f-ab51-e6ed877499a5",oldDeployment:"3123e14c-520a-450b-8f89-61a3ebd7b92d",latestVersion:"605e3e1d-34f4-439f-ab51-e6ed877499a5",latestSource:"32b18c7ac1b18e43fbdd69fde8b4be2838c90745",fp:"f919d8f1587765806ca4c039c7a25abb991180d4248652d39303d9109e128496",migration:"public-v2",module:"public-worker.js",fingerprint:publicFingerprint,types:{PUBLIC_SESSION_STORE:"durable_object_namespace",PUBLIC_QUOTA_STORE:"durable_object_namespace",PUBLIC_ADMISSION_LIMITER:"ratelimit",PUBLIC_READ_LIMITER:"ratelimit",PUBLIC_SESSION_KEY:"secret_text",ZNECT_PUBLIC_SOURCE_SHA:"plain_text",LEGACY_BRIDGE:"service"}}
];
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,need=(ok,code)=>{if(!ok)throw Error(code);};
const hash=b=>createHash("sha256").update(b).digest("hex");
function requestCheck(q){need(q&&Object.keys(q).length===Object.keys(request).length&&Object.entries(request).every(([k,v])=>q[k]===v),"request_mismatch");}
function current(){
 const env={PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"};
 const git=args=>execFileSync("git",args,{env,encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&head===process.env.GITHUB_SHA&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"request_stale");
 need(git(["diff","--name-only","HEAD^","HEAD"])===".github/cibridge-1-maintenance-check.json","request_diff_invalid");
 requestCheck(JSON.parse(readFileSync(".github/cibridge-1-maintenance-check.json","utf8")));
 for(const p of plans)git(["merge-base","--is-ancestor",p.source,head]);
}
function exactBindingNames(p,v){
 const rows=Array.isArray(v.bindings)?v.bindings:v.env&&typeof v.env==="object"?Object.entries(v.env).map(([name,value])=>({...value,name})):null;
 need(rows&&rows.length===Object.keys(p.types).length&&new Set(rows.map(x=>x.name)).size===rows.length&&rows.every(x=>Object.hasOwn(p.types,x.name)&&p.types[x.name]===x.type),"binding_names_invalid");
 return rows.map(x=>x.name).sort();
}
function exactMetadata(p,v,version,source,inactive=false){
 need(v.id===version&&v.annotations?.["workers/tag"]===source&&v.compatibility_date==="2026-11-11"&&JSON.stringify(v.compatibility_flags)===JSON.stringify(["nodejs_compat"])&&(v.migration_tag===p.migration||(inactive&&v.migration_tag==null))&&v.usage_model==="standard"&&v.main_module===p.module,"exact_metadata_invalid");
 need(!v.assets&&!v.containers?.length&&!v.exports_reconciliation?.warnings?.length&&!v.limits&&!v.placement&&Object.keys(v.exports??{}).length===0,"unreviewed_runtime_configuration");
 return exactBindingNames(p,v);
}
function payload(p,v,bundle){
 need(Buffer.isBuffer(bundle)&&bundle.length>0&&bundle.length<=12*1024*1024,"bundle_invalid");
 const names=exactMetadata(p,v,p.oldVersion,p.oldSource);
 return {annotations:{"workers/tag":p.source,"workers/message":request.request_id},
  compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],usage_model:"standard",
  main_module:p.module,modules:[{name:p.module,content_type:"application/javascript+module",content_base64:bundle.toString("base64")}],
  bindings:names.map(name=>name==="ZNECT_PUBLIC_SOURCE_SHA"?{name,type:"plain_text",text:p.source}:{name,type:"inherit",version_id:p.oldVersion})};
}
async function cloud(p,kind,path,body){
 need(plans.includes(p)&&["scripts","workers"].includes(kind),"target_denied");
 need(body?kind==="workers"&&path==="/versions?deploy=false":kind==="scripts"?/^\/(?:deployments\?per_page=1|versions\?per_page=1|versions\/[a-f0-9-]{36}|subdomain|schedules)$/.test(path):/^\/versions\/[a-f0-9-]{36}(?:\?include=modules)?$/.test(path),"path_denied");
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
 need(/^[a-f0-9]{32}$/i.test(account||"")&&typeof token==="string"&&token.length>0,"credentials_missing");
 let r;try{r=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/"+kind+"/"+p.worker+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(body?90000:20000)});}catch{throw Error(body?"upload_outcome_unknown_inspect_before_retry":"cloud_network_failure");}
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error((body?"upload_http_":"cloud_http_")+r.status);}
 let count=0;const chunks=[];for await(const part of r.body){count+=part.length;need(count<=32*1024*1024,"cloud_response_limit");chunks.push(part);}
 const x=JSON.parse(Buffer.concat(chunks).toString("utf8"));need(x.success===true&&x.result&&typeof x.result==="object","cloud_response_invalid");return x.result;
}
async function allocation(p,latest){
 const get=path=>cloud(p,"scripts",path),d=deployment(await get("/deployments?per_page=1"));
 need(d.deployment===p.oldDeployment&&d.version===p.oldVersion&&(await get("/versions?per_page=1")).items?.[0]?.id===latest,"baseline_changed");
 const [s,h]=await Promise.all([get("/schedules"),get("/subdomain")]);
 need(h.enabled===true&&h.previews_enabled===(p.kind==="original")&&Array.isArray(s.schedules)&&(p.kind==="original"?s.schedules.length===1&&s.schedules[0].cron==="* * * * *":s.schedules.length===0),"routing_changed");
}
async function baseline(p){
 await allocation(p,p.latestVersion);
 const [v,prior,exact]=await Promise.all([cloud(p,"scripts","/versions/"+p.oldVersion),cloud(p,"scripts","/versions/"+p.latestVersion),cloud(p,"workers","/versions/"+p.oldVersion)]);
 need(v.id===p.oldVersion&&v.annotations?.["workers/tag"]===p.oldSource&&prior.id===p.latestVersion&&prior.annotations?.["workers/tag"]===p.latestSource&&p.fingerprint(v)===p.fp&&p.fingerprint(prior)===p.fp,"baseline_metadata_changed");
 if(p.kind==="public")validatePublicUploadedVersion(v,{sha:p.oldSource},p.fp,p.oldVersion);
 exactMetadata(p,exact,p.oldVersion,p.oldSource);await allocation(p,p.latestVersion);return exact;
}
// The inactive version API may omit migration_tag. Verify all other metadata;
// this is NOT proof of migrations until the later zero-traffic preview.
function inactiveMetadata(p,meta,exact,id){
 const rt=meta.resources?.script_runtime;
 need(rt&&(rt.migration_tag===p.migration||rt.migration_tag==null),"inactive_migration_unexpected");
 const comparable={...meta,resources:{...meta.resources,script_runtime:{...rt,migration_tag:p.migration}}};
 need(meta.id===id&&meta.annotations?.["workers/tag"]===p.source&&p.fingerprint(comparable)===p.fp,"uploaded_metadata_changed");
 if(p.kind==="public")validatePublicUploadedVersion(comparable,{sha:p.source},p.fp,id);
 exactMetadata(p,exact,id,p.source,true);
 return rt.migration_tag===p.migration&&exact.migration_tag===p.migration;
}
async function upload(p,bundle){
 current();const base=await baseline(p),body=payload(p,base,bundle);
 current();await allocation(p,p.latestVersion);
 const v=await cloud(p,"workers","/versions?deploy=false",body),id=v.id;
 need(uuid.test(id||"")&&id!==p.oldVersion&&id!==p.latestVersion,"upload_id_invalid");
 // A confirmed new version ID is useful even if metadata checks stop activation.
 console.log(JSON.stringify({maintenance_upload_observed:{worker:p.kind,version:id,source:p.source,activated:false}}));
 await allocation(p,id);
 const [meta,exact]=await Promise.all([cloud(p,"scripts","/versions/"+id),cloud(p,"workers","/versions/"+id+"?include=modules")]);
 const migrationMetadataConfirmed=inactiveMetadata(p,meta,exact,id);
 need(Array.isArray(exact.modules)&&exact.modules.length===1&&exact.modules[0].name===p.module&&exact.modules[0].content_type==="application/javascript+module"&&typeof exact.modules[0].content_base64==="string"&&hash(Buffer.from(exact.modules[0].content_base64,"base64"))===hash(bundle),"uploaded_module_hash_mismatch");
 await allocation(p,id);
 console.log(JSON.stringify({maintenance_upload:{worker:p.kind,version:id,source:p.source,module_sha256:hash(bundle),active_version:p.oldVersion,active_deployment:p.oldDeployment,binding_fingerprint:p.fp,active_binding_inheritance:true,migration_metadata_confirmed:migrationMetadataConfirmed,activated:false,preview_verified:false}}));
}
async function verifyEvidence(){
 const token=process.env.ZNECT_GITHUB_CI_READ_TOKEN;need(typeof token==="string"&&token.length>0,"github_read_missing");
 async function get(path){
  need(/^\/actions\/runs\/(?:47368377221|47370659896)(?:\/jobs\?per_page=100)?$/.test(path),"github_path_denied");
  const r=await fetch("https://api.github.com/repos/"+repo+path,{headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","User-Agent":"Znect-Cibridge-maintenance"},redirect:"error",signal:AbortSignal.timeout(20000)});
  need(r.ok,"github_read_failed");return r.json();
 }
 for(const [id,head,job,steps] of [[47368377221,"6fe728ab637bd1453766c71986bf93c356844a88","exact-maintenance",["Exact original 1.0 types, tests, audit and dry-run","Exact public 1.0 types, tests, audit and dry-run","Actual local public isolation and legacy binding regression","Actual local 5.65 MB large-log acceptance","Record exact acceptance (not deployment)"]],[47370659896,"e72a59dce8fd579fa3e3a31ffc01d1eb424163fc","read-only-preflight",["Require exact read-only request and test current Work reader without credentials","Inspect exact existing active and inactive Worker versions (GET only)"]]]){
  const r=await get("/actions/runs/"+id),j=await get("/actions/runs/"+id+"/jobs?per_page=100");
  need(r.id===id&&r.head_sha===head&&r.repository?.full_name===repo&&r.event==="push"&&r.run_attempt===1&&r.status==="completed"&&r.conclusion==="success","evidence_invalid");
  const match=j.jobs?.filter(x=>x.name===job&&x.conclusion==="success");need(match?.length===1&&steps.every(s=>match[0].steps?.some(x=>x.name===s&&x.conclusion==="success")),"evidence_steps_invalid");
 }
 console.log(JSON.stringify({exact_prior_acceptance_verified:true,validation_run:request.validation_run,preflight_run:request.preflight_run}));
}
function selfTest(){
 requestCheck(request);assert.throws(()=>requestCheck({...request,operation:"activate"}));
 for(const p of plans){
  const v={id:p.oldVersion,annotations:{"workers/tag":p.oldSource},compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],migration_tag:p.migration,usage_model:"standard",main_module:p.module,bindings:Object.entries(p.types).map(([name,type])=>({name,type,text:"PRIVATE_FIXTURE_DO_NOT_COPY"}))};
  const b=payload(p,v,Buffer.from("export default {};"));
  assert.equal(b.bindings.length,Object.keys(p.types).length);
  for(const x of b.bindings){if(x.name==="ZNECT_PUBLIC_SOURCE_SHA"){assert.equal(x.text,p.source);assert.equal(x.type,"plain_text");}else assert.deepEqual(x,{name:x.name,type:"inherit",version_id:p.oldVersion});}
  assert.ok(!JSON.stringify(b).includes("PRIVATE_FIXTURE")&&!Object.hasOwn(b,"migrations")&&!Object.hasOwn(b,"exports"));
  assert.throws(()=>payload(p,{...v,id:"00000000-0000-4000-8000-000000000001"},Buffer.from("x")));
  const inactive={...v,id:"00000000-0000-4000-8000-000000000001",annotations:{"workers/tag":p.source},migration_tag:null};
  assert.doesNotThrow(()=>exactMetadata(p,inactive,inactive.id,p.source,true));
  assert.throws(()=>exactMetadata(p,inactive,inactive.id,p.source,false));
  assert.throws(()=>exactMetadata(p,{...inactive,migration_tag:"unexpected"},inactive.id,p.source,true));
  assert.throws(()=>payload(p,{...v,bindings:[...v.bindings,{name:"unexpected",type:"secret_text"}]},Buffer.from("x")));
 }
 console.log("Active-version inheritance fixtures PASS; no latest inheritance, arbitrary binding, migration or activation.");
}
try{
 if(process.argv[2]==="--self-test")selfTest();
 else if(process.argv[2]==="--verify-evidence"){current();await verifyEvidence();}
 else{
  need(process.argv.length===2,"invalid_arguments");current();
  const bundles=plans.map(p=>{
   const dir=join(process.env.RUNNER_TEMP,"maintenance-"+p.kind);
   const files=readdirSync(dir).filter(x=>x.endsWith(".js"));need(files.length===1&&files[0]===p.module,"bundle_inventory_invalid");
   return readFileSync(join(dir,p.module));
  });
  // Verify BOTH baselines before making any version-only write.
  for(const p of plans)await baseline(p);
  for(let i=0;i<plans.length;i++)await upload(plans[i],bundles[i]);
  console.log(JSON.stringify({maintenance_upload_complete:true,activated:false}));
 }
}catch(e){console.error("MAINTENANCE UPLOAD STOPPED: "+(/^[a-z0-9_]{1,120}$/.test(e?.message||"")?e.message:"operation_failed_inspect_before_retry"));process.exitCode=1;}
