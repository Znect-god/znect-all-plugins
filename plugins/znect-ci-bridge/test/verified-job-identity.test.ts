import {afterEach,describe,expect,it,vi} from "vitest";
import {handleReadOnlyRequest} from "../src/read-api";
import {CircleCiReadOnlyAdapter} from "../src/providers/circleci";
import {NetworkBudget} from "../src/network-budget";

const project="123e4567-e89b-42d3-a456-426614174000",run="123e4567-e89b-42d3-a456-426614174001",
 workflow="123e4567-e89b-42d3-a456-426614174002",job="123e4567-e89b-42d3-a456-426614174003",
 other="123e4567-e89b-42d3-a456-426614174099",sha="a".repeat(40);
const scope={projectId:"znect-forge",connectionId:"forge-circleci"};
const slug="gh/Znect-god/znect-forge",token="fixture-private-token";
const env={CIRCLECI_TOKEN:token,ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{
 id:scope.projectId,name:"Forge",repositories:[{fullName:"Znect-god/znect-forge"}],components:[],
 connections:[{id:scope.connectionId,provider:"circleci",projectSlug:slug}]}]})};
const params="identity_version=1&project_id=znect-forge&connection_id=forge-circleci&run_id="+run+"&workflow_id="+workflow;
const request=(q=params,op="",method="GET")=>new Request("https://internal.invalid/api/v1/jobs/"+job+op+"?"+q,{method});
function mock(mode="ok"){
 const resource={id:run,references:{project:{id:project},event:{attributes:{vcs:{branch:"main",revision:sha,commit:{subject:"Fixture command"}}}}},
  attributes:{phase:"started",created_at:"2026-12-14T12:00:00Z",number:999}};
 const f=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
  const u=new URL(String(input));
  expect(u.origin).toBe("https://circleci.com");
  expect(init?.method).toBe("GET");
  const p=u.pathname;
  if(p==="/api/v3/projects")return Response.json({data:[{id:project,attributes:{slug}}]});
  if(p==="/api/v3/runs")return Response.json({data:[resource],page:{next:null}});
  if(p==="/api/v3/runs/"+run)return Response.json({data:{...resource,references:{...resource.references,project:{id:mode==="foreign-run"?other:project}}}});
  if(p==="/api/v3/workflows/"+workflow)return Response.json({data:{id:workflow,references:{run:{id:mode==="foreign-workflow"?other:run}},attributes:{name:"vector-cpu-clock-once"}}});
  if(p==="/api/v3/jobs/"+job)return Response.json({data:{id:job,references:{project:{id:mode==="foreign-job"?other:project},workflow:{id:mode==="wrong-job-workflow"?other:workflow}},
    attributes:{name:mode==="secret"?token:"vector-cpu-clock",phase:"started",number:999}}});
  if(p==="/api/v2/jobs/"+job){
   if(mode==="rate")return new Response("",{status:429,headers:{"retry-after":"19"}});
   if(mode==="redirect")return new Response("",{status:302,headers:{location:"https://other.invalid"}});
   return Response.json({id:mode==="v2-id"?other:job,project_id:mode==="v2-project"?other:project,
     job_number:mode==="string-number"?"42":mode==="zero-number"?0:mode==="unsafe-number"?Number.MAX_SAFE_INTEGER+1:42});
  }
  if(p==="/api/v2/project/"+slug+"/job/42")return Response.json({number:mode==="detail-number"?43:42,
   project:{slug:mode==="detail-project"?"gh/Znect-god/other":slug},latest_workflow:{id:mode==="detail-workflow"?other:workflow}});
  throw Error("Unexpected request");
 });
 vi.stubGlobal("fetch",f);return f;
}
afterEach(()=>vi.unstubAllGlobals());
describe("verified opt-in job identity",()=>{
 it("binds project/run/workflow/job UUID and independently corroborates number, never uses pipeline or unverified alias",async()=>{
  const f=mock(),r=await handleReadOnlyRequest(request(),env),v=await r.json() as any;
  expect(r.status).toBe(200);
  expect(v).toMatchObject({project_id:scope.projectId,connection_id:scope.connectionId,read_only:true,job_id:job,
    identity:{schema_version:1,provider:"circleci",pipeline_id:run,workflow_id:workflow,job_id:job,build_number:42,
      number_source:"v2_uuid_and_project_job",branch:"main",revision:sha,subject:"Fixture command",
      workflow_name:"vector-cpu-clock-once",job_name:"vector-cpu-clock",job_phase:"started",run_phase:"started"}});
  expect(v.identity.observed_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  expect(JSON.stringify(v)).not.toContain(token);
  expect(f.mock.calls.map(([url])=>new URL(String(url)).pathname)).toEqual([
   "/api/v3/projects","/api/v3/runs","/api/v3/runs/"+run,"/api/v3/workflows/"+workflow,
   "/api/v3/jobs/"+job,"/api/v2/jobs/"+job,"/api/v2/project/"+slug+"/job/42"]);
  expect(v.network_budget.requests_used).toBe(7);
 });
 it("does not change ordinary job detail reads",async()=>{
  const f=mock(),r=await handleReadOnlyRequest(request("project_id=znect-forge&connection_id=forge-circleci"),env);
  expect(r.status).toBe(200);
  const v=await r.json() as any;expect(v.job.id).toBe(job);expect(v.identity).toBeUndefined();
  expect(f).toHaveBeenCalledTimes(2);
 });
 it("rejects malformed or mixed query without any provider calls",async()=>{
  const f=mock();
  for(const q of [params+"&identity_version=1",params+"&run_id="+run,params+"&extra=x",params.replace("identity_version=1","identity_version=2"),
   params.replace("&connection_id=forge-circleci",""),params.replace(workflow,"bad")]){
   expect((await handleReadOnlyRequest(request(q),env)).status).toBe(400);
  }
  expect((await handleReadOnlyRequest(request(params,"/logs"),env)).status).toBe(400);
  expect((await handleReadOnlyRequest(request(params,"","POST"),env)).status).toBe(405);
  expect(f).not.toHaveBeenCalled();
 });
 it.each(["foreign-run","foreign-workflow","foreign-job","wrong-job-workflow","v2-id","v2-project","string-number","zero-number","unsafe-number","detail-number","detail-project","detail-workflow","redirect"])("refuses contradictory provider evidence: %s",async(mode)=>{
  const f=mock(mode),r=await handleReadOnlyRequest(request(),env);
  expect(r.status).toBeGreaterThanOrEqual(400);
  expect(await r.text()).not.toContain('"build_number"');
  expect(f.mock.calls.length).toBeLessThanOrEqual(7);
  if(["foreign-run","foreign-workflow","foreign-job","wrong-job-workflow"].includes(mode))
   expect(f.mock.calls.some(([url])=>new URL(String(url)).pathname.startsWith("/api/v2/"))).toBe(false);
 });
 it("preserves rate-limit signals and does not retry or use unverified fallback",async()=>{
  const f=mock("rate"),r=await handleReadOnlyRequest(request(),env);
  expect(r.status).toBe(429);expect(r.headers.get("retry-after")).toBe("19");
  expect(f).toHaveBeenCalledTimes(6);
 });
 it("fails closed on secret collision rather than redacting identity into a different value",async()=>{
  mock("secret");const r=await handleReadOnlyRequest(request(),env);
  expect(r.status).toBe(413);expect(await r.text()).not.toContain(token);
 });
 it("rejects foreign local scope before networking",async()=>{
  const f=mock(),a=new CircleCiReadOnlyAdapter(token,slug,scope.projectId,scope.connectionId,new NetworkBudget());
  await expect(a.getVerifiedJobIdentity({...scope,connectionId:"other"},run,workflow,job)).rejects.toThrow();
  expect(f).not.toHaveBeenCalled();
 });
});

describe("failed-step stream availability is independent of literal log contents",()=>{
 const placeholder="Unable to retrieve this output stream.";
 it.each([
  {mode:"literal",stdout:placeholder,stderr:placeholder,stdoutStatus:"available",stderrStatus:"available",aggregate:"available",incomplete:false},
  {mode:"one-unavailable",stdout:null,stderr:placeholder,stdoutStatus:"unavailable",stderrStatus:"available",aggregate:"partial",incomplete:true},
  {mode:"both-unavailable",stdout:null,stderr:null,stdoutStatus:"unavailable",stderrStatus:"unavailable",aggregate:"unavailable",incomplete:true},
  {mode:"clipped",stdout:"a".repeat(12001),stderr:"",stdoutStatus:"partial",stderrStatus:"available",aggregate:"partial",incomplete:true},
  {mode:"empty",stdout:"",stderr:"",stdoutStatus:"available",stderrStatus:"available",aggregate:"available",incomplete:false}
 ])("tracks actual source outcomes ($mode) without extra reads",async({stdout,stderr,stdoutStatus,stderrStatus,aggregate,incomplete})=>{
  const row={id:run,references:{project:{id:project}},attributes:{phase:"ended",current_outcome:"failed"}};
  const failedJob={id:job,references:{project:{id:project},workflow:{id:workflow}},attributes:{name:"build",outcome:"failed"}};
  const f=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const u=new URL(String(input)),p=u.pathname;
   expect(u.origin).toBe("https://circleci.com");
   expect(init?.method).toBe("GET");
   if(p==="/api/v3/projects")return Response.json({data:[{id:project,attributes:{slug}}]});
   if(p==="/api/v3/runs")return Response.json({data:[row],page:{next:null}});
   if(p==="/api/v3/runs/"+run)return Response.json({data:row});
   if(p==="/api/v3/workflows")return Response.json({data:[{id:workflow,references:{run:{id:run}},attributes:{name:"build",outcome:"failed"}}],page:{next:null}});
   if(p==="/api/v3/jobs")return Response.json({data:[failedJob]});
   if(p==="/api/v3/jobs/"+job)return Response.json({data:{...failedJob,attributes:{...failedJob.attributes,parallel_executions:[{steps:[{name:"Build APK",num:7,phase:"completed",type:"run",outcome:"failed",exit_code:1}]}]}}});
   if(p==="/api/v2/workflow/"+workflow+"/job")return Response.json({items:[{id:job,job_number:123,project_slug:slug}]});
   if(p==="/api/v2/project/"+slug+"/job/123")return Response.json({number:123,project:{slug},latest_workflow:{id:workflow},parallelism:1,parallel_runs:[{index:0}]});
   if(p==="/api/v3/jobs/"+job+"/stdout"||p==="/api/v3/jobs/"+job+"/stderr"){
    expect(u.searchParams.get("filter[step_num]")).toBe("7");
    expect(u.searchParams.get("filter[execution]")).toBe("0");
    const text=p.endsWith("/stdout")?stdout:stderr;
    return text===null?new Response("synthetic upstream unavailable",{status:503}):new Response(text);
   }
   if(p==="/api/v3/jobs/"+job+"/tests")return new Response('{"name":"synthetic test","result":"failure"}\n');
   if(p==="/api/v3/jobs/"+job+"/artifacts")return Response.json({data:[],page:{next:null}});
   throw Error("Unexpected provider request");
  });
  vi.stubGlobal("fetch",f);
  const r=await handleReadOnlyRequest(new Request("https://internal.invalid/api/v1/diagnostics/"+run+"?project_id="+scope.projectId+"&connection_id="+scope.connectionId),env);
  expect(r.status).toBe(200);
  const body=await r.json() as any, result=body.workflows[0].failed_jobs[0];
  expect(result.failed_step_logs_status).toBe(aggregate);
  expect(result.failed_step_logs).toHaveLength(1);
  const logs=result.failed_step_logs[0];
  expect(logs).toMatchObject({stdout_status:stdoutStatus,stderr_status:stderrStatus,stderr:stderr??placeholder});
  if(stdoutStatus==="partial")expect(logs.stdout).toMatch(/\[TRUNCATED: output budget reached\]$/);
  else expect(logs.stdout).toBe(stdout??placeholder);
  expect(body.diagnostics_summary.incomplete).toBe(incomplete);
  const paths=f.mock.calls.map(([url])=>new URL(String(url)).pathname);
  expect(paths.filter(p=>p.endsWith("/stdout"))).toHaveLength(1);
  expect(paths.filter(p=>p.endsWith("/stderr"))).toHaveLength(1);
  expect(JSON.stringify(body)).not.toContain("synthetic upstream unavailable");
 });
});
