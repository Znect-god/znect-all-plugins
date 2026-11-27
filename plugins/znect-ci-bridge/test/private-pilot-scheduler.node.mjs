import {test} from "node:test";
import assert from "node:assert/strict";
import {parsePilot,pollPilot,verifyLegacyRunRevision,enrichPilotRuns,bindDiagnosticRevision,observePreflightNotRun,isPreflightDiagnosticStatus} from "../scripts/private-pilot-scheduler.mjs";
const now=Date.parse("2026-11-25T16:00:00.000Z");
const pilot={request_id:"forge-pilot-001",project_id:"znect-forge",build_target:"android-debug",recipe_sha:"a".repeat(40),source_sha:"b".repeat(40),recipe_branch:"work/forge-0.7.0-apk-artifact",not_before:"2026-11-25T15:00:00.000Z",expires_at:"2026-11-25T17:00:00.000Z"};
const run={id:"123e4567-e89b-42d3-a456-426614174001",projectId:"znect-build",commitSha:pilot.recipe_sha,branch:pilot.recipe_branch,createdAt:"2026-11-25T15:30:00.000Z",status:"failed",providerPhase:"ended"};
const envelope=runs=>({project:{id:"znect-build",provider:"circleci"},runs});
const invoke=(runs,publish=async()=>({published:true}),extra={})=>pollPilot({enabled:true,config:JSON.stringify(pilot),now,readRuns:async()=>envelope(runs),publish,...extra});
test("disabled or expired performs no I/O",async()=>{
 const fail=()=>{throw Error("unexpected I/O")};
 assert.deepEqual(await invoke([],fail,{enabled:false,readRuns:fail}),{status:"disabled"});
 assert.deepEqual(await invoke([],fail,{now:Date.parse(pilot.expires_at),readRuns:fail}),{status:"outside_window"});
});
test("rejects wrong project, branch, unbounded window and extra fields",()=>{
 for(const patch of [{project_id:"clockwork"},{recipe_branch:"main"},{expires_at:"2026-12-01T00:00:00.000Z"},{other:true}])assert.throws(()=>parsePilot(JSON.stringify({...pilot,...patch}),now));
});
test("only exact in-window SHA and branch; no guesses from missing revision",async()=>{
 const fail=()=>{throw Error("unexpected publish")};
 assert.equal((await invoke([{...run,commitSha:undefined}],fail)).status,"missing_recipe_revision");
 assert.equal((await invoke([{...run,commitSha:"c".repeat(40)}],fail)).status,"recipe_revision_mismatch");
 assert.equal((await invoke([{...run,createdAt:"2026-11-25T14:00:00.000Z"}],fail)).status,"awaiting_exact_run");
 assert.equal((await invoke([{...run,branch:"main"}],fail)).status,"awaiting_exact_run");
 assert.equal((await invoke([{...run,status:"running"}],fail)).status,"awaiting_terminal");
 assert.equal((await invoke([run,{...run,id:"123e4567-e89b-42d3-a456-426614174002"}],fail)).status,"ambiguous_run");
});
test("one exact terminal run yields only scoped immutable request",async()=>{
 const result=await invoke([run],async r=>{assert.deepEqual(r,{request_id:pilot.request_id,project_id:pilot.project_id,build_target:pilot.build_target,recipe_sha:pilot.recipe_sha,source_sha:pilot.source_sha,run_id:run.id});return {published:true};});
 assert.equal(result.status,"published");
 assert.equal((await invoke([run],async()=>({published:false,reason:"already_exists"}))).status,"already_exists");
});

test("unique push request branch must be derived from exact request ID",async()=>{
 const p={...pilot,recipe_branch:"requests/forge/"+pilot.request_id};
 const result=await invoke([{...run,branch:p.recipe_branch}],async()=>({published:true}),{config:JSON.stringify(p)});
 assert.equal(result.status,"published");
 assert.throws(()=>parsePilot(JSON.stringify({...p,recipe_branch:"requests/forge/forge-other"}),now));
});

test("one-time acceptance branch bound to its date-specific request",()=>{const p={...pilot,request_id:"forge-acceptance-20261125",recipe_branch:"work/forge-0.7.0-once-20261125"};assert.equal(parsePilot(JSON.stringify(p),now).recipe_branch,p.recipe_branch);assert.throws(()=>parsePilot(JSON.stringify({...p,recipe_branch:"work/forge-0.7.0-once-20261126"}),now));});

test("legacy revision lookup is bounded and never fills identity from requested SHA",async()=>{
 const absent={...run,commitSha:undefined},verified=new Map(),pipeline={id:run.id,project_slug:"gh/Znect-god/znect-build",vcs:{branch:run.branch,revision:pilot.recipe_sha}};
 const opts={config:JSON.stringify(pilot),now,data:envelope([absent]),verified,readLegacy:async id=>{assert.equal(id,run.id);return pipeline;}};
 const d=await enrichPilotRuns(opts);assert.equal(d.runs[0].commitSha,pilot.recipe_sha);
 const diagnostic={project:{id:"znect-build"},connection:{id:"circleci-main"},run:{id:run.id,projectId:"znect-build",branch:run.branch}};
 assert.equal(bindDiagnosticRevision(diagnostic,run.id,verified).run.commitSha,pilot.recipe_sha);
 assert.throws(()=>bindDiagnosticRevision({...diagnostic,run:{...diagnostic.run,commitSha:"c".repeat(40)}},run.id,verified),/identity mismatch/);
 for(const changed of [{id:"123e4567-e89b-42d3-a456-426614174002"},{project_slug:"gh/other/repo"},{vcs:{...pipeline.vcs,branch:"other"}},{vcs:{...pipeline.vcs,revision:"bad"}}])assert.throws(()=>verifyLegacyRunRevision(absent,{...pipeline,...changed}),/identity mismatch/);
 assert.throws(()=>verifyLegacyRunRevision({...absent,commitSha:"c".repeat(40)},pipeline),/identity mismatch/);
 const mismatch=await enrichPilotRuns({...opts,verified:new Map(),readLegacy:async()=>({...pipeline,vcs:{...pipeline.vcs,revision:"c".repeat(40)}})});
 assert.equal((await invoke(mismatch.runs,()=>{throw Error("unexpected publish")})).status,"recipe_revision_mismatch");
 await assert.rejects(enrichPilotRuns({...opts,data:envelope([absent,absent,absent,absent])}),/lookup limit/);
});

test("documented pipeline values resolve missing VCS fields without trusting requested revision",async()=>{
 const missing={...run,commitSha:undefined};
 const values={"pipeline.id":run.id,"pipeline.git.repo_owner":"Znect-god","pipeline.git.repo_name":"znect-build","pipeline.git.branch":run.branch,"pipeline.git.revision":pilot.recipe_sha};
 const pipeline={id:run.id,project_slug:"GH/ZNECT-GOD/ZNECT-BUILD",vcs:{branch:run.branch}};
 assert.equal(verifyLegacyRunRevision(missing,pipeline,values),pilot.recipe_sha);
 assert.equal(verifyLegacyRunRevision(missing,{...pipeline,project_slug:"circleci/org123/project456"},values),pilot.recipe_sha);
 assert.equal(verifyLegacyRunRevision(missing,{...pipeline,vcs:{branch:run.branch,revision:pilot.recipe_sha}}),pilot.recipe_sha);
 assert.throws(()=>verifyLegacyRunRevision(missing,{...pipeline,project_slug:"gh/other/znect-build"},values),/mismatch: project/);
 for(const [key,value] of [["pipeline.id","bad"],["pipeline.git.repo_owner","other"],["pipeline.git.branch","other"],["pipeline.git.revision","bad"]])assert.throws(()=>verifyLegacyRunRevision(missing,pipeline,{...values,[key]:value}),/mismatch: values/);
 assert.throws(()=>verifyLegacyRunRevision(missing,{...pipeline,project_slug:"circleci/org/project",vcs:{branch:run.branch,revision:"c".repeat(40)}},values),/mismatch: values revision/);
 let calls=0;const verified=new Map();
 const data=await enrichPilotRuns({config:JSON.stringify(pilot),now,data:envelope([missing]),readLegacy:async()=>pipeline,readValues:async id=>{assert.equal(id,run.id);calls++;return values;},verified});
 assert.equal(calls,1);assert.equal(data.runs[0].commitSha,pilot.recipe_sha);
});

test("abbreviated V3 SHA only corroborates a full V2 SHA and never authorizes a different commit",async()=>{
 const abbreviated={...run,commitSha:pilot.recipe_sha.slice(0,7)};
 const pipeline={id:run.id,project_slug:"gh/Znect-god/znect-build",vcs:{branch:run.branch,revision:pilot.recipe_sha.toUpperCase()}};
 const verified=new Map(),opts={config:JSON.stringify(pilot),now,data:envelope([abbreviated]),readLegacy:async()=>pipeline,verified};
 assert.equal(verifyLegacyRunRevision(abbreviated,pipeline),pilot.recipe_sha);
 assert.equal(verifyLegacyRunRevision({...run,commitSha:pilot.recipe_sha.toUpperCase()},pipeline),pilot.recipe_sha);
 const data=await enrichPilotRuns(opts);assert.equal(data.runs[0].commitSha,pilot.recipe_sha);
 assert.equal((await invoke(data.runs)).status,"published");
 const diagnostic={project:{id:"znect-build"},connection:{id:"circleci-main"},run:abbreviated};
 assert.equal(bindDiagnosticRevision(diagnostic,run.id,verified).run.commitSha,pilot.recipe_sha);
 for(const bad of ["b".repeat(7),"b".repeat(40)]){
   assert.throws(()=>verifyLegacyRunRevision({...run,commitSha:bad},pipeline),/conflicting revision/);
   assert.throws(()=>bindDiagnosticRevision({...diagnostic,run:{...run,commitSha:bad}},run.id,verified),/conflicting revision/);
 }
 for(const bad of ["a","unknown","[REDACTED]",{sha:pilot.recipe_sha}]){
   assert.throws(()=>verifyLegacyRunRevision({...run,commitSha:bad},pipeline),/v3 revision format/);
 }
 const other={...pipeline,vcs:{...pipeline.vcs,revision:"a".repeat(7)+"c".repeat(33)}};
 const different=await enrichPilotRuns({...opts,verified:new Map(),readLegacy:async()=>other});
 assert.equal((await invoke(different.runs,()=>{throw Error("unexpected publish")})).status,"recipe_revision_mismatch");
});

test("optional workflow target is validated and attached only to exact terminal run",async()=>{
 const workflow_id="123e4567-e89b-42d3-a456-426614174002",p={...pilot,workflow_id};
 const result=await invoke([run],async request=>{assert.equal(request.workflow_id,workflow_id);assert.equal(request.run_id,run.id);return {published:true};},{config:JSON.stringify(p)});
 assert.equal(result.status,"published");
 for(const v of ["bad",null,42,{}])assert.throws(()=>parsePilot(JSON.stringify({...p,workflow_id:v}),now));
 assert.throws(()=>parsePilot(JSON.stringify({...p,unrecognized:true}),now));
});

test("diagnostic retries remain bounded, targeted, and tied to the original terminal run",async()=>{
 const workflow_id="123e4567-e89b-42d3-a456-426614174002",p={...pilot,workflow_id,diagnostic_attempt:2};
 assert.equal((await invoke([run],async r=>{assert.equal(r.diagnostic_attempt,2);assert.equal(r.run_id,run.id);return {published:true}},{config:JSON.stringify(p)})).status,"published");
 for(const n of [0,1,10,2.5,"2",null])assert.throws(()=>parsePilot(JSON.stringify({...p,diagnostic_attempt:n}),now));
 assert.throws(()=>parsePilot(JSON.stringify({...pilot,diagnostic_attempt:2}),now));
});

test("protocol fence rejects unsupported versions before any I/O",async()=>{
 const p={...pilot,workflow_id:"123e4567-e89b-42d3-a456-426614174002",diagnostic_attempt:4,required_diagnostic_protocol:"execution-shape-v7"};
 assert.equal((await invoke([run],async r=>{assert.equal(r.required_diagnostic_protocol,p.required_diagnostic_protocol);return {published:true};},{config:JSON.stringify(p)})).status,"published");
 for(const v of ["old",null,1])await assert.rejects(invoke([run],()=>{throw Error("unexpected publish")},{config:JSON.stringify({...p,required_diagnostic_protocol:v}),readRuns:async()=>{throw Error("unexpected read")}}),/Invalid pilot configuration/);
});

test("single-execution authorization requires exact job UUID, workflow, bounded retry and current protocol",async()=>{
 const p={...pilot,workflow_id:"123e4567-e89b-42d3-a456-426614174002",diagnostic_attempt:7,required_diagnostic_protocol:"execution-shape-v7",single_execution_job_id:"123e4567-e89b-42d3-a456-426614174003"};
 assert.equal((await invoke([run],async r=>{assert.equal(r.single_execution_job_id,p.single_execution_job_id);assert.equal(r.run_id,run.id);return {published:true};},{config:JSON.stringify(p)})).status,"published");
 for(const patch of [{single_execution_job_id:"bad"},{workflow_id:undefined},{diagnostic_attempt:undefined},{required_diagnostic_protocol:undefined}])
  assert.throws(()=>parsePilot(JSON.stringify({...p,...patch}),now),/Invalid pilot configuration/);
});

test("source preflight only observes exact provider terminal run and never invokes APK publisher",async()=>{
 const p={...pilot,request_id:"forge-source-preflight-20261126",recipe_branch:"diagnostics/forge-source-preflight-20261126",build_target:"source-preflight"};
 const r={...run,branch:p.recipe_branch,providerPhase:"ended"};const fail=()=>{throw Error("unexpected APK publish")};
 for(const phase of ["queued","started",undefined,"unexpected"]){
   assert.equal((await invoke([{...r,providerPhase:phase,status:"not_run"}],fail,{config:JSON.stringify(p)})).status,"awaiting_terminal");
 }
 for(const [state,status] of [["success","preflight_ended_succeeded"],["failed","preflight_ended_failed"],["not_run","preflight_ended_not_run"],["canceled","preflight_ended_canceled"],["errored","preflight_ended_errored"],["unauthorized","preflight_ended_unauthorized"],["unknown","preflight_ended_unknown"]])
  assert.deepEqual(await invoke([{...r,status:state}],fail,{config:JSON.stringify(p)}),{status,run_id:r.id});
 assert.equal((await invoke([{...r,commitSha:"c".repeat(40)}],fail,{config:JSON.stringify(p)})).status,"recipe_revision_mismatch");
 assert.equal((await invoke([],fail,{config:JSON.stringify(p)})).status,"awaiting_exact_run");
 for(const patch of [{recipe_branch:"main"},{build_target:"android-debug"},{workflow_id:r.id}])assert.throws(()=>parsePilot(JSON.stringify({...p,...patch}),now));
});

 test("APK relay does not publish non-ended provider phases or ambiguous not_run",async()=>{
  const fail=()=>{throw Error("unexpected publish")};
  for(const phase of ["created","setup","pending","running","queued","started","unknown",null,undefined]){
    for(const status of ["not_run","failed","success"])assert.equal((await invoke([{...run,status,providerPhase:phase}],fail)).status,"awaiting_terminal");
  }
  assert.equal((await invoke([{...run,status:"not_run",providerPhase:undefined}],fail)).status,"awaiting_terminal");
  assert.equal((await invoke([{...run,status:"not_run",providerPhase:"ended"}])).status,"published");
  assert.equal((await invoke([{...run,status:"failed",providerPhase:"ended"}])).status,"published");
 });

test("preflight diagnostics are read-only, exact identity and fixed classification",async()=>{
 const p={...pilot,request_id:"forge-source-preflight-20261126",recipe_branch:"diagnostics/forge-source-preflight-20261126",build_target:"source-preflight"};
 const observed={...run,branch:p.recipe_branch,status:"not_run",providerPhase:"ended"};
 const pipeline={id:run.id,project_slug:"gh/Znect-god/znect-build",vcs:{branch:observed.branch,revision:p.recipe_sha},errors:[]};
 const fail=()=>{throw Error("unexpected I/O")};
 const options={run:observed,readPipeline:async id=>{assert.equal(id,run.id);return pipeline},readValues:fail,readWorkflows:async id=>{assert.equal(id,run.id);return {items:[],next_page_token:null}}};
 assert.equal(await observePreflightNotRun(options),"preflight_not_run_no_workflows");
 assert.equal(await observePreflightNotRun({...options,readWorkflows:async()=>({items:[],next_page_token:"more"})}),"preflight_not_run_diagnostic_pagination_unverified");
 const workflow={id:"123e4567-e89b-42d3-a456-426614174002",pipeline_id:run.id,name:"private secret"};
 assert.equal(await observePreflightNotRun({...options,readWorkflows:async()=>({items:[workflow],next_page_token:"more"})}),"preflight_not_run_workflows_observed");
 for(const page of [{items:[]},{items:[{...workflow,pipeline_id:workflow.id}],next_page_token:null},{items:[workflow,workflow],next_page_token:null},{items:[],next_page_token:""}])
   await assert.rejects(observePreflightNotRun({...options,readWorkflows:async()=>page}),/Invalid preflight workflow/);
 for(const [errors,expected] of [[[{type:"config",message:"private secret"}],"preflight_not_run_config_error_observed"],[[{type:"other",message:"private secret"}],"preflight_not_run_pipeline_error_observed"]])
   assert.equal(await observePreflightNotRun({...options,readPipeline:async()=>({...pipeline,errors}),readWorkflows:fail}),expected);
 await assert.rejects(observePreflightNotRun({...options,readPipeline:async()=>({...pipeline,vcs:{...pipeline.vcs,revision:"c".repeat(40)}}),readWorkflows:fail}),/revision/);
 await assert.rejects(observePreflightNotRun({...options,run:{...observed,providerPhase:"started"},readPipeline:fail}),/scope/);
 let calls=0;const extra={config:JSON.stringify(p),readPreflightDiagnostic:async r=>{calls++;return observePreflightNotRun({...options,run:r})}};
 assert.deepEqual(await invoke([observed],fail,extra),{status:"preflight_ended_not_run",run_id:run.id,diagnostic_status:"preflight_not_run_no_workflows"});
 assert.deepEqual(await invoke([{...observed,status:"success"}],fail,extra),{status:"preflight_ended_succeeded",run_id:run.id});
 assert.equal((await invoke([{...observed,providerPhase:"queued"}],fail,extra)).status,"awaiting_terminal");
 assert.equal(calls,1);
 for(const readPreflightDiagnostic of [async()=>{throw Error("private secret")},async()=>"private secret"]){
   assert.deepEqual(await invoke([observed],fail,{...extra,readPreflightDiagnostic}),{status:"preflight_ended_not_run",run_id:run.id,diagnostic_status:"preflight_not_run_diagnostic_unavailable"});
 }
});

test("preflight failure classification shares a fixed vocabulary and never forwards errors",async()=>{
 const p={...pilot,request_id:"forge-source-preflight-20261126",recipe_branch:"diagnostics/forge-source-preflight-20261126",build_target:"source-preflight"};
 const observed={...run,branch:p.recipe_branch,status:"not_run",providerPhase:"ended"};
 const fail=()=>{throw Error("unexpected publish")};
 for(const [message,code] of [
  ["Legacy run lookup rate limited.","rate_limited"],["Legacy run lookup denied.","access_denied"],
  ["Legacy run lookup network failed.","network_failed"],["Legacy run lookup not found.","not_found"],
  ["Legacy run lookup unavailable.","upstream_unavailable"],["Legacy run lookup malformed.","malformed"],
  ["Invalid preflight error metadata.","malformed"],["Invalid preflight workflow page.","pagination_unverified"],
  ["Invalid preflight workflow identity.","identity_mismatch"],["Legacy run identity mismatch: values repository.","identity_mismatch"],
  ["Legacy run identity mismatch: conflicting revision.","identity_mismatch"],["Preflight diagnostic revision mismatch.","identity_mismatch"],
  ["Legacy run lookup denied. private secret","unavailable"],["private secret","unavailable"]
 ]){
  const result=await invoke([observed],fail,{config:JSON.stringify(p),readPreflightDiagnostic:async()=>{throw Error(message)}});
  assert.equal(result.diagnostic_status,"preflight_not_run_diagnostic_"+code);
  assert.equal(isPreflightDiagnosticStatus(result.diagnostic_status),true);
  assert.equal(JSON.stringify(result).includes("private secret"),false);
 }
 const pipeline={id:run.id,project_slug:"gh/Znect-god/znect-build",vcs:{branch:observed.branch,revision:p.recipe_sha}};
 for(const type of ["config","config-deprecated-syntax","config-fetch"]){
   const result=await observePreflightNotRun({run:observed,readPipeline:async()=>({...pipeline,errors:[{type,message:"private secret"}]}),readValues:fail,readWorkflows:fail});
   assert.equal(result,"preflight_not_run_config_error_observed");
 }
 assert.equal(isPreflightDiagnosticStatus("preflight_not_run_diagnostic_private_secret"),false);
});


test("Clockwork and Pro routes are explicit and fail closed across project/target/branch",()=>{
 const pro={...pilot,request_id:"pro-source-readonly-20261125",project_id:"znect-pro",build_target:"source-readonly",recipe_branch:"diagnostics/pro-source-readonly-20261125"};
 const worker={...pro,request_id:"pro-worker-001",build_target:"worker-dry-run",recipe_branch:"requests/pro/pro-worker-001"};
 const clockwork={...pro,request_id:"clockwork-debug-001",project_id:"znect-clockwork",build_target:"android-debug",recipe_branch:"requests/clockwork/clockwork-debug-001"};
 for(const valid of [pro,worker,clockwork])assert.equal(parsePilot(JSON.stringify(valid),now).project_id,valid.project_id);
 for(const patch of [{project_id:"znect-other"},{project_id:"znect-clockwork"},{recipe_branch:"main"},{recipe_branch:"diagnostics/pro-source-readonly-20261126"},{build_target:"release"},{request_id:"../secret"}])assert.throws(()=>parsePilot(JSON.stringify({...pro,...patch}),now));
 assert.throws(()=>parsePilot(JSON.stringify({...worker,build_target:"android-debug"}),now));
 assert.throws(()=>parsePilot(JSON.stringify({...clockwork,build_target:"worker-dry-run"}),now));
});
test("Pro failed source-readonly produces diagnostic report request, not legacy preflight receipt",async()=>{
 const p={...pilot,request_id:"pro-source-readonly-20261125",project_id:"znect-pro",build_target:"source-readonly",recipe_branch:"diagnostics/pro-source-readonly-20261125"};
 const candidate={...run,branch:p.recipe_branch};
 let published=0;
 const options={config:JSON.stringify(p),readPreflightDiagnostic:()=>{throw Error("unexpected legacy preflight")}};
 assert.equal((await invoke([candidate],async q=>{published++;assert.equal(q.project_id,"znect-pro");assert.equal(q.build_target,"source-readonly");assert.equal(q.recipe_branch,p.recipe_branch);assert.equal(q.run_id,run.id);return {published:true};},options)).status,"published");
 assert.equal((await invoke([{...candidate,providerPhase:"started"}],()=>{throw Error("unexpected publish")},options)).status,"awaiting_terminal");
 assert.equal((await invoke([{...candidate,branch:pilot.recipe_branch}],()=>{throw Error("unexpected publish")},options)).status,"awaiting_exact_run");
 assert.equal(published,1);
});
