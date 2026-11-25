import { describe,it,expect,vi } from "vitest";
import { probeStandard } from "../scripts/standard-runtime-probe.mjs";
const runId="123e4567-e89b-42d3-a456-426614174001",jobId="123e4567-e89b-42d3-a456-426614174002";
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
    if(url.pathname==="/api/v1/status")return Response.json({connected:true,provider_availability:"available",permissions:"read-only",project:{id:"forge"},connection:{id:"circle"}});
    if(url.pathname==="/api/v1/runs")return Response.json({runs:[{id:runId,projectId:"forge",commitMessage:"private provider log"}]});
    const identity={project:{id:"forge"},connection:{id:"circle"},run:{id:runId,projectId:"forge"}};
    if(url.pathname==="/api/v1/runs/"+runId)return Response.json({...identity,workflows:[{jobs:[{id:jobId,projectId:"forge"}]}]});
    if(url.pathname==="/api/v1/diagnostics/"+runId)return Response.json({...identity,diagnostics_summary:{incomplete:false}});
    const jobScope={job_id:jobId,project_id:"forge",connection_id:"circle",read_only:true,data_trust:"untrusted_ci_output"};
    if(url.pathname==="/api/v1/jobs/"+jobId)return Response.json({...jobScope,job:{id:jobId,projectId:"forge",steps:[{execution:2,actions:[{stepNumber:3}]}]}});
    if(url.pathname.endsWith("/tests"))return Response.json({...jobScope,results:"private test data",truncated:false});
    if(url.pathname.endsWith("/artifacts"))return Response.json({...jobScope,artifacts:[{path:"reports/test.xml",execution:2}]});
    if(url.pathname.endsWith("/logs"))return Response.json({...jobScope,step_num:3,execution:2,stream:"stderr",output:"private log data",truncated:true});
    if(url.pathname.endsWith("/artifact"))return Response.json({...jobScope,artifact_path:"reports/test.xml",execution:2,content:"private artifact data",truncated:false});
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
  it("verifies explicit run/job/log/test/artifact scope and emits metadata only",async()=>{
    const f=mockFetcher();
    const result=await probeStandard({...options,runId,jobId,step:3,execution:2,artifactPath:"reports/test.xml",artifactExecution:2},f);
    expect(result.job).toMatchObject({job_id:jobId,details_verified:true,tests_read:true,artifacts_listed:1,log_read:true,log_truncated:true,artifact_read:true});
    expect(JSON.stringify(result)).not.toMatch(/private (?:test|log|artifact|provider)/);
    expect(f).toHaveBeenCalledTimes(14);
  });
  it("rejects unobserved jobs and never reads their logs",async()=>{
    const f=mockFetcher();
    await expect(probeStandard({...options,runId,jobId:"123e4567-e89b-42d3-a456-426614174099"},f)).rejects.toThrow("not observed");
    expect(f.mock.calls.some(([url])=>url.includes("/jobs/"))).toBe(false);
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
