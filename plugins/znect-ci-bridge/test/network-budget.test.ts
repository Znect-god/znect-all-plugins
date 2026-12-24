import { afterEach, describe, expect, it, vi } from "vitest";
import { NetworkBudget } from "../src/network-budget";
import { circleV3Get } from "../src/circleci-v3";
import { fetchAllowedArtifact, readBoundedText } from "../src/security";
import { fullRunExport } from "../src/full-run-export";
import { createScopedRelayReadContext, handleReadOnlyRequest, type ReadApiEnv } from "../src/read-api";
vi.mock("../src/read-api",()=>({createScopedRelayReadContext:vi.fn(),handleReadOnlyRequest:vi.fn()}));
afterEach(()=>vi.unstubAllGlobals());
describe("shared per-operation network budget",()=>{
  it("stops an entire operation after an upstream rate limit without retrying",async()=>{
    const mock=vi.fn().mockImplementation(()=>new Response("private",{status:429,headers:{"Retry-After":"17"}}));
    vi.stubGlobal("fetch",mock);
    const budget=new NetworkBudget();
    await expect(circleV3Get("token","/api/v3/projects",budget)).rejects.toThrow("Retry after 17 seconds");
    await expect(circleV3Get("token","/api/v3/runs",budget)).rejects.toThrow("Retry after 17 seconds");
    expect(mock).toHaveBeenCalledTimes(1);
    expect(budget.snapshot()).toMatchObject({upstream_rate_limited:true,retry_after_seconds:17,limit_reached:true});
  });
  it("blocks additional upstream requests before fetch",async()=>{
    const f=vi.fn().mockImplementation(()=>Response.json({data:[]}));
    vi.stubGlobal("fetch",f);
    const b=new NetworkBudget({requests:1,bytes:100,ms:60_000});
    await circleV3Get("test-token","/api/v3/projects",b);
    await expect(circleV3Get("test-token","/api/v3/projects",b)).rejects.toThrow("network budget reached (requests)");
    expect(f).toHaveBeenCalledTimes(1);
    expect(b.snapshot()).toMatchObject({requests_used:1,limit_reached:true,reason:"requests"});
  });
  it("counts redirect hops within the same request budget",async()=>{
    const f=vi.fn().mockImplementation(()=>new Response(null,{status:302,headers:{Location:"https://demo.circle-artifacts.com/next"}}));
    vi.stubGlobal("fetch",f);
    const b=new NetworkBudget({requests:1,bytes:100,ms:60_000});
    await expect(fetchAllowedArtifact(new URL("https://demo.circle-artifacts.com/start"),3,b)).rejects.toThrow("network budget reached (requests)");
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("shares buffered bytes across separate responses",async()=>{
    const b=new NetworkBudget({requests:10,bytes:5,ms:60_000});
    expect(await readBoundedText(new Response("abc"),10,b)).toEqual({text:"abc",truncated:false});
    expect(await readBoundedText(new Response("defg"),10,b)).toEqual({text:"de",truncated:true});
    expect(b.snapshot()).toMatchObject({buffered_bytes:5,limit_reached:true,reason:"bytes"});
  });
  it("fails closed at deadline without starting a fetch",async()=>{
    let clock=100;
    const b=new NetworkBudget({requests:10,bytes:100,ms:20},()=>clock);
    clock=120;
    const f=vi.fn();vi.stubGlobal("fetch",f);
    await expect(circleV3Get("test-token","/api/v3/projects",b)).rejects.toThrow("network budget reached (deadline)");
    expect(f).not.toHaveBeenCalled();
  });
});

describe("comparison phase budgets",()=>{
  it("isolates local caps while accounting for both phases at the parent",()=>{
    const parent=new NetworkBudget({requests:4,bytes:10,ms:60000});
    const first=parent.forkHalf();first.begin();first.begin();first.consumeBytes(5);
    expect(()=>first.begin()).toThrow();expect(()=>first.consumeBytes(1)).toThrow();
    expect(first.snapshot().limit_reached).toBe(true);
    const second=parent.forkHalf();second.begin();second.begin();second.consumeBytes(5);
    expect(parent.snapshot()).toMatchObject({requests_used:4,buffered_bytes:10});
    expect(()=>parent.begin()).toThrow();
  });
  it("shares upstream throttling and the hard aggregate deadline",async()=>{
    let clock=100;const parent=new NetworkBudget({requests:4,bytes:10,ms:100},()=>clock);
    const first=parent.forkHalf();clock=150;expect(()=>first.begin()).toThrow("deadline");
    const second=parent.forkHalf();second.begin();clock=200;expect(()=>second.begin()).toThrow("deadline");
    const other=new NetworkBudget();const phase=other.forkHalf();
    const mock=vi.fn().mockImplementation(()=>new Response("private",{status:429,headers:{"Retry-After":"17"}}));
    vi.stubGlobal("fetch",mock);
    await expect(circleV3Get("token","/api/v3/projects",phase)).rejects.toThrow("Retry after 17 seconds");
    await expect(circleV3Get("token","/api/v3/runs",other.forkHalf())).rejects.toThrow("Retry after 17 seconds");
    expect(mock).toHaveBeenCalledTimes(1);
    expect(other.snapshot()).toMatchObject({upstream_rate_limited:true,retry_after_seconds:17});
  });
});

describe("monotonic report and provider deadlines",()=>{
  it("does not extend the shared provider deadline after wall-clock rollback",()=>{
    let wall=100000,monotonic=10;
    const w=vi.spyOn(Date,"now").mockImplementation(()=>wall),m=vi.spyOn(performance,"now").mockImplementation(()=>monotonic);
    try{
      const budget=new NetworkBudget({requests:5,bytes:1000,ms:20});
      budget.begin();wall-=50000;monotonic=31;
      expect(budget.snapshot().reason).toBe("deadline");expect(()=>budget.begin()).toThrow("deadline");
      expect(budget.snapshot().requests_used).toBe(1);
    }finally{w.mockRestore();m.mockRestore();}
  });
  it("never reopens an operation after a nonfinite or backwards injected clock",()=>{
    for(const bad of [NaN,99]){
      let clock=100;const b=new NetworkBudget({requests:10,bytes:100,ms:100},()=>clock);b.begin();clock=bad;
      expect(b.snapshot().reason).toBe("deadline");expect(()=>b.begin()).toThrow("deadline");
      clock=101;expect(()=>b.begin()).toThrow("deadline");expect(b.snapshot().requests_used).toBe(1);
    }
  });
  it("supports fractional monotonic timestamps without invalid platform timeout arguments",()=>{
    let clock=0.25;const b=new NetworkBudget({requests:5,bytes:1000,ms:20},()=>clock);clock=1.1;
    expect(b.begin()).toBeInstanceOf(AbortSignal);expect(b.bodySignal()).toBeInstanceOf(AbortSignal);expect(b.snapshot().requests_used).toBe(1);
  });
  it("refreshes revoked private report lease on monotonic elapsed time despite wall-clock rollback",async()=>{
    let wall=100000,monotonic=0;
    const w=vi.spyOn(Date,"now").mockImplementation(()=>wall),m=vi.spyOn(performance,"now").mockImplementation(()=>monotonic);
    try{
      const runId="00000000-0000-4000-8000-000000000001";
      vi.mocked(createScopedRelayReadContext).mockReturnValue({scope:{},adapter:{getRun:async()=>{wall-=50000;monotonic=6000;return {id:runId,projectId:"project-one",providerPhase:"ended",status:"failed",branch:"main",commitSha:"a".repeat(40)};}}} as unknown as ReturnType<typeof createScopedRelayReadContext>);
      const check=vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false),release=vi.fn().mockResolvedValue(undefined);
      const req=new Request("https://bridge.example/api/v1/runs/"+runId+"/report-export?project_id=project-one&connection_id=connection-one");
      const env={logExportAdmission:async()=>({signal:new AbortController().signal,check,reserve:async()=>{},release})} as unknown as ReadApiEnv;
      const response=await fullRunExport(req,env);
      expect(response.status).toBe(401);expect(check).toHaveBeenCalledTimes(2);
      expect(handleReadOnlyRequest).not.toHaveBeenCalled();expect(release).toHaveBeenCalledTimes(1);
    }finally{w.mockRestore();m.mockRestore();}
  });
});

 
describe("trusted monotonic owner provider request cap",()=>{
 it("narrows the cumulative dispatch budget without widening or reopening",()=>{
  const b=new NetworkBudget({requests:6,bytes:100,ms:60000});
  b.begin();expect(b.restrictRequests(3)).toEqual({max_provider_requests:3});expect(b.snapshot().max_requests).toBe(3);
  expect(()=>b.restrictRequests(4)).toThrow("Invalid internal network request restriction.");
  b.begin();b.begin();expect(()=>b.begin()).toThrow(/requests/);expect(b.snapshot().requests_used).toBe(3);
 });
 it("zero and already-spent caps fail closed, parent limit still applies",()=>{
  const b=new NetworkBudget({requests:6,bytes:100,ms:60000});b.begin();b.begin();
  expect(()=>b.restrictRequests(1)).toThrow(/requests/);expect(b.snapshot().max_requests).toBe(1);expect(()=>b.begin()).toThrow(/requests/);
  const p=new NetworkBudget({requests:6,bytes:100,ms:60000}),c=p.forkHalf();c.begin();c.begin();p.restrictRequests(2);expect(()=>c.begin()).toThrow(/requests/);
 });
});
