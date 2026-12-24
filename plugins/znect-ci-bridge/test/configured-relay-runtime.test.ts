import {afterEach,describe,expect,it,vi} from "vitest";
import {createHash,generateKeyPairSync} from "node:crypto";
import {parseRelayPolicy} from "../scripts/configured-relay.mjs";
import {createOwnerRecipeEnrollmentChallenge,sealedPolicyDigest} from "../scripts/sealed-relay.mjs";
import {runConfiguredRelayScheduled,summarizeConfiguredRelay,compareConfiguredRelayPolicy} from "../src/configured-relay";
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
const gitBlobSha=(raw:string)=>createHash("sha1").update("blob "+Buffer.byteLength(raw)+"\0").update(raw).digest("hex");
const shiftResponse=async(q:Response[],init?:RequestInit)=>{const r=q.shift()!;if(r.status!==201||init?.method!=="PUT")return r;const d=await r.json() as {content?:Record<string,unknown>;commit?:unknown};const b=Buffer.from(JSON.parse(String(init.body)).content,"base64"),object=createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");return Response.json({...d,content:{...d.content,sha:object}},{status:201});};
const file=()=>{const raw=JSON.stringify(q);return Response.json({type:"file",path:inbox,encoding:"base64",sha:gitBlobSha(raw),size:Buffer.byteLength(raw),content:Buffer.from(raw).toString("base64")});};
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
  const queue=[meta(),Response.json({name:"reports"}),file(),new Response(null,{status:404}),Response.json({id:runId,project_slug:"gh/ExampleOrg/Ocean",vcs:{branch:"main",revision:sha}}),meta(),Response.json({content:{path},commit:{sha}},{status:201})];
  const network=vi.fn(async(_url:unknown,_init?:RequestInit)=>shiftResponse(queue,_init));vi.stubGlobal("fetch",network);
  mocked.mockResolvedValueOnce(Response.json({project:{id:route.project_id,provider:"circleci"},runs:[run]}));
  mocked.mockResolvedValueOnce(Response.json({code:"diagnostics_legacy_workflows_pagination",detail:"DO-NOT-EXPORT"},{status:502}));
  await runConfiguredRelayScheduled(env,now);
  expect(mocked).toHaveBeenCalledTimes(2);
  const shared=mocked.mock.calls[0][3];expect(shared).toBeDefined();
  expect(mocked.mock.calls[1][3]).toBe(shared);
  expect(shared!.snapshot().requests_used).toBe(1);
  for(const [req] of mocked.mock.calls){const url=new URL(req.url);expect(req.method).toBe("GET");expect(url.searchParams.get("project_id")).toBe(route.project_id);expect(url.searchParams.get("connection_id")).toBe(route.connection_id);}
  expect(new URL(mocked.mock.calls[1][0].url).searchParams.get("mode")).toBe("observed");
  expect(network).toHaveBeenCalledTimes(7);
  const calls=network.mock.calls;
  for(const [url,init] of calls){const headers=new Headers(init?.headers);if(String(url).startsWith("https://circleci.com/")){expect(init?.method).toBe("GET");expect(headers.get("Circle-Token")).toBe(env.CIRCLECI_TOKEN);expect(headers.has("Authorization")).toBe(false);}else{expect(headers.get("Authorization")).toBe("Bearer "+env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN);expect(headers.has("Circle-Token")).toBe(false);}}
  const payload=JSON.parse(String(calls[6][1]?.body)),report=JSON.parse(Buffer.from(payload.content,"base64").toString("utf8"));
  expect(payload.sha).toBeUndefined();expect(payload.branch).toBe("reports");
  expect(report).toMatchObject({run_id:runId,diagnostics_status:"unavailable",diagnostics_error:"diagnostics_legacy_workflows_pagination",diagnostics_partial:true,workflows:[]});
  expect(JSON.stringify(report)).not.toContain("DO-NOT-EXPORT");
 });
});

describe("repository topology independence",()=>{
 it("supports central and independent CI repositories in one registry without scanning unrelated routes",async()=>{
  const centralRepo="ExampleOrg/BuildHub",centralProject="shared-builder",centralConnection="hub-ci";
  const alpha={...route,id:"alpha-app",project_id:centralProject,connection_id:centralConnection,recipe_repository:centralRepo,branches:[],branch_prefixes:["requests/alpha/"]};
  const beta={...alpha,id:"beta-app",branch_prefixes:["requests/beta/"]};
  const direct={...route,id:"direct-app",project_id:"direct-builder",connection_id:"direct-ci",recipe_repository:"ExampleOrg/Direct",branches:["main"]};
  const routes=[alpha,beta,direct];
  const entry=(id:string,name:string,repo:string,connection:string)=>({id,name,repositories:[{fullName:repo}],components:[],connections:[{id:connection,provider:"circleci",projectSlug:"gh/"+repo}]});
  const central=entry(centralProject,"Central BuildHub",centralRepo,centralConnection);
  central.repositories.push({fullName:"ExampleOrg/Alpha"},{fullName:"ExampleOrg/Beta"});
  const cfg={...env,ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[central,entry(direct.project_id,"Direct",direct.recipe_repository,direct.connection_id)]}),ZNECT_RELAY_POLICY:JSON.stringify({...policy,routes})};
  const runIds=[runId,"123e4567-e89b-42d3-a456-426614174002","123e4567-e89b-42d3-a456-426614174003"];
  const branches=["requests/alpha/one","requests/beta/one","main"];
  for(let i=0;i<routes.length;i++){
   const selected=routes[i],branch=branches[i],id=runIds[i],requestId=selected.id+"-request-001";
   const req={...q,request_id:requestId,route_id:selected.id,recipe_branch:branch,run_id:id};
   const raw=JSON.stringify(req),targetPath="ci-reports/v2/"+selected.id+"/"+requestId+".json";
   const queue=[meta(),Response.json({name:"reports"}),Response.json({type:"file",path:inbox,encoding:"base64",sha:gitBlobSha(raw),size:Buffer.byteLength(raw),content:Buffer.from(raw).toString("base64")}),new Response(null,{status:404}),Response.json({id,project_slug:"gh/"+selected.recipe_repository,vcs:{branch,revision:sha}}),meta(),Response.json({content:{path:targetPath},commit:{sha}},{status:201})];
   const network=vi.fn(async(_url:unknown,_init?:RequestInit)=>shiftResponse(queue,_init));vi.stubGlobal("fetch",network);
   mocked.mockClear();
   const selectedRun={...run,id,projectId:selected.project_id,branch};
   const unrelated={...selectedRun,id:runIds[(i+1)%3],branch:branches[(i+1)%3]};
   mocked.mockResolvedValueOnce(Response.json({project:{id:selected.project_id,provider:"circleci"},runs:[unrelated,selectedRun]}));
   mocked.mockResolvedValueOnce(Response.json({code:"diagnostics_legacy_workflows_pagination"},{status:502}));
   await runConfiguredRelayScheduled(cfg,now);
   expect(mocked).toHaveBeenCalledTimes(2);
   for(const [request] of mocked.mock.calls){
    const u=new URL(request.url);expect(u.searchParams.get("project_id")).toBe(selected.project_id);expect(u.searchParams.get("connection_id")).toBe(selected.connection_id);
   }
   expect(network).toHaveBeenCalledTimes(7);
   expect(String(network.mock.calls[4][0])).toBe("https://circleci.com/api/v2/pipeline/"+id);
   const report=JSON.parse(Buffer.from(JSON.parse(String(network.mock.calls[6][1]?.body)).content,"base64").toString("utf8"));
   expect(report).toMatchObject({route_id:selected.id,project_id:selected.project_id,recipe_repository:selected.recipe_repository,recipe_branch:branch,run_id:id});
   expect(String(network.mock.calls[6][0])).toContain("/contents/"+targetPath);
   expect(queue).toHaveLength(0);
  }
  // An operator request cannot redirect the beta route to alpha's branch.
  const forged={...q,route_id:beta.id,recipe_branch:branches[0]},raw=JSON.stringify(forged);
  const queue=[meta(),Response.json({name:"reports"}),Response.json({type:"file",path:inbox,encoding:"base64",sha:gitBlobSha(raw),size:Buffer.byteLength(raw),content:Buffer.from(raw).toString("base64")})];
  const network=vi.fn(async()=>queue.shift()!);vi.stubGlobal("fetch",network);mocked.mockClear();
  await expect(runConfiguredRelayScheduled(cfg,now)).rejects.toThrow("Configured private relay failed.");
  expect(mocked).not.toHaveBeenCalled();expect(network).toHaveBeenCalledTimes(3);
 });
});

describe("public installation has no implicit Znect Build routing",()=>{
 it("disabled or missing policy does not access any network even with publisher credential and old pilot settings",async()=>{
  const network=vi.fn();vi.stubGlobal("fetch",network);
  const {ZNECT_RELAY_POLICY:_,...withoutPolicy}=env;
  await runPrivatePilotScheduled({...withoutPolicy,ZNECT_PRIVATE_RELAY_ENABLED:"false"});
  await expect(runPrivatePilotScheduled(withoutPolicy)).rejects.toThrow("Configured relay policy required.");
  await expect(runPrivatePilotScheduled({...withoutPolicy,ZNECT_PRIVATE_RELAY_PILOT:"legacy"})).rejects.toThrow("Configured relay policy required.");
  expect(network).not.toHaveBeenCalled();expect(mocked).not.toHaveBeenCalled();
 });
 it("malformed configured policy remains exclusive even if historical mode is explicitly allowed",async()=>{
  const network=vi.fn();vi.stubGlobal("fetch",network);
  await expect(runPrivatePilotScheduled({...env,ZNECT_RELAY_POLICY:"invalid",ZNECT_LEGACY_RELAY_ENABLED:"true"})).rejects.toThrow("Configured private relay failed.");
  expect(network).not.toHaveBeenCalled();expect(mocked).not.toHaveBeenCalled();
 });
});

describe("private policy summary",()=>{
 it("returns counts without exposing policy or touching provider",()=>{
  const network=vi.fn();vi.stubGlobal("fetch",network);
  const summary=summarizeConfiguredRelay(env);
  expect(summary).toEqual({schema_version:1,policy_state:"valid",route_count:1,bound_route_count:0,registered_route_count:1,shared_main_route_count:1,source_attribution:"unverified",relay_enabled:true});
  for(const value of [route.id,route.project_id,route.recipe_repository,policy.destination.repository,env.CIRCLECI_TOKEN,env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN])expect(JSON.stringify(summary)).not.toContain(value);
  expect(network).not.toHaveBeenCalled();expect(mocked).not.toHaveBeenCalled();
 });
 it("reports invalid or absent policy without falling back; validates actual registry",()=>{
  expect(summarizeConfiguredRelay({...env,ZNECT_RELAY_POLICY:"invalid"}).policy_state).toBe("invalid");
  expect(summarizeConfiguredRelay({...env,ZNECT_RELAY_POLICY:undefined}).policy_state).toBe("absent");
  expect(summarizeConfiguredRelay({...env,ZNECT_PROJECT_REGISTRY:'{"version":1,"projects":[]}'}).registered_route_count).toBe(0);
  expect(summarizeConfiguredRelay({...env,ZNECT_RELAY_POLICY:JSON.stringify({...policy,routes:[{...route,product:{id:"ocean-app",repository:"ExampleOrg/Ocean",source_ref:"main"}}]})}).bound_route_count).toBe(1);
 });
});

describe("private policy equality",()=>{
 it("compares sorted object keys, preserves array order and rejects invalid input without network",async()=>{
  const canonical=(v:unknown):string=>Array.isArray(v)?"["+v.map(canonical).join(",")+"]":v!==null&&typeof v==="object"?"{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical((v as Record<string,unknown>)[k])).join(",")+"}":JSON.stringify(v);
  const digest=async(v:unknown)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonical(v))))).map(b=>b.toString(16).padStart(2,"0")).join("");
  const network=vi.fn();vi.stubGlobal("fetch",network);
  const expected=await digest(policy);
  expect(await compareConfiguredRelayPolicy(env,expected)).toBe(true);
  expect(await compareConfiguredRelayPolicy({...env,ZNECT_RELAY_POLICY:JSON.stringify({routes:policy.routes,destination:policy.destination,version:1},null,2)},expected)).toBe(true);
  expect(await compareConfiguredRelayPolicy({...env,ZNECT_RELAY_POLICY:JSON.stringify({...policy,routes:[{...route,targets:["other-target"]}]})},expected)).toBe(false);
  for(const raw of [undefined,"invalid",JSON.stringify({...policy,unexpected:true})])expect(await compareConfiguredRelayPolicy({...env,ZNECT_RELAY_POLICY:raw},expected)).toBe(false);
  for(const invalid of ["","a".repeat(63),"A".repeat(64),"a".repeat(64)+"\n"])expect(await compareConfiguredRelayPolicy(env,invalid)).toBe(false);
  expect(network).not.toHaveBeenCalled();expect(mocked).not.toHaveBeenCalled();
 });
});

 
describe("owner enrollment runtime opt-in, private challenge and preserved legacy tick",()=>{
 it("uses only the isolated host actor and approved private challenge on enrolled tick; no proof, no provider read",async()=>{
  const r={...route,mode:"strict",recipe_bindings:[{recipe_sha:sha,source_sha:"b".repeat(40),target:"linux-test",product:{id:"example-product",repository:route.recipe_repository,source_ref:"main"}}]};
  const p={...policy,routes:[r]},pRaw=JSON.stringify(p),normalized=parseRelayPolicy(pRaw);
  const kp=generateKeyPairSync("rsa",{modulusLength:3072,publicExponent:65537}),spki=kp.publicKey.export({type:"spki",format:"der"});
  const enrollment={schema_version:1,kind:"owner_recipe_enrollment",enrollment_id:"runtime-fixture-001",not_before:"2026-01-02T11:00:00.000Z",expires_at:"2026-01-04T11:00:00.000Z",revoked:false,policy_sha256:sealedPolicyDigest(normalized),bindings:[{route_id:r.id,recipe_sha:sha}],recipient_spki:spki.toString("base64"),recipient_sha256:createHash("sha256").update(spki).digest("hex"),bridge_origin:"https://bridge.example.invalid",destination_repository:p.destination.repository,destination_branch:p.destination.branch};
  const eRaw=JSON.stringify(enrollment),digest=sealedPolicyDigest(enrollment);
  const synthetic=await createOwnerRecipeEnrollmentChallenge({hostEnrollmentRaw:eRaw,policy:normalized,clock:()=>now});
  const operations:string[]=[],networkCalls:string[]=[],published:Buffer[]=[];let installed=false;
  const namespace={idFromName:(name:string)=>{expect(name).toMatch(/^owner-relay-control:v1:[a-f0-9]{64}$/);return {toString:()=>name};},get:()=>({fetch:async(url:string,init:RequestInit)=>{
   const u=new URL(url);expect(u.origin).toBe("https://owner-relay-control");expect(init.method).toBe("POST");operations.push(u.pathname);
   if(u.pathname==="/status")return Response.json(installed?{status:"active",enrollment_sha256:digest,custody:null}:{status:"uninitialized"});
   if(u.pathname==="/install"){expect(JSON.parse(String(init.body))).toEqual({expected_previous:null});installed=true;return Response.json({status:"installed",enrollment_sha256:digest});}
   if(u.pathname==="/challenge")return Response.json(synthetic.challenge);
   throw Error("unexpected internal operation");
  }})};
  const network=vi.fn(async(url:unknown,init?:RequestInit)=>{
   const u=new URL(String(url));networkCalls.push(u.pathname);expect(u.hostname).toBe("api.github.com");expect(new Headers(init?.headers).get("authorization")).toBe("Bearer "+env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN);
   expect(!u.pathname.includes("relay-request-v2.json")).toBe(true);
   if(u.pathname==="/repos/"+p.destination.repository)return meta();
   if(u.pathname.endsWith("/branches/reports"))return Response.json({name:"reports"});
   const rel=u.pathname.split("/contents/")[1];expect(rel.startsWith("ci-reports/control/"+enrollment.enrollment_id+"/"+digest+"/")).toBe(true);
   if(init?.method==="GET")return new Response(null,{status:404});
   expect(init?.method).toBe("PUT");expect(rel.endsWith("/challenges/"+synthetic.challenge.header.challenge_id+".json")).toBe(true);
   const body=JSON.parse(String(init?.body)),bytes=Buffer.from(body.content,"base64");published.push(bytes);
   expect(body.sha).toBeUndefined();expect(body.branch).toBe("reports");return Response.json({content:{path:rel,sha:gitBlobSha(bytes.toString("utf8"))},commit:{sha}},{status:201});
  });vi.stubGlobal("fetch",network);
  const enrolled={...env,ZNECT_RELAY_POLICY:pRaw,ZNECT_RELAY_ENROLLMENT_ENABLED:"true",ZNECT_RELAY_ENROLLMENT:eRaw,ZNECT_RELAY_ENROLLMENT_EXPECTED_PREVIOUS:"initial",EVENT_STORE:namespace as unknown as DurableObjectNamespace};
  await runConfiguredRelayScheduled(enrolled,now);expect(mocked).not.toHaveBeenCalled();expect(operations).toEqual(["/status","/install","/status","/challenge"]);expect(published).toHaveLength(1);
  expect(published[0].toString("utf8")).not.toContain(synthetic.hostState.response_sha256);
  const queue=[meta(),Response.json({name:"reports"}),new Response(null,{status:404})],legacyNetwork=vi.fn(async()=>queue.shift()!);vi.stubGlobal("fetch",legacyNetwork);
  const opCount=operations.length;await runConfiguredRelayScheduled(enrolled,now+60000);
  expect(operations).toHaveLength(opCount);expect(legacyNetwork).toHaveBeenCalledTimes(3);expect(mocked).not.toHaveBeenCalled();
 });
});
