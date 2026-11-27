import {test} from "node:test";
import assert from "node:assert/strict";
import {buildPrivateReport,relayPrivateReport,publishRelayStatus,readRelayRequest} from "../scripts/private-report-relay.mjs";
const run="123e4567-e89b-42d3-a456-426614174001",wf="123e4567-e89b-42d3-a456-426614174002",job="123e4567-e89b-42d3-a456-426614174003";
const request={request_id:"forge-pilot-001",project_id:"znect-forge",build_target:"android-debug",run_id:run,recipe_sha:"a".repeat(40),source_sha:"b".repeat(40)};
const fixture=()=>({project:{id:"znect-build"},connection:{id:"circleci-main"},data_trust:"untrusted_ci_output",
run:{id:run,projectId:"znect-build",commitSha:request.recipe_sha,status:"failed",providerPhase:"ended",commitMessage:"private secret"},
diagnostics_summary:{incomplete:false},workflows:[{workflow:{id:wf,runId:run,status:"failed"},jobs_inspected:1,failed_jobs_observed:1,
failed_jobs:[{job:{id:job,projectId:"znect-build",runId:run,workflowId:wf,status:"failed"},failed_steps:[{name:"Checkout",execution:0,actions:[{name:"Assemble debug APK",stepNumber:1,exitCode:1}]}],failed_step_logs:[{stdout:"private secret"}],report_artifacts:[{content:"private secret"}]}]}]});
test("allowlisted metadata; no logs, no fabricated provenance",()=>{
 const r=buildPrivateReport(request,fixture());
 assert.equal(r.status,"failed");assert.equal(r.source_sha_verified,false);assert.equal(r.provenance_verified,false);
 assert.equal(r.workflows[0].failed_jobs[0].failed_steps[0].stage,"assemble_apk");
 assert.ok(!JSON.stringify(r).includes("private secret"));
});
test("reject wrong recipe, scope, cross-run jobs, and nonterminal status",()=>{
 for(const change of [d=>d.run.commitSha="c".repeat(40),d=>d.project.id="other",d=>d.workflows[0].failed_jobs[0].job.runId=wf,d=>d.run.status="running"]){
  const d=fixture();change(d);assert.throws(()=>buildPrivateReport(request,d));
 }
});
test("disabled performs no network requests",async()=>{
 assert.deepEqual(await relayPrivateReport({enabled:false,fetchImpl:()=>{throw Error("unexpected fetch")}}),{published:false,reason:"disabled"});
});
test("public destination blocks any diagnostic read or write",async()=>{
 let calls=0;await assert.rejects(relayPrivateReport({enabled:true,request,webToken:"web-fixture",githubToken:"git-fixture",fetchImpl:async()=>{
 calls++;return Response.json({full_name:"Znect-god/znect-build",private:false,visibility:"public",archived:false});
 }}),/not the expected/);assert.equal(calls,1);
});
test("mock create-only relay scopes credentials and never writes CircleCI",async()=>{
 const calls=[];const path="ci-reports/forge/"+request.request_id+".json";
 const responses=[Response.json({full_name:"Znect-god/znect-build",private:true,visibility:"private",archived:false}),Response.json({name:"ci-reports"}),new Response(null,{status:404}),Response.json(fixture()),Response.json({content:{path},commit:{sha:"c".repeat(40)}},{status:201})];
 const out=await relayPrivateReport({enabled:true,request,webToken:"web-fixture",githubToken:"git-fixture",fetchImpl:async(url,opts)=>{calls.push({url,opts});return responses.shift();}});
 assert.equal(out.published,true);assert.deepEqual(calls.map(c=>c.opts.method),["GET","GET","GET","GET","PUT"]);
 assert.equal(calls[3].opts.headers.Authorization,"Bearer web-fixture");assert.equal(calls[4].opts.headers.Authorization,"Bearer git-fixture");
 const body=JSON.parse(calls[4].opts.body);assert.equal(body.branch,"ci-reports");assert.equal(body.sha,undefined);
 assert.ok(!Buffer.from(body.content,"base64").toString().includes("private secret"));
});

function existingFile(path,data,overrides={}){
 const raw=JSON.stringify(data);
 return Response.json({type:"file",path,encoding:"base64",sha:"a".repeat(40),size:Buffer.byteLength(raw),content:Buffer.from(raw).toString("base64"),...overrides});
}
test("existing report stops before CircleCI read or GitHub write",async()=>{
 const calls=[];const path="ci-reports/forge/"+request.request_id+".json";const responses=[Response.json({full_name:"Znect-god/znect-build",private:true,visibility:"private",archived:false}),Response.json({name:"ci-reports"}),existingFile(path,buildPrivateReport(request,fixture()))];
 const out=await relayPrivateReport({enabled:true,request,webToken:"web-fixture",githubToken:"git-fixture",fetchImpl:async(url,opts)=>{calls.push({url,opts});return responses.shift();}});
 assert.equal(out.reason,"already_exists");assert.equal(calls.length,3);assert.ok(calls.every(c=>c.opts.method==="GET"&&c.url.startsWith("https://api.github.com/")));
});
test("reports missing failed jobs as partial even if upstream claims completeness",()=>{
 const d=fixture();d.workflows[0].failed_jobs_observed=2;assert.equal(buildPrivateReport(request,d).diagnostics_partial,true);
});

test("typed compiler signatures preserve source locations without copying free-form log text",()=>{
 const d=fixture();d.workflows[0].failed_jobs[0].failed_step_logs=[{stdout:"e: file:///home/circleci/project/app/src/main/java/com/znect/Forge.kt:123:45 Unresolved reference: private-secret-symbol\nExecution failed for task ':app:compileDebugKotlin'\nAuthorization: Bearer private-secret-token"}];
 const report=buildPrivateReport(request,d),j=report.workflows[0].failed_jobs[0];
 assert.deepEqual(j.error_signatures,[{kind:"unresolved_reference",file:"app/src/main/java/com/znect/Forge.kt",line:123,column:45},{kind:"gradle_task_failed",task:":app:compileDebugKotlin"}]);
 assert.equal(j.error_signatures_inspected,true);assert.ok(!JSON.stringify(report).includes("private-secret"));
});

test("control receipt is immutable, scoped and cannot impersonate a build result",async()=>{
 const now=Date.parse("2026-11-25T16:00:00.000Z"),config=JSON.stringify({request_id:request.request_id,project_id:"znect-forge",build_target:"android-debug",recipe_sha:request.recipe_sha,source_sha:request.source_sha,recipe_branch:"work/forge-0.7.0-apk-artifact",not_before:"2026-11-25T15:00:00.000Z",expires_at:"2026-11-25T17:00:00.000Z"});
 const status="missing_recipe_revision",path="ci-reports/relay-status/"+request.request_id+"/"+status+".json";
 const calls=[],meta=()=>Response.json({full_name:"Znect-god/znect-build",private:true,visibility:"private",archived:false});
 const options={enabled:true,config,now,status,githubToken:"git-fixture"};
 const responses=[meta(),new Response(null,{status:404}),Response.json({name:"ci-reports"}),Response.json({content:{path},commit:{sha:"c".repeat(40)}},{status:201})];
 const result=await publishRelayStatus({...options,fetchImpl:async(url,opts)=>{calls.push({url,opts});return responses.shift();}});
 assert.equal(result.published,true);assert.deepEqual(calls.map(c=>c.opts.method),["GET","GET","GET","PUT"]);
 const body=JSON.parse(calls[3].opts.body),receipt=JSON.parse(Buffer.from(body.content,"base64").toString());
 assert.equal(body.sha,undefined);assert.equal(receipt.kind,"relay_control_status");assert.equal(receipt.build_result,false);assert.equal(receipt.provenance_verified,false);
 assert.ok(!JSON.stringify(receipt).includes("git-fixture"));assert.ok(calls.every(c=>c.url.startsWith("https://api.github.com/repos/Znect-god/znect-build")));
 const repeat=[meta(),existingFile(path,receipt)];assert.equal((await publishRelayStatus({...options,fetchImpl:async()=>repeat.shift()})).reason,"already_exists");
 assert.equal((await publishRelayStatus({...options,status:"arbitrary private error",fetchImpl:()=>{throw Error("unexpected network")}})).reason,"status_not_allowed");
 assert.equal((await publishRelayStatus({...options,now:Date.parse("2026-11-25T17:00:00.000Z"),fetchImpl:()=>{throw Error("unexpected network")}})).reason,"outside_window");
});

test("private inbox read is bounded, GET-only and fails closed",async()=>{
 const raw=JSON.stringify({fixture:true}),path="ci-reports/relay-request.json",meta=()=>Response.json({full_name:"Znect-god/znect-build",private:true,visibility:"private",archived:false});
 const calls=[],opts={enabled:true,githubToken:"fixture",fallback:"old"};
 const responses=[meta(),Response.json({type:"file",path,encoding:"base64",sha:"a".repeat(40),size:Buffer.byteLength(raw),content:Buffer.from(raw).toString("base64")})];
 assert.equal(await readRelayRequest({...opts,fetchImpl:async(url,o)=>{calls.push(o.method);return responses.shift();}}),raw);
 assert.deepEqual(calls,["GET","GET"]);
 const absent=[meta(),new Response(null,{status:404})];assert.equal(await readRelayRequest({...opts,fetchImpl:async()=>absent.shift()}),"old");
 const denied=[meta(),new Response(null,{status:403})];await assert.rejects(readRelayRequest({...opts,fetchImpl:async()=>denied.shift()}),/Inbox file HTTP 403/);
 const malformed=[meta(),Response.json({type:"file",path,encoding:"base64",sha:"a".repeat(40),size:3000,content:"invalid"})];await assert.rejects(readRelayRequest({...opts,fetchImpl:async()=>malformed.shift()}),/Invalid private request inbox/);
 assert.equal(await readRelayRequest({...opts,enabled:false,fetchImpl:()=>{throw Error("unexpected network")}}),undefined);
});

test("inbox network and HTTP failures are classified without upstream message or credential",async()=>{
 const opts={enabled:true,githubToken:"fixture-secret",fallback:"old"};
 await assert.rejects(readRelayRequest({...opts,fetchImpl:async()=>{throw Error("fixture-secret");}}),/^Error: Inbox metadata network failed\.$/);
 for(const code of [401,403,404,429,503]){
  await assert.rejects(readRelayRequest({...opts,fetchImpl:async()=>new Response("fixture-secret",{status:code})}),new RegExp("Inbox metadata HTTP "+(code===503?"5xx":code)));
 }
 const meta=()=>Response.json({full_name:"Znect-god/znect-build",private:true,visibility:"private",archived:false});
 const responses=[meta(),new Response("not json",{status:200})];
 await assert.rejects(readRelayRequest({...opts,fetchImpl:async()=>responses.shift()}),/Inbox file malformed/);
});

// Regression: workerd rejects redirect:"error" at request construction.
// Mock that behavior and explicitly verify that a 3xx never triggers another request.
test("all relay paths use Workers-compatible manual redirect and reject 3xx without forwarding credentials",async()=>{
 const now=Date.parse("2026-11-25T16:00:00.000Z");
 const config=JSON.stringify({request_id:request.request_id,project_id:"znect-forge",build_target:"android-debug",recipe_sha:request.recipe_sha,source_sha:request.source_sha,recipe_branch:"work/forge-0.7.0-apk-artifact",not_before:"2026-11-25T15:00:00.000Z",expires_at:"2026-11-25T17:00:00.000Z"});
 const calls=[];
 const fetchImpl=async(url,opts)=>{
   if(opts.redirect==="error")throw TypeError("Workers unsupported redirect mode");
   assert.equal(opts.redirect,"manual");
   calls.push(url);
   return new Response(null,{status:302,headers:{Location:"https://untrusted.example/"}});
 };
 const common={enabled:true,githubToken:"git-fixture",fetchImpl};
 await assert.rejects(readRelayRequest({...common,fallback:"old"}),/Relay redirect refused/);
 await assert.rejects(relayPrivateReport({...common,request,webToken:"web-fixture"}),/Relay redirect refused/);
 await assert.rejects(publishRelayStatus({...common,config,now,status:"relay_redirect_refused"}),/Relay redirect refused/);
 assert.equal(calls.length,3);
 assert.ok(calls.every(url=>url==="https://api.github.com/repos/Znect-god/znect-build"));
});

test("diagnostics HTTP failures retain only fixed safe classification and never write reports",async()=>{
 const meta=()=>Response.json({full_name:"Znect-god/znect-build",private:true,visibility:"private",archived:false});
 for(const [status,body,code] of [[502,{error:"fixture-secret",code:"diagnostics_workflow_ownership"},"diagnostics_workflow_ownership"],[502,{code:"fixture-secret"},"diagnostics_http_5xx"],[429,{},"diagnostics_rate_limited"],[413,{},"diagnostics_response_too_large"],[404,{},"diagnostics_http_404"]]){
   const calls=[],responses=[meta(),Response.json({name:"ci-reports"}),new Response(null,{status:404}),Response.json(body,{status})];
   await assert.rejects(relayPrivateReport({enabled:true,request,webToken:"web-fixture",githubToken:"git-fixture",fetchImpl:async(url,opts)=>{calls.push(opts.method);return responses.shift();}}),new RegExp("^Error: CircleCI diagnostics: "+code+"\\.$"));
   assert.deepEqual(calls,["GET","GET","GET","GET"]);
 }
});

test("targeted workflow report requires exact identity and is always partial",()=>{
 const data=fixture(),workflow_id=data.workflows[0].workflow.id,r={...request,workflow_id};
 data.diagnostics_scope="targeted_workflow";data.targeted_workflow_id=workflow_id;
 const out=buildPrivateReport(r,data);
 assert.equal(out.diagnostics_partial,true);assert.equal(out.targeted_workflow_id,workflow_id);
 assert.throws(()=>buildPrivateReport(r,{...data,targeted_workflow_id:"wrong"}),/Workflow identity mismatch/);
 assert.throws(()=>buildPrivateReport(r,{...data,workflows:[]}),/Workflow identity mismatch/);
});

test("diagnostic supplement keeps initial report immutable and retains known status with safe error class",async()=>{
 const data=fixture(),workflow_id=data.workflows[0].workflow.id,r={...request,workflow_id,diagnostic_attempt:2};
 data.diagnostics_scope="targeted_workflow";data.targeted_workflow_id=workflow_id;
 const j=data.workflows[0].failed_jobs[0];j.diagnostics_status="unavailable";j.job_detail_status="job_step_shape";
 const report=buildPrivateReport(r,data);assert.equal(report.diagnostics_partial,true);assert.equal(report.diagnostic_attempt,2);
 assert.equal(report.workflows[0].failed_jobs[0].status,"failed");assert.equal(report.workflows[0].failed_jobs[0].job_detail_status,"job_step_shape");
 j.job_detail_status="private secret";assert.equal(buildPrivateReport(r,data).workflows[0].failed_jobs[0].job_detail_status,"unknown");
 const calls=[],path="ci-reports/forge/"+r.request_id+".diagnostic-2.json",responses=[Response.json({full_name:"Znect-god/znect-build",private:true,visibility:"private",archived:false}),Response.json({name:"ci-reports"}),new Response(null,{status:404}),Response.json(data),Response.json({content:{path},commit:{sha:"c".repeat(40)}},{status:201})];
 const out=await relayPrivateReport({enabled:true,request:r,webToken:"web-fixture",githubToken:"git-fixture",fetchImpl:async(url,o)=>{calls.push({url,o});return responses.shift()}});
 assert.equal(out.path,path);assert.ok(calls[4].url.endsWith(path));assert.equal(JSON.parse(calls[4].o.body).sha,undefined);
});

test("protocol-fenced report rejects stale diagnostic envelope",()=>{
 const data=fixture(),workflow_id=data.workflows[0].workflow.id,r={...request,workflow_id,diagnostic_attempt:4,required_diagnostic_protocol:"execution-shape-v7"};
 data.diagnostics_scope="targeted_workflow";data.targeted_workflow_id=workflow_id;
 assert.throws(()=>buildPrivateReport(r,data),/envelope mismatch/);
 data.diagnostic_protocol="old";assert.throws(()=>buildPrivateReport(r,data),/envelope mismatch/);
 data.diagnostic_protocol="execution-shape-v7";assert.equal(buildPrivateReport(r,data).diagnostic_protocol,"execution-shape-v7");
});

test("execution schema report accepts fixed type vocabulary only",()=>{
 const data=fixture(),j=data.workflows[0].failed_jobs[0];
 j.job_detail_status="job_execution_index";j.job_execution_schema="index=string;execution=absent;num=absent;number=absent;node_index=absent;execution_index=absent;parallel_execution_index=absent;parallel_run_index=absent;parallel_index=absent;run_index=absent;parallel_run=absent;position=absent;id=absent;steps=array;actions=absent;parallelism=absent;job_parallelism=absent";
 const read=()=>buildPrivateReport(request,data).workflows[0].failed_jobs[0];
 assert.equal(read().job_execution_schema,j.job_execution_schema);
 for(const value of [j.job_execution_schema+";secret=x",j.job_execution_schema.replace("index=string","index=private-value"),"private-value",null]){
   j.job_execution_schema=value;assert.equal(read().job_execution_schema,undefined);
 }
 j.job_execution_schema="index=string;execution=absent;num=absent;number=absent;node_index=absent;execution_index=absent;parallel_execution_index=absent;parallel_run_index=absent;parallel_index=absent;run_index=absent;parallel_run=absent;position=absent;id=absent;steps=array;actions=absent;parallelism=absent;job_parallelism=absent";j.job_detail_status="available";
 assert.equal(read().job_execution_schema,undefined);
});

test("source-stage Git failures are classified without leaking log text or remote URLs",()=>{
 const data=fixture(),j=data.workflows[0].failed_jobs[0];
 j.failed_step_logs=[{action_name:"Fetch and verify exact Forge source commit",stdout:"fatal: remote error: upload-pack: not our ref private-secret\nfatal: unable to access 'https://private-secret.invalid': Could not resolve host: private-secret\nremote: Invalid username or token.\nfatal: RPC failed; curl 18 early EOF\nfatal: unknown private-secret",stderr:"fatal: unable to access 'https://private-secret.invalid': The requested URL returned error: 403"}];
 const out=buildPrivateReport(request,data),signatures=out.workflows[0].failed_jobs[0].error_signatures;
 assert.deepEqual(signatures.map(x=>x.kind),["source_git_object_unavailable","source_git_dns_failed","source_authentication_failed","source_git_transfer_failed","source_git_fatal_unclassified"]);
 assert.ok(!JSON.stringify(out).includes("private-secret"));
 j.failed_step_logs=[{action_name:"Assemble debug APK",stdout:"fatal: unknown private-secret"}];
 assert.deepEqual(buildPrivateReport(request,data).workflows[0].failed_jobs[0].error_signatures,[]);
});

test("remote-access diagnostics extract only fixed subtypes and bounded HTTP codes",()=>{
 const data=fixture(),j=data.workflows[0].failed_jobs[0];
 j.failed_step_logs=[{action_name:"Fetch and verify exact Forge source commit",stdout:"fatal: unable to access 'https://private-secret.invalid': The requested URL returned error: 400\nfatal: unable to access 'https://private-secret.invalid': URL rejected: Malformed input to a URL function\nfatal: unable to access 'https://private-secret.invalid': CONNECT tunnel failed, response 407\nfatal: Could not read from remote repository.\nfatal: unable to access 'https://private-secret.invalid': The requested URL returned error: 999"}];
 const out=buildPrivateReport(request,data),sig=out.workflows[0].failed_jobs[0].error_signatures;
 assert.deepEqual(sig,[{kind:"source_git_http_error",http_status:400},{kind:"source_git_remote_access_failed"},{kind:"source_git_url_invalid"},{kind:"source_git_proxy_failed"},{kind:"source_git_remote_read_failed"}]);
 assert.ok(!JSON.stringify(out).includes("private-secret"));
 j.failed_step_logs=[{action_name:"Assemble debug APK",stdout:"fatal: unable to access: The requested URL returned error: 400"}];
 assert.deepEqual(buildPrivateReport(request,data).workflows[0].failed_jobs[0].error_signatures,[]);
});

test("preflight terminal receipt is not an APK result or source verification",async()=>{
 const config=JSON.stringify({request_id:"forge-source-preflight-20261126",project_id:"znect-forge",build_target:"source-preflight",recipe_sha:request.recipe_sha,source_sha:request.source_sha,recipe_branch:"diagnostics/forge-source-preflight-20261126",not_before:"2026-11-26T04:17:00.000Z",expires_at:"2026-11-26T05:00:00.000Z"});
 const now=Date.parse("2026-11-26T04:30:00Z"),path="ci-reports/relay-status/forge-source-preflight-20261126/preflight_ended_succeeded.json",calls=[];
 const responses=[Response.json({full_name:"Znect-god/znect-build",private:true,visibility:"private",archived:false}),new Response(null,{status:404}),Response.json({name:"ci-reports"}),Response.json({content:{path},commit:{sha:"c".repeat(40)}},{status:201})];
 const common={enabled:true,config,now,githubToken:"git-fixture",status:"preflight_ended_succeeded"};
 assert.deepEqual(await publishRelayStatus({...common,fetchImpl:()=>{throw Error("unexpected fetch")}}),{published:false,reason:"status_not_allowed"});
 const out=await publishRelayStatus({...common,runId:run,fetchImpl:async(url,opts)=>{calls.push({url,opts});return responses.shift()}});
 assert.equal(out.path,path);const receipt=JSON.parse(Buffer.from(JSON.parse(calls[3].opts.body).content,"base64").toString("utf8"));
 assert.equal(receipt.build_result,false);assert.equal(receipt.source_sha_verified,false);assert.equal(receipt.job_success_verified,false);assert.equal(receipt.run_id,run);assert.equal(receipt.provider_phase,"ended");
});

 test("report builder refuses unfinished provider phase and unconfirmed not_run",()=>{
  for(const phase of ["created","setup","pending","running","queued","started","unknown",null,undefined]){
    for(const status of ["not_run","failed","success"]){const d=fixture();Object.assign(d.run,{status,providerPhase:phase});assert.throws(()=>buildPrivateReport(request,d),/terminal status/);}
  }
  const d=fixture();d.run.status="not_run";delete d.run.providerPhase;assert.throws(()=>buildPrivateReport(request,d),/terminal status/);
  d.run.providerPhase="ended";const report=buildPrivateReport(request,d);assert.equal(report.status,"not_run");assert.equal(report.provider_phase,"ended");
 });

test("preflight diagnostic is a separate fixed receipt, not a job or source result",async()=>{
 const now=Date.parse("2026-11-26T04:30:00Z");
 const p={request_id:"forge-source-preflight-20261126",project_id:"znect-forge",build_target:"source-preflight",recipe_sha:request.recipe_sha,source_sha:request.source_sha,recipe_branch:"diagnostics/forge-source-preflight-20261126",not_before:"2026-11-26T04:17:00.000Z",expires_at:"2026-11-26T05:00:00.000Z"};
 const status="preflight_not_run_config_error_observed",path="ci-reports/relay-status/"+p.request_id+"/"+status+".json",calls=[];
 const common={enabled:true,config:JSON.stringify(p),now,status,runId:run,githubToken:"git-fixture"};
 const responses=[Response.json({full_name:"Znect-god/znect-build",private:true,visibility:"private",archived:false}),new Response(null,{status:404}),Response.json({name:"ci-reports"}),Response.json({content:{path},commit:{sha:"c".repeat(40)}},{status:201})];
 const out=await publishRelayStatus({...common,fetchImpl:async(url,opts)=>{calls.push(opts);return responses.shift()}});
 assert.equal(out.path,path);const data=JSON.parse(Buffer.from(JSON.parse(calls[3].body).content,"base64").toString("utf8"));
 assert.equal(data.provider_outcome,"not_run");assert.equal(data.provider_phase,"ended");assert.equal(data.build_result,false);assert.equal(data.job_success_verified,false);assert.equal(data.source_sha_verified,false);
 const fail=()=>{throw Error("unexpected network")};
 assert.equal((await publishRelayStatus({...common,runId:undefined,fetchImpl:fail})).reason,"status_not_allowed");
 assert.equal((await publishRelayStatus({...common,status:"private secret",fetchImpl:fail})).reason,"status_not_allowed");
 const apk={...p,request_id:"forge-pilot-001",build_target:"android-debug",recipe_branch:"work/forge-0.7.0-apk-artifact"};
 assert.equal((await publishRelayStatus({...common,config:JSON.stringify(apk),fetchImpl:fail})).reason,"status_not_allowed");
});

test("private preflight failure receipt accepts only shared fixed diagnostic vocabulary",async()=>{
 const now=Date.parse("2026-11-26T04:30:00Z");
 const p={request_id:"forge-source-preflight-20261126",project_id:"znect-forge",build_target:"source-preflight",recipe_sha:request.recipe_sha,source_sha:request.source_sha,recipe_branch:"diagnostics/forge-source-preflight-20261126",not_before:"2026-11-26T04:17:00.000Z",expires_at:"2026-11-26T05:00:00.000Z"};
 const common={enabled:true,config:JSON.stringify(p),now,runId:run,githubToken:"git-fixture"};
 for(const suffix of ["rate_limited","access_denied","network_failed","not_found","upstream_unavailable","malformed","pagination_unverified","identity_mismatch","unavailable"]){
  const status="preflight_not_run_diagnostic_"+suffix,path="ci-reports/relay-status/"+p.request_id+"/"+status+".json",calls=[];
  const responses=[Response.json({full_name:"Znect-god/znect-build",private:true,visibility:"private",archived:false}),new Response(null,{status:404}),Response.json({name:"ci-reports"}),Response.json({content:{path},commit:{sha:"c".repeat(40)}},{status:201})];
  const out=await publishRelayStatus({...common,status,fetchImpl:async(url,opts)=>{calls.push(opts);return responses.shift()}});
  assert.equal(out.path,path);
  const data=JSON.parse(Buffer.from(JSON.parse(calls[3].body).content,"base64").toString("utf8"));
  assert.equal(data.status,status);assert.equal(data.provider_outcome,"not_run");assert.equal(data.source_sha_verified,false);
 }
 assert.equal((await publishRelayStatus({...common,status:"preflight_not_run_diagnostic_private_secret",fetchImpl:()=>{throw Error("unexpected network")}})).reason,"status_not_allowed");
});

test("existing mismatched report is neither acknowledged nor overwritten",async()=>{
 const path="ci-reports/forge/"+request.request_id+".json",report=buildPrivateReport(request,fixture());
 for(const old of [
   ()=>existingFile(path,{...report,recipe_sha:"c".repeat(40)}),
   ()=>existingFile(path,{...report,requested_source_sha:"c".repeat(40)}),
   ()=>existingFile(path,{...report,run_id:"123e4567-e89b-42d3-a456-426614174099"}),
   ()=>existingFile(path,{...report,diagnostic_attempt:2}),
   ()=>existingFile(path,{...report,provider_project_id:"other"}),
   ()=>existingFile(path,report,{type:"symlink"}),
   ()=>existingFile(path,report,{path:"other"}),
   ()=>existingFile(path,report,{size:70000}),
   ()=>existingFile(path,report,{content:"!!!!"}),
   ()=>Response.json({type:"file"})
 ]){
  const calls=[],responses=[Response.json({full_name:"Znect-god/znect-build",private:true,visibility:"private",archived:false}),Response.json({name:"ci-reports"}),old()];
  await assert.rejects(relayPrivateReport({enabled:true,request,webToken:"web-fixture",githubToken:"git-fixture",fetchImpl:async(url,opts)=>{calls.push({url,method:opts.method});return responses.shift()}}),/Existing immutable relay record is invalid or mismatched/);
  assert.equal(calls.length,3);assert.equal(calls.every(c=>c.method==="GET"&&c.url.startsWith("https://api.github.com/")),true);
 }
});
test("existing preflight receipt must match the run and request before deduplication",async()=>{
 const now=Date.parse("2026-11-26T04:30:00Z");
 const p={request_id:"forge-source-preflight-20261126",project_id:"znect-forge",build_target:"source-preflight",recipe_sha:request.recipe_sha,source_sha:request.source_sha,recipe_branch:"diagnostics/forge-source-preflight-20261126",not_before:"2026-11-26T04:17:00.000Z",expires_at:"2026-11-26T05:00:00.000Z"};
 const status="preflight_not_run_diagnostic_rate_limited",path="ci-reports/relay-status/"+p.request_id+"/"+status+".json";
 const receipt={schema_version:1,kind:"relay_control_status",request_id:p.request_id,recipe_sha:p.recipe_sha,build_target:p.build_target,requested_source_sha:p.source_sha,status,build_result:false,provenance_verified:false,source_sha_verified:false,job_success_verified:false,run_id:run,provider_phase:"ended",provider_outcome:"not_run"};
 for(const patch of [{},{run_id:"123e4567-e89b-42d3-a456-426614174099"},{requested_source_sha:"c".repeat(40)},{provider_outcome:"success"},{job_success_verified:true},{recipe_sha:"c".repeat(40)},{status:"other"}]){
  const calls=[],responses=[Response.json({full_name:"Znect-god/znect-build",private:true,visibility:"private",archived:false}),existingFile(path,{...receipt,...patch})];
  const promise=publishRelayStatus({enabled:true,config:JSON.stringify(p),now,status,runId:run,githubToken:"git-fixture",fetchImpl:async(url,opts)=>{calls.push(opts.method);return responses.shift()}});
  if(Object.keys(patch).length)await assert.rejects(promise,/Existing immutable relay record is invalid or mismatched/);
  else assert.equal((await promise).reason,"already_exists");
  assert.deepEqual(calls,["GET","GET"]);
 }
});

test("single-execution interpretation hint is bound to exact job in report and duplicate",async()=>{
 const r={...request,workflow_id:wf,diagnostic_attempt:9,required_diagnostic_protocol:"execution-shape-v7",single_execution_job_id:job};
 const data=fixture();
 Object.assign(data,{diagnostics_scope:"targeted_workflow",targeted_workflow_id:wf,diagnostic_protocol:"execution-shape-v7"});
 assert.throws(()=>buildPrivateReport(r,data),/envelope mismatch/);
 data.single_execution_job_id=wf;
 assert.throws(()=>buildPrivateReport(r,data),/envelope mismatch/);
 data.single_execution_job_id=job;
 const report=buildPrivateReport(r,data);
 assert.equal(report.single_execution_job_id,job);
 assert.throws(()=>buildPrivateReport({...r,single_execution_job_id:undefined},data),/envelope mismatch/);
 const path="ci-reports/forge/"+r.request_id+".diagnostic-9.json";
 for(const patch of [{},{single_execution_job_id:wf},{single_execution_job_id:undefined},{provenance_verified:true},{source_sha_verified:true},{raw_logs_included:true},{provider_phase:"started"},{status:"running"},{workflows:undefined}]){
  const calls=[],responses=[Response.json({full_name:"Znect-god/znect-build",private:true,visibility:"private",archived:false}),Response.json({name:"ci-reports"}),existingFile(path,{...report,...patch})];
  const result=relayPrivateReport({enabled:true,request:r,webToken:"web-fixture",githubToken:"git-fixture",fetchImpl:async(url,opts)=>{calls.push(opts.method);return responses.shift()}});
  if(Object.keys(patch).length)await assert.rejects(result,/Existing immutable relay record is invalid or mismatched/);
  else assert.equal((await result).reason,"already_exists");
  assert.deepEqual(calls,["GET","GET","GET"]);
 }
});
test("job-specific control receipt refuses absent or conflicting job hint",async()=>{
 const now=Date.parse("2026-11-25T16:00:00.000Z");
 const p={request_id:request.request_id,project_id:request.project_id,build_target:request.build_target,recipe_sha:request.recipe_sha,source_sha:request.source_sha,recipe_branch:"work/forge-0.7.0-apk-artifact",not_before:"2026-11-25T15:00:00.000Z",expires_at:"2026-11-25T17:00:00.000Z",workflow_id:wf,diagnostic_attempt:9,required_diagnostic_protocol:"execution-shape-v7",single_execution_job_id:job};
 const path="ci-reports/relay-status/"+p.request_id+"/diagnostic-9/already_exists.json";
 const receipt={schema_version:1,kind:"relay_control_status",request_id:p.request_id,recipe_sha:p.recipe_sha,build_target:p.build_target,requested_source_sha:p.source_sha,diagnostic_attempt:9,single_execution_job_id:job,status:"already_exists",build_result:false,provenance_verified:false};
 const opts={enabled:true,config:JSON.stringify(p),now,status:"already_exists",githubToken:"git-fixture"};
 for(const hint of [job,wf,undefined]){
  const calls=[],responses=[Response.json({full_name:"Znect-god/znect-build",private:true,visibility:"private",archived:false}),existingFile(path,{...receipt,single_execution_job_id:hint})];
  const result=publishRelayStatus({...opts,fetchImpl:async(url,init)=>{calls.push(init.method);return responses.shift()}});
  if(hint===job)assert.equal((await result).reason,"already_exists");
  else await assert.rejects(result,/Existing immutable relay record is invalid or mismatched/);
  assert.deepEqual(calls,["GET","GET"]);
 }
});


const proRequest={...request,project_id:"znect-pro",build_target:"source-readonly",request_id:"pro-source-readonly-20261125",recipe_branch:"diagnostics/pro-source-readonly-20261125"};
function proFixture(){
 const d=fixture();d.run.branch=proRequest.recipe_branch;
 const j=d.workflows[0].failed_jobs[0];
 j.failed_steps[0].actions[0].name="Verify exact private Pro source without executing it";
 j.failed_step_logs=[{action_name:"Verify exact private Pro source without executing it",stdout:"TOKEN_PRESENT\nREPOSITORY_HTTP_404\nprivate-secret-token"}];return d;
}
test("Pro report contains only exact scoped codes, no raw log or verified source claim",()=>{
 const report=buildPrivateReport(proRequest,proFixture()),j=report.workflows[0].failed_jobs[0];
 assert.equal(report.project_id,"znect-pro");assert.equal(report.build_target,"source-readonly");assert.equal(report.recipe_branch,proRequest.recipe_branch);
 assert.equal(j.failed_steps[0].stage,"fetch_source");assert.deepEqual(j.error_signatures,[{kind:"source_repository_inaccessible"}]);
 assert.equal(report.source_sha_verified,false);assert.equal(report.raw_logs_included,false);
 assert.ok(!JSON.stringify(report).includes("private-secret-token"));
 for(const branch of [undefined,"main","diagnostics/pro-source-readonly-20261126"]){const d=proFixture();d.run.branch=branch;assert.throws(()=>buildPrivateReport(proRequest,d));}
 const empty=proFixture();empty.workflows=[];assert.equal(buildPrivateReport(proRequest,empty).diagnostics_partial,true);
 const noLogs=proFixture();noLogs.workflows[0].failed_jobs[0].failed_step_logs=[];assert.equal(buildPrivateReport(proRequest,noLogs).diagnostics_partial,true);
});
test("Pro relay is create-only, private and independently namespaced",async()=>{
 const path="ci-reports/pro/"+proRequest.request_id+".json",calls=[];
 const meta=()=>Response.json({full_name:"Znect-god/znect-build",private:true,visibility:"private",archived:false});
 const responses=[meta(),Response.json({name:"ci-reports"}),new Response(null,{status:404}),Response.json(proFixture()),Response.json({content:{path},commit:{sha:"c".repeat(40)}},{status:201})];
 const options={enabled:true,request:proRequest,webToken:"web-fixture",githubToken:"git-fixture"};
 const result=await relayPrivateReport({...options,fetchImpl:async(url,opts)=>{calls.push({url,opts});return responses.shift();}});
 assert.equal(result.path,path);assert.deepEqual(calls.map(x=>x.opts.method),["GET","GET","GET","GET","PUT"]);
 const body=JSON.parse(calls[4].opts.body);assert.equal(body.sha,undefined);assert.equal(body.branch,"ci-reports");assert.ok(!Buffer.from(body.content,"base64").toString().includes("private-secret-token"));
 const duplicate=[meta(),Response.json({name:"ci-reports"}),existingFile(path,{...buildPrivateReport(proRequest,proFixture()),recipe_branch:"main"})];
 await assert.rejects(relayPrivateReport({...options,fetchImpl:async()=>duplicate.shift()}),/mismatched/);
});
test("Clockwork diagnostic serialization keeps independent project identity",()=>{
 const q={...request,request_id:"clockwork-debug-001",project_id:"znect-clockwork",recipe_branch:"requests/clockwork/clockwork-debug-001"};
 const d=fixture();d.run.branch=q.recipe_branch;assert.equal(buildPrivateReport(q,d).project_id,"znect-clockwork");
 assert.throws(()=>buildPrivateReport({...q,build_target:"worker-dry-run"},d));
});
test("Pro control receipts cannot collide with Forge or impersonate a build result",async()=>{
 const now=Date.parse("2026-11-25T16:00:00.000Z"),status="published";
 const {run_id,...scope}=proRequest;
 const config=JSON.stringify({...scope,not_before:"2026-11-25T15:00:00.000Z",expires_at:"2026-11-25T17:00:00.000Z"});
 const path="ci-reports/relay-status/pro/"+proRequest.request_id+"/"+status+".json";
 const meta=()=>Response.json({full_name:"Znect-god/znect-build",private:true,visibility:"private",archived:false});
 const calls=[],responses=[meta(),new Response(null,{status:404}),Response.json({name:"ci-reports"}),Response.json({content:{path},commit:{sha:"c".repeat(40)}},{status:201})];
 const options={enabled:true,config,now,status,githubToken:"git-fixture"};
 assert.equal((await publishRelayStatus({...options,fetchImpl:async(url,o)=>{calls.push(o);return responses.shift();}})).path,path);
 const receipt=JSON.parse(Buffer.from(JSON.parse(calls[3].body).content,"base64").toString());
 assert.equal(receipt.project_id,"znect-pro");assert.equal(receipt.recipe_branch,proRequest.recipe_branch);assert.equal(receipt.build_result,false);
 const duplicate=[meta(),existingFile(path,{...receipt,project_id:"znect-forge"})];
 await assert.rejects(publishRelayStatus({...options,fetchImpl:async()=>duplicate.shift()}),/mismatched/);
});
