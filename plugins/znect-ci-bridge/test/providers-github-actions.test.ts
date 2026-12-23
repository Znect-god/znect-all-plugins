import {describe,it,expect,vi} from "vitest";
import {GithubActionsMetadataReader,githubActionsRunId,parseGithubActionsRunId,parseGithubActionsJobId,allowedGithubActionsLogUrl} from "../src/providers/github-actions.mjs";
const scope={projectId:"forge",connectionId:"github-ci"};
const config={...scope,repository:"Example/Forge",repositoryId:123,token:"github_pat_fixture_read_only"};
const run={id:100,run_attempt:2,workflow_id:5,repository:{id:123,full_name:"example/forge"},status:"completed",conclusion:"failure",head_sha:"a".repeat(40),head_branch:"main"};
const job={id:200,run_id:100,run_attempt:2,status:"completed",conclusion:"success",steps:[{number:1,name:"Test",status:"completed",conclusion:"success"}]};
const artifact={id:300,name:"reports",size_in_bytes:100,expired:false,workflow_run:{id:100,repository_id:123},archive_download_url:"https://private.invalid/?token=secret"};
function fixture(overrides:Record<string,unknown>={}){
 const calls:string[]=[];
 const fetcher:typeof fetch=async(input,init)=>{
  const u=new URL(String(input));calls.push(u.pathname+u.search);
  expect(u.origin).toBe("https://api.github.com");expect(init?.method).toBe("GET");expect(init?.redirect).toBe("manual");expect(new Headers(init?.headers).get("cache-control")).toBe("no-store");expect(init?.credentials).toBe("omit");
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
 it.each([
  ["conflicting run outcome",'"conclusion":"failure"','"conclusion":"failure","conclusion":"success"'],
  ["escaped contradictory phase",'"status":"completed"','"status":"queued","stat\\u0075s":"completed"'],
  ["repeated identical outcome",'"conclusion":"failure"','"conclusion":"failure","conclusion":"failure"']
 ])("rejects ambiguous raw GitHub run evidence: %s",async(_name,from,to)=>{
  const raw=JSON.stringify(run).replace(from,to);expect(raw).not.toBe(JSON.stringify(run));
  const f=fixture({"/actions/runs/100/attempts/2":new Response(raw,{headers:{"content-type":"application/json"}})});
  await expect(f.reader.getRun(scope,githubActionsRunId(100,2))).rejects.toMatchObject({code:"invalid_provider_response"});
  expect(f.calls).toHaveLength(2);
 });
 it("rejects contradictory nested job-step result metadata without selecting one status",async()=>{
  const raw=JSON.stringify({total_count:1,jobs:[job]}).replace('"number":1,"name":"Test","status":"completed","conclusion":"success"','"number":1,"name":"Test","status":"completed","conclusion":"failure","conclu\\u0073ion":"success"');
  const f=fixture({"/actions/runs/100/attempts/2/jobs":new Response(raw,{headers:{"content-type":"application/json"}})});
  await expect(f.reader.listJobs(scope,githubActionsRunId(100,2))).rejects.toMatchObject({code:"invalid_provider_response"});
  expect(f.calls).toHaveLength(3);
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

describe("GitHub Actions scoped combined log streaming",()=>{
 const id="gha-job:100:2:200",storage="https://productionresultssa1.blob.core.windows.net/logs/job.txt?sig=fixture-signature";
 function logFixture(options:{location?:string;storageResponse?:Response;jobRow?:unknown;logStatus?:number}={}){
  const calls:{url:string;authorization:string|null;cookie:string|null}[]=[];
  const fetcher:typeof fetch=async(input,init)=>{
   const u=new URL(String(input)),h=new Headers(init?.headers);calls.push({url:u.origin+u.pathname,authorization:h.get("authorization"),cookie:h.get("cookie")});
   expect(init?.redirect).toBe("manual");expect(new Headers(init?.headers).get("cache-control")).toBe("no-store");expect(init?.credentials).toBe("omit");expect(init?.method).toBe("GET");
   if(u.origin!=="https://api.github.com"){expect(h.get("authorization")).toBeNull();expect(h.get("cookie")).toBeNull();return options.storageResponse??new Response("first\nerror: test failed\nlast\n",{headers:{"content-type":"text/plain"}});}
   expect(h.get("authorization")).toBe("Bearer "+config.token);
   if(u.pathname.endsWith("/actions/jobs/200/logs"))return new Response(null,{status:options.logStatus??302,headers:{location:options.location??storage}});
   if(u.pathname.endsWith("/actions/jobs/200"))return Response.json(options.jobRow??job);
   if(u.pathname.endsWith("/actions/runs/100/attempts/2"))return Response.json(run);
   return Response.json({id:123,full_name:"Example/Forge"});
  };
  return {reader:new GithubActionsMetadataReader(config,{fetcher}),calls};
 }
 it("checks repo/run/attempt/job before a single credential-free download",async()=>{
  const {reader,calls}=logFixture(),decoder=new TextDecoder();let output="";
  const result=await reader.consumeJobLog(scope,id,bytes=>{output+=decoder.decode(bytes,{stream:true});});
  expect(result).toMatchObject({jobId:id,runId:"gha-run:100:2",scope:"job_combined_log",stepLogsVerified:false,truncated:false});
  expect(output).toContain("error: test failed");expect(calls).toHaveLength(5);expect(calls[4].authorization).toBeNull();
  expect(parseGithubActionsJobId(id)).toEqual({runId:100,attempt:2,jobId:200});
 });
 it("rejects foreign attempt and job without requesting logs",async()=>{
  for(const row of [{...job,run_attempt:1},{...job,id:201},{...job,status:"in_progress"}]){
   const f=logFixture({jobRow:row});await expect(f.reader.consumeJobLog(scope,id,()=>{})).rejects.toThrow();expect(f.calls).toHaveLength(3);
  }
  const f=logFixture();await expect(f.reader.consumeJobLog({...scope,connectionId:"other"},id,()=>{})).rejects.toThrow();expect(f.calls).toHaveLength(0);
 });
 it("denies arbitrary host, userinfo, non-HTTPS and second redirects",async()=>{
  for(const url of ["https://evil.invalid/log?sig=x","https://productionresultssa1.blob.core.windows.net.evil.invalid/log?sig=x","https://user@productionresultssa1.blob.core.windows.net/log?sig=x","http://productionresultssa1.blob.core.windows.net/log?sig=x","https://unrelated.blob.core.windows.net/log?sig=x","https://productionresultssa1.blob.core.windows.net:444/log?sig=x"]){
   expect(allowedGithubActionsLogUrl(url)).toBeNull();
   const f=logFixture({location:url});await expect(f.reader.consumeJobLog(scope,id,()=>{})).rejects.toThrow("log_redirect_denied");expect(f.calls).toHaveLength(4);
  }
  const f=logFixture({storageResponse:new Response(null,{status:302,headers:{location:"https://evil.invalid/"}})});await expect(f.reader.consumeJobLog(scope,id,()=>{})).rejects.toThrow("log_storage_response_denied");expect(f.calls).toHaveLength(5);
 });
 it("bounds consumed bytes and rejects partial or nontext storage responses",async()=>{
  const f=logFixture();const receipt=await f.reader.consumeJobLog(scope,id,()=>{},5);expect(receipt).toMatchObject({bytesRead:5,truncated:true});
  for(const response of [new Response("html",{headers:{"content-type":"text/html"}}),new Response("abc",{status:206,headers:{"content-type":"text/plain","content-range":"bytes 0-2/9"}})]){
   await expect(logFixture({storageResponse:response}).reader.consumeJobLog(scope,id,()=>{})).rejects.toThrow("log_storage_response_denied");
  }
 });
});

describe("native fetch receiver compatibility",()=>{
 it("binds the default transport to globalThis rather than the provider instance",async()=>{
  const paths:string[]=[];
  vi.stubGlobal("fetch",async function(this:unknown,input:RequestInfo|URL,init?:RequestInit){
   // A receiver-sensitive stub catches the bug that native Node fetch tolerates.
   if(this!==globalThis)throw TypeError("Illegal invocation");
   const u=new URL(String(input));paths.push(u.pathname);
   expect(u.origin).toBe("https://api.github.com");
   expect(init?.redirect).toBe("manual");
   expect(new Headers(init?.headers).get("authorization")).toBe("Bearer "+config.token);
   return Response.json(u.pathname.endsWith("/actions/runs")?{total_count:1,workflow_runs:[run]}:{id:123,full_name:"Example/Forge"});
  });
  try{
   const reader=new GithubActionsMetadataReader(config);
   expect((await reader.listRuns(scope,1)).items[0].id).toBe("gha-run:100:2");
   expect(paths).toEqual(["/repos/Example/Forge","/repos/Example/Forge/actions/runs"]);
  }finally{vi.unstubAllGlobals();}
 });
});

it("does not turn malformed run, job, step or artifact dates into provider observations",async()=>{
 const observed=fixture({
  "/actions/runs":{total_count:1,workflow_runs:[{...run,created_at:"2026-02-29T00:00:00Z",run_started_at:"2024-02-29T10:00:00.123456Z"}]},
  "/actions/runs/100/attempts/2/jobs":{total_count:1,jobs:[{...job,started_at:"2026-03-02T00:00:00",completed_at:"2026-03-02T05:00:10+05:00",steps:[{...job.steps[0],started_at:"3",completed_at:"2026-03-02T00:00:10Z"}]}]},
  "/actions/runs/100/artifacts":{total_count:1,artifacts:[{...artifact,expires_at:"2026-04-31T12:00:00Z"}]}
 });
 const [r]=(await observed.reader.listRuns(scope,1)).items;
 expect(r.createdAt).toBeUndefined();expect(r.startedAt).toBe("2024-02-29T10:00:00.123Z");
 const [j]=(await observed.reader.listJobs(scope,r.id,1)).items;
 expect(j.startedAt).toBeUndefined();expect(j.completedAt).toBe("2026-03-02T00:00:10.000Z");
 expect(j.nativeSteps[0].startedAt).toBeUndefined();expect(j.nativeSteps[0].completedAt).toBe(j.completedAt);
 expect((await observed.reader.listRunArtifacts(scope,r.id)).items[0].expiresAt).toBeUndefined();
 expect(observed.calls).toHaveLength(6);
});
