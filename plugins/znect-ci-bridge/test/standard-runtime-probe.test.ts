import { describe,it,expect,vi } from "vitest";
import { probeStandard } from "../scripts/standard-runtime-probe.mjs";
const options={origin:"https://bridge.example",token:"test-private-token",projectId:"forge",connectionId:"circle",expectedSha:"a".repeat(40)};
function mockFetcher(){
  return vi.fn(async(input:string,init:RequestInit)=>{
    const url=new URL(input);
    const auth=new Headers(init.headers).get("authorization");
    expect(init.method).toBe("GET");expect(init.redirect).toBe("error");
    if(url.pathname==="/health"){expect(auth).toBeNull();return Response.json({service:"znect-ci-bridge",edition:"standard",mode:"read-only"});}
    if(url.pathname==="/mcp"){expect(auth).toBeNull();return new Response(null,{status:404});}
    if(url.pathname==="/api/v1/runtime"&&!auth)return new Response(null,{status:401});
    expect(auth).toBe("Bearer test-private-token");
    if(url.pathname==="/api/v1/runtime")return Response.json({edition:"standard",mcp_enabled:false,registry_status:"configured",configured_source_sha:"a".repeat(40),configuration:{circleci_token_present:true,api_rate_limiter_binding_present:true,webhook_secret_present:true,event_store_binding_present:true}});
    if(url.pathname==="/api/v1/projects")return Response.json({projects:[{id:"forge",connections:[{id:"circle",provider:"circleci"}]}]});
    if(url.pathname==="/api/v1/status")return Response.json({connected:true,provider_availability:"available",permissions:"read-only"});
    if(url.pathname==="/api/v1/runs")return Response.json({runs:[{id:"test",commitMessage:"private provider log"}]});
    throw Error("unexpected path");
  });
}
describe("operator Standard runtime probe",()=>{
  it("uses only approved GETs and outputs redacted verification metadata, not deployment proof",async()=>{
    const f=mockFetcher();const result=await probeStandard(options,f);
    expect(result).toMatchObject({edition:"standard",configured_sha_matches:true,deployment_proven:false,provider_read_probe:"passed",runs_returned:1,webhook_configured:true,webhook_delivery_verified:false,diagnostics:null});
    expect(JSON.stringify(result)).not.toContain("private provider log");expect(JSON.stringify(result)).not.toContain(options.token);
    expect(f).toHaveBeenCalledTimes(7);
  });
  it("does not send credentials to an old or unexpected Worker",async()=>{
    const f=vi.fn(async()=>Response.json({service:"znect-ci-bridge",status:"ok",mode:"read-only"}));
    await expect(probeStandard(options,f)).rejects.toThrow("refusing to send a token");
    expect(f).toHaveBeenCalledTimes(1);
    expect(new Headers(f.mock.calls[0][1]?.headers).has("authorization")).toBe(false);
  });
  it("refuses non-HTTPS remote destinations and URL credentials",async()=>{
    const f=vi.fn();
    for(const origin of ["http://bridge.example","https://user:pass@bridge.example","https://bridge.example/?token=x"])await expect(probeStandard({...options,origin},f)).rejects.toThrow();
    expect(f).not.toHaveBeenCalled();
  });
});
