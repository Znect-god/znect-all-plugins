import {describe,it,expect,vi} from "vitest";
import {handleReadOnlyRequest} from "../src/read-api";
import {parseProjectRegistry,selectProjectConnection} from "../src/registry";
import {parseGithubActionsCredentials,resolveGithubActionsConnection,githubActionsSecretValues} from "../src/github-actions-config.mjs";
import {redactKnownSecrets} from "../src/security";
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
