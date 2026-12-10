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

describe("single-lease full-run report export",()=>{
 const runId="123e4567-e89b-42d3-a456-426614174001",job2="123e4567-e89b-42d3-a456-426614174004";
 const target="https://bridge.example/api/v1/runs/"+runId+"/report-export?project_id=fixture&connection_id=fixture-circleci";
 function fixture({foreign=false,partial=false,large=false,denied=false,expired=false,actions=11,legacyCatalog=false,catalogMismatch=false}={}){
  const tail="😀\n",pattern="progress 0123456789\n",n=20*1024*1024-new TextEncoder().encode(tail).length;
  const big=large?pattern.repeat(Math.ceil(n/pattern.length)).slice(0,n)+tail:"build completed\n";
  const run={id:runId,references:{project:{id:projectId}},attributes:{phase:"ended",current_outcome:"failed"}};
  const calls:string[]=[];
  const job=(j:string)=>({id:j,references:{project:{id:foreign&&j===job2?jobId:projectId},workflow:{id:workflowId}},attributes:{name:"build",phase:"completed",outcome:j===jobId?"failed":"success"}});
  const provider=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   expect(init?.method).toBe("GET");const u=new URL(String(input)),p=u.pathname;calls.push(p);
   if(p==="/api/v3/projects")return Response.json({data:[{id:projectId,attributes:{slug:"gh/example/fixture"}}]});
   if(p==="/api/v3/runs")return Response.json({data:[run],page:{next:null}});
   if(p==="/api/v3/runs/"+runId)return Response.json({data:run});
   if(p==="/api/v3/workflows")return Response.json({data:[{id:workflowId,references:{run:{id:runId}},attributes:{name:"build"}}],page:{next:null}});
   if(p==="/api/v3/jobs")return Response.json({data:[job(jobId),job(job2)],page:{next:null}});
   if(legacyCatalog&&p==="/api/v2/jobs/"+jobId)return Response.json({id:jobId,project_id:projectId,job_number:123});
   if(legacyCatalog&&p==="/api/v2/project/gh/example/fixture/job/123")return Response.json({number:123,project:{slug:"gh/example/fixture"},latest_workflow:{id:workflowId}});
   if(legacyCatalog&&p==="/api/v2/project/gh/example/fixture/123/artifacts")return Response.json({items:[{path:catalogMismatch?"foreign.json":"reports/summary.json",node_index:0,url:"https://fixture.s3.amazonaws.com/verified?signature=private"}],next_page_token:null});
   const m=/^\/api\/v3\/jobs\/([^/]+)(?:\/(stdout|stderr|tests|artifacts))?$/.exec(p);
   if(!m||![jobId,job2].includes(m[1]))throw Error("unexpected provider call");
   const [_,j,op]=m;
   if(!op)return Response.json({data:{...job(j),attributes:{...job(j).attributes,parallel_executions:[Array.from({length:j===jobId?actions:1},(_,i)=>({name:"step "+i,num:i,phase:"completed",type:"run",outcome:j===jobId?"failed":"success"}))]}}});
   if(op==="stdout")return new Response(j===jobId&&u.searchParams.get("filter[step_num]")==="0"?big:"done circle-test-token\n");
   if(op==="stderr")return new Response("");
   if(op==="tests")return new Response('{"name":"fixture","result":"success"}\n');
   if(legacyCatalog&&j===jobId)return Response.json({data:[{attributes:{path:"reports/summary.json",execution:0,url:"https://fixture.s3.amazonaws.com/source?signature=private"}}]});
   return Response.json({data:[],...(partial?{}:{page:{next:null}})});
  });
  vi.stubGlobal("fetch",provider);
  const reserve=vi.fn(async(_bytes:number)=>{if(denied)throw new Error("quota denied");}),release=vi.fn(async()=>{}),check=vi.fn(async()=>!expired);
  const admission=vi.fn(async(signal:AbortSignal)=>({signal,reserve,release,check}));
  const request=(suffix="",token="web-test-token",enabled=true)=>worker.fetch(new Request(target+suffix,{headers:{authorization:"Bearer "+token}}),{...env,...(enabled?{logExportAdmission:admission}:{})},ctx);
  return {request,provider,calls,big,reserve,release,check,admission};
 }
 it("collects 24 streams across successful and failed jobs, including 20 MiB, with exactly one lease",async()=>{
  const f=fixture({large:true}),r=await f.request();
  expect(r.status).toBe(200);
  expect(r.headers.get("x-znect-report-format")).toBe("observed-run-export-v1");
  expect(r.headers.get("x-znect-report-run")).toBe(runId);
  const body=await r.text(),bytes=new TextEncoder().encode(body);
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
  expect(r.headers.get("x-znect-report-sha256")).toBe(digest);expect(r.headers.get("x-znect-report-bytes")).toBe(String(bytes.length));
  const result=JSON.parse(body);
  expect(result).toMatchObject({status:"observed_collection_complete",report_transport:"authorized_web_report_v1",provider_full_log_verified:false,artifact_contents_verified:false,coverage:{jobs_observed:2,jobs_read:2,actions_observed:12,streams_read:24}});
  expect(result.jobs[0].actions[0].streams[0].text).toBe(f.big);
  expect(body).not.toContain("circle-test-token");expect(body).toContain("[REDACTED]");
  expect(f.calls.filter(x=>/\/(?:stdout|stderr)$/.test(x))).toHaveLength(24);
  expect(f.admission).toHaveBeenCalledTimes(1);expect(f.reserve).toHaveBeenCalledExactlyOnceWith(bytes.length);expect(f.release).toHaveBeenCalledTimes(1);
 },60000);
 it("includes a one-item unpaged provider catalog only after exact legacy corroboration",async()=>{
  const f=fixture({actions:1,legacyCatalog:true}),r=await f.request();
  expect(r.status).toBe(200);const body=await r.text(),report=JSON.parse(body);
  expect(report.status).toBe("observed_collection_complete");
  expect(report.jobs[0].artifacts).toMatchObject({observed_count:1,inventory_verified:true,contents_read:false,entries:[{path:"reports/summary.json",execution:0,job_id:jobId,workflow_id:workflowId,run_id:runId}]});
  expect(body).not.toContain("signature=private");expect(f.admission).toHaveBeenCalledTimes(1);expect(f.calls.filter(x=>x.startsWith("/api/v2/"))).toHaveLength(3);
  const mismatch=fixture({actions:1,legacyCatalog:true,catalogMismatch:true}),bad=await mismatch.request();
  expect(bad.status).toBe(502);expect(bad.headers.get("x-znect-report-sha256")).toBeNull();expect(mismatch.reserve).not.toHaveBeenCalled();
 });
 it("denies unknown scope, unauthorized/disabled route, and duplicate identity before upstream",async()=>{
  const f=fixture();
  expect((await f.request("","bridge-test-token")).status).toBe(401);
  expect((await f.request("","web-test-token",false)).status).toBe(404);
  expect((await f.request("&project_id=fixture")).status).toBe(400);
  expect((await f.request("&anything=foreign")).status).toBe(400);
  expect(f.provider).not.toHaveBeenCalled();expect(f.admission).not.toHaveBeenCalled();
 });
 it("refuses foreign inventory and revoked or unreservable delivery without a report body",async()=>{
  for(const opts of [{foreign:true},{expired:true},{denied:true,actions:1}]){
   const f=fixture(opts),r=await f.request();
   expect(r.ok).toBe(false);expect(r.headers.get("x-znect-report-sha256")).toBeNull();expect(await r.text()).not.toContain("observed_collection_complete");expect(f.release).toHaveBeenCalledTimes(1);
   if(opts.foreign||opts.expired)expect(f.reserve).not.toHaveBeenCalled();
  }
 });
});
