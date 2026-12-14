import {afterEach,describe,expect,it,vi} from "vitest";
import {observeVectorProvider} from "../scripts/vector-provider-observation";
const project="123e4567-e89b-42d3-a456-426614174000",run="123e4567-e89b-42d3-a456-426614174001",
 workflow="123e4567-e89b-42d3-a456-426614174002",job="123e4567-e89b-42d3-a456-426614174003",
 other="123e4567-e89b-42d3-a456-426614174099",sha="a".repeat(40);
const token="fixture-vector-provider-token",slug="gh/Znect-god/znect-build";
const utc=(n:number)=>new Date(n).toISOString().replace(/\.\d{3}Z$/,"Z");
const pin=()=>({recipe_sha:sha,request_id:"vector-cpu-clock-20261214-191500",
 not_before:utc(Date.now()-60000),expires_at:utc(Date.now()+600000),pipeline_id:run,workflow_id:workflow,job_id:job});
const env=()=>({CIRCLECI_TOKEN:token,ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{
 id:"znect-build",name:"Build",repositories:[{fullName:"Znect-god/znect-build"}],components:[],
 connections:[{id:"circleci-main",provider:"circleci",projectSlug:slug}]}]})});
function mock(mode="ok",p=pin()){
 const title="Znect Build approved request "+p.request_id;
 const resource={id:run,references:{project:{id:project},...(mode==="catalog-conflict"?{event:{attributes:{vcs:{branch:"other"}}}}:{})},
 attributes:{phase:"started",created_at:utc(Date.now()-60000),number:999}};
 const values:Record<string,unknown>={"pipeline.id":run,"pipeline.git.repo_owner":"Znect-god","pipeline.git.repo_name":"znect-build",
 "pipeline.git.branch":"main","pipeline.git.revision":sha,"pipeline.git.commit.subject":title,
 "pipeline.config.repository.name":"Znect-god/znect-build","pipeline.config.ref":"refs/heads/main",
 "pipeline.config.sha":sha,"pipeline.config.file_path":".circleci/config.yml","pipeline.event.name":"push",
 "pipeline.event.github.after":sha,"pipeline.event.github.ref":"refs/heads/main",
 "pipeline.event.github.repository.name":"znect-build","pipeline.event.github.repository.owner.login":"Znect-god"};
 const f=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
  const u=new URL(String(input)),path=u.pathname;
  expect(u.origin).toBe("https://circleci.com");expect(init?.method).toBe("GET");
  expect(init?.redirect).toBe("manual");
  const headers=new Headers(init?.headers);expect(path.startsWith("/api/v3")?headers.get("authorization"):headers.get("circle-token")).toBe(path.startsWith("/api/v3")?"Bearer "+token:token);
  if(path==="/api/v3/projects")return Response.json({data:[{id:project,attributes:{slug}}]});
  if(path==="/api/v3/runs")return Response.json({data:[resource],page:{next:null}});
  if(path==="/api/v3/runs/"+run)return Response.json({data:resource});
  if(path==="/api/v3/workflows/"+workflow)return Response.json({data:{id:workflow,references:{run:{id:mode==="foreign-workflow"?other:run}},attributes:{name:"vector-cpu-clock-once"}}});
  if(path==="/api/v3/jobs/"+job)return Response.json({data:{id:job,references:{project:{id:project},workflow:{id:workflow}},attributes:{name:"vector-cpu-clock",phase:mode==="terminal"?"ended":"started"}}});
  if(path==="/api/v2/jobs/"+job)return Response.json({id:job,project_id:project,job_number:42});
  if(path==="/api/v2/project/"+slug+"/job/42")return Response.json({number:42,project:{slug},latest_workflow:{id:workflow}});
  if(path==="/api/v2/pipeline/"+run){
   if(mode==="rate")return new Response("",{status:429,headers:{"retry-after":"19"}});
   if(mode==="redirect")return new Response("",{status:302,headers:{location:"https://other.invalid"}});
   return Response.json({id:mode==="wrong-pipeline"?other:run,project_slug:mode==="foreign-pipeline"?"gh/Znect-god/znect-pro":slug});
  }
  if(path==="/api/v2/pipeline/"+run+"/values"){
   if(mode==="oversize")return Response.json({padding:"x".repeat(70000)});
   if(mode==="wrong-checkout")values["pipeline.git.revision"]="b".repeat(40);
   if(mode==="wrong-trigger")values["pipeline.event.github.after"]="b".repeat(40);
   if(mode==="partial")delete values["pipeline.config.sha"];
   if(mode==="expiry")vi.setSystemTime(new Date(Date.parse(p.expires_at)));
   return Response.json(values);
  }
  throw Error("Unexpected request");
 });
 vi.stubGlobal("fetch",f);return f;
}
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
describe("engineering-only exact Vector provider observation",()=>{
 it("uses the registered scope, real existing adapter and two independent bounded reads",async()=>{
  const p=pin(),f=mock("ok",p),v=await observeVectorProvider(env(),p);
  expect(v).toMatchObject({project_id:"znect-build",connection_id:"circleci-main",pipeline_id:run,workflow_id:workflow,job_id:job,
    revision:sha,build_number:42,checkout_verified:true,config_verified:true,trigger_verified:true,claim_eligible:false});
  expect(v.network_budget.requests_used).toBe(9);expect(v.network_budget.limit_reached).toBe(false);expect(Object.isFrozen(v)).toBe(true);
  expect(JSON.stringify(v)).not.toContain(token);
  expect(f.mock.calls.map(([url])=>new URL(String(url)).pathname).slice(-2)).toEqual(["/api/v2/pipeline/"+run,"/api/v2/pipeline/"+run+"/values"]);
 });
 it("does not promote incomplete config evidence",async()=>{const p=pin();mock("partial",p);const v=await observeVectorProvider(env(),p);expect(v.config_verified).toBe(false);expect(v.claim_eligible).toBe(false);});
 it.each(["wrong-pipeline","foreign-pipeline","redirect","rate","terminal","foreign-workflow"])("stops without a values read on %s",async(mode)=>{
  const p=pin(),f=mock(mode,p);
  await expect(observeVectorProvider(env(),p)).rejects.toThrow();
  expect(f.mock.calls.some(([url])=>String(url).endsWith("/values"))).toBe(false);
 });
 it.each(["wrong-checkout","wrong-trigger","catalog-conflict","oversize"])("rejects %s without a receipt",async(mode)=>{
  const p=pin(),f=mock(mode,p);await expect(observeVectorProvider(env(),p)).rejects.toThrow();expect(f.mock.calls.length).toBeLessThanOrEqual(9);
 });
 it("retains typed upstream throttling",async()=>{const p=pin(),f=mock("rate",p);await expect(observeVectorProvider(env(),p)).rejects.toMatchObject({retryAfterSeconds:19});expect(f).toHaveBeenCalledTimes(8);});
 it("rejects expired or malformed independent pins before networking",async()=>{
  const p=pin(),f=mock("ok",p);await expect(observeVectorProvider(env(),{...p,expires_at:p.not_before})).rejects.toThrow();
  await expect(observeVectorProvider(env(),{...p,recipe_sha:"short"})).rejects.toThrow();
  await expect(observeVectorProvider(env(),{...p,extra:true} as any)).rejects.toThrow();expect(f).not.toHaveBeenCalled();
 });
 it("rejects absent authorized registry before networking",async()=>{
  const p=pin(),f=mock("ok",p);const e=env();e.ZNECT_PROJECT_REGISTRY=JSON.stringify({version:1,projects:[]});await expect(observeVectorProvider(e,p)).rejects.toThrow();expect(f).not.toHaveBeenCalled();
 });
 it("rechecks request expiry after provider values arrive",async()=>{
  vi.useFakeTimers();const p=pin(),f=mock("expiry",p);await expect(observeVectorProvider(env(),p)).rejects.toThrow(/window/);expect(f).toHaveBeenCalledTimes(9);
 });
});
