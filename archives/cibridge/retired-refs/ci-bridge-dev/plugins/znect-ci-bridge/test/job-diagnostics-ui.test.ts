import { describe,it,expect } from "vitest";
import { runInNewContext } from "node:vm";
import { JOB_DIAGNOSTICS_HELPERS } from "../src/job-diagnostics-ui";
const helpers=runInNewContext(JOB_DIAGNOSTICS_HELPERS+"\n({jobDiagnosticPath,validateJobResponse,jobLogChoices,jobArtifactChoices,jobFailureSummary,jobLogChoiceLabel});",{URLSearchParams});
const id="123e4567-e89b-42d3-a456-426614174001";
describe("scoped job diagnostics UI",()=>{
 it("constructs fixed relative reads with validated step and execution",()=>{
  const path=helpers.jobDiagnosticPath(id,"forge","circle","logs",{step:2,execution:3,stream:"stderr"});
  const url=new URL(path,"https://bridge.example");
  expect(url.pathname).toBe("/api/v1/jobs/"+id+"/logs");
  expect(Object.fromEntries(url.searchParams)).toEqual({project_id:"forge",connection_id:"circle",step_num:"2",execution:"3",stream:"stderr",max_chars:"30000"});
  for(const invalid of [{step:-1,execution:0,stream:"stdout"},{step:1,execution:0,stream:"bad"}])expect(()=>helpers.jobDiagnosticPath(id,"forge","circle","logs",invalid)).toThrow();
  expect(()=>helpers.jobDiagnosticPath("https://evil.example","forge","circle","details")).toThrow();
 });
 it("filters duplicates and unsupported artifact paths; never uses provided URLs",()=>{
  const artifacts=helpers.jobArtifactChoices([{path:"reports/junit.xml",execution:1,url:"https://evil.example"},{path:"reports/junit.xml",execution:1},{path:"secrets.txt"},{path:"../file.log"},{path:"file.apk"}]);
  expect(artifacts).toEqual([{path:"reports/junit.xml",execution:1}]);
  expect(helpers.jobDiagnosticPath(id,"forge","circle","artifact",artifacts[0])).toContain("artifact_path=reports%2Fjunit.xml");
  expect(()=>helpers.jobDiagnosticPath(id,"forge","circle","artifact",{path:"../file.log"})).toThrow();
 });
 it("refuses responses from other scopes, steps or artifacts",()=>{
  const base={job_id:id,project_id:"forge",connection_id:"circle",read_only:true,data_trust:"untrusted_ci_output",step_num:1,execution:2,stream:"stdout"};
  const choice={step:1,execution:2,stream:"stdout"};
  expect(helpers.validateJobResponse(base,id,"forge","circle","logs",choice)).toEqual(base);
  for(const patch of [{connection_id:"foreign"},{job_id:"bad"},{execution:3},{stream:"stderr"}])expect(()=>helpers.validateJobResponse({...base,...patch},id,"forge","circle","logs",choice)).toThrow();
 });
 it("selects actual provider steps and parallel executions only",()=>{
  expect(helpers.jobLogChoices({steps:[{name:"test",execution:2,actions:[{stepNumber:1},{stepNumber:1},{stepNumber:-1}]},{name:"build",execution:3,actions:[{stepNumber:1}]}]})).toEqual([{label:"test",step:1,execution:2},{label:"build",step:1,execution:3}]);
 });
 it("uses each action name instead of repeating the execution name and prioritizes significant failures",()=>{
  const choices=helpers.jobLogChoices({steps:[{name:"Spin up environment",execution:0,actions:[
   {stepNumber:0,name:"Spin up environment",status:"success"},
   {stepNumber:99,name:"Checkout source",status:"failed",isInsignificant:true},
   {stepNumber:101,name:"Fetch authorized source",outcome:"failed"},
   {stepNumber:102,name:"Upload report",status:"success"}
  ]}]});
  expect(choices.map((item:any)=>item.label)).toEqual(["Fetch authorized source","Spin up environment","Checkout source","Upload report"]);
  expect(choices[0]).toEqual({step:101,execution:0,label:"Fetch authorized source",failed:true});
  expect(helpers.jobLogChoiceLabel(choices[0],()=> "Ошибка")).toBe("⚠ Ошибка: Fetch authorized source · 101 / 0");
  expect(helpers.jobLogChoiceLabel(choices[1])).toBe("Spin up environment · 0 / 0");
 });
 it("keeps a late failure within the visible step limit and does not infer a missing execution",()=>{
  const actions=Array.from({length:220},(_,stepNumber)=>({stepNumber,name:"Step "+stepNumber,status:stepNumber===219?"failed":"success"}));
  const choices=helpers.jobLogChoices({steps:[{name:"unverified",actions:[{stepNumber:1,name:"Not verified",status:"failed"}]},{execution:0,actions}]});
  expect(choices).toHaveLength(200);
  expect(choices[0]).toMatchObject({step:219,execution:0,failed:true});
  expect(choices.some((item:any)=>item.label==="Not verified")).toBe(false);
 });
 it("exposes only fixed job diagnostic error codes and allowlisted shape metadata",()=>{
  const keys=["index","execution","num","number","node_index","execution_index","parallel_execution_index","parallel_run_index","parallel_index","run_index","parallel_run","position","id","steps","actions","parallelism","job_parallelism"];
  const schema=keys.map(key=>key+"="+(key==="steps"?"array":"absent")).join(";");
  expect(helpers.jobFailureSummary({code:"job_execution_index",job_execution_schema:schema,error:"private provider payload"})).toEqual({code:"job_execution_index",job_execution_schema:schema});
  expect(helpers.jobFailureSummary({code:"job_execution_index",job_execution_schema:schema.replace("index=absent","index=secret-token")})).toEqual({code:"job_execution_index"});
  expect(helpers.jobFailureSummary({code:"arbitrary_provider_content"})).toBeNull();
 });

});
