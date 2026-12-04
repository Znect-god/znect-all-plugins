import {describe,it,expect,vi} from "vitest";
import {createHash} from "node:crypto";
import {zipFixture} from "./github-actions-zip-fixture";
import {handleReadOnlyRequest} from "../src/read-api";
import {parseProjectRegistry,selectProjectConnection} from "../src/registry";
import {parseGithubActionsCredentials,resolveGithubActionsConnection,githubActionsSecretValues,isGithubActionsToken,parsePublicGithubInput} from "../src/github-actions-config.mjs";
import {redactKnownSecrets,createStreamingLineRedactor} from "../src/security";
import {GithubActionsMetadataReader} from "../src/providers/github-actions.mjs";
const token="github_pat_fixture_read_only";
const project={id:"forge",name:"Forge",repositories:[{fullName:"Example/Forge"}],connections:[{id:"circleci",provider:"circleci",projectSlug:"gh/Example/Forge"},{id:"github-ci",provider:"github-actions",repository:"example/forge",repositoryId:123}]};
const registry=()=>parseProjectRegistry(JSON.stringify({version:1,projects:[project]}));
const credentials=(connections:unknown[])=>JSON.stringify({version:1,connections});
const binding={projectId:"forge",connectionId:"github-ci",token};
describe("GitHub Actions deployment credential boundary",()=>{
 it("binds only the exact registered repo and connection",()=>{
  expect(resolveGithubActionsConnection(registry(),credentials([binding]),"forge","github-ci")).toEqual({...binding,repository:"example/forge",repositoryId:123});
  expect(selectProjectConnection(registry().projects[0],"circleci").id).toBe("circleci");
  expect(()=>resolveGithubActionsConnection(registry(),credentials([binding]),"forge","circleci")).toThrow();
  expect(()=>resolveGithubActionsConnection(registry(),credentials([binding]),"other","github-ci")).toThrow();
 });
 it("rejects foreign, duplicated, missing and reused credentials",()=>{
  for(const rows of [[],[binding,binding],[binding,{...binding,connectionId:"foreign",token:"github_pat_different_fixture"}],[{...binding,token:"circleci-token"}]]){
   expect(()=>resolveGithubActionsConnection(registry(),credentials(rows),"forge","github-ci")).toThrow();
  }
  expect(()=>resolveGithubActionsConnection(registry(),credentials([binding]),"forge","github-ci",[token])).toThrow();
  expect(()=>parseGithubActionsCredentials(JSON.stringify({version:1,connections:[{...binding,extra:true}]}))).toThrow();
 });
 it("rejects unregistered repositories and cross-provider fields",()=>{
  for(const bad of [{...project.connections[1],repository:"Other/Repo"},{...project.connections[1],repositoryId:0},{...project.connections[1],projectSlug:"gh/Example/Forge"},{...project.connections[0],repositoryId:123},{...project.connections[1],token}]){
   expect(()=>parseProjectRegistry(JSON.stringify({version:1,projects:[{...project,connections:[bad]}]}))).toThrow();
  }
  expect(()=>parseProjectRegistry(JSON.stringify({version:1,projects:[project,{...project,id:"other",connections:[{...project.connections[1],id:"gha-other"}]}]}))).toThrow();
 });
 it("redacts exact known credentials including invalid configuration",()=>{
  const raw=credentials([binding,binding]);
  expect(githubActionsSecretValues(raw)).toEqual([token]);
  expect(redactKnownSecrets("prefix "+token+" suffix",{ZNECT_GITHUB_ACTIONS_CREDENTIALS:raw})).not.toContain(token);
 });
});

describe("GitHub Actions opt-in private read namespace",()=>{
 const registryText=JSON.stringify({version:1,projects:[project]});
 const env={CIRCLECI_TOKEN:"circle-fixture",WEB_ACCESS_TOKEN:"web-fixture",MCP_ACCESS_TOKEN:"mcp-fixture",ZNECT_PROJECT_REGISTRY:registryText,ZNECT_GITHUB_ACTIONS_ENABLED:"true",ZNECT_GITHUB_ACTIONS_CREDENTIALS:credentials([binding])};
 const base="https://bridge.example/api/v1/github-actions/runs";
 const scope="?project_id=forge&connection_id=github-ci";
 const call=(url:string,overrides:Partial<typeof env>={},method="GET")=>handleReadOnlyRequest(new Request(url,{method}),{...env,...overrides});
 it("never contacts a provider for disabled, wrong-method, malformed or foreign scope",async()=>{
  const fetcher=vi.fn(async()=>{throw Error("unexpected network");});vi.stubGlobal("fetch",fetcher);
  try{
   expect((await call(base+scope,{ZNECT_GITHUB_ACTIONS_ENABLED:"false"})).status).toBe(404);
   expect((await call(base+scope,{},"POST")).status).toBe(405);
   expect((await call(base+"?project_id=forge")).status).toBe(400);
   expect((await call(base+scope+"&project_id=forge")).status).toBe(400);
   expect((await call(base+scope+"&limit=31")).status).toBe(400);
   expect((await call(base+"?project_id=forge&connection_id=circleci")).status).toBe(404);
   expect((await call(base+"?project_id=other&connection_id=github-ci")).status).toBe(404);
   expect((await call(base+"/gha-run:9007199254740993:1"+scope)).status).toBe(400);
   expect((await call(base+scope,{ZNECT_GITHUB_ACTIONS_CREDENTIALS:credentials([{...binding,token:"circle-fixture"}])})).status).toBe(404);
   expect(fetcher).not.toHaveBeenCalled();
  }finally{vi.unstubAllGlobals();}
 });
 it("uses only the scoped GitHub credential, verifies repository and returns bounded metadata",async()=>{
  const fixtureRun={id:100,run_attempt:2,workflow_id:5,repository:{id:123,full_name:"example/forge"},status:"completed",conclusion:"success",head_branch:"main"};
  const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const url=new URL(String(input));expect(url.origin).toBe("https://api.github.com");expect(init?.method).toBe("GET");
   expect(new Headers(init?.headers).get("authorization")).toBe("Bearer "+token);
   return Response.json(url.pathname.endsWith("/actions/runs")?{total_count:1,workflow_runs:[fixtureRun]}:{id:123,full_name:"example/forge"});
  });vi.stubGlobal("fetch",fetcher);
  try{
   const result=await call(base+scope);expect(result.status).toBe(200);
   const payload=await result.json();expect(payload).toMatchObject({provider:"github-actions",project_id:"forge",connection_id:"github-ci",read_only:true,result:{items:[{id:"gha-run:100:2",status:"success"}]}});
   expect(JSON.stringify(payload)).not.toContain(token);expect(fetcher).toHaveBeenCalledTimes(2);
   fixtureRun.head_branch=token;
   expect((await call(base+scope)).status).toBe(422);
  }finally{vi.unstubAllGlobals();}
 });
});

describe("GitHub Actions log transport options",()=>{
 it("requires explicit v2 projection and rejects wrong identity before network",async()=>{
  const env={CIRCLECI_TOKEN:"circle-fixture",ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[project]}),ZNECT_GITHUB_ACTIONS_ENABLED:"true",ZNECT_GITHUB_ACTIONS_CREDENTIALS:credentials([binding])};
  const base="https://bridge.example/api/v1/github-actions/jobs/gha-job:100:2:200/logs?project_id=forge&connection_id=github-ci";
  const fetcher=vi.fn(async()=>{throw Error("unexpected network");});vi.stubGlobal("fetch",fetcher);
  try{
   for(const extra of ["","&view=tail","&view=tail&log_version=2&max_chars=30001","&view=range&log_version=2&offset=8","&view=tail&log_version=2&stream=stderr"]){
    expect((await handleReadOnlyRequest(new Request(base+extra),env)).status).toBe(400);
   }
   expect(fetcher).not.toHaveBeenCalled();
  }finally{vi.unstubAllGlobals();}
 });
 it("redacts Azure signed-query credentials",()=>{
  expect(redactKnownSecrets("https://productionresultssa1.blob.core.windows.net/a?sig=private-fixture&se=2026",{})).not.toContain("private-fixture");
 });
});

describe("GitHub Actions combined job log projection",()=>{
 it("returns bounded redacted output and scoped coordinates, never the download URL",async()=>{
  const env={CIRCLECI_TOKEN:"circle-fixture",ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[project]}),ZNECT_GITHUB_ACTIONS_ENABLED:"true",ZNECT_GITHUB_ACTIONS_CREDENTIALS:credentials([binding])};
  const base="https://bridge.example/api/v1/github-actions/jobs/gha-job:100:2:200/logs?project_id=forge&connection_id=github-ci&view=tail&log_version=2";
  const storage="https://productionresultssa1.blob.core.windows.net/logs/job.txt?sig=private-location";
  const run={id:100,run_attempt:2,workflow_id:5,repository:{id:123,full_name:"example/forge"},status:"completed",conclusion:"failure"};
  const job={id:200,run_id:100,run_attempt:2,status:"completed",conclusion:"failure",steps:[{number:1,name:"Test",status:"completed",conclusion:"failure"}]};
  const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const u=new URL(String(input)),h=new Headers(init?.headers);
   if(u.origin!=="https://api.github.com"){
    expect(h.get("authorization")).toBeNull();expect(h.get("cookie")).toBeNull();expect(String(input)).toBe(storage);
    const encoder=new TextEncoder(),chunks=["start\n"+token.slice(0,12),token.slice(12)+"\nerror: test failed\nend\n"];
    return new Response(new ReadableStream({start(controller){for(const x of chunks)controller.enqueue(encoder.encode(x));controller.close();}}),{headers:{"content-type":"text/plain"}});
   }
   expect(h.get("authorization")).toBe("Bearer "+token);
   return u.pathname.endsWith("/logs")?new Response(null,{status:302,headers:{location:storage}}):u.pathname.endsWith("/actions/jobs/200")?Response.json(job):u.pathname.endsWith("/attempts/2")?Response.json(run):Response.json({id:123,full_name:"example/forge"});
  });vi.stubGlobal("fetch",fetcher);
  try{
   const response=await handleReadOnlyRequest(new Request(base),env);
   expect(response.status).toBe(200);
   const payload=await response.json();expect(payload).toMatchObject({provider:"github-actions",project_id:"forge",connection_id:"github-ci",result:{job_id:"gha-job:100:2:200",run_id:"gha-run:100:2",log_scope:"job_combined_log",step_logs_verified:false,log_view_version:2,coverage:"provider_response_eof",provider_full_log_verified:false}});
   expect(payload.result.output).toContain("error: test failed");expect(JSON.stringify(payload)).not.toContain(token);expect(JSON.stringify(payload)).not.toContain("private-location");expect(fetcher).toHaveBeenCalledTimes(5);
  }finally{vi.unstubAllGlobals();}
 });
});

describe("GitHub Actions run-scoped diagnostic ZIP summary",()=>{
 it("verifies ownership, exact byte length and digest and returns only aggregate JUnit records",async()=>{
  const env={CIRCLECI_TOKEN:"circle-fixture",ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[project]}),ZNECT_GITHUB_ACTIONS_ENABLED:"true",ZNECT_GITHUB_ACTIONS_CREDENTIALS:credentials([binding])};
  const base="https://bridge.example/api/v1/github-actions/artifacts/gha-artifact:100:300/test-summary?project_id=forge&connection_id=github-ci";
  const xml='<testsuite><testcase name="private-name"/><testcase name="bad"><failure/></testcase></testsuite>';
  const bytes=zipFixture([{path:"TEST-unit.xml",content:xml,deflate:true}]),storage="https://productionresultssa1.blob.core.windows.net/artifacts/report.zip?sig=private-location";
  const run={id:100,run_attempt:2,workflow_id:5,repository:{id:123,full_name:"example/forge"},status:"completed",conclusion:"failure"};
  const artifact={id:300,workflow_run:{id:100,repository_id:123},size_in_bytes:bytes.length,expired:false,digest:"sha256:"+createHash("sha256").update(bytes).digest("hex")};
  const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const u=new URL(String(input)),h=new Headers(init?.headers);expect(init?.redirect).toBe("manual");
   if(u.origin!=="https://api.github.com"){expect(h.get("authorization")).toBeNull();return new Response(bytes.slice(),{headers:{"content-type":"application/zip","content-length":String(bytes.length)}});}
   expect(h.get("authorization")).toBe("Bearer "+token);
   return u.pathname.endsWith("/zip")?new Response(null,{status:302,headers:{location:storage}}):u.pathname.endsWith("/artifacts/300")?Response.json(artifact):u.pathname.endsWith("/runs/100")?Response.json(run):Response.json({id:123,full_name:"example/forge"});
  });vi.stubGlobal("fetch",fetcher);
  try{
   const response=await handleReadOnlyRequest(new Request(base),env);expect(response.status).toBe(200);
   const payload=await response.json();expect(payload.result).toMatchObject({artifact_id:"gha-artifact:100:300",attempt:null,job_id:null,archive_sha256_verified:true,run_test_coverage_verified:false,summary:{total:2,passed:1,failed:1}});
   expect(JSON.stringify(payload)).not.toContain("private-name");expect(JSON.stringify(payload)).not.toContain("private-location");expect(fetcher).toHaveBeenCalledTimes(5);
   artifact.workflow_run.id=999;fetcher.mockClear();expect((await handleReadOnlyRequest(new Request(base),env)).status).toBe(502);expect(fetcher).toHaveBeenCalledTimes(3);
   artifact.workflow_run.id=100;artifact.digest="sha256:"+"0".repeat(64);expect((await handleReadOnlyRequest(new Request(base),env)).status).toBe(502);
  }finally{vi.unstubAllGlobals();}
 });
});

describe("GitHub Actions private binary artifact stream",()=>{
 it("reserves before download and withholds completion on corrupt digest",async()=>{
  const bytes=zipFixture([{path:"TEST-unit.xml",content:'<testsuite><testcase name="ok"/></testsuite>'}]);
  const run={id:100,run_attempt:2,workflow_id:5,repository:{id:123,full_name:"example/forge"},status:"completed",conclusion:"success"};
  const artifact={id:300,workflow_run:{id:100,repository_id:123},size_in_bytes:bytes.length,expired:false,digest:"sha256:"+createHash("sha256").update(bytes).digest("hex")};
  const trace:string[]=[];let releases=0;
  let controller=new AbortController(),denied=false;
  const lease={get signal(){return controller.signal;},check:async()=>!denied,reserve:async(size:number)=>{expect(size).toBe(bytes.length);trace.push("reserve");},release:async()=>{releases++;}};
  const env={CIRCLECI_TOKEN:"circle-fixture",ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[project]}),ZNECT_GITHUB_ACTIONS_ENABLED:"true",ZNECT_GITHUB_ACTIONS_BINARY_DOWNLOADS:"true",ZNECT_GITHUB_ACTIONS_CREDENTIALS:credentials([binding]),artifactAdmission:async()=>lease};
  const url="https://bridge.example/api/v1/github-actions/artifacts/gha-artifact:100:300/download?project_id=forge&connection_id=github-ci";
  const storage="https://productionresultssa1.blob.core.windows.net/artifacts/file.zip?sig=private-location";
  const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const u=new URL(String(input)),h=new Headers(init?.headers);expect(init?.redirect).toBe("manual");
   if(u.origin!=="https://api.github.com"){trace.push("storage");expect(h.get("authorization")).toBeNull();return new Response(bytes.slice(),{headers:{"content-type":"application/zip","content-length":String(bytes.length),"etag":'"private-etag"',"accept-ranges":"bytes"}});}
   expect(h.get("authorization")).toBe("Bearer "+token);
   if(u.pathname.endsWith("/zip")){trace.push("redirect");return new Response(null,{status:302,headers:{location:storage}});}
   return u.pathname.endsWith("/artifacts/300")?Response.json(artifact):u.pathname.endsWith("/runs/100")?Response.json(run):Response.json({id:123,full_name:"example/forge"});
  });vi.stubGlobal("fetch",fetcher);
  try{
   expect((await handleReadOnlyRequest(new Request(url),{...env,ZNECT_GITHUB_ACTIONS_BINARY_DOWNLOADS:"false"})).status).toBe(404);
   expect((await handleReadOnlyRequest(new Request(url,{headers:{range:"bytes=1-"}}),env)).status).toBe(409);
   expect(fetcher).not.toHaveBeenCalled();
   const response=await handleReadOnlyRequest(new Request(url),env);expect(response.status).toBe(200);
   expect(response.headers.get("accept-ranges")).toBe("none");expect(response.headers.get("etag")).toBeNull();
   expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);expect(trace).toEqual(["reserve","redirect","storage"]);expect(releases).toBe(1);
   artifact.digest="sha256:"+"0".repeat(64);const corrupt=await handleReadOnlyRequest(new Request(url),env);
   await expect(corrupt.arrayBuffer()).rejects.toThrow();expect(releases).toBe(2);
   denied=true;trace.length=0;expect((await handleReadOnlyRequest(new Request(url),env)).status).toBe(401);expect(trace).toEqual(["reserve"]);expect(releases).toBe(3);
  }finally{vi.unstubAllGlobals();}
 });
});

describe("2026 stateless GitHub installation token compatibility",()=>{
 const jwt="ghs_123456_"+"A-_".repeat(12)+"."+"b-_".repeat(130)+"."+"C-_".repeat(32);
 const scope={repository:"example/forge",repositoryId:123};
 it("accepts long stateless tokens without interpreting JWT claims, retaining legacy formats",()=>{
  expect(jwt.length).toBeGreaterThan(512);
  for(const key of [jwt,token,"ghs_legacy_fixture"]){
   expect(isGithubActionsToken(key)).toBe(true);
   expect(parsePublicGithubInput({...scope,token:key}).token).toBe(key);
   expect(parseGithubActionsCredentials(credentials([{...binding,token:key}])).get(JSON.stringify(["forge","github-ci"]))).toBe(key);
   expect(()=>new GithubActionsMetadataReader({...scope,...binding,token:key})).not.toThrow();
  }
  for(const key of [jwt+"\n",jwt+" ",jwt+"!",jwt+".extra","ghs_123_a..b","ghs_123_a.b."+ "x".repeat(2048),"ghp_classic_token",null]){
   expect(isGithubActionsToken(key)).toBe(false);
   expect(()=>parsePublicGithubInput({...scope,token:key})).toThrow();
  }
 });
 it("redacts entire unknown and configured stateless credentials, including invalid config and truncated prefix",()=>{
  const raw=credentials([{...binding,token:jwt},{...binding,token:jwt}]);
  expect(githubActionsSecretValues(raw)).toEqual([jwt]);
  expect(githubActionsSecretValues("invalid "+jwt)).toEqual([jwt]);
  for(const env of [{},{ZNECT_GITHUB_ACTIONS_CREDENTIALS:raw}]){
   expect(redactKnownSecrets("before "+jwt+" after",env)).toMatch(/^before \[REDACTED(?: GITHUB TOKEN)?\] after$/);
   expect(createStreamingLineRedactor(env)("before "+jwt+" after")).toMatch(/^before \[REDACTED(?: GITHUB TOKEN)?\] after$/);
  }
  expect(redactKnownSecrets("before "+jwt.slice(0,120),{})).toBe("before [REDACTED GITHUB TOKEN]");
 });
});
