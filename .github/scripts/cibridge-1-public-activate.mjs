// Public 1.0 exact bundle upload and zero-traffic acceptance. No 2.0 activation.
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFileSync,readdirSync} from "node:fs";
import {fingerprint,validatePublicUploadedVersion} from "../../plugins/znect-ci-bridge/deploy/public/build.mjs";
import {fingerprint as originalFingerprint,cloud as originalCloud,deployment} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
import {hostedAuthAcceptance} from "../../plugins/znect-ci-bridge/scripts/hosted-auth-acceptance.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",worker="znect-ci-bridge-public-candidate";
const origin="https://znect-ci-bridge.znect699.workers.dev",publicOrigin="https://"+worker+".znect699.workers.dev";
const old="dbcf1693-628f-4ffd-b8ec-33242fccc2d8",oldSource="16e293eab69e6522392627084ba4090f30ac4dc9",oldDeployment="1aa5d5e6-8dda-4c5e-9c4f-866bac4b283c";
const prior="078cb9d9-08c7-4b60-bc3e-db3ecb320a58",priorSource="0771880f5f680637e7e7d4f2f1ff28ee695624ce",source="32b18c7ac1b18e43fbdd69fde8b4be2838c90745",fp="f919d8f1587765806ca4c039c7a25abb991180d4248652d39303d9109e128496";
const originalVersion="459327a0-7e85-4be2-9d71-3a3726cbb199",originalSource="ae2f6f0a9cbbef3b6bfecf8254539b43756d84aa",originalDeployment="017b9076-5f46-462d-858f-8aa472dbcf2e",originalFp="733c3a9b8261c764fa1aa3e9012281ee580a36a14abfdb225927750250ec111e";
const req={operation:"upload-preview-activate-public-1.0",request_id:"cibridge-1-public-maintenance-20261204",source_sha:source,original_version:originalVersion,validation_run:47301312992,original_run:47304461628};
const types={PUBLIC_SESSION_STORE:"durable_object_namespace",PUBLIC_QUOTA_STORE:"durable_object_namespace",PUBLIC_ADMISSION_LIMITER:"ratelimit",PUBLIC_READ_LIMITER:"ratelimit",PUBLIC_SESSION_KEY:"secret_text",ZNECT_PUBLIC_SOURCE_SHA:"plain_text",LEGACY_BRIDGE:"service"};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,need=(ok,code)=>{if(!ok)throw Error(code);},hash=x=>createHash("sha256").update(x).digest("hex"),pause=ms=>new Promise(r=>setTimeout(r,ms));
const creds=()=>({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN});
function current(){
 const env={PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"};
 const git=args=>execFileSync("git",args,{env,encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&head===process.env.GITHUB_SHA&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"request_stale");
 need(git(["diff","--name-only","HEAD^","HEAD"])===".github/cibridge-1-maintenance-check.json","request_diff_invalid");
 need(JSON.stringify(JSON.parse(readFileSync(".github/cibridge-1-maintenance-check.json","utf8")))===JSON.stringify(req),"request_mismatch");
 git(["merge-base","--is-ancestor",source,head]);
}
async function cloud(kind,path,body){
 need(["scripts","workers"].includes(kind),"target_denied");
 need(body?kind==="workers"&&path==="/versions?deploy=false"||kind==="scripts"&&path==="/deployments":kind==="scripts"?/^\/(?:deployments\?per_page=1|versions\?per_page=1|versions\/[a-f0-9-]{36}|subdomain|schedules)$/.test(path):/^\/versions\/[a-f0-9-]{36}(?:\?include=modules)?$/.test(path),"path_denied");
 const {account,token}=creds();need(/^[a-f0-9]{32}$/i.test(account||"")&&typeof token==="string"&&token.length>0,"credentials_missing");
 let r;try{r=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/"+kind+"/"+worker+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(body?90000:20000)});}catch{throw Error(body?"mutation_outcome_unknown_inspect_before_retry":"cloud_network_failure");}
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("cloud_http_"+r.status);}
 let count=0;const chunks=[];for await(const part of r.body){count+=part.length;need(count<=32*1024*1024,"cloud_response_limit");chunks.push(part);}
 const x=JSON.parse(Buffer.concat(chunks).toString("utf8"));need(x.success===true&&x.result&&typeof x.result==="object","cloud_response_invalid");return x.result;
}
const read=path=>cloud("scripts",path);
function exactMetadata(v,version,sha,active){
 need(v.id===version&&v.annotations?.["workers/tag"]===sha&&v.compatibility_date==="2026-11-11"&&JSON.stringify(v.compatibility_flags)===JSON.stringify(["nodejs_compat"])&&(v.migration_tag==="public-v2"||!active&&v.migration_tag==null)&&v.usage_model==="standard"&&v.main_module==="public-worker.js","exact_metadata_invalid");
 need(!v.assets&&!v.containers?.length&&!v.exports_reconciliation?.warnings?.length&&!v.limits&&!v.placement&&Object.keys(v.exports??{}).length===0,"unreviewed_runtime_configuration");
 const rows=Array.isArray(v.bindings)?v.bindings:v.env&&typeof v.env==="object"?Object.entries(v.env).map(([name,value])=>({...value,name})):null;
 need(rows&&rows.length===Object.keys(types).length&&new Set(rows.map(x=>x.name)).size===rows.length&&rows.every(x=>Object.hasOwn(types,x.name)&&types[x.name]===x.type),"binding_names_invalid");
 return rows.map(x=>x.name).sort();
}
function checkAlloc(list,id,mode,next){
 const d=list?.deployments?.[0],v=d?.versions;need(uuid.test(d?.id||"")&&(!id||d.id===id)&&Array.isArray(v),"allocation_unknown");
 const wanted=mode==="old"?[[old,100]]:mode==="stage"?[[old,100],[next,0]]:[[next,100]];
 need(v.length===wanted.length&&wanted.every(([version,percentage])=>v.filter(x=>x.version_id===version&&x.percentage===percentage).length===1),"allocation_changed");
 return d.id;
}
async function originalGuard(){
 const get=originalCloud(creds()),d=deployment(await get("/deployments?per_page=1")),v=await get("/versions/"+originalVersion);
 need(d.deployment===originalDeployment&&d.version===originalVersion&&v.id===originalVersion&&v.annotations?.["workers/tag"]===originalSource&&originalFingerprint(v)===originalFp,"original_runtime_changed");
}
async function routing(latest){
 const [s,h,l]=await Promise.all([read("/schedules"),read("/subdomain"),read("/versions?per_page=1")]);
 need(s.schedules?.length===0&&h.enabled===true&&h.previews_enabled===false&&l.items?.[0]?.id===latest,"public_routing_changed");
}
function candidateMeta(v,next,stage){
 need(v.id===next&&v.annotations?.["workers/tag"]===source,"candidate_identity");
 const rt=v.resources?.script_runtime;
 need(rt?.migration_tag==="public-v2"||(!stage&&rt?.migration_tag==null),"migration_unconfirmed");
 validatePublicUploadedVersion({...v,resources:{...v.resources,script_runtime:{...rt,migration_tag:"public-v2"}}},{sha:source},fp,next);
}
async function resources(next,stage){
 const [a,b]=await Promise.all([read("/versions/"+old),read("/versions/"+next)]);
 need(a.annotations?.["workers/tag"]===oldSource,"old_source_changed");validatePublicUploadedVersion(a,{sha:oldSource},fp,old);
 candidateMeta(b,next,stage);await routing(next);await originalGuard();
}
async function baseline(){
 checkAlloc(await read("/deployments?per_page=1"),oldDeployment,"old");await routing(prior);await originalGuard();
 const [a,b,exact]=await Promise.all([read("/versions/"+old),read("/versions/"+prior),cloud("workers","/versions/"+old)]);
 need(a.annotations?.["workers/tag"]===oldSource&&b.annotations?.["workers/tag"]===priorSource,"baseline_source_changed");
 validatePublicUploadedVersion(a,{sha:oldSource},fp,old);validatePublicUploadedVersion(b,{sha:priorSource},fp,prior);
 return exactMetadata(exact,old,oldSource,true);
}
async function upload(bundle){
 const names=await baseline();current();checkAlloc(await read("/deployments?per_page=1"),oldDeployment,"old");await routing(prior);
 const body={annotations:{"workers/tag":source,"workers/message":req.request_id},compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],usage_model:"standard",main_module:"public-worker.js",
  modules:[{name:"public-worker.js",content_type:"application/javascript+module",content_base64:bundle.toString("base64")}],
  bindings:names.map(name=>name==="ZNECT_PUBLIC_SOURCE_SHA"?{name,type:"plain_text",text:source}:{name,type:"inherit",version_id:old})};
 const v=await cloud("workers","/versions?deploy=false",body),id=v.id;
 need(uuid.test(id||"")&&id!==old&&id!==prior,"upload_id_invalid");
 console.log(JSON.stringify({public_maintenance_uploaded_observed:{version:id,source_sha:source,activated:false}}));
 await resources(id,false);checkAlloc(await read("/deployments?per_page=1"),oldDeployment,"old");
 const exact=await cloud("workers","/versions/"+id+"?include=modules");exactMetadata(exact,id,source,false);
 need(exact.modules?.length===1&&exact.modules[0].name==="public-worker.js"&&typeof exact.modules[0].content_base64==="string"&&hash(Buffer.from(exact.modules[0].content_base64,"base64"))===hash(bundle),"uploaded_module_digest_changed");
 console.log(JSON.stringify({public_maintenance_upload_verified:{version:id,source_sha:source,module_sha256:hash(bundle),active_binding_inheritance:true,activated:false}}));
 return id;
}
async function request(host,path,token,override,expected=200,payload=null){
 need([origin,publicOrigin].includes(host)&&/^\/(?:health|mcp|api\/v1\/(?:projects|runs(?:\/[a-f0-9-]{36})?|jobs\/[a-f0-9-]{36}(?:\/logs)?))(?:\?.*)?$/.test(path)&&new URL(path,host).origin===host,"request_path_denied");
 need(!override||host===publicOrigin&&uuid.test(override),"override_denied");
 let r;try{r=await fetch(host+path,{method:payload?"POST":"GET",headers:{Accept:"application/json, text/event-stream",...(token?{Authorization:"Bearer "+token}:{}),...(override?{"Cloudflare-Workers-Version-Overrides":worker+'="'+override+'"'}:{}),...(payload?{"content-type":"application/json","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":payload.params.name}:{})},...(payload?{body:JSON.stringify(payload)}:{}),redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(60000)});}catch{throw Error("transport_failed");}
 if(r.status!==expected){await r.body?.cancel().catch(()=>{});throw Error("http_"+r.status);}
 if(expected!==200){await r.body?.cancel().catch(()=>{});return null;}
 let n=0;const chunks=[];for await(const part of r.body){n+=part.length;need(n<=1024*1024,"response_limit");chunks.push(part);}
 const raw=Buffer.concat(chunks).toString("utf8");need(![process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,process.env.LEGACY_MCP_ACCEPTANCE_TOKEN,process.env.CIRCLECI_ACCEPTANCE_TOKEN].filter(Boolean).some(x=>raw.includes(x)),"secret_leak");
 if(r.headers.get("content-type")?.includes("text/event-stream")){for(const line of raw.split(/\r?\n/)){if(line.startsWith("data:")){const d=JSON.parse(line.slice(5));if(d.id===1)return d;}}throw Error("mcp_response_missing");}
 return JSON.parse(raw);
}
const scope={project_id:"znect-build",connection_id:"circleci-main"};
const withScope=(path,more={})=>path+"?"+new URLSearchParams({...scope,...more});
const jobHash="4d2577f0de036f7f78ce2e9edb9f62d67c61d81ff06852266f6a2e0d62a6872c",workflowHash="9a1fdf54a98da9fb750ec7597fb4a15ae44646eef7b1cbe67671fd5c4610d729",recipeHash="197e78cfc4131ab8e626cda01a8df4f2e1876dbcbe6c3bcc64186780007eb35c";
async function fixture(web){
 const cat=await request(origin,"/api/v1/projects",web);
 need(cat.projects?.filter(p=>p.id===scope.project_id&&p.connections?.some(c=>c.id===scope.connection_id&&c.provider==="circleci")).length===1,"scope_denied");
 const rows=await request(origin,withScope("/api/v1/runs",{limit:30}),web);
 need(Array.isArray(rows.runs)&&rows.runs.length<=30,"run_list_invalid");
 const candidates=rows.runs.filter(r=>uuid.test(r.id||"")&&(hash(String(r.commitSha||"").toLowerCase())===recipeHash||Date.parse(r.createdAt)>=Date.parse("2026-12-03T22:44:00Z")&&Date.parse(r.createdAt)<=Date.parse("2026-12-03T23:00:00Z")));
 need(candidates.length>0&&candidates.length<=5,"historical_fixture_unavailable");
 const found=new Set();
 for(const r of candidates){
  const d=await request(origin,withScope("/api/v1/runs/"+r.id),web);
  need(d.run?.id===r.id&&Array.isArray(d.workflows),"run_identity");
  for(const w of d.workflows)for(const j of w.jobs??[])if(uuid.test(j.id||"")&&hash(j.id.toLowerCase())===jobHash&&(!w.workflow?.id||hash(w.workflow.id.toLowerCase())===workflowHash))found.add(j.id);
 }
 need(found.size===1,"historical_job_unavailable");
 const id=[...found][0],d=await request(origin,withScope("/api/v1/jobs/"+id),web);
 need(d.job_id===id&&d.project_id===scope.project_id&&d.connection_id===scope.connection_id&&d.job?.id===id&&hash(String(d.job.workflowId||"").toLowerCase())===workflowHash&&d.read_only===true&&d.job.steps?.some(s=>s.execution===0&&s.actions?.some(a=>a.stepNumber===104)),"historical_job_identity");
 return id;
}

async function health(expected,override){
 for(let attempt=0;attempt<6;attempt++){
  const h=await request(publicOrigin,"/health",null,override);
  need(h.service==="znect-ci-bridge-public"&&h.product_version==="1.0.0"&&h.status==="ok"&&h.mode==="isolated-sessions"&&h.legacy_backend==="available"&&[oldSource,source].includes(h.configured_source_sha),"health_invalid");
  if(h.configured_source_sha===expected)return;
  await pause(5000);
 }
 throw Error("version_not_propagated");
}
async function liveScan(id,web,override,ownScope=scope){
 const path="/api/v1/jobs/"+id+"/logs?"+new URLSearchParams({...ownScope,step_num:104,execution:0,stream:"stdout",max_chars:40000,view:"scan"});
 const v=await request(publicOrigin,path,web,override),m=v.diagnostic_matches?.timeout;
 need(v?.job_id===id&&v.project_id===ownScope.project_id&&v.connection_id===ownScope.connection_id&&v.read_only===true&&v.step_num===104&&v.execution===0&&v.stream==="stdout"&&v.log_view_version===1&&v.view==="scan"&&v.source_byte_cap===7*1024*1024&&v.coverage==="provider_response_eof"&&v.source_truncated===false&&v.provider_full_log_verified===false&&v.observed_end_reached===true&&Number.isSafeInteger(v.observed_lines)&&v.observed_lines>1000&&Number.isSafeInteger(v.observed_utf16_units)&&v.observed_utf16_units>40000&&m&&Number.isSafeInteger(m.last_line)&&m.last_line>0&&m.last_line<=v.observed_lines&&typeof m.last_excerpt==="string"&&/context deadline exceeded|deadline exceeded|timed out|timeout/i.test(m.last_excerpt)&&typeof v.output==="string"&&v.output.length<=30000,"large_live_log_unconfirmed");
 return {observed_lines:v.observed_lines,observed_chars:v.observed_utf16_units,timeout_last_line:m.last_line,summary_bytes:Buffer.byteLength(JSON.stringify(v)),coverage:v.coverage,provider_full_log_verified:false};
}
async function independent(id,pat,override){
 const token="circleci-web:"+pat,c=await request(publicOrigin,"/api/v1/projects",token,override);
 const matches=c.projects?.filter(p=>p.repositories?.some(r=>r.fullName?.toLowerCase()==="znect-god/znect-build")||p.connections?.some(x=>x.projectSlug?.toLowerCase()==="gh/znect-god/znect-build"));
 need(c.authentication==="circleci_direct"&&matches?.length===1,"independent_scope_unconfirmed");
 const p=matches[0],connections=p.connections?.filter(c=>c.provider==="circleci"&&c.id==="circleci");
 need(/^cc-[a-f0-9-]{36}$/.test(p.id||"")&&connections?.length===1,"independent_scope_invalid");
 return liveScan(id,token,override,{project_id:p.id,connection_id:"circleci"});
}
async function deploy(expected,from,to,next,onReceipt){
 checkAlloc(await read("/deployments?per_page=1"),expected,from,next);
 const versions=to==="stage"?[{version_id:old,percentage:100},{version_id:next,percentage:0}]:[{version_id:to==="old"?old:next,percentage:100}];
 const d=await cloud("scripts","/deployments",{strategy:"percentage",versions});need(uuid.test(d.id||""),"deployment_response_invalid");
 onReceipt(d.id,to);checkAlloc(await read("/deployments?per_page=1"),d.id,to,next);return d.id;
}
async function main(){
 current();const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN,pat=process.env.CIRCLECI_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{64}$/.test(web||"")&&/^[a-f0-9]{64}$/.test(mcp||"")&&web!==mcp&&/^[!-~]{8,512}$/.test(pat||""),"acceptance_keys_missing");
 const dir=process.env.RUNNER_TEMP+"/maintenance-public",files=readdirSync(dir).filter(x=>x.endsWith(".js"));need(files.length===1&&files[0]==="public-worker.js","bundle_inventory_invalid");
 const bundle=readFileSync(dir+"/public-worker.js");need(bundle.length>0&&bundle.length<=12*1024*1024,"bundle_invalid");
 await baseline();await health(oldSource);const id=await fixture(web);
 const next=await upload(bundle);let state="old",owned=oldDeployment,done=false;
 const remember=(id,mode)=>{owned=id;state=mode;console.log(JSON.stringify({public_allocation:{deployment:id,mode}}));};
 try{
  current();await resources(next,false);await deploy(owned,"old","stage",next,remember);
  await pause(7000);await resources(next,true);await health(source,next);
  const fetcher=(url,options={})=>{need(typeof url==="string"&&[origin,publicOrigin].includes(new URL(url).origin),"acceptance_destination_denied");const headers=new Headers(options.headers);if(new URL(url).origin===publicOrigin)headers.set("Cloudflare-Workers-Version-Overrides",worker+'="'+next+'"');return fetch(url,{...options,headers});};
  const acceptance=await hostedAuthAcceptance({expectedSha:source,expectedVersion:"1.0.0",pat,legacyWeb:web,legacyMcp:mcp},fetcher);
  console.log(JSON.stringify({public_hosted_auth_preview:acceptance}));need(acceptance.live_complete===true,"public_auth_preview_failed");
  const legacy=await liveScan(id,web,next),direct=await independent(id,pat,next);
  console.log(JSON.stringify({public_preview_large_log:{legacy,direct,zero_traffic:true}}));
  await health(oldSource);checkAlloc(await read("/deployments?per_page=1"),owned,"stage",next);
  current();await resources(next,true);await deploy(owned,"stage","new",next,remember);
  await pause(7000);await resources(next,true);await health(source);
  await request(publicOrigin,"/api/v1/projects",null,undefined,401);
  const live=await liveScan(id,web),independentLive=await independent(id,pat);
  checkAlloc(await read("/deployments?per_page=1"),owned,"new",next);
  console.log(JSON.stringify({public_1_0_activated:true,active_deployment:owned,active_version:next,source_sha:source,live,independent_live:independentLive,original_version:originalVersion}));
  done=true;
 }finally{
  if(!done&&state!=="old"){
   try{await deploy(owned,state,"old",next,remember);await pause(7000);await health(oldSource);await resources(next,true);console.log(JSON.stringify({public_rollback_verified:true,deployment:owned}));}
   catch{console.log(JSON.stringify({public_rollback_verified:false,manual_inspection_required:true}));}
  }
 }
}
try{await main();}catch(e){console.error("PUBLIC MAINTENANCE STOPPED: "+(/^[a-z0-9_]{1,120}$/.test(e?.message||"")?e.message:"operation_failed_inspect_before_retry"));process.exitCode=1;}
