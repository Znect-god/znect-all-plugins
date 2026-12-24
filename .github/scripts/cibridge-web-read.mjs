// Protected operator transport for the existing Cibridge 1.0.0 Web API.
// Never publishes raw private CI output, tokens, arbitrary paths or identifiers.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { readCacheReports, cacheDiagnosticsSelfTest, readLegacySmokeReport, legacySmokeSelfTest, isLegacyNativeRun, readLegacyNativeReport, legacyNativeSelfTest } from "./cibridge-cache-diagnostics.mjs";
const RUNTIME="41eaae218266f994867aa947437d132e7a9634ee";
const HEALTH_PROBE_REQUEST=Object.freeze({operation:"web_health_probe",request_id:"cibridge-web-health-probe-20261224-03",source_sha:RUNTIME});
const ORIGIN="https://znect-ci-bridge-public-candidate.znect699.workers.dev";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH=/^[0-9a-f]{64}$/;
const STONE_FACES_JOB_SHA256="66c802d2d5a4cd46a839e0bc4356f771a4769a3301b6c0998e7098f3a7299038";
// Fresh, exact read-only grant for E8; never repurpose historical requests.
const CENTRAL_REQUEST=Object.freeze({"operation":"web_cibridge_receipt","request_id":"cibridge-web-read-20261206-155400","source_sha":"32b18c7ac1b18e43fbdd69fde8b4be2838c90745","recipe_sha256":"14fcd57bbfcd26aa34bdabdb2b15c00d6a16ffa4186d7b9fbe52855dbb4f8cae","workflow_sha256":"75fa2ae06d5c1847d64235ebd2dbb24adea8b81277c851644e60708bc7bb54cb","job_sha256":"9aebb99a21c6804c3651c4521eba7697642bda44cbdfe97451a0c210265577eb","not_before":"2026-12-06T15:47:23Z","not_after":"2026-12-06T15:54:00Z"});
const CENTRAL_SOURCE=Object.freeze({"source_commit":"fe0227b463dbe2673d34e06ebffdab6713d38869","source_tree":"b5472f143a71ec72feef2e84e5f58ef0e0e5bee9","source_subtree":"2ac6ce1891886e1d9e3e9f523299ddb1466127e5","image":"node@sha256:7c400d78797d8cbe3f6bb21d2227b86af4cd24b0014cc9f62ff989cc16de988e"});
const CENTRAL_REQUEST_HASH="40f7300ae1f30bd319b0d55de1b3fc3bc45018b900e73377599cf075efa2ac69";
const CENTRAL_STAGES=Object.freeze(["stage_standard","stage_mcp","standard_lock","mcp_lock","combined_install","combined_check","combined_bundle","public_bundle","combined_scheduled_fixture","public_session_fixture","public_persistence_fixture","direct_log_node","direct_artifact_node","direct_log_worker","direct_cli_https","standard_install","standard_check","standard_bundle","standard_scheduled_fixture","mcp_install","mcp_check"]);
const CENTRAL_CHECKS=Object.freeze(["credentials","mounts","network","nonroot","privileges","resources"]);
const CENTRAL_LOCKS=Object.freeze([
 {edition:"combined",packages:248,lock_sha256:"1d823f0871ca1b663d7f2d31468a3ae18c5c8f708068d3d8da46444021f755ca"},
 {edition:"standard",packages:157,lock_sha256:"785fc754bb2915bb5df3c4dfafa27e1e6afd673036809eb7032a1449303c4125"},
 {edition:"mcp",packages:40,lock_sha256:"d30e6bc60fc48551fcd468cffa1a62ccb221991d821748985605cf380e7ab7bf"}
]);
function verifyCentralSummary(value,hash){
 const need=(v)=>{if(!v)throw Error("central_summary_invalid");};
 need(value&&value.schema_version===1&&value.scope==="cibridge-central-acceptance-only"&&value.status==="passed"&&value.stage==="complete"&&
      typeof value.recipe_sha==="string"&&/^[a-f0-9]{40}$/.test(value.recipe_sha)&&hash(value.recipe_sha)===CENTRAL_REQUEST.recipe_sha256&&
      typeof value.request_id==="string"&&/^cibridge-acceptance-[0-9]{8}-[0-9]{6}$/.test(value.request_id)&&hash(value.request_id)===CENTRAL_REQUEST_HASH&&
      Object.entries(CENTRAL_SOURCE).every(([k,v])=>value[k]===v));
 need(value.node==="v22.23.5"&&value.npm==="10.9.9"&&value.checks&&Object.keys(value.checks).sort().join(",")===CENTRAL_CHECKS.join(",")&&Object.values(value.checks).every(v=>v===true));
 need(Array.isArray(value.stages)&&value.stages.length===CENTRAL_STAGES.length&&value.stages.every((s,i)=>s?.id===CENTRAL_STAGES[i]&&s.status==="passed"&&s.exit_code===0&&Object.keys(s).sort().join(",")==="exit_code,id,status"));
 need(Array.isArray(value.locks)&&value.locks.length===CENTRAL_LOCKS.length&&value.locks.every((s,i)=>Object.entries(CENTRAL_LOCKS[i]).every(([k,v])=>s?.[k]===v)));
 const c=value.cache;
 need(c&&Number.isSafeInteger(c.files)&&c.files>0&&c.files<=50000&&Number.isSafeInteger(c.bytes)&&c.bytes>0&&c.bytes<=1073741824&&HASH.test(c.sha256||""));
 need(value.deployment_performed===false&&["dependency_audit","live_scheduled_delivery","browser_acceptance"].every(k=>value[k]==="not_run"));
 return {status:"passed",stage_count:CENTRAL_STAGES.length,isolation_checks:6,lock_editions:3,lock_hashes_verified:true,source_verified:true,recipe_verified:true,request_verified:true,cache:{files:c.files,bytes:c.bytes,sha256:c.sha256},node:value.node,npm:value.npm,dependency_audit:"not_run",browser_acceptance:"not_run",live_scheduled_delivery:"not_run",deployment_performed:false};
}
async function readCentralSummary(read,scope,m,status,hash){
 const path="/api/v1/jobs/"+m.id;
 const need=v=>{if(!v)throw Error("central_artifact_identity");};
 const identity=v=>v?.job_id===m.id&&v.project_id===scope.project_id&&v.connection_id===scope.connection_id&&v.read_only===true&&v.response_truncated!==true;
 need(["success","succeeded"].includes(status));
 const catalog=await read(path+"/artifacts");
 need(identity(catalog)&&Array.isArray(catalog.artifacts));
 const hits=catalog.artifacts.filter(a=>typeof a.path==="string"&&/^(?:[0-9]+\/)?cibridge-acceptance-report\/summary\.json$/.test(a.path));
 need(hits.length===1&&!hits[0].url&&!hits[0].download_url);
 const a=hits[0];
 need(a.execution===undefined||a.execution===null||(Number.isSafeInteger(a.execution)&&a.execution>=0&&a.execution<=10000));
 const params={artifact_path:a.path,max_chars:16000,...(Number.isSafeInteger(a.execution)?{execution:a.execution}:{})};
 const v=await read(path+"/artifact",params);
 need(identity(v)&&v.artifact_path===a.path&&(params.execution===undefined||v.execution===params.execution)&&v.truncated===false&&typeof v.content==="string"&&v.content.length>0&&v.content.length<=16000);
 let summary;try{summary=JSON.parse(v.content);}catch{throw Error("central_summary_invalid");}
 return {...verifyCentralSummary(summary,hash),summary_sha256:hash(v.content)};
}
const CORE_PIN=Object.freeze({"recipe":"79e5014c89ca16b722231bd99473682cb6a9f7d9","workflow":"fc448ac6-f1ea-4c80-a7e6-515a9f42f75e","job":"8b60001b-275a-47ed-81c7-c0ba0dec3aec","request":"runtime-icore-regression-20261206-190406","source":"4c05e307e22d1e895d1857a714aa5419986e9a4d","tree":"9de21a855631c2d962b3b11afde83932c2e4e2a6","files":91,"bytes":882964});

function isCoreReceipt(q,hash){
 return q.operation==="web_job_read"&&q.recipe_sha256===hash(CORE_PIN.recipe)&&q.workflow_sha256===hash(CORE_PIN.workflow)&&q.job_sha256===hash(CORE_PIN.job);
}
function verifyCoreReceipt(v){
 const need=x=>{if(!x)throw Error("artifact_identity");};
 const n=x=>Number.isSafeInteger(x)&&x>=0&&x<=10000000;
 need(v?.schema_version===1&&v.scope==="icore-regression-only"&&v.test_scope==="full-regression"&&v.request_id===CORE_PIN.request&&v.recipe_sha===CORE_PIN.recipe&&v.source_commit===CORE_PIN.source&&v.source_tree===CORE_PIN.tree&&v.status==="passed"&&v.stage==="complete"&&v.isolation_passed===7&&!Object.hasOwn(v,"error"));
 const a=v.source_receipt,r=v.regression;
 need(a?.verified===true&&a.files===CORE_PIN.files&&a.bytes===CORE_PIN.bytes&&r&&n(r.tests)&&r.tests>0&&r.skipped===0&&r.exit_code===0&&r.source_tree_unchanged===true&&n(r.elapsed_ms));
 need(["failures","errors"].every(k=>!Object.hasOwn(r,k)||r[k]===0));
 need(Array.isArray(r.failure_fingerprints)&&r.failure_fingerprints.length===0&&Array.isArray(r.diagnostic_categories)&&r.diagnostic_categories.length===0&&r.diagnostic_window_truncated===false);
 return {status:"passed",test_scope:"full-regression",tests:r.tests,skipped:0,exit_code:0,elapsed_ms:r.elapsed_ms,isolation_checks:7,source_verified:true,source_tree_unchanged:true,files:a.files,bytes:a.bytes,failures:Object.hasOwn(r,"failures")?r.failures:null,errors:Object.hasOwn(r,"errors")?r.errors:null};
}
async function readCoreReceipt(read,scope,m,status,hash){
 const need=x=>{if(!x)throw Error("artifact_identity");};
 const path="/api/v1/jobs/"+m.id,identity=v=>v?.job_id===m.id&&v.project_id===scope.project_id&&v.connection_id===scope.connection_id&&v.read_only===true&&v.response_truncated!==true;
 need(m.id===CORE_PIN.job&&["success","succeeded"].includes(status));
 const a=await read(path+"/artifacts");need(identity(a)&&Array.isArray(a.artifacts)&&a.artifacts.length<=1000);
 const hits=a.artifacts.filter(x=>typeof x.path==="string"&&/^(?:[0-9]{1,6}\/)?icore-regression-report\/summary\.json$/.test(x.path));
 need(hits.length===1&&!hits[0].url&&!hits[0].download_url);
 const row=hits[0];need(row.execution===null||row.execution===undefined||Number.isSafeInteger(row.execution)&&row.execution>=0&&row.execution<=10000);
 const p={artifact_path:row.path,max_chars:16000,...(Number.isSafeInteger(row.execution)?{execution:row.execution}:{})},v=await read(path+"/artifact",p);
 need(identity(v)&&v.artifact_path===row.path&&(p.execution===undefined||v.execution===p.execution)&&v.truncated===false&&typeof v.content==="string"&&v.content.length>0&&v.content.length<=16000);
 let summary;try{summary=JSON.parse(v.content);}catch{throw Error("artifact_identity");}
 return {...verifyCoreReceipt(summary),summary_sha256:hash(v.content)};
}
async function coreReceiptSelfTest(){
 const p=CORE_PIN,summary={schema_version:1,scope:"icore-regression-only",test_scope:"full-regression",request_id:p.request,recipe_sha:p.recipe,source_commit:p.source,source_tree:p.tree,status:"passed",stage:"complete",isolation_passed:7,source_receipt:{verified:true,files:p.files,bytes:p.bytes},regression:{tests:321,skipped:0,exit_code:0,elapsed_ms:100,source_tree_unchanged:true,failure_fingerprints:[],diagnostic_categories:[],diagnostic_window_truncated:false}};
 const check=x=>{if(!x)throw Error("self_test_failed");};
 check(verifyCoreReceipt(summary).tests===321);
 const mutations=[{...summary,source_tree:"0".repeat(40)},{...summary,request_id:"wrong"},{...summary,recipe_sha:"0".repeat(40)},{...summary,isolation_passed:6},{...summary,status:"failed"},{...summary,source_receipt:{...summary.source_receipt,files:90}},...[{skipped:1},{exit_code:false},{tests:0},{failures:1},{errors:1},{source_tree_unchanged:false},{failure_fingerprints:[{}]},{diagnostic_categories:["network_denied"]}].map(x=>({...summary,regression:{...summary.regression,...x}}))];
 for(const x of mutations){let rejected=false;try{verifyCoreReceipt(x);}catch(e){rejected=e.message==="artifact_identity";}check(rejected);}
 const scope={project_id:"znect-build",connection_id:"circleci-main"},base={...scope,job_id:p.job,read_only:true},row={path:"0/icore-regression-report/summary.json",execution:0},hash=x=>"a".repeat(64);
 const read=async(path,q)=>path.endsWith("/artifacts")?{...base,artifacts:[row]}:{...base,artifact_path:q.artifact_path,execution:0,truncated:false,content:JSON.stringify(summary)};
 check((await readCoreReceipt(read,scope,{id:p.job},"success",hash)).tests===321);
 for(const variant of ["wrong_job","truncated","duplicate","failed"]){let rejected=false;try{await readCoreReceipt(async(path,q)=>{const v=await read(path,q);return variant==="duplicate"&&path.endsWith("/artifacts")?{...v,artifacts:[row,row]}:variant==="truncated"&&path.endsWith("/artifact")?{...v,truncated:true}:v;},scope,{id:variant==="wrong_job"?"wrong":p.job},variant==="failed"?"failed":"success",hash);}catch(e){rejected=e.message==="artifact_identity";}check(rejected);}
 return "Core receipt 20/20";
}

function requestShape(q){
 if(q?.operation==="web_health_probe"){
  if(Object.keys(q).sort().join(",")!=="operation,request_id,source_sha"||
     q.request_id!==HEALTH_PROBE_REQUEST.request_id||q.source_sha!==RUNTIME)throw Error("invalid_request");
  return q;
 }
 if(q?.operation==="web_cibridge_receipt"){
  if(Object.keys(q).sort().join(",")!==Object.keys(CENTRAL_REQUEST).sort().join(",")||!Object.entries(CENTRAL_REQUEST).every(([k,v])=>q[k]===v))throw Error("invalid_request");
  return q;
 }
 const keys="job_sha256,not_after,not_before,operation,recipe_sha256,request_id,source_sha,workflow_sha256";
 const date=s=>typeof s==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s.replace("Z",".000Z");
 if(!q||typeof q!=="object"||Object.keys(q).sort().join(",")!==keys||q.operation!=="web_job_read"||!/^cibridge-web-read-\d{8}-\d{6}$/.test(q.request_id)||q.source_sha!==RUNTIME||![q.recipe_sha256,q.workflow_sha256,q.job_sha256].every(x=>typeof x==="string"&&HASH.test(x))||!date(q.not_before)||!date(q.not_after)||Date.parse(q.not_after)<=Date.parse(q.not_before)||Date.parse(q.not_after)-Date.parse(q.not_before)>3600000)throw Error("invalid_request");
 return q;
}
function causes(s){
 const rules=[["timeout",/context deadline exceeded|timed out|No output has been received/i],["image",/failed to resolve source metadata|pull access denied/i],["host_packages",/Failed to fetch|Unable to locate package|does not have a Release file/i],["input_archive",/download unavailable or archive hash mismatch/i],["gradle_input",/Dependency verification failed|No cached version .*available for offline mode|Could not resolve all files/i],["approval",/OPENMW_NATIVE_GATE_CLOSED|central execution gate closed/i],["disk",/OPENMW_DISK_SPACE_INSUFFICIENT|No space left on device/i],["tools",/OPENMW_HOST_TOOL_MISSING|command not found/i],["integrity",/(?:hash|digest|checksum|sha256)[^\n]*mismatch|LOCK_MISMATCH/i],["download",/HTTP[^\n]{0,80}\b(?:429|50[0234])\b|error: downloading/i],["link",/undefined reference|undefined symbol|cannot find -l/i],["include",/fatal error:.*(?:file not found|No such file)|cannot find package/i],["memory",/out of memory|oom-kill|killed signal terminated program/i],["native_compile",/(?:fatal error|error):[^\n]*|ninja: build stopped|make(?:\[\d+\])?: \*\*\*/i],["gradle_failure",/BUILD FAILED|FAILURE: Build failed/i],["permission",/Permission denied|Operation not permitted/i],["network",/Temporary failure resolving|Could not resolve host|Connection refused/i],["docker",/Error response from daemon|failed to solve/i]];
 return rules.filter(([,re])=>re.test(s)).map(([k])=>k);
}
function stoneFacesFailureClass(s){
 const rules=[
  ["command_guard",/one-shot command (?:parent SHA mismatch|subject mismatch|commit is outside|is outside its bounded UTC authorization window)/i],
  ["provider_actor",/provider actor|requested_by|allowlist/i],
  ["recipe_identity",/recipe (?:SHA|blob|identity)|central recipe/i],
  ["registry_or_gate",/registry|execution gate|project or target|target execution/i],
  ["route_tests",/route tests failed|FAILED \(failures=|FAILED \(errors=/i],
  ["docker_unavailable",/Docker (?:CLI|daemon) is unavailable|docker info/i],
  ["source_read_token",/source-read token .*not configured/i],
  ["source_repository_access",/GitHub API|private commit|fetch commit|HTTP (?:401|403)/i],
  ["source_ref_mismatch",/current head of the registered source branch|branch changed while/i],
  ["source_projection",/projection|subproject tree|projected source/i],
  ["node_image",/pinned Node image|image pull|image platform/i],
  ["sandbox_timeout",/exceeded its execution timeout|execution timeout/i],
  ["artifact_export",/artifacts could not be copied|container ID file|fixed output artifacts/i],
  ["game_runner",/game runner|smoke-check|regression suite|stone-faces-ci\.log/i]
 ];
 return rules.find(([,re])=>re.test(s))?.[0]??"unclassified_preflight_failure";
}
function safeCode(e){
 const s=e?.message;
 return typeof s==="string"&&/^(?:http_[1-5]\d\d|invalid_request|wrong_runtime|scope_denied|catalog_invalid|candidate_limit|job_not_found|job_ambiguous|job_identity|log_identity|artifact_identity|central_artifact_identity|central_summary_invalid|response_limit|transport_failed|invalid_response)$/.test(s)?s:"read_failed";
}
// A 1.0 server without the opt-in view silently returns the historical head.
// Never publish raw excerpts, snapshots, warning messages or arbitrary keys.
function logReceipt(v,note,observed){
 const rec={read:true,chars:v.output.length,truncated:v.truncated===true};
 if(v.log_view_version===undefined){note(v.output);return {...rec,coverage:"legacy_head"};}
 const max=8*1024*1024,integer=(n,lo,hi)=>Number.isSafeInteger(n)&&n>=lo&&n<=hi;
 if(v.log_view_version!==1||v.view!=="scan"||v.coordinate_space!=="normalized_redacted_utf16"||
    !["provider_response_eof","bounded_provider_prefix"].includes(v.coverage)||typeof v.source_truncated!=="boolean"||
    v.source_truncated!==(v.coverage==="bounded_provider_prefix")||v.provider_full_log_verified!==false||
    v.source_byte_cap!==7*1024*1024||!integer(v.observed_utf16_units,0,max)||!integer(v.observed_lines,0,max)||
    v.observed_lines>v.observed_utf16_units||v.output.length>v.observed_utf16_units||
    !v.diagnostic_matches||typeof v.diagnostic_matches!=="object"||Array.isArray(v.diagnostic_matches)||
    v.counts_are_matching_lines_not_confirmed_failures!==true||v.observed_end_reached!==true)throw Error("log_identity");
 const matches={},texts=[v.output];
 for(const kind of ["timeout","error","warning"]){
  const m=v.diagnostic_matches[kind];if(m===undefined)continue;
  if(!m||!integer(m.count,1,v.observed_lines)||!integer(m.first_line,1,v.observed_lines)||
    !integer(m.last_line,m.first_line,v.observed_lines)||m.count>m.last_line-m.first_line+1||
    typeof m.last_excerpt!=="string"||m.last_excerpt.length>320||
    !integer(m.last_offset,0,Math.max(0,v.observed_utf16_units-1)))throw Error("log_identity");
  matches[kind]={matching_lines:m.count,first_line:m.first_line,last_line:m.last_line};
  texts.push(m.last_excerpt);
 }
 for(const text of texts)note(text);
 if(matches.timeout)observed.add("timeout");
 return {...rec,coverage:v.coverage,source_truncated:v.source_truncated,
  observed_chars:v.observed_utf16_units,observed_lines:v.observed_lines,
  provider_full_log_verified:false,diagnostic_matches:matches};
}
// Read one bounded, snapshot-bound observed tail after structured Clockwork unit-test failure.
// Publish only exact Gradle test identifiers, whitelisted exception types/locations, and counts.
function unitTestProjection(v,scan,scope,job,step,execution){
 const need=x=>{if(!x)throw Error("log_identity");};
 need(v?.job_id===job&&v.project_id===scope.project_id&&v.connection_id===scope.connection_id&&v.step_num===step&&v.execution===execution&&v.stream==="stdout");
 need(v.log_view_version===1&&v.view==="tail"&&v.coordinate_space==="normalized_redacted_utf16"&&v.snapshot===scan.snapshot&&/^[a-f0-9]{64}$/.test(v.snapshot??""));
 need(v.coverage==="provider_response_eof"&&v.source_truncated===false&&v.provider_full_log_verified===false&&v.source_byte_cap===7*1024*1024&&v.observed_end_reached===true&&v.truncated===false);
 need(Number.isSafeInteger(v.observed_utf16_units)&&v.observed_utf16_units===scan.observed_utf16_units&&v.observed_utf16_units>0&&v.observed_utf16_units<=30000&&v.offset===0&&v.end_offset===v.observed_utf16_units&&typeof v.output==="string"&&v.output.length===v.end_offset);
 const failures=[],seen=new Set();let pending=null,counts=null,omitted=0;
 for(const line of v.output.split("\n")){
  const m=/^\s*((?:com\.znect\.clockwork\.(?:[A-Za-z][A-Za-z0-9_]*\.)*)?[A-Z][A-Za-z0-9_]{0,100}Test)\s+>\s+([A-Za-z_][A-Za-z0-9_]{0,119})(?:\(\))?\s+FAILED\s*$/.exec(line);
  if(m){
   pending=null;const key=m[1]+"#"+m[2];
   if(seen.has(key))continue;seen.add(key);
   if(failures.length>=20){omitted++;continue;}
   pending={class:m[1],method:m[2]};failures.push(pending);continue;
  }
  if(pending){
   const e=/^\s*(?:java\.lang\.|kotlin\.)?(AssertionError|IllegalStateException|IllegalArgumentException|NullPointerException|ClassCastException|UnsupportedOperationException|IndexOutOfBoundsException)(?:\s+at\s+([A-Za-z][A-Za-z0-9_]{0,100}\.(?:kt|java)):(\d{1,6}))?\s*$/.exec(line);
   if(e){pending.exception=e[1];if(e[2]){pending.file=e[2];pending.line=Number(e[3]);}}
   pending=null;
  }
  const c=/^\s*(\d{1,6}) tests? completed, (\d{1,6}) failed(?:, (\d{1,6}) skipped)?\s*$/.exec(line);
  if(c){const n={completed:Number(c[1]),failed:Number(c[2]),skipped:Number(c[3]??0)};if(n.failed<=n.completed&&n.skipped<=n.completed)counts=n;}
 }
 return {read:true,observed_chars:v.observed_utf16_units,provider_full_log_verified:false,failures,omitted,counts};
}
// Exact failed Clockwork legacy pilot only. Never print raw range content.
const LEGACY_FAILED_JOBS=new Set(["87e3323846f0d33ac06d4214f8f9e1684d15685fe7a8af5ecf7586e7b839e5f7","0407ee800a5e0467ef612c98f06e8616dcd3e44c954ef33e624ffcbacb5f83a0"]);
function clockworkErrorRange(v,scan,scope,job,step,execution,start){
 const need=x=>{if(!x)throw Error("log_identity");};
 need(v?.job_id===job&&v.project_id===scope.project_id&&v.connection_id===scope.connection_id&&v.step_num===step&&v.execution===execution&&v.stream==="stdout");
 need(v.log_view_version===1&&v.view==="range"&&v.coordinate_space==="normalized_redacted_utf16"&&v.snapshot===scan.snapshot&&HASH.test(v.snapshot??"")&&v.coverage==="provider_response_eof"&&v.source_truncated===false&&v.provider_full_log_verified===false&&v.source_byte_cap===7*1024*1024);
 need(v.observed_utf16_units===scan.observed_utf16_units&&v.observed_lines===scan.observed_lines&&v.start_line===start&&Number.isSafeInteger(v.offset)&&v.offset>=0&&Number.isSafeInteger(v.end_offset)&&v.end_offset<=v.observed_utf16_units&&v.end_offset>v.offset&&typeof v.output==="string"&&v.output.length===v.end_offset-v.offset&&v.output.length<=30000);
 need(Number.isSafeInteger(v.end_line)&&v.end_line>=start&&v.end_line<=v.observed_lines);
 const tasks=new Set(),diagnostics=[],tests=[],seen=new Set();let counts=null,omitted=0;
 const source=/\b(app\/src\/(?:main|test|androidTest)\/(?:java|kotlin)\/com\/znect\/clockwork\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.kt):(\d{1,6}):(\d{1,5})\b/;
 const lint=/\b(app\/src\/(?:main|test|androidTest)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:kt|xml|java)):(\d{1,6}):\s*Error:.*\[([A-Za-z][A-Za-z0-9_]{0,80})\]\s*$/;
 function add(arr,key,value){if(seen.has(key))return;seen.add(key);if(arr.length>=20){omitted++;return;}arr.push(value);}
 const lines=v.output.split("\n");if(v.end_offset<v.observed_utf16_units&&!v.output.endsWith("\n"))lines.pop();
 for(const line of lines){
  const task=/^\s*(?:> Task |Execution failed for task ')(:app:[A-Za-z0-9_]{1,100})(?: FAILED|'[.]?)\s*$/.exec(line);if(task&&tasks.size<20)tasks.add(task[1]);
  const k=source.exec(line);if(k&&/(?:^|\s)e:\s|error:/i.test(line)){const category=/unresolved reference/i.test(line)?"unresolved_reference":/type mismatch|argument type mismatch/i.test(line)?"type_mismatch":/cannot infer/i.test(line)?"type_inference":"other";add(diagnostics,k[1]+":"+k[2]+":"+k[3],{path:k[1],line:Number(k[2]),column:Number(k[3]),category});}
  const l=lint.exec(line);if(l)add(diagnostics,l[1]+":"+l[2]+":"+l[3],{path:l[1],line:Number(l[2]),lint_id:l[3]});
  const t=/^\s*((?:com\.znect\.clockwork\.(?:[A-Za-z][A-Za-z0-9_]*\.)*)?[A-Z][A-Za-z0-9_]{0,100}Test)\s+>\s+([A-Za-z_][A-Za-z0-9_]{0,119})(?:\(\))?\s+FAILED\s*$/.exec(line);if(t)add(tests,t[1]+"#"+t[2],{class:t[1],method:t[2]});
  const c=/^\s*(\d{1,6}) tests? completed, (\d{1,6}) failed(?:, (\d{1,6}) skipped)?\s*$/.exec(line);if(c&&Number(c[2])+Number(c[3]??0)<=Number(c[1]))counts={completed:Number(c[1]),failed:Number(c[2]),skipped:Number(c[3]??0)};
 }
 return {read:true,start_line:start,end_line:v.end_line,chars:v.output.length,provider_full_log_verified:false,failed_tasks:[...tasks],diagnostics,tests,counts,omitted};
}
function clockworkRangeSelfTest(){
 const scope={project_id:"znect-build",connection_id:"circleci-main"},scan={snapshot:"a".repeat(64),observed_utf16_units:74501,observed_lines:670};
 const output="> Task :app:lintDebug FAILED\napp/src/main/AndroidManifest.xml:42: Error: PRIVATE_FIXTURE [NewApi]\n2 tests completed, 1 failed\n";
 const v={...scope,job_id:"fixture",step_num:103,execution:0,stream:"stdout",log_view_version:1,view:"range",coordinate_space:"normalized_redacted_utf16",snapshot:scan.snapshot,coverage:"provider_response_eof",source_truncated:false,provider_full_log_verified:false,source_byte_cap:7*1024*1024,observed_utf16_units:74501,observed_lines:670,start_line:430,end_line:432,offset:30000,end_offset:30000+output.length,output};
 const parse=x=>clockworkErrorRange(x,scan,scope,"fixture",103,0,430);
 const result=parse(v);if(result.failed_tasks[0]!==":app:lintDebug"||result.diagnostics[0]?.lint_id!=="NewApi"||result.counts?.failed!==1||JSON.stringify(result).includes("PRIVATE_FIXTURE"))throw Error("clockwork_range_self_test_failed");
 for(const bad of [{...v,snapshot:"b".repeat(64)},{...v,start_line:431},{...v,job_id:"foreign"},{...v,source_truncated:true},{...v,end_offset:v.end_offset+1}]){let rejected=false;try{parse(bad);}catch(e){rejected=e.message==="log_identity";}if(!rejected)throw Error("clockwork_range_self_test_failed");}
 return "6/6";
}

// Narrow historical API31 timeout projection. No raw content or arbitrary paths.
const API31_TIMEOUT=Object.freeze({job:"3f650cddecb8ab8a30fde50176f1eb851cb06ffd8bb3179f35abf9c051d77a0b",workflow:"c1d2189500571d121b99e67ed86e55c461f0fee1d6bce392d1624c5b4aedf9d4",recipe:"0ecf46d25892bedb25a09d7c90c4bab637bd2eaac126a04c173f1ec2a34caadb",source:"435ed3077b16db65eadf5bedb545255966616c1b",request:"clockwork-p4-audio-20261206-01"});
const API31_STARTUP=Object.freeze({"job":"af7177650fa78187071b097113dcbe0db3afb99bd87ee75489ef138f4d43c372","workflow":"abb1d6a1c9f24fb83694de7652d29a52e7f2dc8f216b1544734180b6f506075b","recipe":"d20565b821e2663dcdd506665d3783fc52911a407bf2afebd01747ff93b2659b","source":"d0fcc62ee8368fdc6751a25f47b9b8ef1353cb99","request":"clockwork-p4-startup-diagnostics-validation-20261206"});
const API31_UID_RETEST=Object.freeze({"job":"c54fdbc5b945eea9165f960022bea85657afa4f1ca402ad52f652ef5f04ec938","workflow":"950b8230dc1d3598aea7b96a90ea60154c9644cb9ae7695a19dd758bdcf5906d","recipe":"7e7b2357bd6e046cfc3e02f3f4a7b8ac561067f453f9f21664ec6e7c520fefcb","source":"3e51729d4668a196861566ed58a01c2d76c1f70e","request":"clockwork-p4-playlist-uid-retest-20261206"});
const API31_LAZY_TTS=Object.freeze({"job":"d0abc14a95883dd2ce4039d4d435f4bd7b0333ea2921013a3fd165b168120f2e","workflow":"578837e687a17a1c485f05b8f5900357c54a24442a1c24eeb5f3f46304b58a66","recipe":"9d012bfd16b76dc3d35d09a1382d43a545c38ba4c8b20d2d008c730a0a19ee64","source":"f507d2b219ee4c5831c3eefc549a29c61bf533cd","request":"clockwork-p4-lazy-tts-startup-retest-20261206"});
function api31Pin(q){return [API31_TIMEOUT,API31_STARTUP,API31_UID_RETEST,API31_LAZY_TTS].find(p=>q.job_sha256===p.job&&q.workflow_sha256===p.workflow&&q.recipe_sha256===p.recipe);}
const API31_PATHS=Object.freeze({job:"job-exit-code.txt",runner:"run/runner-exit-code.txt",sdk:"sdk-install.log",avd:"run/avd-create.log",emulator:"run/emulator.log",adb:"run/adb-start.log",api:"run/smoke/android-api.txt",install:"run/smoke/install.txt",launch:"run/smoke/launch.txt",screenshot:"run/smoke/screenshot.png",ui_dump:"run/smoke/ui-dump.txt",ui_xml:"run/smoke/ui.xml",process_final:"run/smoke/process-final.txt",smoke_exit:"run/smoke/exit-code.txt",crash:"run/smoke/crash.log",scenario:"run/ui-scenario/scenario-result.json",capture:"run/ui-scenario/01-capture/screen.png",memory:"run/ui-scenario/02-memory/meminfo.txt",test_install:"run/instrumentation/test-install.txt",native_raw:"run/instrumentation/instrumentation-raw.txt",native_summary:"run/instrumentation/instrumentation-summary.json"});
const API31_FAILURES=new Set(["job_nonzero_exit","runner_nonzero_exit","smoke_nonzero_exit","target_crash_marker","scenario_failed","scenario_step_failed"]);
const API31_INVALID=new Set(["ci_identity","input_provenance","source_sha","expected_apk_hash","observed_apk_hash","ui_profile","pilot_device","smoke_evidence_screenshot.png","smoke_evidence_ui.xml","smoke_evidence_install.txt","smoke_evidence_launch.txt","smoke_evidence_process-final.txt","smoke_crash_log_collection","scenario_identity","scenario_status","scenario_step_sequence","scenario_step_status","scenario_step_count","scenario_steps","scenario_crash_log_collection","scenario_evidence_1_screen.png","scenario_evidence_1_ui.xml","scenario_evidence_2_screen.png","scenario_evidence_2_ui.xml","scenario_evidence_2_meminfo.txt",...Object.values(API31_PATHS)]);
function projectApi31Summary(raw,workflow,recipeHash,hash,catalog,pin=API31_TIMEOUT){
 const need=v=>{if(!v)throw Error("artifact_identity");};
 need(typeof raw==="string"&&raw.length>0&&raw.length<=16000);
 const v=JSON.parse(raw),ci=v?.ci_run;
 need(v?.version===1&&v.project_id==="znect-clockwork"&&v.package==="com.znect.clockwork"&&v.source_sha===pin.source&&v.request_id===pin.request&&v.profile==="baseline"&&(["failed","incomplete"].includes(v.status)||(pin===API31_LAZY_TTS&&v.status==="passed")));
 need(ci?.workflow_id===workflow&&ci.job==="central-android-smoke"&&typeof ci.recipe_sha==="string"&&/^[a-f0-9]{40}$/.test(ci.recipe_sha)&&hash(ci.recipe_sha)===recipeHash&&typeof ci.build_number==="string"&&/^[0-9]{1,15}$/.test(ci.build_number));
 need((v.api===null||v.api===31)&&(v.abi===null||v.abi==="x86_64"));
 need(v.exit_codes&&typeof v.exit_codes==="object"&&!Array.isArray(v.exit_codes)&&Object.entries(v.exit_codes).every(([k,n])=>["job","runner","smoke"].includes(k)&&Number.isSafeInteger(n)&&n>=0&&n<=255));
 need(Array.isArray(v.steps)&&v.steps.length<=2&&v.steps.every((x,i)=>x?.index===i+1&&x.action===["capture","memory"][i]&&["passed","failed"].includes(x.status)));
 for(const k of ["missing","invalid","failures"])need(Array.isArray(v[k])&&v[k].length<=128&&v[k].every(x=>typeof x==="string"));
 const presence={};
 for(const [label,p] of Object.entries(API31_PATHS)){
  const hits=catalog.filter(x=>typeof x.path==="string"&&x.path.replace(/^[0-9]{1,6}\//,"")==="android-smoke-report/"+p);
  presence[label]=hits.length===1?"listed":hits.length===0?"not_listed":"ambiguous";
 }
 const ins=v.instrumentation;
 let instrumentation=null;
 if(ins!==undefined){need(ins&&ins.profile==="clockwork-p4-audio"&&["failed","incomplete","passed"].includes(ins.status));instrumentation={status:ins.status};}
 if(v.status==="passed")need(v.api===31&&v.abi==="x86_64"&&["job","runner","smoke"].every(k=>v.exit_codes[k]===0)&&v.steps.length===2&&v.steps.every(x=>x.status==="passed")&&["missing","invalid","failures"].every(k=>v[k].length===0)&&instrumentation?.status==="passed");
 return {status:v.status,api:v.api,abi:v.abi,build_number:ci.build_number,exit_codes:{...v.exit_codes},steps:v.steps.map(x=>({index:x.index,action:x.action,status:x.status})),missing:Object.entries(API31_PATHS).filter(([,p])=>v.missing.includes(p)).map(([label])=>label),missing_count:v.missing.length,invalid:v.invalid.filter(x=>API31_INVALID.has(x)),invalid_count:v.invalid.length,failures:v.failures.filter(x=>API31_FAILURES.has(x)),instrumentation,artifact_presence:presence};
}
function api31TimeoutSelfTest(){
 const fixture={version:1,project_id:"znect-clockwork",package:"com.znect.clockwork",source_sha:API31_TIMEOUT.source,request_id:API31_TIMEOUT.request,profile:"baseline",status:"failed",ci_run:{workflow_id:"fixture",job:"central-android-smoke",build_number:"1",recipe_sha:"a".repeat(40)},api:31,abi:"x86_64",exit_codes:{job:124},steps:[],missing:["run/smoke/ui.xml","PRIVATE_FIXTURE"],invalid:["scenario_status","PRIVATE_FIXTURE"],failures:["job_nonzero_exit","PRIVATE_FIXTURE"],instrumentation:{profile:"clockwork-p4-audio",status:"incomplete"}};
 const hash=()=>API31_TIMEOUT.recipe,cat=[{path:"0/android-smoke-report/run/smoke/launch.txt"},{path:"other/run/smoke/ui.xml"}],read=v=>projectApi31Summary(JSON.stringify(v),"fixture",API31_TIMEOUT.recipe,hash,cat),r=read(fixture);
 if(r.exit_codes.job!==124||r.artifact_presence.launch!=="listed"||r.artifact_presence.ui_xml!=="not_listed"||r.instrumentation.status!=="incomplete"||JSON.stringify(r).includes("PRIVATE_FIXTURE"))throw Error("api31_self_test_failed");
 for(const bad of [{...fixture,source_sha:"b".repeat(40)},{...fixture,request_id:"other"},{...fixture,ci_run:{...fixture.ci_run,workflow_id:"other"}},{...fixture,exit_codes:{job:"124"}},{...fixture,status:"passed"},{...fixture,steps:[{index:2,action:"memory",status:"passed"}]},{...fixture,instrumentation:{profile:"other",status:"passed"}}]){
  let rejected=false;try{read(bad);}catch(e){rejected=e.message==="artifact_identity";}if(!rejected)throw Error("api31_self_test_failed");
 }
 const pass={...fixture,source_sha:API31_LAZY_TTS.source,request_id:API31_LAZY_TTS.request,status:"passed",exit_codes:{job:0,runner:0,smoke:0},steps:[{index:1,action:"capture",status:"passed"},{index:2,action:"memory",status:"passed"}],missing:[],invalid:[],failures:[],instrumentation:{profile:"clockwork-p4-audio",status:"passed"}};
 const readPass=v=>projectApi31Summary(JSON.stringify(v),"fixture",API31_LAZY_TTS.recipe,()=>API31_LAZY_TTS.recipe,cat,API31_LAZY_TTS);
 if(readPass(pass).status!=="passed")throw Error("api31_self_test_failed");
 for(const bad of [{...pass,api:null},{...pass,exit_codes:{job:0,runner:0,smoke:1}},{...pass,exit_codes:{job:0,smoke:0}},{...pass,steps:[]},{...pass,missing:["PRIVATE_FIXTURE"]},{...pass,instrumentation:{profile:"clockwork-p4-audio",status:"failed"}}]){
  let rejected=false;try{readPass(bad);}catch(e){rejected=e.message==="artifact_identity";}if(!rejected)throw Error("api31_self_test_failed");
 }
 return "15/15";
}

// Narrow follow-up: project only fixed states and numeric times, never raw lines.
const API31_DETAIL=Object.freeze({install:"run/smoke/install.txt",launch:"run/smoke/launch.txt",resolve:"run/smoke/launcher-resolve.txt",process:"run/smoke/process.txt",emulator:"run/emulator.log"});
const API31_STARTUP_DETAIL=Object.freeze({launch_process:"run/smoke/launch-process.txt",launch_anr:"run/smoke/launch-anr.txt",launch_events:"run/smoke/launch-events.txt",startup_trace:"run/smoke/startup-trace.txt",launch_exit:"run/smoke/launch-exit-code.txt",trace_exit:"run/smoke/startup-trace-exit-code.txt"});
// Exact API31 build 186: fixed output schema; no raw messages or stack traces.
const API31_NATIVE_DETAIL=Object.freeze({native_summary:"run/instrumentation/instrumentation-summary.json",native_result:"run/instrumentation/instrumentation-raw.txt"});
const NATIVE_TESTS=Object.freeze({
 "AndroidPrivateDirectorySyncTest":["closeOnExecFlagMatchesPublicOrLegacyAndroidAbi","closeOnExecFlagActuallySetsDescriptorBit","excerptStageAndJournalUseRealDirectorySync","syncRealDirectoryAndRejectNonDirectories"],
 "clock.AndroidPcmExcerptDecoderTest":["rawPcmExcerptMatchesExactSourceFrames"],
 "clock.CompressedExcerptDecoderTest":["mp3ClipMatchesNativeTimelineAndToneWindows","adtsAacClipMatchesNativeTimelineAndToneWindows"],
 "clock.MediaStoreExcerptFileTest":["exactPendingRowPublishesOnceAndNeverRewritesPublishedFile","foregroundSaveRecoversPublishedExcerptWithoutDuplicateOrSourceChange"],
 "clock.LegacySafExcerptFileTest":["androidDocumentUrisAgreeWithExactCanonicalPolicy","wrongFolderDoesNotAcquireAnyGrant"],
 "clock.LocalAudioPlayerOpenTest":["segmentProbeChecksActualPcmDurationAndSeek","deletedDocumentCannotAdmitSegmentEditor","retiredProbeCannotAdmitLateResult"],
 "clock.UserMusicPlaylistStorageTest":["legacyExcerptFolderGrantIsNotAnAlarmCleanupCandidate","legacyOwnedMarkerRequiresExactDocumentIdentity"]
});
const NATIVE_FAILURES=new Set(["empty_expected_tests","oversized_result","runner_failure","status_after_final","malformed_status_bundle","nonpassing_test_status","unexpected_test_identity_or_count","duplicate_or_overlapping_test","missing_or_duplicate_start","missing_tests","missing_or_inconsistent_final_result","execution_or_result_error","instrumentation-raw_failed","test_install_not_confirmed","unexpected_instrumentation_runner","unexpected_adb_device","unexpected_qemu","unexpected_boot","unexpected_api","unexpected_abi","target_not_installed"]);
const NATIVE_EXCEPTION_TYPES=["AssertionError","ComparisonFailure","AssertionFailedError","IllegalArgumentException","IllegalStateException","SecurityException","IOException","FileNotFoundException","CodecException","NullPointerException","TimeoutException","UnsupportedOperationException","UnsatisfiedLinkError","NoClassDefFoundError","RuntimeException"];
function nativeIdentity(cls,method){
 const prefix="com.znect.clockwork.";
 if(typeof cls!=="string"||!cls.startsWith(prefix)||typeof method!=="string")return null;
 const id=cls.slice(prefix.length);
 return Object.hasOwn(NATIVE_TESTS,id)&&NATIVE_TESTS[id].includes(method)?{class_id:id,method}:null;
}
function projectNativeDetail(name,raw,pin=API31_STARTUP){
 if(typeof raw!=="string"||raw.length>40000||!Object.hasOwn(API31_NATIVE_DETAIL,name))throw Error("artifact_identity");
 if(name==="native_summary"){
  const v=JSON.parse(raw);
  if(v?.version!==1||v.profile!=="clockwork-p4-audio"||v.source_sha!==pin.source||!HASH.test(v.test_apk_sha256||"")||!["failed","passed"].includes(v.status)||!Array.isArray(v.tests)||v.tests.length>16)throw Error("artifact_identity");
  const tests=v.tests.map(t=>{if(typeof t!=="string")throw Error("artifact_identity");const [cls,method,extra]=t.split("#"),id=nativeIdentity(cls,method);if(!id||extra!==undefined)throw Error("artifact_identity");return id;});
  if(new Set(tests.map(t=>t.class_id+"#"+t.method)).size!==tests.length)throw Error("artifact_identity");
  return {status:v.status,source_verified:true,tests,reported_failure:NATIVE_FAILURES.has(v.failure)?v.failure:v.failure===undefined?null:"other",result_hash_present:HASH.test(v.result_sha256||"")};
 }
 const records=[],final=[],counts=new Set();let bundle={},unknown=0,runnerFailure=false,stack=[];
 for(const line of raw.split(/\r?\n/)){
  const field=/^INSTRUMENTATION_STATUS: (class|test|numtests)=(.*)$/.exec(line);
  if(field){bundle[field[1]]=field[2];if(field[1]==="numtests"&&/^\d{1,3}$/.test(field[2]))counts.add(Number(field[2]));continue;}
  if(/^INSTRUMENTATION_STATUS: stack=/.test(line)){stack=[line];continue;}
  const code=/^INSTRUMENTATION_STATUS_CODE: (-?\d{1,2})$/.exec(line.trimEnd());
  if(code){
   const id=nativeIdentity(bundle.class,bundle.test),n=Number(code[1]);
   if(!id||![-4,-3,-2,-1,0,1,2].includes(n)){unknown++;}else if(records.length<64){
    const exception_types=NATIVE_EXCEPTION_TYPES.filter(t=>stack.some(l=>new RegExp("(?:^|[.$\\s=])"+t+"(?=[:\\s]|$)").test(l)));
    const file=id.class_id.split(".").pop()+".kt";
    const source_lines=[...new Set(stack.flatMap(l=>{const m=/\(([A-Za-z0-9_]+\.kt):([0-9]{1,5})\)/.exec(l);return m&&m[1]===file?[Number(m[2])]:[];}))].slice(0,8);
    records.push({...id,code:n,exception_types,source_lines});
   }else unknown++;
   bundle={};stack=[];continue;
  }
  const end=/^INSTRUMENTATION_CODE: (-?\d{1,3})$/.exec(line.trimEnd());
  if(end){if(final.length<4)final.push(Number(end[1]));continue;}
  if(/^(?:INSTRUMENTATION_FAILED:|INSTRUMENTATION_ABORTED:|INSTRUMENTATION_RESULT: (?:shortMsg|longMsg)=)/.test(line))runnerFailure=true;
  if(stack.length&&stack.length<256)stack.push(line);
 }
 return {reported_counts:[...counts].sort((a,b)=>a-b),records,unknown_status_count:unknown,final_codes:final,runner_failure:runnerFailure};
}
const STARTUP_LABELS=Object.freeze(["Clockwork.locale.wrap","Clockwork.standby.refresh","Clockwork.locale.migrate","Clockwork.alarms.restore","Clockwork.timeTools.restore","Clockwork.ui.register"]);
function projectStartupDetail(name,raw){
 if(typeof raw!=="string"||raw.length>40000||!Object.hasOwn(API31_STARTUP_DETAIL,name))throw Error("artifact_identity");
 const lines=raw.split(/\r?\n/),any=r=>lines.some(x=>r.test(x)),target=/(?<![A-Za-z0-9_.])com\.znect\.clockwork(?![A-Za-z0-9_.])/;
 if(name==="launch_process")return {pid_observed:/^[0-9]+(?: [0-9]+)*$/.test(raw.trim()),empty:raw.trim()===""};
 if(name==="launch_exit"||name==="trace_exit"){const t=raw.trim();return {exit:/^\d{1,3}$/.test(t)&&Number(t)<=255?Number(t):null};}
 if(name==="startup_trace"){
  const begins={};
  for(const label of STARTUP_LABELS)begins[label]=lines.filter(x=>{const m=/tracing_mark_write:\s+B\|[0-9]+\|([^\r\n]+)$/.exec(x);return m?.[1].trim()===label;}).length;
  return {begins,trace_header:any(/^# tracer:/),collection_error:any(/atrace:.*(?:error|failed)|error opening trace/i)};
 }
 return {target_mentioned:any(target),target_anr_line:lines.some(x=>target.test(x)&&/\b(?:ANR in|am_anr)\b/i.test(x)),target_crash_line:lines.some(x=>target.test(x)&&/\b(?:am_crash|FATAL EXCEPTION)\b/i.test(x)),input_timeout_mentioned:any(/Input dispatching timed out/i),empty:raw.trim()===""};
}
function projectApi31Detail(name,raw){
 if(typeof raw!=="string"||raw.length>40000||!Object.hasOwn(API31_DETAIL,name))throw Error("artifact_identity");
 const lines=raw.split(/\r?\n/).map(x=>x.trim());
 const any=r=>lines.some(x=>r.test(x));
 const number=label=>{
  const hits=lines.map(x=>new RegExp("^"+label+": ([0-9]{1,9})$").exec(x)).filter(Boolean);
  return hits.length===1?Number(hits[0][1]):null;
 };
 if(name==="install")return {success:any(/^Success$/),failure:any(/^Failure\b|^adb: failed to install\b/),transport_error:any(/device offline|device not found|closed|no devices/i)};
 if(name==="launch"){
  const status=lines.filter(x=>/^Status:/.test(x));
  return {status:status.length===1&&/^Status: (ok|timeout|canceled)$/.test(status[0])?status[0].slice(8):status.length?"other":"missing",
    total_ms:number("TotalTime"),wait_ms:number("WaitTime"),
    activity_expected:any(/^Activity: com\.znect\.clockwork\/[A-Za-z0-9_.$]+$/),
    start_error:any(/^Error:|^Error type\b|^Exception\b|^java\.lang\./),
    warning:any(/^Warning:/),transport_error:any(/device offline|device not found|closed|no devices/i),empty:raw.trim()===""};
 }
 if(name==="resolve")return {expected_component:any(/^com\.znect\.clockwork\/[A-Za-z0-9_.$]+$/),error:any(/^Error:|No activity found/),empty:raw.trim()===""};
 if(name==="process")return {pid_observed:/^[0-9]+(?: [0-9]+)*$/.test(raw.trim()),empty:raw.trim()===""};
 return {error:any(/\b(?:FATAL|PANIC|ERROR)\b/),kvm_error:any(/(?:KVM|accel).*(?:fail|error|denied)/i),gpu_error:any(/(?:GPU|EGL|Vulkan|OpenGL).*(?:fail|error|denied)/i),adb_disconnect:any(/(?:adb|device).*(?:offline|disconnect)/i),empty:raw.trim()===""};
}
async function readApi31Details(read,jobPath,scope,jobId,catalog,startup=false,pin=API31_STARTUP){
 const records=[];
 for(const [name,path] of Object.entries(startup==="all-native"?{...API31_DETAIL,...API31_NATIVE_DETAIL}:startup==="native"?API31_NATIVE_DETAIL:startup?{...API31_DETAIL,...API31_STARTUP_DETAIL}:API31_DETAIL)){
  const rows=catalog.filter(x=>typeof x.path==="string"&&x.path.replace(/^[0-9]{1,6}\//,"")==="android-smoke-report/"+path);
  const rec={type:"api31-"+name,read:false};records.push(rec);
  if(rows.length!==1){rec.error=rows.length?"artifact_identity":"not_listed";continue;}
  try{
   const a=rows[0];if(a.execution!==undefined&&a.execution!==null&&(!Number.isSafeInteger(a.execution)||a.execution<0||a.execution>10000))throw Error("artifact_identity");
   const p={artifact_path:a.path,max_chars:40000,...(Number.isSafeInteger(a.execution)?{execution:a.execution}:{})},v=await read(jobPath+"/artifact",p);
   if(v?.job_id!==jobId||v.project_id!==scope.project_id||v.connection_id!==scope.connection_id||v.read_only!==true||v.response_truncated===true||v.artifact_path!==a.path||(p.execution!==undefined&&v.execution!==p.execution)||v.truncated!==false)throw Error("artifact_identity");
   rec.summary=Object.hasOwn(API31_NATIVE_DETAIL,name)?projectNativeDetail(name,v.content,pin):Object.hasOwn(API31_STARTUP_DETAIL,name)?projectStartupDetail(name,v.content):projectApi31Detail(name,v.content);rec.read=true;rec.chars=v.content.length;
  }catch(e){if(e?.message==="http_429")throw e;rec.error="artifact_identity";}
 }
 return records;
}
async function api31DetailSelfTest(){
 const check=v=>{if(!v)throw Error("api31_detail_self_test_failed");};
 check(projectApi31Detail("install","Success\nPRIVATE_FIXTURE").success);
 const launch=projectApi31Detail("launch","Status: timeout\nTotalTime: 123\nWaitTime: 456\nPRIVATE_FIXTURE");
 check(launch.status==="timeout"&&launch.total_ms===123&&launch.wait_ms===456&&!JSON.stringify(launch).includes("PRIVATE_FIXTURE"));
 check(projectApi31Detail("launch","Status: PRIVATE_FIXTURE").status==="other");
 check(projectApi31Detail("launch","Status: ok\nStatus: timeout").status==="other");
 check(projectApi31Detail("launch","").empty);
 check(projectApi31Detail("resolve","com.znect.clockwork/.MainActivity\nPRIVATE_FIXTURE").expected_component);
 check(projectApi31Detail("process","123 456\n").pid_observed);
 const scope={project_id:"znect-build",connection_id:"circleci-main"},job="fixture",path="0/android-smoke-report/run/smoke/launch.txt";
 const reply=async(p,x)=>({...scope,job_id:job,read_only:true,artifact_path:x.artifact_path,execution:0,truncated:false,content:"Status: timeout\n"});
 const get=(r,cat)=>readApi31Details(r,"/job",scope,job,cat);
 const row={path,execution:0};
 check((await get(reply,[row])).find(x=>x.type==="api31-launch").summary.status==="timeout");
 check(!(await get(async(p,x)=>({...await reply(p,x),job_id:"foreign"}),[row])).find(x=>x.type==="api31-launch").read);
 check(!(await get(reply,[row,row])).find(x=>x.type==="api31-launch").read);
 check(!(await get(async(p,x)=>({...await reply(p,x),truncated:true}),[row])).find(x=>x.type==="api31-launch").read);
 check(api31Pin({job_sha256:API31_STARTUP.job,workflow_sha256:API31_STARTUP.workflow,recipe_sha256:API31_STARTUP.recipe})===API31_STARTUP);
 check(!api31Pin({job_sha256:API31_STARTUP.job,workflow_sha256:API31_TIMEOUT.workflow,recipe_sha256:API31_STARTUP.recipe}));
 const tr=projectStartupDetail("startup_trace","# tracer: nop\n tracing_mark_write: B|123|Clockwork.alarms.restore\n tracing_mark_write: B|123|PRIVATE_FIXTURE\n");
 check(tr.begins["Clockwork.alarms.restore"]===1&&tr.begins["Clockwork.ui.register"]===0&&!JSON.stringify(tr).includes("PRIVATE_FIXTURE"));
 check(projectStartupDetail("launch_anr","ANR in com.znect.clockwork\nPRIVATE_FIXTURE").target_anr_line);
 check(!projectStartupDetail("launch_anr","ANR in com.znect.clockwork.other").target_anr_line);
 check(projectStartupDetail("launch_exit","124\n").exit===124&&projectStartupDetail("trace_exit","999").exit===null);
 check(projectStartupDetail("launch_process","123\n").pid_observed);
 const cls="com.znect.clockwork.clock.AndroidPcmExcerptDecoderTest",method="rawPcmExcerptMatchesExactSourceFrames";
 const sample="INSTRUMENTATION_STATUS: class="+cls+"\nINSTRUMENTATION_STATUS: test="+method+"\nINSTRUMENTATION_STATUS: numtests=16\nINSTRUMENTATION_STATUS_CODE: 1\nINSTRUMENTATION_STATUS: class="+cls+"\nINSTRUMENTATION_STATUS: test="+method+"\nINSTRUMENTATION_STATUS: stack=java.lang.AssertionError: PRIVATE_FIXTURE\n at "+cls+"."+method+"(AndroidPcmExcerptDecoderTest.kt:51)\nINSTRUMENTATION_STATUS_CODE: -2\nINSTRUMENTATION_CODE: -1\n";
 const n=projectNativeDetail("native_result",sample);
 check(n.records.length===2&&n.records[1].code===-2&&n.records[1].source_lines[0]===51&&n.records[1].exception_types.includes("AssertionError")&&!JSON.stringify(n).includes("PRIVATE_FIXTURE"));
 check(projectNativeDetail("native_result",sample.replaceAll(cls,"foreign.Test")).unknown_status_count===2);
 check(projectNativeDetail("native_result","INSTRUMENTATION_RESULT: shortMsg=PRIVATE_FIXTURE\n").runner_failure);
 const ns={version:1,profile:"clockwork-p4-audio",source_sha:API31_STARTUP.source,test_apk_sha256:"a".repeat(64),status:"failed",tests:[],failure:"nonpassing_test_status",result_sha256:"b".repeat(64)};
 check(projectNativeDetail("native_summary",JSON.stringify(ns)).reported_failure==="nonpassing_test_status");
 check(projectNativeDetail("native_summary",JSON.stringify({...ns,failure:"PRIVATE_FIXTURE"})).reported_failure==="other");
 let rejected=false;try{projectNativeDetail("native_summary",JSON.stringify({...ns,source_sha:"0".repeat(40)}));}catch(e){rejected=e.message==="artifact_identity";}check(rejected);
 const nr={path:"0/android-smoke-report/run/instrumentation/instrumentation-raw.txt",execution:0};
 const nreply=async(p,x)=>({...await reply(p,x),content:sample});
 check((await readApi31Details(nreply,"/job",scope,job,[nr],"native")).find(x=>x.type==="api31-native_result").read);
 check(!(await readApi31Details(async(p,x)=>({...await nreply(p,x),truncated:true}),"/job",scope,job,[nr],"native")).find(x=>x.type==="api31-native_result").read);
 check(api31Pin({job_sha256:API31_UID_RETEST.job,workflow_sha256:API31_UID_RETEST.workflow,recipe_sha256:API31_UID_RETEST.recipe})===API31_UID_RETEST);
 check(!api31Pin({job_sha256:API31_UID_RETEST.job,workflow_sha256:API31_STARTUP.workflow,recipe_sha256:API31_UID_RETEST.recipe}));
 check(projectNativeDetail("native_summary",JSON.stringify({...ns,source_sha:API31_UID_RETEST.source}),API31_UID_RETEST).source_verified);
 let wrongPin=false;try{projectNativeDetail("native_summary",JSON.stringify(ns),API31_UID_RETEST);}catch(e){wrongPin=e.message==="artifact_identity";}check(wrongPin);
 check(api31Pin({job_sha256:API31_LAZY_TTS.job,workflow_sha256:API31_LAZY_TTS.workflow,recipe_sha256:API31_LAZY_TTS.recipe})===API31_LAZY_TTS);
 check(!api31Pin({job_sha256:API31_LAZY_TTS.job,workflow_sha256:API31_UID_RETEST.workflow,recipe_sha256:API31_LAZY_TTS.recipe}));
 check(projectNativeDetail("native_summary",JSON.stringify({...ns,source_sha:API31_LAZY_TTS.source}),API31_LAZY_TTS).source_verified);
 return "33/33";
}

async function inspectHealth(q,get){
 const h=await get("/health",null);
 const source=h?.configured_source_sha;
 if(h?.status!=="ok"||typeof source!=="string"||! /^[a-f0-9]{40}$/i.test(source))throw Error("health_identity");
 return {version:1,request_id:q.request_id,status:"ok",configured_source_sha:source.toLowerCase(),
  product_version:typeof h.product_version==="string"?h.product_version:null,
  legacy_backend:typeof h.legacy_backend==="string"?h.legacy_backend:null};
}
async function inspect(q,get,hash){
 requestShape(q);
 const health=await get("/health",null);
 if(health?.status!=="ok"||health?.configured_source_sha!==RUNTIME)throw Error("wrong_runtime");
 const catalog=await get("/api/v1/projects");
 const ps=(catalog?.projects??[]).filter(p=>p.id==="znect-build"),cs=ps.length===1?(ps[0].connections??[]).filter(c=>c.id==="circleci-main"&&c.provider==="circleci"):[];
 if(ps.length!==1||cs.length!==1)throw Error("scope_denied");
 const scope={project_id:"znect-build",connection_id:"circleci-main"};
 const read=(p,more={})=>get(p,{...scope,...more});
 const listing=await read("/api/v1/runs",{limit:30});
 if(!Array.isArray(listing?.runs)||listing.runs.length>30)throw Error("catalog_invalid");
 const exactRecipe=r=>typeof r?.commitSha==="string"&&/^[a-f0-9]{40}$/i.test(r.commitSha)&&hash(r.commitSha.toLowerCase())===q.recipe_sha256;
 const within=r=>Date.parse(r?.createdAt)>=Date.parse(q.not_before)&&Date.parse(r?.createdAt)<=Date.parse(q.not_after);
 // A provider can omit its VCS revision, or expose a different revision field.
 // Exact workflow/job pins from the independent private GitHub status remain
 // mandatory. A timestamp is only a bounded discovery hint, never provenance.
 const candidates=listing.runs.filter(r=>UUID.test(r?.id??"")&&(exactRecipe(r)||(within(r)&&(r.branch===undefined||r.branch==="main"))));
 if(candidates.length>5)throw Error("candidate_limit");
 const discovery={catalog_count:listing.runs.length,candidate_count:candidates.length,recipe_matches:candidates.filter(exactRecipe).length,window_matches:candidates.filter(within).length,run_details:0,workflows:0,jobs:0,workflow_matches:0,job_hash_matches:0,observed_fallback:false};
 const matches=[];
 for(const r of candidates){
  const d=await read("/api/v1/runs/"+r.id);
  if(d?.run?.id!==r.id||!Array.isArray(d.workflows))continue;
  discovery.run_details++;discovery.workflows+=d.workflows.length;
  const recipe_verified=exactRecipe(d.run)||exactRecipe(r);
  for(const w of d.workflows){
   const wid=w?.workflow?.id;
   if(UUID.test(wid??"")&&hash(wid.toLowerCase())===q.workflow_sha256)discovery.workflow_matches++;
   for(const j of Array.isArray(w.jobs)?w.jobs:[]){
    discovery.jobs++;
    if(!UUID.test(j?.id??"")||hash(j.id.toLowerCase())!==q.job_sha256)continue;
    discovery.job_hash_matches++;
    // Verify the exact workflow on the independently scoped job endpoint below.
    if(wid&&(!UUID.test(wid)||hash(wid.toLowerCase())!==q.workflow_sha256))continue;
    matches.push({id:j.id,workflow:wid??null,recipe_verified});
   }
  }
 }
 if(!matches.length&&candidates.length===1&&exactRecipe(candidates[0])){
  // Only for the uniquely recipe-verified run. The observed endpoint can
  // recover jobs when CircleCI's workflow pagination envelope is incomplete.
  discovery.observed_fallback=true;
  const r=candidates[0],d=await read("/api/v1/diagnostics/"+r.id,{mode:"observed"});
  if(d?.run?.id===r.id&&Array.isArray(d.workflows)){
   for(const w of d.workflows){
    const wid=w?.workflow?.id;
    if(!UUID.test(wid??"")||hash(wid.toLowerCase())!==q.workflow_sha256)continue;
    for(const entry of Array.isArray(w.failed_jobs)?w.failed_jobs:[]){
     const j=entry?.job;
     if(UUID.test(j?.id??"")&&hash(j.id.toLowerCase())===q.job_sha256)matches.push({id:j.id,workflow:wid,recipe_verified:true});
    }
   }
  }
 }
 const unique=[...new Map(matches.map(m=>[m.id,m])).values()];
 if(unique.length!==1)return {version:1,request_id:q.request_id,runtime:"1.0.0",transport:"web-rest",project:"znect-build",job_match:false,error:unique.length?"job_ambiguous":"job_not_found",discovery,log_reads:0,artifact_reads:0,partial:true};
 const m=unique[0],jobPath="/api/v1/jobs/"+m.id;
 const d=await read(jobPath);
 if(d?.job_id!==m.id||d.project_id!==scope.project_id||d.connection_id!==scope.connection_id||d.read_only!==true||d.job?.id!==m.id||!UUID.test(d.job?.workflowId??"")||hash(d.job.workflowId.toLowerCase())!==q.workflow_sha256||(m.workflow&&d.job.workflowId!==m.workflow))throw Error("job_identity");
 const status=["failed","success","succeeded","started","running","queued","canceled","cancelled","ended","not_run","blocked","on_hold","error"].includes(d.job.status)?d.job.status:"unknown";
 const result={version:1,request_id:q.request_id,runtime:"1.0.0",transport:"web-rest",project:"znect-build",job_match:true,workflow_match:true,recipe_verified:m.recipe_verified,job_status:status,discovery,steps:[],artifacts:[],observed:[],partial:true};
 if(isCoreReceipt(q,hash)){
  if(d.response_truncated===true)throw Error("job_identity");
  const receipt=await readCoreReceipt(read,scope,m,status,hash);
  return {...result,partial:false,log_reads:0,artifact_reads:1,core_receipt:receipt};
 }
 if(q.operation==="web_cibridge_receipt"){
  if(d.response_truncated===true)throw Error("job_identity");
  const receipt=await readCentralSummary(read,scope,m,status,hash);
  return {...result,partial:false,log_reads:0,artifact_reads:1,central_receipt:receipt};
 }
 const observed=new Set(),unitScans=new Map();let legacyScan=null;
 const note=(s)=>{for(const c of causes(s))observed.add(c);};
 const actions=(Array.isArray(d.job.steps)?d.job.steps:[]).flatMap(s=>(Array.isArray(s.actions)?s.actions:[]).map(a=>({...a,execution:s.execution}))).filter(a=>Number.isSafeInteger(a.stepNumber)&&a.stepNumber>=0&&a.stepNumber<=100000&&Number.isSafeInteger(a.execution)&&a.execution>=0&&a.execution<=10000&&a.isInsignificant!==true);
 const failed=actions.filter(a=>a.status==="failed"||a.outcome==="failed"||(Number.isInteger(a.exitCode)&&a.exitCode!==0));
 const selected=(failed.length?failed:actions.filter(a=>a.name==="Compile ARM64 and assemble mainlineDebug")).slice(0,3);
 if(!selected.length&&["failed","error","ended"].includes(status))selected.push(...actions.slice(-2));
 for(const a of selected){
  const rec={step:a.stepNumber,execution:a.execution,exit:Number.isSafeInteger(a.exitCode)&&Math.abs(a.exitCode)<=255?a.exitCode:null,streams:{}};
  for(const stream of ["stderr","stdout"]){
   try{
    const p={step_num:a.stepNumber,execution:a.execution,stream,max_chars:40000,view:"scan"},v=await read(jobPath+"/logs",p);
    if(v?.job_id!==m.id||v.project_id!==scope.project_id||v.connection_id!==scope.connection_id||v.step_num!==p.step_num||v.execution!==p.execution||v.stream!==stream||typeof v.output!=="string"||v.output.length>40000)throw Error("log_identity");
    rec.streams[stream]=logReceipt(v,note,observed);
    if(LEGACY_FAILED_JOBS.has(q.job_sha256)&&status==="failed"&&a.stepNumber===103&&stream==="stdout"&&v.log_view_version===1&&v.coverage==="provider_response_eof"&&v.source_truncated===false&&HASH.test(v.snapshot??"")&&v.diagnostic_matches?.error&&Number.isSafeInteger(v.diagnostic_matches.error.first_line))legacyScan={rec,scan:v};
    if(stream==="stdout"&&v.log_view_version===1&&v.coverage==="provider_response_eof"&&v.source_truncated===false&&Number.isSafeInteger(v.observed_utf16_units)&&v.observed_utf16_units>0&&v.observed_utf16_units<=30000&&/^[a-f0-9]{64}$/.test(v.snapshot??""))unitScans.set(rec,v);
   }catch(e){if(safeCode(e)==="http_429")throw e;rec.streams[stream]={read:false,error:safeCode(e)};}
  }
  result.steps.push(rec);
 }
 try{
  const a=await read(jobPath+"/artifacts");
  if(a?.job_id!==m.id||a.project_id!==scope.project_id||a.connection_id!==scope.connection_id||!Array.isArray(a.artifacts))throw Error("artifact_identity");
  const names=["diagnostics.json","build.log","assistant-summary.json","phase.txt","exit-code.txt"];
  if(q.job_sha256===STONE_FACES_JOB_SHA256)names.push("preflight-failures.txt","validation.json","validation-exit-code.txt","route-tests.log","stone-faces-ci.log");
  const chosen=[];
  for(const name of names){
   const rows=a.artifacts.filter(x=>typeof x.path==="string"&&x.path.length<=512&&x.path.split("/").pop()===name&&!x.path.split("/").some(y=>!y||y==="."||y==="..")&&!/\\|[\u0000-\u001f\u007f]|(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(x.path));
   if(rows.length===1)chosen.push({name,row:rows[0]});
   else if(name==="diagnostics.json"&&rows.length<=3)for(const row of rows)chosen.push({name,row});
  }
  result.artifact_count=a.artifacts.length;
  for(const {name,row} of chosen.slice(0,5)){
   const rec={type:name,read:false};
   try{
    const p={artifact_path:row.path,max_chars:40000,...(Number.isSafeInteger(row.execution)&&row.execution>=0?{execution:row.execution}:{})};
    const v=await read(jobPath+"/artifact",p);
    if(v?.job_id!==m.id||v.project_id!==scope.project_id||v.connection_id!==scope.connection_id||v.artifact_path!==row.path||(p.execution!==undefined&&v.execution!==p.execution)||typeof v.content!=="string"||v.content.length>40000)throw Error("artifact_identity");
    rec.read=true;rec.chars=v.content.length;rec.truncated=v.truncated===true;
    note(v.content);
    if(q.job_sha256===STONE_FACES_JOB_SHA256){
     if(name==="preflight-failures.txt"){
      const classes=[...new Set(v.content.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).slice(0,12).map(stoneFacesFailureClass))];
      rec.failure_classes=classes;
     }
     if(name==="validation.json"&&!rec.truncated){
      try{
       const parsed=JSON.parse(v.content);
       rec.validation={valid:parsed.valid===true,...(parsed.valid===false&&typeof parsed.error==="string"?{failure_class:stoneFacesFailureClass(parsed.error)}:{})};
      }catch{rec.validation={valid:false,failure_class:"validation_report_invalid"};}
     }
     if(name==="validation-exit-code.txt"&&/^\d{1,3}$/.test(v.content.trim())&&Number(v.content.trim())<=255)rec.exit=Number(v.content.trim());
     if(name==="route-tests.log"){
      const total=v.content.match(/Ran (\d+) tests? in /);
      const failures=v.content.match(/failures=(\d+)/),errors=v.content.match(/errors=(\d+)/);
      if(total)rec.route_tests={total:Number(total[1]),failures:Number(failures?.[1]??0),errors:Number(errors?.[1]??0),summary_complete:/^OK(?:\s|$)/m.test(v.content)||/FAILED \(/m.test(v.content)};
     }
     if(name==="stone-faces-ci.log"){
      const classes=causes(v.content);
      const special=stoneFacesFailureClass(v.content);
      rec.game_log={classification:special,observed:classes,chars:v.content.length,truncated:v.truncated===true};
     }
    }
    if(name==="assistant-summary.json"&&api31Pin(q)){
     if(v.read_only!==true||v.response_truncated===true||v.truncated!==false||! /^(?:[0-9]{1,6}\/)?android-smoke-report\/assistant-summary\.json$/.test(row.path))throw Error("artifact_identity");
     rec.api31_timeout=projectApi31Summary(v.content,d.job.workflowId,q.recipe_sha256,hash,a.artifacts,api31Pin(q));
    }
    if(!rec.truncated&&name==="diagnostics.json"){
     try{
      const j=JSON.parse(v.content);
      if(Number.isInteger(j.returncode)&&Math.abs(j.returncode)<=255)rec.exit=j.returncode;
      if(typeof j.first_error==="string")note(j.first_error);
      for(const f of Array.isArray(j.findings)?j.findings.slice(0,20):[]){
       if(["image","host_packages","input_archive","gradle_input","approval","disk","tools","integrity","download","link","include","memory"].includes(f?.category))observed.add(f.category);
       if(typeof f?.observed==="string")note(f.observed);
      }
     }catch{}
    }
    if(!rec.truncated&&name==="phase.txt"&&["image","transfer","prepare","native","package","complete"].includes(v.content.trim()))rec.phase=v.content.trim();
    if(!rec.truncated&&name==="exit-code.txt"&&/^\d{1,3}$/.test(v.content.trim())&&Number(v.content.trim())<=255)rec.exit=Number(v.content.trim());
   }catch(e){if(safeCode(e)==="http_429")throw e;rec.error=safeCode(e);}
   result.artifacts.push(rec);
  }
  result.artifacts.push(...await readCacheReports(read,jobPath,scope,m.id,a.artifacts));
  if(isLegacyNativeRun(d.job.workflowId,q.recipe_sha256,hash))result.artifacts.push(...await readLegacyNativeReport(read,jobPath,scope,m.id,a.artifacts,d.job.workflowId,q.recipe_sha256,hash));
  else result.artifacts.push(...await readLegacySmokeReport(read,jobPath,scope,m.id,a.artifacts,d.job.workflowId,q.recipe_sha256,hash));
  if(api31Pin(q)&&result.artifacts.some(x=>x.api31_timeout))result.artifacts.push(...await readApi31Details(read,jobPath,scope,m.id,a.artifacts,[API31_UID_RETEST,API31_LAZY_TTS].includes(api31Pin(q))?"all-native":api31Pin(q)===API31_STARTUP?(q.request_id==="cibridge-web-read-20261206-151800"?"native":true):false,api31Pin(q)));
 }catch(e){if(safeCode(e)==="http_429")throw e;result.artifacts_error=safeCode(e);}
 if(status==="failed"&&result.artifacts.some(a=>a.type==="gradle-cache-online.json"&&a.read&&a.summary?.failed_tasks?.includes(":app:testDebugUnitTest"))&&unitScans.size===1){
  const [rec,scan]=unitScans.entries().next().value;
  try{const p={step_num:rec.step,execution:rec.execution,stream:"stdout",max_chars:30000,view:"tail",snapshot:scan.snapshot},v=await read(jobPath+"/logs",p);result.unit_test_diagnostics=unitTestProjection(v,scan,scope,m.id,rec.step,rec.execution);}
  catch(e){if(safeCode(e)==="http_429")throw e;result.unit_test_diagnostics={read:false,error:safeCode(e)};}
 }
 if(legacyScan){const {rec,scan}=legacyScan;const start=Math.max(1,scan.diagnostic_matches.error.first_line-20);try{const p={step_num:rec.step,execution:rec.execution,stream:"stdout",max_chars:30000,view:"range",snapshot:scan.snapshot,start_line:start};const v=await read(jobPath+"/logs",p);result.clockwork_error_range=clockworkErrorRange(v,scan,scope,m.id,rec.step,rec.execution,start);}catch(e){if(safeCode(e)==="http_429")throw e;result.clockwork_error_range={read:false,error:safeCode(e)};}}
 result.observed=[...observed].sort();
 result.log_reads=result.steps.flatMap(x=>Object.values(x.streams)).filter(x=>x.read&&x.chars>0).length;
 result.artifact_reads=result.artifacts.filter(x=>x.read&&x.chars>0).length;
 return result;
}
async function selfTest(){
 const a="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",b="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",c="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
 const recipe="d".repeat(40),hash=v=>({[recipe]:"1".repeat(64),[b]:"2".repeat(64),[c]:"3".repeat(64)})[v]??"0".repeat(64);
 const q={operation:"web_job_read",request_id:"cibridge-web-read-20261204-073100",source_sha:RUNTIME,recipe_sha256:hash(recipe),workflow_sha256:hash(b),job_sha256:hash(c),not_before:"2026-12-04T05:00:00Z",not_after:"2026-12-04T05:20:00Z"};
 const base={job_id:c,project_id:"znect-build",connection_id:"circleci-main",read_only:true};
 const fixture=async(p,x)=>{
  if(p==="/health")return {status:"ok",configured_source_sha:RUNTIME};
  if(p==="/api/v1/projects")return {projects:[{id:"znect-build",connections:[{id:"circleci-main",provider:"circleci"}]}]};
  if(p==="/api/v1/runs")return {runs:[{id:a,createdAt:"2026-12-04T05:05:30Z",commitSha:recipe}]};
  if(p==="/api/v1/runs/"+a)return {run:{id:a,commitSha:recipe},workflows:[{workflow:{id:b},jobs:[{id:c}]}]};
  if(p==="/api/v1/jobs/"+c)return {...base,job:{id:c,workflowId:b,status:"failed",steps:[{execution:0,actions:[{stepNumber:104,status:"failed",exitCode:1}]}]}};
  if(p.endsWith("/logs"))return {...base,step_num:x.step_num,execution:x.execution,stream:x.stream,output:"context deadline exceeded\nPRIVATE_FIXTURE_DO_NOT_PRINT",truncated:false};
  if(p.endsWith("/artifacts"))return {...base,artifacts:[{path:"report/diagnostics.json",execution:0}]};
  if(p.endsWith("/artifact"))return {...base,artifact_path:x.artifact_path,execution:0,content:'{"returncode":1,"first_error":"undefined reference PRIVATE_FIXTURE_DO_NOT_PRINT"}',truncated:false};
  throw Error("unexpected_fixture_path");
 };
 const assert=(cond)=>{if(!cond)throw Error("self_test_failed");};
 assert(stoneFacesFailureClass("global ZNECT_BUILD_ENABLE_EXECUTION gate is closed")==="registry_or_gate");
 assert(stoneFacesFailureClass("authenticated CircleCI provider actor mismatch")==="provider_actor");
 assert(stoneFacesFailureClass("Docker daemon is unavailable")==="docker_unavailable");
 assert(stoneFacesFailureClass("preflight failure with private text")==="unclassified_preflight_failure");
 const healthFixture=await inspectHealth({...HEALTH_PROBE_REQUEST},async p=>{
  assert(p==="/health");
  return {status:"ok",configured_source_sha:"f".repeat(40),product_version:"1.0.0",legacy_backend:"not_configured"};
 });
 assert(healthFixture.configured_source_sha==="f".repeat(40));
 assert(healthFixture.product_version==="1.0.0");
 let rejected=false;try{requestShape({...HEALTH_PROBE_REQUEST,extra:true});}catch{rejected=true;}
 assert(rejected);
 const reject=async(fn,code)=>{let actual;try{await fn();}catch(e){actual=e.message;}assert(actual===code);};
 const r=await inspect(q,fixture,hash);
 assert(r.log_reads===2&&r.artifact_reads===1&&r.recipe_verified&&r.observed.includes("timeout")&&r.observed.includes("link")&&!JSON.stringify(r).includes("PRIVATE_FIXTURE"));
 await reject(()=>inspect({...q,extra:"x"},fixture,hash),"invalid_request");
 await reject(()=>inspect({...q,source_sha:"0".repeat(40)},fixture,hash),"invalid_request");
 await reject(()=>inspect({...q,not_after:"2026-12-05T05:00:00Z"},fixture,hash),"invalid_request");
 await reject(()=>inspect(q,(p,x)=>p==="/health"?{status:"ok",configured_source_sha:"0".repeat(40)}:fixture(p,x),hash),"wrong_runtime");
 await reject(()=>inspect(q,(p,x)=>p==="/api/v1/projects"?{projects:[{id:"forge",connections:[]}]}:fixture(p,x),hash),"scope_denied");
 await reject(()=>inspect(q,(p,x)=>p==="/api/v1/jobs/"+c?{...base,job:{id:c,workflowId:a}}:fixture(p,x),hash),"job_identity");
 await reject(()=>inspect(q,(p,x)=>p.endsWith("/logs")?Promise.reject(Error("http_429")):fixture(p,x),hash),"http_429");
 const partial=await inspect(q,async(p,x)=>p.endsWith("/logs")?{...await fixture(p,x),step_num:999}:fixture(p,x),hash);
 assert(partial.log_reads===0&&partial.artifact_reads===1&&partial.partial);
 const hintOnly=await inspect(q,async(p,x)=>{
   const v=await fixture(p,x);
   if(p==="/api/v1/runs")return {runs:v.runs.map(r=>({...r,branch:"main",commitSha:"e".repeat(40)}))};
   if(p==="/api/v1/runs/"+a)return {...v,run:{id:a,commitSha:"e".repeat(40)}};
   return v;
 },hash);
 assert(hintOnly.job_match&&!hintOnly.recipe_verified&&hintOnly.log_reads===2);
 const omittedWorkflow=await inspect(q,async(p,x)=>p==="/api/v1/runs/"+a?{run:{id:a,commitSha:recipe},workflows:[{jobs:[{id:c}]}]}:fixture(p,x),hash);
 assert(omittedWorkflow.job_match&&omittedWorkflow.workflow_match);
 const missing=await inspect(q,async(p,x)=>p==="/api/v1/runs"?{runs:[]}:fixture(p,x),hash);
 assert(missing.job_match===false&&missing.error==="job_not_found"&&missing.discovery.candidate_count===0);
 const scan=await inspect(q,async(p,x)=>{
   const v=await fixture(p,x);if(!p.endsWith("/logs"))return v;
   assert(x.view==="scan");
   return {...v,output:"tail without cause PRIVATE_FIXTURE_DO_NOT_PRINT",truncated:true,log_view_version:1,view:"scan",
     coordinate_space:"normalized_redacted_utf16",coverage:"provider_response_eof",source_truncated:false,provider_full_log_verified:false,
     source_byte_cap:7*1024*1024,observed_utf16_units:5650099,observed_lines:47944,
     counts_are_matching_lines_not_confirmed_failures:true,observed_end_reached:true,
     diagnostic_matches:{timeout:{count:1,first_line:47944,last_line:47944,last_offset:5650000,last_excerpt:"context deadline exceeded PRIVATE_FIXTURE_DO_NOT_PRINT"}}};
 },hash);
 assert(scan.log_reads===2&&scan.partial&&scan.observed.includes("timeout")&&scan.steps[0].streams.stdout.observed_lines===47944&&scan.steps[0].streams.stdout.diagnostic_matches.timeout.last_line===47944&&!JSON.stringify(scan).includes("PRIVATE_FIXTURE"));
 const malformed=await inspect(q,async(p,x)=>p.endsWith("/logs")?{...await fixture(p,x),log_view_version:1,view:"scan",observed_lines:99999999}:fixture(p,x),hash);
 assert(malformed.log_reads===0&&malformed.steps[0].streams.stdout.error==="log_identity");
 assert(r.steps[0].streams.stdout.coverage==="legacy_head"&&r.partial);
 // New exact central request, with no raw receipt or identifier output.
 const cq=CENTRAL_REQUEST;
 for(const k of Object.keys(cq))await reject(()=>inspect({...cq,[k]:"wrong"},fixture,hash),"invalid_request");
 const fakeRecipe="d".repeat(40),fakeRequest="cibridge-acceptance-20261205-000000";
 const h=v=>({[fakeRecipe]:cq.recipe_sha256,[b]:cq.workflow_sha256,[c]:cq.job_sha256,[fakeRequest]:CENTRAL_REQUEST_HASH})[v]??createHash("sha256").update(v).digest("hex");
 const summary={schema_version:1,scope:"cibridge-central-acceptance-only",status:"passed",stage:"complete",...CENTRAL_SOURCE,recipe_sha:fakeRecipe,request_id:fakeRequest,node:"v22.23.5",npm:"10.9.9",checks:Object.fromEntries(CENTRAL_CHECKS.map(k=>[k,true])),stages:CENTRAL_STAGES.map(id=>({id,status:"passed",exit_code:0})),locks:CENTRAL_LOCKS.map(x=>({...x})),cache:{files:340,bytes:146369552,sha256:"f".repeat(64)},dependency_audit:"not_run",live_scheduled_delivery:"not_run",browser_acceptance:"not_run",deployment_performed:false,private_fixture:"DO_NOT_PRINT"};
 const centralFixture=async(p,x)=>{
  if(p==="/api/v1/jobs/"+c)return {...base,job:{id:c,workflowId:b,status:"success",steps:[]}};
  if(p.endsWith("/artifacts"))return {...base,artifacts:[{path:"cibridge-acceptance-report/summary.json",execution:0}]};
  if(p.endsWith("/artifact"))return {...base,artifact_path:x.artifact_path,execution:0,content:JSON.stringify(summary),truncated:false};
  return fixture(p,x);
 };
 const cr=await inspect(cq,centralFixture,h);
 assert(cr.central_receipt.status==="passed"&&cr.central_receipt.stage_count===21&&cr.central_receipt.lock_hashes_verified&&cr.artifact_reads===1&&!cr.partial&&!JSON.stringify(cr).includes("DO_NOT_PRINT")&&!JSON.stringify(cr).includes(fakeRecipe));
 for(const bad of [{...summary,stages:summary.stages.filter(s=>!s.id.startsWith("direct_"))},{...summary,stages:summary.stages.slice(0,-1)},{...summary,stages:summary.stages.map((s,i)=>i===11?summary.stages[12]:i===12?summary.stages[11]:s)},{...summary,stages:summary.stages.map((s,i)=>i===11?{...s,status:"not_run"}:s)},{...summary,recipe_sha:"0".repeat(40)},{...summary,request_id:"wrong"},{...summary,source_commit:"0".repeat(40)},{...summary,stages:summary.stages.map((s,i)=>i===0?{...s,exit_code:false}:s)},{...summary,locks:summary.locks.map((s,i)=>i===0?{...s,packages:247}:s)},{...summary,deployment_performed:true}]){let rejected=false;try{verifyCentralSummary(bad,h);}catch(e){rejected=e.message==="central_summary_invalid";}assert(rejected);}
 await reject(()=>inspect(cq,async(p,x)=>p.endsWith("/artifact")?{...await centralFixture(p,x),truncated:true}:centralFixture(p,x),h),"central_artifact_identity");
 await reject(()=>inspect(cq,async(p,x)=>p.endsWith("/artifacts")?{...base,artifacts:[{path:"cibridge-acceptance-report/summary.json"},{path:"0/cibridge-acceptance-report/summary.json"}]}:centralFixture(p,x),h),"central_artifact_identity");
 const unitScope={project_id:"znect-build",connection_id:"circleci-main"};
 const unitText="com.znect.clockwork.packs.ExampleTest > failsSafely FAILED\n    java.lang.IllegalStateException at ExampleTest.kt:17\nPRIVATE_FIXTURE_DO_NOT_PRINT\n50 tests completed, 1 failed\n";
 const unitScan={snapshot:"a".repeat(64),observed_utf16_units:unitText.length};
 const unitTail={...base,step_num:104,execution:0,stream:"stdout",log_view_version:1,view:"tail",coordinate_space:"normalized_redacted_utf16",snapshot:unitScan.snapshot,coverage:"provider_response_eof",source_truncated:false,provider_full_log_verified:false,source_byte_cap:7*1024*1024,observed_end_reached:true,truncated:false,observed_utf16_units:unitText.length,offset:0,end_offset:unitText.length,output:unitText};
 const unitResult=unitTestProjection(unitTail,unitScan,unitScope,c,104,0);
 assert(unitResult.failures.length===1&&unitResult.failures[0].method==="failsSafely"&&unitResult.failures[0].line===17&&unitResult.counts.failed===1&&!JSON.stringify(unitResult).includes("PRIVATE_FIXTURE"));
 for(const bad of [{...unitTail,snapshot:"b".repeat(64)},{...unitTail,offset:1},{...unitTail,truncated:true},{...unitTail,source_truncated:true},{...unitTail,step_num:105},{...unitTail,job_id:b}]){
  let rejected=false;try{unitTestProjection(bad,unitScan,unitScope,c,104,0);}catch(e){rejected=e.message==="log_identity";}assert(rejected);
 }
 return await coreReceiptSelfTest()+" + 15/15 baseline + exact 21-stage central receipt + unit tail 7/7 + cache "+await cacheDiagnosticsSelfTest()+" + legacy smoke "+await legacySmokeSelfTest()+" + legacy native "+await legacyNativeSelfTest()+" + Clockwork range "+clockworkRangeSelfTest()+" + API31 timeout "+api31TimeoutSelfTest()+" + API31 details "+await api31DetailSelfTest();
}
let lastStage="local";
async function get(path,params){
 lastStage=path==="/health"?"health":path==="/api/v1/projects"?"catalog":path==="/api/v1/runs"?"run_list":path.includes("/diagnostics/")?"observed_diagnostics":path.includes("/runs/")?"run_details":path.endsWith("/logs")?"job_log":path.endsWith("/artifacts")?"artifact_list":path.endsWith("/artifact")?"artifact_read":"job_details";
 if(!/^\/(?:health|api\/v1\/(?:projects|runs(?:\/[0-9a-f-]{36})?|diagnostics\/[0-9a-f-]{36}|jobs\/[0-9a-f-]{36}(?:\/(?:logs|artifacts|artifact))?))$/i.test(path))throw Error("invalid_request");
 const token=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN;
 const url=new URL(path,ORIGIN);
 if(params)url.search=new URLSearchParams(params).toString();
 let res;
 try{res=await fetch(url,{method:"GET",headers:{Accept:"application/json",...(path==="/health"?{}:{Authorization:"Bearer "+token})},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(60000)});}catch{throw Error("transport_failed");}
 if(!res.ok){await res.body?.cancel().catch(()=>{});throw Error("http_"+res.status);}
 const chunks=[];let n=0;
 for await(const part of res.body){n+=part.length;if(n>1024*1024)throw Error("response_limit");chunks.push(part);}
 try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("invalid_response");}
}
try{
 if(process.argv[2]==="--self-test"){console.log("Cibridge Web transport fixtures: "+await selfTest()+" PASS");}
 else{
  if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REPOSITORY!=="Znect-god/znect-all-plugins"||process.env.GITHUB_REF!=="refs/heads/ci-bridge-2.0"||process.env.GITHUB_EVENT_NAME!=="push"||process.env.GITHUB_RUN_ATTEMPT!=="1"||!/^[a-f0-9]{64}$/.test(process.env.LEGACY_WEB_ACCEPTANCE_TOKEN??""))throw Error("invalid_request");
  const q=requestShape(JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8")));
  if(q.operation==="web_health_probe"){
   lastStage="health";
   const health=await inspectHealth(q,get);
   console.log("CIBRIDGE_WEB_HEALTH "+JSON.stringify(health));
  }else{
   const result=await inspect(q,get,v=>createHash("sha256").update(v).digest("hex"));
   console.log("CIBRIDGE_WEB_RECEIPT "+JSON.stringify(result));
   if((q.operation==="web_cibridge_receipt"&&result.central_receipt?.status!=="passed")||(!result.log_reads&&!result.artifact_reads))process.exitCode=1;
  }
 }
}catch(e){console.error("CIBRIDGE_WEB_READ_FAILED "+safeCode(e)+" stage="+lastStage);process.exitCode=1;}
