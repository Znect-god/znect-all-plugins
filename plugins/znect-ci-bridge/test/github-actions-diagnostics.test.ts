import {describe,it,expect,vi} from "vitest";
import {analyzeGithubCombinedExcerpts} from "../src/intelligent-diagnostics";
import {handleReadOnlyRequest} from "../src/read-api";
import {runInNewContext} from "node:vm";
import {GITHUB_ACTIONS_UI_SCRIPT} from "../src/github-actions-ui";
const browserDecoder=()=>{
 const idStart=GITHUB_ACTIONS_UI_SCRIPT.indexOf("const num="),idEnd=GITHUB_ACTIONS_UI_SCRIPT.indexOf("let token=",idStart);
 const start=GITHUB_ACTIONS_UI_SCRIPT.indexOf("function diagnosticView("),end=GITHUB_ACTIONS_UI_SCRIPT.indexOf("function analysisLine(",start);
 if(idStart<0||idEnd<=idStart||start<0||end<=start)throw Error("missing emitted browser decoder");
 return runInNewContext(GITHUB_ACTIONS_UI_SCRIPT.slice(idStart,idEnd)+GITHUB_ACTIONS_UI_SCRIPT.slice(start,end)+"\n({diagnosticView,comparisonView});",{scope});
};
const renderComparisonSummary=(view:any,baseline:string,selected:string)=>{
 const start=GITHUB_ACTIONS_UI_SCRIPT.indexOf("function analysisLine("),end=GITHUB_ACTIONS_UI_SCRIPT.indexOf("function currentReviewedReport(",start);
 if(start<0||end<=start)throw Error("missing emitted renderer");
 class Node{children:Node[]=[];textContent="";className="";hidden=false;append(node:Node){this.children.push(node);}replaceChildren(){this.children=[];}}
 const nodes:Record<string,Node>={},get=(id:string)=>nodes[id]??=new Node();
 const render=runInNewContext(GITHUB_ACTIONS_UI_SCRIPT.slice(start,end)+"\nshowAnalysis;",{document:{createElement:()=>new Node()},window:{},get,scope,TextEncoder,resultOf:()=>{},reviewedReport:null});
 render({fixture:"already decoded comparison"},view,"comparison",selected,baseline);
 return get("analysis-summary").children.map(node=>node.textContent);
};
const scope={project_id:"forge",connection_id:"github-ci"},token="github_pat_fixture_read_only",registry=JSON.stringify({version:1,projects:[{id:"forge",name:"Forge",repositories:[{fullName:"Example/Forge"}],connections:[{id:"github-ci",provider:"github-actions",repository:"Example/Forge",repositoryId:123}]}]});
const env={CIRCLECI_TOKEN:"",ZNECT_PROJECT_REGISTRY:registry,ZNECT_GITHUB_ACTIONS_ENABLED:"true",ZNECT_GITHUB_ACTIONS_CREDENTIALS:JSON.stringify({version:1,connections:[{projectId:"forge",connectionId:"github-ci",token}]})};
describe("GitHub combined-job diagnostics and comparison",()=>{
 it("uses common rule signatures without fictitious step, stream or raw text",()=>{
  const data=analyzeGithubCombinedExcerpts([{runId:"gha-run:100:2",jobId:"gha-job:100:2:200",stepNumber:null,stream:"combined",text:"ERESOLVE private-value\nAssertionError"}],true);
  expect(data.findings).toHaveLength(2);expect(data.findings[0].evidence[0]).toMatchObject({step_num:null,stream:"combined",run_id:"gha-run:100:2"});
  expect(data.root_cause_status).toBe("unconfirmed");expect(JSON.stringify(data)).not.toContain("private-value");
  expect(analyzeGithubCombinedExcerpts([{runId:"gha-run:100:2",jobId:"gha-job:100:1:200",stepNumber:null,stream:"combined",text:"ERESOLVE"}],false).findings).toEqual([]);
 });
 it("reads exact attempts, compares observed signatures and unique same-workflow jobs, denies cross scope and identical attempts",async()=>{
  const calls:string[]=[];
  vi.stubGlobal("fetch",async(raw:RequestInfo|URL,init?:RequestInit)=>{
   const u=new URL(String(raw));calls.push(u.pathname);
   const run=(a:number)=>({id:100,run_attempt:a,workflow_id:5,repository:{id:123,full_name:"Example/Forge"},status:"completed",conclusion:"failure",head_branch:"main"});
   const job=(a:number)=>({id:200+a,run_id:100,run_attempt:a,status:"completed",conclusion:"failure",name:"Build",started_at:"2026-01-01T00:00:00Z",completed_at:"2026-01-01T00:00:0"+a+"Z",steps:[]});
   if(u.hostname==="productionresultssa1.blob.core.windows.net"){expect(new Headers(init?.headers).get("authorization")).toBeNull();return new Response(u.pathname.endsWith("/1")?"ERESOLVE\npermission denied\n":"ERESOLVE\nAssertionError\n",{headers:{"content-type":"text/plain"}});}
   expect(new Headers(init?.headers).get("authorization")).toBe("Bearer "+token);
   const attempt=/\/attempts\/([12])(?:\/jobs)?$/.exec(u.pathname);
   if(attempt){const a=Number(attempt[1]);return Response.json(u.pathname.endsWith("/jobs")?{total_count:1,jobs:[job(a)]}:run(a));}
   const j=/\/jobs\/(201|202)(\/logs)?$/.exec(u.pathname);
   if(j){const a=Number(j[1])-200;return j[2]?new Response(null,{status:302,headers:{location:"https://productionresultssa1.blob.core.windows.net/log/"+a+"?sig=fixture"}}):Response.json(job(a));}
   return Response.json({id:123,full_name:"Example/Forge"});
  });
  const call=(path:string,query:Record<string,string>)=>handleReadOnlyRequest(new Request("https://bridge.example/api/v1/github-actions/"+path+"?"+new URLSearchParams(query)),env);
  try{
   expect((await call("comparison",{...scope,baseline_run_id:"gha-run:100:2",current_run_id:"gha-run:100:2"})).status).toBe(400);
   expect((await call("runs/gha-run:100:2/diagnostics",{...scope,project_id:"other"})).status).toBe(404);expect(calls).toEqual([]);
   const r=await call("runs/gha-run:100:2/diagnostics",scope);expect(r.status).toBe(200);const report=(await r.json()).result;
   expect(report).toMatchObject({run:{id:"gha-run:100:2"},step_logs_verified:false,incomplete:true,intelligent_diagnostics:{root_cause_status:"unconfirmed"}});
   expect(report.intelligent_diagnostics.findings).toHaveLength(2);
   const decoder=browserDecoder(),view=decoder.diagnosticView(report,"gha-run:100:2");
   expect(view).toMatchObject({observed:1,failed:1,inspected:1});
   expect(view.findings).toHaveLength(2);
   for(const finding of view.findings)expect(finding.coordinates[0]).toMatchObject({step_num:null,stream:"combined",run_id:"gha-run:100:2"});
   const bad=structuredClone(report);bad.intelligent_diagnostics.evidence[0].job_id="gha-job:100:1:201";
   expect(()=>decoder.diagnosticView(bad,"gha-run:100:2")).toThrow("Invalid GitHub response.");
   expect(()=>decoder.diagnosticView({...report,provider_full_log_verified:true},"gha-run:100:2")).toThrow("Invalid GitHub response.");

   const c=await call("comparison",{...scope,baseline_run_id:"gha-run:100:1",current_run_id:"gha-run:100:2"});expect(c.status).toBe(200);const comparison=(await c.json()).result;
   expect(comparison).toMatchObject({baseline_attempt:1,current_attempt:2,resolution_verified:false,incomplete:true,job_comparison:{execution_equivalence_verified:false,pairs:[{baseline_job_id:"gha-job:100:1:201",current_job_id:"gha-job:100:2:202",delta_duration_ms:1000,observed_test_records:null}]}});
   expect(comparison.findings.map((x:any)=>x.status).sort()).toEqual(["baseline_unknown","current_unknown","repeated"]);
   const paired=decoder.comparisonView(comparison,"gha-run:100:1","gha-run:100:2");
   expect(paired.pairs[0]).toMatchObject({job_name:"Build",delta_duration_ms:1000,observed_test_records:null});
   expect(paired.findings).toHaveLength(3);
   const falseResolution=structuredClone(comparison);falseResolution.findings[0].status="not_observed";
   expect(()=>decoder.comparisonView(falseResolution,"gha-run:100:1","gha-run:100:2")).toThrow("Invalid GitHub response.");
   const wrongAttempt=structuredClone(comparison);wrongAttempt.job_comparison.pairs[0].current_job_id="gha-job:100:1:201";
   expect(()=>decoder.comparisonView(wrongAttempt,"gha-run:100:1","gha-run:100:2")).toThrow("Invalid GitHub response.");
   expect(()=>decoder.comparisonView({...comparison,resolution_verified:true},"gha-run:100:1","gha-run:100:2")).toThrow("Invalid GitHub response.");

  }finally{vi.unstubAllGlobals();}
 });
});

describe("GitHub observed job matching requires a real unique pair",()=>{
 it.each([
  {mode:"empty",baseline:[],current:[],expected:0},
  {mode:"disjoint",baseline:["Build"],current:["Test"],expected:0},
  {mode:"ambiguous",baseline:["Build","Build"],current:["Build"],expected:0},
  {mode:"matched",baseline:["Build"],current:["Build"],expected:1}
 ])("labels matching only when actual observed pairs exist ($mode)",async({baseline,current,expected})=>{
  const calls:string[]=[];
  vi.stubGlobal("fetch",async(raw:RequestInfo|URL,init?:RequestInit)=>{
   const u=new URL(String(raw));calls.push(u.pathname);
   expect(u.origin).toBe("https://api.github.com");
   expect(new Headers(init?.headers).get("authorization")).toBe("Bearer "+token);
   const match=/\/attempts\/([12])(\/jobs)?$/.exec(u.pathname);
   if(match){
    const attempt=Number(match[1]);
    if(match[2]){
     const names=attempt===1?baseline:current;
     return Response.json({total_count:names.length,jobs:names.map((name,i)=>({id:200+attempt*10+i,run_id:100,run_attempt:attempt,status:"completed",conclusion:"success",name,started_at:"2026-01-01T00:00:00Z",completed_at:"2026-01-01T00:00:02Z",steps:[]}))});
    }
    return Response.json({id:100,run_attempt:attempt,workflow_id:5,repository:{id:123,full_name:"Example/Forge"},status:"completed",conclusion:"success",head_branch:"main"});
   }
   if(u.pathname==="/repos/example/forge"||u.pathname==="/repos/Example/Forge")return Response.json({id:123,full_name:"Example/Forge"});
   throw Error("Unexpected synthetic provider request");
  });
  const query={...scope,baseline_run_id:"gha-run:100:1",current_run_id:"gha-run:100:2"};
  try{
   const r=await handleReadOnlyRequest(new Request("https://bridge.example/api/v1/github-actions/comparison?"+new URLSearchParams(query)),env);
   expect(r.status).toBe(200);
   const report=(await r.json()).result;
   expect(report.job_comparison.pairs).toHaveLength(expected);
   expect(report.job_comparison.comparison_status).toBe(expected?"name_matched_observations":"insufficient_or_incompatible_inventory");
   const view=browserDecoder().comparisonView(report,query.baseline_run_id,query.current_run_id);
   expect(renderComparisonSummary(view,query.baseline_run_id,query.current_run_id).includes("No comparable job pairs were observed.")).toBe(expected===0);
   expect(report.job_comparison.incomplete).toBe(true);
   expect(report.resolution_verified).toBe(false);
   expect(calls).toHaveLength(6);
   expect(calls.some(p=>p.endsWith("/logs"))).toBe(false);
  }finally{vi.unstubAllGlobals();}
 });
});

it("does not report a duration or duration delta for malformed GitHub Actions observations",async()=>{
 vi.stubGlobal("fetch",async(raw:RequestInfo|URL)=>{
  const u=new URL(String(raw));expect(u.origin).toBe("https://api.github.com");
  const match=/\/attempts\/([12])(\/jobs)?$/.exec(u.pathname);
  if(match){
   const attempt=Number(match[1]);
   if(match[2])return Response.json({total_count:1,jobs:[{id:200+attempt,run_id:100,run_attempt:attempt,status:"completed",conclusion:"success",name:"Build",started_at:attempt===1?"2026-02-30T00:00:00Z":"2026-03-02T05:00:00+05:00",completed_at:"2026-03-02T00:00:05Z",steps:[]}]});
   return Response.json({id:100,run_attempt:attempt,workflow_id:5,repository:{id:123,full_name:"Example/Forge"},status:"completed",conclusion:"success",head_branch:"main"});
  }
  if(u.pathname==="/repos/example/forge"||u.pathname==="/repos/Example/Forge")return Response.json({id:123,full_name:"Example/Forge"});
  throw Error("Unexpected synthetic provider request");
 });
 try{
  const query={...scope,baseline_run_id:"gha-run:100:1",current_run_id:"gha-run:100:2"};
  const r=await handleReadOnlyRequest(new Request("https://bridge.example/api/v1/github-actions/comparison?"+new URLSearchParams(query)),env);
  expect(r.status).toBe(200);
  expect((await r.json()).result.job_comparison.pairs).toEqual([expect.objectContaining({baseline_duration_ms:null,current_duration_ms:5000,delta_duration_ms:null})]);
 }finally{vi.unstubAllGlobals();}
});
