import { afterEach, describe, expect, it, vi } from "vitest";
import { handleReadOnlyRequest } from "../src/read-api";
import { fullRunExport } from "../src/full-run-export";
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
 const getFixture=(steps:unknown,detailOutcome:string|null="failed")=>{
  const run={id:runId,references:{project:{id:providerProject}},attributes:{phase:"ended",current_outcome:"failed"}};
  const job={id:jobId,references:{project:{id:providerProject},workflow:{id:workflowId}},attributes:{name:"build",phase:"completed",outcome:"failed"}};
  const seen:string[]=[];
  // Synthetic provider responses at the established read-handler boundary.
  // This is not a hosted Worker routing, authentication or live CI test.
  vi.stubGlobal("fetch",vi.fn(async(input:RequestInfo|URL)=>{
   const p=new URL(String(input)).pathname;seen.push(p);
   if(p==="/api/v3/projects")return Response.json({data:[{id:providerProject,attributes:{slug:"gh/example/fixture"}}]});
   if(p==="/api/v3/runs")return Response.json({data:[run],page:{next:null}});
   if(p==="/api/v3/runs/"+runId)return Response.json({data:run});
   if(p==="/api/v3/workflows")return Response.json({data:[{id:workflowId,references:{run:{id:runId}},attributes:{name:"build"}}],page:{next:null}});
   if(p==="/api/v3/jobs")return Response.json({data:[job],page:{next:null}});
   if(p==="/api/v3/jobs/"+jobId)return Response.json({data:{...job,attributes:{...job.attributes,outcome:detailOutcome??undefined,...(steps===undefined?{}:{parallel_executions:steps})}}});
   if(p==="/api/v3/jobs/"+jobId+"/stdout")return new Response("synthetic failing action\n");
   if(p==="/api/v3/jobs/"+jobId+"/stderr")return new Response("");
   if(p==="/api/v3/jobs/"+jobId+"/tests")return new Response('{"name":"observed-test","result":"success"}\n');
   if(p==="/api/v3/jobs/"+jobId+"/artifacts")return Response.json({data:[],page:{next:null}});
   throw Error("Unexpected synthetic provider request");
  }));
  return seen;
 };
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
