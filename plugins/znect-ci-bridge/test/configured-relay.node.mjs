import {test} from "node:test";
import assert from "node:assert/strict";
import {parseRelayPolicy,parseRelayRequest,verifyConfiguredRevision,selectConfiguredRun,buildConfiguredReport,runConfiguredRelay,ConfiguredDiagnosticUnavailable} from "../scripts/configured-relay.mjs";
const now=Date.parse("2026-01-02T12:00:00.000Z"),sha="a".repeat(40),source="b".repeat(40),runId="123e4567-e89b-42d3-a456-426614174001",wf="123e4567-e89b-42d3-a456-426614174002",job="123e4567-e89b-42d3-a456-426614174003";
// Intentionally unrelated third-party repository and project IDs.
const route={id:"ocean-app",project_id:"independent-team",connection_id:"build-cloud",recipe_repository:"ExampleOrg/Ocean",targets:["linux-test"],branch_prefixes:[],branches:["main"],mode:"observed"};
const policy={version:1,destination:{repository:"ExampleOrg/PrivateReports",branch:"reports"},routes:[route]};
const request={version:1,request_id:"ocean-check-001",route_id:route.id,target:"linux-test",recipe_sha:sha,source_sha:source,recipe_branch:"main",not_before:"2026-01-02T11:00:00.000Z",expires_at:"2026-01-02T13:00:00.000Z"};
const context=()=>parseRelayRequest(JSON.stringify(request),parseRelayPolicy(JSON.stringify(policy)),now);
const run={id:runId,projectId:route.project_id,branch:"main",commitSha:sha,createdAt:"2026-01-02T11:30:00.000Z",status:"failed",providerPhase:"ended"};
const runs=items=>({project:{id:route.project_id,provider:"circleci"},runs:items});
const diag=()=>({project:{id:route.project_id,provider:"circleci"},connection:{id:route.connection_id},run:{...run},data_trust:"untrusted_ci_output",diagnostics_mode:"observed",diagnostics_summary:{incomplete:true},workflows:[{workflow:{id:wf,runId,status:"failed"},jobs_inspected:1,jobs_truncated:false,failed_jobs_observed:1,failed_jobs:[{job:{id:job,runId,workflowId:wf,projectId:route.project_id,status:"failed"},failed_steps:[{execution:0,actions:[{stepNumber:2,exitCode:1,name:"token=DO-NOT-EXPORT"}]}],failed_step_logs_status:"available",failed_step_logs:[{stdout:"REPOSITORY_HTTP_404\nsecret=DO-NOT-EXPORT\nerror TS2322: private-name"}]}]}]});
test("new unrelated project works by configuration alone",()=>{
 assert.equal(context().route.id,"ocean-app");
 const next={...route,id:"new-project",project_id:"new-team",connection_id:"next-ci",recipe_repository:"Someone/NewRepo",targets:["python-check"],branch_prefixes:["checks/"],branches:[]};
 const cfg=parseRelayPolicy(JSON.stringify({...policy,routes:[route,next]}));
 const q={...request,route_id:next.id,target:"python-check",recipe_branch:"checks/one"};
 assert.equal(parseRelayRequest(JSON.stringify(q),cfg,now).route.recipe_repository,"Someone/NewRepo");
});
test("policy rejects destination traversal, default branches, duplicate IDs and invalid prefixes",()=>{
 for(const patch of [{destination:{repository:"../public",branch:"reports"}},{destination:{repository:"ExampleOrg/PrivateReports",branch:"main"}},{routes:[route,route]},{routes:[{...route,branch_prefixes:["../"]}]},{routes:[{...route,unknown:true}]},{routes:[{...route,branches:[],branch_prefixes:[]}]}])
  assert.throws(()=>parseRelayPolicy(JSON.stringify({...policy,...patch})));
});
test("untrusted request cannot change scope, target, destination, credentials or authorization",()=>{
 const p=parseRelayPolicy(JSON.stringify(policy));
 for(const patch of [{route_id:"unknown-project"},{target:"deploy"},{recipe_branch:"release"},{recipe_sha:"a".repeat(7)},{destination:policy.destination},{project_id:"other"},{githubToken:"secret"},{expires_at:"2026-01-04T13:00:00.000Z"},{request_id:"../secret"}])
  assert.throws(()=>parseRelayRequest(JSON.stringify({...request,...patch}),p,now));
 assert.equal(parseRelayRequest(JSON.stringify(request),p,Date.parse(request.expires_at)),null);
});
test("exact observed revision, branch, project, time and terminal phase",async()=>{
 const ctx=context(),select=items=>selectConfiguredRun(ctx,now,runs(items));
 assert.equal((await select([run])).status,"ready");
 assert.equal((await select([{...run,branch:"other"}])).status,"awaiting_run");
 assert.equal((await select([{...run,projectId:"other"}])).status,"awaiting_run");
 assert.equal((await select([{...run,commitSha:"b".repeat(40)}])).status,"revision_mismatch");
 assert.equal((await select([{...run,commitSha:sha.slice(0,7)}])).status,"missing_revision");
 assert.equal((await select([{...run,providerPhase:"started"}])).status,"awaiting_terminal");
 assert.equal((await select([run,{...run,id:wf}])).status,"ambiguous_run");
 assert.equal((await select([{...run,createdAt:"2026-01-02T10:00:00.000Z"}])).status,"awaiting_run");
});
test("legacy lookup validates named and opaque repository identity without guessing SHA",async()=>{
 const pipeline={id:runId,project_slug:"gh/ExampleOrg/Ocean",vcs:{branch:"main",revision:sha}};
 const short={...run,commitSha:sha.slice(0,7)};
 assert.equal(verifyConfiguredRevision({run:short,pipeline,route,projectSlug:pipeline.project_slug}),sha);
 const vals={"pipeline.id":runId,"pipeline.git.repo_owner":"ExampleOrg","pipeline.git.repo_name":"Ocean","pipeline.git.branch":"main","pipeline.git.revision":sha};
 const opaque={...pipeline,project_slug:"circleci/org-id/project-id"};
 assert.equal(verifyConfiguredRevision({run:short,pipeline:opaque,values:vals,route,projectSlug:opaque.project_slug}),sha);
 for(const values of [undefined,{...vals,"pipeline.git.repo_name":"Other"},{...vals,"pipeline.git.revision":source}])
  assert.throws(()=>verifyConfiguredRevision({run:short,pipeline:opaque,values,route,projectSlug:opaque.project_slug}));
 assert.throws(()=>verifyConfiguredRevision({run:short,pipeline:{...pipeline,project_slug:"gh/other/repo"},route,projectSlug:pipeline.project_slug}));
 assert.equal((await selectConfiguredRun(context(),now,runs([short]),async()=>sha)).status,"ready");
 await assert.rejects(selectConfiguredRun(context(),now,runs([run]),async()=>source));
});
test("reports only fixed diagnostic codes, bounded numeric metadata and partial observations",()=>{
 const report=buildConfiguredReport(context(),run,diag());
 assert.equal(report.project_id,route.project_id);
 assert.equal(report.diagnostics_partial,true);
 assert.equal(report.raw_logs_included,false);
 assert.equal(report.source_sha_verified,false);
 assert.deepEqual(report.workflows[0].failed_jobs[0].error_codes,["repository_inaccessible","typescript_compile_error"]);
 assert.ok(!JSON.stringify(report).includes("DO-NOT-EXPORT"));
 assert.ok(!JSON.stringify(report).includes("private-name"));
});
test("reject diagnostic ownership and identity mismatch",()=>{
 for(const change of [d=>d.project.id="other",d=>d.connection.id="other",d=>d.run.branch="other",d=>d.run.commitSha=source,d=>d.run.providerPhase="started",d=>d.workflows[0].workflow.runId=wf,d=>d.workflows[0].failed_jobs[0].job.projectId="other"]){
  const d=diag();change(d);assert.throws(()=>buildConfiguredReport(context(),run,d));
 }
});
const file=(path,data)=>{const s=JSON.stringify(data);return Response.json({type:"file",path,encoding:"base64",sha,size:Buffer.byteLength(s),content:Buffer.from(s).toString("base64")});};
const inbox="ci-reports/relay-request-v2.json",path="ci-reports/v2/ocean-app/ocean-check-001.json";
const meta=()=>Response.json({full_name:policy.destination.repository,private:true,visibility:"private",archived:false,default_branch:"main"});
const branch=()=>Response.json({name:"reports"});
const common={enabled:true,policyRaw:JSON.stringify(policy),now,githubToken:"test-publisher",validateRoute:()=>{},readRuns:async()=>runs([run]),readDiagnostic:async()=>diag()};
test("disabled has no I/O; public destination and default branch denied",async()=>{
 const fail=()=>{throw Error("unexpected I/O")};
 assert.deepEqual(await runConfiguredRelay({...common,enabled:false,fetchImpl:fail}),{status:"disabled"});
 for(const data of [{full_name:policy.destination.repository,private:false,visibility:"public",archived:false,default_branch:"main"},{full_name:policy.destination.repository,private:true,visibility:"private",archived:false,default_branch:"reports"}]){
  let count=0;await assert.rejects(runConfiguredRelay({...common,fetchImpl:async()=>{count++;return Response.json(data)},readRuns:fail}),/destination refused/);assert.equal(count,1);
 }
});
test("create-only private publication for unrelated project, no raw logs and no CI mutation",async()=>{
 const queue=[meta(),branch(),file(inbox,request),new Response(null,{status:404}),Response.json({content:{path},commit:{sha}},{status:201})],calls=[];
 const result=await runConfiguredRelay({...common,fetchImpl:async(url,o)=>{calls.push({url,o});return queue.shift();}});
 assert.equal(result.status,"published");assert.equal(result.path,path);
 assert.deepEqual(calls.map(c=>c.o.method),["GET","GET","GET","GET","PUT"]);
 assert.ok(calls.every(c=>c.url.startsWith("https://api.github.com/repos/ExampleOrg/PrivateReports")));
 const body=JSON.parse(calls[4].o.body);assert.equal(body.branch,"reports");assert.equal(body.sha,undefined);
 assert.ok(!Buffer.from(body.content,"base64").toString().includes("DO-NOT-EXPORT"));
});
test("duplicate is verified before provider reading; mismatch blocks overwrite",async()=>{
 const report=buildConfiguredReport(context(),run,diag()),fail=()=>{throw Error("unexpected read")};
 const ok=[meta(),branch(),file(inbox,request),file(path,report)];
 assert.equal((await runConfiguredRelay({...common,readRuns:fail,fetchImpl:async()=>ok.shift()})).status,"already_exists");
 const bad=[meta(),branch(),file(inbox,request),file(path,{...report,connection_id:"other"})];
 await assert.rejects(runConfiguredRelay({...common,readRuns:fail,fetchImpl:async()=>bad.shift()}),/existing report mismatch/);
});
test("unregistered route never reads CI; redirect never forwards credentials",async()=>{
 const q=[meta(),branch(),file(inbox,request)];
 await assert.rejects(runConfiguredRelay({...common,fetchImpl:async()=>q.shift(),validateRoute:()=>{throw Error("unregistered")},readRuns:()=>{throw Error("unexpected read")}}),/unregistered/);
 let count=0;await assert.rejects(runConfiguredRelay({...common,fetchImpl:async()=>{count++;return new Response(null,{status:302,headers:{Location:"https://elsewhere.invalid"}})}}),/redirect refused/);assert.equal(count,1);
});

test("verified terminal run can report diagnostic transport failure without pretending logs were read",async()=>{
 const queue=[meta(),branch(),file(inbox,request),new Response(null,{status:404}),Response.json({content:{path},commit:{sha}},{status:201})],calls=[];
 const result=await runConfiguredRelay({...common,readDiagnostic:async()=>{throw new ConfiguredDiagnosticUnavailable("rate_limited")},fetchImpl:async(url,o)=>{calls.push(o);return queue.shift();}});
 assert.equal(result.status,"published");
 const report=JSON.parse(Buffer.from(JSON.parse(calls[4].body).content,"base64").toString());
 assert.equal(report.diagnostics_status,"unavailable");assert.equal(report.diagnostics_error,"rate_limited");
 assert.equal(report.diagnostics_partial,true);assert.equal(report.raw_logs_included,false);assert.equal(report.source_sha_verified,false);
 assert.deepEqual(report.workflows,[]);assert.equal(report.run_id,runId);assert.equal(report.status,"failed");
 const prior=[meta(),branch(),file(inbox,request),file(path,report)];
 assert.equal((await runConfiguredRelay({...common,readRuns:()=>{throw Error("unexpected retry")},fetchImpl:async()=>prior.shift()})).status,"already_exists");
 assert.equal(new ConfiguredDiagnosticUnavailable("private-token").code,"provider_unavailable");
});
test("malformed or mismatched diagnostics fail closed and never publish a transport-error substitute",async()=>{
 for(const readDiagnostic of [async()=>{throw Error("malformed")},async()=>({...diag(),connection:{id:"other"}})]){
  const q=[meta(),branch(),file(inbox,request),new Response(null,{status:404})],calls=[];
  await assert.rejects(runConfiguredRelay({...common,readDiagnostic,fetchImpl:async(url,o)=>{calls.push(o.method);return q.shift();}}));
  assert.deepEqual(calls,["GET","GET","GET","GET"]);
 }
});

test("accepts 100 and 200 distinct configured routes without per-project code changes",()=>{
 const routes=Array.from({length:200},(_,i)=>({...route,id:"route-"+i,project_id:"project-"+i,recipe_repository:"ExampleOrg/project-"+i}));
 for(const count of [100,200]){
  const cfg=parseRelayPolicy(JSON.stringify({...policy,routes:routes.slice(0,count)}));
  assert.equal(cfg.routes.length,count);
  const last=cfg.routes.at(-1),q={...request,route_id:last.id};
  assert.equal(parseRelayRequest(JSON.stringify(q),cfg,now).route.project_id,last.project_id);
 }
 assert.throws(()=>parseRelayPolicy(JSON.stringify({...policy,routes:[...routes,{...route,id:"route-extra"}]})));
 assert.throws(()=>parseRelayPolicy(JSON.stringify({...policy,routes:[...routes.slice(0,100),routes[0]]})));
});

const extraDestination={id:"secondary-reports",repository:"ExampleOrg/OtherPrivate",branch:"diagnostics"};
const otherDestination={id:"unused-reports",repository:"ExampleOrg/UnusedPrivate",branch:"reports"};
const multiRoute={...route,destination_id:extraDestination.id};
const multiPolicy={...policy,report_destinations:[extraDestination,otherDestination],routes:[multiRoute]};
const multiContext=()=>parseRelayRequest(JSON.stringify(request),parseRelayPolicy(JSON.stringify(multiPolicy)),now);
const extraMeta=()=>Response.json({full_name:extraDestination.repository,private:true,visibility:"private",archived:false,default_branch:"main"});
const extraBranch=()=>Response.json({name:extraDestination.branch});
test("shared private repository or multiple report repositories are selected only by trusted route policy",async()=>{
 const q=[meta(),branch(),file(inbox,request),extraMeta(),extraBranch(),new Response(null,{status:404}),Response.json({content:{path},commit:{sha}},{status:201})],calls=[];
 const result=await runConfiguredRelay({...common,policyRaw:JSON.stringify(multiPolicy),fetchImpl:async(url,o)=>{calls.push({url,o});return q.shift();}});
 assert.equal(result.destination_id,extraDestination.id);assert.equal(result.status,"published");
 assert.deepEqual(calls.map(c=>c.o.method),["GET","GET","GET","GET","GET","GET","PUT"]);
 assert.ok(calls.slice(0,3).every(c=>c.url.startsWith("https://api.github.com/repos/"+policy.destination.repository)));
 assert.ok(calls.slice(3).every(c=>c.url.startsWith("https://api.github.com/repos/"+extraDestination.repository)));
 assert.ok(!calls.some(c=>c.url.includes(otherDestination.repository)));
 const payload=JSON.parse(calls.at(-1).o.body),report=JSON.parse(Buffer.from(payload.content,"base64").toString("utf8"));
 assert.equal(payload.branch,extraDestination.branch);assert.equal(payload.sha,undefined);assert.equal(report.report_destination_id,extraDestination.id);
 assert.equal(report.raw_logs_included,false);
 const prior=[meta(),branch(),file(inbox,request),extraMeta(),extraBranch(),file(path,report)];
 assert.equal((await runConfiguredRelay({...common,policyRaw:JSON.stringify(multiPolicy),readRuns:()=>{throw Error("unexpected provider read")},fetchImpl:async()=>prior.shift()})).status,"already_exists");
});
test("only a selected private destination is verified; public or redirected sinks fail before provider access",async()=>{
 for(const bad of [Response.json({full_name:extraDestination.repository,private:false,visibility:"public",archived:false,default_branch:"main"}),new Response(null,{status:302,headers:{Location:"https://example.invalid"}})]){
  const q=[meta(),branch(),file(inbox,request),bad],calls=[];
  await assert.rejects(runConfiguredRelay({...common,policyRaw:JSON.stringify(multiPolicy),readRuns:()=>{throw Error("unexpected provider read")},fetchImpl:async(url,o)=>{calls.push(o.method);return q.shift();}}));
  assert.deepEqual(calls,["GET","GET","GET","GET"]);
 }
});
test("inbox cannot supply a destination; host configuration rejects duplicate or unknown destinations",()=>{
 const p=parseRelayPolicy(JSON.stringify(multiPolicy));
 for(const patch of [{destination_id:otherDestination.id},{report_destination_id:otherDestination.id},{destination:{repository:"Other/Public",branch:"main"}}])
  assert.throws(()=>parseRelayRequest(JSON.stringify({...request,...patch}),p,now));
 for(const bad of [{...multiPolicy,routes:[{...multiRoute,destination_id:"unregistered"}]},
  {...multiPolicy,report_destinations:[extraDestination,extraDestination]},
  {...multiPolicy,report_destinations:[{...extraDestination,repository:policy.destination.repository,branch:policy.destination.branch}]},
  {...multiPolicy,report_destinations:[{...extraDestination,branch:"main"}]}])
  assert.throws(()=>parseRelayPolicy(JSON.stringify(bad)));
});
test("central CI repository can route distinct branches, not overlapping branches to different sinks",async()=>{
 const central={...route,id:"first-product",branch_prefixes:["requests/first/"],branches:[]};
 const other={...central,id:"second-product",destination_id:extraDestination.id,branch_prefixes:["requests/second/"]};
 const config=parseRelayPolicy(JSON.stringify({...multiPolicy,routes:[central,other]}));
 const q={...request,route_id:other.id,recipe_branch:"requests/second/example"};
 const ctx=parseRelayRequest(JSON.stringify(q),config,now);
 assert.equal(ctx.route.project_id,central.project_id);assert.equal(ctx.destination.repository,extraDestination.repository);
 assert.throws(()=>parseRelayRequest(JSON.stringify({...q,recipe_branch:"requests/first/example"}),config,now));
 const centralRun={...run,branch:q.recipe_branch};
 assert.equal((await selectConfiguredRun(ctx,now,runs([{...centralRun,branch:"requests/first/example"},centralRun]),async()=>sha)).status,"ready");
 for(const ambiguous of [{...other,branch_prefixes:["requests/"]},{...other,branch_prefixes:[],branches:["requests/first/example"]}]){
  assert.throws(()=>parseRelayPolicy(JSON.stringify({...multiPolicy,routes:[central,ambiguous]})));
 }
});


test("central build markers are exact, fixed, project-independent and never export secret values",()=>{
 const pairs=[["PRO_BUILD_ENVIRONMENT_REJECTED","environment_rejected"],["PRO_CLAIM_REJECTED","claim_rejected"],["PRO_RECIPE_NOT_APPROVED","recipe_not_approved"],["PRO_PIN_MISMATCH","source_pin_mismatch"],["ZNECT_DIAG_CREDENTIAL_PRESENT","credential_present"],["ZNECT_DIAG_SSH_CONFIGURATION","ssh_configuration_rejected"],["ZNECT_DIAG_SSH_FILE","ssh_file_rejected"],["ZNECT_DIAG_SSH_AGENT","ssh_agent_rejected"],["ZNECT_DIAG_ENVIRONMENT_CHECK_FAILED","environment_check_failed"],["ZNECT_DIAG_RECIPE_MARKER_MISSING","recipe_marker_missing"],["ZNECT_DIAG_RECIPE_REVISION_MISMATCH","recipe_revision_mismatch"],["ZNECT_DIAG_PIPELINE_REVISION_MISMATCH","pipeline_revision_mismatch"],["ZNECT_DIAG_PYTHON_MISSING","python_missing"],["ZNECT_DIAG_NODE_MISSING","node_missing"],["ZNECT_DIAG_NODE_VERSION_MISMATCH","node_version_mismatch"],["ZNECT_DIAG_NPM_MISSING","npm_missing"],["ZNECT_DIAG_NPM_VERSION_MISMATCH","npm_version_mismatch"],["ZNECT_DIAG_GIT_MISSING","git_missing"],["ZNECT_DIAG_BASH_MISSING","bash_missing"],["ZNECT_DIAG_CHECKSUM_TOOL_MISSING","checksum_tool_missing"],["ZNECT_DIAG_LOCKFILE_RESOLUTION_FAILED","lockfile_resolution_failed"],["ZNECT_DIAG_DEPENDENCY_INSTALL_FAILED","dependency_install_failed"],["ZNECT_DIAG_LOCKFILE_CHANGED","lockfile_changed"],["ZNECT_DIAG_PROJECT_CHECK_FAILED","project_check_failed"],["ZNECT_DIAG_PROJECT_TEST_FAILED","project_test_failed"],["ZNECT_DIAG_WRANGLER_VERSION_MISMATCH","wrangler_version_mismatch"],["ZNECT_DIAG_WORKER_DRY_RUN_FAILED","worker_dry_run_failed"],["ZNECT_DIAG_BUNDLE_MISSING","bundle_missing"]];
 for(const [marker,code] of pairs){
  const d=diag(),j=d.workflows[0].failed_jobs[0];
  j.failed_step_logs=[{stdout:marker+"\n"+marker,stderr:"DO-NOT-EXPORT"}];
  assert.deepEqual(buildConfiguredReport(context(),run,d).workflows[0].failed_jobs[0].error_codes,[code]);
 }
 const d=diag();d.workflows[0].failed_jobs[0].failed_step_logs=[{stdout:"ZNECT_DIAG_CREDENTIAL_PRESENT=DO-NOT-EXPORT\nZNECT_DIAG_UNKNOWN\nprefix ZNECT_DIAG_NPM_VERSION_MISMATCH"}];
 const result=buildConfiguredReport(context(),run,d);
 assert.deepEqual(result.workflows[0].failed_jobs[0].error_codes,[]);
 assert.ok(!JSON.stringify(result).includes("DO-NOT-EXPORT"));
});

// A poll admitted just before expiry must not start a later export stage.
test("configured relay rejects expiry at each asynchronous stage before publication",async()=>{
 const nearEnd=Date.parse(request.expires_at)-10;
 for(const stage of ["inbox","route","prior","runs","revision","diagnostics","unavailable"]){
  let tick=100;const calls=[];let reads=0,revisions=0,diagnostics=0;
  const expire=()=>{tick+=10;};
  const queue=[meta(),branch(),file(inbox,request),new Response(null,{status:404}),Response.json({content:{path},commit:{sha}},{status:201})];
  const result=await runConfiguredRelay({...common,now:nearEnd,monotonicNow:()=>tick,
   fetchImpl:async(url,o)=>{calls.push(o.method);if(stage==="inbox"&&calls.length===3||stage==="prior"&&calls.length===4)expire();return queue.shift();},
   validateRoute:()=>{if(stage==="route")expire();},
   readRuns:async()=>{reads++;if(stage==="runs")expire();return runs([run]);},
   resolveRevision:async()=>{revisions++;if(stage==="revision")expire();return sha;},
   readDiagnostic:async()=>{diagnostics++;if(stage==="diagnostics"||stage==="unavailable")expire();if(stage==="unavailable")throw new ConfiguredDiagnosticUnavailable("rate_limited");return diag();}});
  assert.deepEqual(result,{status:"outside_window"},stage);assert.ok(!calls.includes("PUT"),stage);
  assert.equal(reads,["inbox","route","prior"].includes(stage)?0:1,stage);
  assert.equal(revisions,["revision","diagnostics","unavailable"].includes(stage)?1:0,stage);
  assert.equal(diagnostics,["diagnostics","unavailable"].includes(stage)?1:0,stage);
 }
});
test("configured relay refuses a second revision lookup after expiry",async()=>{
 let tick=0,revisions=0;const calls=[];
 const q=[meta(),branch(),file(inbox,request),new Response(null,{status:404})];
 const result=await runConfiguredRelay({...common,now:Date.parse(request.expires_at)-10,monotonicNow:()=>tick,
  fetchImpl:async(url,o)=>{calls.push(o.method);return q.shift();},readRuns:async()=>runs([run,{...run,id:wf}]),
  resolveRevision:async()=>{revisions++;tick=10;return sha;},readDiagnostic:async()=>{throw Error("unexpected diagnosis");}});
 assert.deepEqual(result,{status:"outside_window"});assert.equal(revisions,1);assert.deepEqual(calls,["GET","GET","GET","GET"]);
});
test("configured relay allows dispatch before expiry and does not misreport a confirmed late receipt",async()=>{
 let tick=0;const calls=[];const q=[meta(),branch(),file(inbox,request),new Response(null,{status:404}),Response.json({content:{path},commit:{sha}},{status:201})];
 const result=await runConfiguredRelay({...common,now:Date.parse(request.expires_at)-10,monotonicNow:()=>tick,
  readDiagnostic:async()=>{tick=9;return diag();},fetchImpl:async(url,o)=>{calls.push(o.method);if(o.method==="PUT")tick=20;return q.shift();}});
 assert.equal(result.status,"published");assert.equal(result.commit_sha,sha);assert.equal(calls.at(-1),"PUT");
});
test("configured relay fails closed on nonfinite or backwards elapsed clock",async()=>{
 for(const bad of [NaN,99]){
  let tick=100;const calls=[];const q=[meta(),branch(),file(inbox,request)];
  await assert.rejects(runConfiguredRelay({...common,monotonicNow:()=>tick,fetchImpl:async(url,o)=>{calls.push(o.method);if(calls.length===3)tick=bad;return q.shift();}}),/clock invalid/);
  assert.deepEqual(calls,["GET","GET","GET"]);
 }
});
test("configured relay expiry while inspecting a second sink prevents further reads",async()=>{
 let tick=0;const calls=[];const q=[meta(),branch(),file(inbox,request),extraMeta(),extraBranch()];
 const result=await runConfiguredRelay({...common,policyRaw:JSON.stringify(multiPolicy),now:Date.parse(request.expires_at)-10,monotonicNow:()=>tick,
  fetchImpl:async(url,o)=>{calls.push(o.method);if(calls.length===5)tick=10;return q.shift();},readRuns:async()=>{throw Error("unexpected provider read");}});
 assert.deepEqual(result,{status:"outside_window"});assert.deepEqual(calls,["GET","GET","GET","GET","GET"]);
});
test("configured relay expiry during existing receipt verification starts no provider reads or writes",async()=>{
 let tick=0;const calls=[];const report=buildConfiguredReport(context(),run,diag());const q=[meta(),branch(),file(inbox,request),file(path,report)];
 const result=await runConfiguredRelay({...common,now:Date.parse(request.expires_at)-10,monotonicNow:()=>tick,
  fetchImpl:async(url,o)=>{calls.push(o.method);if(calls.length===4)tick=10;return q.shift();},readRuns:async()=>{throw Error("unexpected provider read");}});
 assert.deepEqual(result,{status:"outside_window"});assert.deepEqual(calls,["GET","GET","GET","GET"]);
});

test("stored report is a bounded metadata envelope, never a successful delivery with extra content",async()=>{
 const good=buildConfiguredReport(context(),run,diag());
 const mutations=[
  d=>d.diagnostics_status="invented",d=>d.diagnostics_partial=false,d=>d.raw_log="FIXTURE",
  d=>d.diagnostics_error="rate_limited",d=>d.workflows.push(d.workflows[0]),
  d=>d.workflows[0].arbitrary="FIXTURE",d=>d.workflows[0].jobs_observed=-1,
  d=>d.workflows[0].failed_jobs.push(d.workflows[0].failed_jobs[0]),
  d=>d.workflows[0].failed_jobs[0].error_codes.push("arbitrary-fixture"),
  d=>d.workflows[0].failed_jobs[0].failed_steps[0].raw="FIXTURE",
  d=>d.workflows[0].failed_jobs[0].failed_steps[0].exit_code=256,
  d=>d.workflows[0].failed_jobs[0].logs_inspected="true",
  d=>d.workflows[0].failed_jobs[0].tests={total:1}
 ];
 for(const mutate of mutations){
  const report=structuredClone(good);mutate(report);const queue=[meta(),branch(),file(inbox,request),file(path,report)],calls=[];
  await assert.rejects(runConfiguredRelay({...common,readRuns:()=>{throw Error("unexpected provider read")},fetchImpl:async(url,o)=>{calls.push(o.method);return queue.shift();}}),/existing report mismatch/);
  assert.deepEqual(calls,["GET","GET","GET","GET"]);
 }
});
test("terminal successful report stays metadata-only and never implies executed source or detailed acceptance",async()=>{
 const successful={...run,status:"success"};
 const detail={...diag(),run:successful,diagnostics_summary:{incomplete:false},diagnostics_mode:"strict",workflows:[{workflow:{id:wf,runId,status:"success"},jobs_inspected:1,jobs_truncated:false,failed_jobs_observed:0,failed_jobs:[]}]};
 const queue=[meta(),branch(),file(inbox,request),new Response(null,{status:404}),Response.json({content:{path},commit:{sha}},{status:201})],calls=[];
 const result=await runConfiguredRelay({...common,readRuns:async()=>runs([successful]),readDiagnostic:async()=>detail,fetchImpl:async(url,o)=>{calls.push(o);return queue.shift();}});
 assert.equal(result.status,"published");const report=JSON.parse(Buffer.from(JSON.parse(calls.at(-1).body).content,"base64").toString());
 assert.equal(report.status,"success");assert.equal(report.source_sha_verified,false);assert.equal(report.provenance_verified,false);assert.equal(report.raw_logs_included,false);assert.equal(report.diagnostics_status,"available");
 assert.deepEqual(report.workflows,[{id:wf,status:"success",jobs_observed:1,failed_jobs:[]}]);
 const prior=[meta(),branch(),file(inbox,request),file(path,report)];
 assert.equal((await runConfiguredRelay({...common,readRuns:()=>{throw Error("unexpected provider read")},fetchImpl:async()=>prior.shift()})).status,"already_exists");
});

test("successful relay preserves bounded observed test counts without implying suite totals",async()=>{
 const successful={...run,status:"success"};
 const detail={...diag(),run:successful,diagnostics_summary:{incomplete:false},diagnostics_mode:"strict",workflows:[{workflow:{id:wf,runId,status:"success"},jobs_inspected:1,jobs_truncated:false,failed_jobs_observed:0,failed_jobs:[]}],
 successful_test_observations:{source:"circleci_jsonl_only",count_scope:"observed_records",coverage:"sampled_jobs_only",reads_attempted:1,records:[{workflow_id:wf,job_id:job,counts:{total:3,passed:2,failed:0,skipped:1,unknown:0}}],inventory_incomplete:false}};
 const report=buildConfiguredReport(context(),successful,detail);
 assert.deepEqual(report.successful_test_observations,detail.successful_test_observations);
 const queue=[meta(),branch(),file(inbox,request),new Response(null,{status:404}),Response.json({content:{path},commit:{sha}},{status:201})],calls=[];
 assert.equal((await runConfiguredRelay({...common,readRuns:async()=>runs([successful]),readDiagnostic:async()=>detail,fetchImpl:async(url,o)=>{calls.push(o);return queue.shift();}})).status,"published");
 assert.deepEqual(JSON.parse(Buffer.from(JSON.parse(calls.at(-1).body).content,"base64").toString()).successful_test_observations,detail.successful_test_observations);
 const absent=structuredClone(detail);absent.successful_test_observations.records=[];
 assert.deepEqual(buildConfiguredReport(context(),successful,absent).successful_test_observations.records,[]);
 for(const mutate of [o=>o.reads_attempted=4,o=>o.count_scope="suite_totals",o=>o.records[0].counts.total=4,o=>o.records[0].workflow_id=runId,o=>o.records[0].raw="FIXTURE",o=>o.records.push(o.records[0]),o=>o.records[0].counts.total=0]){
  const malformed=structuredClone(detail);mutate(malformed.successful_test_observations);
  assert.throws(()=>buildConfiguredReport(context(),successful,malformed),/observations invalid/);
  const stored=structuredClone(report);mutate(stored.successful_test_observations);
  const prior=[meta(),branch(),file(inbox,request),file(path,stored)];
  await assert.rejects(runConfiguredRelay({...common,readRuns:()=>{throw Error("unexpected provider read")},fetchImpl:async()=>prior.shift()}),/existing report mismatch/);
 }
});


test("scheduled failure phases remain fixed and do not expose error content",async()=>{
 const canary="PRIVATE_CANARY_DO_NOT_EXPORT";
 const fail=()=>{throw Error(canary);};
 const newReport=()=>[meta(),branch(),file(inbox,request),new Response(null,{status:404})];
 const cases=[
  ["clock",{monotonicNow:()=>NaN},[]],
  ["policy",{policyRaw:"invalid"},[]],
  ["credentials",{githubToken:""},[]],
  ["destination_repository",{},[new Response(null,{status:401})]],
  ["destination_branch",{},[meta(),new Response(null,{status:403})]],
  ["inbox_read",{},[meta(),branch(),new Response(null,{status:503})]],
  ["inbox_validate",{},[meta(),branch(),file(inbox,{...request,target:"forbidden"})]],
  ["route_registry",{validateRoute:fail},[meta(),branch(),file(inbox,request)]],
  ["report_read",{},[meta(),branch(),file(inbox,request),new Response(null,{status:403})]],
  ["report_existing_validate",{},[meta(),branch(),file(inbox,request),file(path,{connection_id:"foreign"})]],
  ["provider_catalog",{readRuns:fail},newReport()],
  ["provider_revision",{resolveRevision:fail},newReport()],
  ["provider_diagnostic",{readDiagnostic:fail},newReport()],
  ["report_validate",{readDiagnostic:async()=>({...diag(),connection:{id:"foreign"}})},newReport()],
  ["report_write",{},[...newReport(),new Response(null,{status:403})]],
  ["publication_receipt",{},[...newReport(),Response.json({content:{path:"foreign"}},{status:201})]]
 ];
 for(const [expected,patch,queue] of cases){
  const stages=[],calls=[];
  await assert.rejects(runConfiguredRelay({...common,...patch,onStage:s=>stages.push(s),fetchImpl:async(_url,o)=>{calls.push(o.method);assert.ok(queue.length,"unexpected I/O");return queue.shift();}}),undefined,expected);
  assert.equal(stages.at(-1),expected,expected);
  assert.ok(!JSON.stringify(stages).includes(canary));
  assert.equal(calls.filter(x=>x==="PUT").length,["report_write","publication_receipt"].includes(expected)?1:0,expected);
 }
});
test("stage observer preserves successful publication and disabled mode",async()=>{
 const stages=[],queue=[meta(),branch(),file(inbox,request),new Response(null,{status:404}),Response.json({content:{path},commit:{sha}},{status:201})],calls=[];
 const outcome=await runConfiguredRelay({...common,onStage:s=>stages.push(s),fetchImpl:async(_url,o)=>{calls.push(o.method);return queue.shift();}});
 assert.equal(outcome.status,"published");
 assert.deepEqual(stages,["clock","policy","credentials","destination_repository","destination_branch","inbox_read","inbox_validate","route_registry","report_read","provider_catalog","provider_revision","provider_diagnostic","report_validate","report_write","publication_receipt"]);
 assert.deepEqual(calls,["GET","GET","GET","GET","PUT"]);
 assert.deepEqual(await runConfiguredRelay({...common,enabled:false,onStage:()=>{throw Error("unexpected stage")},fetchImpl:()=>{throw Error("unexpected I/O")}}),{status:"disabled"});
});


test("exact pagination categories survive publication and immutable report readback",async()=>{
 for(const reason of ["invalid_items","missing_cursor","empty_cursor","invalid_cursor","cursor_limit","repeated_cursor","pagination"]){
  const code="diagnostics_legacy_workflows_"+reason;
  const queue=[meta(),branch(),file(inbox,request),new Response(null,{status:404}),Response.json({content:{path},commit:{sha}},{status:201})],calls=[];
  const result=await runConfiguredRelay({...common,readDiagnostic:async()=>{throw new ConfiguredDiagnosticUnavailable(code)},fetchImpl:async(_url,o)=>{calls.push(o);return queue.shift();}});
  assert.equal(result.status,"published",code);
  const report=JSON.parse(Buffer.from(JSON.parse(calls[4].body).content,"base64").toString());
  assert.equal(report.diagnostics_error,code);assert.equal(report.diagnostics_partial,true);assert.equal(report.diagnostics_status,"unavailable");
  assert.deepEqual(report.workflows,[]);assert.equal(report.raw_logs_included,false);
  const prior=[meta(),branch(),file(inbox,request),file(path,report)];
  assert.equal((await runConfiguredRelay({...common,readRuns:()=>{throw Error("unexpected retry")},fetchImpl:async()=>prior.shift()})).status,"already_exists");
 }
 assert.equal(new ConfiguredDiagnosticUnavailable("diagnostics_legacy_workflows_private_value").code,"provider_unavailable");
});


test("empty explicitly observed recovery preserves unavailable diagnostic cause",async()=>{
 const data={...diag(),workflows_status:"unavailable",workflows_error:{code:"diagnostics_legacy_workflows_pagination",reason:"missing_cursor"},workflows:[]};
 const q=[meta(),branch(),file(inbox,request),new Response(null,{status:404}),Response.json({content:{path},commit:{sha}},{status:201})],calls=[];
 assert.equal((await runConfiguredRelay({...common,readDiagnostic:async()=>data,fetchImpl:async(_url,o)=>{calls.push(o);return q.shift();}})).status,"published");
 const report=JSON.parse(Buffer.from(JSON.parse(calls[4].body).content,"base64").toString());
 assert.equal(report.diagnostics_status,"unavailable");assert.equal(report.diagnostics_error,"diagnostics_legacy_workflows_missing_cursor");assert.equal(report.diagnostics_partial,true);assert.deepEqual(report.workflows,[]);
 const prior=[meta(),branch(),file(inbox,request),file(path,report)];
 assert.equal((await runConfiguredRelay({...common,readRuns:()=>{throw Error("unexpected retry")},fetchImpl:async()=>prior.shift()})).status,"already_exists");
 for(const bad of [{...data,workflows:diag().workflows},{...data,diagnostics_mode:"strict"},{...data,diagnostics_summary:{incomplete:false}},{...data,workflows_error:{code:"diagnostics_legacy_workflows_pagination",reason:"private-token"}},{...data,successful_test_observations:null}]){
  assert.throws(()=>buildConfiguredReport(context(),run,bad),/unavailable observation invalid/);
 }
 assert.throws(()=>buildConfiguredReport({...context(),route:{...route,mode:"strict"}},run,data),/unavailable observation invalid/);
 const recovered={...diag(),workflows_status:"partial",workflows_error:data.workflows_error};
 assert.equal(buildConfiguredReport(context(),run,recovered).diagnostics_status,"partial");
});
test("empty observed successful run can retain no-observation failure without fabricating test totals",()=>{
 const successful={...run,status:"success"};
 const data={...diag(),run:successful,workflows_status:"unavailable",workflows_error:{code:"diagnostics_legacy_workflows_pagination",reason:"missing_cursor"},workflows:[],successful_test_observations:{source:"circleci_jsonl_only",count_scope:"observed_records",coverage:"sampled_jobs_only",reads_attempted:0,records:[],inventory_incomplete:true}};
 const report=buildConfiguredReport(context(),successful,data);
 assert.equal(report.diagnostics_status,"unavailable");assert.equal(report.diagnostics_error,"diagnostics_legacy_workflows_missing_cursor");
 assert.equal(Object.hasOwn(report,"successful_test_observations"),false);
 assert.throws(()=>buildConfiguredReport(context(),successful,{...data,successful_test_observations:{...data.successful_test_observations,inventory_incomplete:false}}));
});


test("verified job summary retains fixed detail failure without inventing log evidence",async()=>{
 const reasons=["job_provider_rate_limit","job_detail_identity","job_project_ownership","job_workflow_ownership","job_step_shape","job_execution_shape","job_execution_index","job_execution_steps","job_execution_limit","job_execution_array_entries","job_execution_object_keys","job_execution_outer_type","job_provider_not_found","job_provider_auth","job_provider_budget","job_detail_unavailable"];
 for(const reason of [...reasons,"DO-NOT-EXPORT",undefined]){
  const data=diag(),w=data.workflows[0],j=w.failed_jobs[0].job;
  w.failed_jobs=[{job:j,diagnostics_status:"unavailable",job_detail_status:reason}];
  const strict={...context(),route:{...route,mode:"strict"}};
  data.diagnostics_mode="strict";data.diagnostics_summary={incomplete:false};
  const report=buildConfiguredReport(strict,run,data);
  assert.equal(report.diagnostics_partial,true);
  assert.deepEqual(report.workflows[0].failed_jobs[0],{id:job,status:"failed",failed_steps:[],error_codes:[reasons.includes(reason)?reason:"job_detail_unavailable"],logs_inspected:false,logs_status:"unavailable",tests:null});
  assert.ok(!JSON.stringify(report).includes("DO-NOT-EXPORT"));
  const queue=[meta(),branch(),file(inbox,request),new Response(null,{status:404}),Response.json({content:{path},commit:{sha}},{status:201})],calls=[];
  assert.equal((await runConfiguredRelay({...common,readDiagnostic:async()=>data,fetchImpl:async(_url,o)=>{calls.push(o);return queue.shift();}})).status,"published");
  const actual=JSON.parse(Buffer.from(JSON.parse(calls[4].body).content,"base64").toString());
  assert.deepEqual(actual,report);
  const prior=[meta(),branch(),file(inbox,request),file(path,actual)];
  assert.equal((await runConfiguredRelay({...common,readRuns:()=>{throw Error("unexpected retry")},fetchImpl:async()=>prior.shift()})).status,"already_exists");
 }
});
test("unavailable detail cannot publish contradictory evidence or foreign job identity",()=>{
 for(const patch of [{failed_steps:[]},{failed_step_logs:[]},{test_summary:null}]){
  const data=diag(),w=data.workflows[0];
  w.failed_jobs=[{job:w.failed_jobs[0].job,diagnostics_status:"unavailable",job_detail_status:"job_provider_not_found",...patch}];
  assert.throws(()=>buildConfiguredReport(context(),run,data),/unavailable job detail contradictory/);
 }
 const data=diag(),w=data.workflows[0];
 w.failed_jobs=[{job:{...w.failed_jobs[0].job,projectId:"other"},diagnostics_status:"unavailable",job_detail_status:"job_provider_not_found"}];
 assert.throws(()=>buildConfiguredReport(context(),run,data),/job identity mismatch/);
});
test("stored fixed detail codes reject inconsistent log evidence and false completeness",async()=>{
 const data=diag(),w=data.workflows[0];
 w.failed_jobs=[{job:w.failed_jobs[0].job,diagnostics_status:"unavailable",job_detail_status:"job_execution_index"}];
 const report=buildConfiguredReport(context(),run,data);
 for(const mutate of [
  d=>{d.diagnostics_partial=false;d.diagnostics_status="available";},
  d=>d.workflows[0].failed_jobs[0].logs_inspected=true,
  d=>d.workflows[0].failed_jobs[0].logs_status="available",
  d=>d.workflows[0].failed_jobs[0].failed_steps=[{execution:0,step:1,exit_code:1}],
  d=>d.workflows[0].failed_jobs[0].error_codes.push("typescript_compile_error"),
  d=>d.workflows[0].failed_jobs[0].error_codes=["job_private_value"]
 ]){
  const bad=structuredClone(report);mutate(bad);
  const prior=[meta(),branch(),file(inbox,request),file(path,bad)];
  await assert.rejects(runConfiguredRelay({...common,readRuns:()=>{throw Error("unexpected retry")},fetchImpl:async()=>prior.shift()}),/existing report mismatch/);
 }
});

 
// VE-09: exercise the exact Vector scope without altering the generic relay.
import {reconcileVectorCheckout} from "../scripts/vector-checkout-reconciliation.mjs";
const vectorFixture=()=>({
 scope:{projectId:"znect-build",connectionId:"circleci-main"},
 projectSlug:"circleci/orgFixture/projectFixture",
 pin:{pipelineId:runId,branch:"main",revision:sha,subject:"Vector fixture command"},
 run:{id:runId,projectId:"znect-build"},
 pipeline:{id:runId,project_slug:"circleci/orgFixture/projectFixture"},
 values:{"pipeline.id":runId,"pipeline.git.repo_owner":"Znect-god","pipeline.git.repo_name":"znect-build",
 "pipeline.git.branch":"main","pipeline.git.revision":sha,"pipeline.git.commit.subject":"Vector fixture command",
 "pipeline.git.tag":"","pipeline.config.repository.name":"Znect-god/znect-build","pipeline.config.ref":"refs/heads/main",
 "pipeline.config.sha":sha,"pipeline.config.file_path":".circleci/config.yml","pipeline.event.name":"push"}
});
test("Vector checkout resolves absent v3 metadata only from independently pinned values",()=>{
 const f=vectorFixture(),v=reconcileVectorCheckout(f);
 assert.deepEqual(v,{pipeline_id:runId,branch:"main",revision:sha,subject:f.pin.subject,checkout_verified:true,config_verified:true,push_observed:true,claim_eligible:false});
 assert(Object.isFrozen(v));assert.equal(f.run.branch,undefined);
});
test("Vector checkout confirms abbreviated SHA and named project without changing generic verifier",()=>{
 const f=vectorFixture();f.projectSlug="gh/Znect-god/znect-build";f.pipeline.project_slug="github/znect-god/znect-build";
 f.pipeline.vcs={branch:"main",revision:sha};f.run={...f.run,branch:"main",commitSha:sha.slice(0,8),commitMessage:f.pin.subject};
 assert.equal(reconcileVectorCheckout(f).revision,sha);
});
test("Vector checkout does not promote absent config or push provenance",()=>{
 const f=vectorFixture();delete f.values["pipeline.config.sha"];delete f.values["pipeline.event.name"];
 const v=reconcileVectorCheckout(f);assert.equal(v.checkout_verified,true);assert.equal(v.config_verified,false);assert.equal(v.push_observed,false);assert.equal(v.claim_eligible,false);
});
for(const [name,mutate] of [
 ["wrong connection",f=>f.scope.connectionId="other"],
 ["wrong pin",f=>f.pin.revision=sha.slice(0,8)],
 ["wrong pipeline",f=>f.pipeline.id=wf],
 ["wrong project slug",f=>f.pipeline.project_slug="circleci/orgFixture/other"],
 ["wrong run scope",f=>f.run.projectId="other"],
 ["wrong values ID",f=>f.values["pipeline.id"]=wf],
 ["wrong repository",f=>f.values["pipeline.git.repo_name"]="znect-pro"],
 ["missing revision",f=>delete f.values["pipeline.git.revision"]],
 ["short revision",f=>f.values["pipeline.git.revision"]=sha.slice(0,8)],
 ["wrong branch",f=>f.values["pipeline.git.branch"]="other"],
 ["wrong checkout subject",f=>f.values["pipeline.git.commit.subject"]="Other command"],
 ["tag checkout",f=>f.values["pipeline.git.tag"]="v1"],
 ["conflicting catalog branch",f=>f.run.branch="other"],
 ["empty catalog branch",f=>f.run.branch=""],
 ["conflicting catalog revision",f=>f.run.commitSha=source],
 ["empty catalog revision",f=>f.run.commitSha=""],
 ["conflicting catalog subject",f=>f.run.commitMessage="Other command"],
 ["conflicting v2 branch",f=>f.pipeline.vcs={branch:"other"}],
 ["conflicting v2 SHA",f=>f.pipeline.vcs={revision:source}],
 ["foreign config repo",f=>f.values["pipeline.config.repository.name"]="Znect-god/znect-pro"],
 ["foreign config branch",f=>f.values["pipeline.config.ref"]="refs/heads/other"],
 ["different config SHA",f=>f.values["pipeline.config.sha"]=source],
 ["different config path",f=>f.values["pipeline.config.file_path"]=".circleci/other.yml"],
 ["non-push event",f=>f.values["pipeline.event.name"]="api"]
])test("Vector checkout refuses "+name,()=>{
 const f=vectorFixture();mutate(f);assert.throws(()=>reconcileVectorCheckout(f));
});
