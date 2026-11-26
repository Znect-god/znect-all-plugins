import { describe,it,expect } from "vitest";
import { runInNewContext } from "node:vm";
import { JOB_DIAGNOSTICS_HELPERS } from "../src/job-diagnostics-ui";
const helpers=runInNewContext(JOB_DIAGNOSTICS_HELPERS+"\n({jobDiagnosticPath,validateJobResponse,jobLogChoices,jobArtifactChoices,jobFailureSummary});",{URLSearchParams});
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
 it("exposes only fixed job diagnostic error codes and allowlisted shape metadata",()=>{
  const keys=["index","execution","num","number","node_index","execution_index","parallel_execution_index","parallel_run_index","parallel_index","run_index","parallel_run","position","id","steps","actions","parallelism","job_parallelism"];
  const schema=keys.map(key=>key+"="+(key==="steps"?"array":"absent")).join(";");
  expect(helpers.jobFailureSummary({code:"job_execution_index",job_execution_schema:schema,error:"private provider payload"})).toEqual({code:"job_execution_index",job_execution_schema:schema});
  expect(helpers.jobFailureSummary({code:"job_execution_index",job_execution_schema:schema.replace("index=absent","index=secret-token")})).toEqual({code:"job_execution_index"});
  expect(helpers.jobFailureSummary({code:"arbitrary_provider_content"})).toBeNull();
 });

});
