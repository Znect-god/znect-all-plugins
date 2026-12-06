import {afterEach,describe,expect,it,vi} from "vitest";
import worker from "../src/index";
const projectId="123e4567-e89b-42d3-a456-426614174000",jobId="123e4567-e89b-42d3-a456-426614174003",workflowId="123e4567-e89b-42d3-a456-426614174002";
const env={CIRCLECI_TOKEN:"circle-test-token",MCP_ACCESS_TOKEN:"bridge-test-token",WEB_ACCESS_TOKEN:"web-test-token",
  ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:"fixture",name:"Fixture",repositories:[{fullName:"example/fixture"}],components:[],connections:[{id:"fixture-circleci",provider:"circleci",projectSlug:"gh/example/fixture"}]}]}),
  MCP_RATE_LIMITER:{limit:async()=>({success:true})}};
const ctx={} as ExecutionContext;
const call=(query:string,token:string|null="web-test-token")=>worker.fetch(new Request("https://bridge.example/api/v1/jobs/"+jobId+"/logs?project_id=fixture&connection_id=fixture-circleci&step_num=1&"+query,{headers:token?{authorization:"Bearer "+token}:{}}),env,ctx);
afterEach(()=>vi.unstubAllGlobals());
describe("large log opt-in transport",()=>{
  function provider(raw:string,foreign=false,rateLimit=false){
    return vi.fn().mockImplementation(async(input:RequestInfo|URL,init?:RequestInit)=>{
      expect(init?.method).toBe("GET");
      const url=new URL(String(input));
      if(url.pathname==="/api/v3/projects")return Response.json({data:[{id:projectId,attributes:{slug:"gh/example/fixture"}}]});
      if(url.pathname==="/api/v3/jobs/"+jobId)return Response.json({data:{id:jobId,references:{project:{id:foreign?"123e4567-e89b-42d3-a456-426614174999":projectId},workflow:{id:workflowId}},attributes:{name:"build",outcome:"failed"}}});
      if(url.pathname==="/api/v3/jobs/"+jobId+"/stdout")return rateLimit?new Response("private response",{status:429,headers:{"Retry-After":"17"}}):new Response(raw);
      throw Error("unexpected provider call");
    });
  }
  it("finds late timeout with scoped GETs; legacy head remains unchanged and secrets are redacted",async()=>{
    const raw="progress line\n".repeat(100000)+"warning: circle-test-token\ncontext deadline exceeded\n";
    const mock=provider(raw);vi.stubGlobal("fetch",mock);
    const legacy=await call("max_chars=40000");expect(legacy.status).toBe(200);
    expect(await legacy.json()).toMatchObject({truncated:true});
    const scan=await call("view=scan&max_chars=40000");expect(scan.status).toBe(200);
    const body=await scan.text();expect(body).not.toContain("circle-test-token");
    expect(JSON.parse(body)).toMatchObject({coverage:"provider_response_eof",source_truncated:false,
      observed_lines:100002,diagnostic_matches:{timeout:{last_line:100002,count:1}}});
    expect(mock).toHaveBeenCalledTimes(6);
  });
  it("rejects unauthorized and malformed views before provider reads",async()=>{
    const mock=vi.fn();vi.stubGlobal("fetch",mock);
    expect((await call("view=scan",null)).status).toBe(401);
    expect((await call("view=range&offset=1")).status).toBe(400);
    expect((await call("view=scan&search=x&search=y")).status).toBe(400);
    expect(mock).not.toHaveBeenCalled();
  });
  it("rejects foreign job and propagates 429 without retry or private provider text",async()=>{
    const foreign=provider("",true);vi.stubGlobal("fetch",foreign);
    expect((await call("view=scan")).status).toBe(502);
    expect(foreign).toHaveBeenCalledTimes(2);
    const limited=provider("",false,true);vi.stubGlobal("fetch",limited);
    const response=await call("view=scan");expect(response.status).toBe(429);expect(response.headers.get("retry-after")).toBe("17");
    expect(await response.text()).not.toContain("private response");expect(limited).toHaveBeenCalledTimes(3);
  });
});
