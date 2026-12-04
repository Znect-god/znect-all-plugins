import {describe,it,expect} from "vitest";
import {GithubActionsMetadataReader,githubActionsRunId,parseGithubActionsRunId} from "../src/providers/github-actions.mjs";
const scope={projectId:"forge",connectionId:"github-ci"};
const config={...scope,repository:"Example/Forge",repositoryId:123,token:"github_pat_fixture_read_only"};
const run={id:100,run_attempt:2,workflow_id:5,repository:{id:123,full_name:"example/forge"},status:"completed",conclusion:"failure",head_sha:"a".repeat(40),head_branch:"main"};
const job={id:200,run_id:100,run_attempt:2,status:"completed",conclusion:"success",steps:[{number:1,name:"Test",status:"completed",conclusion:"success"}]};
const artifact={id:300,name:"reports",size_in_bytes:100,expired:false,workflow_run:{id:100,repository_id:123},archive_download_url:"https://private.invalid/?token=secret"};
function fixture(overrides:Record<string,unknown>={}){
 const calls:string[]=[];
 const fetcher:typeof fetch=async(input,init)=>{
  const u=new URL(String(input));calls.push(u.pathname+u.search);
  expect(u.origin).toBe("https://api.github.com");expect(init?.method).toBe("GET");expect(init?.redirect).toBe("manual");
  expect(new Headers(init?.headers).get("authorization")).toBe("Bearer "+config.token);
  const path=u.pathname.replace("/repos/Example/Forge","");
  const body=Object.hasOwn(overrides,path)?overrides[path]:path===""?{id:123,full_name:"Example/Forge"}:path==="/actions/runs"?{total_count:1,workflow_runs:[run]}:path==="/actions/runs/100/attempts/2"?run:path.endsWith("/jobs")?{total_count:1,jobs:[job]}:path.endsWith("/artifacts")?{total_count:1,artifacts:[artifact]}:null;
  return body instanceof Response?body:Response.json(body);
 };
 return {reader:new GithubActionsMetadataReader(config,{fetcher}),calls};
}
describe("GitHub Actions scoped metadata",()=>{
 it("binds exact repository and attempt, emits no provider URLs or secrets",async()=>{
  const {reader}=fixture();const id=githubActionsRunId(100,2);
  expect(parseGithubActionsRunId(id)).toEqual({runId:100,attempt:2});
  const runs=await reader.listRuns(scope);expect(runs.items[0]).toMatchObject({id,status:"failed",native:{repositoryId:123,attempt:2}});
  const jobs=await reader.listJobs(scope,id);expect(jobs.items[0]).toMatchObject({id:"gha-job:100:2:200",runId:id,nativeSteps:[{number:1,status:"success"}]});
  const result=await reader.listRunArtifacts(scope,id);expect(result.artifactScope).toBe("run_only_attempt_unverified");expect(result.items[0]).toMatchObject({attempt:null,jobId:null,downloadAvailable:false});
  expect(JSON.stringify(result)).not.toContain("private.invalid");expect(reader.capabilities().writeOperations).toBe(false);
 });
 it("rejects foreign scopes before network and wrong repository or attempts",async()=>{
  const {reader,calls}=fixture();await expect(reader.listRuns({...scope,projectId:"foreign"})).rejects.toThrow("scope_mismatch");expect(calls).toHaveLength(0);
  await expect(fixture({"":{id:456,full_name:"Example/Forge"}}).reader.listRuns(scope)).rejects.toThrow("repository_identity_mismatch");
  await expect(fixture({"/actions/runs/100/attempts/2":{...run,run_attempt:1}}).reader.getRun(scope,githubActionsRunId(100,2))).rejects.toThrow("invalid_provider_response");
  await expect(fixture({"/actions/runs/100/attempts/2/jobs":{total_count:1,jobs:[{...job,run_attempt:1}]}}).reader.listJobs(scope,githubActionsRunId(100,2))).rejects.toThrow("invalid_provider_response");
  await expect(fixture({"/actions/runs/100/artifacts":{total_count:1,artifacts:[{...artifact,workflow_run:{id:999,repository_id:123}}]}}).reader.listRunArtifacts(scope,githubActionsRunId(100,2))).rejects.toThrow("invalid_provider_response");
 });
 it("fails closed on malformed pages, duplicate IDs and unsafe native identifiers",async()=>{
  expect(()=>parseGithubActionsRunId("gha-run:9007199254740993:2")).toThrow();
  expect(()=>parseGithubActionsRunId("gha-run:100:02")).toThrow();
  await expect(fixture({"/actions/runs":{total_count:2,workflow_runs:[run]}}).reader.listRuns(scope)).rejects.toThrow();
  await expect(fixture({"/actions/runs":{total_count:2,workflow_runs:[run,run]}}).reader.listRuns(scope)).rejects.toThrow();
 });
 it("never follows metadata redirects and stops after throttling",async()=>{
  const redirect=fixture({"/actions/runs":new Response(null,{status:302,headers:{location:"https://evil.invalid"}})});
  await expect(redirect.reader.listRuns(scope)).rejects.toThrow("redirect_denied");
  expect(redirect.calls).toHaveLength(2);
  const throttle=fixture({"/actions/runs":new Response(null,{status:429,headers:{"retry-after":"20"}})});
  await expect(throttle.reader.listRuns(scope)).rejects.toMatchObject({code:"rate_limited",retryAfterSeconds:20});
  await expect(throttle.reader.listRuns(scope)).rejects.toThrow("rate_limited");expect(throttle.calls).toHaveLength(2);
 });
});
