import {executorMeasurement} from "./openmw-executor-report.mjs";
// Operator-only bounded, read-only status check. Never print provider payloads or credentials.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseSyntheticModelEvidence} from "./synthetic-model-evidence.mjs";
const request=JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8"));
if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REPOSITORY!=="Znect-god/znect-all-plugins"||process.env.GITHUB_REF!=="refs/heads/ci-bridge-dev"||request.operation!=="acceptance"||!/^(?:cibridge-status-read-[0-9]{8}-[0-9]{6}|cibridge-diag-[a-f0-9]{24}-[a-f0-9]{16}-[0-9]{6})$(?![\s\S])/.test(request.request_id))throw Error("unauthorized");
const origin="https://znect-ci-bridge-public-candidate.znect699.workers.dev";
const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
const uuid=/^[a-f0-9-]{36}$/i;
if(!/^[a-f0-9]{64}$/.test(web||"")||!/^[a-f0-9]{64}$/.test(mcp||""))throw Error("credentials_not_configured");
async function call(path,token,body){
 const res=await fetch(origin+path,{method:body?"POST":"GET",headers:{Accept:"application/json, text/event-stream",...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":body.params.name}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(60000)});
 if(!res.ok){await res.body?.cancel();throw Error("http_"+res.status);}
 const chunks=[];let n=0;for await(const chunk of res.body){n+=chunk.length;if(n>1000000)throw Error("response_limit");chunks.push(chunk);}
 const raw=Buffer.concat(chunks).toString("utf8");
 if(res.headers.get("content-type")?.includes("text/event-stream")){for(const line of raw.split(/\r?\n/)){if(line.startsWith("data:")){const d=JSON.parse(line.slice(5));if(d.id===1)return d;}}throw Error("mcp_response_missing");}
 return JSON.parse(raw);
}
async function rpc(name,args){const d=await call("/mcp",mcp,{jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}});if(d.error||d.result?.isError||!d.result?.content?.[0]?.text)throw Error("mcp_failed");return JSON.parse(d.result.content[0].text);}
const health=await call("/health");if(health.configured_source_sha!==request.source_sha||health.status!=="ok")throw Error("wrong_runtime");
const select=d=>{const p=d.projects?.find(p=>p.name?.toLowerCase().replace(/ /g,"-")==="znect-build"||p.id==="znect-build");const c=p?.connections?.find(c=>c.provider==="circleci");if(!p?.id||!c?.id)throw Error("project_missing");return {project_id:p.id,connection_id:c.id};};
const statuses=new Set(["success","failed","not_run","running","queued","canceled","cancelled","error","unknown","skipped","pending","blocked","on_hold"]);
const cleanStatus=s=>statuses.has(s)?s:"other";
// Names/commit messages are only search hints, never authoritative product attribution.
const projectHint=r=>{const b=(r.branch||"").toLowerCase(),m=(r.commitMessage||"").toLowerCase();if(/openmw|morrowind/.test(b)||/^(feat|fix|ci|docs)\(openmw\)/.test(m))return "OpenMW SE";if(/(?:^|[\/-])pro(?:[\/-]|$)/.test(b)||/\(pro\)/.test(m))return "Znect Pro";if(/clockwork/.test(b)||/\(clockwork\)/.test(m))return "Clockwork";if(/forge/.test(b)||/\(forge\)/.test(m))return "Forge";if(/ci-bridge/.test(b)||/\(ci-bridge\)/.test(m))return "CI Bridge";return "Other";};
const safeDate=d=>typeof d==="string"&&Number.isFinite(Date.parse(d))?new Date(d).toISOString():null;
const category=()=>"Unverified";
const summarize=(rows,classify=category)=>{const groups={};for(const r of rows){const g=classify(r);const s=cleanStatus(r.status);if(!groups[g])groups[g]={count:0,latest:{status:s,created_at:safeDate(r.createdAt)},statuses:{}};groups[g].count++;groups[g].statuses[s]=(groups[g].statuses[s]||0)+1;}return groups;};

function sanitizedCacheSummary(raw,stage){
 if(typeof raw!=="string"||raw.length>40000||!["online","offline"].includes(stage))return null;
 let v;try{v=JSON.parse(raw)}catch{return null;}
 if(!v||v.schema_version!==1||v.stage!==stage||!Number.isInteger(v.exit_code)||v.exit_code<0||v.exit_code>255||
 !Array.isArray(v.failed_tasks)||v.failed_tasks.length>20||!Array.isArray(v.categories)||!Array.isArray(v.kotlin_diagnostics)||v.kotlin_diagnostics.length>20||typeof v.diagnostic_unknown!=="boolean")return null;
 const categories=["dependency_resolution","kotlin_compilation","unit_tests","lint","jdk","memory","offline_missing","network"];
 const kinds=["unresolved_reference","type_mismatch","type_inference","compose_context","visibility","other"];
 if(v.categories.length>categories.length||!v.categories.every(x=>categories.includes(x))||
 !v.failed_tasks.every(x=>typeof x==="string"&&/^:app:[A-Za-z0-9_]{1,100}$/.test(x)))return null;
 const diagnostics=[];
 for(const d of v.kotlin_diagnostics){
  if(!d||typeof d.path!=="string"||d.path.length>200||d.path.includes("..")||
  !/^app\/src\/(?:main|test|androidTest)\/(?:java|kotlin)\/com\/znect\/clockwork\/[A-Za-z0-9_./-]+\.kt$/.test(d.path)||
  !Number.isInteger(d.line)||d.line<1||d.line>999999||!Number.isInteger(d.column)||d.column<1||d.column>99999||!kinds.includes(d.category))return null;
  diagnostics.push({path:d.path,line:d.line,column:d.column,category:d.category});
 }
 return {stage,exit_code:v.exit_code,failed_tasks:[...new Set(v.failed_tasks)],categories:[...new Set(v.categories)],kotlin_diagnostics:diagnostics,diagnostic_unknown:v.diagnostic_unknown};
}
async function targetedDiagnostic(verifiedKeys=null){
 const [runKey,jobKey]=verifiedKeys??request.request_id.split("-").slice(2,4);
 const fp=(v,n)=>uuid.test(v||"")?createHash("sha256").update(v).digest("hex").slice(0,n):null;
 const error=e=>/^http_[0-9]{3}$/.test(e?.message||"")?e.message:"read_failed";
 const report={run_match:false,job_match:false,web:"not_run",mcp:"not_run",errors:{},failures:[],steps:[],partial:true};
 const codes=[
 ["command_identity",/Verify approved GitHub command identity|COMMAND_PARENT|COMMAND_SUBJECT|Outside approved time window/],
 ["request_validation",/invalid source_ref|unknown fields:|source_repository does not match|source_ref does not match|project is not enabled|build_target is not registered|unsupported request_source|repository_dispatch actor is not allowlisted|cannot read request or registry/],
 ["source_fetch_token",/ZNECT_BUILD_SOURCE_READ_TOKEN is required|GitHub repository access failed/],
 ["python_failure",/Traceback \(most recent call last\)|ModuleNotFoundError|AssertionError|FAILED \(/],
 ["shell_syntax",/syntax error near unexpected token|syntax error: unexpected end of file|unterminated quoted string|bad substitution/],
 ["shell_unbound",/unbound variable/],
 ["command_missing",/command not found|No such file or directory/],
 ["curl_failure",/curl: \([0-9]+\)/],
 ["git_failure",/fatal: |not a git repository/],
 ["junit_failed",/unit-test-summary|Gradle execution failed|missing passing JUnit evidence/i],
 ["gradle_failure",/BUILD FAILED|FAILURE: Build failed/],
 ["sdk_install",/Failed to install|Failed to find target|license.*not accepted/i],
 ["run_exit_only",/Exited with code exit status 1|Exited with code 1|exit status 1/],
 ["gate_closed",/Central execution gate is closed|Global or target execution gate is closed|Execution gate closed/],
 ["source_access",/GitHub repository access failed: HTTP [45][0-9]{2}|ZNECT_BUILD_SOURCE_READ_TOKEN is required/],
 ["source_sha",/Pinned source SHA verification failed|Resolved SHA mismatch/],
 ["recipe_tests",/FAILED \((?:failures|errors)=|ERROR: test_|FAIL: test_/],
 ["configuration",/Error calling workflow|config compilation failed|Unknown parameter|Cannot find a definition/],
 ["gradle_compile",/Compilation error|Compilation failed|Execution failed for task ':app:compile/],
 ["cache_repository_config",/Repository\/module configuration changed: review cache export first/],
 ["cache_dependency_resolution",/Could not resolve all (?:files|artifacts|dependencies)|Could not find com\.android\.tools\.build:gradle|Plugin \[id: [^\n]+ was not found/],
 ["cache_catalog_remember_import",/ClockFaceCatalogScreen\.kt[^\n]*Unresolved reference[^\n]*remember/i],
 ["cache_kotlin_errors",/e: (?:file:\/\/\/|\/)[^\n]+\.kt:[0-9]+:[0-9]+/],
 ["cache_incompatible_jdk",/Unsupported class file major version|Android Gradle plugin requires Java 17/],
 ["cache_timeout",/No output has been received|timed out|context deadline exceeded/i],
 ["gradle_tests",/Execution failed for task ':app:testDebugUnitTest|There were failing tests/],
 ["lint",/Lint found fatal errors|Execution failed for task ':app:lintDebug/],
 ["toolchain",/Unsupported Android source toolchain|Unverified toolchain|SDK location not found/],
 ["instrumentation",/Instrumentation artifact rejected|Instrumentation preflight rejected|Instrumentation summary rejected/],
 ["apk_provenance",/APK provenance|Missing selected artifact|Missing passing JUnit evidence/]
 ];
 const matched=new Set();
 const observed=new Set(),testFailures=new Map(),kotlinDiagnostics=new Map();
 const knownFixtureCauses=[
 ["python_file_digest_unavailable",/AttributeError: module 'hashlib' has no attribute 'file_digest'/],
 ["forge_fixture_origin",/ERROR: Unexpected Forge origin\./],
 ["forge_fixture_exact_sha",/ERROR: Exact repository SHA required\./],
 ["forge_fixture_checkout_dirty",/ERROR: Fresh clean checkout required, including ignored files\./],
 ["forge_fixture_output",/ERROR: Fresh output outside checkout required\./],
 ["forge_fixture_collector",/ERROR: Review collector or wrapper change before execution\./],
 ["forge_fixture_jdk_sdk",/ERROR: Verified JDK 17 and SDK 36 required\./],
 ["forge_fixture_java",/ERROR: JDK 17 required\./],
 ["forge_fixture_gradle",/ERROR: Gradle 8\.11\.1 required\./],
 ["forge_fixture_gate",/ERROR: Explicit audit gate required\./],
 ["forge_fixture_identity",/Dependency evidence identity or component count mismatch/]
 ];
 const classify=s=>{if(typeof s!=="string")return;
  for(const [id,re] of knownFixtureCauses)if(re.test(s))observed.add(id);
  // Only for this exact Clockwork cache diagnosis: project-relative Kotlin source
  // coordinates and bounded compiler categories; never emit the raw error/log.
  if(Object.hasOwn(cacheDiagnosticPins,request.request_id)){
   for(const hit of s.matchAll(/^e:\s+(?:file:\/\/\/|\/)[^\n]*?(app\/src\/(?:main|test|androidTest)\/(?:java|kotlin)\/com\/znect\/clockwork\/[A-Za-z0-9_\/.-]+\.kt):(\d{1,6}):(\d{1,5})\s+([^\r\n]*)/gm)){
    if(kotlinDiagnostics.size>=40)break;
    const [,path,line,column,message]=hit;
    if(path.includes("..")||path.length>240)continue;
    const unresolved=message.match(/^Unresolved reference[: ]+['\x60]?([A-Za-z_][A-Za-z0-9_]{0,63})['\x60]?\.?$/);
    const category=unresolved?"unresolved_reference":/argument type mismatch|type mismatch|return type mismatch/i.test(message)?"type_mismatch":/cannot infer (?:a )?type|not enough information to infer/i.test(message)?"type_inference":/smart cast/i.test(message)?"smart_cast":/composable/i.test(message)?"compose_context":/overload resolution ambiguity/i.test(message)?"ambiguous_overload":/no value passed/i.test(message)?"missing_argument":/too many arguments/i.test(message)?"extra_argument":/syntax error|expecting/i.test(message)?"syntax":/invisible|cannot access/i.test(message)?"visibility":/conflicting overload|redeclaration/i.test(message)?"declaration_conflict":"other";
    const rec={path,line:Number(line),column:Number(column),category,...(unresolved?{identifier:unresolved[1]}:{})};
    kotlinDiagnostics.set(path+":"+line+":"+column,rec);
   }
  }
  for(const m of s.matchAll(/^(FAIL|ERROR): (test_[A-Za-z0-9_]+) \(([A-Za-z0-9_.]+)\)/gm)){
   const key=createHash("sha256").update(m[2]).digest("hex").slice(0,16);
   testFailures.set(key,{kind:m[1],method_fingerprint:key,qualified_fingerprint:createHash("sha256").update(m[3]).digest("hex").slice(0,16)});
  }
  for(const [id,re] of [["assertion_0_1",/AssertionError: 0 != 1/],["assertion_1_0",/AssertionError: 1 != 0/],["assertion_2_0",/AssertionError: 2 != 0/],["assertion_3_0",/AssertionError: 3 != 0/],["file_missing",/FileNotFoundError/],["permission_denied",/PermissionError/],["assertion_false",/AssertionError: False is not true/],["assertion_true",/AssertionError: True is not false/],["value_error",/ValueError:/],["mock_error",/unittest\.mock/],["subprocess_error",/CalledProcessError/]])if(re.test(s))observed.add(id);
for(const [id,re] of codes)if(re.test(s))matched.add(id);
  for(const [id,re] of [["python_tests_ok",/Ran [0-9]+ tests[\s\S]{0,80}OK(?: \(skipped=[0-9]+\))?/],["registry_json",/valid JSON: projects\/registry.json/],["request_valid",/"valid"\s*:\s*true/],["gradle_started",/Welcome to Gradle|Starting a Gradle Daemon|> Task :app:/],["jdk_selected",/Gradle [0-9]+\.[0-9]+/],["source_revision_resolved",/Pinned source SHA verification/]])if(re.test(s))observed.add(id);
 };
 const knownSteps=new Set(["Verify approved GitHub command identity","Validate central build request","Checkout code","Checkout","Spin up environment","Initialize private Android smoke report","Validate APK provenance and run isolated Android smoke"]);
 try{
  const wscope=select(await call("/api/v1/projects",web)),mscope=select(await rpc("list_projects",{}));
  const read=(path,params={})=>call(path+"?"+new URLSearchParams({...wscope,...params}),web);
  const mrpc=(name,args)=>rpc(name,{...mscope,...args});
  const w=await read("/api/v1/runs",{limit:30}),m=await mrpc("list_recent_runs",{limit:30});
  if(!Array.isArray(w.runs)||!Array.isArray(m.runs))throw Error("invalid_catalog");
  const wr=w.runs.filter(r=>fp(r.id,24)===runKey),mr=m.runs.filter(r=>fp(r.id,24)===runKey);
  report.web_count=w.runs.length;report.mcp_count=m.runs.length;report.web_run_found=wr.length===1;report.mcp_run_found=mr.length===1;
  if(wr.length!==1||mr.length!==1||wr[0].id!==mr[0].id){report.errors.run="not_in_matching_bounded_catalog";return report;}
  const id=wr[0].id;report.run_match=true;report.run_status=cleanStatus(wr[0].status);report.matching_status=wr[0].status===mr[0].status;
  const jobs=new Set();let logCount=0;
  for(const [mode,fn] of [["web",()=>read("/api/v1/runs/"+id)],["mcp",()=>mrpc("get_run_details",{run_id:id})]]){
   try{const d=await fn();if(d.run?.id!==id||!Array.isArray(d.workflows))throw Error("identity");report[mode]="passed";for(const wf of d.workflows)for(const j of wf.jobs||[])if(fp(j.id,16)===jobKey)jobs.add(j.id);}
   catch(e){report.errors[mode]=error(e);}
  }
  if(jobs.size===0){
   try{const d=await read("/api/v1/diagnostics/"+id,{mode:"observed"});if(d.run?.id!==id||!Array.isArray(d.workflows))throw Error("identity");for(const wf of d.workflows)for(const item of wf.failed_jobs||[]){if(fp(item.job?.id,16)!==jobKey)continue;jobs.add(item.job.id);for(const l of item.failed_step_logs||[]){classify(l.stdout);classify(l.stderr);}}}catch(e){report.errors.observed=error(e);}
  }
  if(jobs.size!==1){report.errors.job="not_in_verified_run_details";return report;}
  const jid=[...jobs][0];report.job_match=true;
  const a=await read("/api/v1/jobs/"+jid),b=await mrpc("get_job_details",{job_id:jid});
  if(a.job?.id!==jid||b.job?.id!==jid||a.job.workflowId!==b.job.workflowId)throw Error("job_identity");
  report.job_status=cleanStatus(a.job.status);report.job_modes_match=a.job.status===b.job.status;
  if (jid === "e4d74396-99a9-4917-b99d-21213ab975d5" &&
      id === "5a0962c1-735d-4c70-9448-0eb1c7261ad9" &&
      a.job.workflowId === "4224e3ac-5f49-460d-b613-c0850becb6c1" && report.job_modes_match) {
    const measure = text => executorMeasurement(text, "openmw-executor-20261203-085928", "888e37954626543178453cfa9fdacddb485f7afe");
    report.openmw = {artifact:"unavailable"};
    try {
      const list = await read("/api/v1/jobs/"+jid+"/artifacts");
      const hits = (list.artifacts||[]).filter(x=>x.path==="openmw-probe-report/executor.json" || x.path==="executor.json");
      if (hits.length===1) {
        const item=hits[0], args={artifact_path:item.path,max_chars:4000};
        if(Number.isSafeInteger(item.execution)) args.execution=item.execution;
        const d=await read("/api/v1/jobs/"+jid+"/artifact",args);
        const m=d.job_id===jid && d.artifact_path===item.path && !d.truncated && typeof d.content==="string" && measure(d.content);
        if(m) report.openmw = {artifact:"verified",measurement:m};
      }
    } catch { report.openmw.artifact="read_failed"; }
  }
  const actions=(a.job.steps||[]).flatMap(s=>(s.actions||[]).map(x=>({...x,execution:s.execution}))).filter(x=>(x.status==="failed"||x.outcome==="failed"||(Number.isInteger(x.exitCode)&&x.exitCode!==0))&&x.isInsignificant!==true&&Number.isSafeInteger(x.stepNumber)&&Number.isSafeInteger(x.execution)).slice(0,3);
  for(const step of actions){
   const rec={name:knownSteps.has(step.name)?step.name:"other",step:step.stepNumber,execution:step.execution,exit:Number.isSafeInteger(step.exitCode)?step.exitCode:null,streams:{}};
   for(const stream of ["stdout","stderr"]){try{const p={step_num:step.stepNumber,execution:step.execution,stream,max_chars:40000};const d=await read("/api/v1/jobs/"+jid+"/logs",p);if(d.job_id!==jid||typeof d.output!=="string")throw Error("log_identity");classify(d.output);
    if(report.openmw && !report.openmw.measurement) {
      for (const line of d.output.split("\n")) {
        const m=executorMeasurement(line.trim(),"openmw-executor-20261203-085928","888e37954626543178453cfa9fdacddb485f7afe");
        if(m){report.openmw.measurement=m;report.openmw.measurement_source="job_log";break;}
      }
      for(const [key,re] of [["gate_closed",/^central execution gate closed$/m],["expired",/^expired probe$/m],["bad_request",/^invalid OpenMW executor request$/m]]) {
        if(re.test(d.output)) report.openmw[key]=true;
      }
    }
    rec.streams[stream]={read:true,chars:d.output.length,truncated:d.truncated===true};logCount++;}catch(e){rec.streams[stream]={read:false,error:error(e)};}}
   report.steps.push(rec);
  }

  // Exact cache05 only. Return bounded stage diagnostics from the already matched private job.
  if(request.request_id==="cibridge-status-read-20261204-144929"&&report.job_modes_match&&a.job.name==="central-android-build"&&
      fp(jid,64)===cacheDiagnosticPins[request.request_id].jobKey&&fp(a.job.workflowId,64)===cacheDiagnosticPins[request.request_id].workflowKey){
   report.cache={};
   try{
    const list=await read("/api/v1/jobs/"+jid+"/artifacts");
    const rows=Array.isArray(list.artifacts)?list.artifacts:[];
    for(const stage of ["online","offline"]){
     const name="gradle-cache-"+stage+".json";
     const hits=rows.filter(v=>typeof v.path==="string"&&v.path.split("/").pop()===name);
     if(hits.length!==1){report.cache[stage]={status:"not_uniquely_listed"};continue;}
     const item=hits[0],args={artifact_path:item.path,max_chars:40000,...(Number.isSafeInteger(item.execution)?{execution:item.execution}:{})};
     const d=await read("/api/v1/jobs/"+jid+"/artifact",args);
     if(d.job_id!==jid||d.artifact_path!==item.path||d.truncated===true){report.cache[stage]={status:"identity_or_truncation"};continue;}
     const summary=sanitizedCacheSummary(d.content,stage);
     report.cache[stage]=summary?{status:"verified",summary}:{status:"invalid_summary"};
    }
   }catch(e){report.cache.error=error(e);}
  }

  // Operator-only smoke evidence: never emit file names or raw artifact contents.
  if(a.job.name==="central-android-smoke"||report.steps.some(s=>s.name==="Validate APK provenance and run isolated Android smoke")){
   const e={status:"unavailable",identity:false,listed:false};
   report.android=e;
   try{
    const list=await read("/api/v1/jobs/"+jid+"/artifacts");
    const rows=Array.isArray(list.artifacts)?list.artifacts:[];
    e.artifact_count=rows.length;e.known_artifacts={};
    const get=async rel=>{
     const suffix=rel.replace(/^android-smoke-report\//,"");
     const items=rows.filter(v=>typeof v.path==="string"&&(v.path===rel||v.path.endsWith("/"+rel)||v.path===suffix||v.path.endsWith("/"+suffix)));
     const meta={matches:items.length,read:false};e.known_artifacts[rel]=meta;
     if(items.length!==1)return null;
     const item=items[0],args={artifact_path:item.path,max_chars:40000,...(Number.isSafeInteger(item.execution)?{execution:item.execution}:{})};
     const d=await read("/api/v1/jobs/"+jid+"/artifact",args);
     meta.identity=d.job_id===jid&&d.artifact_path===item.path;meta.truncated=d.truncated===true;
     if(!meta.identity||meta.truncated||typeof d.content!=="string")return null;
     meta.read=true;
     return d.content;
    };
    e.listed=true;
    const known=["preflight-error.txt","ci-run.json","job-exit-code.txt","ui-profile.txt","smoke-input.json","runner-exit-code.txt","emulator.log","avd-create.log","install.txt","launch.txt","screenshot.png","ui.xml","scenario-result.json","instrumentation-summary.json","instrumentation-raw.txt","crash.log","exit-code.txt","acceleration.log","sdk-install.log"];
    e.present_by_basename=known.filter(n=>rows.some(v=>typeof v.path==="string"&&v.path.split("/").pop()===n));
    const raw=await get("android-smoke-report/assistant-summary.json");
    if(raw){
     const x=JSON.parse(raw);
     e.identity_checks={version:x.version===1,project:x.project_id==="znect-clockwork",package:x.package==="com.znect.clockwork",ci_present:!!x.ci_run,workflow:!!x.ci_run&&x.ci_run.workflow_id===a.job.workflowId,job:x.ci_run?.job==="central-android-smoke",recipe_present:/^[a-f0-9]{40}$/.test(wr[0].commitSha||""),recipe:!!x.ci_run&&x.ci_run.recipe_sha===wr[0].commitSha};
     // No values from the private report are printed unless identity is confirmed.
     // The legacy run listing can omit revision. Require independent immutable
     // command/source/request fingerprints in that case, never relax the scope check.
     const exactFallback=recipeKeyFallback();
     function recipeKeyFallback(){
      return runKey==="3099faa1f520d1fc0b8cbd83"&&jobKey==="d7f18196c17de0de"&&
       fp(x.ci_run?.recipe_sha,64)===null&&
       createHash("sha256").update(String(x.ci_run?.recipe_sha||"")).digest("hex")==="e89ab51fdc7cf256c6dfe6af482b1ec1a00ad8be13619eed8beb52ae611c01e1"&&
       createHash("sha256").update(String(x.source_sha||"")).digest("hex")==="feffa6be45a60ad2cd74f02bcc23c9a3ad7b1f44fe02ca890beb3bf1dea3572f"&&
       createHash("sha256").update(String(x.request_id||"")).digest("hex")==="ad46da18e365ae7fdbef8833a9f8ab94d2e376e2a408a90230f08637bfb0dda1";
     }
     e.immutable_fingerprints_match=exactFallback;
     if(e.identity_checks.version&&e.identity_checks.project&&e.identity_checks.package&&e.identity_checks.ci_present&&e.identity_checks.workflow&&e.identity_checks.job&&(e.identity_checks.recipe||(!e.identity_checks.recipe_present&&exactFallback))){
      e.identity=true;e.status=["passed","failed","incomplete"].includes(x.status)?x.status:"unknown";
      e.api31=x.api===31;e.apk_hash_present=/^[a-f0-9]{64}$/.test(x.apk_sha256||"");
      e.codes=Object.fromEntries(["job","runner","smoke"].filter(k=>Number.isInteger(x.exit_codes?.[k])&&x.exit_codes[k]>=0&&x.exit_codes[k]<=255).map(k=>[k,x.exit_codes[k]]));
      e.lifecycle_steps=Array.isArray(x.steps)?x.steps.filter((v,i)=>v.index===i+1&&v.action===["rotate","rotate","night","night","memory"][i]&&v.status==="passed").length:null;
      e.instrumentation=["passed","failed","incomplete"].includes(x.instrumentation?.status)?x.instrumentation.status:"not_observed";
      e.tests=Array.isArray(x.instrumentation?.tests)?x.instrumentation.tests.length:null;
      const fixed=["job_nonzero_exit","runner_nonzero_exit","smoke_nonzero_exit","target_crash_marker","scenario_failed","scenario_step_failed"];
      e.failure_labels=Array.isArray(x.failures)?fixed.filter(k=>x.failures.includes(k)):[];
      const labels=["run/smoke/screenshot.png","run/smoke/ui.xml","run/ui-scenario/scenario-result.json","run/instrumentation/instrumentation-summary.json","run/instrumentation/instrumentation-raw.txt","smoke-input.json","ui-profile.txt","run/source-sha.txt","run/runner-exit-code.txt","run/smoke/exit-code.txt","run/smoke/install.txt","run/smoke/launch.txt"];
      e.evidence=Object.fromEntries(labels.map(k=>[k,!!x.evidence?.[k]]));
      e.missing_count=Array.isArray(x.missing)?x.missing.length:null;e.invalid_count=Array.isArray(x.invalid)?x.invalid.length:null;
      e.screenshot_present=!!x.evidence?.["run/smoke/screenshot.png"];
     }
    }
    const launch=await get("android-smoke-report/run/smoke/launch.txt"),install=await get("android-smoke-report/run/smoke/install.txt");
    if(e.identity){
     e.launch_observation={read:launch!==null,ok:/^Status: ok\s*$/m.test(launch||""),error:/Error type 3|Error: Activity class|unable to resolve Intent|Activity not started|SecurityException|Exception occurred|Error: /i.test(launch||""),timeout:/timeout|timed out/i.test(launch||"")};
     e.install_observation={read:install!==null,ok:/^Success\s*$/m.test(install||""),failed:/INSTALL_FAILED|Failure \[/.test(install||"")};
     e.launch_failure_types=[["unresolved_intent",/unable to resolve Intent/i],["missing_activity",/Error type 3|Activity class.*does not exist/i],["permission_denial",/Permission Denial|SecurityException/i],["activity_not_started",/Activity not started/i],["framework_exception",/Exception occurred/i],["explicit_error_status",/^Status: error/m]].filter(([,re])=>re.test(launch||"")).map(([id])=>id);
     const crash=await get("android-smoke-report/run/smoke/crash.log");
     e.target_crash_observed=crash!==null&&/(?:Process:\s*|Cmdline:\s*|>>>\s*)com\.znect\.clockwork(?=[:\s,]|$)/.test(crash);

    }
    const pre=await get("android-smoke-report/preflight-error.txt");
    const ins=await get("android-smoke-report/run/instrumentation/instrumentation-summary.json");
    const sc=await get("android-smoke-report/run/ui-scenario/scenario-result.json");
    if(pre!==null){e.preflight_empty=pre.trim()==="";for(const [id,re] of [["instrumentation_provenance",/Instrumentation artifact rejected/],["kvm",/KVM unavailable/],["sdk",/Android SDK unavailable/],["gate",/execution gate is closed/],["apk",/APK content SHA-256 mismatch/]])if(re.test(pre))observed.add(id);}
    if(ins){const v=JSON.parse(ins);const allowed=["instrumentation_gate_closed","unexpected_adb_device","unexpected_qemu","unexpected_boot","unexpected_api","unexpected_abi","target_not_installed","test_install_not_confirmed","unexpected_instrumentation_runner","instrumentation_raw_failed","nonpassing_test_status","missing_tests","unexpected_test_identity_or_count","missing_or_inconsistent_final_result","execution_or_result_error"];e.instrumentation_failure=allowed.includes(v.failure)?v.failure:v.status==="failed"?"other":null;}
    if(sc){const v=JSON.parse(sc);e.scenario_status=["passed","failed"].includes(v.status)?v.status:"other";}
   }catch(err){e.error=error(err);}
  }
  report.failures=[...matched];report.observed=[...observed];if(Object.hasOwn(cacheDiagnosticPins,request.request_id))report.kotlin_diagnostics=[...kotlinDiagnostics.values()];report.test_failures=[...testFailures.values()].slice(0,20);report.partial=actions.length===0||logCount!==actions.length*2||report.steps.some(s=>Object.values(s.streams).some(v=>v.truncated));
 }catch(e){report.errors.target=error(e);}
 return report;
}
// Narrow read-only evidence check for the observed public Runtime preflight.
// Only fingerprints and bounded non-identifying public compatibility results.
const runtimeCompatibilityPins={
  "jobKey": "44af7f62292a333ff07359d40600a931e82ce68af13734f857f79e738317d50f",
  "workflowKey": "00a4e0da4852c2d3314b6a8749039a8172f8d8c427ad9c3c6bb257276c833f2f",
  "recipeKey": "1c477f99a7fdd44aafad206ac26f921490dd8ae8513787a39ed46ae4a68fdf77",
  "requestKey": "592817665bb7a33e7fba7c482172eb5114e062e1cfaf6cadd6f852ed0978a8d5",
  "received": "2026-12-01T18:52:43Z"
};
const gitProbePins={
  "jobKey": "4e2a6fda3a6a71fbefd3da60e37e5b99c3e982b5939f07f9189ed4e9284ac923",
  "workflowKey": "d787f0126bc07196eb57f8f80b46f7145519fd703a9147563ed16f87132feabd",
  "recipeKey": "b73fdfd7c2f848998651bd5c001ac8f8a2b13c6bbace70179bba59de5ea59e7a",
  "requestKey": "f8bca0ef1645ca96e5b520a21b09aea5fcafe2eae067ea5126f21c99d3a7c5cf",
  "received": "2026-12-01T19:59:03Z"
};
async function runtimePublicEvidence(pins=runtimeCompatibilityPins,gitProbe=false){
 const hash=v=>createHash("sha256").update(String(v||"")).digest("hex");
 const {jobKey,workflowKey,recipeKey,requestKey,received}=pins;
 const report={scope:gitProbe?"public-git-probe-evidence":"public-runtime-preflight-evidence",run_match:false,job_match:false,identity:false,status:"incomplete"};
 try{
  const wscope=select(await call("/api/v1/projects",web)),mscope=select(await rpc("list_projects",{}));
  const read=(path,args={})=>call(path+"?"+new URLSearchParams({...wscope,...args}),web);
  const mrpc=(name,args)=>rpc(name,{...mscope,...args});
  const w=await read("/api/v1/runs",{limit:30}),m=await mrpc("list_recent_runs",{limit:30});
  if(!Array.isArray(w.runs)||!Array.isArray(m.runs))throw Error("catalog");
  const candidates=w.runs.filter(r=>uuid.test(r.id||"")&&m.runs.some(s=>s.id===r.id&&s.status===r.status)&&
   (hash(r.commitSha)===recipeKey||((gitProbe||r.status==="success")&&r.branch==="main"&&Math.abs(Date.parse(r.createdAt)-Date.parse(received))<=300000))).slice(0,5);
  report.candidate_count=candidates.length;
  for(const row of candidates){
   const a=await read("/api/v1/runs/"+row.id),b=await mrpc("get_run_details",{run_id:row.id});
   if(a.run?.id!==row.id||b.run?.id!==row.id)continue;
   const jobs=d=>(d.workflows||[]).flatMap(f=>(f.jobs||[])).filter(j=>hash(j.id)===jobKey);
   const x=jobs(a),y=jobs(b);
   if(x.length!==1||y.length!==1||x[0].id!==y[0].id)continue;
   report.run_match=true;
   const jid=x[0].id;
   const ja=await read("/api/v1/jobs/"+jid),jb=await mrpc("get_job_details",{job_id:jid});
   if(ja.job?.id!==jid||jb.job?.id!==jid||hash(ja.job.workflowId)!==workflowKey||ja.job.workflowId!==jb.job.workflowId||ja.job.status!==jb.job.status)throw Error("job_identity");
   report.job_match=true;
   // V3 job status uses outcome directly, while runStatusOf normalizes succeeded.
   const jobOutcome=ja.job.status;
   report.job_status=jobOutcome==="succeeded"?"success":cleanStatus(jobOutcome);
   report.provider_job_outcome=["success","succeeded","failed","canceled","cancelled","ended","started","queued","unknown"].includes(jobOutcome)?jobOutcome:"other";
   const listed=await read("/api/v1/jobs/"+jid+"/artifacts");
   const rows=Array.isArray(listed.artifacts)?listed.artifacts:[];
   async function artifact(name){
    const hits=rows.filter(v=>typeof v.path==="string"&&v.path.split("/").pop()===name);
    if(hits.length!==1)throw Error("artifact_identity");
    const item=hits[0],args={artifact_path:item.path,max_chars:40000,...(Number.isSafeInteger(item.execution)?{execution:item.execution}:{})};
    const d=await read("/api/v1/jobs/"+jid+"/artifact",args);
    if(d.job_id!==jid||d.artifact_path!==item.path||d.truncated===true||typeof d.content!=="string")throw Error("artifact_read");
    return d.content;
   }
   const recipe=await artifact("recipe-sha.txt"),req=await artifact("request-id.txt");
   report.identity=hash(recipe.trim())===recipeKey&&hash(req.trim())===requestKey;
   if(!report.identity)throw Error("artifact_identity");
   if(gitProbe){
    const e=JSON.parse(await artifact("git-probe.json"));
    if(e.scope==="fixed-isolated-executor"){
     const allowed=new Set(["executor_rejected","container_report_unreadable","report_exit_mismatch","invalid_report","remote_docker_rejected","source_work_overlap","isolation_failed","container_execution_preflight_failed"]);
     report.error=allowed.has(e.error)?e.error:"executor_error";report.status="failed";return report;
    }
    const inner=e.result,groups=["capabilities_seccomp","network_none_loopback_ok","no_visible_credential_channels","nonroot","private_tmp_writable","readonly_root_and_input","resource_bounds"];
    if(e.scope!=="isolated-runtime-result"||e.profile!=="python"||!inner||inner.schema_version!==1||inner.source_commit!=="a".repeat(40)||inner.source_tree!=="f9639e322ab20245a516107039f13456b6f800d4")throw Error("git_probe_identity");
    report.synthetic_tree_match=true;
    report.isolation_passed=groups.filter(k=>e.isolation?.[k]===true).length;
    const n=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max?v:null;
    report.regression=Object.fromEntries(["tests","skipped","failures","errors","elapsed_ms","exit_code"].map(k=>[k,n(inner[k],10000000)]));
    report.tree_unchanged=inner.source_tree_unchanged===true;
    const allowed=new Set(["fixture_probe_git_init","fixture_probe_git_commit","fixture_probe_git_clone","fixture_probe_git_read","fixture_probe_exec_denied","fixture_probe_exec_failed","permission_denied","readonly_filesystem","space_exhausted","missing_executable_or_file"]);
    for(const cause of ["helper_missing","missing_file","permission","fork","pack","upload_pack","protocol","hardlink","readonly","space","unsafe","identity","remote","thread","unknown"])allowed.add("synthetic_git_"+cause);
    report.diagnostic_categories=Array.isArray(inner.diagnostic_categories)?[...new Set(inner.diagnostic_categories.filter(v=>typeof v==="string"&&allowed.has(v)))].sort():[];
    report.status=report.job_status==="success"&&inner.status==="passed"&&report.regression.tests===5&&report.regression.skipped===0&&report.regression.exit_code===0&&report.tree_unchanged&&report.isolation_passed===7?"passed":inner.status==="failed"?"failed":"incomplete";
    return report;
   }
   const log=await artifact("public-compatibility.log");
   const parsed=log.split(/\r?\n/).flatMap(s=>{try{return [JSON.parse(s)]}catch{return []}});
   const evidence=parsed.filter(v=>v.scope==="public-runtime-compatibility-only");
   if(evidence.length!==1)throw Error("compatibility_report");
   const e=evidence[0];
   const flags=["--alias","--ctx-size","--gpu-layers","--host","--port","--threads"];
   const groups=["capabilities_seccomp","network_none_loopback_ok","no_visible_credential_channels","nonroot","private_tmp_writable","readonly_root_and_input","resource_bounds"];
   report.runtime_version=e.runtime_version==="b9354"?"b9354":"other";
   report.version_exit=e.version_exit===0?0:null;
   report.flags_passed=flags.filter(k=>e.flags?.[k]===true).length;
   report.isolation_passed=groups.filter(k=>e.isolation?.[k]===true).length;
   report.status=report.job_status==="success"&&e.status==="passed"&&report.runtime_version==="b9354"&&report.version_exit===0&&report.flags_passed===6&&report.isolation_passed===7?"passed":"incomplete";
   return report;
  }
 }catch(e){report.error=["catalog","job_identity","artifact_identity","artifact_read","compatibility_report","git_probe_identity"].includes(e.message)?e.message:"read_failed";}
 return report;
}
const icoreEvidencePins={
  "cibridge-status-read-20261201-220800": {"jobKey":"26716d621910c4bf943d2dd1639ab3f348fad7e37c14f8f676ae4ef95233df43","workflowKey":"49db3ac6736b89ae3a507594cf7d648594ba20dce155f038876da26088661481","recipeKey":"9fd79f6fb0020a2152073321ca194d8ee4857b6d0715820a6c040b5f8e59af01","requestKey":"7d567475d754d22a986a5bb2a18aedc5c2d19a771f7f0dfb94e062281a3a142b","sourceKey":"152d2e34dfc1c0987dc046a2ae08641d8b31ce3b5bc6dd49a566ba7da4b98d53","treeKey":"666aa1b8d77f1d4cf5a189beb2bfb9f8fb215a99e21bf32cbb7edca7ccc2f216","received":"2026-12-01T22:08:00Z","testScope":"synthetic-model-only","modelProfile":"qwen3selection"},
  "cibridge-status-read-20261201-220528": {"jobKey":"148721fff7e1c4010fddcaa91456a8d0ccc1c96288340f29737598cb44673045","workflowKey":"c129fa66a8ee6bd18d8ef246c697dfab256772729ee710521c3c6586c8e36a40","recipeKey":"3de0d36605fa95ecad08f986cc2c76c8cebd024f01449ae94c031866912f7ac2","requestKey":"6d0a2ec4423e6b5e34be6c2f3022876a29dc170655f56d65dc54562e06d9e383","sourceKey":"460a133f1b02e54065ced9a2d5e41f55fa8e1192bd0e1461b8cbe974b8a00e17","treeKey":"315d556a50e79442a8e267eb7632b1f75cf3aa98e0b42625f95bc27b334394ac","received":"2026-12-01T22:05:28Z","testScope":"synthetic-model-only","modelProfile":"qwen3selection"},
  "cibridge-status-read-20261201-215548": {"jobKey":"6d46361982bc7b99b0ae7f78963a33aae798f4bf5314eb981c2d2ad909d93f93","workflowKey":"2ef1d5f85cb065a9504d48d6fc7be5e8de25046fba42334fe82b4dbdf28c1be0","recipeKey":"57d821e313114455f70f9d415a26f0ec42d39db2f7873856bdba26af3065fec7","requestKey":"caa3c796417bb89152b176dc585e168fc37150a7b763fd55a2f6e3c00d2202ab","sourceKey":"460a133f1b02e54065ced9a2d5e41f55fa8e1192bd0e1461b8cbe974b8a00e17","treeKey":"315d556a50e79442a8e267eb7632b1f75cf3aa98e0b42625f95bc27b334394ac","received":"2026-12-01T21:55:48Z","testScope":"synthetic-model-only","modelProfile":"model15selection"},
  "cibridge-status-read-20261201-215624": {"jobKey":"eacbc8b1c065761cf5c64f0757bf52f6db79adf6a4109046390a8a1de1414cec","workflowKey":"fe5090cb3d1c6385a0bad5ede068e4dd2a5c0957742a779cef60ebfea4d604e2","recipeKey":"518845d1869e2929eccb5ed341408811279873424d0b1dbe0e289ea367f4c519","requestKey":"dca8129aa628d4650cd3b7b84eac2402eadb4ebd6067a137badebf23f8267fae","sourceKey":"460a133f1b02e54065ced9a2d5e41f55fa8e1192bd0e1461b8cbe974b8a00e17","treeKey":"315d556a50e79442a8e267eb7632b1f75cf3aa98e0b42625f95bc27b334394ac","received":"2026-12-01T21:56:24Z","testScope":"full-regression"},
  "cibridge-status-read-20261201-214214": {"jobKey":"41a4b67c4339c89accd27d13733070f37428d169519c34b90f87a3ac06de61ec","workflowKey":"206ae5ab7b1920433e91b4b17f38e91a5951b6a74b613bcc5ec2b6bd6f04663d","recipeKey":"5a21de705ba694242b8272efd6abffb467a759ab098fc1f95534e16df3ff4424","requestKey":"25010b03b4c1ecd353dd0ddf3ee72ef06f05b91b44569c205d6c075f9c2b70a3","sourceKey":"6b72a08a7a93395175de6dc69dfca56a10eae0258392fa22ceee0a2ceeca939e","treeKey":"33c2fff312d29624975c7a9cd128373c503c282c1706656e8cde426d952c05cc","received":"2026-12-01T21:42:14Z","testScope":"synthetic-model-only","modelProfile":"model15guarded"},
  "cibridge-status-read-20261201-214312": {"jobKey":"b6f9e0bf3ac2160a7c3ac5b86e783d0e3286afb39636058508c987812490b840","workflowKey":"2a68976fc3c47c02890db4facf0e037ddda9d7df9cf3668692bc6d1d0a3378a6","recipeKey":"75cbe9f64318935b24452c8ba7cf8ff19b32fe97f617d3dd340bc331eccaddd9","requestKey":"086d513ebb97fe6709c29cd8e41db909f07a006e390be4ed725940b9d43d4bfc","sourceKey":"6b72a08a7a93395175de6dc69dfca56a10eae0258392fa22ceee0a2ceeca939e","treeKey":"33c2fff312d29624975c7a9cd128373c503c282c1706656e8cde426d952c05cc","received":"2026-12-01T21:43:12Z","testScope":"full-regression"},
  "cibridge-status-read-20261201-213621": {"jobKey":"b4c54e946f0b0acb172ff7594543f88ed49fa66d79cb78ed79b98fc3385f142e","workflowKey":"8273c87835bc797b88166c2fd5a926fa89e99d1bd3a1d9e80c484f32433b7bc7","recipeKey":"23f8ad12b185b6a93bc303d2a77575d1e7e36efc7755fa00b496bbff0858ecb8","requestKey":"7e421f2e053f063ae59309f14d10d38d16a3e3aa952349e3ffccfa4cf25de47d","sourceKey":"06c722fac48b4b252044f5a73b969e0e38d1c3d7124c696aea7241471911fc19","treeKey":"1d11d124113d5da222151fe8ee1873d6dd7af34723b40e524f316335ff0f71cb","received":"2026-12-01T21:36:21Z","testScope":"synthetic-model-only","modelProfile":"model15guarded"},
  "cibridge-status-read-20261201-213700": {"jobKey":"4fccb3c79d1a0cc21b268855be34dda666a8f8078b51ab12721d2ada55e0d136","workflowKey":"ff5b231fb934f4a6d66c1aef759b1e9d58a4d57b39fb9a15ee28f8ddfe0784f0","recipeKey":"ee094eea44046cd154543b339120c7d7748a45220e4e0ad61cd5406dc5efedc3","requestKey":"96b36af79a88fe327a75be7592f4a6dbf65dcd6e94f869d00ac6b4d8b3451b32","sourceKey":"06c722fac48b4b252044f5a73b969e0e38d1c3d7124c696aea7241471911fc19","treeKey":"1d11d124113d5da222151fe8ee1873d6dd7af34723b40e524f316335ff0f71cb","received":"2026-12-01T21:37:00Z","testScope":"full-regression"},
  "cibridge-status-read-20261201-212300": {"jobKey":"7744031093a34d77c9ede1d168a4d0e5ae61c7fd142db1dbd5629141cf08fe2f","workflowKey":"e815689d094c760a813f62a10b534c4809a25993dfb1b503caf0151545729c9b","recipeKey":"b4883ae7cb3b96a8aa16466a3a60e1f4ff91e070250a01318bf1caa3aa8f87ca","requestKey":"c478772a9ad12f288c046077a0b7c9ff0884e05edff0d767ab09631ef39293a9","sourceKey":"b9989454a6ebd0941a487a442146bf25a6ef5687d1136238ac49dc4e122d39eb","treeKey":"e5582eabcb32a464680b97046f58a7400aa9305cb836f9044d1da81d7e2c1072","received":"2026-12-01T21:23:00Z","testScope":"full-regression"},
  "cibridge-status-read-20261201-212012": {"jobKey":"ca57657d86f4b4a2860e5b449bebb4eecbeff2104f69977ab80edc513ef819aa","workflowKey":"01989a113e0aeb0e3e395b191c1846aa4d0665b82321de546676aeb0529a90a2","recipeKey":"74f7db0b0acd99e94b3616b4ce55cbdd2332916ce18a1bed4bef50a78f2a36d0","requestKey":"ca13e672fc6e8df31f33fb90c30123732769f44e806a60e527f192685a54126a","sourceKey":"d6c57a1e8fba0bf3c919f8b8d81eab174164036db0cb2613437f6d74ab130950","treeKey":"4b4f9177da5ace0463ae1b08d85210e06bb831062b0d0e170b5ec25d8c80aaae","received":"2026-12-01T21:20:57Z","testScope":"synthetic-model-only","modelProfile":"model15holdout"},
  "cibridge-status-read-20261201-210600": {"jobKey":"95d0fedf8e119b2280b84b0bfb411f85f0d35acc75b651b65e5242c59071382f","workflowKey":"b1d51b1f4c67ded6ec66e0a141a63576af552c965032e3ea2378cee463e179b8","recipeKey":"d439efbda38d7b108a6ed6f352234512eb3414bf968c1885e57b7dca6cb01816","requestKey":"0eda18da002ab418ce18a7180247e213eca5793a41757d0ab4646b4cdef667d8","sourceKey":"ce8fec75ab0129be9cd2c73d39fbb435041afc0634c2019e4d08928ec99605ce","treeKey":"a9f1da31a908f759dc9f8489abbcab8cee9348c485268e5a00cf8e1ae1bc2faf","received":"2026-12-01T21:06:00Z","testScope":"synthetic-model-only","modelProfile":"model15"},
  "cibridge-status-read-20261201-205700": {"jobKey":"656fc48980da08be4398abd634e92ba7bca3cfe8ba2874a2dc5e5b84d2f661b1","workflowKey":"105cdce657fd7970c2a9a3631cdb2c56937e07f2bb8b86c2268632c0641a2374","recipeKey":"0f499ad5f3637667fe4106f87fd1c391adcd62d7bc023f66216587efda98abf8","requestKey":"635db89194e54b756a1796b811862dd80176ece8644a93be537ed29cccd41f8e","sourceKey":"ce8fec75ab0129be9cd2c73d39fbb435041afc0634c2019e4d08928ec99605ce","treeKey":"a9f1da31a908f759dc9f8489abbcab8cee9348c485268e5a00cf8e1ae1bc2faf","received":"2026-12-01T20:57:00Z","testScope":"full-regression"},
  "cibridge-status-read-20261201-205346": {"jobKey":"813a2b08afcb8dc70815b2ec53638b4a4d320e0ae6c6b8897372e465ddfc7bb7","workflowKey":"0e8258c53a55a1ffbe1ca789ee73bc08ddc8e0d8895526e21b55e4a850e2af5d","recipeKey":"98ccf7726618774adb3373dc56de00628228c9e3df26e8816d57f91b4826789c","requestKey":"f8a8b969636e5643b73ba0e7418bc3e4cff1c326be828bde3f95619ee34f6d9d","sourceKey":"becaa2c3ffd046815717dc49037da784636fdaaa609a33b821508c0b36344580","treeKey":"c7dd2dba54d641ea7ac7e4f2bb293548d191462c152610e06e409830449fd40a","received":"2026-12-01T20:53:46Z","testScope":"synthetic-model-only"},
  "cibridge-status-read-20261201-204500": {"jobKey":"7f756b51ff27bbd1effbe491caad44087604400de9dcaa1c49964346420c72e3","workflowKey":"89ea43ac088fc9f622cac3390ddea32cefe61fae285cfb527f098b9ed73bef3e","recipeKey":"29250d38c81507849e9de6bd4112b911c0886d4103af5ce83216b42a8464484f","requestKey":"5618b115d8196edcc7bb9381f1f1de78e92ad3408b8d6068cbadadfc6a40ddb1","sourceKey":"241e53c837be65a771eafe6bddbc68147b7d89a6eee46b57b96cd13dd892f2a5","treeKey":"39ed21de41b14f3544aac93d02f414e30f55b584e76432e3caadb150705caf17","received":"2026-12-01T20:45:00Z","testScope":"synthetic-model-only"},
  "cibridge-status-read-20261201-192410": {
    "jobKey": "de18fcedce3848c7701433e7d639886ce68f455139924cd16146d1c26f66204e",
    "workflowKey": "da3be2bf28f7a82fb1214cf2637274969545967669f67afa74334b3e6e2d7b34",
    "recipeKey": "3167269b0841f88be0e31e4f02e7613235e82a2b0d478b72dce6b6a59a96fd2a",
    "requestKey": "612f3856430ab01dba9422a1b7517a3231fe6b9b7ccddd74a4ff32fa2db602c9",
    "sourceKey": "6effb8a4838c11bffbb58538d4b6d3d8951195bd7314a56450353e19cd4cd952",
    "treeKey": "f730a7e4d7fa6782a88be9763b9b38700656ef029f978be18a8edf5797678e8f",
    "received": "2026-12-01T19:24:10Z"
  },
  "cibridge-status-read-20261201-194038": {
    "jobKey": "c2cf3d01ca1b1454936a83b258a9e390d1824092ccbfbbfb1a249de5a956050e",
    "workflowKey": "bb6b996a9f838f7a4d1f3d52fee24c0f54776b3dc1038c0202ae14e3fa4990e4",
    "recipeKey": "c638aea630e97d188005be3f213cebf0d10e52297d513571f44022fa0f9bb09c",
    "requestKey": "973f6a4e383fb8e0f10fe79569233c9ed948fe0c9843efda3d1bdcdeeac58202",
    "sourceKey": "8df212e437e95656a1049252e56d901fab95b3a5063fe22b47fb210266f8244c",
    "treeKey": "f3c43974995ef2846a50ebfd2b2d5e91ea46e85e06f8705e5232e8a6d88913d8",
    "received": "2026-12-01T19:40:38Z"
  },
  "cibridge-status-read-20261201-194812": {
    "jobKey": "8d4e4cc2b2bc27666f381dcd6133f6f73f0d38691162797928c511b9cad3f06f",
    "workflowKey": "fb357576e08c5f9fa477c4116b8b42c2663e6afbbb7851658bacaad7c811f182",
    "recipeKey": "5d3205600e48dd21e4e1d6135669f61cbcf03de9226dda9abc7cc7d586f5781f",
    "requestKey": "c96047b60061c534b48d4da939bfaa47db637c0d6c81bce7ad80233a32b2b7fc",
    "sourceKey": "cba585675d498c4d8dae916b4d338b55a92982261d1f38bc4ad0733c0cb889e4",
    "treeKey": "33da32436129976809c816563660e24d0b5dba37b3a6f9193e40ba2012b72854",
    "received": "2026-12-01T19:48:12Z"
  },
  "cibridge-status-read-20261201-200944": {
    "jobKey": "e346fde4b93c0b4f328ee31d3fd6e920a2de9f77cd066ad9379b12653b72ef52",
    "workflowKey": "ec36fa78bba6464e2f37c5e62721cf87b092fcb6aadff9e08174c5752aa8a911",
    "recipeKey": "e5cfcbbbb00fe8736e3792bd0806980cb517ddb957894d8c99814b0260253d54",
    "requestKey": "09dfe583d424deef61e351fc2c8f5afd415f18d24d92f991ac76cddc12910d0a",
    "sourceKey": "b79f73dd6627e6806ec4a87dcd282cb7943ded9b42cee0d80d71b7bece9515fa",
    "treeKey": "4691f4c08cd96a346afa72b6d2f1270b8cbe00d0f823499fcf848b3aa2100e35",
    "received": "2026-12-01T20:09:44Z",
    "testScope": "git-fixture-only"
  },
  "cibridge-status-read-20261201-201827": {
    "jobKey": "4709b7ced7b2f4958a317a347b24a527043873f6683a9663ff82069265e46c71",
    "workflowKey": "2d17da3d791d278dc5aaad584079c418127d2fb2aa84879cb6ec41e594d92551",
    "recipeKey": "3ecae369f5e858a910e51897fdbd5e6f67a5644632cac8e117b0245942ea1f2f",
    "requestKey": "15d85447acd30099eec535e96a69ee551b12660370cb9b16715ddb57958e8115",
    "sourceKey": "ba9d5cddc625ccb80f8bc7ee23a9151629cf6b73a191632662f00d19d2389703",
    "treeKey": "7cd3616d80e40805fbae531fced19df5f162e9158692ec90a230ae791cdd3129",
    "received": "2026-12-01T20:18:27Z",
    "testScope": "full-regression"
  },
  "cibridge-status-read-20261201-202610": {
    "jobKey": "530e2309012074c41e3ff04696633e83c0ecf6d8d207933811079bfac0f912c7",
    "workflowKey": "dd0a02887d077666b2c2455db8344625463d004a3fa2c16984b87292e97fa030",
    "recipeKey": "80b38fac242f1c2ba9060ba95ea4eda70fbfc7193861f34868cbbc027e529fa9",
    "requestKey": "4b28ab747a6a536386bd11c99bcf5ac6030c3157d5e6ec95fe1045e32ba38ae5",
    "sourceKey": "ba9d5cddc625ccb80f8bc7ee23a9151629cf6b73a191632662f00d19d2389703",
    "treeKey": "7cd3616d80e40805fbae531fced19df5f162e9158692ec90a230ae791cdd3129",
    "received": "2026-12-01T20:26:10Z",
    "testScope": "full-regression"
  }
};
async function icoreRegressionEvidence(pins){
 const hash=v=>createHash("sha256").update(String(v||"")).digest("hex");
 const {jobKey,workflowKey,recipeKey,requestKey,sourceKey,treeKey,received}=pins;
 const report={scope:"icore-regression-evidence",run_match:false,job_match:false,identity:false,status:"incomplete"};
 try{
  const wscope=select(await call("/api/v1/projects",web)),mscope=select(await rpc("list_projects",{}));
  const read=(path,args={})=>call(path+"?"+new URLSearchParams({...wscope,...args}),web);
  const mrpc=(name,args)=>rpc(name,{...mscope,...args});
  const w=await read("/api/v1/runs",{limit:30}),m=await mrpc("list_recent_runs",{limit:30});
  if(!Array.isArray(w.runs)||!Array.isArray(m.runs))throw Error("catalog");
  const candidates=w.runs.filter(r=>uuid.test(r.id||"")&&m.runs.some(s=>s.id===r.id&&s.status===r.status)&&
   (hash(r.commitSha)===recipeKey||(r.branch==="main"&&Math.abs(Date.parse(r.createdAt)-Date.parse(received))<=300000))).slice(0,5);
  report.candidate_count=candidates.length;
  for(const row of candidates){
   const a=await read("/api/v1/runs/"+row.id),b=await mrpc("get_run_details",{run_id:row.id});
   if(a.run?.id!==row.id||b.run?.id!==row.id)continue;
   const jobs=d=>(d.workflows||[]).flatMap(f=>(f.jobs||[])).filter(j=>hash(j.id)===jobKey);
   const x=jobs(a),y=jobs(b);
   if(x.length!==1||y.length!==1||x[0].id!==y[0].id)continue;
   report.run_match=true;
   const jid=x[0].id;
   const ja=await read("/api/v1/jobs/"+jid),jb=await mrpc("get_job_details",{job_id:jid});
   if(ja.job?.id!==jid||jb.job?.id!==jid||hash(ja.job.workflowId)!==workflowKey||ja.job.workflowId!==jb.job.workflowId||ja.job.status!==jb.job.status)throw Error("job_identity");
   report.job_match=true;
   // V3 job status uses outcome directly, while runStatusOf normalizes succeeded.
   const jobOutcome=ja.job.status;
   report.job_status=jobOutcome==="succeeded"?"success":cleanStatus(jobOutcome);
   report.provider_job_outcome=["success","succeeded","failed","canceled","cancelled","ended","started","queued","unknown"].includes(jobOutcome)?jobOutcome:"other";
   if(!["success","failed"].includes(report.job_status))return report;
   const listed=await read("/api/v1/jobs/"+jid+"/artifacts");
   const rows=Array.isArray(listed.artifacts)?listed.artifacts:[];
   async function artifact(name){
    const hits=rows.filter(v=>typeof v.path==="string"&&v.path.split("/").pop()===name);
    if(hits.length!==1)throw Error("artifact_identity");
    const item=hits[0],args={artifact_path:item.path,max_chars:40000,...(Number.isSafeInteger(item.execution)?{execution:item.execution}:{})};
    const d=await read("/api/v1/jobs/"+jid+"/artifact",args);
    if(d.job_id!==jid||d.artifact_path!==item.path||d.truncated===true||typeof d.content!=="string")throw Error("artifact_read");
    return d.content;
   }
   const hits=rows.filter(v=>typeof v.path==="string"&&v.path.split("/").pop()==="summary.json");
   if(hits.length!==1){
    report.error="summary_missing";
    const acts=(ja.job.steps||[]).flatMap(s=>(s.actions||[]).map(x=>({...x,execution:s.execution}))).filter(x=>(x.status==="failed"||x.outcome==="failed"||Number.isInteger(x.exitCode)&&x.exitCode!==0)&&Number.isSafeInteger(x.stepNumber)&&Number.isSafeInteger(x.execution)).slice(0,3);
    const causes=new Set();
    for(const action of acts)for(const stream of ["stdout","stderr"]){
     try{
      const data=await read("/api/v1/jobs/"+jid+"/logs",{step_num:action.stepNumber,execution:action.execution,stream,max_chars:12000});
      if(data.job_id!==jid||typeof data.output!=="string")continue;
      for(const [code,pattern] of [["command_guard",/iCore regression request rejected/],["source_scope",/source_http_40[134]/],["source_token",/source_read_token_missing/],["timeout",/timeout|timed out/i],["python_error",/Traceback|ModuleNotFoundError/],["docker_error",/Error response from daemon/]])if(pattern.test(data.output))causes.add(code);
     }catch{}
    }
    report.observed=[...causes];return report;
   }
   const e=JSON.parse(await artifact("summary.json"));
   report.identity=e.schema_version===1&&e.scope==="icore-regression-only"&&hash(e.recipe_sha)===recipeKey&&hash(e.request_id)===requestKey&&hash(e.source_commit)===sourceKey&&hash(e.source_tree)===treeKey;
   if(!report.identity)throw Error("artifact_identity");
   if(pins.testScope==="synthetic-model-only"){
    const model=parseSyntheticModelEvidence(e,report.job_status,pins.modelProfile??"model");
    return {...report,...model};
   }
   report.test_scope=e.test_scope==="git-fixture-only"?"git-fixture-only":(e.test_scope==="full-regression"||e.test_scope===undefined)?"full-regression":"other";
   if(report.test_scope!==(pins.testScope||"full-regression"))throw Error("artifact_identity");
   report.stage=["preflight","source_acquisition","isolated_regression","complete"].includes(e.stage)?e.stage:"other";
   const n=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max?v:null;
   report.source_verified=e.source_receipt?.verified===true;
   report.source_files=n(e.source_receipt?.files,256);
   report.source_bytes=n(e.source_receipt?.bytes,16*1024*1024);
   report.isolation_passed=n(e.isolation_passed,7);
   report.regression=Object.fromEntries(["tests","skipped","failures","errors","elapsed_ms","exit_code"].map(k=>[k,n(e.regression?.[k],10000000)]));
   report.tree_unchanged=e.regression?.source_tree_unchanged===true;
   const resourceKeys=["pids_start","pids_end","pids_peak_observed","pids_limit","pids_denied_delta","zombies_peak_observed","zombies_end","memory_peak_observed_bytes","scratch_peak_observed_bytes","samples"];
   if(e.regression?.resources&&typeof e.regression.resources==="object")report.resources=Object.fromEntries(resourceKeys.filter(k=>Number.isSafeInteger(e.regression.resources[k])&&e.regression.resources[k]>=0&&e.regression.resources[k]<=1e15).map(k=>[k,e.regression.resources[k]]));
   report.failure_fingerprints=Array.isArray(e.regression?.failure_fingerprints)?e.regression.failure_fingerprints.slice(0,20).filter(v=>v&&["FAIL","ERROR"].includes(v.kind)&&/^[a-f0-9]{24}$/.test(v.id||"")).map(v=>({kind:v.kind,id:v.id})):[];
   const diagnosticAllowed=new Set(["git_init_error","git_clone_error","git_commit_error","git_storage_unavailable","git_identity_missing","git_unsafe_ownership","git_protocol_denied","permission_denied","readonly_filesystem","space_exhausted","missing_executable_or_file","address_in_use","network_denied","fixture_probe_git_init","fixture_probe_git_commit","fixture_probe_git_clone","fixture_probe_git_read","fixture_probe_exec_denied","fixture_probe_exec_failed"]);
   for(const cause of ["hardlink","permission","readonly","no_space","protocol_denied","ownership","source_missing","destination_exists","object_error","helper_error","unsupported","identity","unknown","timeout","launch_error"])diagnosticAllowed.add("git_fixture_clone_"+cause);
   for(const cause of ["missing_file","upload_pack","receive_pack","pack_objects","index_pack","shell","fork_resource","thread_error","exec_format","argument_limit","too_many_files","remote_read","bad_file_descriptor","bad_address","not_directory","invalid_argument","file_busy","interrupted","io_error","child_signal"])diagnosticAllowed.add("git_fixture_clone_"+cause);
   report.diagnostic_categories=Array.isArray(e.regression?.diagnostic_categories)?[...new Set(e.regression.diagnostic_categories.filter(v=>typeof v==="string"&&diagnosticAllowed.has(v)))].sort():[];
   report.diagnostic_window_truncated=e.regression?.diagnostic_window_truncated===true;
   const allowed=["execution_gate_closed","invalid_identity","root_host_user","source_read_token_missing","source_http_401","source_http_403","source_http_404","source_http_429","source_transport_failed","source_acquisition_timeout","source_ref_changed","source_receipt_mismatch","source_receipt_count","acquisition_rejected","repository_identity_mismatch","commit_tree_mismatch","tree_identity_or_completeness","source_size_or_count_limit","blob_digest_mismatch","child_report_unreadable","executor_rejected","container_report_unreadable","container_execution_preflight_failed","isolation_failed","execution_receipt_mismatch","tests_failed","unreviewed_skips","unittest_summary_missing","timeout","execution_or_postverification_failed","job_rejected","regression_receipt_incomplete","test_scope_mismatch","fixture_count_mismatch"];
   if(e.status==="failed")report.error=allowed.includes(e.error)?e.error:"other_failure";
   report.status=report.job_status==="success"&&e.status==="passed"&&report.stage==="complete"&&report.source_verified&&report.source_files>0&&report.isolation_passed===7&&report.regression.tests>0&&(report.test_scope!=="git-fixture-only"||report.regression.tests===8)&&report.regression.skipped===0&&report.regression.exit_code===0&&report.tree_unchanged?"passed":e.status==="failed"?"failed":"incomplete";
   return report;
  }
 }catch(e){report.error=["catalog","job_identity","artifact_identity","artifact_read"].includes(e.message)?e.message:"read_failed";}
 return report;
}
// Exact operator-authorized cache diagnostic; hashes only, no raw private logs.
// Candidate discovery is bounded and identity is verified through both Bridge modes.
const cacheDiagnosticPins={
 "cibridge-status-read-20261204-144929":{jobKey:"2decd3cc23cfcf3789156bac41b571d44750b416dda05cf7486a3c1c15ab0b5d",workflowKey:"3385ac9d79380e628e76d32341d0434cd9ce52cbdc8866230505798d7f1df52f",recipeKey:"d2620e70aaa1c4351fc0aba1dbf3b13d1b05b7b5913a74d95931b43040771680",received:Date.parse("2026-12-03T06:01:45Z")},
 "cibridge-status-read-20261202-210100":{jobKey:"fbf77f8e97d960b5c8b0ec7ee4d94fb8de6fac63a7008ba1ae2b97560ee948db",workflowKey:"4075e6e88c2ba9bf33939ab9d1e84aa56598ff53013dfdf879226bb3b4992ca5",recipeKey:"9dd183f35921e3d32efa58537d97bbdbfec0272db11013c84bd0bb5443565b94",received:Date.parse("2026-12-02T20:10:00.000Z")},
 "cibridge-status-read-20261202-204700":{jobKey:"ea30b3cfefbdaf56af773eac2a7e4325c2394955f1e154b35cd9be0df30ef61d",workflowKey:"ede501258d01047c9189908f5af8eb6f0458eeabae1a6e8434d559441b5639a3",recipeKey:"743461280ce4d8e4c3198bdeefd8c078967ab37f527ab61cc10a8a02192a4af4",received:Date.parse("2026-12-02T20:35:58.000Z")}
};
async function cacheFailureDiagnostic({jobKey,workflowKey,recipeKey,received}){
 const hash=v=>createHash("sha256").update(String(v||"")).digest("hex");
 const report={run_match:false,job_match:false,errors:{}};
 try{
  const wscope=select(await call("/api/v1/projects",web)),mscope=select(await rpc("list_projects",{}));
  const read=(path,args={})=>call(path+"?"+new URLSearchParams({...wscope,...args}),web);
  const mrpc=(name,args)=>rpc(name,{...mscope,...args});
  const w=await read("/api/v1/runs",{limit:30}),m=await mrpc("list_recent_runs",{limit:30});
  if(!Array.isArray(w.runs)||!Array.isArray(m.runs))throw Error("invalid_catalog");
  const common=w.runs.filter(r=>uuid.test(r.id||"")&&m.runs.some(v=>v.id===r.id&&v.status===r.status));
  const exact=common.filter(r=>hash(r.commitSha)===recipeKey);
  const candidates=(exact.length?exact:common.filter(r=>r.branch==="main"&&Math.abs(Date.parse(r.createdAt)-received)<=300000)).slice(0,5);
  report.candidate_count=candidates.length;
  const matches=[];
  for(const row of candidates){
   const a=await read("/api/v1/runs/"+row.id),b=await mrpc("get_run_details",{run_id:row.id});
   if(a.run?.id!==row.id||b.run?.id!==row.id)continue;
   const jobs=d=>(d.workflows||[]).filter(f=>hash(f.workflow?.id)===workflowKey).flatMap(f=>(f.jobs||[])).filter(j=>hash(j.id)===jobKey);
   const x=jobs(a),y=jobs(b);
   if(x.length!==1||y.length!==1||x[0].id!==y[0].id)continue;
   const ja=await read("/api/v1/jobs/"+x[0].id),jb=await mrpc("get_job_details",{job_id:x[0].id});
   if(hash(ja.job?.id)!==jobKey||hash(jb.job?.id)!==jobKey||hash(ja.job?.workflowId)!==workflowKey||hash(jb.job?.workflowId)!==workflowKey||ja.job?.status!==jb.job?.status)continue;
   matches.push(hash(row.id).slice(0,24));
  }
  if(matches.length!==1){report.errors.discovery="not_in_matching_bounded_catalog";return report;}
  return await targetedDiagnostic([matches[0],jobKey.slice(0,16)]);
 }catch(e){report.errors.discovery=/^http_[0-9]{3}$/.test(e?.message||"")?e.message:"read_failed";return report;}
}
async function isolatedOpenmwEvidence() {
 const jid="ea76b330-e34b-4e6f-bcad-dca283d462c6", workflow="45054fd1-c757-4f27-b5db-641f7316d208";
 const sha="114595fd0e3ab2c0496aef90dfe5d22e18c51b18", req="openmw-executor-20261203-152559";
 const ws=select(await call("/api/v1/projects",web)), ms=select(await rpc("list_projects",{}));
 if(ws.project_id!==ms.project_id||ws.connection_id!==ms.connection_id)throw Error("scope");
 const read=(route,params={})=>call(route+"?"+new URLSearchParams({...ws,...params}),web);
 const w=await read("/api/v1/runs",{limit:30}),m=await rpc("list_recent_runs",{...ms,limit:30});
 const candidates=w.runs.filter(r=>uuid.test(r.id)&&m.runs.some(v=>v.id===r.id)&&r.branch==="main"&&
  (r.commitSha===sha||Math.abs(Date.parse(r.createdAt)-Date.parse("2026-12-03T15:26:11Z"))<=300000)).slice(0,5);
 for(const r of candidates){
  const pair=await Promise.all([read("/api/v1/runs/"+r.id),rpc("get_run_details",{...ms,run_id:r.id})]);
  if(!pair.every(v=>v.run?.id===r.id&&v.workflows?.some(f=>f.jobs?.some(j=>j.id===jid))))continue;
  const jobs=await Promise.all([read("/api/v1/jobs/"+jid),rpc("get_job_details",{...ms,job_id:jid})]);
  if(!jobs.every(v=>v.job?.id===jid&&v.job.workflowId===workflow&&["success","succeeded"].includes(v.job.status)))throw Error("job_identity");
  const list=await read("/api/v1/jobs/"+jid+"/artifacts");
  const hits=list.artifacts?.filter(v=>["executor.json","openmw-probe-report/executor.json"].includes(v.path));
  if(hits?.length!==1)throw Error("artifact_identity");
  const item=hits[0],args={artifact_path:item.path,max_chars:4000};
  if(Number.isSafeInteger(item.execution))args.execution=item.execution;
  const d=await read("/api/v1/jobs/"+jid+"/artifact",args);
  if(d.job_id!==jid||d.artifact_path!==item.path||d.truncated||typeof d.content!=="string")throw Error("artifact_read");
  const e=JSON.parse(d.content);
  const gates=["transfer_verified","source_tree_verified","lock_verified","linux_x86_64","uid_verified","capabilities_dropped","no_new_privileges","seccomp_filter","root_read_only","offline","boundary_verified"];
  if(e.project!=="znect-openmw-se"||e.request_id!==req||e.recipe_sha!==sha||e.source_sha!=="051d9ab03fc2eb306a7fcc414abffe17950cca95"||
     e.source_tree!=="06870096f5317a4d7969457e931994e6677056cc"||e.boundary!=="offline-docker-volume-v1"||
     e.image!=="python@sha256:9dd21fafb95870b99f9faa703a947d08feeb673048ad556e92ce503d0c086a95"||e.build_filesystem!=="/var/tmp/workspace"||
     !gates.every(k=>e[k]===true)||e.sensitive_env_detected!==false||e.native_build_started!==false||e.provider_policy_verified!==false||
     e.required_free_bytes!==21474836480||!Number.isSafeInteger(e.free_bytes)||e.free_bytes<e.required_free_bytes)throw Error("measurement");
  return {project_id:"znect-openmw-se",request_id:req,pipeline:r.id,workflow,job:jid,recipe_sha:sha,
    source_tree:e.source_tree,free_bytes:e.free_bytes,required_free_bytes:e.required_free_bytes,
    boundary_verified:true,provider_policy_verified:false,native_build_started:false};
 }
 throw Error("run_identity");
}
const openmwBuildRuns = {
 "cibridge-status-read-20261203-230200": ["d969332af4ba8d5b6b52216ea4befd723ac77540", "5ed667e1-de5d-4050-bf9f-32ecf1a54304", "748f3353-60c7-4351-9888-a4828eb58a70","2026-12-03T22:45:05Z"],
 "cibridge-status-read-20261203-225403": ["d969332af4ba8d5b6b52216ea4befd723ac77540", "5ed667e1-de5d-4050-bf9f-32ecf1a54304", "748f3353-60c7-4351-9888-a4828eb58a70","2026-12-03T22:45:05Z"],
 "cibridge-status-read-20261203-224505": ["d969332af4ba8d5b6b52216ea4befd723ac77540", "5ed667e1-de5d-4050-bf9f-32ecf1a54304", "748f3353-60c7-4351-9888-a4828eb58a70","2026-12-03T22:45:05Z"]
};
async function readOpenmwBuild([sha,workflow,jid,issued]){
 const ws=select(await call("/api/v1/projects",web)),ms=select(await rpc("list_projects",{}));
 if(ws.project_id!==ms.project_id||ws.connection_id!==ms.connection_id)throw Error("scope");
 const read=(route,params={})=>call(route+"?"+new URLSearchParams({...ws,...params}),web);
 const w=await read("/api/v1/runs",{limit:30}),m=await rpc("list_recent_runs",{...ms,limit:30});
 for(const r of w.runs.filter(r=>uuid.test(r.id)&&m.runs.some(v=>v.id===r.id)&&r.branch==="main"&&
     (r.commitSha===sha||Math.abs(Date.parse(r.createdAt)-Date.parse(issued))<=300000)).slice(0,6)){
  const modes=await Promise.all([read("/api/v1/runs/"+r.id),rpc("get_run_details",{...ms,run_id:r.id})]);
  if(!modes.every(v=>v.run?.id===r.id&&v.workflows?.some(f=>f.jobs?.some(j=>j.id===jid))))continue;
  const jobs=await Promise.all([read("/api/v1/jobs/"+jid),rpc("get_job_details",{...ms,job_id:jid})]);
  if(!jobs.every(v=>v.job?.id===jid&&v.job.workflowId===workflow&&v.job.status===jobs[0].job.status))throw Error("job_identity");
  const job=jobs[0].job, result={project_id:"znect-openmw-se",pipeline:r.id,workflow,job:jid,recipe_sha:sha,
    status:["failed","succeeded","success","running","started","canceled","cancelled","ended","queued"].includes(job.status)?job.status:"unknown",
    causes:[],phases:[]};
  const known={apt_transport:/Failed to fetch|Could not connect to snapshot|Unable to connect to snapshot/i,
    apt_index:/does not have a Release file|repository .* is not signed/i,apt_package:/Unable to locate package/,
    image_pull:/failed to resolve source metadata|pull access denied/i,python_version:/has no attribute 'file_digest'/,
    source_fetch:/git.*fetch.*returned non-zero|unable to access|early EOF/i,source_check:/SOURCE_[A-Z_]+MISMATCH/,
    archive:/download unavailable or archive hash mismatch/,missing_tool:/OPENMW_HOST_TOOL_MISSING/,
    source_tests:/FAILED \((errors|failures)=|test suite failed/i,integrity:/Gradle.*verification failed|dependency verification failed/i,
    build_context:/failed to compute cache key|no source files were specified/i,capacity:/no space left on device/i,
    compiler:/fatal error:|undefined reference to/,permission:/permission denied/i};
  const steps=(job.steps||[]).flatMap(s=>(s.actions||[]).map(a=>({...a,execution:s.execution})));
  const build=steps.find(a=>a.name==="Compile ARM64 and assemble mainlineDebug"&&Number.isSafeInteger(a.stepNumber)&&Number.isSafeInteger(a.execution));
  if(build){
    result.build_action=["running","started","success","succeeded","failed"].includes(build.status)?build.status:"unknown";
    try{
      const data=await read("/api/v1/jobs/"+jid+"/logs",{step_num:build.stepNumber,execution:build.execution,stream:"stdout",max_chars:40000});
      if(data.job_id===jid&&typeof data.output==="string"){
        const markers={image_base:/load metadata for|pulling from library\/python/i,apt_index:/Get:\d+.*InRelease/i,
         apt_install:/Setting up (?:cmake|llvm|git)|Unpacking (?:cmake|llvm|clang)/i,download_ready:/OPENMW_SOURCE_REPLAY_VERIFIED/,
         native_cache:/verified downloads\//,maven_ready:/Verified Maven files:/,native_start:/OPENMW_ARM64_BUILD_STARTED/,engine_link:/Linking .*libopenmw\.so/};
        result.observed=Object.keys(markers).filter(k=>markers[k].test(data.output));result.bounded_log=true;result.log_chars=data.output.length;result.truncated=data.truncated===true;
        result.docker_stages=[...new Set(Array.from(data.output.matchAll(/^#(\d{1,2})\s/gm),x=>Number(x[1])))].slice(-8);
        result.apt_wait=/Ign:\d+|Connection (?:timed out|failed)|Could not connect|Temporary failure resolving/i.test(data.output);
        result.apt_download=/Get:\d+|Fetched \d+|Reading package lists/i.test(data.output);
        result.errors_seen=Object.keys(known).filter(k=>known[k].test(data.output));
      }
    }catch{result.bounded_log=false;}
  }
  const failed=(job.steps||[]).flatMap(s=>(s.actions||[]).map(a=>({...a,execution:s.execution}))).filter(a=>a.isInsignificant!==true&&Number.isSafeInteger(a.stepNumber)&&Number.isSafeInteger(a.execution)&&(a.status==="failed"||a.outcome==="failed"||a.exitCode>0)).slice(0,3);
  for(const a of failed)for(const stream of ["stdout","stderr"]){
    const d=await read("/api/v1/jobs/"+jid+"/logs",{step_num:a.stepNumber,execution:a.execution,stream,max_chars:40000});
    if(d.job_id!==jid||typeof d.output!=="string")throw Error("log_identity");
    for(const [cause,re] of Object.entries(known))if(re.test(d.output)&&!result.causes.includes(cause))result.causes.push(cause);
    for(const hit of d.output.matchAll(/^(?:E: Unable to locate package ([a-z0-9+.-]{1,48})|failed (downloads\/[a-zA-Z0-9_.-]{1,100}) download unavailable)/gm)){
     result.input=hit[1]||hit[2];
    }
  }
  const artifacts=await read("/api/v1/jobs/"+jid+"/artifacts");for(const name of ["phase.txt","exit-code.txt"]){
    const hits=(artifacts.artifacts||[]).filter(x=>x.path===name||x.path==="openmw-build-report/"+name);
    if(hits.length!==1)continue;
    const item=hits[0],args={artifact_path:item.path,max_chars:128,...(Number.isSafeInteger(item.execution)?{execution:item.execution}:{})};
    const d=await read("/api/v1/jobs/"+jid+"/artifact",args);
    if(d.job_id!==jid||d.artifact_path!==item.path||d.truncated)throw Error("artifact_identity");
    const v=(d.content||"").trim();if(/^(image|transfer|prepare|native|package|complete|[0-9]{1,3})$/.test(v))result.phases.push(v);
  }
  return result;
 }
 throw Error("run_identity");
}
if(Object.hasOwn(openmwBuildRuns,request.request_id)){
 console.log(JSON.stringify({bridge_openmw_build:await readOpenmwBuild(openmwBuildRuns[request.request_id])}));
}else if(request.request_id==="cibridge-status-read-20261203-152559"){
 const result=await isolatedOpenmwEvidence();console.log(JSON.stringify({bridge_openmw_isolation:result}));
}else if(Object.hasOwn(cacheDiagnosticPins,request.request_id)){
 const result=await cacheFailureDiagnostic(cacheDiagnosticPins[request.request_id]);console.log(JSON.stringify({bridge_cache_failure:result}));if(!result.run_match||!result.job_match)process.exitCode=1;
}else if(request.request_id==="cibridge-status-read-20261201-195903"){
 const result=await runtimePublicEvidence(gitProbePins,true);console.log(JSON.stringify({bridge_git_probe_evidence:result}));if(result.status!=="passed")process.exitCode=1;
}else if(Object.hasOwn(icoreEvidencePins,request.request_id)){
 const result=await icoreRegressionEvidence(icoreEvidencePins[request.request_id]);console.log(JSON.stringify({bridge_icore_regression_evidence:result}));if(result.status!=="passed")process.exitCode=1;
}else if(request.request_id==="cibridge-status-read-20261201-185258"||request.request_id==="cibridge-status-read-20261201-185628"){
 const result=await runtimePublicEvidence();
 console.log(JSON.stringify({bridge_runtime_public_evidence:result}));
 if(result.status!=="passed")process.exitCode=1;
}else if(request.request_id.startsWith("cibridge-diag-")){
 const result=await targetedDiagnostic();console.log(JSON.stringify({bridge_target_diagnostic:result}));if(!result.run_match||!result.job_match)process.exitCode=1;
}else{
try{
 const errors={};let w=[],m=[],q="",args;try{const wa=select(await call("/api/v1/projects",web));q=new URLSearchParams(wa).toString();const wr=await call("/api/v1/runs?"+q+"&limit=30",web);if(!Array.isArray(wr.runs))throw Error("invalid_run_list");w=wr.runs;}catch(e){errors.web=/^http_\d+$/.test(e.message)?e.message:"read_failed";}try{args=select(await rpc("list_projects",{}));const mr=await rpc("list_recent_runs",{...args,limit:30});if(!Array.isArray(mr.runs))throw Error("invalid_run_list");m=mr.runs;}catch(e){errors.mcp=/^http_\d+$/.test(e.message)?e.message:"read_failed";}
 const report={errors,web_count:w.length,mcp_count:m.length,matching_ids:!Object.keys(errors).length&&w.length===m.length&&w.every((r,i)=>r.id===m[i].id&&r.status===m[i].status),groups:summarize(w),mcp_groups:summarize(m),unverified_hint_groups:summarize(w,projectHint),mcp_unverified_hint_groups:summarize(m,projectHint),product_attribution:"unverified_without_exact_source_receipt",details:[]};
 for(const status of ["not_run","success","failed"]){const run=(w.length?w:m).find(r=>r.status===status&&uuid.test(r.id||""));if(!run)continue;const d={status,project:category(run),project_hint:projectHint(run)};try{if(!q)throw Error("no_web_scope");const v=await call("/api/v1/runs/"+run.id+"?"+q,web);d.web="passed";d.workflow_count=Array.isArray(v.workflows)?v.workflows.length:null;d.workflow_status=v.workflows_status==="partial"?"partial":v.workflows_status==="unavailable"?"unavailable":"not_reported";}catch(e){d.web=/^http_\d+$/.test(e.message)?e.message:"failed";}try{if(!args)throw Error("no_mcp_scope");await rpc("get_run_details",{...args,run_id:run.id});d.mcp="passed";}catch(e){d.mcp=/^http_\d+$/.test(e.message)?e.message:"failed";}report.details.push(d);}
 console.log(JSON.stringify({bridge_project_status:report}));if(Object.keys(errors).length)process.exitCode=1;
}catch(e){console.log(JSON.stringify({bridge_project_status:{error:/^http_\d+$/.test(e.message)?e.message:"read_failed"}}));process.exitCode=1;}

}
