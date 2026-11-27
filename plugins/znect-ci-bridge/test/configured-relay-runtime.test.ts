import {afterEach,describe,expect,it,vi} from "vitest";
import {runConfiguredRelayScheduled} from "../src/configured-relay";
import {runPrivatePilotScheduled} from "../src/private-pilot";
import {handleReadOnlyRequest} from "../src/read-api";
vi.mock("../src/read-api",()=>({handleReadOnlyRequest:vi.fn()}));
const mocked=vi.mocked(handleReadOnlyRequest);
const now=Date.parse("2026-01-02T12:00:00.000Z"),sha="a".repeat(40),runId="123e4567-e89b-42d3-a456-426614174001";
const route={id:"ocean-app",project_id:"independent-team",connection_id:"build-cloud",recipe_repository:"ExampleOrg/Ocean",targets:["linux-test"],branch_prefixes:[],branches:["main"],mode:"observed"};
const policy={version:1,destination:{repository:"ExampleOrg/PrivateReports",branch:"reports"},routes:[route]};
const registry=JSON.stringify({version:1,projects:[{id:route.project_id,name:"Example project",repositories:[{fullName:route.recipe_repository}],components:[],connections:[{id:route.connection_id,provider:"circleci",projectSlug:"gh/ExampleOrg/Ocean"}]}]});
const env={CIRCLECI_TOKEN:"circle-secret",WEB_ACCESS_TOKEN:"web-secret",ZNECT_PROJECT_REGISTRY:registry,ZNECT_RELAY_POLICY:JSON.stringify(policy),ZNECT_PRIVATE_RELAY_ENABLED:"true",ZNECT_PRIVATE_RELAY_GITHUB_TOKEN:"publisher-secret"};
const q={version:1,request_id:"ocean-check-001",route_id:route.id,target:"linux-test",recipe_sha:sha,recipe_branch:"main",not_before:"2026-01-02T11:00:00.000Z",expires_at:"2026-01-02T13:00:00.000Z"};
const run={id:runId,projectId:route.project_id,branch:"main",commitSha:sha,createdAt:"2026-01-02T11:30:00.000Z",status:"failed",providerPhase:"ended"};
const path="ci-reports/v2/ocean-app/ocean-check-001.json",inbox="ci-reports/relay-request-v2.json";
const meta=()=>Response.json({full_name:policy.destination.repository,private:true,visibility:"private",archived:false,default_branch:"main"});
const file=()=>{const raw=JSON.stringify(q);return Response.json({type:"file",path:inbox,encoding:"base64",sha,size:Buffer.byteLength(raw),content:Buffer.from(raw).toString("base64")});};
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();mocked.mockReset();});
describe("configured relay scheduled integration",()=>{
 it("disabled, invalid policy and credential conflict never enter provider or legacy fallback",async()=>{
  const network=vi.fn();vi.stubGlobal("fetch",network);
  await runConfiguredRelayScheduled({...env,ZNECT_PRIVATE_RELAY_ENABLED:"false"},now);
  await expect(runConfiguredRelayScheduled({...env,ZNECT_PRIVATE_RELAY_GITHUB_TOKEN:env.CIRCLECI_TOKEN},now)).rejects.toThrow("Configured private relay failed.");
  await expect(runPrivatePilotScheduled({...env,ZNECT_RELAY_POLICY:"invalid",ZNECT_PRIVATE_RELAY_PILOT:"legacy"})).rejects.toThrow("Configured private relay failed.");
  expect(network).not.toHaveBeenCalled();expect(mocked).not.toHaveBeenCalled();
 });
 it("rejects unregistered recipe without reading provider or writing GitHub",async()=>{
  const queue=[meta(),Response.json({name:"reports"}),file()];
  const network=vi.fn(async()=>queue.shift()!);vi.stubGlobal("fetch",network);
  await expect(runConfiguredRelayScheduled({...env,ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[]})},now)).rejects.toThrow("Configured private relay failed.");
  expect(network).toHaveBeenCalledTimes(3);expect(mocked).not.toHaveBeenCalled();
 });
 it("uses configured project and connection, scoped provider credential, and immutable partial report",async()=>{
  const queue=[meta(),Response.json({name:"reports"}),file(),new Response(null,{status:404}),Response.json({id:runId,project_slug:"gh/ExampleOrg/Ocean",vcs:{branch:"main",revision:sha}}),Response.json({content:{path},commit:{sha}},{status:201})];
  const network=vi.fn(async(_url:unknown,_init?:RequestInit)=>queue.shift()!);vi.stubGlobal("fetch",network);
  mocked.mockResolvedValueOnce(Response.json({project:{id:route.project_id,provider:"circleci"},runs:[run]}));
  mocked.mockResolvedValueOnce(Response.json({code:"diagnostics_legacy_workflows_pagination",detail:"DO-NOT-EXPORT"},{status:502}));
  await runConfiguredRelayScheduled(env,now);
  expect(mocked).toHaveBeenCalledTimes(2);
  for(const [req] of mocked.mock.calls){const url=new URL(req.url);expect(req.method).toBe("GET");expect(url.searchParams.get("project_id")).toBe(route.project_id);expect(url.searchParams.get("connection_id")).toBe(route.connection_id);}
  expect(new URL(mocked.mock.calls[1][0].url).searchParams.get("mode")).toBe("observed");
  expect(network).toHaveBeenCalledTimes(6);
  const calls=network.mock.calls;
  for(const [url,init] of calls){const headers=new Headers(init?.headers);if(String(url).startsWith("https://circleci.com/")){expect(init?.method).toBe("GET");expect(headers.get("Circle-Token")).toBe(env.CIRCLECI_TOKEN);expect(headers.has("Authorization")).toBe(false);}else{expect(headers.get("Authorization")).toBe("Bearer "+env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN);expect(headers.has("Circle-Token")).toBe(false);}}
  const payload=JSON.parse(String(calls[5][1]?.body)),report=JSON.parse(Buffer.from(payload.content,"base64").toString("utf8"));
  expect(payload.sha).toBeUndefined();expect(payload.branch).toBe("reports");
  expect(report).toMatchObject({run_id:runId,diagnostics_status:"unavailable",diagnostics_error:"diagnostics_legacy_workflows_pagination",diagnostics_partial:true,workflows:[]});
  expect(JSON.stringify(report)).not.toContain("DO-NOT-EXPORT");
 });
});
