import { afterEach, describe, expect, it, vi } from "vitest";
import { handleReadOnlyRequest } from "../src/read-api";
import { fullRunExport } from "../src/full-run-export";
import { buildConfiguredReport, parseRelayPolicy, parseRelayRequest } from "../scripts/configured-relay.mjs";
import {
  buildDiagnosticsSummary,
  failedStepLogsStatus,
  reportArtifactsStatus,
  testResultsStatus
} from "../src/diagnostic-completeness";

describe("diagnostic source completeness", () => {
  it("distinguishes available, empty, truncated and unavailable structured test results", () => {
    expect(testResultsStatus({ content: '{"tests":1}' })).toBe("available");
    expect(testResultsStatus({ content: "" })).toBe("empty");
    expect(testResultsStatus({ content: '{"tests":', truncated: true })).toBe("partial");
    expect(testResultsStatus({ error: "unavailable" })).toBe("unavailable");
  });

  it("distinguishes absent, available, partial and unavailable JUnit artifacts", () => {
    expect(reportArtifactsStatus({ artifacts: [], incomplete: false })).toBe("none_found");
    expect(reportArtifactsStatus({ artifacts: [{ content: "<testsuite/>" }], incomplete: false })).toBe("available");
    expect(reportArtifactsStatus({
      artifacts: [{ content: "<testsuite/>" }, { error: "failed" }],
      incomplete: true
    })).toBe("partial");
    expect(reportArtifactsStatus({ artifacts: [{ error: "failed" }], incomplete: true })).toBe("unavailable");
    expect(reportArtifactsStatus({ artifacts: [], incomplete: true })).toBe("unavailable");
  });

  it("uses the same overall incompleteness rules for MCP and Browser API summaries", () => {
    const base = {
      workflowsTotal: 2,
      workflowsInspected: 2,
      failedJobsInspected: 1,
      failedJobLimitReached: false,
      jobsTruncated: false,
      reportDataIncomplete: false,
      reportArtifactLimitReached: false,
      logActionsInspected: 1,
      logActionLimitReached: false
    };

    expect(buildDiagnosticsSummary(base)).toEqual({
      workflows_total: 2,
      workflows_inspected: 2,
      workflows_truncated: false,
      failed_jobs_inspected: 1,
      failed_job_limit_reached: false,
      jobs_truncated: false,
      report_data_incomplete: false,
      report_artifact_limit_reached: false,
      incomplete: false,
      log_actions_inspected: 1,
      log_action_limit_reached: false
    });
    expect(buildDiagnosticsSummary({ ...base, reportDataIncomplete: true }).incomplete).toBe(true);
    expect(buildDiagnosticsSummary({ ...base, logActionLimitReached: true }).incomplete).toBe(true);
    expect(buildDiagnosticsSummary({ ...base, failedJobLimitReached: true }).incomplete).toBe(true);
    expect(buildDiagnosticsSummary({ ...base, jobsTruncated: true }).incomplete).toBe(true);
    expect(buildDiagnosticsSummary({ ...base, workflowsInspected: 1 }).incomplete).toBe(true);
    expect(buildDiagnosticsSummary({ ...base, reportArtifactLimitReached: true }).incomplete).toBe(true);
  });

  it("ensures the artifact-limit indicator independently forces overall incompleteness", () => {
    const summary = buildDiagnosticsSummary({
      workflowsTotal: 1,
      workflowsInspected: 1,
      failedJobsInspected: 1,
      failedJobLimitReached: false,
      jobsTruncated: false,
      reportDataIncomplete: true,
      reportArtifactLimitReached: true,
      logActionsInspected: 0,
      logActionLimitReached: false
    });

    expect(summary.report_artifact_limit_reached).toBe(true);
    expect(summary.report_data_incomplete).toBe(true);
    expect(summary.incomplete).toBe(true);
  });
});

describe("failed-step log completeness", () => {
  it("distinguishes not-applicable, available, partial and unavailable logs", () => {
    expect(failedStepLogsStatus({ failedActionsCount: 0, logsCount: 0, successfulLogsCount: 0, incomplete: false })).toBe("not_applicable");
    expect(failedStepLogsStatus({ failedActionsCount: 2, logsCount: 2, successfulLogsCount: 2, incomplete: false })).toBe("available");
    expect(failedStepLogsStatus({ failedActionsCount: 2, logsCount: 1, successfulLogsCount: 1, incomplete: false })).toBe("partial");
    expect(failedStepLogsStatus({ failedActionsCount: 2, logsCount: 2, successfulLogsCount: 2, incomplete: true })).toBe("partial");
    expect(failedStepLogsStatus({ failedActionsCount: 1, logsCount: 0, successfulLogsCount: 0, incomplete: true })).toBe("unavailable");
    expect(failedStepLogsStatus({ failedActionsCount: 2, logsCount: 2, successfulLogsCount: 0, incomplete: true })).toBe("unavailable");
    expect(failedStepLogsStatus({ failedActionsCount: 2, logsCount: 2, successfulLogsCount: 1, incomplete: true })).toBe("partial");
  });
});

describe("failed job with missing step inventory",()=>{
 afterEach(()=>vi.unstubAllGlobals());
 const providerProject="123e4567-e89b-42d3-a456-426614174000",runId="123e4567-e89b-42d3-a456-426614174001",workflowId="123e4567-e89b-42d3-a456-426614174002",jobId="123e4567-e89b-42d3-a456-426614174003";
 const scope={CIRCLECI_TOKEN:"fixture-provider-token",ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:"fixture",name:"Fixture",repositories:[{fullName:"example/fixture"}],components:[],connections:[{id:"fixture-circleci",provider:"circleci",projectSlug:"gh/example/fixture"}]}]})};
 const endpoint="https://bridge.example/api/v1/diagnostics/"+runId+"?project_id=fixture&connection_id=fixture-circleci";
 const getFixture=(steps:unknown,detailOutcome:string|null="failed",parallelism?:unknown,testsBody?:Uint8Array,runBody?:string,stdoutBody?:string)=>{
  const run={id:runId,references:{project:{id:providerProject}},attributes:{phase:"ended",current_outcome:"failed"}};
  const job={id:jobId,references:{project:{id:providerProject},workflow:{id:workflowId}},attributes:{name:"build",phase:"completed",outcome:"failed"}};
  const seen:string[]=[];
  // Synthetic provider responses at the established read-handler boundary.
  // This is not a hosted Worker routing, authentication or live CI test.
  vi.stubGlobal("fetch",vi.fn(async(input:RequestInfo|URL)=>{
   const p=new URL(String(input)).pathname;seen.push(p);
   if(p==="/api/v3/projects")return Response.json({data:[{id:providerProject,attributes:{slug:"gh/example/fixture"}}]});
   if(p==="/api/v3/runs")return Response.json({data:[run],page:{next:null}});
   if(p==="/api/v3/runs/"+runId)return runBody===undefined?Response.json({data:run}):new Response(runBody);
   if(p==="/api/v3/workflows")return Response.json({data:[{id:workflowId,references:{run:{id:runId}},attributes:{name:"build"}}],page:{next:null}});
   if(p==="/api/v3/jobs")return Response.json({data:[job],page:{next:null}});
   if(p==="/api/v3/jobs/"+jobId)return Response.json({data:{...job,attributes:{...job.attributes,outcome:detailOutcome??undefined,...(steps===undefined?{}:{parallel_executions:steps}),...(parallelism===undefined?{}:{parallelism})}}});
   if(p==="/api/v3/jobs/"+jobId+"/stdout")return new Response(stdoutBody??"synthetic failing action\n");
   if(p==="/api/v3/jobs/"+jobId+"/stderr")return new Response("");
   if(p==="/api/v3/jobs/"+jobId+"/tests")return new Response(testsBody??'{"name":"observed-test","result":"success"}\n');
   if(p==="/api/v3/jobs/"+jobId+"/artifacts")return Response.json({data:[],page:{next:null}});
   throw Error("Unexpected synthetic provider request");
  }));
  return seen;
 };
 const failedAction={name:"build",num:0,phase:"completed",type:"run",outcome:"failed"};
 const successfulAction={name:"setup",num:0,phase:"completed",type:"run",outcome:"success"};
 it("does not mistake one populated execution and one explicitly empty execution for complete evidence",async()=>{
  const seen=getFixture([[successfulAction],[]]);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any,item=report.workflows[0].failed_jobs[0];
  expect(item).toMatchObject({job_detail_status:"available",failed_step_logs_status:"unavailable",failed_steps:[],failed_step_logs:[],test_summary:{total:1}});
  expect(item.job.stepsInventoryIncomplete).toBe(true);
  expect(report.diagnostics_summary).toMatchObject({report_data_incomplete:true,incomplete:true});
  expect(seen.some(p=>/\/(?:stdout|stderr)$/.test(p))).toBe(false);
 });
 it.each([
  {steps:[[failedAction],[]],parallelism:undefined},
  {steps:[[failedAction]],parallelism:2},
  {steps:[{index:0,steps:[failedAction]},{index:3,steps:[successfulAction]}],parallelism:2}
 ])("keeps the actual failed streams but not complete coverage for observed execution gaps: %j",async({steps,parallelism})=>{
  const seen=getFixture(steps,"failed",parallelism);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any,item=report.workflows[0].failed_jobs[0];
  expect(item.failed_step_logs_status).toBe("partial");expect(item.job.stepsInventoryIncomplete).toBe(true);
  expect(item.failed_step_logs).toMatchObject([{step_num:0,execution:0,stdout_status:"available",stderr_status:"available"}]);
  expect(item.test_summary).toMatchObject({total:1,passed:1});
  expect(report.diagnostics_summary).toMatchObject({report_data_incomplete:true,incomplete:true});
  expect(seen.filter(p=>/\/(?:stdout|stderr)$/.test(p))).toHaveLength(2);
 });
 it.each([0,-1,1.5,"1",{},true])("preserves observed failed logs without certifying a malformed declared parallelism: %j",async(parallelism)=>{
  const seen=getFixture([[failedAction]],"failed",parallelism);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any,item=report.workflows[0].failed_jobs[0];
  expect(item).toMatchObject({job:{stepsInventoryIncomplete:true},failed_step_logs_status:"partial",failed_step_logs:[{step_num:0,execution:0}]});
  expect(report.diagnostics_summary).toMatchObject({report_data_incomplete:true,incomplete:true});
  expect(seen.filter(p=>/\/(?:stdout|stderr)$/.test(p))).toHaveLength(2);
 });
 it.each([0,"1",-1,1.5])("withholds the full-run report when declared parallelism is malformed: %j",async(parallelism)=>{
  const seen=getFixture([[failedAction]],"failed",parallelism);
  const reserve=vi.fn(async()=>{}),release=vi.fn(async()=>{}),admission=vi.fn(async(signal:AbortSignal)=>({signal,reserve,release,check:async()=>true}));
  const request=new Request("https://bridge.example/api/v1/runs/"+runId+"/report-export?project_id=fixture&connection_id=fixture-circleci");
  const response=await fullRunExport(request,{...scope,logExportAdmission:admission});
  expect(response.status).toBe(502);expect(response.headers.get("x-znect-report-sha256")).toBeNull();
  expect(reserve).not.toHaveBeenCalled();expect(release).toHaveBeenCalledOnce();
  expect(seen.some(p=>/\/(?:stdout|stderr|tests|artifacts)$/.test(p))).toBe(false);
 });
 it("accepts a fully observed declared parallel inventory without marking it incomplete",async()=>{
  const seen=getFixture([[failedAction],[successfulAction]],"failed",2);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any,item=report.workflows[0].failed_jobs[0];
  expect(item.job.stepsInventoryIncomplete).toBeUndefined();expect(item.failed_step_logs_status).toBe("available");
  expect(report.diagnostics_summary).toMatchObject({report_data_incomplete:false,incomplete:false});
  expect(seen.filter(p=>/\/(?:stdout|stderr)$/.test(p))).toHaveLength(2);
 });
 it.each([
  {steps:[[failedAction],[]],parallelism:undefined},
  {steps:[[failedAction]],parallelism:2}
 ])("does not issue a complete full-run receipt for a contradictory step inventory: %j",async({steps,parallelism})=>{
  const seen=getFixture(steps,"failed",parallelism);
  const reserve=vi.fn(async()=>{}),release=vi.fn(async()=>{}),admission=vi.fn(async(signal:AbortSignal)=>({signal,reserve,release,check:async()=>true}));
  const request=new Request("https://bridge.example/api/v1/runs/"+runId+"/report-export?project_id=fixture&connection_id=fixture-circleci");
  const response=await fullRunExport(request,{...scope,logExportAdmission:admission});
  expect(response.status).toBe(502);expect(response.headers.get("x-znect-report-sha256")).toBeNull();
  expect(await response.text()).not.toContain("observed_collection_complete");
  expect(admission).toHaveBeenCalledOnce();expect(reserve).not.toHaveBeenCalled();expect(release).toHaveBeenCalledOnce();
  expect(seen).toContain("/api/v3/jobs/"+jobId);
  expect(seen.some(p=>/\/(?:stdout|stderr|tests|artifacts)$/.test(p))).toBe(false);
 });
 it("marks corrupted test bytes unavailable instead of reporting manufactured successful records",async()=>{
  const bytes=Uint8Array.from([...new TextEncoder().encode('{"name":"case-'),0xFF,...new TextEncoder().encode('","result":"success"}\n')]);
  const seen=getFixture([[failedAction]],"failed",1,bytes);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any,item=report.workflows[0].failed_jobs[0];
  expect(item).toMatchObject({test_results_status:"unavailable",test_summary:{status:"unavailable",total:0,incomplete:true},failed_step_logs_status:"available"});
  expect(report.diagnostics_summary).toMatchObject({report_data_incomplete:true,incomplete:true});
  expect(seen).toContain("/api/v3/jobs/"+jobId+"/tests");
 });
 it("does not claim complete diagnostics for contradictory repeated result members",async()=>{
  const bytes=new TextEncoder().encode('{"name":"independent","result":"failure"}\n{"name":"ambiguous","result":"failure","resu\\u006ct":"success"}\n');
  getFixture([[failedAction]],"failed",1,bytes);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any,item=report.workflows[0].failed_jobs[0];
  expect(item.test_summary).toMatchObject({status:"partial",total:1,failed:1,passed:0,malformed_jsonl_records:1,incomplete:true});
  expect(report.diagnostics_summary).toMatchObject({report_data_incomplete:true,incomplete:true});
 });
 it("refuses a complete native full-export receipt for ambiguous structured test records",async()=>{
  const bytes=new TextEncoder().encode('{"name":"ambiguous","result":"failure","result":"success"}\n');
  const seen=getFixture([[failedAction]],"failed",1,bytes);
  const reserve=vi.fn(async()=>{}),release=vi.fn(async()=>{}),admission=vi.fn(async(signal:AbortSignal)=>({signal,reserve,release,check:async()=>true}));
  const request=new Request("https://bridge.example/api/v1/runs/"+runId+"/report-export?project_id=fixture&connection_id=fixture-circleci");
  const response=await fullRunExport(request,{...scope,logExportAdmission:admission});
  expect(response.status).toBe(502);expect(response.headers.get("x-znect-report-sha256")).toBeNull();
  expect(await response.text()).not.toContain("observed_collection_complete");
  expect(reserve).not.toHaveBeenCalled();expect(release).toHaveBeenCalledOnce();
  expect(seen).toContain("/api/v3/jobs/"+jobId+"/tests");
  expect(seen).not.toContain("/api/v3/jobs/"+jobId+"/artifacts");
 });
 it("does not issue a strict report from contradictory provider run metadata",async()=>{
  const runBody=JSON.stringify({data:{id:runId,references:{project:{id:providerProject}},attributes:{phase:"ended",current_outcome:"failed"}}})
    .replace('"current_outcome":"failed"','"current_outcome":"succeeded","current_ou\\u0074come":"failed"');
  const seen=getFixture([[failedAction]],"failed",1,undefined,runBody);
  const reserve=vi.fn(async()=>{}),release=vi.fn(async()=>{}),admission=vi.fn(async(signal:AbortSignal)=>({signal,reserve,release,check:async()=>true}));
  const request=new Request("https://bridge.example/api/v1/runs/"+runId+"/report-export?project_id=fixture&connection_id=fixture-circleci");
  const response=await fullRunExport(request,{...scope,logExportAdmission:admission});
  expect(response.status).toBe(502);
  expect(response.headers.get("x-znect-report-sha256")).toBeNull();
  expect(await response.text()).not.toContain("observed_collection_complete");
  expect(reserve).not.toHaveBeenCalled();expect(release).toHaveBeenCalledOnce();
  expect(seen).toContain("/api/v3/runs/"+runId);
  expect(seen.some(p=>/\/(?:jobs|workflows)(?:\/|$)/.test(p))).toBe(false);
 });
 it("does not manufacture retry identities from distinct provider test names",async()=>{
  const bytes=new TextEncoder().encode('{"name":"case","result":"failure"}\n{"name":"case ","result":"success"}\n');
  getFixture([[failedAction]],"failed",1,bytes);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any,item=report.workflows[0].failed_jobs[0];
  expect(item.test_summary).toMatchObject({total:2,failed:1,passed:1,duplicate_identities_retained:0,incomplete:false});
  expect(report.diagnostics_summary).toMatchObject({report_data_incomplete:false,incomplete:false});
 });
 it("exports only actual normalized visible log text, not C1 terminal command payload",async()=>{
  const text="\u009d2;warning: title not a log\u009c\u009b31mactual error\u009b0m\n";
  getFixture([[failedAction]],"failed",1,undefined,undefined,text);
  const reserve=vi.fn(async()=>{}),release=vi.fn(async()=>{}),admission=vi.fn(async(signal:AbortSignal)=>({signal,reserve,release,check:async()=>true}));
  const request=new Request("https://bridge.example/api/v1/runs/"+runId+"/report-export?project_id=fixture&connection_id=fixture-circleci");
  const response=await fullRunExport(request,{...scope,logExportAdmission:admission});
  expect(response.status).toBe(200);
  const report=await response.json() as any;
  expect(report.status).toBe("observed_collection_complete");
  expect(report.jobs[0].actions[0].streams[0]).toMatchObject({stream:"stdout",text:"actual error\n",observed_utf16_units:13});
  expect(JSON.stringify(report)).not.toContain("title not a log");
 });
 it("does not offer false causes from terminal title metadata in the default diagnostic analysis",async()=>{
  const text="\u009d2;permission denied\nERESOLVE\u009c\n\u009b31merror TS2322: actual\u009b0m\n";
  getFixture([[failedAction]],"failed",1,undefined,undefined,text);
  const response=await handleReadOnlyRequest(new Request(endpoint+"&analysis=rules-v1"),scope);
  expect(response.status).toBe(200);const report=await response.json() as any;
  expect(report.intelligent_diagnostics).toMatchObject({coverage:{incomplete:false,lines_inspected:3},causal_hypotheses:[]});
  expect(report.intelligent_diagnostics.findings.map((f:any)=>[f.category,f.signature,f.evidence[0].line_start])).toEqual([["compilation","ts2322",3]]);
 });
 it("rejects invalid decoded test identity in both ordinary diagnostics and exact run export",async()=>{
  const bytes=new TextEncoder().encode('{"name":"\\ud800","result":"success"}\n');
  getFixture([[failedAction]],"failed",1,bytes);
  const diagnostic=await handleReadOnlyRequest(new Request(endpoint),scope);expect(diagnostic.status).toBe(200);
  const d=await diagnostic.json() as any;
  expect(d.workflows[0].failed_jobs[0].test_summary).toMatchObject({status:"unavailable",total:0,malformed_jsonl_records:1,incomplete:true});
  expect(d.diagnostics_summary).toMatchObject({report_data_incomplete:true,incomplete:true});
  getFixture([[failedAction]],"failed",1,bytes);
  const reserve=vi.fn(async()=>{}),release=vi.fn(async()=>{}),admission=vi.fn(async(signal:AbortSignal)=>({signal,reserve,release,check:async()=>true}));
  const request=new Request("https://bridge.example/api/v1/runs/"+runId+"/report-export?project_id=fixture&connection_id=fixture-circleci");
  const response=await fullRunExport(request,{...scope,logExportAdmission:admission});
  expect(response.status).toBe(502);expect(response.headers.get("x-znect-report-sha256")).toBeNull();
  expect(reserve).not.toHaveBeenCalled();expect(release).toHaveBeenCalledOnce();
 });
 it("distinguishes known absence of failed actions from incomplete step evidence",()=>{
  expect(failedStepLogsStatus({failedActionsCount:0,logsCount:0,successfulLogsCount:0,incomplete:true})).toBe("unavailable");
  expect(failedStepLogsStatus({failedActionsCount:0,logsCount:0,successfulLogsCount:0,incomplete:false})).toBe("not_applicable");
 });
 it.each([{steps:undefined},{steps:[]},{steps:[[]]}])("marks absent/empty step inventory incomplete while preserving tests and artifacts: %j",async ({steps})=>{
  const seen=getFixture(steps);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);if(response.status!==200)throw Error("status="+response.status+" body="+await response.clone().text()+" seen="+seen.join(","));
  const report=await response.json() as any;
  expect(report.workflows[0].failed_jobs[0]).toMatchObject({
   job_detail_status:"available",failed_step_logs_status:"unavailable",failed_steps:[],failed_step_logs:[],
   test_summary:{status:"available",total:1,passed:1},report_artifacts_status:"none_found"
  });
  expect(report.diagnostics_summary).toMatchObject({failed_jobs_inspected:1,report_data_incomplete:true,incomplete:true});
  expect(seen.some(p=>/\/(?:stdout|stderr)$/.test(p))).toBe(false);
 });
 it("does not label a genuinely observed step inventory with no significant failed action as unavailable",async()=>{
  const seen=getFixture([[{name:"cleanup",num:0,phase:"completed",type:"run",outcome:"failed",is_insignificant:true}]]);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);if(response.status!==200)throw Error("status="+response.status+" body="+await response.clone().text()+" seen="+seen.join(","));
  const report=await response.json() as any;
  expect(report.workflows[0].failed_jobs[0]).toMatchObject({failed_step_logs_status:"not_applicable",failed_steps:[],test_summary:{total:1}});
  expect(report.diagnostics_summary).toMatchObject({report_data_incomplete:false,incomplete:false});
  expect(seen.some(p=>/\/(?:stdout|stderr)$/.test(p))).toBe(false);
 });
 it.each(["success","running","cancelled","not_run"])("does not attribute failure evidence to a later explicitly changed outcome: %s",async(status)=>{
  const seen=getFixture([[{name:"build",num:0,phase:"completed",type:"run",outcome:"failed"}]],status);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any,item=report.workflows[0].failed_jobs[0];
  expect(item).toMatchObject({job:{id:jobId,status:"failed"},diagnostics_status:"unavailable",job_detail_status:"job_outcome_changed"});
  expect(item).not.toHaveProperty("failed_steps");expect(item).not.toHaveProperty("failed_step_logs");expect(item).not.toHaveProperty("test_summary");
  expect(report.diagnostics_summary).toMatchObject({failed_jobs_inspected:0,report_data_incomplete:true,incomplete:true});
  expect(seen).toContain("/api/v3/jobs/"+jobId);
  expect(seen.some(p=>/\/(?:stdout|stderr|tests|artifacts)$/.test(p))).toBe(false);
 });
 it("keeps explicitly observed steps and tests when the later outcome is unverified, but marks the report incomplete",async()=>{
  const seen=getFixture([[{name:"build",num:0,phase:"completed",type:"run",outcome:"failed"}]],null);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any,item=report.workflows[0].failed_jobs[0];
  expect(item).toMatchObject({job:{status:"completed"},job_detail_status:"available",job_status_relation:"unverified",failed_step_logs_status:"available",test_summary:{total:1}});
  expect(report.diagnostics_summary).toMatchObject({failed_jobs_inspected:1,report_data_incomplete:true,incomplete:true});
  expect(seen.filter(p=>/\/(?:stdout|stderr)$/.test(p))).toHaveLength(2);
 });
 it("accepts equivalent later failure alias without adding an incompleteness reason",async()=>{
  const seen=getFixture([[{name:"build",num:0,phase:"completed",type:"run",outcome:"failed"}]],"failure");
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any,item=report.workflows[0].failed_jobs[0];
  expect(item).toMatchObject({job:{status:"failure"},job_detail_status:"available",failed_step_logs_status:"available"});
  expect(item).not.toHaveProperty("job_status_relation");
  expect(report.diagnostics_summary).toMatchObject({report_data_incomplete:false,incomplete:false});
  expect(seen.filter(p=>/\/(?:stdout|stderr)$/.test(p))).toHaveLength(2);
 });
 it.each([
  {name:"missing outcome",num:0,phase:"completed",type:"run"},
  {name:"unknown outcome",num:0,phase:"completed",type:"run",outcome:"unknown"},
  {name:"unknown future outcome",num:0,phase:"completed",type:"run",outcome:"future-provider-outcome"}
 ])("does not claim absence of failed actions when a significant action is unclassified: %j",async(step)=>{
  const seen=getFixture([[step]]);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any,item=report.workflows[0].failed_jobs[0];
  expect(item.failed_step_logs_status).toBe("unavailable");
  expect(item).toMatchObject({failed_steps:[],failed_step_logs:[],unclassified_significant_actions_observed:1,test_summary:{total:1}});
  expect(report.diagnostics_summary).toMatchObject({unclassified_significant_actions_observed:1,incomplete:true,report_data_incomplete:true});
  expect(seen.some(p=>/\/(?:stdout|stderr)$/.test(p))).toBe(false);
 });
 it("keeps explicitly failed action evidence but marks other unclassified actions incomplete",async()=>{
  const seen=getFixture([[
   {name:"failed",num:0,phase:"completed",type:"run",outcome:"failed"},
   {name:"unknown",num:1,phase:"completed",type:"run"}
  ]]);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any,item=report.workflows[0].failed_jobs[0];
  expect(item.failed_step_logs_status).toBe("partial");
  expect(item.unclassified_significant_actions_observed).toBe(1);
  expect(item.failed_step_logs.map((entry:any)=>entry.step_num)).toEqual([0]);
  expect(report.diagnostics_summary).toMatchObject({incomplete:true,log_actions_inspected:1,unclassified_significant_actions_observed:1});
  expect(seen.filter(p=>/\/(?:stdout|stderr)$/.test(p))).toHaveLength(2);
 });
 it("ignores explicitly insignificant unknown actions and preserves known nonfailure coverage",async()=>{
  const seen=getFixture([[
   {name:"cleanup",num:0,phase:"completed",type:"run",is_insignificant:true},
   {name:"succeeded",num:1,phase:"completed",type:"run",outcome:"success"},
   {name:"skipped",num:2,phase:"completed",type:"run",outcome:"skipped"}
  ]]);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any,item=report.workflows[0].failed_jobs[0];
  expect(item).toMatchObject({failed_step_logs_status:"not_applicable",unclassified_significant_actions_observed:0});
  expect(report.diagnostics_summary).toMatchObject({incomplete:false,unclassified_significant_actions_observed:0});
  expect(seen.some(p=>/\/(?:stdout|stderr)$/.test(p))).toBe(false);
 });
 it("compact analysis cannot imply all significant failed-action evidence is observed from generic phases",async()=>{
  getFixture([[{name:"build",num:0,phase:"completed",type:"run"}]]);
  const response=await handleReadOnlyRequest(new Request(endpoint+"&analysis=rules-v1&report_format=compact-v1"),scope);
  expect(response.status).toBe(200);const report=await response.json() as any;
  expect(report.completeness.incomplete).toBe(true);
  expect(report.diagnostics_summary).toMatchObject({unclassified_significant_actions_observed:1,incomplete:true});
 });
 it("collects explicit failure aliases from outcome or phase while excluding insignificant actions",async()=>{
  const seen=getFixture([[
   {name:"failure outcome",num:0,phase:"completed",type:"run",outcome:"failure"},
   {name:"failure phase",num:1,phase:"failure",type:"run"},
   {name:"insignificant",num:2,phase:"completed",type:"run",outcome:"failure",is_insignificant:true}
  ]]);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any,item=report.workflows[0].failed_jobs[0];
  expect(item.failed_steps[0].actions.map((action:any)=>action.stepNumber)).toEqual([0,1]);
  expect(item.failed_step_logs.map((entry:any)=>entry.step_num)).toEqual([0,1]);
  expect(item.failed_step_logs_status).toBe("available");
  expect(report.diagnostics_summary).toMatchObject({log_actions_inspected:2,log_action_limit_reached:false,incomplete:false});
  expect(seen.filter(p=>/\/(?:stdout|stderr)$/.test(p))).toHaveLength(4);
 });
 it("keeps the existing three-action log cap for mixed failure aliases",async()=>{
  const seen=getFixture([Array.from({length:4},(_,num)=>({name:"step "+num,num,phase:"completed",type:"run",outcome:num%2?"failure":"failed"}))]);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any,item=report.workflows[0].failed_jobs[0];
  expect(item.failed_steps[0].actions.map((action:any)=>action.stepNumber)).toEqual([0,1,2,3]);
  expect(item.failed_step_logs.map((entry:any)=>entry.step_num)).toEqual([0,1,2]);
  expect(item.failed_step_logs_status).toBe("partial");
  expect(report.diagnostics_summary).toMatchObject({log_actions_inspected:3,log_action_limit_reached:true,incomplete:true});
  expect(seen.filter(p=>/\/(?:stdout|stderr)$/.test(p))).toHaveLength(6);
 });
});

describe("consistent successful-job test observations",()=>{
 afterEach(()=>vi.unstubAllGlobals());
 const providerProject="123e4567-e89b-42d3-a456-426614174000",runId="123e4567-e89b-42d3-a456-426614174001",workflowId="123e4567-e89b-42d3-a456-426614174002",jobId="123e4567-e89b-42d3-a456-426614174003",workflow2="123e4567-e89b-42d3-a456-426614174004";
 const scope={CIRCLECI_TOKEN:"fixture-provider-token",ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:"fixture",name:"Fixture",repositories:[{fullName:"example/fixture"}],components:[],connections:[{id:"fixture-circleci",provider:"circleci",projectSlug:"gh/example/fixture"}]}]})};
 const endpoint="https://bridge.example/api/v1/diagnostics/"+runId+"?project_id=fixture&connection_id=fixture-circleci";
 function fixture(detailStatus:string|undefined,duplicate=false){
  const run={id:runId,references:{project:{id:providerProject}},attributes:{phase:"ended",current_outcome:"succeeded"}};
  const workflows=[workflowId,...(duplicate?[workflow2]:[])].map((id,index)=>({id,references:{run:{id:runId}},attributes:{name:"build-"+index}}));
  const job=(wf:string,status:string|undefined)=>({id:jobId,references:{project:{id:providerProject},workflow:{id:wf}},attributes:{name:"build",...(status===undefined?{}:{outcome:status})}});
  const seen:string[]=[];
  vi.stubGlobal("fetch",vi.fn(async(input:RequestInfo|URL)=>{
   const u=new URL(String(input)),p=u.pathname;seen.push(p);
   if(p==="/api/v3/projects")return Response.json({data:[{id:providerProject,attributes:{slug:"gh/example/fixture"}}]});
   if(p==="/api/v3/runs")return Response.json({data:[run],page:{next:null}});
   if(p==="/api/v3/runs/"+runId)return Response.json({data:run});
   if(p==="/api/v3/workflows")return Response.json({data:workflows,page:{next:null}});
   if(p==="/api/v3/jobs")return Response.json({data:[job(u.searchParams.get("filter[workflow_id]")!,"success")],page:{next:null}});
   if(p==="/api/v3/jobs/"+jobId)return Response.json({data:job(workflowId,detailStatus)});
   if(p==="/api/v3/jobs/"+jobId+"/tests")return new Response('{"name":"synthetic-observation","result":"success"}\n');
   throw Error("Unexpected synthetic provider request");
  }));
  return seen;
 }
 it.each(["failed","running",undefined])("omits a changed or unverified successful job outcome from internal sampled evidence: %s",async(status)=>{
  const seen=fixture(status);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope,undefined,undefined,false,true);
  expect(response.status).toBe(200);const report=await response.json() as any;
  expect(report.successful_test_observations).toMatchObject({reads_attempted:1,records:[],inventory_incomplete:true});
  expect(seen).not.toContain("/api/v3/jobs/"+jobId+"/tests");
 });
 it.each(["success","succeeded","passed"])("accepts equivalent positive listed/detail outcomes: %s",async(status)=>{
  const seen=fixture(status);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope,undefined,undefined,false,true);
  expect(response.status).toBe(200);const report=await response.json() as any;
  expect(report.successful_test_observations).toMatchObject({reads_attempted:1,records:[{workflow_id:workflowId,job_id:jobId,counts:{total:1,passed:1}}],inventory_incomplete:false});
  expect(seen.filter(p=>p.endsWith("/tests"))).toHaveLength(1);
 });
 it("marks changed detail outcome incomplete in comparison metrics without reading tests",async()=>{
  const seen=fixture("failed");
  const response=await handleReadOnlyRequest(new Request(endpoint+"&analysis=rules-v1"),scope,undefined,undefined,true);
  expect(response.status).toBe(200);const report=await response.json() as any;
  expect(report.comparison_metrics).toMatchObject({inventory_incomplete:true,jobs:[{job_id:jobId,tests:null}]});
  expect(seen).not.toContain("/api/v3/jobs/"+jobId+"/tests");
 });
 it("does not sample an inconsistent cross-workflow duplicate inventory in comparison metrics",async()=>{
  const seen=fixture("success",true);
  const response=await handleReadOnlyRequest(new Request(endpoint+"&analysis=rules-v1"),scope,undefined,undefined,true);
  expect(response.status).toBe(200);const report=await response.json() as any;
  expect(report.comparison_metrics).toMatchObject({inventory_incomplete:true,jobs:[{job_id:jobId,tests:null},{job_id:jobId,tests:null}]});
  expect(seen).not.toContain("/api/v3/jobs/"+jobId+"/tests");
 });
});

describe("explicit nonterminal job inventory at the report boundary",()=>{
 afterEach(()=>vi.unstubAllGlobals());
 const providerProject="123e4567-e89b-42d3-a456-426614174000",runId="123e4567-e89b-42d3-a456-426614174001",workflowId="123e4567-e89b-42d3-a456-426614174002",jobId="123e4567-e89b-42d3-a456-426614174003";
 const scope={CIRCLECI_TOKEN:"fixture-provider-token",ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:"fixture",name:"Fixture",repositories:[{fullName:"example/fixture"}],components:[],connections:[{id:"fixture-circleci",provider:"circleci",projectSlug:"gh/example/fixture"}]}]})};
 const endpoint="https://bridge.example/api/v1/runs/"+runId;
 const query="?project_id=fixture&connection_id=fixture-circleci";
 function fixture(statusDrift=false){
  const run={id:runId,references:{project:{id:providerProject}},attributes:{phase:"ended",current_outcome:"failed"}};
  const workflow={id:workflowId,references:{run:{id:runId}},attributes:{name:"build"}};
  const job={id:jobId,references:{project:{id:providerProject},workflow:{id:workflowId}},attributes:{name:"build",phase:"completed",outcome:"failed"}};
  const seen:string[]=[];
  vi.stubGlobal("fetch",vi.fn(async(input:RequestInfo|URL)=>{
   const p=new URL(String(input)).pathname;seen.push(p);
   if(p==="/api/v3/projects")return Response.json({data:[{id:providerProject,attributes:{slug:"gh/example/fixture"}}]});
   if(p==="/api/v3/runs")return Response.json({data:[run],page:{next:null}});
   if(p==="/api/v3/runs/"+runId)return Response.json({data:run});
   if(p==="/api/v3/workflows")return Response.json({data:[workflow],page:{next:null}});
   if(p==="/api/v3/jobs")return Response.json({data:[job],page:{next:statusDrift?null:"more-jobs"}});
   if(p==="/api/v3/jobs/"+jobId)return Response.json({data:{...job,attributes:{...job.attributes,...(statusDrift?{outcome:"success"}:{}),parallel_executions:[[{name:"build",num:0,phase:"completed",type:"run",outcome:"failed"}]]}}});
   if(p==="/api/v3/jobs/"+jobId+"/stdout")return new Response("synthetic failing build\n");
   if(p==="/api/v3/jobs/"+jobId+"/stderr")return new Response("");
   if(p==="/api/v3/jobs/"+jobId+"/tests")return new Response('{"name":"synthetic","result":"failure"}\n');
   if(p==="/api/v3/jobs/"+jobId+"/artifacts")return Response.json({data:[],page:{next:null}});
   throw Error("Unexpected synthetic provider request");
  }));
  return seen;
 }
 it("retains scoped run/workflow metadata but does not claim a complete job list",async()=>{
  const seen=fixture();
  const response=await handleReadOnlyRequest(new Request(endpoint+query),scope);
  expect(response.status).toBe(200);const report=await response.json() as any;
  expect(report.run.id).toBe(runId);
  expect(report.workflows[0]).toMatchObject({workflow:{id:workflowId},jobs_status:"unavailable",jobs_total:null,jobs_truncated:null,jobs:[]});
  expect(report.diagnostics_summary).toMatchObject({jobs_unavailable:true,incomplete:true});
  expect(seen.filter(p=>p==="/api/v3/jobs")).toHaveLength(1);
  expect(seen.some(p=>p.startsWith("/api/v3/jobs/"))).toBe(false);
 });
 it("does not commit a whole run report from a known incomplete job inventory",async()=>{
  const seen=fixture();
  const reserve=vi.fn(async()=>{}),release=vi.fn(async()=>{}),admission=vi.fn(async(signal:AbortSignal)=>({signal,reserve,release,check:async()=>true}));
  const response=await fullRunExport(new Request(endpoint+"/report-export"+query),{...scope,logExportAdmission:admission});
  expect(response.status).toBe(502);expect(response.headers.get("x-znect-report-sha256")).toBeNull();
  expect(await response.text()).not.toContain("observed_collection_complete");
  expect(admission).toHaveBeenCalledOnce();expect(reserve).not.toHaveBeenCalled();expect(release).toHaveBeenCalledOnce();
  expect(seen.filter(p=>p==="/api/v3/jobs")).toHaveLength(1);
  expect(seen.some(p=>p.startsWith("/api/v3/jobs/"))).toBe(false);
 });
 it("does not commit a whole run report from contradictory later job status",async()=>{
  const seen=fixture(true);
  const reserve=vi.fn(async()=>{}),release=vi.fn(async()=>{}),admission=vi.fn(async(signal:AbortSignal)=>({signal,reserve,release,check:async()=>true}));
  const response=await fullRunExport(new Request(endpoint+"/report-export"+query),{...scope,logExportAdmission:admission});
  expect(response.status).toBe(502);expect(response.headers.get("x-znect-report-sha256")).toBeNull();
  expect(await response.text()).not.toContain("observed_collection_complete");
  expect(admission).toHaveBeenCalledOnce();expect(reserve).not.toHaveBeenCalled();expect(release).toHaveBeenCalledOnce();
  expect(seen).toContain("/api/v3/jobs/"+jobId);
  expect(seen.some(p=>/\/(?:stdout|stderr|tests|artifacts)$/.test(p))).toBe(false);
 });
});

describe("unclassified job outcomes do not establish failed-job completeness",()=>{
 afterEach(()=>vi.unstubAllGlobals());
 const providerProject="123e4567-e89b-42d3-a456-426614174000",runId="123e4567-e89b-42d3-a456-426614174001",workflowId="123e4567-e89b-42d3-a456-426614174002",jobId="123e4567-e89b-42d3-a456-426614174003",otherJobId="123e4567-e89b-42d3-a456-426614174004";
 const scope={CIRCLECI_TOKEN:"fixture-provider-token",ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:"fixture",name:"Fixture",repositories:[{fullName:"example/fixture"}],components:[],connections:[{id:"fixture-circleci",provider:"circleci",projectSlug:"gh/example/fixture"}]}]})};
 const endpoint="https://bridge.example/api/v1/diagnostics/"+runId+"?project_id=fixture&connection_id=fixture-circleci";
 function fixture(otherOutcome:string|undefined,successRun=false){
  const run={id:runId,references:{project:{id:providerProject}},attributes:{phase:"ended",current_outcome:successRun?"succeeded":"failed"}};
  const job=(id:string,outcome:string|undefined)=>({id,references:{project:{id:providerProject},workflow:{id:workflowId}},attributes:{name:id===jobId?"build":"other",phase:"completed",...(outcome===undefined?{}:{outcome})}});
  const primary=job(jobId,successRun?"success":"failed"),other=job(otherJobId,otherOutcome),seen:string[]=[];
  vi.stubGlobal("fetch",vi.fn(async(input:RequestInfo|URL)=>{
   const p=new URL(String(input)).pathname;seen.push(p);
   if(p==="/api/v3/projects")return Response.json({data:[{id:providerProject,attributes:{slug:"gh/example/fixture"}}]});
   if(p==="/api/v3/runs")return Response.json({data:[run],page:{next:null}});
   if(p==="/api/v3/runs/"+runId)return Response.json({data:run});
   if(p==="/api/v3/workflows")return Response.json({data:[{id:workflowId,references:{run:{id:runId}},attributes:{name:"build"}}],page:{next:null}});
   if(p==="/api/v3/jobs")return Response.json({data:[primary,other],page:{next:null}});
   if(p==="/api/v3/jobs/"+jobId)return Response.json({data:{...primary,attributes:{...primary.attributes,parallel_executions:[[{name:"build",num:0,phase:"completed",type:"run",outcome:successRun?"success":"failed"}]]}}});
   if(p==="/api/v3/jobs/"+jobId+"/stdout")return new Response("synthetic failing action\n");
   if(p==="/api/v3/jobs/"+jobId+"/stderr")return new Response("");
   if(p==="/api/v3/jobs/"+jobId+"/tests")return new Response('{"name":"synthetic-observation","result":"success"}\n');
   if(p==="/api/v3/jobs/"+jobId+"/artifacts")return Response.json({data:[],page:{next:null}});
   throw Error("Unexpected synthetic provider request");
  }));
  return seen;
 }
 it.each([undefined,"unknown","future-provider-outcome"])("preserves observed failure but not a total from an unclassified list row: %s",async(status)=>{
  const seen=fixture(status);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any;
  expect(report.diagnostics_summary.incomplete).toBe(true);
  expect(report.diagnostics_summary).toMatchObject({report_data_incomplete:true,failed_jobs_inspected:1,unclassified_jobs_observed:1});
  expect(report.workflows[0]).toMatchObject({jobs_total:2,jobs_inspected:2,failed_jobs_total:null,failed_jobs_observed:1,unclassified_jobs_observed:1,failed_jobs:[{job:{id:jobId,status:"failed"}}]});
  expect(seen).not.toContain("/api/v3/jobs/"+otherJobId);
 });
 it.each(["success","skipped","not_run"])("retains complete failure totals for explicit known nonfailure: %s",async(status)=>{
  const seen=fixture(status);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const report=await response.json() as any;
  expect(report.diagnostics_summary).toMatchObject({incomplete:false,unclassified_jobs_observed:0});
  expect(report.workflows[0]).toMatchObject({failed_jobs_total:1,failed_jobs_observed:1,unclassified_jobs_observed:0});
  expect(seen).not.toContain("/api/v3/jobs/"+otherJobId);
 });
 it("marks the automatic successful-job sample inventory partial but retains independently verified counts",async()=>{
  const seen=fixture(undefined,true);
  const response=await handleReadOnlyRequest(new Request(endpoint),scope,undefined,undefined,false,true);
  expect(response.status).toBe(200);const report=await response.json() as any;
  expect(report.successful_test_observations).toMatchObject({reads_attempted:1,records:[{workflow_id:workflowId,job_id:jobId,counts:{total:1,passed:1}}],inventory_incomplete:true});
  expect(seen).not.toContain("/api/v3/jobs/"+otherJobId+"/tests");
 });
 it("makes compact diagnostic absence conservative when job outcome is unclassified",async()=>{
  fixture(undefined);
  const response=await handleReadOnlyRequest(new Request(endpoint+"&analysis=rules-v1&report_format=compact-v1"),scope);
  expect(response.status).toBe(200);const report=await response.json() as any;
  expect(report.completeness.incomplete).toBe(true);
  expect(report.diagnostics_summary).toMatchObject({unclassified_jobs_observed:1,incomplete:true});
 });
 it("comparison preserves observed jobs but cannot certify inventory coverage for unknown outcomes",async()=>{
  const seen=fixture(undefined);
  const response=await handleReadOnlyRequest(new Request(endpoint+"&analysis=rules-v1"),scope,undefined,undefined,true);
  expect(response.status).toBe(200);const report=await response.json() as any;
  expect(report.comparison_metrics.inventory_incomplete).toBe(true);
  expect(report.comparison_metrics.jobs).toMatchObject([{job_id:jobId,status:"failed"},{job_id:otherJobId,status:"completed",tests:null}]);
  expect(seen).not.toContain("/api/v3/jobs/"+otherJobId);
 });
});

{
const pid="123e4567-e89b-42d3-a456-426614174000",rid="123e4567-e89b-42d3-a456-426614174001",wid="123e4567-e89b-42d3-a456-426614174002",jid="123e4567-e89b-42d3-a456-426614174003";
const sha="a".repeat(40), now=Date.parse("2026-01-02T12:00:00Z");
const route={id:"fixture-route",project_id:"fixture",connection_id:"fixture-circleci",recipe_repository:"example/fixture",targets:["linux-test"],branch_prefixes:[],branches:["main"],mode:"strict"};
const policy={version:1,destination:{repository:"example/report-inbox",branch:"reports"},routes:[route]};
const request={version:1,request_id:"fixture-check-001",route_id:route.id,target:"linux-test",recipe_sha:sha,recipe_branch:"main",not_before:"2026-01-02T11:00:00.000Z",expires_at:"2026-01-02T13:00:00.000Z"};
const pin={id:rid,projectId:route.project_id,commitSha:sha,branch:"main",providerPhase:"ended",status:"failed"};
const scope={CIRCLECI_TOKEN:"synthetic-report-fixture",ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:route.project_id,name:"Fixture",repositories:[{fullName:"example/fixture"}],components:[],connections:[{id:route.connection_id,provider:"circleci",projectSlug:"gh/example/fixture"}]}]})};
const endpoint="https://bridge.example/api/v1/diagnostics/"+rid+"?project_id="+route.project_id+"&connection_id="+route.connection_id;
const encoder=new TextEncoder();
const xml=(failure:boolean)=>encoder.encode("\uFEFF<testsuite><testcase classname=\"Suite\" name=\"Test\tcase\">"+(failure?"<failure/>":"")+"</testcase></testsuite>");
const failed={name:"build",num:0,phase:"completed",type:"run",outcome:"failed"},passed={name:"setup",num:0,phase:"completed",type:"run",outcome:"success"};
const run={id:rid,references:{project:{id:pid},event:{attributes:{vcs:{branch:"main",revision:sha}}}},attributes:{phase:"ended",current_outcome:"failed",created_at:"2026-01-02T11:30:00Z"}};
const job={id:jid,references:{project:{id:pid},workflow:{id:wid}},attributes:{name:"build",phase:"completed",outcome:"failed"}};
type Scenario="complete"|"combined-partial"|"inventory-size-changed";
function fixture(kind:Scenario){
 const seen:string[]=[];
 const complete=kind==="complete",gap=kind==="combined-partial",mismatch=kind==="inventory-size-changed";
 const good=xml(!complete),bad=Uint8Array.from([...encoder.encode('<testsuite><testcase name="bad'),0xFF,...encoder.encode('"/></testsuite>')]);
 let artifactReads=0;
 const goodArtifact={id:"artifact-good",attributes:{path:"junit/good.xml",execution:0,url:"https://s3.amazonaws.com/fixture/good.xml",size:good.byteLength}};
 const badArtifact={id:"artifact-bad",attributes:{path:"junit/bad.xml",execution:0,url:"https://s3.amazonaws.com/fixture/bad.xml",size:bad.byteLength}};
 vi.stubGlobal("fetch",vi.fn(async(input:RequestInfo|URL)=>{
  const uri=new URL(String(input)),p=uri.pathname;seen.push(p);
  if(p==="/api/v3/projects")return Response.json({data:[{id:pid,attributes:{slug:"gh/example/fixture"}}]});
  if(p==="/api/v3/runs")return Response.json({data:[run],page:{next:null}});
  if(p==="/api/v3/runs/"+rid)return Response.json({data:run});
  if(p==="/api/v3/workflows")return Response.json({data:[{id:wid,references:{run:{id:rid}},attributes:{name:"build",outcome:"failed"}}],page:{next:null}});
  if(p==="/api/v3/jobs")return Response.json({data:[job],page:{next:null}});
  if(p==="/api/v3/jobs/"+jid)return Response.json({data:{...job,attributes:{...job.attributes,parallel_executions:gap?[[failed],[]]:[[failed],[passed]],parallelism:2}}});
  if(p==="/api/v3/jobs/"+jid+"/stdout")return new Response("ZNECT_DIAG_NODE_MISSING\n");
  if(p==="/api/v3/jobs/"+jid+"/stderr")return new Response("");
  if(p==="/api/v3/jobs/"+jid+"/tests")return new Response(JSON.stringify({name:"Test case",classname:"Suite",result:"success",...(gap?{status:"failure"}:{})})+"\n");
  if(p==="/api/v3/jobs/"+jid+"/artifacts"){
   artifactReads++;
   const updated=mismatch&&artifactReads===1?{...goodArtifact,attributes:{...goodArtifact.attributes,size:good.byteLength+1}}:goodArtifact;
   return Response.json({data:[...(gap?[badArtifact]:[]),updated],page:{next:null}});
  }
  if(p==="/fixture/good.xml")return new Response(good);
  if(p==="/fixture/bad.xml")return new Response(bad);
  throw Error("Unexpected synthetic request: "+p);
 }));
 return seen;
}
describe("combined exact read handler to configured compact report",()=>{
 afterEach(()=>vi.unstubAllGlobals());
 it.each(["complete","combined-partial","inventory-size-changed"] as const)("%s",async(kind)=>{
  const seen=fixture(kind),response=await handleReadOnlyRequest(new Request(endpoint),scope);expect(response.status).toBe(200);
  const diagnostic=await response.json() as any,item=diagnostic.workflows[0].failed_jobs[0];
  const ctx=parseRelayRequest(JSON.stringify(request),parseRelayPolicy(JSON.stringify(policy)),now);
  const report=buildConfiguredReport(ctx,pin,diagnostic),out=report.workflows[0].failed_jobs[0];
  expect(report.raw_logs_included).toBe(false);expect(out.error_codes).toEqual(["node_missing"]);
  expect(JSON.stringify(report)).not.toContain("ZNECT_DIAG_NODE_MISSING");
  expect(seen.filter(x=>/\/(?:stdout|stderr)$/.test(x))).toHaveLength(2);
  if(kind==="complete"){
   expect(diagnostic.diagnostics_summary.incomplete).toBe(false);
   expect(item.test_summary).toMatchObject({status:"available",total:1,passed:1,duplicate_reports_removed:1,incomplete:false});
   expect(item.report_artifacts_status).toBe("available");expect(out.logs_status).toBe("available");expect(report.diagnostics_status).toBe("available");
  }else if(kind==="combined-partial"){
   expect(item.job.stepsInventoryIncomplete).toBe(true);
   expect(item.test_summary).toMatchObject({status:"partial",total:1,passed:1,duplicate_reports_removed:1,incomplete:true});
   expect(item.report_artifacts_status).toBe("partial");expect(out.logs_status).toBe("partial");expect(report.diagnostics_status).toBe("partial");
  }else{
   expect(item.report_artifacts_status).toBe("unavailable");expect(item.test_summary.incomplete).toBe(true);expect(out.logs_status).toBe("available");expect(report.diagnostics_status).toBe("partial");
  }
 });
});
}
