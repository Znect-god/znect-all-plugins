import {describe,it,expect} from "vitest";
// @ts-expect-error engineering JS helper
import {probeTwoProjects} from "../scripts/two-project-live-probe.mjs";
const scopes=[{project_id:"first-app",connection_id:"circleci"},{project_id:"second-app",connection_id:"circleci"}];
const ids=["11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222"];
const opts={origin:"https://bridge.example.invalid",token:"fixture-only",scopes,expectedSha:"a".repeat(40)};
function fixture({wrongRuntime=false,wrongDenial=false,empty=false}={}){
  const calls:string[]=[];
  const fetcher=async(input:string,init:RequestInit)=>{
    const u=new URL(input), auth=(init.headers as Record<string,string>).Authorization;
    calls.push(u.pathname);
    expect(u.origin).toBe(opts.origin);expect(init.method).toBe("GET");expect(init.redirect).toBe("error");
    const reply=(obj:unknown,status=200)=>new Response(JSON.stringify(obj),{status});
    if(u.pathname==="/health"){expect(auth).toBeUndefined();return reply({service:"znect-ci-bridge",edition:wrongRuntime?"combined":"standard",mode:"read-only",status:"ok"});}
    if(u.pathname==="/mcp")return reply({},404);
    if(!auth)return reply({},401);
    if(u.pathname.endsWith("/runtime"))return reply({edition:"standard",mcp_enabled:false,registry_status:"configured",configured_source_sha:opts.expectedSha,configuration:{circleci_token_present:true,api_rate_limiter_binding_present:true,event_store_binding_present:true}});
    if(u.pathname.endsWith("/projects"))return reply({projects:scopes.map(s=>({id:s.project_id,connections:[{id:s.connection_id,provider:"circleci"}]}))});
    const i=scopes.findIndex(s=>s.project_id===u.searchParams.get("project_id")),p={id:scopes[i].project_id},c={id:"circleci"},run={id:ids[i],projectId:p.id,status:"failed"};
    if(u.pathname.endsWith("/status"))return reply({project:p,connection:c,connected:true,provider_availability:"available",permissions:"read-only"});
    if(u.pathname.endsWith("/runs"))return reply({runs:empty?[]:[run]});
    if(u.pathname.endsWith(ids[i]))return reply({project:p,connection:c,run,diagnostics_mode:"observed",read_only:true,diagnostics_summary:{incomplete:i===1},workflows:[]});
    return reply({code:wrongDenial?"diagnostics_run_failed":"diagnostics_run_ownership"},502);
  };
  return {fetcher,calls};
}
describe("two-project live operator probe (mock HTTP)",()=>{
  it("verifies both scopes and explicit ownership denial without inventing log completeness",async()=>{
    const f=fixture();const r=await probeTwoProjects(opts,f.fetcher);
    expect(r.provider_reads).toBe("passed");expect(r.cross_scope_run_denial).toBe("passed");
    expect(r.full_log_acceptance).toBe(false);expect(r.deployment_proven).toBe(false);
    expect(r.projects.map((p:{diagnostics_complete:boolean})=>p.diagnostics_complete)).toEqual([true,false]);
  });
  it("never sends token to wrong runtime",async()=>{const f=fixture({wrongRuntime:true});await expect(probeTwoProjects(opts,f.fetcher)).rejects.toThrow("wrong_runtime");expect(f.calls).toEqual(["/health"]);});
  it("does not mistake generic upstream failure for isolation",async()=>{const f=fixture({wrongDenial:true});await expect(probeTwoProjects(opts,f.fetcher)).rejects.toThrow("cross_scope_denial_not_proven");});
  it("does not count empty runs as tested",async()=>{const f=fixture({empty:true});await expect(probeTwoProjects(opts,f.fetcher)).rejects.toThrow("no_existing_run");});
  it("rejects duplicated scopes",async()=>{const f=fixture();await expect(probeTwoProjects({...opts,scopes:[scopes[0],scopes[0]]},f.fetcher)).rejects.toThrow("invalid_scopes");expect(f.calls).toEqual([]);});
});
