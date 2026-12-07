// Isolated 2.0 hosted Web and MCP protocol acceptance; no production keys or build dispatch.
import {readFileSync,mkdtempSync,writeFileSync,rmSync,readdirSync,statSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {pathToFileURL} from "node:url";
import {randomBytes,createHash} from "node:crypto";
import assert from "node:assert/strict";
import {CENTRAL_V2_RUNTIME,validateCentralGrant,validateCentralDiscoveryGrant,discoverCentralV2,verifyCentralV2,centralReceiptSelfTest} from "./cibridge-central-receipt-v2.mjs";
const ORIGIN="https://znect-ci-bridge-public-e6-oauth-staging.znect699.workers.dev";
const SOURCE="fe0227b463dbe2673d34e06ebffdab6713d38869";
const ID="e9-staging-corroboration-central-20261206-01";
const CATALOG_V2_ID="e9-staging-corroboration-pinned-catalog-20261206-02";
const DISCOVERY_ID="e9-staging-corroboration-discovery-20261206-01";
const DIRECT_ID="e9-hosted-direct-log-20261206-01";
const BINARY_CATALOG_ID="e9-hosted-binary-catalog-20261206-02";
const BINARY_PIN_ID="e9-hosted-binary-pinned-preflight-20261206-01";
const BINARY_DIAG_ID="e9-hosted-binary-failure-diag-20261206-02";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KEY=/^[0-9a-f]{64}$/;
const SESSION=/^[0-9a-f]{64}\.[0-9a-f]{64}$/;
const NAME="E9 isolated central receipt acceptance";
const APK_PIN=Object.freeze({
 run:"1a17b75f64da9060af952c3d007afc35fb5056f6d7ef81e6bf968b039ba847c0",
 workflow:"12e938b3ad37cc07827762afe85743539e8b0e236788fb4647f058461005a0d3",
 job:"975b9b989a3f9219d60995566cedd27b9e930547f9023e937ca6ad6e29a37ffb",
 path:"6ee56501276bd5958a3f217282e6f19be9610c0c8c9cc5ffdad039f0b47b7099",
 execution:0
});
const ORACLE_CAP=256*1024*1024;
const APK_REFERENCE=Object.freeze({bytes:48962243,sha256:"2a4a2e16bdf4d0494b0b459991677efb58a48f20b2258afe0496e240a92b1c7d"});
const TRIAL_ID="e9-corroboration-apk-resume-diagnosis-20261206-02";
const REST_TRIAL_ID="e9-corroboration-apk-rest-only-20261206-03";
const BATCH_TRIAL_ID="e9-corroboration-rest-census-batch-20261206-04";
const P2_BINARY_ID="p2-shared-repair-rest-census-20261206-01";
const P2_BINARY_VERSION="88219a29-cfd8-4569-84b3-609c82cd64ce";
const APK_ORACLE_ID="e9-corroboration-apk-oracle-20261206-01";
const APK_JOB=Object.freeze({id:"41ba850b-079d-472b-988a-aa19c2bb855f",workflow:"b72b45bc-f83b-4c85-af54-8c83b41ebdb1"});
const WORKER="znect-ci-bridge-public-e6-oauth-staging";
async function cancelTrialPrefix(reader,interrupted,signal,waitMs=3000){
 let pending,timer;
 try{pending=Promise.resolve(reader.cancel());}catch(e){pending=Promise.reject(e);}
 // Trigger transport cancellation immediately; do not wait for the stream's
 // cancellation promise, which may depend on the very same abort signal.
 interrupted.abort();
 try{
  const limit=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("binary_cancel_timeout")),waitMs);});
  await Promise.race([pending,limit]);
 }catch(e){
  if(e?.name==="AbortError"&&!signal.aborted)return;
  if(e?.message==="binary_cancel_timeout")throw e;
  throw Error("binary_stream_interrupted");
 }finally{clearTimeout(timer);reader.releaseLock();}
}

// This function never selects a URL or artifact from caller-provided cloud
// metadata. The only destination is the existing isolated worker.
async function bridgeApkTrial({version,web,mcp,scope,job,path,execution,progress={},fetcher=fetch,reference=APK_REFERENCE,prefixBytes=1048593,pause=()=>new Promise(r=>setTimeout(r,1500)),restOnly=false,nativeOnly=false,workSignal}){
 check(!(nativeOnly&&restOnly)&&UUID.test(version)&&SESSION.test(web)&&SESSION.test(mcp)&&web!==mcp&&UUID.test(job)&&Number.isSafeInteger(reference.bytes)&&reference.bytes>prefixBytes&&reference.bytes<=ORACLE_CAP&&KEY.test(reference.sha256),"identity_mismatch");
 const selection={...scope,job_id:job,artifact_path:path,execution};
 const base="/api/v1/jobs/"+job+"/artifact-download";
 const query=scopeOverride=>base+"?"+new URLSearchParams({...scope,...scopeOverride,artifact_path:path,execution:String(execution)});
 const override={"Cloudflare-Workers-Version-Overrides":WORKER+'="'+version+'"'};
 const signal=workSignal?AbortSignal.any([workSignal,AbortSignal.timeout(240000)]):AbortSignal.timeout(240000);
 let calls=0;
 const ask=async(p,{method="GET",token,body,headers={},normal=false,stop=signal}={})=>{
  check(!stop.aborted,"network_failure");
  check(++calls<=12&&p.startsWith("/")&&!p.startsWith("//")&&new URL(p,ORIGIN).origin===ORIGIN,"invalid_request");
  try{return await fetcher(ORIGIN+p,{method,headers:{Origin:ORIGIN,"Accept-Encoding":"identity",...(normal?{}:override),...(token?{Authorization:"Bearer "+token}:{}),...headers},...(body===undefined?{}:{body}),redirect:"error",cache:"no-store",credentials:"omit",signal:stop});}catch{throw Error("network_failure");}
 };
 const deny=async(r,expected)=>{const actual=r.status;if(!expected.includes(actual))throw await httpFailure(r);await r.body?.cancel().catch(()=>{});return actual;};
 const metadata=(r,expected,size)=>{
  try{check(r.status===expected,"http_"+r.status);
  const h=r.headers,enc=h.get("content-encoding");
  check(h.get("content-type")==="application/octet-stream"&&h.get("content-length")===String(size)&&h.get("x-znect-artifact-size")===String(reference.bytes)&&(!enc||enc.toLowerCase()==="identity")&&!h.has("location")&&/^attachment; filename="[A-Za-z0-9._-]+\.apk"$/i.test(h.get("content-disposition")||""),"identity_mismatch");
  }catch(e){void r.body?.cancel().catch(()=>{});throw e;}
 };
 async function consume(r,digest,expected){
  let bytes=0;const start=performance.now();try{for await(const chunk of r.body){bytes+=chunk.length;check(bytes<=expected,"response_limit");digest.update(chunk);progress.stream_bytes=bytes;}}catch(e){if(e?.message==="response_limit")throw e;throw Error("binary_stream_interrupted");}
  check(bytes===expected,"binary_length_mismatch");return {bytes,body_elapsed_ms:Math.round(performance.now()-start)};
 }
 progress.step="normal_disabled";const normal=await deny(await ask(query({}),{token:web,normal:true}),[404]);
 progress.step="wrong_mode";const wrongMode=await deny(await ask(query({}),{token:mcp}),[401]);
 progress.step="foreign_scope";const foreign=await deny(await ask(query({project_id:"e8-foreign-scope"}),{token:web}),[404]);
 let nativeProof=null;
 if(!restOnly){
 progress.step="ticket_issue";const start=performance.now();
 const t=await ask("/artifact-transfer/ticket",{method:"POST",token:web,headers:{"Content-Type":"application/json"},body:JSON.stringify(selection)});
 if(t.status!==201)throw await httpFailure(t);
 const pieces=[];let len=0;for await(const c of t.body){len+=c.length;check(len<=12000,"response_limit");pieces.push(c);}
 let ticket;try{ticket=JSON.parse(Buffer.concat(pieces).toString("utf8"));}catch{throw Error("invalid_response");}
 check(ticket.format==="native-post-v1"&&ticket.expires_in_seconds===60&&typeof ticket.ticket==="string"&&ticket.ticket.length<=8192&&/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/.test(ticket.ticket),"identity_mismatch");
 const redeem=()=>ask("/artifact-transfer/redeem",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:"ticket="+ticket.ticket});
 progress.step="native_stream";const native=await redeem();if(native.status!==200)throw await httpFailure(native);metadata(native,200,reference.bytes);check(native.headers.get("accept-ranges")==="none"&&!native.headers.has("etag"),"identity_mismatch");
 const h1=createHash("sha256"),n=await consume(native,h1,reference.bytes);
 check(h1.digest("hex")===reference.sha256,"identity_mismatch");progress.native_bytes=n.bytes;progress.native_sha256_verified=true;
 const nativeElapsed=Math.round(performance.now()-start);
 progress.step="native_replay";const replay=await deny(await redeem(),[409]);
 nativeProof={native_bytes:n.bytes,native_sha256:reference.sha256,native_elapsed_ms:nativeElapsed,native_one_use_http:replay};
 if(nativeOnly){progress.step="complete";return {scope:"isolated_zero_traffic_native_only",native_tested_this_run:true,...nativeProof,ordinary_route_disabled_http:normal,wrong_mode_http:wrongMode,foreign_scope_http:foreign,client_requests:calls,provider_oracle_match:true,raw_bytes_persisted:false,actual_browser_disk_tested:false};}
 await pause();
 }
 progress.step="rest_prefix";
 const interrupted=new AbortController(),stop=AbortSignal.any([signal,interrupted.signal]);
 const restStart=performance.now(),initial=await ask(query({}),{token:web,stop});if(initial.status!==200){try{throw await httpFailure(initial);}finally{interrupted.abort();}}
 let tag,reader,retained=0;const h2=createHash("sha256");
 try{
  metadata(initial,200,reference.bytes);
  tag=initial.headers.get("etag");check(initial.headers.get("accept-ranges")==="bytes"&&/^"zb1-[a-f0-9]{64}"$/.test(tag||""),"identity_mismatch");
  try{reader=initial.body.getReader();}catch{throw Error("binary_body_unavailable");}
  while(retained<prefixBytes){
  const r=await reader.read();check(!r.done&&r.value?.length>0,"identity_mismatch");
  const part=r.value.subarray(0,Math.min(r.value.length,prefixBytes-retained));h2.update(part);retained+=part.length;
 }}finally{
  if(reader)await cancelTrialPrefix(reader,interrupted,signal);
  else{interrupted.abort();void initial.body?.cancel().catch(()=>{});}
 }
 progress.prefix_bytes=retained;check(retained===prefixBytes,"identity_mismatch");await pause();
 progress.step="rest_resume_headers";const resumed=await ask(query({}),{token:web,headers:{Range:"bytes="+retained+"-","If-Range":tag}});
 progress.resume_http=resumed.status;
 if(resumed.status!==206)throw await httpFailure(resumed);
 progress.resume_headers={content_length_matches:resumed.headers.get("content-length")===String(reference.bytes-retained),content_range_matches:resumed.headers.get("content-range")==="bytes "+retained+"-"+(reference.bytes-1)+"/"+reference.bytes,validator_matches:resumed.headers.get("etag")===tag,artifact_size_matches:resumed.headers.get("x-znect-artifact-size")===String(reference.bytes),identity_encoding:!resumed.headers.get("content-encoding")||resumed.headers.get("content-encoding").toLowerCase()==="identity"};
 try{metadata(resumed,206,reference.bytes-retained);check(progress.resume_headers.validator_matches&&progress.resume_headers.content_range_matches,"identity_mismatch");}catch(e){void resumed.body?.cancel().catch(()=>{});throw e;}
 progress.step="rest_resume_body";progress.stream_bytes=0;
 const suffix=await consume(resumed,h2,reference.bytes-retained);progress.step="rest_resume_digest";
 check(retained+suffix.bytes===reference.bytes&&h2.digest("hex")===reference.sha256,"binary_digest_mismatch");
 const resumeElapsed=Math.round(performance.now()-restStart);await pause();
 progress.step="changed_validator";const changed='"zb1-'+(tag==='"zb1-'+"0".repeat(64)+'"'?"1":"0").repeat(64)+'"';
 const conflict=await deny(await ask(query({}),{token:web,headers:{Range:"bytes="+retained+"-","If-Range":changed}}),[409]);
 progress.step="complete";
 return {scope:restOnly?"isolated_zero_traffic_rest_resume_only":"isolated_zero_traffic_binary_trial",native_tested_this_run:!restOnly,...(nativeProof||{}),rest_prefix_bytes:retained,rest_resumed_bytes:suffix.bytes,rest_sha256:reference.sha256,rest_elapsed_ms:resumeElapsed,rest_resume_http:206,changed_validator_http:conflict,ordinary_route_disabled_http:normal,wrong_mode_http:wrongMode,foreign_scope_http:foreign,client_requests:calls,provider_oracle_match:true,raw_bytes_persisted:false,actual_browser_disk_tested:false,cloud_cpu_ms:null,isolate_peak_memory_bytes:null};
}
const PROVIDER_SLUG="gh/Znect-god/znect-build";
function providerSlug(v){return typeof v==="string"&&/^(?:gh|github)\/znect-god\/znect-build$/i.test(v);}
function artifactHost(v){
 let u;try{u=new URL(v);}catch{return null;}
 return u.protocol==="https:"&&!u.username&&!u.password&&!u.hash&&(!u.port||u.port==="443")&&(u.hostname.endsWith(".circle-artifacts.com")||/^(?:s3|.+\.s3)(?:[.-][a-z0-9-]+){0,2}\.amazonaws\.com$/.test(u.hostname))?u:null;
}
// Independent read-only oracle: fixed provider project, verified job and
// workflow, exact catalog-selected APK. No bytes persisted or published.
async function directApkOracle({pat,job,workflow,path,execution,fetcher=fetch,progress={}}){
 check(UUID.test(job)&&UUID.test(workflow)&&Number.isSafeInteger(execution)&&execution>=0&&typeof path==="string"&&path.length<=512&&/\.apk$/i.test(path)&&!path.split("/").some(y=>!y||y==="."||y==="..")&&!/\\|[\u0000-\u001f\u007f]|(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(path),"identity_mismatch");
 const deadline=AbortSignal.timeout(180000);let calls=0;
 async function get(url,headers){
  check(++calls<=12,"response_limit");
  try{return await fetcher(url,{method:"GET",headers,redirect:"manual",cache:"no-store",credentials:"omit",signal:deadline});}catch{throw Error("network_failure");}
 }
 async function json(p){
  const u=new URL("https://circleci.com/api/v2/"+p);
  const r=await get(u.toString(),{"Circle-Token":pat,Accept:"application/json"});
  if(r.status!==200)throw await httpFailure(r);
  const chunks=[];let n=0;
  for await(const c of r.body){n+=c.length;check(n<=1000000,"response_limit");chunks.push(c);}
  try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("invalid_response");}
 }
 progress.step="provider_project";
 const project=await json("project/"+PROVIDER_SLUG);
 check(UUID.test(project.id||"")&&providerSlug(project.slug),"identity_mismatch");
 progress.step="provider_job";
 const j=await json("jobs/"+job);
 check(j.id===job&&j.project_id===project.id&&Number.isSafeInteger(j.job_number)&&j.job_number>0,"identity_mismatch");
 const detail=await json("project/"+PROVIDER_SLUG+"/job/"+j.job_number);
 check(detail.number===j.job_number&&providerSlug(detail.project?.slug)&&detail.latest_workflow?.id===workflow,"identity_mismatch");
 progress.step="provider_artifact_catalog";
 let cursor,rows=[],ended=false;const seen=new Set();
 for(let i=0;i<4;i++){
  const p="project/"+PROVIDER_SLUG+"/"+j.job_number+"/artifacts"+(cursor?"?"+new URLSearchParams({"page-token":cursor}):"");
  const a=await json(p);check(Array.isArray(a.items)&&rows.length+a.items.length<=100&&Object.hasOwn(a,"next_page_token"),"identity_mismatch");
  rows.push(...a.items);if(a.next_page_token===null){ended=true;break;}
  check(typeof a.next_page_token==="string"&&a.next_page_token.length>0&&a.next_page_token.length<=4096&&!seen.has(a.next_page_token),"identity_mismatch");cursor=a.next_page_token;seen.add(cursor);
 }
 check(ended,"response_limit");
 const match=rows.filter(a=>a?.path===path&&a.node_index===execution);
 check(match.length===1&&typeof match[0].url==="string","identity_mismatch");
 let u=artifactHost(match[0].url);check(u,"identity_mismatch");
 progress.step="provider_artifact_headers";
 const start=performance.now();let response;
 for(let i=0;i<=3;i++){
  const headers={"Accept-Encoding":"identity"};
  if(i===0&&u.hostname==="output.circle-artifacts.com"&&u.pathname.startsWith("/output/job/"+job+"/artifacts/")&&!u.search)headers["Circle-Token"]=pat;
  response=await get(u.toString(),headers);
  if(![301,302,303,307,308].includes(response.status))break;
  const loc=response.headers.get("location");await response.body?.cancel().catch(()=>{});
  check(i<3&&loc,"identity_mismatch");
  let next;try{next=artifactHost(new URL(loc,u).toString());}catch{}
  check(next,"identity_mismatch");u=next;response=undefined;
 }
 check(response,"identity_mismatch");
 if(response.status!==200)throw await httpFailure(response);
 const size=response.headers.get("content-length"),enc=response.headers.get("content-encoding");
 if(!/^[1-9][0-9]{0,9}$/.test(size||"")||Number(size)>ORACLE_CAP||response.headers.has("content-range")||(enc&&enc.toLowerCase()!=="identity")){
  await response.body?.cancel().catch(()=>{});throw Error("response_limit");
 }
 const total=Number(size),firstByteStart=performance.now();let n=0,magic=Buffer.alloc(0),firstByteMs=null;
 const digest=createHash("sha256");
 progress.step="provider_artifact_stream";progress.declared_bytes=total;
 for await(const chunk of response.body){
  if(firstByteMs===null)firstByteMs=Math.round(performance.now()-start);
  n+=chunk.length;check(n<=total&&n<=ORACLE_CAP,"response_limit");
  if(magic.length<4)magic=Buffer.concat([magic,Buffer.from(chunk.subarray(0,4-magic.length))]);
  digest.update(chunk);
 }
 check(n===total&&magic.equals(Buffer.from([0x50,0x4b,0x03,0x04])),"identity_mismatch");
 progress.step="complete";
 return {scope:"direct_provider_apk_oracle",bytes:n,sha256:digest.digest("hex"),zip_local_header:true,elapsed_ms:Math.round(performance.now()-start),first_byte_ms:firstByteMs,provider_requests:calls,provider_strong_etag_present:/^"[!#-~]{1,128}"$/.test(response.headers.get("etag")||""),provider_accept_ranges:response.headers.get("accept-ranges")==="bytes",client_limit_bytes:ORACLE_CAP,raw_bytes_persisted:false,bridge_binary_tested:false};
}
async function verifyPinnedApk({read,scope,list,pat,pin=APK_PIN,oracle=directApkOracle,progress={},exactJob}){
 const matches=[];
 if(exactJob){check(UUID.test(exactJob.id)&&UUID.test(exactJob.workflow)&&hashId(exactJob.id)===pin.job&&hashId(exactJob.workflow)===pin.workflow,"identity_mismatch");matches.push(exactJob);progress.discovery="exact_prior_provider_status";}
 else{
 const runs=list.runs.filter(r=>UUID.test(r?.id||"")&&hashId(r.id)===pin.run);
 check(runs.length===1,"no_evidence");progress.step="bridge_run_identity";
 const r=await read("/api/v1/runs/"+runs[0].id);
 check(r?.run?.id===runs[0].id&&r.response_truncated!==true&&Array.isArray(r.workflows),"identity_mismatch");
 for(const w of r.workflows)if(UUID.test(w?.workflow?.id||"")&&hashId(w.workflow.id)===pin.workflow)for(const j of w.jobs||[])if(UUID.test(j?.id||"")&&hashId(j.id)===pin.job)matches.push({id:j.id,workflow:w.workflow.id});
 }
 check(matches.length===1,"identity_mismatch");const m=matches[0],base="/api/v1/jobs/"+m.id;
 const identity=x=>x?.job_id===m.id&&x.project_id===scope.project_id&&x.connection_id===scope.connection_id&&x.read_only===true&&x.response_truncated!==true;
 progress.step="bridge_job_identity";const j=await read(base);
 check(identity(j)&&j.job?.id===m.id&&j.job.workflowId===m.workflow,"identity_mismatch");
 progress.step="bridge_artifact_identity";const x=await read(base+"/artifacts",{download_info:"descriptor-v1"});
 check(identity(x)&&Array.isArray(x.artifacts)&&Array.isArray(x.artifact_transfer?.candidates)&&x.artifact_transfer.raw_binary_in_mcp===false,"identity_mismatch");
 const rows=x.artifact_transfer.candidates.filter(a=>typeof a.artifact_path==="string"&&hashText(a.artifact_path)===pin.path&&a.execution===pin.execution&&/\.apk$/i.test(a.artifact_path));
 check(rows.length===1&&x.artifacts.filter(a=>a.path===rows[0].artifact_path&&a.execution===pin.execution).length===1,"identity_mismatch");
 return {...await oracle({pat,job:m.id,workflow:m.workflow,path:rows[0].artifact_path,execution:pin.execution,progress}),job_sha256:pin.job,workflow_sha256:pin.workflow,path_sha256:pin.path,execution:pin.execution};
}
// Read-only discovery for existing authorized artifacts. Never request bytes,
// reveal provider URLs or enable a download capability.
async function inspectBinaryCatalog({read,rpc,scope,list,bridge,progress={}}){
 const int=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
 const report={scope:"bounded_binary_catalog_only",web_download_advertised:!!bridge?.artifact_download,native_download_advertised:!!bridge?.artifact_download?.native_download,run_details_read:0,job_catalogs_read:0,artifact_rows_observed:0,candidates:[],catalog_complete:false,bytes_downloaded:0};
 progress.catalog=report;report.failures=[];report.selected_descriptor_web_mcp_match=null;
 const unavailable=async(stage,id,fn)=>{progress.step=stage;try{return await fn();}catch(e){if(!["http_502","http_503","http_404"].includes(safeCode(e)))throw e;report.failures.push({stage,identity_sha256:hashId(id),...errorProjection(e)});return null;}};
 const jobs=new Map(), terminal=r=>["success","succeeded","failed"].includes(r?.status);
 const rows=list.runs.filter(r=>UUID.test(r?.id||"")&&terminal(r)).sort((a,b)=>Number(["success","succeeded"].includes(b.status))-Number(["success","succeeded"].includes(a.status))).slice(0,4);
 check(rows.length>0,"no_evidence");
 for(const r of rows){
  const d=await unavailable("run_details",r.id,()=>read("/api/v1/runs/"+r.id));if(!d)continue;report.run_details_read++;
  check(d?.run?.id===r.id&&Array.isArray(d.workflows)&&d.response_truncated!==true,"identity_mismatch");
  for(const w of d.workflows)for(const j of Array.isArray(w.jobs)?w.jobs:[]){
   if(UUID.test(w?.workflow?.id||"")&&UUID.test(j?.id||""))jobs.set(j.id,{workflow:w.workflow.id,run:r.id,priority:(/apk|android|openmw|package|artifact/i.test(j.name||"")?2:0)+(["success","succeeded"].includes(j.status)?1:0)});
  }
 }
 report.jobs_discovered=jobs.size;
 const checked=[];
 for(const [id,m] of [...jobs].sort((a,b)=>b[1].priority-a[1].priority).slice(0,6)){
  const base="/api/v1/jobs/"+id;
  const identity=x=>x?.job_id===id&&x.project_id===scope.project_id&&x.connection_id===scope.connection_id&&x.read_only===true&&x.response_truncated!==true;
  const j=await unavailable("job_details",id,()=>read(base));if(!j)continue;
  check(identity(j)&&j.job?.id===id&&j.job.workflowId===m.workflow,"identity_mismatch");
  const x=await unavailable("web_artifacts",id,()=>read(base+"/artifacts",{download_info:"descriptor-v1"}));if(!x)continue;
  check(identity(x)&&Array.isArray(x.artifacts)&&x.artifacts.length<=1000&&x.artifact_transfer?.format==="descriptor-v1"&&x.artifact_transfer?.raw_binary_in_mcp===false&&Array.isArray(x.artifact_transfer.candidates),"identity_mismatch");
  report.job_catalogs_read++;report.artifact_rows_observed+=x.artifacts.length;
  for(const a of x.artifact_transfer.candidates){
   const path=a.artifact_path,ext=typeof path==="string"?path.match(/\.(apk|zip|tar\.gz|tgz|tar|7z|aab)$/i)?.[1]?.toLowerCase():undefined;
   if(!ext||path.length>512||path.split("/").some(y=>!y||y==="."||y==="..")||/\\|[\u0000-\u001f\u007f]|(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(path))continue;
   check(a.execution===null||int(a.execution,0,10000),"identity_mismatch");
   check(a.size_bytes===null||int(a.size_bytes,0,3000000000),"identity_mismatch");
   const matching=x.artifacts.filter(y=>y.path===path&&(y.execution??null)===a.execution&&(y.size??null)===a.size_bytes);
   check(matching.length===1,"identity_mismatch");
   checked.push({id,m,path,a,ext});
  }
 }
 checked.sort((x,y)=>(y.a.size_bytes??-1)-(x.a.size_bytes??-1));
 report.candidate_count=checked.length;
 report.candidates=checked.slice(0,8).map(({id,m,path,a,ext})=>({job_sha256:hashId(id),workflow_sha256:hashId(m.workflow),run_sha256:hashId(m.run),path_sha256:hashText(path),extension:ext,size_bytes:a.size_bytes,execution:a.execution}));
 if(checked.length){
  const {id,m,path,a}=checked[0],x=await unavailable("mcp_artifacts",id,()=>rpc("list_job_artifacts",{...scope,job_id:id,download_info:"descriptor-v1"}));
  if(x){
  check(x?.job_id===id&&x.project_id===scope.project_id&&x.connection_id===scope.connection_id&&x.read_only===true&&x.response_truncated!==true&&x.artifact_transfer?.format==="descriptor-v1"&&x.artifact_transfer.raw_binary_in_mcp===false&&Array.isArray(x.artifact_transfer.candidates),"identity_mismatch");
  check(x.artifact_transfer.candidates.filter(y=>y.artifact_path===path&&y.execution===a.execution&&y.size_bytes===a.size_bytes).length===1,"identity_mismatch");
  report.selected_descriptor_web_mcp_match=true;
  }
 }
 report.bounded_scan_complete=report.failures.length===0&&report.job_catalogs_read>0;
 progress.step="complete";return report;
}
const LARGE=Object.freeze({
 recipe:"197e78cfc4131ab8e626cda01a8df4f2e1876dbcbe6c3bcc64186780007eb35c",
 workflow:"9a1fdf54a98da9fb750ec7597fb4a15ae44646eef7b1cbe67671fd5c4610d729",
 job:"4d2577f0de036f7f78ce2e9edb9f62d67c61d81ff06852266f6a2e0d62a6872c",
 start:"2026-12-03T22:44:00Z",end:"2026-12-03T23:00:00Z",step:104,execution:0
});
async function verifyLargeLog({read,rpc,scope,list,pin=LARGE,minUnits=4000000,progress={}}){
 const mark=(step)=>{progress.step=step;};mark("resolve_run");
 const int=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
 const candidates=list.runs.filter(r=>UUID.test(r?.id||"")&&
 ((typeof r.commitSha==="string"&&/^[a-f0-9]{40}$/i.test(r.commitSha)&&hashId(r.commitSha)===pin.recipe)||
 (Date.parse(r.createdAt)>=Date.parse(pin.start)&&Date.parse(r.createdAt)<=Date.parse(pin.end))));
 check(candidates.length>0&&candidates.length<=5,"no_evidence");
 const matches=[];
 for(const r of candidates){
  mark("run_details");const d=await read("/api/v1/runs/"+r.id);check(d?.run?.id===r.id&&Array.isArray(d.workflows)&&d.response_truncated!==true,"identity_mismatch");
  for(const w of d.workflows)for(const j of Array.isArray(w.jobs)?w.jobs:[])
   if(UUID.test(j?.id||"")&&hashId(j.id)===pin.job&&(!w.workflow?.id||hashId(w.workflow.id)===pin.workflow))matches.push({id:j.id,run:r.id});
 }
 check(matches.length===1,"no_evidence");
 const m=matches[0],job_id=m.id,base="/api/v1/jobs/"+job_id;
 const identity=x=>x?.job_id===job_id&&x.project_id===scope.project_id&&x.connection_id===scope.connection_id&&x.read_only===true&&x.response_truncated!==true;
 mark("job_details");const d=await read(base);
 check(identity(d)&&d.job?.id===job_id&&UUID.test(d.job.workflowId||"")&&hashId(d.job.workflowId)===pin.workflow&&d.job.steps?.some(s=>s.execution===pin.execution&&s.actions?.some(a=>a.stepNumber===pin.step)),"identity_mismatch");
 const args={step_num:pin.step,execution:pin.execution,stream:"stdout",max_chars:6000,view:"scan",log_version:2};
 const validate=(v,view)=>{
  check(identity(v)&&v.step_num===pin.step&&v.execution===pin.execution&&v.stream==="stdout"&&v.log_view_version===2&&v.view===view&&v.coordinate_space==="normalized_redacted_utf16"&&v.source_byte_cap===26214400&&v.coverage==="provider_response_eof"&&v.source_truncated===false&&v.provider_full_log_verified===false&&v.stateless_refetch===true&&KEY.test(v.snapshot||"")&&int(v.observed_utf16_units,minUnits,33554432)&&int(v.observed_lines,1,v.observed_utf16_units)&&int(v.source_bytes_read,1,26214400)&&typeof v.output==="string"&&v.output.length<=6000,"identity_mismatch");
  const b=v.network_budget;check(b&&int(b.requests_used,1,40)&&int(b.buffered_bytes,0,28311552)&&b.limit_reached===false,"identity_mismatch");
  return v;
 };
 const measured=async fn=>{const t=performance.now(),v=await fn();return {v,ms:Math.round(performance.now()-t)};};
 mark("web_scan_v2");let w;
 try{w=await measured(()=>read(base+"/logs",args));}
 catch(e){
  // One bounded v1 control only after a non-provider 503 in the exact v2 scan.
  // Preserve the original failure; never report a fallback as v2 success.
  if(e?.message==="http_503"&&e?.category==="session_unavailable"){
   progress.v2_failure=errorProjection(e);
   try{const {log_version,...legacy}=args;const c=await measured(()=>read(base+"/logs",legacy));
    const v=c.v;check(identity(v)&&v.log_view_version===1&&v.step_num===pin.step&&v.execution===pin.execution&&v.stream==="stdout"&&v.coverage==="provider_response_eof"&&v.source_truncated===false&&int(v.observed_utf16_units,minUnits,8388608),"identity_mismatch");
    progress.v1_control={passed:true,elapsed_ms:c.ms,observed_units:v.observed_utf16_units,observed_lines:v.observed_lines};
   }catch(other){progress.v1_control={passed:false,...errorProjection(other)};}
  }
  throw e;
 }
 validate(w.v,"scan");progress.web_scan_v2_passed=true;
 mark("mcp_scan_v2");const mc=await measured(()=>rpc("get_job_logs",{...scope,job_id,...args}));
 validate(mc.v,"scan");
 const a=w.v,b=mc.v;
 check(a.snapshot===b.snapshot&&a.output===b.output&&a.observed_utf16_units===b.observed_utf16_units&&a.observed_lines===b.observed_lines&&a.source_bytes_read===b.source_bytes_read&&a.observed_end_reached===true&&b.observed_end_reached===true&&a.counts_are_matching_lines_not_confirmed_failures===true&&b.counts_are_matching_lines_not_confirmed_failures===true,"identity_mismatch");
 const counts=v=>Object.fromEntries(["timeout","error","warning"].filter(k=>v.diagnostic_matches?.[k]).map(k=>{const x=v.diagnostic_matches[k];check(int(x.count,1,v.observed_lines)&&int(x.first_line,1,v.observed_lines)&&int(x.last_line,x.first_line,v.observed_lines),"identity_mismatch");return [k,{count:x.count,first_line:x.first_line,last_line:x.last_line}];}));
 const diagnostic=counts(a);check(JSON.stringify(diagnostic)===JSON.stringify(counts(b))&&diagnostic.timeout,"identity_mismatch");
 // Read only a small already-observed tail segment to verify scoped snapshot continuation.
 const rangeArgs={...args,view:"range",snapshot:a.snapshot,offset:a.tail_offset,max_chars:6000};
 check(int(a.tail_offset,0,a.observed_utf16_units)&&a.output.length===a.observed_utf16_units-a.tail_offset,"identity_mismatch");
 progress.mcp_scan_v2_passed=true;mark("web_range_v2");const range=await measured(()=>read(base+"/logs",rangeArgs));const r=validate(range.v,"range");
 check(r.snapshot===a.snapshot&&r.offset===a.tail_offset&&r.end_offset===a.observed_utf16_units&&r.output===a.output&&r.next_offset===null&&r.observed_end_reached===true,"identity_mismatch");
 const project=(x)=>({elapsed_ms:x.ms,returned_chars:x.v.output.length,response_json_bytes:Buffer.byteLength(JSON.stringify(x.v)),source_bytes_read:x.v.source_bytes_read,upstream_requests:x.v.network_budget.requests_used,accounted_bytes:x.v.network_budget.buffered_bytes});
 mark("complete");return {scope:"historical_exact_log_v2",job_sha256:pin.job,workflow_sha256:pin.workflow,step:pin.step,execution:pin.execution,stream:"stdout",observed_units:a.observed_utf16_units,observed_lines:a.observed_lines,coverage:a.coverage,provider_full_log_verified:false,source_truncated:false,web_mcp_snapshot_and_tail_match:true,range_match:true,diagnostics:diagnostic,web:project(w),mcp:project(mc),range:project(range),cloud_cpu_ms:null,isolate_peak_memory_bytes:null};
}
const CENTRAL=Object.freeze({
 recipe:"14fcd57bbfcd26aa34bdabdb2b15c00d6a16ffa4186d7b9fbe52855dbb4f8cae",
 workflow:"75fa2ae06d5c1847d64235ebd2dbb24adea8b81277c851644e60708bc7bb54cb",
 job:"9aebb99a21c6804c3651c4521eba7697642bda44cbdfe97451a0c210265577eb",
 summary:"a424bef0b4b90d253bc67e954f6250c53d6a63493f685d61dab16da8bc98acbc",
 start:"2026-12-06T15:47:23Z",end:"2026-12-06T15:54:00Z"
});
const hashText=v=>createHash("sha256").update(v).digest("hex");
const rpcBody=(name,args)=>({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}});
async function verifyCurrentReceipt({read,rpc,scope,list,pin=CENTRAL}){
 const success=v=>["success","succeeded"].includes(v);
 const candidates=list.runs.filter(r=>UUID.test(r?.id||"")&&
 ((typeof r.commitSha==="string"&&/^[a-f0-9]{40}$/i.test(r.commitSha)&&hashId(r.commitSha)===pin.recipe)||
 (Date.parse(r.createdAt)>=Date.parse(pin.start)&&Date.parse(r.createdAt)<=Date.parse(pin.end)&&(r.branch===undefined||r.branch==="main"))));
 check(candidates.length>0&&candidates.length<=5,"no_evidence");
 const matches=[];
 const matchedJobs=d=>{const out=[];for(const w of Array.isArray(d?.workflows)?d.workflows:[])if(UUID.test(w?.workflow?.id||"")&&hashId(w.workflow.id)===pin.workflow)for(const j of Array.isArray(w.jobs)?w.jobs:[])if(UUID.test(j?.id||"")&&hashId(j.id)===pin.job)out.push({workflow:w.workflow.id,id:j.id});return out;};
 for(const r of candidates){
  const d=await read("/api/v1/runs/"+r.id);check(d?.run?.id===r.id&&d.response_truncated!==true,"identity_mismatch");
  for(const j of matchedJobs(d))matches.push({...j,run:r.id,recipe_verified:[r.commitSha,d.run.commitSha].some(v=>typeof v==="string"&&/^[a-f0-9]{40}$/i.test(v)&&hashId(v)===pin.recipe)});
 }
 check(matches.length===1,"identity_mismatch");
 const m=matches[0],job_id=m.id,base="/api/v1/jobs/"+job_id;
 const md=await rpc("get_run_details",{...scope,run_id:m.run});
 const mj=matchedJobs(md);check(md?.run?.id===m.run&&md.response_truncated!==true&&mj.length===1&&mj[0].id===job_id&&mj[0].workflow===m.workflow,"identity_mismatch");
 const identity=x=>x?.job_id===job_id&&x.project_id===scope.project_id&&x.connection_id===scope.connection_id&&x.read_only===true&&x.response_truncated!==true;
 const [w,j]=await Promise.all([read(base),rpc("get_job_details",{...scope,job_id})]);
 check([w,j].every(x=>identity(x)&&x.job?.id===job_id&&x.job.workflowId===m.workflow&&success(x.job.status)),"identity_mismatch");
 const [wl,ml]=await Promise.all([read(base+"/artifacts"),rpc("list_job_artifacts",{...scope,job_id})]);
 const choose=x=>{check(identity(x)&&Array.isArray(x.artifacts),"identity_mismatch");
  const hits=x.artifacts.filter(a=>typeof a.path==="string"&&/^(?:[0-9]+\/)?cibridge-acceptance-report\/summary\.json$/.test(a.path));
  check(hits.length===1&&!hits[0].url&&!hits[0].download_url,"identity_mismatch");return hits[0];};
 const a=choose(wl),b=choose(ml);check(a.path===b.path&&a.execution===b.execution&&(a.execution===undefined||a.execution===null||Number.isSafeInteger(a.execution)&&a.execution>=0&&a.execution<=10000),"identity_mismatch");
 const params={artifact_path:a.path,max_chars:16000,...(Number.isSafeInteger(a.execution)?{execution:a.execution}:{})};
 const [wa,ma]=await Promise.all([read(base+"/artifact",params),rpc("get_job_artifact",{...scope,job_id,...params})]);
 check([wa,ma].every(x=>identity(x)&&x.artifact_path===a.path&&(params.execution===undefined||x.execution===params.execution)&&x.truncated===false&&typeof x.content==="string"&&x.content.length>0&&x.content.length<=16000),"identity_mismatch");
 check(wa.content===ma.content&&hashText(wa.content)===pin.summary,"identity_mismatch");
 return {job_status:"success",run_sha256:hashId(m.run),workflow_sha256:pin.workflow,job_sha256:pin.job,provider_catalog_recipe_verified:m.recipe_verified,web_mcp_identical:true,prior_verified_web_digest_match:true,summary_sha256:pin.summary,summary_chars:wa.content.length,artifact_reads:2};
}
const check=(x,code)=>{if(!x)throw Error(code);};
const safeCode=e=>/^(?:http_[1-5]\d\d|wrong_runtime|missing_pat|invalid_request|invalid_response|response_limit|scope_mismatch|session_invalid|secret_leak|identity_mismatch|no_evidence|cleanup_failed|network_failure|cli_execution_failed|cli_cleanup_failed|catalog_partial|binary_stream_interrupted|binary_cancel_timeout|binary_body_unavailable|binary_length_mismatch|binary_digest_mismatch)$/.test(e?.message)?e.message:"probe_failed";
const hashId=v=>createHash("sha256").update(v.toLowerCase()).digest("hex");
const status=v=>["failed","success","succeeded","started","running","queued","canceled","cancelled","ended","not_run","blocked","on_hold","error"].includes(v)?v:"unknown";
const signatures=[
 ["timeout",/context deadline exceeded|timed out|No output has been received/i],
 ["disk",/No space left on device|DISK_SPACE_INSUFFICIENT/i],
 ["memory",/out of memory|oom-kill|killed signal terminated program/i],
 ["network",/Temporary failure resolving|Could not resolve host|Connection refused/i],
 ["permission",/Permission denied|Operation not permitted/i],
 ["integrity",/(?:hash|digest|checksum|sha256)[^\n]*mismatch|LOCK_MISMATCH/i],
 ["link",/undefined reference|undefined symbol|cannot find -l/i],
 ["include",/fatal error:.*(?:file not found|No such file)|cannot find package/i],
 ["gradle",/BUILD FAILED|FAILURE: Build failed|Could not resolve all files/i],
 ["compile",/fatal error:|ninja: build stopped|make(?:\[\d+\])?: \*\*\*/i]
];
function hypotheses(value){return signatures.filter(([,re])=>re.test(value)).map(([k])=>k);}
function logProjection(x){
 const result={chars:x.output.length,truncated:x.truncated===true,coverage:["provider_response_eof","bounded_provider_prefix"].includes(x.coverage)?x.coverage:"unverified",provider_full_log_verified:false,signatures:hypotheses(x.output),signature_scope:"returned_output_only"};
 // Copy only fixed fields; arbitrary excerpts, identifiers and error strings never leave the runner.
 const int=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
 if(int(x.observed_utf16_units,x.output.length,32*1024*1024)&&int(x.observed_lines,0,x.observed_utf16_units)){
  result.observed_chars=x.observed_utf16_units;result.observed_lines=x.observed_lines;
  if(x.diagnostic_matches&&typeof x.diagnostic_matches==="object"&&!Array.isArray(x.diagnostic_matches)){
   const out={};
   for(const kind of ["timeout","error","warning"]){
    const m=x.diagnostic_matches[kind];
    if(m&&int(m.count,1,x.observed_lines)&&int(m.first_line,1,x.observed_lines)&&int(m.last_line,m.first_line,x.observed_lines)&&m.count<=m.last_line-m.first_line+1){
     out[kind]={matching_lines:m.count,first_line:m.first_line,last_line:m.last_line};
     if(typeof m.last_excerpt==="string"&&m.last_excerpt.length<=320){result.signatures=[...new Set([...result.signatures,...hypotheses(m.last_excerpt)])].sort();result.signature_scope="returned_output_and_scan_excerpt";}
    }
   }
   if(Object.keys(out).length)result.scan_matches=out;
  }
 }
 return result;
}
function artifactProjection(type,x){
 const r={type,chars:x.content.length,truncated:x.truncated===true,signatures:hypotheses(x.content)};
 if(!r.truncated&&type==="exit-code.txt"&&/^\d{1,3}$/.test(x.content.trim())&&Number(x.content.trim())<=255)r.exit_code=Number(x.content.trim());
 if(!r.truncated&&type==="phase.txt"&&["image","transfer","prepare","native","package","complete"].includes(x.content.trim()))r.phase=x.content.trim();
 if(!r.truncated&&type==="diagnostics.json"){try{const d=JSON.parse(x.content);if(Number.isInteger(d.returncode)&&Math.abs(d.returncode)<=255)r.exit_code=d.returncode;}catch{}}
 return r;
}

// Current existing terminal Clockwork cache11 job: independently observed through
// the legacy read-only bridge. No new provider build, arbitrary job or path.
const DIRECT_LOG=Object.freeze({
 recipe:"b2067b200eb3edeb9ec87e014dc95c382ef0abe0773c385f8f8a70f6e39b8ae3",
 workflow:"0e49a29e104560afbe8e97e0446a3b05d51c6c4b1e2d04cb1112b77ef46c6b56",
 job:"84388ae0fbbbdd253d9a1529b1ee64c32e4f8b40919d2ab29a8ed1dec30b74e2",
 start:"2026-12-06T12:23:00Z",end:"2026-12-06T12:26:00Z",step:103,execution:0
});
const LOG_CLIENT_BLOB="f222403c033e351a66a422fcf80079e783d8db0f";
const P3_LOG_ID="p3-current-hosted-core-log-20261206-02";
// One current protected smoke grant; earlier requests remain test fixtures.
const DEADLINE_SOURCE="ca177a7364f77eb0977f0ebf5e22650b4ee77c87";
const DEADLINE_ID="p2-deadline-current-web-mcp-log-20261207-01";
const DEADLINE_BINARY_ID="p2-deadline-binary-rest-census-20261207-02";
const DEADLINE_BINARY_VERSION="8d804737-4842-4383-be2c-602327d5ccbf";
const FINAL_NATIVE_ID="p3-final-native-only-20261207-01";
function runHostedLogCLI(config,token){
 const dir=mkdtempSync(join(tmpdir(),"cibridge-hosted-log-"));
 try{
  const script=resolve("plugins/znect-ci-bridge/scripts/observed-log-client.mjs");
  const source=readFileSync(script),blob=createHash("sha1").update("blob "+source.length+"\0").update(source).digest("hex");
  check(blob===LOG_CLIENT_BLOB,"identity_mismatch");
  const input=join(dir,"input.json"),output=join(dir,"output.txt");
  writeFileSync(input,JSON.stringify(config),{flag:"wx",mode:0o600});
  let code=0,stdout="",stderr="";
  try{stdout=execFileSync(process.execPath,[script,input,output],{cwd:dir,env:{PATH:process.env.PATH??"",HOME:dir,ZNECT_WEB_TOKEN:token},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:100000,maxBuffer:16384});}
  catch(e){code=e.status;stdout=String(e.stdout??"");stderr=String(e.stderr??"");}
  check((code===0||code===1)&&!stdout.includes(token)&&!stderr.includes(token)&&(code===0?stderr==="":stdout===""),"cli_execution_failed");
  let meta;try{meta=JSON.parse(code===0?stdout:stderr);}catch{throw Error("cli_execution_failed");}
  check(JSON.stringify(readdirSync(dir).sort())===JSON.stringify(code===0?["input.json","output.txt"]:["input.json"]),"cli_cleanup_failed");
  if(code===0){const st=statSync(output);check(st.isFile()&&(st.mode&0o777)===0o600&&st.size<=120000,"cli_cleanup_failed");return {code,meta,output:readFileSync(output)};}
  return {code,meta,output:null};
 }finally{rmSync(dir,{recursive:true,force:true});}
}
async function verifyHostedDirectLog({read,scope,list,web,mcp,pin=DIRECT_LOG,runner=runHostedLogCLI,minUnits=10001,progress={}}){
 const mark=x=>{progress.step=x;};
 mark("resolve_run");
 const candidates=list.runs.filter(r=>UUID.test(r?.id||"")&&((typeof r.commitSha==="string"&&/^[a-f0-9]{40}$/i.test(r.commitSha)&&hashId(r.commitSha)===pin.recipe)||(Date.parse(r.createdAt)>=Date.parse(pin.start)&&Date.parse(r.createdAt)<=Date.parse(pin.end))));
 check(candidates.length>0&&candidates.length<=5,"no_evidence");
 const matches=[];
 for(const r of candidates){
  const d=await read("/api/v1/runs/"+r.id);check(d?.run?.id===r.id&&Array.isArray(d.workflows)&&d.response_truncated!==true,"identity_mismatch");
  for(const w of d.workflows)for(const j of w.jobs||[])if(UUID.test(j?.id||"")&&hashId(j.id)===pin.job&&(!w.workflow?.id||hashId(w.workflow.id)===pin.workflow))matches.push(j.id);
 }
 check(matches.length===1,"no_evidence");
 const job=matches[0],base="/api/v1/jobs/"+job;
 const identity=x=>x?.job_id===job&&x.project_id===scope.project_id&&x.connection_id===scope.connection_id&&x.read_only===true&&x.response_truncated!==true;
 mark("job_details");const d=await read(base);
 check(identity(d)&&d.job?.id===job&&UUID.test(d.job.workflowId||"")&&hashId(d.job.workflowId)===pin.workflow&&d.job.steps?.some(s=>s.execution===pin.execution&&s.actions?.some(a=>a.stepNumber===pin.step)),"identity_mismatch");
 const args={step_num:pin.step,execution:pin.execution,stream:"stdout",max_chars:30000,view:"range",log_version:2,offset:0};
 mark("reference");const ref=await read(base+"/logs",args);
 check(identity(ref)&&ref.step_num===pin.step&&ref.execution===pin.execution&&ref.stream==="stdout"&&ref.log_view_version===2&&ref.view==="range"&&ref.coverage==="provider_response_eof"&&ref.provider_full_log_verified===false&&ref.source_truncated===false&&ref.observed_end_reached===true&&ref.next_offset===null&&ref.offset===0&&typeof ref.output==="string"&&ref.output.length===ref.observed_utf16_units&&ref.end_offset===ref.observed_utf16_units&&ref.observed_utf16_units>=minUnits&&ref.observed_utf16_units<=30000&&KEY.test(ref.snapshot||""),"identity_mismatch");
 progress.reference_units=ref.observed_utf16_units;
 const config={origin:ORIGIN,scope:{provider:"circleci",projectId:scope.project_id,connectionId:scope.connection_id,jobId:job,step:pin.step,execution:pin.execution,stream:"stdout"},maxChars:10000,maxPages:3,maxSourceBytes:128*1024*1024,deadlineMs:90000};
 mark("direct_cli");const start=performance.now(),r=runner(config,web),elapsed=Math.round(performance.now()-start);
 if(r.code!==0){const allowed=["access_denied","rate_limited","bridge_response_unavailable","network_or_tls_failure","client_budget_exhausted","invalid_view","snapshot_changed","scope_mismatch","invalid_coordinates","invalid_continuation","snapshot_integrity_failed","cancelled_or_deadline","invalid_response_type","invalid_response_json","response_limit"];progress.cli_error=allowed.includes(r.meta?.error)?r.meta.error:"other";throw Error("cli_execution_failed");}
 const bytes=Buffer.from(ref.output,"utf8"),meta=r.meta;
 check(Buffer.isBuffer(r.output)&&r.output.equals(bytes)&&meta.format==="cibridge-observed-log-v2"&&meta.pages>=2&&meta.pages<=3&&meta.snapshot===ref.snapshot&&meta.observed_utf16_units===ref.observed_utf16_units&&meta.observed_lines===ref.observed_lines&&meta.coverage==="provider_response_eof"&&meta.complete_observed_view===true&&meta.provider_full_log_verified===false,"identity_mismatch");
 mark("wrong_mode_cli");const deny=runner(config,mcp);check(deny.code===1&&deny.meta?.error==="access_denied"&&deny.output===null,"identity_mismatch");
 mark("complete");return {scope:"current_hosted_exact_log",client_blob:LOG_CLIENT_BLOB,job_sha256:pin.job,workflow_sha256:pin.workflow,step:pin.step,execution:pin.execution,observed_units:meta.observed_utf16_units,observed_lines:meta.observed_lines,pages:meta.pages,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex"),snapshot_verified:true,reference_bytes_match:true,provider_full_log_verified:false,private_file_and_cleanup_verified:true,wrong_mode_no_publication:true,source_bytes_read_sum:meta.source_bytes_read_sum,elapsed_ms:elapsed};
}


const BINARY_FAILURE_PINS=Object.freeze([
 {job:"87e3323846f0d33ac06d4214f8f9e1684d15685fe7a8af5ecf7586e7b839e5f7",operation:"artifacts"}
]);
async function diagnoseBinaryFailures({read,scope,list,pins=BINARY_FAILURE_PINS}){
 const result={scope:"exact_previously_failed_jobs",run_details_read:0,results:[],bytes_downloaded:0,complete:false};
 const found=new Map(), terminal=r=>["success","succeeded","failed"].includes(r?.status);
 const rows=list.runs.filter(r=>UUID.test(r?.id||"")&&terminal(r)).sort((a,b)=>Number(["success","succeeded"].includes(b.status))-Number(["success","succeeded"].includes(a.status))).slice(0,6);
 for(const r of rows){
  const d=await read("/api/v1/runs/"+r.id);result.run_details_read++;
  check(d?.run?.id===r.id&&Array.isArray(d.workflows)&&d.response_truncated!==true,"identity_mismatch");
  for(const w of d.workflows)for(const j of w.jobs||[])if(UUID.test(j?.id||"")&&UUID.test(w?.workflow?.id||"")&&pins.some(p=>p.job===hashId(j.id))){
   check(!found.has(hashId(j.id)),"identity_mismatch");found.set(hashId(j.id),{job:j.id,workflow:w.workflow.id});
  }
  if(found.size===pins.length)break;
 }
 for(const p of pins){
  const x=found.get(p.job),row={job_sha256:p.job,operation:p.operation,found:!!x};result.results.push(row);if(!x)continue;
  const base="/api/v1/jobs/"+x.job;
  const id=v=>v?.job_id===x.job&&v.project_id===scope.project_id&&v.connection_id===scope.connection_id&&v.read_only===true&&v.response_truncated!==true;
  try{
   const v=await read(base+(p.operation==="artifacts"?"/artifacts":""),p.operation==="artifacts"?{download_info:"descriptor-v1"}:{});
   check(id(v)&&(p.operation==="artifacts"?Array.isArray(v.artifacts)&&v.artifact_transfer?.format==="descriptor-v1":v.job?.id===x.job&&v.job?.workflowId===x.workflow),"identity_mismatch");
   row.status="recovered";if(p.operation==="artifacts")row.artifact_rows=v.artifacts.length;
  }catch(e){if(!["http_502","http_503","http_404"].includes(safeCode(e)))throw e;row.status="unavailable";row.failure=errorProjection(e);}
 }
 result.complete=result.results.every(x=>x.found&&["recovered","unavailable"].includes(x.status));return result;
}

// Independent provider v2 oracle: exact project/job/workflow, bounded JSON, no artifact bytes.
// Read-only corroboration, restricted to the already matched job and workflow.
// Only fixed classifications leave this function; never expose tokens or IDs.
async function compareCentralProviderRevision({pat,run,workflow,job,recipe,observed,fetcher=fetch}){
 check(UUID.test(run)&&UUID.test(workflow)&&UUID.test(job)&&/^[a-f0-9]{40}$/.test(recipe),"identity_mismatch");
 const stop=AbortSignal.timeout(45000);let calls=0,total=0;
 const get=async path=>{
  check(++calls<=5,"response_limit");let r;try{r=await fetcher("https://circleci.com/api/v2/"+path,{method:"GET",headers:{"Circle-Token":pat,Accept:"application/json"},redirect:"error",cache:"no-store",credentials:"omit",signal:stop});}catch{throw Error("network_failure");}
  if(r.status!==200)throw await httpFailure(r);
  const chunks=[];let n=0;for await(const c of r.body){n+=c.length;total+=c.length;check(n<=1000000&&total<=3000000,"response_limit");chunks.push(c);}
  try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("invalid_response");}
 };
 const p=await get("project/"+PROVIDER_SLUG);check(UUID.test(p.id||"")&&providerSlug(p.slug),"identity_mismatch");
 const j=await get("jobs/"+job);check(j.id===job&&j.project_id===p.id&&Number.isSafeInteger(j.job_number)&&j.job_number>0,"identity_mismatch");
 const w=await get("workflow/"+workflow);check(w.id===workflow&&providerSlug(w.project_slug)&&w.status==="success"&&UUID.test(w.pipeline_id||"")&&w.name==="cibridge-one-shot","identity_mismatch");
 const jobs=await get("workflow/"+workflow+"/job");check(Array.isArray(jobs.items)&&jobs.items.length<=100&&jobs.next_page_token===null,"identity_mismatch");
 const matches=jobs.items.filter(x=>x.id===job&&x.job_number===j.job_number&&x.name==="cibridge-isolated-acceptance"&&x.status==="success"&&providerSlug(x.project_slug));
 check(matches.length===1,"identity_mismatch");
 const pipeline=await get("pipeline/"+w.pipeline_id);check(pipeline.id===w.pipeline_id&&providerSlug(pipeline.project_slug),"identity_mismatch");
 const revision=pipeline.vcs?.revision;
 return {workflow_job_verified:true,pipeline_matches_run:pipeline.id===run,revision_present:typeof revision==="string"&&revision.length>0,revision_exact:revision===recipe,revision_full_sha:typeof revision==="string"&&/^[a-f0-9]{40}$/i.test(revision),matches_bridge_fields:typeof revision==="string"&&observed.every(v=>v===revision),branch_main:pipeline.vcs?.branch==="main",provider_requests:calls,artifact_reads:0};
}

async function compareProviderCatalog({pat,job,workflow,observed,fetcher=fetch,progress={}}){
 check(UUID.test(job)&&UUID.test(workflow)&&Array.isArray(observed)&&observed.length<=1000,"identity_mismatch");
 const deadline=AbortSignal.timeout(90000);let calls=0,totalBytes=0;
 const get=async path=>{
  check(++calls<=11,"response_limit");let r;
  try{r=await fetcher("https://circleci.com/api/v2/"+path,{method:"GET",headers:{"Circle-Token":pat,Accept:"application/json"},redirect:"error",cache:"no-store",credentials:"omit",signal:deadline});}catch{throw Error("network_failure");}
  if(r.status!==200)throw await httpFailure(r);
  let n=0;const chunks=[];for await(const c of r.body){n+=c.length;totalBytes+=c.length;check(n<=1000000&&totalBytes<=8*1024*1024,"response_limit");chunks.push(c);}
  try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("invalid_response");}
 };
 progress.step="provider_project";const p=await get("project/"+PROVIDER_SLUG);check(UUID.test(p.id||"")&&providerSlug(p.slug),"identity_mismatch");
 progress.step="provider_job";const j=await get("jobs/"+job);check(j.id===job&&j.project_id===p.id&&Number.isSafeInteger(j.job_number)&&j.job_number>0,"identity_mismatch");
 const d=await get("project/"+PROVIDER_SLUG+"/job/"+j.job_number);check(d.number===j.job_number&&providerSlug(d.project?.slug)&&d.latest_workflow?.id===workflow,"identity_mismatch");
 const keys=new Set(),cursors=new Set();let cursor,ended=false,pages=0;const key=(path,execution)=>JSON.stringify([path,execution]);const report={provider_pages:0,provider_rows:0,provider_end_observed:false,provider_requests:0,bytes_downloaded:0};progress.provider=report;
 for(let i=0;i<8;i++){
  progress.step="provider_page_"+(i+1);
  const a=await get("project/"+PROVIDER_SLUG+"/"+j.job_number+"/artifacts"+(cursor?"?"+new URLSearchParams({"page-token":cursor}):""));pages++;
  check(Array.isArray(a.items)&&keys.size+a.items.length<=1000&&Object.hasOwn(a,"next_page_token"),"identity_mismatch");
  for(const x of a.items){check(typeof x?.path==="string"&&x.path.length>0&&x.path.length<=512&&Number.isSafeInteger(x.node_index)&&x.node_index>=0&&x.node_index<=10000&&artifactHost(x.url),"identity_mismatch");const k=key(x.path,x.node_index);check(!keys.has(k),"identity_mismatch");keys.add(k);}
  report.provider_pages=pages;report.provider_rows=keys.size;report.provider_requests=calls;
  if(a.next_page_token===null){ended=true;break;}
  check(typeof a.next_page_token==="string"&&a.next_page_token.length>0&&a.next_page_token.length<=4096&&!cursors.has(a.next_page_token)&&a.items.length>0,"identity_mismatch");cursor=a.next_page_token;cursors.add(cursor);
 }
 check(ended,"response_limit");report.provider_end_observed=true;
 const exact=new Set(),paths=new Set(),providerPaths=new Set([...keys].map(k=>JSON.parse(k)[0]));let missingExecution=0,duplicates=0,onlyObserved=0,onlyProvider=0;
 for(const row of observed){const path=row[1],execution=row[3];paths.add(path);if(execution===null){missingExecution++;continue;}const k=key(path,execution);if(exact.has(k))duplicates++;exact.add(k);}
 for(const k of exact)if(!keys.has(k))onlyObserved++;
 for(const k of keys)if(!exact.has(k))onlyProvider++;
 return {...report,bridge_rows:observed.length,bridge_missing_execution:missingExecution,bridge_duplicate_exact:duplicates,only_bridge_exact:onlyObserved,only_provider_exact:onlyProvider,path_set_matches:paths.size===providerPaths.size&&[...paths].every(k=>providerPaths.has(k)),exact_identity_set_matches:missingExecution===0&&duplicates===0&&onlyObserved===0&&onlyProvider===0,provider_json_bytes:totalBytes,download_authority:false};
}

function summarizeCatalogSizes(rows,descriptors,hashPath){
 const need=x=>{if(!x)throw Error("identity_mismatch");};
 const low=2000000000,cap=3000000000;
 const known=x=>Number.isSafeInteger(x)&&x>=0;
 const execution=x=>Number.isSafeInteger(x)&&x>=0&&x<=10000;
 const key=(path,e)=>JSON.stringify([path,e]);
 need(Array.isArray(rows)&&rows.length<=1000&&Array.isArray(descriptors)&&descriptors.length<=rows.length&&typeof hashPath==="function");
 const identities=new Map(),ids=new Set(),selected=new Set(),eligible=[];
 let knownRows=0,multi=0,above=0,max=null;
 for(const r of rows){
  need(Array.isArray(r)&&r.length===4&&typeof r[0]==="string"&&r[0].length>0&&!ids.has(r[0])&&typeof r[1]==="string"&&r[1].length>0&&(r[2]===null||known(r[2]))&&(r[3]===null||execution(r[3])));
  ids.add(r[0]);const k=key(r[1],r[3]),old=identities.get(k);identities.set(k,{count:(old?.count??0)+1,size:r[2]});
  if(r[2]!==null){knownRows++;max=max===null?r[2]:Math.max(max,r[2]);if(r[2]>=low)multi++;if(r[2]>cap)above++;}
 }
 for(const d of descriptors){
  need(Array.isArray(d)&&d.length===3&&typeof d[0]==="string"&&d[0].length>0&&(d[1]===null||execution(d[1]))&&(d[2]===null||known(d[2])));
  const k=key(d[0],d[1]),r=identities.get(k);
  need(!selected.has(k)&&r?.count===1&&r.size===d[2]&&(d[2]===null||d[2]<=cap));selected.add(k);
  if(d[1]!==null&&d[2]!==null&&d[2]>=low&&d[2]<=cap){
   const path_sha256=hashPath(d[0]);need(typeof path_sha256==="string"&&/^[a-f0-9]{64}$/.test(path_sha256));
   eligible.push({path_sha256,execution:d[1],size_bytes:d[2]});
  }
 }
 eligible.sort((a,b)=>b.size_bytes-a.size_bytes||a.path_sha256.localeCompare(b.path_sha256)||a.execution-b.execution);
 return {scope:"observed_known_sizes_only",rows:rows.length,known_size_rows:knownRows,unknown_size_rows:rows.length-knownRows,known_multi_gb_rows:multi,above_transfer_cap_rows:above,eligible_multi_gb_rows:eligible.length,max_known_size_bytes:max,candidates:eligible.slice(0,4),multi_gb_transfer_tested:false,artifact_bytes_downloaded:0,download_authority:false};
}

// Read-only exact known high-cardinality job, under the existing session and page bounds.
// Do not publish raw paths/IDs, grant a download, or reinterpret unknown provider coverage.
async function verifyCatalogV2({read,rpc,scope,list,pin=BINARY_FAILURE_PINS[0].job,progress={},minRows=101,maxPages=8,oracle,requireCorroborated=false,exactJob,metadataOnly=false}){
 check(!metadataOnly||(exactJob&&requireCorroborated&&!rpc&&!oracle),"invalid_request");
 const int=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
 const report={scope:metadataOnly?"exact_existing_job_size_census":"exact_previously_limited_artifact_catalog_v2",job_sha256:pin,run_details_read:0,pages:0,observed_rows:0,complete_observed_view:false,bytes_downloaded:0};
 progress.catalog=report;progress.step="resolve_exact_job";
 const rows=list.runs.filter(r=>UUID.test(r?.id||"")&&["success","succeeded","failed"].includes(r.status)).sort((a,b)=>Number(["success","succeeded"].includes(b.status))-Number(["success","succeeded"].includes(a.status))).slice(0,12);
 const matches=[];
 if(exactJob){
  check(UUID.test(exactJob.id)&&UUID.test(exactJob.workflow)&&hashId(exactJob.id)===pin,"identity_mismatch");
  matches.push(exactJob);report.discovery="exact_prior_provider_status";
 }
 for(const r of exactJob?[]:rows){
  const d=await read("/api/v1/runs/"+r.id);report.run_details_read++;
  check(d?.run?.id===r.id&&Array.isArray(d.workflows)&&d.response_truncated!==true,"identity_mismatch");
  for(const w of d.workflows)for(const j of w.jobs||[])if(UUID.test(j?.id||"")&&hashId(j.id)===pin&&UUID.test(w?.workflow?.id||""))matches.push({id:j.id,workflow:w.workflow.id});
  if(matches.length)break;
 }
 report.exact_job_found=matches.length===1;
 check(matches.length===1,"no_evidence");const m=matches[0],job_id=m.id,base="/api/v1/jobs/"+job_id;
 const identity=x=>x?.job_id===job_id&&x.project_id===scope.project_id&&x.connection_id===scope.connection_id&&x.read_only===true&&x.response_truncated!==true;
 progress.step="verify_job";const j=await read(base);
 check(identity(j)&&j.job?.id===job_id&&j.job.workflowId===m.workflow,"identity_mismatch");
 const seen=new Set(),observed=[],descriptors=[],args={catalog_version:2,catalog_limit:40,download_info:"descriptor-v1"};
 const validate=(x,offset)=>{
  check(identity(x)&&Array.isArray(x.artifacts)&&x.artifacts.length<=40,"identity_mismatch");
  const a=x.artifact_catalog,d=x.artifact_transfer;
  check(a?.format==="artifact-catalog-v2"&&KEY.test(a.snapshot||"")&&a.offset===offset&&a.page_limit===40&&a.end_offset===offset+x.artifacts.length&&int(a.observed_total,0,1000)&&int(a.source_observed_rows,a.observed_total,1000)&&a.excluded_rows===a.source_observed_rows-a.observed_total&&a.end_offset<=a.observed_total&&a.next_offset===(a.end_offset<a.observed_total?a.end_offset:null)&&a.provider_catalog_complete===false&&a.stateless_refetch===true&&a.selection_authority===false&&typeof a.provider_pagination_verified==="boolean"&&a.coverage===(a.provider_pagination_verified?"provider_pagination_end_observed":"provider_response_observed")&&d?.format==="descriptor-v1"&&d.raw_binary_in_mcp===false&&Array.isArray(d.candidates)&&d.candidates.length<=x.artifacts.length,"identity_mismatch");
  check(offset<=a.observed_total&&x.artifacts.length===Math.min(40,a.observed_total-offset)&&(a.next_offset===null||a.end_offset>offset),"identity_mismatch");
  for(const row of x.artifacts)check(typeof row.id==="string"&&row.id.length>0&&row.id.length<=1024&&typeof row.path==="string"&&row.path.length>0&&!Object.keys(row).some(k=>!["id","path","size","execution"].includes(k)),"identity_mismatch");
  for(const row of d.candidates)check(a.provider_pagination_verified&&x.artifacts.filter(y=>y.path===row.artifact_path&&(y.execution??null)===row.execution&&(y.size??null)===row.size_bytes).length===1,"identity_mismatch");
  return {a,rows:x.artifacts.map(y=>[y.id,y.path,y.size??null,y.execution??null]),candidates:d.candidates.map(y=>[y.artifact_path,y.execution,y.size_bytes])};
 };
 let offset=0,first;
 for(let page=0;page<maxPages;page++){
  progress.step="read_page_"+(page+1);
  const q={...args,catalog_offset:offset,...(first?{catalog_snapshot:first.snapshot}:{})};
  const w=validate(await read(base+"/artifacts",q),offset);
  if(!metadataOnly){const mc=validate(await rpc("list_job_artifacts",{...scope,job_id,...q}),offset);check(JSON.stringify(w)===JSON.stringify(mc),"identity_mismatch");}
  if(!first){first=w.a;report.source_observed_rows=first.source_observed_rows;report.safe_observed_total=first.observed_total;report.excluded_rows=first.excluded_rows;report.coverage=first.coverage;report.provider_pagination_verified=first.provider_pagination_verified;report.provider_catalog_complete=false;report.snapshot=first.snapshot;}
  else check(w.a.snapshot===first.snapshot&&w.a.observed_total===first.observed_total&&w.a.source_observed_rows===first.source_observed_rows&&w.a.coverage===first.coverage,"identity_mismatch");
  for(const row of w.rows){check(!seen.has(row[0]),"identity_mismatch");seen.add(row[0]);observed.push(row);}
  if(metadataOnly)descriptors.push(...w.candidates);
  report.pages++;report.observed_rows=seen.size;report.descriptors_observed=(report.descriptors_observed??0)+w.candidates.length;
  if(w.a.next_offset===null){report.complete_observed_view=seen.size===first.observed_total;break;}
  offset=w.a.next_offset;
 }
 report.web_mcp_pages_identical=metadataOnly?null:true;
 check(report.source_observed_rows>=minRows&&report.complete_observed_view,"no_evidence");
 if(requireCorroborated)check(report.provider_pagination_verified===true&&report.coverage==="provider_pagination_end_observed"&&(metadataOnly||report.descriptors_observed>0),"identity_mismatch");
 if(metadataOnly){report.size_census=summarizeCatalogSizes(observed,descriptors,hashText);report.wrong_snapshot_http=null;report.download_authority=false;progress.step="complete";return report;}
 progress.step="wrong_snapshot_denial";let rejected=false;try{await read(base+"/artifacts",{...args,catalog_offset:0,catalog_snapshot:first.snapshot==="0".repeat(64)?"1".repeat(64):"0".repeat(64)});}catch(e){if(safeCode(e)!=="http_409")throw e;rejected=true;}
 check(rejected,"identity_mismatch");report.wrong_snapshot_http=409;if(oracle){progress.step="provider_v2_oracle";report.provider_oracle=await oracle({job:job_id,workflow:m.workflow,observed,progress});if(requireCorroborated)check(report.provider_oracle.provider_end_observed===true&&report.provider_oracle.exact_identity_set_matches===true,"identity_mismatch");}progress.step="complete";return report;
}


const P2_SOURCE="673f29ede295bf2968da62858fdf4a50fd4b523d";
const P2_ID="p2-shared-repair-staging-web-mcp-20261206-01";
const P2_CORE=Object.freeze({job:"8b60001b-275a-47ed-81c7-c0ba0dec3aec",workflow:"fc448ac6-f1ea-4c80-a7e6-515a9f42f75e",summary:"f20ef8b06f3422b0130f01a7377794972416c778db81e81dafb5042c4dfc7b5d",stepName:"Verify bounded iCore request and execute isolated regression"});
const P3_LOG=Object.freeze({...P2_CORE,units:1240,snapshot:"b8e3f15a8389d398b144d215e55a28394f2d73be8262561dfdab8668ca8d8b4b"});
// Fixed completed job, independent prior artifact digest. No recent-list
// dependence or arbitrary path. Only hashes/counts leave the protected runner.
async function verifyP2Core({read,rpc,scope,pin=P2_CORE,progress={}}){
 const job_id=pin.job,base="/api/v1/jobs/"+job_id;
 const identity=x=>x?.job_id===job_id&&x.project_id===scope.project_id&&x.connection_id===scope.connection_id&&x.read_only===true&&x.response_truncated!==true;
 progress.step="job_identity";
 const w=await read(base),m=await rpc("get_job_details",{...scope,job_id});
 check([w,m].every(x=>identity(x)&&x.job?.id===job_id&&x.job.workflowId===pin.workflow&&["success","succeeded"].includes(x.job.status)),"identity_mismatch");
 progress.step="artifact_catalog";
 const choose=x=>{check(identity(x)&&Array.isArray(x.artifacts)&&x.artifacts.length<=1000,"identity_mismatch");const rows=x.artifacts.filter(a=>typeof a.path==="string"&&/^(?:[0-9]{1,6}\/)?icore-regression-report\/summary\.json$/.test(a.path));check(rows.length===1&&!rows[0].url&&!rows[0].download_url,"identity_mismatch");return rows[0];};
 const a=choose(await read(base+"/artifacts")),b=choose(await rpc("list_job_artifacts",{...scope,job_id}));
 check(a.path===b.path&&a.execution===b.execution&&(a.execution===undefined||a.execution===null||Number.isSafeInteger(a.execution)&&a.execution>=0&&a.execution<=10000),"identity_mismatch");
 progress.step="artifact_read";
 const params={artifact_path:a.path,max_chars:16000,...(Number.isSafeInteger(a.execution)?{execution:a.execution}:{})};
 const wa=await read(base+"/artifact",params),ma=await rpc("get_job_artifact",{...scope,job_id,...params});
 check([wa,ma].every(x=>identity(x)&&x.artifact_path===a.path&&(params.execution===undefined||x.execution===params.execution)&&x.truncated===false&&typeof x.content==="string"&&x.content.length>0&&x.content.length<=16000),"identity_mismatch");
 check(wa.content===ma.content&&hashText(wa.content)===pin.summary,"identity_mismatch");progress.artifact_verified=true;
 const select=x=>{const rows=(x.job.steps||[]).flatMap(s=>(s.actions||[]).filter(a=>a.name===pin.stepName&&a.isInsignificant!==true).map(a=>({step_num:a.stepNumber,execution:s.execution})));check(rows.length===1&&Number.isSafeInteger(rows[0].step_num)&&rows[0].step_num>=0&&rows[0].step_num<=100000&&Number.isSafeInteger(rows[0].execution)&&rows[0].execution>=0&&rows[0].execution<=10000,"no_evidence");return rows[0];};
 progress.step="log_identity";const step=select(w),other=select(m);
 check(step.step_num===other.step_num&&step.execution===other.execution,"identity_mismatch");
 const args={...step,stream:"stdout",max_chars:6000,view:"scan",log_version:2};
 const validate=x=>check(identity(x)&&x.step_num===step.step_num&&x.execution===step.execution&&x.stream==="stdout"&&x.log_view_version===2&&x.view==="scan"&&x.coordinate_space==="normalized_redacted_utf16"&&x.coverage==="provider_response_eof"&&x.source_truncated===false&&x.observed_end_reached===true&&x.provider_full_log_verified===false&&KEY.test(x.snapshot||"")&&typeof x.output==="string"&&x.output.length>0&&x.output.length<=6000&&Number.isSafeInteger(x.observed_utf16_units)&&x.observed_utf16_units>=x.output.length&&x.observed_utf16_units<=33554432&&x.network_budget?.limit_reached===false,"identity_mismatch");
 progress.step="web_log";const l=await read(base+"/logs",args);validate(l);
 progress.step="mcp_log";const r=await rpc("get_job_logs",{...scope,job_id,...args});validate(r);
 check(l.snapshot===r.snapshot&&l.output===r.output&&l.observed_utf16_units===r.observed_utf16_units&&l.observed_lines===r.observed_lines,"identity_mismatch");
 progress.step="complete";
 return {job_sha256:hashId(job_id),workflow_sha256:hashId(pin.workflow),summary_sha256:pin.summary,summary_chars:wa.content.length,artifact_reads:2,web_mcp_artifact_identical:true,prior_verified_web_digest_match:true,log_reads:2,web_mcp_log_identical:true,log_snapshot:l.snapshot,log_chars:l.output.length,observed_units:l.observed_utf16_units,coverage:l.coverage,provider_full_log_verified:false};
}

 // Exact previously corroborated Core job, no discovery by recent run list.
async function verifyP3CoreDirect({read,scope,web,mcp,pin=P3_LOG,runner=runHostedLogCLI,progress={}}){
 const base="/api/v1/jobs/"+pin.job;
 const identity=x=>x?.job_id===pin.job&&x.project_id===scope.project_id&&x.connection_id===scope.connection_id&&x.read_only===true&&x.response_truncated!==true;
 progress.step="job_identity";
 const d=await read(base);
 check(identity(d)&&d.job?.id===pin.job&&d.job.workflowId===pin.workflow&&["success","succeeded"].includes(d.job.status),"identity_mismatch");
 const steps=(d.job.steps||[]).flatMap(s=>(s.actions||[]).filter(a=>a.name===pin.stepName&&a.isInsignificant!==true).map(a=>({step_num:a.stepNumber,execution:s.execution})));
 check(steps.length===1&&Number.isSafeInteger(steps[0].step_num)&&steps[0].step_num>=0&&steps[0].step_num<=100000&&Number.isSafeInteger(steps[0].execution)&&steps[0].execution>=0&&steps[0].execution<=10000,"no_evidence");
 const step=steps[0],args={...step,stream:"stdout",max_chars:30000,view:"range",log_version:2,offset:0};
 progress.step="reference";
 const ref=await read(base+"/logs",args);
 check(identity(ref)&&ref.step_num===step.step_num&&ref.execution===step.execution&&ref.stream==="stdout"&&ref.log_view_version===2&&ref.view==="range"&&ref.coordinate_space==="normalized_redacted_utf16"&&ref.coverage==="provider_response_eof"&&ref.provider_full_log_verified===false&&ref.source_truncated===false&&ref.observed_end_reached===true&&ref.next_offset===null&&ref.offset===0&&typeof ref.output==="string"&&ref.output.length===pin.units&&ref.observed_utf16_units===pin.units&&ref.end_offset===pin.units&&ref.snapshot===pin.snapshot&&ref.network_budget?.limit_reached===false,"identity_mismatch");
 progress.reference_units=ref.observed_utf16_units;
 const config={origin:ORIGIN,scope:{provider:"circleci",projectId:scope.project_id,connectionId:scope.connection_id,jobId:pin.job,step:step.step_num,execution:step.execution,stream:"stdout"},maxChars:512,maxPages:3,maxSourceBytes:128*1024*1024,deadlineMs:90000};
 progress.step="direct_cli";const started=performance.now(),r=runner(config,web),elapsed=Math.round(performance.now()-started);
 if(r.code!==0){const allowed=["access_denied","rate_limited","bridge_response_unavailable","network_or_tls_failure","client_budget_exhausted","invalid_view","snapshot_changed","scope_mismatch","invalid_coordinates","invalid_continuation","snapshot_integrity_failed","cancelled_or_deadline","invalid_response_type","invalid_response_json","response_limit"];progress.cli_error=allowed.includes(r.meta?.error)?r.meta.error:"other";throw Error("cli_execution_failed");}
 const bytes=Buffer.from(ref.output,"utf8"),meta=r.meta;
 check(Buffer.isBuffer(r.output)&&r.output.equals(bytes)&&meta.format==="cibridge-observed-log-v2"&&meta.pages===3&&meta.snapshot===pin.snapshot&&meta.observed_utf16_units===pin.units&&meta.observed_lines===ref.observed_lines&&meta.coverage==="provider_response_eof"&&meta.complete_observed_view===true&&meta.provider_full_log_verified===false&&Number.isSafeInteger(meta.source_bytes_read_sum)&&meta.source_bytes_read_sum>=0&&meta.source_bytes_read_sum<=128*1024*1024,"identity_mismatch");
 progress.step="wrong_mode_cli";const deny=runner(config,mcp);check(deny.code===1&&deny.meta?.error==="access_denied"&&deny.output===null,"identity_mismatch");
 progress.step="complete";return {scope:"current_hosted_exact_core_observed_log",client_blob:LOG_CLIENT_BLOB,job_sha256:hashId(pin.job),workflow_sha256:hashId(pin.workflow),step:step.step_num,execution:step.execution,observed_units:meta.observed_utf16_units,observed_lines:meta.observed_lines,pages:meta.pages,bytes:bytes.length,sha256:hashText(ref.output),snapshot:meta.snapshot,prior_snapshot_match:true,reference_bytes_match:true,provider_full_log_verified:false,private_file_and_cleanup_verified:true,wrong_mode_no_publication:true,source_bytes_read_sum:meta.source_bytes_read_sum,elapsed_ms:elapsed};
}
async function p3LogSelfTest(){
 const scope={project_id:"fixture",connection_id:"fixture"},pin=P3_LOG,base={...scope,job_id:pin.job,read_only:true};
 const details={...base,job:{id:pin.job,workflowId:pin.workflow,status:"success",steps:[{execution:0,actions:[{name:pin.stepName,stepNumber:105}]}]}};
 const output="x".repeat(pin.units),ref={...base,step_num:105,execution:0,stream:"stdout",log_view_version:2,view:"range",coordinate_space:"normalized_redacted_utf16",coverage:"provider_response_eof",provider_full_log_verified:false,source_truncated:false,observed_end_reached:true,next_offset:null,offset:0,end_offset:pin.units,observed_utf16_units:pin.units,observed_lines:1,snapshot:pin.snapshot,output,network_budget:{limit_reached:false}};
 const read=async p=>p.endsWith("/logs")?ref:details;
 const web="w",mcp="m",runner=(config,key)=>{assert.equal(config.maxChars,512);assert.equal(config.maxPages,3);assert.equal(config.scope.jobId,pin.job);return key===mcp?{code:1,meta:{error:"access_denied"},output:null}:{code:0,meta:{format:"cibridge-observed-log-v2",pages:3,snapshot:pin.snapshot,observed_utf16_units:pin.units,observed_lines:1,coverage:"provider_response_eof",complete_observed_view:true,provider_full_log_verified:false,source_bytes_read_sum:3720},output:Buffer.from(output)};};
 const opts={read,scope,web,mcp,runner};const good=await verifyP3CoreDirect(opts);assert(good.reference_bytes_match&&good.prior_snapshot_match&&good.pages===3&&!JSON.stringify(good).includes(output));
 for(const patch of [{snapshot:"b".repeat(64)},{source_truncated:true},{next_offset:512},{output:"short"},{provider_full_log_verified:true},{job_id:"foreign"},{network_budget:{limit_reached:true}}])await assert.rejects(()=>verifyP3CoreDirect({...opts,read:async p=>p.endsWith("/logs")?{...ref,...patch}:details,runner:()=>assert.fail("no CLI on invalid reference")}),/identity_mismatch/);
 await assert.rejects(()=>verifyP3CoreDirect({...opts,runner:(c,k)=>k===web?{...runner(c,k),output:Buffer.from("wrong")}:runner(c,k)}),/identity_mismatch/);
 await assert.rejects(()=>verifyP3CoreDirect({...opts,runner:(c,k)=>runner(c,web)}),/identity_mismatch/);
 console.log("P3 exact current Core log 10/10 fixtures PASS");
}

async function p2CoreSelfTest(){
 const scope={project_id:"fixture",connection_id:"fixture"},pin={...P2_CORE,summary:hashText("private synthetic receipt")},base={...scope,job_id:pin.job,read_only:true};
 const details={...base,job:{id:pin.job,workflowId:pin.workflow,status:"success",steps:[{execution:0,actions:[{name:pin.stepName,stepNumber:105}]}]}};
 const catalog={...base,artifacts:[{path:"0/icore-regression-report/summary.json",execution:0}]};
 const artifact={...base,artifact_path:catalog.artifacts[0].path,execution:0,content:"private synthetic receipt",truncated:false};
 const log={...base,step_num:105,execution:0,stream:"stdout",log_view_version:2,view:"scan",coordinate_space:"normalized_redacted_utf16",coverage:"provider_response_eof",source_truncated:false,observed_end_reached:true,provider_full_log_verified:false,snapshot:"a".repeat(64),output:"private synthetic log",observed_utf16_units:21,observed_lines:1,network_budget:{limit_reached:false}};
 const read=async p=>p.endsWith("/artifacts")?catalog:p.endsWith("/artifact")?artifact:p.endsWith("/logs")?log:details;
 const rpc=async n=>n==="get_job_details"?details:n==="list_job_artifacts"?catalog:n==="get_job_artifact"?artifact:log;
 const proof=await verifyP2Core({read,rpc,scope,pin});assert(proof.web_mcp_artifact_identical&&proof.web_mcp_log_identical&&!JSON.stringify(proof).includes("private synthetic"));
 for(const [name,mutate] of [["get_job_details",x=>({...x,job_id:"foreign"})],["get_job_details",x=>({...x,job:{...x.job,workflowId:"other"}})],["list_job_artifacts",x=>({...x,artifacts:[...x.artifacts,...x.artifacts]})],["get_job_artifact",x=>({...x,truncated:true})],["get_job_artifact",x=>({...x,content:"changed"})],["get_job_logs",x=>({...x,source_truncated:true})],["get_job_logs",x=>({...x,snapshot:"b".repeat(64)})],["get_job_logs",x=>({...x,execution:1})],["get_job_logs",x=>({...x,output:"different"})]])await assert.rejects(()=>verifyP2Core({read,scope,pin,rpc:async n=>{const x=await rpc(n);return n===name?mutate(x):x;}}),/identity_mismatch/);
 console.log("P2 exact Core artifact/log parity 10/10 fixtures PASS");
}

function requestShape(q){
 if(q?.operation==="web_staging_deadline"){check(Object.keys(q).sort().join(",")==="operation,request_id,source_sha"&&q.request_id===DEADLINE_ID&&q.source_sha===DEADLINE_SOURCE,"invalid_request");return q;}
 if(q?.operation==="web_staging_p3_log"){check(Object.keys(q).sort().join(",")==="operation,request_id,source_sha"&&q.request_id===P3_LOG_ID&&q.source_sha===P2_SOURCE,"invalid_request");return q;}
 if(q?.operation==="web_staging_p2"){check(Object.keys(q).sort().join(",")==="operation,request_id,source_sha"&&q.request_id===P2_ID&&q.source_sha===P2_SOURCE,"invalid_request");return q;}
 check(q&&Object.keys(q).sort().join(",")==="operation,request_id,source_sha"&&q.source_sha===SOURCE&&
 ((q.operation==="web_staging_acceptance"&&q.request_id===ID)||(q.operation==="web_staging_discovery"&&q.request_id===DISCOVERY_ID)||(q.operation==="web_staging_catalog_v2"&&q.request_id===CATALOG_V2_ID)||(q.operation==="web_staging_apk_oracle"&&q.request_id===APK_ORACLE_ID)),"invalid_request");
 return q;
}
// Fresh anonymous discovery only. No credentials, registration, session, upload or mutation.
async function discovery(fetcher=fetch){
 const checks={},statuses={};let stage="health";
 const get=async(path,expected)=>{
  const response=await fetcher(ORIGIN+path,{method:"GET",headers:{Accept:"application/json"},redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(15000)});
  statuses[stage]=response.status;
  check(response.status===expected,"http_"+response.status);
  if(expected===401){
   const challenge=response.headers.get("www-authenticate")||"";
   await response.body?.cancel();
   return challenge;
  }
  const chunks=[];let n=0;for await(const c of response.body){n+=c.length;check(n<=65536,"response_limit");chunks.push(c);}
  try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("invalid_response");}
 };
 try{
  const h=await get("/health",200);
  check(h.status==="ok"&&h.product_version==="2.0.0"&&h.configured_source_sha===SOURCE&&h.legacy_backend==="not_configured","wrong_runtime");checks.health=true;
  stage="issuer";const a=await get("/.well-known/oauth-authorization-server",200);
  check(a.issuer===ORIGIN&&a.authorization_endpoint===ORIGIN+"/oauth/authorize"&&a.token_endpoint===ORIGIN+"/oauth/token"&&a.authorization_response_iss_parameter_supported===true&&a.code_challenge_methods_supported?.includes("S256"),"identity_mismatch");checks.issuer=true;
  stage="resource";const r=await get("/.well-known/oauth-protected-resource/mcp/oauth",200);
  check(r.resource===ORIGIN+"/mcp/oauth"&&Array.isArray(r.authorization_servers)&&r.authorization_servers.length===1&&r.authorization_servers[0]===ORIGIN&&r.scopes_supported?.includes("ci:read"),"identity_mismatch");checks.resource=true;
  stage="mcp_denial";const c=await get("/mcp/oauth",401);
  check(/^Bearer\b/i.test(c)&&c.includes(ORIGIN+"/.well-known/oauth-protected-resource/mcp/oauth"),"identity_mismatch");checks.mcp_denial=true;
  stage="web_denial";await get("/api/v1/projects",401);checks.web_denial=true;
  return {request_id:DISCOVERY_ID,source_sha:SOURCE,scope:"anonymous_hosted_discovery_only",checks,statuses,complete:true,mutated:false};
 }catch(e){return {request_id:DISCOVERY_ID,source_sha:SOURCE,scope:"anonymous_hosted_discovery_only",checks,statuses,complete:false,mutated:false,failure:{stage,code:safeCode(e)}};}
}
// Error diagnostics are an allowlisted projection, not raw provider/Worker output.
// Match only exact fixed messages in the reviewed runtime; never retain raw provider text.
const ARTIFACT_ERROR_CLASSES=new Map([
 ["CircleCI legacy artifact lookup unavailable.","legacy_lookup_unavailable"],
 ["Invalid CircleCI legacy artifact response.","legacy_response_invalid"],
 ["CircleCI legacy artifact job identity mismatch.","legacy_job_identity"],
 ["CircleCI legacy artifact job scope mismatch.","legacy_job_scope"],
 ["Invalid CircleCI legacy artifact pagination.","legacy_pagination_or_limit"],
 ["Invalid CircleCI legacy artifact record.","legacy_record_invalid"],
 ["Duplicate CircleCI legacy artifact identity.","legacy_duplicate_identity"],
 ["Invalid CircleCI legacy artifact cursor.","legacy_cursor_invalid"],
 ["CircleCI legacy artifact pagination limit.","legacy_page_limit"],
 ["CircleCI API v3 returned an invalid artifacts collection.","v3_collection_invalid"],
 ["CircleCI job returned more than 100 artifacts; refusing an unbounded response.","v3_artifact_limit"]
]);
const BINARY_HTTP_ERROR_CODES=new Set(["native_ticket_limit","native_artifact_download_unavailable","native_artifact_scope_unavailable","artifact_quota_exhausted","circleci_rate_limited","artifact_restart_required"]);
const JOB_ERROR_CODES=new Set(["job_provider_rate_limit","job_detail_identity","job_project_ownership","job_workflow_ownership","job_step_shape","job_execution_shape","job_execution_index","job_execution_steps","job_execution_limit","job_execution_array_entries","job_execution_object_keys","job_execution_outer_type","job_provider_not_found","job_provider_auth","job_provider_budget","job_detail_unavailable"]);
function errorProjection(e){
 const out={code:safeCode(e)};
 if(JOB_ERROR_CODES.has(e?.job_code))out.job_code=e.job_code;
 if([...ARTIFACT_ERROR_CLASSES.values()].includes(e?.artifact_class))out.artifact_class=e.artifact_class;
 if(["session_unavailable","session_store_unavailable","public_sessions_unavailable","public_quota_unavailable","circleci_upstream_error","other_json","non_json","unreadable"].includes(e?.category))out.category=e.category;
 if(Number.isInteger(e?.upstream_http)&&e.upstream_http>=500&&e.upstream_http<=599)out.upstream_http=e.upstream_http;
 if(BINARY_HTTP_ERROR_CODES.has(e?.binary_http_code))out.binary_http_code=e.binary_http_code;
 if(e?.message==="http_429"&&Number.isSafeInteger(e.retry_after_seconds)&&e.retry_after_seconds>=0&&e.retry_after_seconds<=99999999)out.retry_after_seconds=e.retry_after_seconds;
 return out;
}
async function httpFailure(r){
 const e=Error("http_"+r.status);
 if(r.status===429){const retry=r.headers.get("retry-after");if(retry!==null&&/^\d{1,8}$/.test(retry))e.retry_after_seconds=Number(retry);}
 if(r.status!==502&&r.status!==503&&r.status!==429&&r.status!==409){await r.body?.cancel().catch(()=>{});return e;}
 if(!r.headers.get("content-type")?.includes("application/json")){e.category="non_json";await r.body?.cancel().catch(()=>{});return e;}
 try{
  const parts=[];let n=0;for await(const c of r.body){n+=c.length;if(n>8192)throw Error("error_response_limit");parts.push(c);}
  const v=JSON.parse(Buffer.concat(parts).toString("utf8"));
  if(JOB_ERROR_CODES.has(v?.code))e.job_code=v.code;
  if(r.status===429||r.status===409){if(BINARY_HTTP_ERROR_CODES.has(v?.code))e.binary_http_code=v.code;else if(BINARY_HTTP_ERROR_CODES.has(v?.error))e.binary_http_code=v.error;return e;}
  if(ARTIFACT_ERROR_CLASSES.has(v?.error))e.artifact_class=ARTIFACT_ERROR_CLASSES.get(v.error);
  const allowed=["session_unavailable","session_store_unavailable","public_sessions_unavailable","public_quota_unavailable","circleci_upstream_error"];
  e.category=allowed.includes(v?.error)?v.error:v?.provider_error==="circleci_upstream_error"?"circleci_upstream_error":"other_json";
  if(e.category==="circleci_upstream_error"&&Number.isInteger(v.upstream_http)&&v.upstream_http>=500&&v.upstream_http<=599)e.upstream_http=v.upstream_http;
 }catch{e.category="unreadable";}
 return e;
}
function client(fetcher=fetch){
 return async(path,{token,method="GET",body,expected=[200],signal}={})=>{
  check(path.startsWith("/")&&!path.startsWith("//")&&new URL(path,ORIGIN).origin===ORIGIN,"invalid_request");
  let r;try{r=await fetcher(ORIGIN+path,{method,headers:{Origin:ORIGIN,Accept:path==="/mcp"?"application/json, text/event-stream":"application/json",...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json"}:{}),...(path==="/mcp"&&body?{"MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":body.params.name}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",credentials:"omit",cache:"no-store",signal:signal?AbortSignal.any([signal,AbortSignal.timeout(60000)]):AbortSignal.timeout(60000)});}catch{throw Error("network_failure");}
  if(!expected.includes(r.status))throw await httpFailure(r);
  if(r.status!==200&&r.status!==201){await r.body?.cancel().catch(()=>{});return {http:r.status};}
  const chunks=[];let n=0;for await(const c of r.body){n+=c.length;check(n<=1000000,"response_limit");chunks.push(c);}
  try{
   const raw=Buffer.concat(chunks).toString("utf8");
   if(path==="/mcp"&&r.headers.get("content-type")?.includes("text/event-stream")){
    for(const line of raw.split(/\r?\n/))if(line.startsWith("data:")){const d=JSON.parse(line.slice(5));if(d.id===1)return d;}
    throw Error("invalid_response");
   }
   return JSON.parse(raw);
  }catch{throw Error("invalid_response");}
 };
}
async function acceptance({pat,call,alias=randomBytes(32).toString("hex"),exact=false,large=false,binaryCatalog=false,apkOracle=false,apkTrialVersion=null,restOnly=false,batchCensus=false,trialReference=APK_REFERENCE,trialFetcher=fetch,directLog=false,binaryPinned=false,binaryDiagnose=false,catalogV2=false,p2=false,p2Binary=false,p3Log=false,deadline=false,deadlineBinary=false,finalNative=false,centralGrant=null}){
 const report={receipt_version:2,request_id:centralGrant?centralGrant.request_id:finalNative?FINAL_NATIVE_ID:deadlineBinary?DEADLINE_BINARY_ID:deadline?DEADLINE_ID:p3Log?P3_LOG_ID:p2Binary?P2_BINARY_ID:p2?P2_ID:apkOracle?APK_ORACLE_ID:catalogV2?CATALOG_V2_ID:binaryDiagnose?BINARY_DIAG_ID:binaryPinned?BINARY_PIN_ID:binaryCatalog?BINARY_CATALOG_ID:directLog?DIRECT_ID:apkTrialVersion?(batchCensus?BATCH_TRIAL_ID:restOnly?REST_TRIAL_ID:TRIAL_ID):ID,source_sha:centralGrant?CENTRAL_V2_RUNTIME:deadline||deadlineBinary||finalNative?DEADLINE_SOURCE:p2||p2Binary||p3Log?P2_SOURCE:SOURCE,transport:exact?"web-rest+mcp-protocol":"web-rest",executor:"protected-github-actions",direct_chat_http:false,checks:{},evidence:{},cleanup:"not_needed",complete:false};
 const pass=(k)=>{report.checks[k]=true;};
 const rawCall=call,workSignal=batchCensus||finalNative?AbortSignal.timeout(240000):null;
 if(workSignal)call=(path,options={})=>{check(!workSignal.aborted,"network_failure");return rawCall(path,{...options,signal:options.signal?AbortSignal.any([workSignal,options.signal]):workSignal});};
 let possible=false,web,mcp,stage="health";
 const secrets=[pat,alias].filter(Boolean);
 const safe=v=>{check(!secrets.some(s=>JSON.stringify(v).includes(s)),"secret_leak");return v;};
 try{
  if(centralGrant){(centralGrant.operation==="web_staging_central_v2_discover"?validateCentralDiscoveryGrant:validateCentralGrant)(centralGrant);check(exact&&!large&&!binaryCatalog&&!apkOracle&&!apkTrialVersion&&!restOnly&&!batchCensus&&!directLog&&!binaryPinned&&!binaryDiagnose&&!catalogV2&&!p2&&!p2Binary&&!p3Log&&!deadline&&!deadlineBinary&&!finalNative,"invalid_request");}
  check(!finalNative||(exact&&!centralGrant&&!p2&&!p2Binary&&!p3Log&&!deadline&&!deadlineBinary&&!restOnly&&!batchCensus&&apkTrialVersion===DEADLINE_BINARY_VERSION&&!large&&!binaryCatalog&&!apkOracle&&!directLog&&!binaryPinned&&!binaryDiagnose&&!catalogV2),"invalid_request");
  check(!deadlineBinary||(exact&&!p2&&!p2Binary&&!p3Log&&!deadline&&restOnly&&batchCensus&&apkTrialVersion===DEADLINE_BINARY_VERSION&&!large&&!binaryCatalog&&!apkOracle&&!directLog&&!binaryPinned&&!binaryDiagnose&&!catalogV2),"invalid_request");
  check(!deadline||(exact&&p2&&!p2Binary&&!p3Log&&!apkTrialVersion&&!batchCensus&&!restOnly&&!large&&!binaryCatalog&&!apkOracle&&!directLog&&!binaryPinned&&!binaryDiagnose&&!catalogV2),"invalid_request");
  check(!batchCensus||(exact&&apkTrialVersion&&restOnly),"invalid_request");
  check(!p2Binary||(!p2&&exact&&restOnly&&batchCensus&&apkTrialVersion===P2_BINARY_VERSION),"invalid_request");
  check(!p3Log||(exact&&!p2&&!p2Binary&&!apkTrialVersion&&!batchCensus),"invalid_request");
  const h=await call("/health");check(h?.service==="znect-ci-bridge-public"&&h.status==="ok"&&h.configured_source_sha===(centralGrant?CENTRAL_V2_RUNTIME:deadline||deadlineBinary||finalNative?DEADLINE_SOURCE:p2||p2Binary||p3Log?P2_SOURCE:SOURCE)&&h.legacy_backend==="not_configured"&&(!(centralGrant||finalNative)||h.product_version==="2.0.0"),"wrong_runtime");pass(stage);
  check(typeof pat==="string"&&/^[!-~]{8,512}$/.test(pat)&&KEY.test(alias),"missing_pat");
  stage="anonymous_denied";await call("/api/v1/projects",{expected:[401]});pass(stage);
  stage="session";possible=true;
  let s;try{s=await call("/public/session",{method:"POST",expected:[201],body:{circleToken:pat,projects:[{name:NAME,repository:"https://github.com/Znect-god/znect-build",circleProject:"gh/Znect-god/znect-build"}],remember:false,manualWebToken:alias}});}catch(e){if(e.message==="http_409")possible=false;throw e;}
  web=s?.webToken;mcp=s?.mcpToken;check(SESSION.test(web||"")&&SESSION.test(mcp||"")&&web!==mcp&&Date.parse(s.expiresAt)>Date.now(),"session_invalid");secrets.push(web,mcp);pass(stage);
  stage="scope";const p=safe(await call("/api/v1/projects",{token:web}));const project=p.projects?.[0],conn=project?.connections?.[0];
  check(p.projects?.length===1&&project.name===NAME&&project.connections?.length===1&&conn.provider==="circleci"&&/^[a-zA-Z0-9_-]{1,128}$/.test(project.id||"")&&/^[a-zA-Z0-9_-]{1,128}$/.test(conn.id||""),"scope_mismatch");pass(stage);
  const scope={project_id:project.id,connection_id:conn.id};
  const read=(path,params={})=>call(path+"?"+new URLSearchParams({...scope,...params}),{token:web}).then(safe);
  stage="wrong_mode";await call("/api/v1/projects",{token:mcp,expected:[401]});pass(stage);
  stage="foreign_scope";const denied=await call("/api/v1/runs?"+new URLSearchParams({...scope,project_id:"e6-foreign-scope",limit:"1"}),{token:web,expected:[404]});check(denied.http===404,"scope_mismatch");report.evidence.foreign_scope_http=denied.http;pass(stage);
  stage="runs";const list=await read("/api/v1/runs",{limit:30});check(Array.isArray(list.runs)&&list.runs.length<=30&&list.runs.length>0,"no_evidence");report.evidence.run_count=list.runs.length;pass(stage);
  if(exact){
   stage="mcp_catalog";const rpc=async(name,args)=>{const d=safe(await call("/mcp",{token:mcp,method:"POST",body:rpcBody(name,args)}));check(d.id===1&&!d.error&&!d.result?.isError&&typeof d.result?.content?.[0]?.text==="string","invalid_response");return safe(JSON.parse(d.result.content[0].text));};
   const mc=await rpc("list_projects",{});check(mc.projects?.length===1&&mc.projects[0].id===scope.project_id&&mc.projects[0].connections?.length===1&&mc.projects[0].connections[0].id===scope.connection_id,"scope_mismatch");pass(stage);
   stage="mcp_wrong_mode";await call("/mcp",{token:web,method:"POST",body:rpcBody("list_projects",{}),expected:[401]});pass(stage);
   if(centralGrant){stage="central_v2_capability";const bridge=await call("/api/v1/bridge",{token:web});check(bridge?.product_version==="2.0.0","wrong_runtime");pass(stage);stage=centralGrant.operation==="web_staging_central_v2_discover"?"central_v2_discovery":"central_v2_receipt";if(centralGrant.operation==="web_staging_central_v2_discover")report.evidence.central_progress={};report.evidence.central=await (centralGrant.operation==="web_staging_central_v2_discover"?discoverCentralV2:verifyCentralV2)({read,rpc,scope,list,grant:centralGrant,progress:report.evidence.central_progress,corroborate:args=>compareCentralProviderRevision({pat,...args})});pass(stage);}
   else if(p3Log){stage="p3_core_direct_log";report.evidence.direct_progress={};report.evidence.direct_log=await verifyP3CoreDirect({read,scope,web,mcp,progress:report.evidence.direct_progress});pass(stage);}
   else if(p2){stage="ordinary_binary_disabled";const bridge=await call("/api/v1/bridge",{token:web});check(bridge?.product_version==="2.0.0"&&!bridge.artifact_download,"identity_mismatch");pass(stage);stage="p2_core_parity";report.evidence.p2_progress={};report.evidence.p2_core=await verifyP2Core({read,rpc,scope,progress:report.evidence.p2_progress});pass(stage);
    if(deadline){stage="p3_core_direct_log";report.evidence.direct_progress={};report.evidence.direct_log=await verifyP3CoreDirect({read,scope,web,mcp,progress:report.evidence.direct_progress});pass(stage);}
   }
   else if(apkTrialVersion){stage="apk_binary_preview";report.evidence.apk_progress={};report.evidence.apk_trial=await verifyPinnedApk({read,scope,list,pat,exactJob:APK_JOB,progress:report.evidence.apk_progress,oracle:async q=>bridgeApkTrial({version:apkTrialVersion,web,mcp,scope,job:q.job,path:q.path,execution:q.execution,progress:q.progress,fetcher:trialFetcher,reference:trialReference,restOnly,nativeOnly:finalNative,workSignal})});pass(stage);
    if(batchCensus){stage="existing_artifact_size_census";report.evidence.size_census_progress={};const deadline=AbortSignal.timeout(45000);
     const censusRead=async(path,params={})=>{check(!deadline.aborted,"network_failure");return safe(await call(path+"?"+new URLSearchParams({...scope,...params}),{token:web,signal:deadline}));};
     report.evidence.size_census=await verifyCatalogV2({read:censusRead,scope,list,progress:report.evidence.size_census_progress,requireCorroborated:true,metadataOnly:true,exactJob:{id:"33632520-fcb0-433c-b54b-c366e9e8bbed",workflow:"5e3fcdb8-987c-44a8-a385-744c7280e930"}});pass(stage);
    }
   }
   else if(directLog){stage="hosted_direct_log";report.evidence.direct_progress={};report.evidence.direct_log=await verifyHostedDirectLog({read,scope,list,web,mcp,progress:report.evidence.direct_progress});pass(stage);}
   else if(apkOracle){stage="apk_provider_oracle";report.evidence.apk_progress={};report.evidence.apk_oracle=await verifyPinnedApk({read,scope,list,pat,exactJob:APK_JOB,progress:report.evidence.apk_progress});check(report.evidence.apk_oracle.bytes===APK_REFERENCE.bytes&&report.evidence.apk_oracle.sha256===APK_REFERENCE.sha256,"identity_mismatch");pass(stage);}
   else if(binaryDiagnose){stage="binary_failure_diagnosis";report.evidence.failure_diagnosis=await diagnoseBinaryFailures({read,scope,list});check(report.evidence.failure_diagnosis.complete,"no_evidence");pass(stage);}
   else if(binaryPinned){
    stage="pinned_apk_catalog";const prior=list.runs.filter(r=>UUID.test(r?.id||"")&&hashId(r.id)===APK_PIN.run);check(prior.length<=1,"identity_mismatch");
    report.evidence.historical_apk_in_bounded_catalog=prior.length===1;
    if(prior.length===1){stage="pinned_apk_descriptor";report.evidence.apk_progress={};report.evidence.historical_apk=await verifyPinnedApk({read,scope,list,pat,progress:report.evidence.apk_progress,oracle:async()=>({descriptor_matched:true,bytes_downloaded:0,previous_verified_bytes:APK_REFERENCE.bytes,previous_verified_sha256:APK_REFERENCE.sha256})});pass(stage);}
    else report.evidence.historical_apk={descriptor_matched:false,reason:"not_in_bounded_current_catalog",bytes_downloaded:0};
    stage="binary_capability";const bridge=await call("/api/v1/bridge",{token:web});check(bridge?.product_version==="2.0.0"&&!bridge.artifact_download,"identity_mismatch");pass("ordinary_binary_disabled");pass("pinned_apk_catalog");
   }
   else if(binaryCatalog){stage="binary_capability";const bridge=await call("/api/v1/bridge",{token:web});check(bridge?.product_version==="2.0.0"&&!bridge.artifact_download,"identity_mismatch");pass("ordinary_binary_disabled");stage="binary_catalog";report.evidence.binary_progress={};report.evidence.binary_catalog=await inspectBinaryCatalog({read,rpc,scope,list,bridge,progress:report.evidence.binary_progress});
    const prior=list.runs.filter(r=>UUID.test(r?.id||"")&&hashId(r.id)===APK_PIN.run);check(prior.length<=1,"identity_mismatch");
    report.evidence.historical_apk_in_bounded_catalog=prior.length===1;
    if(prior.length===1){stage="historical_apk_descriptor";report.evidence.historical_apk=await verifyPinnedApk({read,scope,list,pat,oracle:async()=>({descriptor_matched:true,bytes_downloaded:0,previous_verified_bytes:APK_REFERENCE.bytes,previous_verified_sha256:APK_REFERENCE.sha256})});pass(stage);}
    check(!report.evidence.binary_catalog.web_download_advertised&&!report.evidence.binary_catalog.native_download_advertised,"identity_mismatch");pass("ordinary_binary_disabled");check(report.evidence.binary_catalog.bounded_scan_complete,"catalog_partial");pass("binary_catalog");}
   else if(catalogV2){stage="catalog_v2_capability";const bridge=await call("/api/v1/bridge",{token:web});const dp=bridge?.diagnostic_protocol;check(dp?.artifact_catalog_versions?.includes(2)&&dp.artifact_catalog_v2?.max_observed_rows===1000&&dp.artifact_catalog_v2.max_page_rows===40&&!bridge.artifact_download,"identity_mismatch");pass(stage);stage="catalog_v2";report.evidence.catalog_progress={};report.evidence.catalog_v2=await verifyCatalogV2({read,rpc,scope,list,progress:report.evidence.catalog_progress,oracle:q=>compareProviderCatalog({...q,pat}),requireCorroborated:true,exactJob:{id:"33632520-fcb0-433c-b54b-c366e9e8bbed",workflow:"5e3fcdb8-987c-44a8-a385-744c7280e930"}});pass(stage);}
   else if(large){stage="large_log_v2";report.evidence.large_log_progress={};report.evidence.large_log=await verifyLargeLog({read,rpc,scope,list,progress:report.evidence.large_log_progress});pass(stage);}
   else{stage="exact_receipt";report.evidence.central=await verifyCurrentReceipt({read,rpc,scope,list});pass(stage);}
  }else{
  const candidates=list.runs.filter(r=>UUID.test(r?.id||"")&&["failed","success","succeeded"].includes(r.status)).sort((a,b)=>Number(b.status==="failed")-Number(a.status==="failed")).slice(0,3);
  const jobs=new Map();stage="run_details";
  for(const r of candidates){
   const d=await read("/api/v1/runs/"+r.id);check(d?.run?.id===r.id&&Array.isArray(d.workflows),"identity_mismatch");
   for(const w of d.workflows)for(const j of w.jobs||[])if(UUID.test(j?.id||"")&&UUID.test(w?.workflow?.id||""))jobs.set(j.id,{workflow:w.workflow.id,run:r.id,run_status:status(r.status)});
   if(jobs.size===0&&r.status==="failed"){
    const observed=await read("/api/v1/diagnostics/"+r.id,{mode:"observed"});check(observed?.run?.id===r.id,"identity_mismatch");
    for(const w of observed.workflows||[])for(const e of w.failed_jobs||[])if(UUID.test(e?.job?.id||"")&&UUID.test(w?.workflow?.id||""))jobs.set(e.job.id,{workflow:w.workflow.id,run:r.id,run_status:status(r.status)});
   }
   if(jobs.size>=4)break;
  }
  check(jobs.size>0,"no_evidence");pass(stage);
  report.evidence.logs=[];report.evidence.artifacts=[];
  for(const [id,identity] of [...jobs].slice(0,4)){
   const wid=identity.workflow,refs={run_sha256:hashId(identity.run),workflow_sha256:hashId(wid),job_sha256:hashId(id),run_status:identity.run_status};
   const path="/api/v1/jobs/"+id;stage="job_identity";const d=await read(path);
   check(d.job_id===id&&d.job?.id===id&&d.job?.workflowId===wid&&d.project_id===scope.project_id&&d.connection_id===scope.connection_id&&d.read_only===true,"identity_mismatch");
   if(!report.evidence.logs.some(x=>x.chars>0)){
    stage="logs";const actions=(d.job.steps||[]).flatMap(s=>(s.actions||[]).map(a=>({...a,execution:s.execution}))).filter(a=>Number.isSafeInteger(a.stepNumber)&&a.stepNumber>=0&&Number.isSafeInteger(a.execution)&&a.execution>=0);
    const a=actions.find(a=>a.status==="failed"||Number.isInteger(a.exitCode)&&a.exitCode!==0)||actions[0];
    if(a)for(const stream of ["stdout","stderr"]){
     try{const x=await read(path+"/logs",{step_num:a.stepNumber,execution:a.execution,stream,max_chars:40000,view:"scan"});
      check(x.job_id===id&&x.project_id===scope.project_id&&x.connection_id===scope.connection_id&&x.step_num===a.stepNumber&&x.execution===a.execution&&x.stream===stream&&typeof x.output==="string"&&x.output.length<=40000,"identity_mismatch");
      report.evidence.logs.push({...refs,job_status:status(d.job.status),step:a.stepNumber,execution:a.execution,exit_code:Number.isInteger(a.exitCode)&&Math.abs(a.exitCode)<=255?a.exitCode:null,stream,...logProjection(x)});
     }catch(e){if(e.message==="http_429"||e.message==="secret_leak"||e.message==="identity_mismatch")throw e;report.evidence.log_error=safeCode(e);}
    }
   }
   if(!report.evidence.artifacts.some(x=>x.chars>0)){
    stage="artifacts";const x=await read(path+"/artifacts");check(x.job_id===id&&x.project_id===scope.project_id&&x.connection_id===scope.connection_id&&Array.isArray(x.artifacts),"identity_mismatch");
    const allowed=["diagnostics.json","assistant-summary.json","phase.txt","exit-code.txt","build.log"];
    const rows=x.artifacts.filter(a=>typeof a.path==="string"&&a.path.length<=512&&allowed.includes(a.path.split("/").pop())&&!a.path.split("/").some(y=>!y||y==="."||y==="..")&&!/\\|[\u0000-\u001f\u007f]|(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(a.path));
    const row=allowed.map(n=>rows.find(a=>a.path.split("/").pop()===n)).find(Boolean);
    if(row){const params={artifact_path:row.path,max_chars:40000,...(Number.isSafeInteger(row.execution)&&row.execution>=0?{execution:row.execution}:{})};const v=await read(path+"/artifact",params);
     check(v.job_id===id&&v.project_id===scope.project_id&&v.connection_id===scope.connection_id&&v.artifact_path===row.path&&(params.execution===undefined||v.execution===params.execution)&&typeof v.content==="string"&&v.content.length<=40000,"identity_mismatch");
     report.evidence.artifacts.push({...refs,...artifactProjection(row.path.split("/").pop(),v)});
    }
   }
   if(report.evidence.logs.some(x=>x.chars>0)&&report.evidence.artifacts.some(x=>x.chars>0))break;
  }
  stage="evidence";check(report.evidence.logs.some(x=>x.chars>0)&&report.evidence.artifacts.some(x=>x.chars>0),"no_evidence");pass(stage);
  }
  stage="repeat_authenticated_read";const again=safe(await call("/api/v1/projects",{token:alias}));check(again.projects?.length===1&&again.projects[0].id===scope.project_id&&again.projects[0].connections?.[0]?.id===scope.connection_id,"scope_mismatch");pass(stage);
 }catch(e){report.failure={stage,...errorProjection(e)};}
 finally{
  if(possible){try{const cleanupSignal=batchCensus||finalNative?AbortSignal.timeout(45000):null;const cleanupCall=(path,options)=>rawCall(path,cleanupSignal?{...options,signal:cleanupSignal}:options);await cleanupCall("/public/session",{method:"DELETE",token:alias,expected:[204,401]});await cleanupCall("/api/v1/projects",{token:alias,expected:[401]});if(web)await cleanupCall("/api/v1/projects",{token:web,expected:[401]});if(exact&&mcp)await cleanupCall("/mcp",{token:mcp,method:"POST",body:rpcBody("list_projects",{}),expected:[401]});report.cleanup="confirmed";}catch{report.cleanup="unconfirmed";}}
 }
 report.complete=!report.failure&&report.cleanup==="confirmed";return report;
}
async function selfTest(){
 await centralReceiptSelfTest(async({q,scope,list,read,rpc})=>{
  const stamp=t=>new Date(t).toISOString().replace(/\.\d{3}Z$/,"Z"),now=Date.now();
  const grant={...q,not_before:stamp(now-10000),not_after:stamp(now+600000)};
  const alias="1".repeat(64),web="2".repeat(64)+"."+"3".repeat(64),mcp="4".repeat(64)+"."+"5".repeat(64),pat="SYNTHETIC_CENTRAL_PAT";
  const fixture=(tamper=false)=>{let revoked=false;return async(path,o={})=>{
   const u=new URL(path,ORIGIN),p=u.pathname;
   if(p==="/health")return {service:"znect-ci-bridge-public",status:"ok",product_version:"2.0.0",configured_source_sha:CENTRAL_V2_RUNTIME,legacy_backend:"not_configured"};
   if(p==="/public/session"&&o.method==="POST"){assert.equal(o.body.remember,false);return {webToken:web,mcpToken:mcp,expiresAt:stamp(now+3600000)};}
   if(p==="/public/session"&&o.method==="DELETE"){revoked=true;return {http:204};}
   const catalog={projects:[{id:scope.project_id,name:NAME,connections:[{id:scope.connection_id,provider:"circleci"}]}]};
   if(p==="/api/v1/projects"){if(!o.token||o.token===mcp||revoked)return {http:401};return catalog;}
   if(p==="/mcp"){if(o.token!==mcp||revoked)return {http:401};const n=o.body.params.name;const d=n==="list_projects"?catalog:await rpc(n);return {id:1,result:{content:[{text:JSON.stringify(tamper&&n==="get_job_artifact"?{...d,content:"wrong"}:d)}]}};}
   if(u.searchParams.get("project_id")==="e6-foreign-scope")return {http:404};
   if(p==="/api/v1/bridge")return {product_version:"2.0.0"};
   if(p==="/api/v1/runs")return list;
   return read(p);
  };};
  const r=await acceptance({pat,alias,call:fixture(),exact:true,centralGrant:grant});
  assert(r.complete&&r.cleanup==="confirmed"&&r.evidence.central.stage_count===21&&r.evidence.central.web_mcp_identical&&r.source_sha===CENTRAL_V2_RUNTIME);
  const bad=await acceptance({pat,alias,call:fixture(true),exact:true,centralGrant:grant});assert(!bad.complete&&bad.cleanup==="confirmed"&&bad.failure.stage==="central_v2_receipt");
  let calls=0;
  for(const opts of [{exact:false},{p2:true},{deadline:true},{large:true}]){const x=await acceptance({pat,alias,call:async()=>{calls++;throw Error("must not fetch");},exact:true,centralGrant:grant,...opts});assert(!x.complete&&x.failure.code==="invalid_request");}
  assert.equal(calls,0);
  const old=await acceptance({pat,alias,exact:true,centralGrant:grant,call:async()=>{calls++;return {service:"znect-ci-bridge-public",status:"ok",configured_source_sha:CENTRAL_V2_RUNTIME,product_version:"1.0.0",legacy_backend:"not_configured"};}});
  assert(!old.complete&&old.failure.code==="wrong_runtime"&&old.cleanup==="not_needed"&&calls===1);
  console.log("P5 2.0 full synthetic session, both transports, revocation and no legacy fallback PASS");
 });
 const a="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",b="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",c="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
 const alias="a".repeat(64),web="b".repeat(64)+"."+"c".repeat(64),mcp="d".repeat(64)+"."+"e".repeat(64),pat="TEST_PAT_NOT_PRINTED";
 const q={operation:"web_staging_acceptance",request_id:ID,source_sha:SOURCE};requestShape(q);assert.throws(()=>requestShape({...q,source_sha:"0".repeat(40)}));assert.throws(()=>requestShape({...q,extra:true}));
 const catalog={projects:[{id:"project-1",name:NAME,connections:[{id:"circleci",provider:"circleci"}]}]},base={job_id:c,project_id:"project-1",connection_id:"circleci",read_only:true};
 const fixture=()=>{let revoked=false;return async(path,o={})=>{const u=new URL(path,ORIGIN),p=u.pathname;
 if(p==="/health")return {service:"znect-ci-bridge-public",status:"ok",configured_source_sha:SOURCE,legacy_backend:"not_configured"};
 if(p==="/public/session"&&o.method==="POST")return {webToken:web,mcpToken:mcp,expiresAt:new Date(Date.now()+3600000).toISOString()};
 if(p==="/public/session"&&o.method==="DELETE"){revoked=true;return {http:204};}
 if(p==="/api/v1/projects"){if(!o.token||o.token===mcp||revoked)return {http:401};return catalog;}
 if(u.searchParams.get("project_id")==="e6-foreign-scope")return {http:404};
 if(p==="/api/v1/runs")return {runs:[{id:a,status:"failed"}]};
 if(p==="/api/v1/runs/"+a)return {run:{id:a},workflows:[{workflow:{id:b},jobs:[{id:c}]}]};
 if(p==="/api/v1/jobs/"+c)return {...base,job:{id:c,workflowId:b,steps:[{execution:0,actions:[{stepNumber:2,status:"failed"}]}]}};
 if(p.endsWith("/logs"))return {...base,step_num:2,execution:0,stream:u.searchParams.get("stream"),output:"context deadline exceeded private fixture",coverage:"provider_response_eof"};
 if(p.endsWith("/artifacts"))return {...base,artifacts:[{path:"report/diagnostics.json",execution:0}]};
 if(p.endsWith("/artifact"))return {...base,artifact_path:"report/diagnostics.json",execution:0,content:"private artifact"};
 throw Error("invalid_request");};};
 const r=await acceptance({pat,alias,call:fixture()});assert(r.complete&&r.cleanup==="confirmed"&&r.evidence.logs.length===2&&r.evidence.artifacts.length===1);assert(!JSON.stringify(r).includes(pat)&&!JSON.stringify(r).includes("private fixture")&&!JSON.stringify(r).includes(alias)&&!JSON.stringify(r).includes(c));assert(r.evidence.logs[0].signatures.includes("timeout")&&r.evidence.logs[0].job_sha256===hashId(c)&&r.evidence.artifacts[0].job_sha256===hashId(c)&&r.evidence.foreign_scope_http===404);assert.equal(artifactProjection("exit-code.txt",{content:"1\n",truncated:false}).exit_code,1);assert.equal(artifactProjection("exit-code.txt",{content:"1",truncated:true}).exit_code,undefined);await assert.rejects(()=>client(async()=>new Response("{}",{status:200}))("/api/v1/projects",{expected:[401]}),/http_200/);
 let calls=0;const bad=await acceptance({pat,alias,call:async()=>{calls++;return {status:"ok",configured_source_sha:"wrong"};}});assert(calls===1&&bad.failure.code==="wrong_runtime"&&bad.cleanup==="not_needed");
 const f=fixture();const fail=await acceptance({pat,alias,call:async(p,o)=>p.includes("/logs")?{job_id:"foreign"}:f(p,o)});assert(!fail.complete&&fail.cleanup==="confirmed"&&fail.failure.code==="identity_mismatch");
 const dq={operation:"web_staging_discovery",request_id:DISCOVERY_ID,source_sha:SOURCE};assert.equal(requestShape(dq),dq);assert.throws(()=>requestShape({...dq,request_id:ID}));assert.throws(()=>requestShape({...dq,source_sha:"0".repeat(40)}));
 const discoveryFixture=async(url,o)=>{
  assert.equal(o.method,"GET");assert.equal(o.credentials,"omit");assert(!Object.keys(o.headers).some(k=>k.toLowerCase()==="authorization"));
  const p=new URL(url).pathname;
  const body=p==="/health"?{status:"ok",product_version:"2.0.0",configured_source_sha:SOURCE,legacy_backend:"not_configured"}:p==="/.well-known/oauth-authorization-server"?{issuer:ORIGIN,authorization_endpoint:ORIGIN+"/oauth/authorize",token_endpoint:ORIGIN+"/oauth/token",authorization_response_iss_parameter_supported:true,code_challenge_methods_supported:["S256"]}:p==="/.well-known/oauth-protected-resource/mcp/oauth"?{resource:ORIGIN+"/mcp/oauth",authorization_servers:[ORIGIN],scopes_supported:["ci:read"]}:null;
  return body?new Response(JSON.stringify(body),{status:200}):new Response(null,{status:401,headers:{"www-authenticate":'Bearer resource_metadata="'+ORIGIN+'/.well-known/oauth-protected-resource/mcp/oauth"'}});
 };
 assert((await discovery(discoveryFixture)).complete);
 const deniedProbe=await discovery(async(u,o)=>u.endsWith("/mcp/oauth")&&!u.includes(".well-known")?new Response("{}",{status:200}):discoveryFixture(u,o));assert(!deniedProbe.complete&&deniedProbe.failure.stage==="mcp_denial");
 const scoped={project_id:"project-1",connection_id:"circleci"},text='{"synthetic":"receipt"}',fakeRecipe="d".repeat(40);
 const pins={recipe:hashId(fakeRecipe),workflow:hashId(b),job:hashId(c),summary:hashText(text),start:CENTRAL.start,end:CENTRAL.end};
 const jobBase={...base,job:{id:c,workflowId:b,status:"success"}};
 const artifact={...base,artifact_path:"cibridge-acceptance-report/summary.json",execution:0,content:text,truncated:false};
 const run={run:{id:a,commitSha:fakeRecipe},workflows:[{workflow:{id:b},jobs:[{id:c}]}]};
 const list={runs:[{id:a,commitSha:fakeRecipe,status:"success"}]};
 const ar={...base,artifacts:[{path:artifact.artifact_path,execution:0}]};
 const rr=async p=>p.includes("/runs/")?run:p.endsWith("/artifacts")?ar:p.endsWith("/artifact")?artifact:jobBase;
 const rpc=async n=>n==="get_run_details"?run:n==="list_job_artifacts"?ar:n==="get_job_artifact"?artifact:jobBase;
 const proof=await verifyCurrentReceipt({read:rr,rpc,scope:scoped,list,pin:pins});
 assert(proof.web_mcp_identical&&proof.prior_verified_web_digest_match&&proof.artifact_reads===2&&!JSON.stringify(proof).includes(text));
 await assert.rejects(()=>verifyCurrentReceipt({read:rr,rpc:async n=>n==="get_job_artifact"?{...artifact,content:"wrong"}:rpc(n),scope:scoped,list,pin:pins}),/identity_mismatch/);
 await assert.rejects(()=>verifyCurrentReceipt({read:rr,rpc:async n=>n==="get_job_details"?{...jobBase,job_id:a}:rpc(n),scope:scoped,list,pin:pins}),/identity_mismatch/);
 const directPin={...pins,step:103,execution:0};
 const directText="x".repeat(20001),directSnapshot="f".repeat(64);
 const directRef={...base,step_num:103,execution:0,stream:"stdout",log_view_version:2,view:"range",coverage:"provider_response_eof",provider_full_log_verified:false,source_truncated:false,observed_end_reached:true,next_offset:null,offset:0,end_offset:directText.length,observed_utf16_units:directText.length,observed_lines:1,snapshot:directSnapshot,output:directText};
 const directRead=async p=>p.includes("/runs/")?run:p.endsWith("/logs")?directRef:{...jobBase,job:{...jobBase.job,steps:[{execution:0,actions:[{stepNumber:103}]}]}};
 const directRunner=(config,key)=>key===mcp?{code:1,meta:{error:"access_denied"},output:null}:{code:0,meta:{format:"cibridge-observed-log-v2",pages:3,snapshot:directSnapshot,observed_utf16_units:directText.length,observed_lines:1,coverage:"provider_response_eof",complete_observed_view:true,provider_full_log_verified:false,source_bytes_read_sum:60003},output:Buffer.from(directText)};
 const dr=await verifyHostedDirectLog({read:directRead,scope:scoped,list,web,mcp,pin:directPin,runner:directRunner});assert(dr.pages===3&&dr.reference_bytes_match&&dr.wrong_mode_no_publication);
 await assert.rejects(()=>verifyHostedDirectLog({read:directRead,scope:scoped,list,web,mcp,pin:directPin,runner:(c,k)=>({...directRunner(c,k),output:Buffer.from("wrong")})}),/identity_mismatch/);
 await assert.rejects(()=>verifyHostedDirectLog({read:directRead,scope:scoped,list:{runs:[]},web,mcp,pin:directPin,runner:()=>{throw Error("must not execute")}}),/no_evidence/);
 const lp={...pins,step:104,execution:0};
 const txt="synthetic tail", snap="a".repeat(64), units=100;
 const log={...base,step_num:104,execution:0,stream:"stdout",log_view_version:2,view:"scan",coordinate_space:"normalized_redacted_utf16",source_byte_cap:26214400,coverage:"provider_response_eof",source_truncated:false,provider_full_log_verified:false,stateless_refetch:true,snapshot:snap,observed_utf16_units:units,observed_lines:4,source_bytes_read:120,output:txt,network_budget:{requests_used:3,buffered_bytes:130,limit_reached:false},observed_end_reached:true,counts_are_matching_lines_not_confirmed_failures:true,diagnostic_matches:{timeout:{count:1,first_line:4,last_line:4}},tail_offset:units-txt.length};
 const lread=async(p,x)=>p.includes("/runs/")?run:p.endsWith("/logs")?x.view==="range"?{...log,view:"range",offset:log.tail_offset,end_offset:units,next_offset:null}:log:{...jobBase,job:{...jobBase.job,steps:[{execution:0,actions:[{stepNumber:104}]}]}};
 const lpResult=await verifyLargeLog({read:lread,rpc:async()=>log,scope:scoped,list,pin:lp,minUnits:1});assert(lpResult.range_match&&lpResult.web_mcp_snapshot_and_tail_match&&!JSON.stringify(lpResult).includes(txt));
 await assert.rejects(()=>verifyLargeLog({read:lread,rpc:async()=>({...log,snapshot:"b".repeat(64)}),scope:scoped,list,pin:lp,minUnits:1}),/identity_mismatch/);
 await assert.rejects(()=>verifyLargeLog({read:lread,rpc:async()=>log,scope:scoped,list:{runs:[]},pin:lp,minUnits:1}),/no_evidence/);
 const nativeLimit=await httpFailure(Response.json({error:"native_artifact_download_unavailable",secret:"DO_NOT_PRINT"},{status:429,headers:{"retry-after":"1240"}}));
 assert.deepEqual(errorProjection(nativeLimit),{code:"http_429",binary_http_code:"native_artifact_download_unavailable",retry_after_seconds:1240});
 const restLimit=await httpFailure(Response.json({code:"circleci_rate_limited",error:"PRIVATE_FIXTURE_DO_NOT_PRINT"},{status:429,headers:{"retry-after":"invalid"}}));
 assert.deepEqual(errorProjection(restLimit),{code:"http_429",binary_http_code:"circleci_rate_limited"});
 const restRestart=await httpFailure(Response.json({error:"artifact_restart_required",restart_required:true},{status:409}));
 assert.deepEqual(errorProjection(restRestart),{code:"http_409",binary_http_code:"artifact_restart_required"});
 const unknownLimit=await httpFailure(Response.json({error:"PRIVATE_FIXTURE_DO_NOT_PRINT"},{status:429}));assert.deepEqual(errorProjection(unknownLimit),{code:"http_429"});
 const privateError=await httpFailure(Response.json({error:"session_unavailable",secret:"DO_NOT_PRINT"},{status:503}));
 assert.deepEqual(errorProjection(privateError),{code:"http_503",category:"session_unavailable"});
 const upstream=await httpFailure(Response.json({provider_error:"circleci_upstream_error",upstream_http:503,secret:"DO_NOT_PRINT"},{status:502}));
 assert.deepEqual(errorProjection(upstream),{code:"http_502",category:"circleci_upstream_error",upstream_http:503});
 const prog={};let controls=0;
 await assert.rejects(()=>verifyLargeLog({read:async(p,x)=>{if(p.endsWith("/logs")){if(x.log_version===2)throw privateError;controls++;return {...log,log_view_version:1};}return lread(p,x);},rpc:async()=>log,scope:scoped,list,pin:lp,minUnits:1,progress:prog}),/http_503/);
 assert.equal(controls,1);assert.equal(prog.step,"web_scan_v2");assert.equal(prog.v1_control.passed,true);
 const candidatePath="artifacts/fixture.apk";
 const descriptors={...ar,artifacts:[{path:candidatePath,execution:0,size:33554432},{path:"private.txt",execution:0}],artifact_transfer:{format:"descriptor-v1",raw_binary_in_mcp:false,candidates:[{artifact_path:candidatePath,execution:0,size_bytes:33554432},{artifact_path:"private.txt",execution:0,size_bytes:null}]}};
 const binary=await inspectBinaryCatalog({read:async(p)=>p.includes("/runs/")?run:p.endsWith("/artifacts")?descriptors:jobBase,rpc:async()=>descriptors,scope:scoped,list,bridge:{}});
 assert.equal(binary.candidate_count,1);assert.equal(binary.candidates[0].size_bytes,33554432);assert(binary.selected_descriptor_web_mcp_match&&!binary.web_download_advertised&&!JSON.stringify(binary).includes(candidatePath));
 await assert.rejects(()=>inspectBinaryCatalog({read:async(p)=>p.includes("/runs/")?run:p.endsWith("/artifacts")?descriptors:jobBase,rpc:async()=>({...descriptors,artifact_transfer:{...descriptors.artifact_transfer,candidates:[]}}),scope:scoped,list,bridge:{}}),/identity_mismatch/);
 const diagnosticError=await httpFailure(Response.json({code:"job_execution_index",error:"PRIVATE_FIXTURE_DO_NOT_PRINT"},{status:502}));
 assert.equal(errorProjection(diagnosticError).job_code,"job_execution_index");assert(!JSON.stringify(errorProjection(diagnosticError)).includes("PRIVATE_FIXTURE"));
 const artifactLimit=await httpFailure(Response.json({code:"job_detail_unavailable",error:"CircleCI job returned more than 100 artifacts; refusing an unbounded response."},{status:502}));
 assert.equal(errorProjection(artifactLimit).artifact_class,"v3_artifact_limit");
 const injectedArtifact=await httpFailure(Response.json({error:"CircleCI legacy artifact lookup unavailable. PRIVATE_FIXTURE_DO_NOT_PRINT"},{status:502}));
 assert.equal(errorProjection(injectedArtifact).artifact_class,undefined);
 const unknownJobError=await httpFailure(Response.json({code:"PRIVATE_FIXTURE_DO_NOT_PRINT"},{status:502}));assert.equal(errorProjection(unknownJobError).job_code,undefined);
 const diag=await diagnoseBinaryFailures({read:async p=>{if(p.includes("/runs/"))return run;throw diagnosticError;},scope:scoped,list,pins:[{job:hashId(c),operation:"details"}]});assert(diag.complete&&diag.results[0].failure.job_code==="job_execution_index");
 const partialCatalog=await inspectBinaryCatalog({read:async p=>{if(p.endsWith("/artifacts"))throw Object.assign(Error("http_502"),{category:"other_json"});return p.includes("/runs/")?run:jobBase;},rpc:async()=>{throw Error("must not execute")},scope:scoped,list,bridge:{}});
 assert.equal(partialCatalog.bounded_scan_complete,false);assert.equal(partialCatalog.failures[0].stage,"web_artifacts");assert.equal(partialCatalog.failures[0].identity_sha256,hashId(c));assert(!JSON.stringify(partialCatalog).includes(candidatePath));
 await assert.rejects(()=>inspectBinaryCatalog({read:async()=>{throw Error("http_429")},rpc:async()=>{},scope:scoped,list,bridge:{}}),/http_429/);
 await assert.rejects(()=>inspectBinaryCatalog({read:async()=>{throw Error("http_401")},rpc:async()=>{},scope:scoped,list,bridge:{}}),/http_401/);
 const apkPin={run:hashId(a),workflow:hashId(b),job:hashId(c),path:hashText(candidatePath),execution:0};
 const fakeBytes=Buffer.from([0x50,0x4b,0x03,0x04,1,2,3,4]);
 const apCalls=[];const fixtureFetch=async(url,o)=>{
  const u=new URL(url);apCalls.push({host:u.hostname,auth:Object.hasOwn(o.headers,"Circle-Token")});assert.equal(o.method,"GET");assert.equal(o.redirect,"manual");
  if(u.hostname==="circleci.com"){
   assert.equal(o.headers["Circle-Token"],pat);
   if(u.pathname.endsWith("/project/"+PROVIDER_SLUG))return Response.json({id:a,slug:PROVIDER_SLUG});
   if(u.pathname.endsWith("/jobs/"+c))return Response.json({id:c,project_id:a,job_number:7});
   if(u.pathname.endsWith("/job/7"))return Response.json({number:7,project:{slug:PROVIDER_SLUG},latest_workflow:{id:b}});
   if(u.pathname.endsWith("/7/artifacts"))return Response.json({items:[{path:candidatePath,node_index:0,url:"https://output.circle-artifacts.com/output/job/"+c+"/artifacts/0/file.apk"}],next_page_token:null});
  }
  if(u.hostname==="output.circle-artifacts.com"){assert.equal(o.headers["Circle-Token"],pat);return new Response(null,{status:302,headers:{location:"https://fixture.s3.amazonaws.com/file.apk?secret=DO_NOT_PRINT"}});}
  assert.equal(u.hostname,"fixture.s3.amazonaws.com");assert(!Object.hasOwn(o.headers,"Circle-Token"));return new Response(fakeBytes,{headers:{"content-length":String(fakeBytes.length),"accept-ranges":"bytes",etag:'"opaque"'}});
 };
 const ap=await verifyPinnedApk({read:async p=>p.includes("/runs/")?run:p.endsWith("/artifacts")?descriptors:jobBase,scope:scoped,list,pat,pin:apkPin,oracle:q=>directApkOracle({...q,fetcher:fixtureFetch})});
 assert.equal(ap.sha256,createHash("sha256").update(fakeBytes).digest("hex"));assert.equal(ap.bytes,8);assert.equal(ap.provider_requests,6);assert(!JSON.stringify(ap).includes("DO_NOT_PRINT"));assert(!JSON.stringify(ap).includes(candidatePath));
 await assert.rejects(()=>directApkOracle({pat,job:c,workflow:b,path:candidatePath,execution:0,fetcher:async(u,o)=>u.startsWith("https://fixture.s3.amazonaws.com")?new Response(fakeBytes,{headers:{"content-length":String(ORACLE_CAP+1)}}):fixtureFetch(u,o)}),/response_limit/);
 await assert.rejects(()=>directApkOracle({pat,job:c,workflow:b,path:candidatePath,execution:0,fetcher:async(u,o)=>u.startsWith("https://output.circle-artifacts.com")?new Response(null,{status:302,headers:{location:"https://example.org/file"}}):fixtureFetch(u,o)}),/identity_mismatch/);
 const blob=Buffer.from([0x50,0x4b,3,4,1,2,3,4,5,6,7,8]),ref={bytes:blob.length,sha256:createHash("sha256").update(blob).digest("hex")},etag='"zb1-'+"a".repeat(64)+'"';
 let redeemed=0,partial=0;
 const transferResponse=(start=0,native=false)=>new Response(blob.subarray(start),{status:start?206:200,headers:{"content-type":"application/octet-stream","content-length":String(blob.length-start),"x-znect-artifact-size":String(blob.length),"content-disposition":'attachment; filename="fixture.apk"',"accept-ranges":native?"none":"bytes",...(!native?{etag}:{}),...(start?{"content-range":"bytes "+start+"-"+(blob.length-1)+"/"+blob.length}:{})}});
 const transferFixture=async(url,o)=>{
  const u=new URL(url),token=o.headers.Authorization;
  if(!o.headers["Cloudflare-Workers-Version-Overrides"])return new Response(null,{status:404});
  if(token==="Bearer "+mcp)return new Response(null,{status:401});
  if(u.searchParams.get("project_id")==="e8-foreign-scope")return new Response(null,{status:404});
  if(u.pathname.endsWith("/ticket"))return Response.json({format:"native-post-v1",expires_in_seconds:60,ticket:"v1."+"a".repeat(16)+".fixture"},{status:201});
  if(u.pathname.endsWith("/redeem"))return ++redeemed===1?transferResponse(0,true):new Response(null,{status:409});
  if(o.headers.Range){if(o.headers["If-Range"]!==etag)return new Response(null,{status:409});return transferResponse(5);}
  partial++;return transferResponse();
 };
 // Native ReadableStream regression: cancel can depend on transport abort.
 const cancelControl=()=>({interrupted:new AbortController(),signal:new AbortController().signal});
 {
  const {interrupted,signal}=cancelControl();let observed=false;
  const stream=new ReadableStream({cancel(){return new Promise(resolve=>interrupted.signal.addEventListener("abort",()=>{observed=true;resolve();},{once:true}));}});
  await cancelTrialPrefix(stream.getReader(),interrupted,signal,1000);assert(observed&&interrupted.signal.aborted&&!stream.locked);
 }
 {
  const {interrupted,signal}=cancelControl(),stream=new ReadableStream({cancel(){return new Promise(()=>{});}});
  await assert.rejects(cancelTrialPrefix(stream.getReader(),interrupted,signal,25),/binary_cancel_timeout/);assert(interrupted.signal.aborted&&!stream.locked);
 }
 for(const overall of [false,true]){
  const {interrupted}=cancelControl(),all=new AbortController();if(overall)all.abort();
  const stream=new ReadableStream({cancel(){throw new DOMException("fixture","AbortError");}});
  const result=cancelTrialPrefix(stream.getReader(),interrupted,all.signal,1000);
  if(overall)await assert.rejects(result,/binary_stream_interrupted/);else await result;assert(!stream.locked&&interrupted.signal.aborted);
 }
 {
  const {interrupted,signal}=cancelControl(),stream=new ReadableStream({cancel(){throw Error("PRIVATE_FIXTURE_SECRET");}});
  await assert.rejects(cancelTrialPrefix(stream.getReader(),interrupted,signal,1000),{message:"binary_stream_interrupted"});assert(!stream.locked&&interrupted.signal.aborted);
 }
 assert.equal(safeCode(Error("binary_cancel_timeout")),"binary_cancel_timeout");
 const tr=await bridgeApkTrial({version:a,web,mcp,scope:scoped,job:c,path:candidatePath,execution:0,reference:ref,prefixBytes:5,pause:async()=>{},fetcher:transferFixture});
 assert.equal(tr.native_bytes,blob.length);assert.equal(tr.rest_resumed_bytes,7);assert.equal(tr.rest_sha256,ref.sha256);assert.equal(tr.native_one_use_http,409);assert.equal(tr.changed_validator_http,409);assert.equal(partial,1);assert.equal(tr.native_tested_this_run,true);
 const restFixture=async(url,o)=>{assert(!new URL(url).pathname.startsWith("/artifact-transfer/"),"REST-only must never issue/redeem a native ticket");return transferFixture(url,o);};
 const rest=await bridgeApkTrial({version:a,web,mcp,scope:scoped,job:c,path:candidatePath,execution:0,reference:ref,prefixBytes:5,pause:async()=>{},fetcher:restFixture,restOnly:true});
 assert.equal(rest.scope,"isolated_zero_traffic_rest_resume_only");assert.equal(rest.native_tested_this_run,false);assert.equal(rest.native_bytes,undefined);assert.equal(rest.rest_sha256,ref.sha256);assert.equal(rest.client_requests,6);assert.equal(rest.changed_validator_http,409);assert.equal(partial,2);
 const limited=async(url,o)=>{const u=new URL(url);if(o.headers["Cloudflare-Workers-Version-Overrides"]&&o.headers.Authorization==="Bearer "+web&&u.searchParams.get("project_id")===scoped.project_id)return Response.json({error:"artifact_quota_exhausted"},{status:429,headers:{"retry-after":"123"}});return restFixture(url,o);};
 const lpProgress={};try{await bridgeApkTrial({version:a,web,mcp,scope:scoped,job:c,path:candidatePath,execution:0,reference:ref,prefixBytes:5,pause:async()=>{},fetcher:limited,restOnly:true,progress:lpProgress});assert.fail("expected rate limit");}catch(e){assert.deepEqual(errorProjection(e),{code:"http_429",binary_http_code:"artifact_quota_exhausted",retry_after_seconds:123});assert.equal(lpProgress.step,"rest_prefix");}
 const early429=async()=>Response.json({code:"circleci_rate_limited"},{status:429,headers:{"retry-after":"77"}});
 try{await bridgeApkTrial({version:a,web,mcp,scope:scoped,job:c,path:candidatePath,execution:0,reference:ref,prefixBytes:5,pause:async()=>{},fetcher:early429,restOnly:true});assert.fail("expected early rate limit");}catch(e){assert.deepEqual(errorProjection(e),{code:"http_429",binary_http_code:"circleci_rate_limited",retry_after_seconds:77});}
 await assert.rejects(()=>bridgeApkTrial({version:a,web,mcp,scope:scoped,job:c,path:candidatePath,execution:0,reference:{...ref,bytes:ORACLE_CAP+1},prefixBytes:5,pause:async()=>{},fetcher:transferFixture}),/identity_mismatch/);
 const cq={operation:"web_staging_catalog_v2",request_id:CATALOG_V2_ID,source_sha:SOURCE};assert.equal(requestShape(cq),cq);assert.throws(()=>requestShape({...cq,request_id:BINARY_CATALOG_ID}));assert.throws(()=>requestShape({operation:"web_staging_binary_catalog",request_id:BINARY_CATALOG_ID,source_sha:SOURCE}));
 const items=Array.from({length:121},(_,i)=>({id:"row-"+i,path:"PRIVATE_FIXTURE/"+i+".txt",execution:0,size:i})),snap2="d".repeat(64);
 const page2=q=>{const off=q.catalog_offset,end=Math.min(off+40,items.length);if(q.catalog_snapshot&&q.catalog_snapshot!==snap2)throw Error("http_409");return {...base,artifacts:items.slice(off,end),artifact_catalog:{format:"artifact-catalog-v2",snapshot:snap2,offset:off,end_offset:end,next_offset:end<items.length?end:null,page_limit:40,observed_total:items.length,source_observed_rows:items.length,excluded_rows:0,coverage:"provider_response_observed",provider_pagination_verified:false,provider_catalog_complete:false,stateless_refetch:true,selection_authority:false},artifact_transfer:{format:"descriptor-v1",raw_binary_in_mcp:false,candidates:[]}};};
 const read2=async(p,q)=>p.includes("/runs/")?run:p.endsWith("/artifacts")?page2(q):jobBase;
 const cat2=await verifyCatalogV2({read:read2,rpc:async(n,q)=>page2(q),scope:scoped,list,pin:hashId(c)});assert(cat2.pages===4&&cat2.observed_rows===121&&cat2.complete_observed_view&&cat2.wrong_snapshot_http===409&&!cat2.provider_pagination_verified&&!JSON.stringify(cat2).includes("PRIVATE_FIXTURE"));
 await assert.rejects(()=>verifyCatalogV2({read:read2,rpc:async(n,q)=>({...page2(q),job_id:a}),scope:scoped,list,pin:hashId(c)}),/identity_mismatch/);
 await assert.rejects(()=>verifyCatalogV2({read:read2,rpc:async(n,q)=>page2(q),scope:scoped,list,pin:hashId(c),maxPages:1}),/no_evidence/);
 const oracleRows=[["id","fixture/a",null,0],["id2","fixture/b",null,1]];
 const oracleFetch=async(url,o)=>{const u=new URL(url);assert.equal(u.origin,"https://circleci.com");assert.equal(o.method,"GET");assert.equal(o.redirect,"error");assert.equal(o.headers["Circle-Token"],pat);
 if(u.pathname.endsWith("/project/"+PROVIDER_SLUG))return Response.json({id:a,slug:PROVIDER_SLUG});
 if(u.pathname.endsWith("/jobs/"+c))return Response.json({id:c,project_id:a,job_number:7});
 if(u.pathname.endsWith("/job/7"))return Response.json({number:7,project:{slug:PROVIDER_SLUG},latest_workflow:{id:b}});
 assert(u.pathname.endsWith("/7/artifacts"));return Response.json({items:[{path:u.searchParams.has("page-token")?"fixture/b":"fixture/a",node_index:u.searchParams.has("page-token")?1:0,url:"https://output.circle-artifacts.com/fixture"}],next_page_token:u.searchParams.has("page-token")?null:"opaque"});
 };
 const oracleProof=await compareProviderCatalog({pat,job:c,workflow:b,observed:oracleRows,fetcher:oracleFetch});assert(oracleProof.exact_identity_set_matches&&oracleProof.provider_pages===2&&oracleProof.provider_end_observed&&!oracleProof.download_authority&&!JSON.stringify(oracleProof).includes("fixture/a"));
 const oracleMismatch=await compareProviderCatalog({pat,job:c,workflow:b,observed:[["id","fixture/a",null,null]],fetcher:oracleFetch});assert(!oracleMismatch.exact_identity_set_matches&&oracleMismatch.bridge_missing_execution===1);
 await assert.rejects(()=>compareProviderCatalog({pat,job:c,workflow:b,observed:oracleRows,fetcher:async(url,o)=>url.includes("/artifacts")?Response.json({items:[],next_page_token:"repeat"}):oracleFetch(url,o)}),/identity_mismatch/);
 await assert.rejects(()=>verifyCatalogV2({read:read2,rpc:async(n,q)=>page2(q),scope:scoped,list,pin:hashId(c),requireCorroborated:true}),/identity_mismatch/);
 const confirmedPage=q=>{const x=page2(q);return {...x,artifact_catalog:{...x.artifact_catalog,provider_pagination_verified:true,coverage:"provider_pagination_end_observed"},artifact_transfer:{...x.artifact_transfer,candidates:x.artifacts.map(y=>({artifact_path:y.path,execution:y.execution,size_bytes:y.size}))}};};
 const confirmedRead=async(p,q)=>p.endsWith("/artifacts")?confirmedPage(q):read2(p,q);
 const confirmed=await verifyCatalogV2({read:confirmedRead,rpc:async(n,q)=>confirmedPage(q),scope:scoped,list,pin:hashId(c),requireCorroborated:true,oracle:async()=>({provider_end_observed:true,exact_identity_set_matches:true})});
 assert(confirmed.provider_pagination_verified&&confirmed.descriptors_observed===121&&confirmed.complete_observed_view);
 await assert.rejects(()=>verifyCatalogV2({read:confirmedRead,rpc:async(n,q)=>confirmedPage(q),scope:scoped,list,pin:hashId(c),requireCorroborated:true,oracle:async()=>({provider_end_observed:true,exact_identity_set_matches:false})}),/identity_mismatch/);
 const census=await verifyCatalogV2({read:confirmedRead,scope:scoped,list:{runs:[]},pin:hashId(c),requireCorroborated:true,metadataOnly:true,exactJob:{id:c,workflow:b}});
 assert.equal(census.scope,"exact_existing_job_size_census");assert.equal(census.pages,4);assert.equal(census.web_mcp_pages_identical,null);assert.equal(census.wrong_snapshot_http,null);assert.equal(census.size_census.known_size_rows,121);assert.equal(census.size_census.eligible_multi_gb_rows,0);assert.equal(census.size_census.download_authority,false);assert(!JSON.stringify(census).includes("PRIVATE_FIXTURE"));
 await assert.rejects(()=>verifyCatalogV2({read:read2,scope:scoped,list,pin:hashId(c),requireCorroborated:true,metadataOnly:true,exactJob:{id:c,workflow:b}}),/identity_mismatch/);
 await assert.rejects(()=>verifyCatalogV2({read:confirmedRead,rpc:async()=>{throw Error("must not call");},scope:scoped,list,pin:hashId(c),requireCorroborated:true,metadataOnly:true,exactJob:{id:c,workflow:b}}),/invalid_request/);
 await assert.rejects(()=>verifyCatalogV2({read:async(p,q)=>{if(!p.endsWith("/artifacts"))return read2(p,q);const x=confirmedPage(q);x.artifacts=x.artifacts.slice(0,39);x.artifact_transfer.candidates=x.artifact_transfer.candidates.slice(0,39);x.artifact_catalog.end_offset=q.catalog_offset+x.artifacts.length;x.artifact_catalog.next_offset=x.artifact_catalog.end_offset;return x;},scope:scoped,list:{runs:[]},pin:hashId(c),requireCorroborated:true,metadataOnly:true,exactJob:{id:c,workflow:b}}),/identity_mismatch/);
 const emptyCensus=await verifyCatalogV2({read:async(p,q)=>{if(!p.endsWith("/artifacts"))return read2(p,q);const x=confirmedPage(q);x.artifact_transfer.candidates=[];return x;},scope:scoped,list:{runs:[]},pin:hashId(c),requireCorroborated:true,metadataOnly:true,exactJob:{id:c,workflow:b}});assert.equal(emptyCensus.descriptors_observed,0);assert.equal(emptyCensus.size_census.known_size_rows,121);assert.equal(emptyCensus.size_census.eligible_multi_gb_rows,0);
 const sizes=summarizeCatalogSizes([["a","PRIVATE_A",null,0],["b","PRIVATE_B",2000000000,0],["c","PRIVATE_C",3000000001,0]],[["PRIVATE_A",0,null],["PRIVATE_B",0,2000000000]],hashText);assert.equal(sizes.unknown_size_rows,1);assert.equal(sizes.known_multi_gb_rows,2);assert.equal(sizes.eligible_multi_gb_rows,1);assert.equal(sizes.above_transfer_cap_rows,1);assert.equal(sizes.candidates[0].path_sha256,hashText("PRIVATE_B"));assert(!JSON.stringify(sizes).includes("PRIVATE_B"));
 assert.equal(summarizeCatalogSizes([["a","p",2000000000,null]],[["p",null,2000000000]],hashText).eligible_multi_gb_rows,0);assert.throws(()=>summarizeCatalogSizes([["a","p",1,0]],[["p",0,2]],hashText),/identity_mismatch/);assert.throws(()=>summarizeCatalogSizes([["a","p",1,0],["b","p",1,0]],[["p",0,1]],hashText),/identity_mismatch/);
 const pinned=await verifyCatalogV2({read:confirmedRead,rpc:async(n,q)=>confirmedPage(q),scope:scoped,list:{runs:[]},pin:hashId(c),requireCorroborated:true,oracle:async()=>({provider_end_observed:true,exact_identity_set_matches:true}),exactJob:{id:c,workflow:b}});assert(pinned.run_details_read===0&&pinned.discovery==="exact_prior_provider_status"&&pinned.observed_rows===121);
 await assert.rejects(()=>verifyCatalogV2({read:confirmedRead,rpc:async(n,q)=>confirmedPage(q),scope:scoped,list:{runs:[]},pin:hashId(c),exactJob:{id:a,workflow:b}}),/identity_mismatch/);
 await assert.rejects(()=>verifyCatalogV2({read:confirmedRead,rpc:async(n,q)=>confirmedPage(q),scope:scoped,list:{runs:[]},pin:hashId(c),exactJob:{id:c,workflow:a}}),/identity_mismatch/);
 const aq={operation:"web_staging_apk_oracle",request_id:APK_ORACLE_ID,source_sha:SOURCE};assert.equal(requestShape(aq),aq);assert.throws(()=>requestShape({...aq,request_id:TRIAL_ID}));assert.equal(hashId(APK_JOB.id),APK_PIN.job);assert.equal(hashId(APK_JOB.workflow),APK_PIN.workflow);
 const pinnedAp=await verifyPinnedApk({read:async p=>p.endsWith("/artifacts")?descriptors:jobBase,scope:scoped,list:{runs:[]},pat,pin:apkPin,exactJob:{id:c,workflow:b},oracle:q=>directApkOracle({...q,fetcher:fixtureFetch})});
 assert.equal(pinnedAp.sha256,ap.sha256);
 await assert.rejects(()=>verifyPinnedApk({read:async()=>{throw Error("must not fetch");},scope:scoped,list:{runs:[]},pat,pin:apkPin,exactJob:{id:a,workflow:b}}),/identity_mismatch/);
 await assert.rejects(()=>verifyPinnedApk({read:async()=>{throw Error("must not fetch");},scope:scoped,list:{runs:[]},pat,pin:apkPin,exactJob:{id:c,workflow:a}}),/identity_mismatch/);
 assert.equal(safeCode(Error("binary_stream_interrupted")),"binary_stream_interrupted");assert.equal(safeCode(Error("binary_digest_mismatch")),"binary_digest_mismatch");assert.equal(safeCode(Error("SECRET_PRIVATE_BODY")),"probe_failed");
 for(const options of [{apkTrialVersion:"wrong",restOnly:true,batchCensus:true},{apkTrialVersion:P2_BINARY_VERSION,restOnly:false,batchCensus:true},{apkTrialVersion:P2_BINARY_VERSION,restOnly:true,batchCensus:false},{apkTrialVersion:P2_BINARY_VERSION,restOnly:true,batchCensus:true,p2:true}]){let calls=0;const r=await acceptance({pat,exact:true,p2Binary:true,call:async()=>{calls++;throw Error("must not fetch");},...options});assert.equal(calls,0);assert.equal(r.failure.code,"invalid_request");assert.equal(r.source_sha,P2_SOURCE);assert.equal(r.request_id,P2_BINARY_ID);}
 {let calls=0;const r=await acceptance({pat,exact:true,p2Binary:true,apkTrialVersion:P2_BINARY_VERSION,restOnly:true,batchCensus:true,call:async()=>{calls++;return {service:"znect-ci-bridge-public",status:"ok",configured_source_sha:SOURCE,legacy_backend:"not_configured"};}});assert.equal(calls,1);assert.equal(r.failure.code,"wrong_runtime");assert.equal(r.source_sha,P2_SOURCE);}
 await p3LogSelfTest();const p3q={operation:"web_staging_p3_log",request_id:P3_LOG_ID,source_sha:P2_SOURCE};assert.equal(requestShape(p3q),p3q);assert.throws(()=>requestShape({...p3q,request_id:P2_ID}));
 await p2CoreSelfTest();const pq={operation:"web_staging_p2",request_id:P2_ID,source_sha:P2_SOURCE};assert.equal(requestShape(pq),pq);assert.throws(()=>requestShape({...pq,source_sha:SOURCE}));
 const current={operation:"web_staging_deadline",request_id:DEADLINE_ID,source_sha:DEADLINE_SOURCE};
 assert.equal(requestShape(current),current);
 for(const q of [{...current,request_id:P2_ID},{...current,source_sha:P2_SOURCE},{...current,extra:true}])assert.throws(()=>requestShape(q));
 for(const opts of [{p2:false},{exact:false},{p3Log:true},{p2Binary:true},{apkTrialVersion:P2_BINARY_VERSION},{batchCensus:true},{catalogV2:true},{restOnly:true}]){
  let calls=0;const r=await acceptance({pat,exact:true,p2:true,deadline:true,call:async()=>{calls++;throw Error("must not fetch");},...opts});
  assert.equal(calls,0);assert.equal(r.failure.code,"invalid_request");assert.equal(r.source_sha,DEADLINE_SOURCE);
 }
 {let calls=0;const r=await acceptance({pat,exact:true,p2:true,deadline:true,call:async()=>{calls++;return {service:"znect-ci-bridge-public",status:"ok",configured_source_sha:P2_SOURCE,legacy_backend:"not_configured"};}});
 assert.equal(calls,1);assert.equal(r.failure.code,"wrong_runtime");assert.equal(r.request_id,DEADLINE_ID);assert.equal(r.source_sha,DEADLINE_SOURCE);}
 for(const opts of [{apkTrialVersion:P2_BINARY_VERSION},{restOnly:false},{batchCensus:false},{p2:true},{p2Binary:true},{p3Log:true},{deadline:true},{catalogV2:true},{exact:false}]){
  let calls=0;const r=await acceptance({pat,exact:true,deadlineBinary:true,apkTrialVersion:DEADLINE_BINARY_VERSION,restOnly:true,batchCensus:true,call:async()=>{calls++;throw Error("must not fetch");},...opts});
  assert.equal(calls,0);assert.equal(r.failure.code,"invalid_request");assert.equal(r.source_sha,DEADLINE_SOURCE);assert.equal(r.request_id,DEADLINE_BINARY_ID);
 }
 {let calls=0;const r=await acceptance({pat,exact:true,deadlineBinary:true,apkTrialVersion:DEADLINE_BINARY_VERSION,restOnly:true,batchCensus:true,call:async()=>{calls++;return {service:"znect-ci-bridge-public",status:"ok",configured_source_sha:P2_SOURCE,legacy_backend:"not_configured"};}});
 assert.equal(calls,1);assert.equal(r.failure.code,"wrong_runtime");assert.equal(r.source_sha,DEADLINE_SOURCE);assert.equal(r.request_id,DEADLINE_BINARY_ID);}
 {redeemed=0;const before=partial;const only=await bridgeApkTrial({version:a,web,mcp,scope:scoped,job:c,path:candidatePath,execution:0,reference:ref,prefixBytes:5,pause:async()=>{},fetcher:transferFixture,nativeOnly:true});assert.equal(only.scope,"isolated_zero_traffic_native_only");assert.equal(only.native_bytes,blob.length);assert.equal(only.native_sha256,ref.sha256);assert.equal(only.native_one_use_http,409);assert.equal(only.client_requests,6);assert.equal(partial,before);assert.equal(only.rest_resumed_bytes,undefined);}
 for(const opts of [{apkTrialVersion:P2_BINARY_VERSION},{restOnly:true},{batchCensus:true},{p2:true},{deadline:true},{deadlineBinary:true},{catalogV2:true},{exact:false}]){let calls=0;const r=await acceptance({pat,exact:true,finalNative:true,apkTrialVersion:DEADLINE_BINARY_VERSION,call:async()=>{calls++;throw Error("must not fetch");},...opts});assert.equal(calls,0);assert.equal(r.failure.code,"invalid_request");}
 {let calls=0;const r=await acceptance({pat,exact:true,finalNative:true,apkTrialVersion:DEADLINE_BINARY_VERSION,call:async()=>{calls++;return {service:"znect-ci-bridge-public",status:"ok",product_version:"2.0.0",configured_source_sha:P2_SOURCE,legacy_backend:"not_configured"};}});assert.equal(calls,1);assert.equal(r.failure.code,"wrong_runtime");assert.equal(r.request_id,FINAL_NATIVE_ID);}
 console.log("Final native-only transfer and exact-runtime fixtures PASS");
 console.log("Deadline binary exact version, conflicting-mode and stale-runtime fixtures PASS");
 console.log("Deadline current grant, conflicting-mode and stale-runtime fixtures PASS");
 console.log("E9 scoped central receipt, discovery, pinned catalog, APK oracle and safe binary diagnostics fixtures PASS");
}
export async function runFinalNativePreview(version,pat){return acceptance({pat,call:client(),exact:true,apkTrialVersion:version,finalNative:true});}
export async function runBinaryPreview(version,pat,{restOnly=false,batchCensus=false,p2Binary=false,deadlineBinary=false}={}){return acceptance({pat,call:client(),exact:true,apkTrialVersion:version,restOnly,batchCensus,p2Binary,deadlineBinary});}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)try{
 if(process.argv[2]==="--self-test")await selfTest();
 else{
  check(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1","invalid_request");
  const raw=readFileSync(".github/znect-cloudflare-request.json","utf8");
  const request=JSON.parse(raw);
  if(["web_staging_central_v2","web_staging_central_v2_discover"].includes(request?.operation)){
   const approval=".github/cibridge-central-2-approval.json";
   const previous=execFileSync("git",["show","HEAD^:"+approval],{encoding:"utf8",timeout:10000,maxBuffer:16384});
   const current=readFileSync(approval,"utf8");
   check(previous===current&&current===raw,"invalid_request");
   const q=(request.operation==="web_staging_central_v2_discover"?validateCentralDiscoveryGrant:validateCentralGrant)(request);
   if(process.argv[2]==="--validate-request")console.log("P5_CENTRAL_V2_REQUEST_VALIDATED");
   else{check(process.argv.length===2,"invalid_request");const r=await acceptance({pat:process.env.CIRCLECI_ACCEPTANCE_TOKEN,call:client(),exact:true,centralGrant:q});console.log("P5_CENTRAL_V2_RECEIPT "+JSON.stringify(r));if(!r.complete)process.exitCode=1;}
  }else{
   const q=requestShape(request);check(q.operation==="web_staging_deadline","invalid_request");
   if(process.argv[2]==="--validate-request")console.log("P2_DEADLINE_REQUEST_VALIDATED");
   else{check(process.argv.length===2,"invalid_request");const r=await acceptance({pat:process.env.CIRCLECI_ACCEPTANCE_TOKEN,call:client(),exact:true,p2:true,deadline:true});console.log("P2_DEADLINE_HOSTED_RECEIPT "+JSON.stringify(r));if(!r.complete)process.exitCode=1;}
  }
 }
}catch(e){console.error("E6_WEB_STAGING_FAILED "+safeCode(e));process.exitCode=1;}
