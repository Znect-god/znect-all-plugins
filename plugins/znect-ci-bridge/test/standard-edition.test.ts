import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/standard";
const registry=JSON.stringify({version:1,projects:[{id:"forge",name:"Forge",repositories:[{fullName:"Znect-god/znect-forge"}],components:[],connections:[{id:"circle",provider:"circleci",projectSlug:"gh/Znect-god/znect-forge"}]}]});
const env={CIRCLECI_TOKEN:"circle-secret",WEB_ACCESS_TOKEN:"web-secret",CIRCLECI_WEBHOOK_SECRET:"hook-secret",ZNECT_PROJECT_REGISTRY:registry,API_RATE_LIMITER:{limit:async()=>({success:true})},EVENT_STORE:undefined as any};
const ctx={} as ExecutionContext;
const request=(path:string,method="GET",token="web-secret")=>new Request("https://bridge.example"+path,{method,headers:{authorization:"Bearer "+token}});
afterEach(()=>vi.unstubAllGlobals());
describe("independent Standard transport",()=>{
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
