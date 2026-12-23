import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { handleReadOnlyRequest, createScopedRelayReadContext } from "../src/read-api";
import { NetworkBudget } from "../src/network-budget";

const TEST_REGISTRY = JSON.stringify({ version: 1, projects: [{ id: "znect-forge", name: "Znect Forge", repositories: [{ fullName: "Znect-god/znect-forge" }], components: [], connections: [{ id: "forge-circleci", provider: "circleci", projectSlug: "gh/Znect-god/znect-forge" }] }] });
const env = {
  CIRCLECI_TOKEN: "circle-test-token",
  MCP_ACCESS_TOKEN: "bridge-test-token",
  WEB_ACCESS_TOKEN: "web-test-token",
  ZNECT_PROJECT_REGISTRY: TEST_REGISTRY,
  MCP_RATE_LIMITER: { limit: async () => ({ success: true }) }
};
const ctx = {} as ExecutionContext;
const runId = "123e4567-e89b-42d3-a456-426614174001";
const workflowId = "123e4567-e89b-42d3-a456-426614174002";
const jobId = "123e4567-e89b-42d3-a456-426614174003";

afterEach(() => vi.unstubAllGlobals());

describe("Read-only browser API run details", () => {
  it("reads scoped granular job diagnostics and refuses binary paths before any upstream request",async()=>{
    const projectId="123e4567-e89b-42d3-a456-426614174000";
    const fetchMock=vi.fn().mockImplementation(async(input:RequestInfo|URL,init?:RequestInit)=>{
      expect(init?.method).toBe("GET");
      const url=new URL(String(input));
      if(url.pathname==="/api/v3/projects")return Response.json({data:[{id:projectId,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
      if(url.pathname==="/api/v3/jobs/"+jobId)return Response.json({data:{id:jobId,references:{project:{id:projectId},workflow:{id:workflowId}},attributes:{name:"tests",outcome:"failed"}}});
      if(url.pathname==="/api/v3/jobs/"+jobId+"/stdout"){
        expect(url.searchParams.get("filter[step_num]")).toBe("1");
        expect(url.searchParams.get("filter[execution]")).toBe("2");
        return new Response("diagnostic circle-test-token");
      }
      if(url.pathname==="/api/v3/jobs/"+jobId+"/artifacts")return Response.json({data:[{id:"report-id",attributes:{path:"reports/junit.xml",size:10,execution:2,url:"https://example.circle-artifacts.com/private"}}]});
      throw new Error("unexpected fetch");
    });
    vi.stubGlobal("fetch",fetchMock);
    const path="/api/v1/jobs/"+jobId;
    const call=(suffix:string)=>worker.fetch(new Request("https://bridge.example"+path+suffix,{headers:{authorization:"Bearer web-test-token"}}),env,ctx);
    const logs=await call("/logs?project_id=znect-forge&step_num=1&execution=2");
    expect(logs.status).toBe(200);
    expect(await logs.json()).toMatchObject({output:"diagnostic [REDACTED]",execution:2,data_trust:"untrusted_ci_output"});
    const listed=await call("/artifacts?project_id=znect-forge");
    expect(listed.status).toBe(200);
    const body=await listed.text();
    expect(body).toContain("reports/junit.xml");
    expect(body).not.toContain("https://example.circle-artifacts.com/private");
    const previous=fetchMock.mock.calls.length;
    for(const artifact of ["app-debug.apk","secrets.json","../junit.xml","https://example.com/file.txt"]){
      expect((await call("/artifact?project_id=znect-forge&artifact_path="+encodeURIComponent(artifact))).status).toBe(400);
    }
    expect(fetchMock.mock.calls.length).toBe(previous);
  });
  it("does not read granular logs for a job belonging to another provider project",async()=>{
    const projectId="123e4567-e89b-42d3-a456-426614174000";
    const foreign="123e4567-e89b-42d3-a456-426614174999";
    const mock=vi.fn().mockImplementation(async(input:RequestInfo|URL)=>{
      const url=new URL(String(input));
      if(url.pathname==="/api/v3/projects")return Response.json({data:[{id:projectId,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
      if(url.pathname==="/api/v3/jobs/"+jobId)return Response.json({data:{id:jobId,references:{project:{id:foreign},workflow:{id:workflowId}}}});
      throw new Error("unexpected unscoped log read");
    });
    vi.stubGlobal("fetch",mock);
    const response=await worker.fetch(new Request("https://bridge.example/api/v1/jobs/"+jobId+"/logs?project_id=znect-forge&step_num=0",{headers:{authorization:"Bearer web-test-token"}}),env,ctx);
    expect(response.status).toBe(502);
    expect(mock).toHaveBeenCalledTimes(2);
  });
  it("propagates a safe 429 and Retry-After instead of retrying or exposing upstream content",async()=>{
    const mock=vi.fn().mockImplementation(()=>new Response("private upstream token",{status:429,headers:{"Retry-After":"12"}}));
    vi.stubGlobal("fetch",mock);
    for(const path of ["/api/v1/runs","/api/v1/status","/api/v1/report"]){
      const response=await worker.fetch(new Request("https://bridge.example"+path+"?project_id=znect-forge",{headers:{authorization:"Bearer web-test-token"}}),env,ctx);
      expect(response.status).toBe(429);
      expect(response.headers.get("retry-after")).toBe("12");
      expect(await response.json()).toMatchObject({code:"circleci_rate_limited",retry_after_seconds:12});
    }
    expect(mock).toHaveBeenCalledTimes(3);
  });
  it("preserves a valid workflow when another workflow's job list fails",async()=>{
    const projectId="123e4567-e89b-42d3-a456-426614174000";
    const failedWorkflow="123e4567-e89b-42d3-a456-426614174099";
    const run={id:runId,references:{project:{id:projectId}},attributes:{phase:"ended",current_outcome:"succeeded"}};
    const mock=vi.fn().mockImplementation(async(input:RequestInfo|URL)=>{
      const url=new URL(String(input));
      if(url.pathname==="/api/v3/projects")return Response.json({data:[{id:projectId,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
      if(url.pathname==="/api/v3/runs")return Response.json({data:[run],page:{next:null}});
      if(url.pathname===`/api/v3/runs/${runId}`)return Response.json({data:run});
      if(url.pathname==="/api/v3/workflows")return Response.json({data:[
        {id:workflowId,references:{run:{id:runId}},attributes:{name:"good"}},
        {id:failedWorkflow,references:{run:{id:runId}},attributes:{name:"unavailable"}}
      ],page:{next:null}});
      if(url.pathname==="/api/v3/jobs"&&url.searchParams.get("filter[workflow_id]")===workflowId)return Response.json({data:[{id:jobId,attributes:{name:"unit-tests",phase:"completed",outcome:"success"},references:{project:{id:projectId},workflow:{id:workflowId}}}]});
      if(url.pathname==="/api/v3/jobs")return Response.json({private:"upstream secret"},{status:503});
      throw new Error("Unexpected upstream request");
    });
    vi.stubGlobal("fetch",mock);
    for(const route of ["runs","diagnostics"]){
      const response=await worker.fetch(new Request(`https://bridge.example/api/v1/${route}/${runId}?project_id=znect-forge`,{headers:{authorization:"Bearer web-test-token"}}),env,ctx);
      expect(response.status).toBe(200);
      const result=await response.json() as any;
      expect(result.workflows[0].jobs_total).toBe(1);
      expect(result.workflows[1]).toMatchObject({jobs_total:null,jobs_status:"unavailable"});
      expect(result.diagnostics_summary).toMatchObject({workflows_inspected:1,incomplete:true});
      expect(result.network_budget.requests_used).toBe(6);
      expect(JSON.stringify(result)).not.toContain("upstream secret");
    }
  });
  it("returns provider-neutral run summaries from the selected project's adapter", async () => {
    const projectId = "123e4567-e89b-42d3-a456-426614174000";
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      expect(init?.method).toBe("GET");
      if (url.pathname === "/api/v3/projects") {
        return new Response(JSON.stringify({ data: [{ id: projectId, attributes: { slug: "gh/Znect-god/znect-forge" } }] }), { status: 200 });
      }
      if (url.pathname === "/api/v3/runs") {
        return new Response(JSON.stringify({
          data: [{
            id: runId,
            attributes: {
              phase: "completed",
              current_outcome: "failed",
              created_at: "2026-11-15T10:00:00Z"
            },
            references: {
              project: { id: "123e4567-e89b-42d3-a456-426614174000" },
              event: { attributes: { vcs: {
                branch: "feature/example",
                revision: "abc123",
                commit: { subject: "Fix CI diagnostics" }
              } } }
            }
          }],
          page: { next: null }
        }), { status: 200 });
      }
      throw new Error("Unexpected upstream request: " + url.pathname);
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await worker.fetch(
      new Request("https://bridge.example/api/v1/runs?limit=5&project_id=znect-forge", {
        headers: { authorization: "Bearer web-test-token" }
      }),
      env,
      ctx
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      project: { id: "znect-forge", provider: "circleci" },
      runs: [{
        id: runId,
        projectId: "znect-forge",
        status: "failed",
        branch: "feature/example",
        commitSha: "abc123",
        commitMessage: "Fix CI diagnostics",
        createdAt: "2026-11-15T10:00:00.000Z"
      }]
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("returns a run with workflow and job resources using GET-only upstream requests", async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      expect(init?.method).toBe("GET");
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer circle-test-token");

      if (url.pathname === "/api/v3/projects") {
        return new Response(JSON.stringify({ data: [{ id: "123e4567-e89b-42d3-a456-426614174000", attributes: { slug: "gh/Znect-god/znect-forge" } }] }), { status: 200 });
      }
      if (url.pathname === "/api/v3/runs") {
        return new Response(JSON.stringify({ data: [{ id: runId, references: { project: { id: "123e4567-e89b-42d3-a456-426614174000" } } }], page: { next: null } }), { status: 200 });
      }
      if (url.pathname === `/api/v3/runs/${runId}`) {
        return new Response(JSON.stringify({
          data: { id: runId, attributes: { phase: "ended", current_outcome: "succeeded", number: 42 }, references: { project: { id: "123e4567-e89b-42d3-a456-426614174000" } } }
        }), { status: 200 });
      }
      if (url.pathname === "/api/v3/workflows") {
        return new Response(JSON.stringify({
          data: [{ id: workflowId, references: { run: { id: runId } }, attributes: { name: "build-and-test", phase: "ended", outcome: "success" } }],
          page: { next: null }
        }), { status: 200 });
      }
      if (url.pathname === "/api/v3/jobs") {
        return new Response(JSON.stringify({
          data: [{ id: jobId, attributes: { name: "unit-tests", phase: "completed", outcome: "success" }, references: { project: { id: "123e4567-e89b-42d3-a456-426614174000" }, workflow: { id: workflowId } } }],
          page: { next: null }
        }), { status: 200 });
      }
      throw new Error("Unexpected upstream request.");
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await worker.fetch(
      new Request(`https://bridge.example/api/v1/runs/${runId}?project_id=znect-forge`, {
        headers: { authorization: "Bearer web-test-token" }
      }),
      env,
      ctx
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toMatchObject({
      project: { id: "znect-forge", provider: "circleci" },
      run: { id: runId, projectId: "znect-forge", status: "success" },
      workflows: [{
        workflow: { id: workflowId, runId, name: "build-and-test", status: "success" },
        jobs: [{ id: jobId, projectId: "znect-forge", runId, workflowId, name: "unit-tests", status: "success" }],
        jobs_total: 1
      }],
      diagnostics_summary: {
        workflows_total: 1,
        workflows_inspected: 1,
        workflows_truncated: false,
        incomplete: false
      },
      limits: { max_workflows: 10, max_jobs_per_workflow: 40 }
    });
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("marks run details incomplete when a workflow has more than 40 jobs", async () => {
    const projectId = "123e4567-e89b-42d3-a456-426614174000";
    const jobs = Array.from({ length: 41 }, (_, index) => ({
      id: `123e4567-e89b-42d3-a456-${String(index + 100).padStart(12, "0")}`,
      attributes: { name: `job-${index + 1}`, phase: "completed", outcome: "success" },
      references: { project: { id: projectId }, workflow: { id: workflowId } }
    }));
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/v3/projects") {
        return new Response(JSON.stringify({ data: [{ id: projectId, attributes: { slug: "gh/Znect-god/znect-forge" } }] }), { status: 200 });
      }
      if (url.pathname === "/api/v3/runs") {
        return new Response(JSON.stringify({ data: [{ id: runId, references: { project: { id: "123e4567-e89b-42d3-a456-426614174000" } } }], page: { next: null } }), { status: 200 });
      }
      if (url.pathname === `/api/v3/runs/${runId}`) {
        return new Response(JSON.stringify({ data: { id: runId, attributes: { phase: "ended", current_outcome: "succeeded" }, references: { project: { id: projectId } } } }), { status: 200 });
      }
      if (url.pathname === "/api/v3/workflows") {
        return new Response(JSON.stringify({
          data: [{ id: workflowId, references: { run: { id: runId } }, attributes: { name: "build", phase: "ended", outcome: "success" } }],
          page: { next: null }
        }), { status: 200 });
      }
      if (url.pathname === "/api/v3/jobs") {
        return new Response(JSON.stringify({ data: jobs }), { status: 200 });
      }
      throw new Error("Unexpected upstream request: " + url.pathname);
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await worker.fetch(
      new Request(`https://bridge.example/api/v1/runs/${runId}?project_id=znect-forge`, {
        headers: { authorization: "Bearer web-test-token" }
      }),
      env,
      ctx
    );

    expect(response.status).toBe(200);
    const body = await response.json() as {
      workflows: Array<{ jobs: unknown[]; jobs_total: number; jobs_truncated: boolean }>;
      diagnostics_summary: { jobs_truncated: boolean; incomplete: boolean };
    };
    expect(body.workflows[0].jobs).toHaveLength(40);
    expect(body.workflows[0].jobs_total).toBe(41);
    expect(body.workflows[0].jobs_truncated).toBe(true);
    expect(body.diagnostics_summary.jobs_truncated).toBe(true);
    expect(body.diagnostics_summary.incomplete).toBe(true);
  });

  it("returns a sanitized upstream error when CircleCI rejects run-detail access", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "private upstream detail" }), { status: 401 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await worker.fetch(
      new Request(`https://bridge.example/api/v1/runs/${runId}?project_id=znect-forge`, {
        headers: { authorization: "Bearer web-test-token" }
      }),
      env,
      ctx
    );

    expect(response.status).toBe(502);
    const body = await response.text();
    expect(body).toContain("CircleCI API v3 authentication failed (HTTP 401)");
    expect(body).not.toContain("private upstream detail");
    expect(body).not.toContain(env.CIRCLECI_TOKEN);
    expect(body).not.toContain(env.WEB_ACCESS_TOKEN);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns bounded failed-step logs and test results through the authenticated diagnostics API", async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      expect(init?.method).toBe("GET");
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer circle-test-token");

      if (url.pathname === "/api/v3/projects") {
        return new Response(JSON.stringify({ data: [{ id: "123e4567-e89b-42d3-a456-426614174000", attributes: { slug: "gh/Znect-god/znect-forge" } }] }), { status: 200 });
      }
      if (url.pathname === "/api/v3/runs") {
        return new Response(JSON.stringify({ data: [{ id: runId, references: { project: { id: "123e4567-e89b-42d3-a456-426614174000" } } }], page: { next: null } }), { status: 200 });
      }
      if (url.pathname === `/api/v3/runs/${runId}`) {
        return new Response(JSON.stringify({
          data: { id: runId, attributes: { phase: "ended", current_outcome: "failed", number: 43 }, references: { project: { id: "123e4567-e89b-42d3-a456-426614174000" } } }
        }), { status: 200 });
      }
      if (url.pathname === "/api/v3/workflows") {
        return new Response(JSON.stringify({
          data: [{ id: workflowId, references: { run: { id: runId } }, attributes: { name: "build-and-test", phase: "ended", outcome: "failed" } }],
          page: { next: null }
        }), { status: 200 });
      }
      if (url.pathname === "/api/v3/jobs") {
        return new Response(JSON.stringify({
          data: [{ id: jobId, attributes: { name: "unit-tests", phase: "completed", outcome: "failed" }, references: { project: { id: "123e4567-e89b-42d3-a456-426614174000" }, workflow: { id: workflowId } } }],
          page: { next: null }
        }), { status: 200 });
      }
      if (url.pathname === `/api/v3/jobs/${jobId}`) {
        return new Response(JSON.stringify({
          data: {
            id: jobId,
            references: { project: { id: "123e4567-e89b-42d3-a456-426614174000" }, workflow: { id: workflowId } },
            attributes: {
              name: "unit-tests",
              parallel_executions: [[{
                name: "Run tests",
                num: 0,
                phase: "completed",
                type: "run",
                is_insignificant: false,
                outcome: "failed",
                exit_code: 1
              }]]
            }
          }
        }), { status: 200 });
      }
      if (url.pathname === `/api/v3/jobs/${jobId}/stdout`) {
        return new Response("Authorization: Bearer web-test-token\nAssertionError: expected 1 to equal 2", { status: 200 });
      }
      if (url.pathname === `/api/v3/jobs/${jobId}/stderr`) {
        return new Response("Test suite failed", { status: 200 });
      }
      if (url.pathname === `/api/v3/jobs/${jobId}/tests`) {
        return new Response('{"name":"sample test","result":"failure"}\n', { status: 200 });
      }
      if (url.pathname === `/api/v3/jobs/${jobId}/artifacts`) {
        return new Response(JSON.stringify({ data: [
          { id: "123e4567-e89b-42d3-a456-426614174101", attributes: { path: "junit/results-a.xml", size: 100 } },
          { id: "123e4567-e89b-42d3-a456-426614174102", attributes: { path: "test-results/results-b.xml", size: 120 } },
          { id: "123e4567-e89b-42d3-a456-426614174103", attributes: { path: "junit/oversized.xml", size: 600_000 } }
        ] }), { status: 200 });
      }
      throw new Error("Unexpected upstream request: " + url.pathname);
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await worker.fetch(
      new Request(`https://bridge.example/api/v1/diagnostics/${runId}?project_id=znect-forge`, {
        headers: { authorization: "Bearer web-test-token" }
      }),
      env,
      ctx
    );

    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain("AssertionError");
    expect(body).toContain("Test suite failed");
    expect(body).toContain("sample test");
    expect(body).toContain('"failed_steps"');
    expect(body).toContain("[REDACTED]");
    expect(body).not.toContain("web-test-token");
    const payload = JSON.parse(body);
    expect(payload.project).toMatchObject({ provider: "circleci" });
    expect(payload.workflows[0].failed_jobs[0].test_summary).toMatchObject({
      status: "partial",
      sources: "jsonl_only",
      count_scope: "observed_records",
      total: 1,
      failed: 1,
      incomplete: true
    });
    expect(payload.diagnostics_summary).toMatchObject({
      report_artifact_limit_reached: true,
      report_data_incomplete: true,
      incomplete: true
    });
    expect(body).toContain("results-a.xml");
    expect(payload.workflows[0].failed_jobs[0].report_artifacts).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: "junit/results-a.xml", error: "Unable to retrieve this report artifact." }),
      expect.objectContaining({ path: "test-results/results-b.xml", error: "Unable to retrieve this report artifact." })
    ]));
    expect(fetchMock).toHaveBeenCalledTimes(12);
    expect(payload.intelligent_diagnostics).toBeUndefined();
    fetchMock.mockClear();
    const analyze = await worker.fetch(new Request(
      `https://bridge.example/api/v1/diagnostics/${runId}?project_id=znect-forge&analysis=rules-v1`,
      {headers:{authorization:"Bearer web-test-token"}}),env,ctx);
    expect(analyze.status).toBe(200);
    const analysisBody=await analyze.text();
    expect(analysisBody).not.toContain("web-test-token");
    expect(JSON.parse(analysisBody).intelligent_diagnostics).toMatchObject({
      status:"available",analysis_version:1,root_cause_status:"unconfirmed",
      coverage:{incomplete:true},findings:expect.arrayContaining([
        expect.objectContaining({category:"test",evidence:expect.arrayContaining([
          expect.objectContaining({run_id:runId,job_id:jobId,step_num:0,stream:"stdout",line_start:2})
        ])})
      ])
    });
    expect(fetchMock).toHaveBeenCalledTimes(12);
    fetchMock.mockClear();
    const invalid=await worker.fetch(new Request(
      `https://bridge.example/api/v1/diagnostics/${runId}?project_id=znect-forge&analysis=unknown`,
      {headers:{authorization:"Bearer web-test-token"}}),env,ctx);
    expect(invalid.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 404 for unknown API paths without contacting CircleCI", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await worker.fetch(
      new Request("https://bridge.example/api/v1/unknown", {
        headers: { authorization: "Bearer web-test-token" }
      }),
      env,
      ctx
    );

    expect(response.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("partial run details when legacy pagination is unverifiable",()=>{
  it("preserves only verified run metadata, with unknown workflow count and strict diagnostics",async()=>{
    const projectId="123e4567-e89b-42d3-a456-426614174000";
    const run={id:runId,references:{project:{id:projectId}},attributes:{phase:"ended",current_outcome:"not_run"}};
    for(const [page,reason] of [
      [{items:[]},"missing_cursor"],[{items:[],next_page_token:""},"empty_cursor"],
      [{items:[],next_page_token:1},"invalid_cursor"],[{next_page_token:null},"invalid_items"],
      [{items:[],next_page_token:"x".repeat(4097)},"cursor_limit"]
    ] as const){
      const mock=vi.fn().mockImplementation(async(input:RequestInfo|URL,init?:RequestInit)=>{
        expect(init?.method).toBe("GET");
        const url=new URL(String(input));
        if(url.pathname==="/api/v3/projects")return Response.json({data:[{id:projectId,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
        if(url.pathname==="/api/v3/runs")return Response.json({data:[run],page:{next:null}});
        if(url.pathname===`/api/v3/runs/${runId}`)return Response.json({data:run});
        if(url.pathname==="/api/v3/workflows")return Response.json({data:[]});
        if(url.pathname===`/api/v2/pipeline/${runId}/workflow`)return Response.json(page);
        if(url.pathname===`/api/v2/pipeline/${runId}`)return Response.json({id:runId,project_slug:"gh/Znect-god/znect-forge",errors:[]});
        throw Error("unexpected request");
      });
      vi.stubGlobal("fetch",mock);
      const call=(route:string)=>worker.fetch(new Request(`https://bridge.example/api/v1/${route}/${runId}?project_id=znect-forge`,{headers:{authorization:"Bearer web-test-token"}}),env,ctx);
      const response=await call("runs");
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({run:{id:runId,providerPhase:"ended",status:"not_run"},workflows:[],workflows_status:"unavailable",workflows_error:{code:"diagnostics_legacy_workflows_pagination",reason},pipeline_errors:{status:"no_errors_reported",error_count:0},diagnostics_summary:{workflows_total:null,workflows_truncated:null,incomplete:true}});
      expect(mock).toHaveBeenCalledTimes(6);
      const strict=await call("diagnostics");
      expect(strict.status).toBe(502);
      expect(await strict.json()).toMatchObject({code:"diagnostics_legacy_workflows_pagination"});
      expect(mock).toHaveBeenCalledTimes(11);
    }
  });
  it("independently verifies observed workflow candidates without declaring the collection complete",async()=>{
    const projectId="123e4567-e89b-42d3-a456-426614174000";
    const workflowId="123e4567-e89b-42d3-a456-426614174051";
    const foreignId="123e4567-e89b-42d3-a456-426614174052";
    const jobId="123e4567-e89b-42d3-a456-426614174053";
    const run={id:runId,references:{project:{id:projectId}},attributes:{phase:"ended",current_outcome:"success"}};
    const mock=vi.fn().mockImplementation(async(input:RequestInfo|URL,init?:RequestInit)=>{
      expect(init?.method).toBe("GET");
      const url=new URL(String(input));
      if(url.pathname==="/api/v3/projects")return Response.json({data:[{id:projectId,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
      if(url.pathname==="/api/v3/runs")return Response.json({data:[run],page:{next:null}});
      if(url.pathname==="/api/v3/runs/"+runId)return Response.json({data:run});
      if(url.pathname==="/api/v3/workflows")return Response.json({data:[{id:workflowId},{id:foreignId}],page:{}});
      if(url.pathname==="/api/v2/pipeline/"+runId+"/workflow")return Response.json({items:[]});
      if(url.pathname==="/api/v3/workflows/"+workflowId)return Response.json({data:{id:workflowId,references:{run:{id:runId}},attributes:{name:"Verified workflow",outcome:"success"}}});
      if(url.pathname==="/api/v3/workflows/"+foreignId)return Response.json({data:{id:foreignId,references:{run:{id:foreignId}}}});
      if(url.pathname==="/api/v3/jobs"&&url.searchParams.get("filter[workflow_id]")===workflowId)return Response.json({data:[{id:jobId,references:{project:{id:projectId},workflow:{id:workflowId}},attributes:{name:"verified job",outcome:"success"}}]});
      throw Error("unexpected request");
    });
    vi.stubGlobal("fetch",mock);
    const call=(route:string)=>worker.fetch(new Request("https://bridge.example/api/v1/"+route+"/"+runId+"?project_id=znect-forge",{headers:{authorization:"Bearer web-test-token"}}),env,ctx);
    const response=await call("runs");
    expect(response.status).toBe(200);
    const body=await response.json() as any;
    expect(body).toMatchObject({workflows_status:"partial",workflows_error:{reason:"missing_cursor"},diagnostics_summary:{workflows_total:null,workflows_observed:1,workflows_truncated:null,incomplete:true}});
    expect(body.workflows).toHaveLength(1);
    expect(body.workflows[0]).toMatchObject({workflow:{id:workflowId,runId},jobs:[{id:jobId,projectId:"znect-forge",runId,workflowId}],jobs_total:null,jobs_status:"partial"});
    expect(mock.mock.calls.some(([input])=>new URL(String(input)).searchParams.get("filter[workflow_id]")===foreignId)).toBe(false);
    mock.mockClear();
    const strict=await call("diagnostics");
    expect(strict.status).toBe(502);
    expect(await strict.json()).toMatchObject({code:"diagnostics_legacy_workflows_pagination"});
    expect(mock.mock.calls.some(([input])=>new URL(String(input)).pathname==="/api/v3/workflows/"+workflowId)).toBe(false);
  });

});

describe("rate limiting during partial workflow recovery",()=>{
  it.each([
    ["runs","workflow"],["runs","jobs"],
    ["diagnostics","workflow"],["diagnostics","jobs"]
  ])("returns safe 429 for %s when recovering %s instead of masking the throttle",async(route,stage)=>{
    const providerProject="123e4567-e89b-42d3-a456-426614174000";
    const run={id:runId,references:{project:{id:providerProject}},attributes:{phase:"ended",current_outcome:"failed"}};
    const mock=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      expect(init?.method).toBe("GET");
      const p=new URL(String(input)).pathname;
      if(p==="/api/v3/projects")return Response.json({data:[{id:providerProject,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
      if(p==="/api/v3/runs")return Response.json({data:[run],page:{next:null}});
      if(p==="/api/v3/runs/"+runId)return Response.json({data:run});
      if(p==="/api/v3/workflows")return Response.json({data:[{id:workflowId}],page:{}});
      if(p==="/api/v2/pipeline/"+runId+"/workflow")return Response.json({items:[]});
      if(p==="/api/v3/workflows/"+workflowId){
        if(stage==="workflow")return new Response("private upstream body",{status:429,headers:{"Retry-After":"12"}});
        return Response.json({data:{id:workflowId,references:{run:{id:runId}},attributes:{name:"verified workflow",outcome:"failed"}}});
      }
      if(p==="/api/v3/jobs"&&stage==="jobs")return new Response("private upstream body",{status:429,headers:{"Retry-After":"12"}});
      throw Error("unexpected request");
    });
    vi.stubGlobal("fetch",mock);
    const query=route==="diagnostics"?"&mode=observed":"";
    const response=await worker.fetch(new Request("https://bridge.example/api/v1/"+route+"/"+runId+"?project_id=znect-forge"+query,{headers:{authorization:"Bearer web-test-token"}}),env,ctx);
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("12");
    const body=await response.json();
    expect(body).toMatchObject({code:"circleci_rate_limited",retry_after_seconds:12});
    expect(JSON.stringify(body)).not.toContain("private upstream body");
    expect(mock).toHaveBeenCalledTimes(stage==="workflow"?6:7);
  });
});

describe("explicit observed failure diagnostics",()=>{
  it.each([
    {serial:true,throttle:null,complete:false},{serial:false,throttle:null,complete:false},
    {serial:true,throttle:null,complete:true},{serial:false,throttle:null,complete:true},
    ...["detail","stdout","stderr","tests","artifacts"].map(throttle=>({serial:true,throttle,complete:false}))
  ])("returns verified failure evidence or safe throttle (serial=$serial complete=$complete throttle=$throttle)",async({serial,throttle,complete})=>{
    const providerProject="123e4567-e89b-42d3-a456-426614174000";
    const foreignWorkflow="123e4567-e89b-42d3-a456-426614174099";
    const run={id:runId,references:{project:{id:providerProject}},attributes:{phase:"ended",current_outcome:"failed"}};
    const job={id:jobId,references:{project:{id:providerProject},workflow:{id:workflowId}},attributes:{name:"build",outcome:"failed"}};
    const mock=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      expect(init?.method).toBe("GET");
      const url=new URL(String(input)),p=url.pathname;
      if(throttle && p==="/api/v3/jobs/"+jobId+(throttle==="detail"?"":"/"+throttle)){
        return new Response("private upstream body",{status:429,headers:{"Retry-After":"17"}});
      }
      if(p==="/api/v3/projects")return Response.json({data:[{id:providerProject,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
      if(p==="/api/v3/runs")return Response.json({data:[run],page:{next:null}});
      if(p==="/api/v3/runs/"+runId)return Response.json({data:run});
      if(p==="/api/v3/workflows")return complete?Response.json({data:[{id:workflowId,references:{run:{id:runId}},attributes:{name:"build",outcome:"failed"}}],page:{next:null}}):Response.json({data:[{id:workflowId},{id:foreignWorkflow}],page:{}});
      if(p==="/api/v2/pipeline/"+runId+"/workflow")return Response.json({items:[]});
      if(p==="/api/v3/workflows/"+workflowId)return Response.json({data:{id:workflowId,references:{run:{id:runId}},attributes:{name:"build",outcome:"failed"}}});
      if(p==="/api/v3/workflows/"+foreignWorkflow)return Response.json({data:{id:foreignWorkflow,references:{run:{id:foreignWorkflow}}}});
      if(p==="/api/v3/jobs"&&url.searchParams.get("filter[workflow_id]")===workflowId)return Response.json({data:[job]});
      if(p==="/api/v3/jobs/"+jobId)return Response.json({data:{...job,attributes:{...job.attributes,parallel_executions:[{steps:[{name:"Build APK",num:7,phase:"completed",type:"run",outcome:"failed",exit_code:1}]}]}}});
      if(p==="/api/v2/workflow/"+workflowId+"/job")return Response.json({items:[{id:jobId,job_number:123,project_slug:"gh/Znect-god/znect-forge"}]});
      if(p==="/api/v2/project/gh/Znect-god/znect-forge/job/123")return Response.json({number:123,project:{slug:"gh/Znect-god/znect-forge"},latest_workflow:{id:workflowId},parallelism:serial?1:2,parallel_runs:[{index:0}]});
      if(p==="/api/v3/jobs/"+jobId+"/stdout"||p==="/api/v3/jobs/"+jobId+"/stderr"){
        expect(url.searchParams.get("filter[step_num]")).toBe("7");
        expect(url.searchParams.get("filter[execution]")).toBe("0");
        return new Response(p.endsWith("/stdout")?"synthetic build failure circle-test-token":"exit 1");
      }
      if(p==="/api/v3/jobs/"+jobId+"/tests")return new Response('{"name":"synthetic test","result":"failure"}\n');
      // This fixture asserts complete diagnostics in its strict serial case;
      // an explicitly terminal empty artifact page supplies that evidence.
      if(p==="/api/v3/jobs/"+jobId+"/artifacts")return Response.json({data:[],page:{next:null}});
      throw Error("unexpected request");
    });
    vi.stubGlobal("fetch",mock);
    const call=(query:string)=>worker.fetch(new Request("https://bridge.example/api/v1/diagnostics/"+runId+"?project_id=znect-forge"+query,{headers:{authorization:"Bearer web-test-token"}}),env,ctx);
    const response=await call(complete?"":"&mode=observed");
    if(throttle){
      expect(response.status).toBe(429);
      expect(response.headers.get("Retry-After")).toBe("17");
      const body=await response.json();
      expect(body).toMatchObject({code:"circleci_rate_limited",retry_after_seconds:17});
      expect(JSON.stringify(body)).not.toContain("private upstream body");
      const last=mock.mock.calls.at(-1);
      expect(new URL(String(last?.[0])).pathname).toBe("/api/v3/jobs/"+jobId+(throttle==="detail"?"":"/"+throttle));
      return;
    }
    expect(response.status).toBe(200);
    const body=await response.json() as any;
    if(complete){
      expect(body.diagnostics_mode).toBeUndefined();
      expect(body.workflows_status).toBeUndefined();
      expect(body.diagnostics_summary).toMatchObject({workflows_total:1,workflows_inspected:1,workflows_truncated:false,jobs_truncated:false,failed_jobs_inspected:serial?1:0,report_data_incomplete:!serial,incomplete:!serial});
      expect(body.workflows[0]).toMatchObject({workflow:{id:workflowId,runId},jobs_total:1,jobs_inspected:1,jobs_truncated:false,failed_jobs_total:1});
    }else{
      expect(body).toMatchObject({diagnostics_mode:"observed",read_only:true,data_trust:"untrusted_ci_output",workflows_status:"partial",provenance:{status:"unavailable",reason:"workflow_collection_incomplete"},diagnostics_summary:{workflows_total:null,workflows_observed:1,workflows_truncated:null,jobs_truncated:null,incomplete:true}});
      expect(body.workflows[0]).toMatchObject({workflow:{id:workflowId,runId},jobs_status:"partial",jobs_total:null,failed_jobs_total:null,failed_jobs_observed:1});
    }
    expect(body.workflows).toHaveLength(1);
    const report=body.workflows[0].failed_jobs[0];
    if(serial){
      expect(report).toMatchObject({job_detail_status:"available",failed_step_logs:[{step_num:7,execution:0,stdout:"synthetic build failure [REDACTED]",stderr:"exit 1"}]});
      expect(JSON.stringify(body)).not.toContain("circle-test-token");
    }else{
      expect(report).toMatchObject({diagnostics_status:"unavailable"});
      expect(mock.mock.calls.some(([input])=>/\/(stdout|stderr|tests|artifacts)$/.test(new URL(String(input)).pathname))).toBe(false);
    }
    expect(mock.mock.calls.some(([input])=>new URL(String(input)).searchParams.get("filter[workflow_id]")===foreignWorkflow)).toBe(false);
    mock.mockClear();
    if(!complete){
      expect((await call("")).status).toBe(502);
      expect(mock.mock.calls.some(([input])=>new URL(String(input)).pathname.endsWith("/"+workflowId))).toBe(false);
    }
    mock.mockClear();
    for(const mode of ["&mode=unsafe","&mode=observed&mode=observed"]){
      expect((await call(mode)).status).toBe(400);
    }
    expect(mock).not.toHaveBeenCalled();
  });
});

describe("opt-in comparison/history transport gates",()=>{
  const scopeQuery="project_id=znect-forge&connection_id=forge-circleci";
  const oldId="123e4567-e89b-42d3-a456-426614174011";
  const call=(path:string,token:string|null="web-test-token")=>worker.fetch(new Request("https://bridge.example"+path,{headers:token?{authorization:"Bearer "+token}:{}}),env,ctx);
  it("rejects unauthenticated, duplicate, foreign and identical selections before provider reads",async()=>{
    const mock=vi.fn();vi.stubGlobal("fetch",mock);
    const path="/api/v1/comparison?"+scopeQuery+"&baseline_run_id="+oldId+"&current_run_id="+runId;
    expect((await call(path,null)).status).toBe(401);
    expect((await call(path+"&current_run_id="+runId)).status).toBe(400);
    expect((await call(path.replace(oldId,runId))).status).toBe(400);
    const foreign=await call(path.replace("forge-circleci","other-circleci"));
    expect(foreign.status).toBe(404);
    expect(await foreign.json()).toEqual({error:"scope_not_found"});
    expect(foreign.headers.has("x-znect-upstream-http")).toBe(false);
    expect((await call("/api/v1/history?"+scopeQuery+"&limit=31")).status).toBe(400);
    expect(mock).not.toHaveBeenCalled();
  });
  it("propagates provider throttle without a second run read or raw upstream content",async()=>{
    const mock=vi.fn().mockImplementation(()=>new Response("private upstream body",{status:429,headers:{"Retry-After":"17"}}));
    vi.stubGlobal("fetch",mock);
    for(const path of ["/api/v1/comparison?"+scopeQuery+"&baseline_run_id="+oldId+"&current_run_id="+runId,
      "/api/v1/history?"+scopeQuery+"&current_run_id="+runId]){
      const response=await call(path);
      expect(response.status).toBe(429);expect(response.headers.get("retry-after")).toBe("17");
      const text=await response.text();expect(text).not.toContain("private upstream body");
    }
    expect(mock).toHaveBeenCalledTimes(2);
  });
  it("returns bounded history and only a scoped earlier successful candidate",async()=>{
    const providerId="123e4567-e89b-42d3-a456-426614174000";
    const run=(id:string,date:string,outcome:string)=>({id,references:{project:{id:providerId},
      event:{attributes:{vcs:{branch:"main",revision:"abc"}}}},attributes:{phase:"ended",current_outcome:outcome,created_at:date}});
    const mock=vi.fn().mockImplementation(async(input:RequestInfo|URL)=>{
      const url=new URL(String(input));
      if(url.pathname==="/api/v3/projects")return Response.json({data:[{id:providerId,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
      if(url.pathname==="/api/v3/runs")return Response.json({data:[run(runId,"2026-12-04T10:00:00Z","failed"),run(oldId,"2026-12-03T10:00:00Z","succeeded")],page:{next:null}});
      throw Error("unexpected provider call");
    });vi.stubGlobal("fetch",mock);
    const response=await call("/api/v1/history?"+scopeQuery+"&current_run_id="+runId+"&limit=10");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({observed_runs:2,history_complete:false,counts:{success:1,failed:1,other:0},baseline_candidate:{run_id:oldId}});
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it.each([false,true])("compares two scoped runs and refuses a changed job owner (mismatch=%s)",async(mismatch)=>{
    const providerId="123e4567-e89b-42d3-a456-426614174000";
    const oldWorkflow="123e4567-e89b-42d3-a456-426614174012";
    const oldJob="123e4567-e89b-42d3-a456-426614174013";
    const rows=[{run:runId,wf:workflowId,job:jobId,day:"04",end:"12"},{run:oldId,wf:oldWorkflow,job:oldJob,day:"03",end:"10"}];
    const makeJob=(row:typeof rows[number],detail=false)=>({id:row.job,
      references:{project:{id:providerId},workflow:{id:detail&&mismatch&&row.job===jobId?oldWorkflow:row.wf}},
      attributes:{name:"compile",outcome:"success",started_at:"2026-12-"+row.day+"T10:00:00Z",ended_at:"2026-12-"+row.day+"T10:00:"+row.end+"Z"}});
    const mock=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      expect(init?.method).toBe("GET");
      const url=new URL(String(input)),p=url.pathname;
      if(p==="/api/v3/projects")return Response.json({data:[{id:providerId,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
      const makeRun=(row:typeof rows[number])=>({id:row.run,
        references:{project:{id:providerId},event:{attributes:{vcs:{branch:"main"}}}},
        attributes:{phase:"ended",current_outcome:"succeeded",created_at:"2026-12-"+row.day+"T10:00:00Z"}});
      if(p==="/api/v3/runs"){
        expect(url.searchParams.get("filter[project_id]")).toBe(providerId);
        return Response.json({data:rows.map(makeRun),page:{next:null}});
      }
      for(const row of rows){
        if(p==="/api/v3/runs/"+row.run)return Response.json({data:makeRun(row)});
        if(p==="/api/v3/workflows"&&url.searchParams.get("filter[run_id]")===row.run)
          return Response.json({data:[{id:row.wf,references:{run:{id:row.run}},attributes:{name:"build",outcome:"success"}}],page:{next:null}});
        if(p==="/api/v3/jobs"&&url.searchParams.get("filter[workflow_id]")===row.wf)
          return Response.json({data:[makeJob(row)]});
        if(p==="/api/v3/jobs/"+row.job)return Response.json({data:makeJob(row,true)});
        if(p==="/api/v3/jobs/"+row.job+"/tests"){
          if(mismatch&&row.job===jobId)throw Error("unverified workflow must not be read");
          return new Response(JSON.stringify({name:"synthetic circle-test-token",result:"success"})+"\n");
        }
      }
      throw Error("unexpected provider call");
    });
    vi.stubGlobal("fetch",mock);
    const response=await call("/api/v1/comparison?"+scopeQuery+"&baseline_run_id="+oldId+"&current_run_id="+runId);
    expect(response.status).toBe(200);
    const raw=await response.text(),body=JSON.parse(raw);
    expect(raw).not.toContain("circle-test-token");
    expect(raw).not.toContain("synthetic");
    expect(body).toMatchObject({comparison_version:1,baseline_run_id:oldId,current_run_id:runId,branch_relation:"same",resolution_verified:false,
      scope:{project_id:"znect-forge",connection_id:"forge-circleci",provider:"circleci"},
      job_comparison:{pairs:mismatch?[]:[{baseline_job_id:oldJob,current_job_id:jobId,delta_duration_ms:2000,
        observed_test_records:{baseline:{total:1,passed:1},current:{total:1,passed:1},delta_failed:0,delta_total:0}}]}});
    if(mismatch)expect(body.job_comparison.pairs).toHaveLength(0);
    const paths=mock.mock.calls.map(([input])=>new URL(String(input)).pathname);
    expect(paths.includes("/api/v3/jobs/"+jobId+"/tests")).toBe(!mismatch);
    expect(paths.filter(p=>p.endsWith("/tests"))).toHaveLength(mismatch?1:2);
    expect(paths.some(p=>/\/(artifacts|stdout|stderr)$/.test(p))).toBe(false);
    expect(body.network_budget.requests_used).toBeLessThanOrEqual(40);
    if(mismatch)expect(body.job_comparison.incomplete).toBe(true);
  });
});


describe("typed upstream outage classification",()=>{
 it("reports only fixed upstream HTTP evidence for authenticated reads and recovers on refresh",async()=>{
  const mock=vi.fn().mockResolvedValueOnce(new Response("private circle-test-token upstream body",{status:500})).mockResolvedValueOnce(Response.json({data:[{id:"123e4567-e89b-42d3-a456-426614174000",attributes:{slug:"gh/Znect-god/znect-forge"}}]})).mockResolvedValueOnce(Response.json({data:[],page:{next:null}}));
  vi.stubGlobal("fetch",mock);
  const path="https://bridge.example/api/v1/runs?project_id=znect-forge&limit=1";
  const denied=await worker.fetch(new Request(path),env,ctx);expect(denied.status).toBe(401);expect(mock).not.toHaveBeenCalled();
  const call=()=>worker.fetch(new Request(path,{headers:{authorization:"Bearer web-test-token"}}),env,ctx);
  const failed=await call();expect(failed.status).toBe(502);expect(failed.headers.get("x-znect-upstream-http")).toBe("500");expect(await failed.json()).toEqual({error:"CircleCI API is temporarily unavailable.",provider_error:"circleci_upstream_error",upstream_http:500,retryable:true});
  const recovered=await call();expect(recovered.status).toBe(200);expect(await recovered.json()).toMatchObject({runs:[]});expect(recovered.headers.has("x-znect-upstream-http")).toBe(false);
 });
});

 it("retains the status contract and reports proven upstream failure for reports",async()=>{
  vi.stubGlobal("fetch",vi.fn(async()=>new Response("private response",{status:503})));
  const call=(path:string)=>worker.fetch(new Request("https://bridge.example"+path+"?project_id=znect-forge",{headers:{authorization:"Bearer web-test-token"}}),env,ctx);
  const status=await call("/api/v1/status");expect(status.status).toBe(200);expect(await status.json()).toMatchObject({connected:false,provider_availability:"unavailable",provider_error:"circleci_upstream_error",upstream_http:503,retryable:true});
  const report=await call("/api/v1/report");expect(report.status).toBe(502);expect(report.headers.get("x-znect-upstream-http")).toBe("503");expect(await report.json()).toMatchObject({provider_error:"circleci_upstream_error",upstream_http:503});
 });


describe("artifact transfer descriptors",()=>{
 it("describes only exact safe candidates, never advertises an authenticated download or upstream URL",async()=>{
  const projectId="123e4567-e89b-42d3-a456-426614174000";
  const rows=[
   {path:"build/app.apk",size:128,execution:0},
   {path:"reports/junit.xml",size:10,execution:1},
   {path:"archive.zip"},
   {path:"duplicate.apk",execution:0},{path:"duplicate.apk",execution:0},
   {path:"ambiguous.apk"},{path:"ambiguous.apk",execution:2},
   {path:"secrets.json"},{path:"build/circle-test-token.apk"},{path:"big.zip",size:3000000001}
  ];
  const provider=vi.fn(async(input:RequestInfo|URL)=>{
   const u=new URL(String(input));
   if(u.pathname==="/api/v3/projects")return Response.json({data:[{id:projectId,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
   if(u.pathname==="/api/v3/jobs/"+jobId)return Response.json({data:{id:jobId,references:{project:{id:projectId},workflow:{id:workflowId}},attributes:{name:"build",outcome:"success"}}});
   if(u.pathname==="/api/v3/jobs/"+jobId+"/artifacts")return Response.json({data:rows.map((attributes,i)=>({id:String(i),attributes:{...attributes,url:"https://fixture.s3.amazonaws.com/file?signature=private"}}))});
   throw Error("descriptor must not download");
  });vi.stubGlobal("fetch",provider);
  const route="/api/v1/jobs/"+jobId+"/artifacts?project_id=znect-forge";
  const call=(suffix:string)=>worker.fetch(new Request("https://bridge.example"+route+suffix,{headers:{authorization:"Bearer web-test-token"}}),env,ctx);
  for(const suffix of ["&download_info=descriptor-v1","&connection_id=forge-circleci&download_info=invalid","&connection_id=forge-circleci&download_info=descriptor-v1&download_info=descriptor-v1","&connection_id=forge-circleci&download_info=descriptor-v1&extra=x"])
   expect((await call(suffix)).status).toBe(400);
  expect(provider).not.toHaveBeenCalled();
  const response=await call("&connection_id=forge-circleci&download_info=descriptor-v1");
  expect(response.status).toBe(200);
  const raw=await response.text(),data=JSON.parse(raw);
  expect(data.artifact_transfer).toMatchObject({format:"descriptor-v1",availability:"not_checked",requires_separately_verified_web_access:true,raw_binary_in_mcp:false,catalog_completeness:"not_verified",
   candidates:[{artifact_path:"build/app.apk",execution:0,size_bytes:128},{artifact_path:"reports/junit.xml",execution:1,size_bytes:10},{artifact_path:"archive.zip",execution:null,size_bytes:null},{artifact_path:"ambiguous.apk",execution:2,size_bytes:null}]});
  expect(raw).not.toContain("circle-test-token");expect(raw).not.toContain("signature=private");expect(provider).toHaveBeenCalledTimes(3);
  const legacy=await call("");expect(await legacy.json()).not.toHaveProperty("artifact_transfer");
 });
});

describe("authenticated artifact catalog v2",()=>{
 it("requires Web scope and pages 121 rows without exposing provider URLs",async()=>{
  const projectId="123e4567-e89b-42d3-a456-426614174000";let total=121;
  const provider=vi.fn(async(input:RequestInfo|URL)=>{
   const u=new URL(String(input));
   if(u.pathname==="/api/v3/projects")return Response.json({data:[{id:projectId,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
   if(u.pathname==="/api/v3/jobs/"+jobId)return Response.json({data:{id:jobId,references:{project:{id:projectId},workflow:{id:workflowId}},attributes:{name:"build",outcome:"success"}}});
   if(u.pathname==="/api/v3/jobs/"+jobId+"/artifacts")return Response.json({data:Array.from({length:total},(_,i)=>({id:"row-"+i,attributes:{path:"build/"+String(i).padStart(4,"0")+".zip",execution:0,url:"https://fixture.s3.amazonaws.com/object?signature=private"}})),page:{next:null}});
   throw Error("unexpected fetch");
  });vi.stubGlobal("fetch",provider);
  const url="https://bridge.example/api/v1/jobs/"+jobId+"/artifacts?project_id=znect-forge&connection_id=forge-circleci&catalog_version=2&catalog_limit=40&download_info=descriptor-v1";
  const call=(suffix="",token="web-test-token")=>worker.fetch(new Request(url+suffix,{headers:{authorization:"Bearer "+token}}),env,ctx);
  expect((await call("","wrong-token")).status).toBe(401);expect(provider).not.toHaveBeenCalled();
  expect((await call("&catalog_offset=40")).status).toBe(400);expect(provider).not.toHaveBeenCalled();
  const first=await call();expect(first.status).toBe(200);const raw=await first.text(),p=JSON.parse(raw);
  expect(p.artifacts).toHaveLength(40);expect(p.artifact_catalog).toMatchObject({observed_total:121,next_offset:40,provider_pagination_verified:true});
  expect(raw).not.toContain("signature=private");
  const next="&catalog_offset=40&catalog_snapshot="+p.artifact_catalog.snapshot;
  const second=await call(next);expect(second.status).toBe(200);expect((await second.json()).artifact_catalog.offset).toBe(40);
  total++;expect((await call(next)).status).toBe(409);
 });
});

describe("native ticket catalog page hint",()=>{
 it("rereads the exact page under existing authorization, rejects drift and malformed hints",async()=>{
  const {handleNativeArtifact}=await import("../src/native-artifact");
  const scope={project_id:"fixture-project",connection_id:"fixture-ci",job_id:jobId,artifact_path:"build/file-120.zip",execution:0};
  const snapshot="a".repeat(64),origin="https://fixture.example",binding="b".repeat(64);
  let changed=false;
  const dispatch=vi.fn(async(req:Request,gate:{capture?:(value:string)=>void})=>{
   const url=new URL(req.url);expect(url.origin).toBe(origin);expect(url.pathname).toBe("/api/v1/jobs/"+jobId+"/artifacts");expect(req.headers.get("authorization")).toBe("Bearer fixture-web");
   expect(url.searchParams.get("catalog_version")).toBe("2");expect(url.searchParams.get("catalog_offset")).toBe("120");expect(url.searchParams.get("catalog_snapshot")).toBe(snapshot);
   if(changed)return Response.json({error:"artifact_catalog_snapshot_changed"},{status:409});
   gate.capture?.(binding);
   return Response.json({job_id:jobId,project_id:scope.project_id,connection_id:scope.connection_id,read_only:true,artifacts:[{id:"row-120",path:scope.artifact_path,execution:0}],artifact_catalog:{format:"artifact-catalog-v2",snapshot,offset:120,page_limit:40,provider_pagination_verified:true,coverage:"provider_pagination_end_observed",selection_authority:false},artifact_transfer:{format:"descriptor-v1",candidates:[{artifact_path:scope.artifact_path,execution:0,size_bytes:null}]}});
  });
  const call=(value:unknown)=>handleNativeArtifact(new Request(origin+"/artifact-transfer/ticket",{method:"POST",headers:{origin,authorization:"Bearer fixture-web","content-type":"application/json"},body:JSON.stringify(value)}),{edition:"standard",secret:"c".repeat(64),namespace:{} as DurableObjectNamespace,dispatch});
  expect((await call({...scope,catalog:{snapshot,offset:121}})).status).toBe(400);expect(dispatch).not.toHaveBeenCalled();
  const ok=await call({...scope,catalog:{snapshot,offset:120}});expect(ok.status).toBe(201);expect(await ok.json()).toMatchObject({format:"native-post-v1",expires_in_seconds:60});
  changed=true;expect((await call({...scope,catalog:{snapshot,offset:120}})).status).toBe(409);expect(dispatch).toHaveBeenCalledTimes(2);
 });
});

describe("internal scheduled relay successful test observations",()=>{
 it.each([false,true])("samples only exact job ownership, no public exposure (mismatch=%s)",async(mismatch)=>{
  const providerId="123e4567-e89b-42d3-a456-426614174000",foreign="123e4567-e89b-42d3-a456-426614174012";
  const row={id:runId,references:{project:{id:providerId},event:{attributes:{vcs:{branch:"main",revision:"a".repeat(40)}}}},attributes:{phase:"ended",current_outcome:"succeeded",created_at:"2026-01-02T11:30:00Z"}};
  const makeJob=(detail=false)=>({id:jobId,references:{project:{id:providerId},workflow:{id:detail&&mismatch?foreign:workflowId}},attributes:{name:"synthetic build",outcome:"success"}});
  const mock=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   expect(init?.method).toBe("GET");
   const p=new URL(String(input)).pathname;
   if(p==="/api/v3/projects")return Response.json({data:[{id:providerId,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
   if(p==="/api/v3/runs")return Response.json({data:[row],page:{next:null}});
   if(p==="/api/v3/runs/"+runId)return Response.json({data:row});
   if(p==="/api/v3/workflows")return Response.json({data:[{id:workflowId,references:{run:{id:runId}},attributes:{name:"build",outcome:"success"}}],page:{next:null}});
   if(p==="/api/v3/jobs")return Response.json({data:[makeJob()]});
   if(p==="/api/v3/jobs/"+jobId)return Response.json({data:makeJob(true)});
   if(p==="/api/v3/jobs/"+jobId+"/tests"){if(mismatch)throw Error("wrong owner");return new Response(JSON.stringify({name:"synthetic private test",result:"success"})+"\n");}
   if(p.endsWith("/artifacts"))return Response.json({data:[]});
   throw Error("unexpected provider call");
  });vi.stubGlobal("fetch",mock);
  const url="https://bridge.example/api/v1/diagnostics/"+runId+"?project_id=znect-forge&connection_id=forge-circleci";
  const result=await handleReadOnlyRequest(new Request(url),env,undefined,undefined,false,true);
  expect(result.status).toBe(200);
  const raw=await result.text(),body=JSON.parse(raw);
  expect(body.successful_test_observations).toMatchObject({source:"circleci_jsonl_only",count_scope:"observed_records",coverage:"sampled_jobs_only",reads_attempted:1,records:mismatch?[]:[{workflow_id:workflowId,job_id:jobId,counts:{total:1,passed:1,failed:0,skipped:0,unknown:0}}]});
  expect(raw).not.toContain("synthetic private test");
  expect(mock.mock.calls.map(([input])=>new URL(String(input)).pathname).includes("/api/v3/jobs/"+jobId+"/tests")).toBe(!mismatch);
  mock.mockClear();
  const normal=await handleReadOnlyRequest(new Request(url),env);
  expect(normal.status).toBe(200);expect(await normal.json()).not.toHaveProperty("successful_test_observations");
  expect(mock.mock.calls.map(([input])=>new URL(String(input)).pathname).includes("/api/v3/jobs/"+jobId+"/tests")).toBe(false);
 });
});


describe("request-local sealed relay identity reuse",()=>{
  it("counts exact inventory and both streams in one bounded budget without repeated project or job lookups",async()=>{
    const projectId="123e4567-e89b-42d3-a456-426614174000";
    const seen:string[]=[];
    const mock=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      const url=new URL(String(input));seen.push(url.pathname);expect(init?.method).toBe("GET");
      if(url.pathname==="/api/v3/projects")return Response.json({data:[{id:projectId,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
      if(url.pathname==="/api/v3/runs")return Response.json({data:[{id:runId,references:{project:{id:projectId}}}],page:{next:null}});
      if(url.pathname==="/api/v3/runs/"+runId)return Response.json({data:{id:runId,references:{project:{id:projectId}},attributes:{phase:"ended",current_outcome:"failed"}}});
      if(url.pathname==="/api/v3/workflows")return Response.json({data:[{id:workflowId,references:{run:{id:runId}},attributes:{name:"fixture"}}],page:{next:null}});
      if(url.pathname==="/api/v3/jobs")return Response.json({data:[{id:jobId,references:{project:{id:projectId},workflow:{id:workflowId}},attributes:{name:"tests",outcome:"failed"}}],page:{next:null}});
      if(url.pathname==="/api/v3/jobs/"+jobId)return Response.json({data:{id:jobId,references:{project:{id:projectId},workflow:{id:workflowId}},attributes:{name:"tests",outcome:"failed"}}});
      if(url.pathname==="/api/v3/jobs/"+jobId+"/stdout"||url.pathname==="/api/v3/jobs/"+jobId+"/stderr")return new Response("fixture");
      throw Error("unexpected fetch");
    });vi.stubGlobal("fetch",mock);
    const budget=new NetworkBudget(),local=createScopedRelayReadContext(env,"znect-forge","forge-circleci",budget);
    const call=(path:string,b=budget,origin="https://internal.invalid",connection="forge-circleci")=>handleReadOnlyRequest(new Request(origin+path+(path.includes("?")?"&":"?")+"project_id=znect-forge&connection_id="+connection),env,undefined,b,false,false,local);
    const run=await call("/api/v1/runs/"+runId);expect(run.status).toBe(200);expect((await run.json() as any).network_budget.requests_used).toBe(5);
    expect((await call("/api/v1/jobs/"+jobId)).status).toBe(200);
    for(const stream of ["stdout","stderr"]){const res=await call("/api/v1/jobs/"+jobId+"/logs?step_num=1&execution=0&stream="+stream);expect(res.status).toBe(200);expect((await res.json() as any).output).toBe("fixture");}
    expect(seen.filter(x=>x==="/api/v3/projects")).toHaveLength(1);
    expect(seen.filter(x=>x==="/api/v3/jobs/"+jobId)).toHaveLength(1);
    expect(budget.snapshot().requests_used).toBe(8);
    const count=seen.length;
    expect((await call("/api/v1/jobs/"+jobId,new NetworkBudget())).status).toBe(404);
    expect((await call("/api/v1/jobs/"+jobId,budget,"https://external.invalid")).status).toBe(404);
    expect((await call("/api/v1/jobs/"+jobId,budget,"https://internal.invalid","foreign")).status).toBe(404);
    expect(seen).toHaveLength(count);
    // A separate ordinary request must resolve ownership independently again.
    const separate=await handleReadOnlyRequest(new Request("https://bridge.example/api/v1/jobs/"+jobId+"?project_id=znect-forge&connection_id=forge-circleci"),env);
    expect(separate.status).toBe(200);expect(seen.filter(x=>x==="/api/v3/projects")).toHaveLength(2);expect(seen.filter(x=>x==="/api/v3/jobs/"+jobId)).toHaveLength(2);
  });
});
