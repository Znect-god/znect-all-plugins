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


describe("E3 explicit v2 transport",()=>{
  function provider(body:()=>Response,foreign=false){
    return vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      expect(init?.method).toBe("GET");
      const url=new URL(String(input));
      if(url.pathname==="/api/v3/projects")return Response.json({data:[{id:projectId,attributes:{slug:"gh/example/fixture"}}]});
      if(url.pathname==="/api/v3/jobs/"+jobId)return Response.json({data:{id:jobId,references:{project:{id:foreign?"123e4567-e89b-42d3-a456-426614174999":projectId},workflow:{id:workflowId}},attributes:{name:"build",outcome:"failed"}}});
      if(url.pathname==="/api/v3/jobs/"+jobId+"/stdout")return body();
      throw Error("unexpected provider call");
    });
  }
  it("streams a full 25 MiB synthetic response through authenticated REST, preserves v1 default",async()=>{
    const cap=25*1024*1024,enc=new TextEncoder(),block=enc.encode(("progress "+"x".repeat(118)+"\n").repeat(256)),last=enc.encode("\ncontext deadline exceeded\n");
    const mock=provider(()=>{let n=0,finished=false;return new Response(new ReadableStream<Uint8Array>({pull(c){
      if(n+block.length+last.length<=cap){n+=block.length;c.enqueue(block);}
      else if(!finished){finished=true;c.enqueue(enc.encode("x".repeat(cap-n-last.length)+"\ncontext deadline exceeded\n"));}
      else c.close();
    }},{highWaterMark:0}));});
    vi.stubGlobal("fetch",mock);
    const r=await call("view=scan&log_version=2&max_chars=12000");expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({log_view_version:2,source_bytes_read:cap,source_byte_cap:cap,source_truncated:false,diagnostic_matches:{timeout:{count:1}},network_budget:{max_buffered_bytes:27*1024*1024,requests_used:3}});
    expect(mock).toHaveBeenCalledTimes(3);
    const legacy=await call("view=scan&max_chars=1000");expect(legacy.status).toBe(200);expect(await legacy.json()).toMatchObject({log_view_version:1,source_byte_cap:7*1024*1024,source_truncated:true});
  },30000);
  it("requires explicit version and keeps v1 coordinates bounded before any provider call",async()=>{
    const mock=vi.fn();vi.stubGlobal("fetch",mock);
    for(const q of ["log_version=2","view=scan&log_version=1","view=scan&log_version=2&log_version=2","view=range&start_line=9000000","view=range&log_version=2&offset=2"]){expect((await call(q)).status).toBe(400);}
    expect((await call("view=scan&log_version=2",null)).status).toBe(401);expect(mock).not.toHaveBeenCalled();
  });
  it("returns fixed safe 413 for overlong lines and denies foreign scope",async()=>{
    const mock=provider(()=>new Response("x".repeat(65537)));vi.stubGlobal("fetch",mock);
    const r=await call("view=scan&log_version=2");expect(r.status).toBe(413);expect(await r.json()).toMatchObject({error:expect.stringContaining("overlong line")});
    const foreign=provider(()=>new Response("PRIVATE BODY"),true);vi.stubGlobal("fetch",foreign);
    expect((await call("view=scan&log_version=2")).status).toBe(502);expect(foreign).toHaveBeenCalledTimes(2);
  });
  it("preserves typed rate limiting and explicit snapshot continuation",async()=>{
    const mock=provider(()=>new Response("first\n😀second\n"+"x".repeat(300)));vi.stubGlobal("fetch",mock);
    const a=await (await call("view=range&log_version=2&max_chars=256")).json();
    const b=await (await call("view=range&log_version=2&max_chars=256&offset="+a.next_offset+"&snapshot="+a.snapshot)).json();
    expect(a.output+b.output).toBe("first\n😀second\n"+"x".repeat(300));
    const wrong=await call("view=range&log_version=2&snapshot="+"0".repeat(64));expect(wrong.status).toBe(409);
    vi.stubGlobal("fetch",provider(()=>new Response("PRIVATE",{status:429,headers:{"retry-after":"17"}})));
    const limited=await call("view=scan&log_version=2");expect(limited.status).toBe(429);expect(limited.headers.get("retry-after")).toBe("17");expect(await limited.text()).not.toContain("PRIVATE");
  });
});


it("refuses a v2 projection whose final privacy check changes normalized output instead of returning wrong coordinates",async()=>{
  // The token is also a substring of the generated redaction marker.
  // A second replacement would invalidate the snapshot/offset contract.
  const env2={...env,CIRCLECI_TOKEN:"REDACTED"};
  const mock=vi.fn(async(input:RequestInfo|URL)=>{
    const u=new URL(String(input));
    if(u.pathname==="/api/v3/projects")return Response.json({data:[{id:projectId,attributes:{slug:"gh/example/fixture"}}]});
    if(u.pathname==="/api/v3/jobs/"+jobId)return Response.json({data:{id:jobId,references:{project:{id:projectId},workflow:{id:workflowId}},attributes:{name:"build",outcome:"failed"}}});
    return new Response("REDACTED\n");
  });
  vi.stubGlobal("fetch",mock);
  const r=await worker.fetch(new Request("https://bridge.example/api/v1/jobs/"+jobId+"/logs?project_id=fixture&connection_id=fixture-circleci&step_num=1&view=range&log_version=2",{headers:{authorization:"Bearer web-test-token"}}),env2,ctx);
  expect(r.status).toBe(413);expect(await r.json()).toEqual({error:"Streaming projection cannot preserve safe coordinates."});
});

describe("whole-log Web export",()=>{
 const runId="123e4567-e89b-42d3-a456-426614174001",url="https://bridge.example/api/v1/jobs/"+jobId+"/log-export?project_id=fixture&connection_id=fixture-circleci&run_id="+runId+"&workflow_id="+workflowId+"&step_num=1&execution=0&stream=stdout";
 function provider(text:string,foreign=false){
  return vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   expect(init?.method).toBe("GET");const u=new URL(String(input)),path=u.pathname;
   if(path==="/api/v3/projects")return Response.json({data:[{id:projectId,attributes:{slug:"gh/example/fixture"}}]});
   const run={id:runId,references:{project:{id:projectId}},attributes:{phase:"ended",current_outcome:"failed"}};
   if(path==="/api/v3/runs")return Response.json({data:[run],page:{next:null}});
   if(path==="/api/v3/runs/"+runId)return Response.json({data:run});
   if(path==="/api/v3/workflows")return Response.json({data:[{id:workflowId,references:{run:{id:runId}},attributes:{name:"build"}}],page:{next:null}});
   const job={id:jobId,references:{project:{id:projectId},workflow:{id:workflowId}},attributes:{name:"build",phase:"completed",outcome:"failed"}};
   if(path==="/api/v3/jobs")return Response.json({data:foreign?[]:[job],page:{next:null}});
   if(path==="/api/v3/jobs/"+jobId)return Response.json({data:{...job,attributes:{...job.attributes,parallel_executions:[[{name:"build",num:1,phase:"completed",type:"run",outcome:"failed"}]]}}});
   if(path==="/api/v3/jobs/"+jobId+"/stdout")return new Response(text);
   throw Error("unexpected provider call");
  });
 }
 function access(){
  const reserve=vi.fn(async(_bytes:number)=>{}),release=vi.fn(async()=>{}),check=vi.fn(async()=>true);
  const admission=vi.fn(async(signal:AbortSignal)=>({signal,reserve,release,check}));
  const request=(suffix="",token="web-test-token",enabled=true)=>worker.fetch(new Request(url+suffix,{headers:{authorization:"Bearer "+token}}),{...env,...(enabled?{logExportAdmission:admission}:{})},ctx);
  return {reserve,release,check,admission,request};
 }
 it("delivers a single normalized provider response with exact scope and shared lease, including 20 MiB",async()=>{
  const size=20*1024*1024,pattern="progress 0123456789\n",tail="😀\n",n=size-new TextEncoder().encode(tail).length;
  const raw=pattern.repeat(Math.ceil(n/pattern.length)).slice(0,n)+tail;
  const mock=provider(raw);vi.stubGlobal("fetch",mock);const a=access(),r=await a.request();
  expect(r.status).toBe(200);expect(r.headers.get("x-znect-log-format")).toBe("observed-log-export-v1");expect(r.headers.get("x-znect-log-run")).toBe(runId);
  expect(r.headers.get("x-znect-log-bytes")).toBe(String(size));expect(await r.text()).toBe(raw);
  expect(a.reserve).toHaveBeenCalledWith(size);expect(a.release).toHaveBeenCalledTimes(1);
  expect(mock.mock.calls.filter(([u])=>new URL(String(u)).pathname.endsWith("/stdout"))).toHaveLength(1);
 },60000);
 it("blocks missing authorization, disabled capability and foreign run inventory before reading logs",async()=>{
  const mock=provider("private",true);vi.stubGlobal("fetch",mock);const a=access();
  expect((await a.request("","bridge-test-token")).status).toBe(401);
  expect((await a.request("","web-test-token",false)).status).toBe(404);
  expect((await a.request("&run_id="+runId)).status).toBe(400);expect(mock).not.toHaveBeenCalled();
  expect((await a.request()).status).toBe(404);expect(a.release).toHaveBeenCalledTimes(1);
  expect(mock.mock.calls.some(([u])=>new URL(String(u)).pathname.endsWith("/stdout"))).toBe(false);
 });
 it("redacts known credentials and refuses a revoked or unreservable export",async()=>{
  const mock=provider("start circle-test-token\n");vi.stubGlobal("fetch",mock);const a=access(),r=await a.request();
  expect(r.status).toBe(200);expect(await r.text()).toBe("start [REDACTED]\n");
  const b=access();b.check.mockResolvedValue(false);expect((await b.request()).status).toBe(401);expect(b.reserve).not.toHaveBeenCalled();expect(b.release).toHaveBeenCalledTimes(1);
 });
});
