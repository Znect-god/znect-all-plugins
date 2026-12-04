import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/standard";
const registry=JSON.stringify({version:1,projects:[{id:"forge",name:"Forge",repositories:[{fullName:"Znect-god/znect-forge"}],components:[],connections:[{id:"circle",provider:"circleci",projectSlug:"gh/Znect-god/znect-forge"}]}]});
const env={CIRCLECI_TOKEN:"circle-secret",WEB_ACCESS_TOKEN:"web-secret",CIRCLECI_WEBHOOK_SECRET:"hook-secret",ZNECT_PROJECT_REGISTRY:registry,API_RATE_LIMITER:{limit:async()=>({success:true})},EVENT_STORE:undefined as any};
const ctx={} as ExecutionContext;
const request=(path:string,method="GET",token="web-secret")=>new Request("https://bridge.example"+path,{method,headers:{authorization:"Bearer "+token}});
afterEach(()=>vi.unstubAllGlobals());
describe("independent Standard transport",()=>{
  it("shows both modes and verifies public peer identity without sharing credentials",async()=>{
    const configured={...env,MCP_PEER_ORIGIN:"https://mcp.example"};
    const mock=vi.fn();vi.stubGlobal("fetch",mock);
    const landing=await worker.fetch(new Request("https://bridge.example/"),configured,ctx);
    expect(await landing.text()).toContain('href="https://mcp.example/"');
    expect(landing.headers.get("content-security-policy")).toContain("https://mcp.example");
    const health=await worker.fetch(new Request("https://bridge.example/health",{headers:{origin:"https://mcp.example"}}),configured,ctx);
    expect(health.headers.get("access-control-allow-origin")).toBe("https://mcp.example");
    expect(await health.json()).toMatchObject({active_mode:"standard",ai_client_connection:"not_checked"});
    const other=await worker.fetch(new Request("https://bridge.example/health",{headers:{origin:"https://other.example"}}),configured,ctx);
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
    expect((await worker.fetch(request("/api/v1/bridge","GET","wrong"),configured,ctx)).status).toBe(401);
    const info=await worker.fetch(request("/api/v1/bridge"),configured,ctx);
    expect(await info.json()).toMatchObject({active_mode:"standard",client_authentication:"verified_for_this_request",provider_connectivity:"not_checked"});
    expect(mock).not.toHaveBeenCalled();
  });
  it("provides only a public edition marker and authenticated non-secret runtime metadata",async()=>{
    const configured={...env,BUILD_SOURCE_SHA:"a".repeat(40)};
    const mock=vi.fn();vi.stubGlobal("fetch",mock);
    const health=await worker.fetch(new Request("https://bridge.example/health"),configured,ctx);
    const publicData=await health.json();
    expect(publicData).toMatchObject({edition:"standard",mode:"read-only"});
    expect(publicData).not.toHaveProperty("configuration");
    expect(publicData).not.toHaveProperty("configured_source_sha");
    const denied=await worker.fetch(request("/api/v1/runtime","GET","wrong"),configured,ctx);
    expect(denied.status).toBe(401);
    const response=await worker.fetch(request("/api/v1/runtime"),configured,ctx);
    const data=await response.text();
    expect(JSON.parse(data)).toMatchObject({edition:"standard",mcp_enabled:false,registry_status:"configured",configured_source_sha:"a".repeat(40),provider_connectivity:"not_checked",configuration:{circleci_token_present:true,event_store_binding_present:false}});
    for(const secret of ["circle-secret","web-secret","hook-secret"])expect(data).not.toContain(secret);
    expect(mock).not.toHaveBeenCalled();
  });
  it("reports malformed registry and absent source identity without echoing raw config",async()=>{
    const response=await worker.fetch(request("/api/v1/runtime"),{...env,ZNECT_PROJECT_REGISTRY:"private invalid registry",BUILD_SOURCE_SHA:"wrong value"},ctx);
    const data=await response.text();
    expect(JSON.parse(data)).toMatchObject({registry_status:"invalid",project_count:null,configured_source_sha:null,provider_connectivity:"not_checked"});
    expect(data).not.toContain("private invalid registry");
  });
  it("never exposes a MCP route and never contacts CircleCI for it",async()=>{
    const f=vi.fn();vi.stubGlobal("fetch",f);
    for(const method of ["GET","POST","DELETE"]) expect((await worker.fetch(request("/mcp",method),env,ctx)).status).toBe(404);
    expect(f).not.toHaveBeenCalled();
  });
  it("requires a web credential and returns registered projects without MCP config",async()=>{
    const f=vi.fn();vi.stubGlobal("fetch",f);
    expect((await worker.fetch(request("/api/v1/projects","GET","wrong"),env,ctx)).status).toBe(401);
    const response=await worker.fetch(request("/api/v1/projects"),env,ctx);
    expect(response.status).toBe(200);
    const body=await response.text();
    expect(body).toContain("forge");expect(body).not.toContain("circle-secret");expect(f).not.toHaveBeenCalled();
  });
  it("rejects writes and fails closed when limiter unavailable",async()=>{
    expect((await worker.fetch(request("/api/v1/projects","POST"),env,ctx)).status).toBe(405);
    expect((await worker.fetch(request("/api/v1/projects"),{...env,API_RATE_LIMITER:undefined as any},ctx)).status).toBe(503);
  });
  it("rejects unsigned webhook ingress",async()=>{
    const response=await worker.fetch(new Request("https://bridge.example/webhooks/circleci",{method:"POST",headers:{"content-type":"application/json"},body:"{}"}),{...env,EVENT_STORE:{} as any},ctx);
    expect(response.status).toBe(401);
  });
});

describe("compact report transport validation",()=>{
  it("rejects unsupported, ambiguous and unpaired report formats before upstream reads",async()=>{
    const f=vi.fn();vi.stubGlobal("fetch",f);
    const base="/api/v1/diagnostics/123e4567-e89b-42d3-a456-426614174010?project_id=forge&connection_id=circle";
    for(const suffix of ["&report_format=compact-v1","&analysis=rules-v1&report_format=unknown","&analysis=rules-v1&report_format=compact-v1&report_format=compact-v1","&checkpoint=v1.invalid","&analysis=rules-v1&report_format=compact-v1&checkpoint=invalid"])
      expect((await worker.fetch(request(base+suffix),env,ctx)).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
});


describe("independent Standard artifact admission",()=>{
 it("requires explicit opt-in and separate secret/binding; uses the common quota and scoped binary route",async()=>{
  const {PublicQuotaStore}=await import("../src/artifact-admission");
  const values=new Map<string,unknown>();
  let tail:Promise<unknown>=Promise.resolve();
  const quota=new PublicQuotaStore({storage:{get:async(k:string)=>values.get(k),put:async(k:string,v:unknown)=>{values.set(k,v);}},blockConcurrencyWhile:<T>(fn:()=>Promise<T>)=>{const next=tail.then(fn);tail=next.catch(()=>{});return next;}} as any);
  const namespace={idFromName:(id:string)=>id,get:()=>({fetch:(url:string,init?:RequestInit)=>quota.fetch(new Request(url,init))})} as any;
  const configured={...env,STANDARD_ARTIFACT_DOWNLOADS:"true",ARTIFACT_QUOTA_KEY:"a".repeat(64),ARTIFACT_QUOTA_STORE:namespace};
  const pid="123e4567-e89b-42d3-a456-426614174001",jid="123e4567-e89b-42d3-a456-426614174004",wid="123e4567-e89b-42d3-a456-426614174003";
  const path="build/app.apk",route="/api/v1/jobs/"+jid+"/artifact-download?"+new URLSearchParams({project_id:"forge",connection_id:"circle",artifact_path:path,execution:"0"});
  const bytes=new Uint8Array([0,255,1,128]);
  const provider=vi.fn(async(input:RequestInfo|URL)=>{
   const u=new URL(String(input));
   if(u.pathname==="/api/v3/projects")return Response.json({data:[{id:pid,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
   if(u.pathname==="/api/v3/jobs/"+jid)return Response.json({data:{id:jid,references:{project:{id:pid},workflow:{id:wid}},attributes:{name:"build",outcome:"success"}}});
   if(u.pathname==="/api/v3/jobs/"+jid+"/artifacts")return Response.json({data:[{attributes:{path,url:"https://fixture.s3.amazonaws.com/app.apk",size:4,execution:0}}]});
   if(u.hostname==="fixture.s3.amazonaws.com")return new Response(bytes,{headers:{"content-length":"4"}});
   throw Error("unexpected provider");
  });vi.stubGlobal("fetch",provider);
  for(const candidate of [env,{...configured,ARTIFACT_QUOTA_KEY:"bad"},{...configured,ARTIFACT_QUOTA_STORE:undefined}]){
   expect(await (await worker.fetch(request("/api/v1/bridge"),candidate,ctx)).json()).not.toHaveProperty("artifact_download");
   expect((await worker.fetch(request(route),candidate,ctx)).status).toBe(404);
  }
  expect((await worker.fetch(request(route,"GET","wrong"),configured,ctx)).status).toBe(401);
  expect(provider).not.toHaveBeenCalled();
  expect(await (await worker.fetch(request("/api/v1/bridge"),configured,ctx)).json()).toMatchObject({artifact_download:{format:"opaque-binary-v1",range_supported:true}});
  const r=await worker.fetch(request(route),configured,ctx);expect(r.status).toBe(200);
  expect((await worker.fetch(request(route),configured,ctx)).status).toBe(429);
  expect(Array.from(new Uint8Array(await r.arrayBuffer()))).toEqual([...bytes]);
  const next=await worker.fetch(request(route),configured,ctx);expect(next.status).toBe(200);await next.arrayBuffer();
  expect(provider).toHaveBeenCalledTimes(8);
  const origin="https://bridge.example",scope={project_id:"forge",connection_id:"circle",job_id:jid,artifact_path:path,execution:0};
  const issue=(e=configured)=>worker.fetch(new Request(origin+"/artifact-transfer/ticket",{method:"POST",headers:{Origin:origin,Authorization:"Bearer web-secret","Content-Type":"application/json"},body:JSON.stringify(scope)}),e,ctx);
  const redeem=(ticket:string,e=configured)=>worker.fetch(new Request(origin+"/artifact-transfer/redeem",{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:"ticket="+ticket}),e,ctx);
  const reusedSecret={...configured,CIRCLECI_TOKEN:configured.ARTIFACT_QUOTA_KEY};
  const beforeReused=provider.mock.calls.length;expect((await issue(reusedSecret)).status).toBe(403);expect(provider.mock.calls.length).toBe(beforeReused);
  const first=await issue();expect(first.status).toBe(201);const ticket=(await first.json() as any).ticket;
  const changed={...configured,ZNECT_PROJECT_REGISTRY:registry.replace("gh/Znect-god/znect-forge","gh/Other/repo")};
  const rejected=await redeem(ticket,changed);expect(rejected.status).toBe(403);
  expect((await redeem(ticket)).status).toBe(409);
  const nextTicket=(await (await issue()).json() as any).ticket;
  const downloaded=await redeem(nextTicket);expect(downloaded.status).toBe(200);expect([...new Uint8Array(await downloaded.arrayBuffer())]).toEqual([...bytes]);
  expect(JSON.stringify([...values.values()])).not.toContain("circle-secret");expect(JSON.stringify([...values.values()])).not.toContain("web-secret");
 });
});
