import { afterEach, describe, expect, it, vi } from "vitest";
import { CircleCiReadOnlyAdapter, executionIndexSchema } from "../src/providers/circleci";

const PROJECT_ID = "123e4567-e89b-42d3-a456-426614174000";
const RUN_ID = "123e4567-e89b-42d3-a456-426614174001";
const WORKFLOW_ID = "123e4567-e89b-42d3-a456-426614174002";
const JOB_ID = "123e4567-e89b-42d3-a456-426614174003";
const scope = { projectId: "znect-forge", connectionId: "circleci-main" };

function response(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status });
}

function projectResponse(): Response {
  return response({
    data: [{ id: PROJECT_ID, attributes: { slug: "gh/Znect-god/znect-forge" } }]
  });
}

describe("CircleCI read-only provider adapter", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("normalizes project-scoped runs into the shared CI model", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({
        data: [{
          id: RUN_ID,
          references: {
            project: { id: PROJECT_ID },
            event: { attributes: { vcs: {
              branch: "main",
              revision: "abc123",
              commit: { subject: "Fix tests", url: "https://github.com/Znect-god/znect-build/commit/abc123" }
            } } }
          },
          attributes: {
            phase: "ended",
            outcome: "success",
            current_outcome: "failed",
            created_at: "2026-11-15T10:00:00Z"
          }
        }],
        page: { next: null }
      }));
    vi.stubGlobal("fetch", fetchMock);

    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");
    await expect(adapter.listRuns(scope, 10)).resolves.toEqual([{
      id: RUN_ID,
      projectId: "znect-forge",
      status: "failed",
      providerPhase: "ended",
      branch: "main",
      commitSha: "abc123",
      commitMessage: "Fix tests",
      createdAt: "2026-11-15T10:00:00.000Z"
    }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not trust undocumented top-level VCS aliases", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({
        data: [{
          id: RUN_ID,
          references: { project: { id: PROJECT_ID } },
          attributes: {
            phase: "ended",
            current_outcome: "succeeded",
            branch: "unverified-branch-alias",
            subject: "unverified-subject-alias",
            vcs_revision: "unverified-revision-alias",
            web_url: "https://app.circleci.com/pipelines/gh/Znect-god/znect-forge/1",
            start_time: "2026-11-15T10:00:00Z",
            ended_at: "2026-11-15T10:05:00Z",
            stop_time: "2026-11-15T10:05:00Z",
            stopped_at: "2026-11-15T10:05:00Z"
          }
        }],
        page: { next: null }
      }));
    vi.stubGlobal("fetch", fetchMock);

    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");
    const runs = await adapter.listRuns(scope, 1);
    expect(runs[0]).not.toHaveProperty("commitSha");
    expect(runs[0]).not.toHaveProperty("branch");
    expect(runs[0]).not.toHaveProperty("commitMessage");
    expect(runs[0]).not.toHaveProperty("url");
    expect(runs[0]).not.toHaveProperty("startedAt");
    expect(runs[0]).not.toHaveProperty("completedAt");
  });

  it("rejects a scope using a different registered connection before network access", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");

    await expect(adapter.listRuns({ ...scope, connectionId: "other-connection" }, 10))
      .rejects.toThrow("does not match the configured CircleCI project connection");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a different project even when the connection ID is reused", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");

    await expect(adapter.listRuns({ projectId: "another-project", connectionId: "circleci-main" }, 10))
      .rejects.toThrow("does not match the configured CircleCI project connection");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("checks job ownership before returning logs", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({
        data: {
          id: JOB_ID,
          references: {
            project: { id: PROJECT_ID },
            workflow: { id: WORKFLOW_ID }
          },
          attributes: { name: "unit-tests", status: "failed" }
        }
      }))
      .mockResolvedValueOnce(new Response("test failure output", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");

    await expect(adapter.getJobLogs(scope, JOB_ID, {
      step: 0, stream: "stderr", maxBytes: 1024
    })).resolves.toEqual({ text: "test failure output", truncated: false });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("normalizes failed actions and step numbers from a verified job detail", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({
        data: {
          id: JOB_ID,
          references: { project: { id: PROJECT_ID }, workflow: { id: WORKFLOW_ID } },
          attributes: {
            name: "unit-tests",
            phase: "completed",
            outcome: "failed",
            started_at: "2026-11-15T10:01:00Z",
            ended_at: "2026-11-15T10:04:00Z",
            parallel_executions: [[{
              name: "Run tests",
              num: 4,
              phase: "completed",
              type: "run",
              outcome: "failed",
              exit_code: 1
            }]]
          }
        }
      })));
    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");

    await expect(adapter.getJob(scope, JOB_ID)).resolves.toMatchObject({
      id: JOB_ID,
      workflowId: WORKFLOW_ID,
      startedAt: "2026-11-15T10:01:00.000Z",
      completedAt: "2026-11-15T10:04:00.000Z",
      steps: [{
        name: "Run tests",
        execution: 0,
        actions: [{
          name: "Run tests",
          status: "failed",
          outcome: "failed",
          exitCode: 1,
          stepNumber: 4
        }]
      }]
    });
  });

  it("does not mislabel job creation or undocumented time aliases as execution timestamps", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({
        data: {
          id: JOB_ID,
          references: { project: { id: PROJECT_ID }, workflow: { id: WORKFLOW_ID } },
          attributes: {
            name: "queued-job",
            phase: "queued",
            created_at: "2026-11-15T10:00:00Z",
            start_time: "2026-11-15T10:01:00Z",
            stop_time: "2026-11-15T10:04:00Z",
            stopped_at: "2026-11-15T10:04:00Z"
          }
        }
      })));
    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");

    await expect(adapter.getJob(scope, JOB_ID)).resolves.toMatchObject({
      id: JOB_ID,
      status: "queued"
    });
    const job = await adapter.getJob(scope, JOB_ID);
    expect(job).not.toHaveProperty("startedAt");
    expect(job).not.toHaveProperty("completedAt");
  });

  it("maps API v3 nested step arrays to zero-based parallel execution indexes", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({
        data: {
          id: JOB_ID,
          references: { project: { id: PROJECT_ID }, workflow: { id: WORKFLOW_ID } },
          attributes: {
            name: "parallel-tests",
            parallel_executions: [
              [{ name: "worker zero", num: 0, phase: "completed", type: "run", outcome: "success" }],
              [
                { name: "worker one", num: 7, phase: "completed", type: "run", is_insignificant: false, outcome: "failed", exit_code: 1 },
                { name: "allowed cleanup", num: 8, phase: "completed", type: "run", is_insignificant: true, outcome: "failed", exit_code: 1 }
              ]
            ]
          }
        }
      })));
    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");
    await expect(adapter.getJob(scope, JOB_ID)).resolves.toMatchObject({
      steps: [
        { execution: 0, actions: [{ stepNumber: 0, status: "success" }] },
        { execution: 1, actions: [
          { stepNumber: 7, status: "failed", exitCode: 1, isInsignificant: false },
          { stepNumber: 8, status: "failed", exitCode: 1, isInsignificant: true }
        ] }
      ]
    });
  });

  it("preserves parallel execution identity for artifacts and requires it to disambiguate duplicate paths", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({
        data: {
          id: JOB_ID,
          references: { project: { id: PROJECT_ID }, workflow: { id: WORKFLOW_ID } },
          attributes: { name: "parallel-tests", phase: "completed", outcome: "success" }
        }
      }))
      .mockResolvedValueOnce(response({
        data: [
          { id: "artifact-zero", attributes: { path: "reports/junit.xml", url: "https://s3.amazonaws.com/bucket/zero.xml", execution: 0 } },
          { id: "artifact-one", attributes: { path: "reports/junit.xml", url: "https://s3.amazonaws.com/bucket/one.xml", execution: 1 } }
        ]
      }))
      .mockResolvedValueOnce(response({
        data: [
          { id: "artifact-zero", attributes: { path: "reports/junit.xml", url: "https://s3.amazonaws.com/bucket/zero.xml", execution: 0 } },
          { id: "artifact-one", attributes: { path: "reports/junit.xml", url: "https://s3.amazonaws.com/bucket/one.xml", execution: 1 } }
        ]
      }))
      .mockResolvedValueOnce(new Response("<testsuite name=\"worker-one\"/>", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");

    await expect(adapter.listArtifacts(scope, JOB_ID)).resolves.toMatchObject([
      { path: "reports/junit.xml", execution: 0 },
      { path: "reports/junit.xml", execution: 1 }
    ]);
    await expect(adapter.getArtifact(scope, JOB_ID, "reports/junit.xml", 256, 1)).resolves.toEqual({
      path: "reports/junit.xml",
      content: "<testsuite name=\"worker-one\"/>",
      truncated: false,
      execution: 1,
      sourceBytesRead: new TextEncoder().encode("<testsuite name=\"worker-one\"/>").byteLength
    });
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it.each([-1, 1.5, Number.MAX_SAFE_INTEGER + 1, "512"])(
    "rejects invalid artifact size metadata (%s)",
    async (size) => {
      const fetchMock = vi.fn()
        .mockResolvedValueOnce(projectResponse())
        .mockResolvedValueOnce(response({
          data: {
            id: JOB_ID,
            references: { project: { id: PROJECT_ID }, workflow: { id: WORKFLOW_ID } },
            attributes: { name: "unit-tests", phase: "completed", outcome: "success" }
          }
        }))
        .mockResolvedValueOnce(response({
          data: [{ id: "artifact-invalid-size", attributes: {
            path: "test-results/junit.xml",
            url: "https://s3.amazonaws.com/bucket/report.xml",
            size
          } }]
        }));
      vi.stubGlobal("fetch", fetchMock);
      const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");

      await expect(adapter.listArtifacts(scope, JOB_ID))
        .rejects.toThrow("invalid artifact size");
      expect(fetchMock).toHaveBeenCalledTimes(3);
    }
  );

  it("preserves zero and positive integer artifact sizes", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({
        data: {
          id: JOB_ID,
          references: { project: { id: PROJECT_ID }, workflow: { id: WORKFLOW_ID } },
          attributes: { name: "unit-tests", phase: "completed", outcome: "success" }
        }
      }))
      .mockResolvedValueOnce(response({
        data: [
          { id: "empty", attributes: { path: "junit/empty.xml", size: 0 } },
          { id: "report", attributes: { path: "junit/report.xml", size: 512 } }
        ]
      }));
    vi.stubGlobal("fetch", fetchMock);
    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");

    await expect(adapter.listArtifacts(scope, JOB_ID)).resolves.toMatchObject([
      { path: "junit/empty.xml", size: 0 },
      { path: "junit/report.xml", size: 512 }
    ]);
  });

  it("rejects malformed API v3 step records instead of dropping diagnostics", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({
        data: {
          id: JOB_ID,
          references: { project: { id: PROJECT_ID }, workflow: { id: WORKFLOW_ID } },
          attributes: {
            parallel_executions: [[{ name: "missing step number", phase: "completed", type: "run" }]]
          }
        }
      })));
    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");
    await expect(adapter.getJob(scope, JOB_ID)).rejects.toThrow("malformed job step data");
  });

  it("rejects job details missing the API-required workflow relationship", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({
        data: { id: JOB_ID, references: { project: { id: PROJECT_ID } }, attributes: { name: "unit-tests" } }
      })));
    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");
    await expect(adapter.getJob(scope, JOB_ID))
      .rejects.toThrow("valid workflow ownership reference");
  });

  it("rejects a workflow whose explicit run reference differs from the requested run", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({
        data: [{ id: RUN_ID, references: { project: { id: PROJECT_ID } } }],
        page: { next: null }
      }))
      .mockResolvedValueOnce(response({
        data: { id: RUN_ID, attributes: { status: "success" }, references: { project: { id: PROJECT_ID } } }
      }))
      .mockResolvedValueOnce(response({
        data: [{
          id: WORKFLOW_ID,
          references: { run: { id: "123e4567-e89b-42d3-a456-426614174099" } },
          attributes: { phase: "ended", outcome: "success" }
        }],
        page: { next: null }
      }));
    vi.stubGlobal("fetch", fetchMock);
    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");

    await expect(adapter.listWorkflows(scope, RUN_ID))
      .rejects.toThrow("does not belong to the selected run");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("rejects a job whose workflow reference differs from the selected run workflow", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({
        data: [{ id: RUN_ID, references: { project: { id: PROJECT_ID } } }],
        page: { next: null }
      }))
      .mockResolvedValueOnce(response({
        data: { id: RUN_ID, attributes: { phase: "ended", current_outcome: "succeeded" }, references: { project: { id: PROJECT_ID } } }
      }))
      .mockResolvedValueOnce(response({
        data: [{ id: WORKFLOW_ID, references: { run: { id: RUN_ID } }, attributes: { phase: "ended", outcome: "success" } }],
        page: { next: null }
      }))
      .mockResolvedValueOnce(response({
        data: [{
          id: JOB_ID,
          references: {
            project: { id: PROJECT_ID },
            workflow: { id: "123e4567-e89b-42d3-a456-426614174099" }
          },
          attributes: { phase: "ended", outcome: "failed" }
        }],
      }));
    vi.stubGlobal("fetch", fetchMock);
    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");

    await expect(adapter.listJobs(scope, RUN_ID, WORKFLOW_ID))
      .rejects.toThrow("does not belong to the selected run workflow");
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("refuses to read job logs when the job belongs to another project", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({
        data: {
          id: JOB_ID,
          references: { project: { id: RUN_ID }, workflow: { id: WORKFLOW_ID } },
          attributes: { status: "failed" }
        }
      }));
    vi.stubGlobal("fetch", fetchMock);
    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");

    await expect(adapter.getJobLogs(scope, JOB_ID, {
      step: 0, stream: "stderr", maxBytes: 1024
    })).rejects.toThrow("does not belong to the selected project");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries a run lookup after a transient CircleCI API failure", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({ message: "temporary failure" }, 503))
      .mockResolvedValueOnce(response({
        data: [{
          id: RUN_ID,
          references: { project: { id: PROJECT_ID } },
          attributes: { phase: "ended", current_outcome: "succeeded" }
        }],
        page: { next: null }
      }))
      .mockResolvedValueOnce(response({
        data: {
          id: RUN_ID,
          references: { project: { id: PROJECT_ID } },
          attributes: { phase: "ended", current_outcome: "succeeded" }
        }
      }));
    vi.stubGlobal("fetch", fetchMock);
    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");

    await expect(adapter.getRun(scope, RUN_ID)).rejects.toThrow("HTTP 503");
    await expect(adapter.getRun(scope, RUN_ID)).resolves.toMatchObject({
      id: RUN_ID,
      projectId: "znect-forge",
      status: "success"
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("shares one in-flight read for concurrent requests to the same run", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({
        data: [{
          id: RUN_ID,
          references: { project: { id: PROJECT_ID } },
          attributes: { phase: "ended", current_outcome: "succeeded" }
        }],
        page: { next: null }
      }))
      .mockResolvedValueOnce(response({
        data: {
          id: RUN_ID,
          references: { project: { id: PROJECT_ID } },
          attributes: { phase: "ended", current_outcome: "succeeded" }
        }
      }));
    vi.stubGlobal("fetch", fetchMock);
    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");

    const [first, second] = await Promise.all([
      adapter.getRun(scope, RUN_ID),
      adapter.getRun(scope, RUN_ID)
    ]);
    expect(first).toEqual(second);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("retries project resolution after a transient CircleCI API failure", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ message: "temporary failure" }, 503))
      .mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({
        data: [{
          id: RUN_ID,
          references: { project: { id: PROJECT_ID } },
          attributes: { phase: "ended", current_outcome: "succeeded" }
        }],
        page: { next: null }
      }))
      .mockResolvedValueOnce(response({
        data: {
          id: RUN_ID,
          references: { project: { id: PROJECT_ID } },
          attributes: { phase: "ended", current_outcome: "succeeded" }
        }
      }));
    vi.stubGlobal("fetch", fetchMock);
    const adapter = new CircleCiReadOnlyAdapter("token", "gh/Znect-god/znect-forge", "znect-forge", "circleci-main");

    await expect(adapter.getRun(scope, RUN_ID)).rejects.toThrow("HTTP 503");
    await expect(adapter.getRun(scope, RUN_ID)).resolves.toMatchObject({ id: RUN_ID, status: "success" });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});

describe("parallel execution shape compatibility",()=>{
  afterEach(()=>vi.unstubAllGlobals());
  const step={name:"Fetch source",num:4,phase:"completed",type:"run",outcome:"failed",exit_code:1};
  function adapterFor(executions:unknown){
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(projectResponse()).mockResolvedValueOnce(response({
      data:{id:JOB_ID,references:{project:{id:PROJECT_ID},workflow:{id:WORKFLOW_ID}},attributes:{outcome:"failed",parallel_executions:executions}}
    })));
    return new CircleCiReadOnlyAdapter("token","gh/Znect-god/znect-forge","znect-forge","circleci-main");
  }
  it("preserves explicit execution indexes instead of renumbering them",async()=>{
    for(const shape of [[{execution:3,steps:[step]}],[{index:3,steps:[step]}],[{index:3,execution:3,steps:[step]}],{"3":[step]}]){
      const job=await adapterFor(shape).getJob(scope,JOB_ID);
      expect(job.steps).toMatchObject([{execution:3,actions:[{stepNumber:4,exitCode:1,status:"failed"}]}]);
    }
  });
  it("rejects ambiguous shapes and duplicate execution or step numbers",async()=>{
    for(const shape of [[{steps:[step]}],[{index:3,execution:2,steps:[step]}],[{index:3,steps:[step]},{execution:3,steps:[step]}],[{index:null,execution:3,steps:[step]}],[{execution:0,steps:[step]},{execution:0,steps:[step]}],[[step],null],{"01":[step]},1]){
      await expect(adapterFor(shape).getJob(scope,JOB_ID)).rejects.toThrow("malformed job execution");
    }
    await expect(adapterFor([[step,step]]).getJob(scope,JOB_ID)).rejects.toThrow("malformed job step data");
  });
});

describe("safe execution schema probe",()=>{
 afterEach(()=>vi.unstubAllGlobals());
 it("reports only known field types without exposing values or arbitrary keys",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(projectResponse()).mockResolvedValueOnce(response({
    data:{id:JOB_ID,references:{project:{id:PROJECT_ID},workflow:{id:WORKFLOW_ID}},attributes:{parallelism:1,parallel_executions:[{index:"private-value",node_index:0,steps:[],secret_key:"private-value"}]}}
  })));
  const adapter=new CircleCiReadOnlyAdapter("token","gh/Znect-god/znect-forge","znect-forge","circleci-main");
  let failure:unknown;
  try{await adapter.getJob(scope,JOB_ID);}catch(error){failure=error;}
  const shape=executionIndexSchema(failure);
  expect(shape).toContain("index=string;execution=absent");
  expect(shape).toContain("node_index=integer");
  expect(shape).toContain("steps=array");
  expect(shape).toContain("job_parallelism=integer");
  expect(shape).not.toContain("private-value");
  expect(shape).not.toContain("secret_key");
  expect(executionIndexSchema(new Error("private-value"))).toBeUndefined();
 });
});

describe("verified single-execution wrapper",()=>{
 afterEach(()=>vi.unstubAllGlobals());
 const step={name:"Fetch source",num:4,phase:"completed",type:"run",outcome:"failed",exit_code:1};
 const adapterFor=(shape:unknown,attrs:Record<string,unknown>={},target?:string,workflow=WORKFLOW_ID)=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(projectResponse()).mockResolvedValueOnce(response({
    data:{id:JOB_ID,references:{project:{id:PROJECT_ID},workflow:{id:workflow}},attributes:{outcome:"failed",parallel_executions:shape,...attrs}}
  })));
  return new CircleCiReadOnlyAdapter("token","gh/Znect-god/znect-forge","znect-forge","circleci-main",undefined,WORKFLOW_ID,target);
 };
 it("maps singleton unnumbered wrapper only with confirmed serial execution",async()=>{
  for(const adapter of [()=>adapterFor([{steps:[step]}],{},JOB_ID),()=>adapterFor([{steps:[step]}],{parallelism:1})]){
   expect((await adapter().getJob(scope,JOB_ID)).steps).toMatchObject([{execution:0,actions:[{stepNumber:4,status:"failed"}]}]);
  }
 });
 it("refuses ambiguous, contradictory, and out-of-scope fallback",async()=>{
  for(const adapter of [()=>adapterFor([{steps:[step]}]),()=>adapterFor([{steps:[step]}],{parallelism:2},JOB_ID),
   ()=>adapterFor([{steps:[step]},{steps:[step]}],{},JOB_ID),
   ()=>adapterFor([{index:null,steps:[step]}],{},JOB_ID),
   ()=>adapterFor([{node_index:2,steps:[step]}],{},JOB_ID),
   ()=>adapterFor([{steps:[step]}],{},RUN_ID),
   ()=>adapterFor([{steps:[step]}],{},JOB_ID,RUN_ID)]){
    await expect(adapter().getJob(scope,JOB_ID)).rejects.toThrow("malformed job execution");
  }
 });
  it.each(["verified","wrong-project","wrong-workflow","parallel","wrong-id","strict"] as const)("recovers an omitted singleton execution index only with independent matching v2 evidence: %s",async(mode)=>{
    const fetchMock=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      expect(init?.method).toBe("GET");
      const url=new URL(String(input));
      if(url.pathname==="/api/v3/projects")return projectResponse();
      if(url.pathname==="/api/v3/jobs/"+JOB_ID)return response({data:{id:JOB_ID,references:{project:{id:PROJECT_ID},workflow:{id:WORKFLOW_ID}},attributes:{
        name:"fetch-source",outcome:"failed",parallel_executions:[{steps:[{name:"Fetch source",num:7,phase:"completed",type:"run",outcome:"failed",exit_code:1}]}]
      }}});
      if(url.pathname==="/api/v2/workflow/"+WORKFLOW_ID+"/job")return response({items:[{id:mode==="wrong-id"?RUN_ID:JOB_ID,job_number:123,project_slug:"gh/Znect-god/znect-forge"}]});
      if(url.pathname==="/api/v2/project/gh/Znect-god/znect-forge/job/123")return response({
        number:123,project:{slug:mode==="wrong-project"?"gh/Znect-god/other":"gh/Znect-god/znect-forge"},
        latest_workflow:{id:mode==="wrong-workflow"?RUN_ID:WORKFLOW_ID},
        parallelism:mode==="parallel"?2:1,parallel_runs:[{index:0}]
      });
      if(url.pathname==="/api/v3/jobs/"+JOB_ID+"/stderr"){
        expect(url.searchParams.get("filter[step_num]")).toBe("7");
        expect(url.searchParams.get("filter[execution]")).toBe("0");
        return new Response("synthetic fetch error");
      }
      throw Error("unexpected request");
    });
    vi.stubGlobal("fetch",fetchMock);
    const adapter=new CircleCiReadOnlyAdapter("token","gh/Znect-god/znect-forge","znect-forge","circleci-main",undefined,undefined,undefined,mode!=="strict");
    if(mode==="verified"){
      const job=await adapter.getJob(scope,JOB_ID);
      expect(job.steps).toMatchObject([{execution:0,actions:[{stepNumber:7,exitCode:1}]}]);
      await expect(adapter.getJobLogs(scope,JOB_ID,{step:7,execution:0,stream:"stderr",maxBytes:1024})).resolves.toMatchObject({text:"synthetic fetch error"});
      expect(fetchMock).toHaveBeenCalledTimes(5);
    }else{
      await expect(adapter.getJob(scope,JOB_ID)).rejects.toThrow("malformed job execution: index");
      expect(fetchMock.mock.calls.some(([input])=>new URL(String(input)).pathname.endsWith("/stderr"))).toBe(false);
      if(mode==="strict")expect(fetchMock).toHaveBeenCalledTimes(2);
      if(mode==="wrong-id")expect(fetchMock).toHaveBeenCalledTimes(3);
    }
  });

});

import {createStreamLogBudget,STREAM_LOG_MAX_BYTES} from "../src/network-budget";
describe("E3 internal scoped job stream",()=>{
 afterEach(()=>vi.unstubAllGlobals());
 const job=(id=PROJECT_ID)=>response({data:{id:JOB_ID,references:{project:{id},workflow:{id:WORKFLOW_ID}},attributes:{name:"build",outcome:"failed"}}});
 it("streams a 25 MiB job only after ownership, with fixed GET path and no extra request",async()=>{
  let remaining=STREAM_LOG_MAX_BYTES;const block=new Uint8Array(64*1024).fill(65);
  const mock=vi.fn().mockResolvedValueOnce(projectResponse()).mockResolvedValueOnce(job()).mockResolvedValueOnce(new Response(new ReadableStream<Uint8Array>({pull(c){if(!remaining){c.close();return;}remaining-=block.length;c.enqueue(block);}},{highWaterMark:0})));
  vi.stubGlobal("fetch",mock);const budget=createStreamLogBudget();const a=new CircleCiReadOnlyAdapter("token","gh/Znect-god/znect-forge","znect-forge","circleci-main",budget);
  let count=0;const r=await a.consumeJobLog(scope,JOB_ID,{step:104,execution:2,stream:"stderr"},chunk=>{count+=chunk.length;});
  expect(r).toEqual({bytesRead:STREAM_LOG_MAX_BYTES,truncated:false});expect(count).toBe(STREAM_LOG_MAX_BYTES);expect(mock).toHaveBeenCalledTimes(3);
  const url=new URL(String(mock.mock.calls[2][0]));expect(url.origin).toBe("https://circleci.com");expect(url.pathname).toBe("/api/v3/jobs/"+JOB_ID+"/stderr");
  expect(url.searchParams.get("filter[step_num]")).toBe("104");expect(url.searchParams.get("filter[execution]")).toBe("2");
  expect(mock.mock.calls[2][1]).toMatchObject({method:"GET",redirect:"manual"});expect(budget.snapshot().requests_used).toBe(3);
 });
 it("does not read foreign scope or foreign job bytes",async()=>{
  const mock=vi.fn().mockResolvedValueOnce(projectResponse()).mockResolvedValueOnce(job("123e4567-e89b-42d3-a456-426614174999"));vi.stubGlobal("fetch",mock);
  const a=new CircleCiReadOnlyAdapter("token","gh/Znect-god/znect-forge","znect-forge","circleci-main",createStreamLogBudget()),consume=vi.fn();
  await expect(a.consumeJobLog({...scope,connectionId:"other"},JOB_ID,{step:1,stream:"stdout"},consume)).rejects.toThrow();expect(mock).not.toHaveBeenCalled();
  await expect(a.consumeJobLog(scope,JOB_ID,{step:1,stream:"stdout"},consume)).rejects.toThrow();expect(mock).toHaveBeenCalledTimes(2);expect(consume).not.toHaveBeenCalled();
 });
 it("retains typed 429 and never exposes a provider error body to the consumer",async()=>{
  const mock=vi.fn().mockResolvedValueOnce(projectResponse()).mockResolvedValueOnce(job()).mockResolvedValueOnce(new Response("PRIVATE BODY",{status:429,headers:{"retry-after":"17"}}));vi.stubGlobal("fetch",mock);
  const budget=createStreamLogBudget(),a=new CircleCiReadOnlyAdapter("token","gh/Znect-god/znect-forge","znect-forge","circleci-main",budget),consume=vi.fn();
  await expect(a.consumeJobLog(scope,JOB_ID,{step:1,stream:"stdout"},consume)).rejects.toMatchObject({retryAfterSeconds:17});expect(mock).toHaveBeenCalledTimes(3);expect(consume).not.toHaveBeenCalled();expect(budget.snapshot().upstream_rate_limited).toBe(true);
 });
});


describe("E3 scoped binary artifact adapter",()=>{
 afterEach(()=>vi.unstubAllGlobals());
 const job=(id=PROJECT_ID)=>response({data:{id:JOB_ID,references:{project:{id},workflow:{id:WORKFLOW_ID}},attributes:{name:"build",outcome:"success"}}});
 const path="build/app.apk",url="https://fixture.s3.amazonaws.com/app.apk",signal=new AbortController().signal;
 const adapter=()=>new CircleCiReadOnlyAdapter("token","gh/Znect-god/znect-forge","znect-forge","circleci-main");
 it("verifies project/job ownership before listing and opening the binary",async()=>{
  const mock=vi.fn().mockResolvedValueOnce(projectResponse()).mockResolvedValueOnce(job()).mockResolvedValueOnce(response({data:[{attributes:{path,url,execution:1,size:4}}]})).mockResolvedValueOnce(new Response(new Uint8Array([0,255,1,128]),{headers:{"content-length":"4"}}));
  vi.stubGlobal("fetch",mock);const a=adapter();
  const r=await a.openArtifactStream(scope,JOB_ID,path,1,signal);
  expect(r.size).toBe(4);expect(r.execution).toBe(1);
  const reader=r.body.getReader(),first=await reader.read();expect(Array.from(first.value??[])).toEqual([0,255,1,128]);expect((await reader.read()).done).toBe(true);
  expect(mock.mock.calls.map(c=>new URL(String(c[0])).pathname)).toEqual(["/api/v3/projects","/api/v3/jobs/"+JOB_ID,"/api/v3/jobs/"+JOB_ID+"/artifacts","/app.apk"]);
 });
 it("refuses foreign scope, foreign job and ambiguous parallel artifact before the bytes endpoint",async()=>{
  const mock=vi.fn().mockResolvedValueOnce(projectResponse()).mockResolvedValueOnce(job("123e4567-e89b-42d3-a456-426614174999"));vi.stubGlobal("fetch",mock);
  const a=adapter();await expect(a.openArtifactStream({...scope,connectionId:"other"},JOB_ID,path,1,signal)).rejects.toThrow();expect(mock).not.toHaveBeenCalled();
  await expect(a.openArtifactStream(scope,JOB_ID,path,1,signal)).rejects.toThrow();expect(mock).toHaveBeenCalledTimes(2);
  const ambiguous=vi.fn().mockResolvedValueOnce(projectResponse()).mockResolvedValueOnce(job()).mockResolvedValueOnce(response({data:[{attributes:{path,url,execution:0}},{attributes:{path,url,execution:1}}]}));
  vi.stubGlobal("fetch",ambiguous);await expect(adapter().openArtifactStream(scope,JOB_ID,path,undefined,signal)).rejects.toThrow("ambiguous");expect(ambiguous).toHaveBeenCalledTimes(3);
 });
});

describe("bounded one-page artifact observation coverage",()=>{
  afterEach(()=>vi.unstubAllGlobals());
  it.each([
    {page:undefined,verified:false},
    {page:{next:"cursor-2"},verified:false},
    {page:{next:null},verified:true}
  ])("returns existing first-page metadata with explicit pagination=$page",async({page,verified})=>{
    const f=vi.fn().mockResolvedValueOnce(projectResponse())
      .mockResolvedValueOnce(response({data:{id:JOB_ID,references:{project:{id:PROJECT_ID},workflow:{id:WORKFLOW_ID}},attributes:{name:"build",outcome:"failed"}}}))
      .mockResolvedValueOnce(response({data:[{id:"report",attributes:{path:"junit/report.xml",execution:0}}],...(page===undefined?{}:{page})}));
    vi.stubGlobal("fetch",f);
    const adapter=new CircleCiReadOnlyAdapter("token","gh/Znect-god/znect-forge","znect-forge","circleci-main");
    const result=await adapter.listObservedArtifacts(scope,JOB_ID);
    expect(result).toMatchObject({paginationVerified:verified,items:[{id:"report",path:"junit/report.xml",execution:0}]});
    expect(f).toHaveBeenCalledTimes(3);
    expect(f.mock.calls.filter(call=>String(call[0]).includes("/artifacts"))).toHaveLength(1);
  });
  it("does not claim complete observation after dropping an unprojectable row or finding duplicate exact path/execution",async()=>{
    for(const rows of [
      [{id:"missing-path",attributes:{}}],
      [{id:"first",attributes:{path:"junit/report.xml",execution:0}},{id:"second",attributes:{path:"junit/report.xml",execution:0}}]
    ]){
      const f=vi.fn().mockResolvedValueOnce(projectResponse())
        .mockResolvedValueOnce(response({data:{id:JOB_ID,references:{project:{id:PROJECT_ID},workflow:{id:WORKFLOW_ID}},attributes:{name:"build",outcome:"failed"}}}))
        .mockResolvedValueOnce(response({data:rows,page:{next:null}}));
      vi.stubGlobal("fetch",f);
      const adapter=new CircleCiReadOnlyAdapter("token","gh/Znect-god/znect-forge","znect-forge","circleci-main");
      expect((await adapter.listObservedArtifacts(scope,JOB_ID)).paginationVerified).toBe(false);
      expect(f).toHaveBeenCalledTimes(3);
    }
  });
});

describe("provider timestamps are observed instants, not guessed civil times",()=>{
  afterEach(()=>vi.unstubAllGlobals());
  it.each([
    ["2026-02-29T04:05:06Z",undefined], ["2026-02-30T00:00:00Z",undefined],
    ["2026-12-01T10:00:00",undefined], ["2026-12-01",undefined], ["3",undefined],
    ["2026-12-01T24:00:00Z",undefined], ["2026-12-01T10:00:00Z\n",undefined],
    ["1900-02-29T00:00:00Z",undefined],["2000-02-29T00:00:00Z","2000-02-29T00:00:00.000Z"],
    ["2026-04-31T12:00:00Z",undefined],["2026-13-01T10:00:00Z",undefined],["2026-01-00T10:00:00Z",undefined],
    ["2026-12-01T10:60:00Z",undefined],["2026-12-01T10:00:60Z",undefined],["2026-12-01T10:00:00+24:00",undefined],
    ["2026-12-01T10:00:00-03:60",undefined],["2026-12-01T10:00Z",undefined],
    ["0000-01-01T00:00:00+00:01",undefined],["9999-12-31T23:59:59-00:01",undefined],
    ["2024-02-29t10:00:00z","2024-02-29T10:00:00.000Z"],
    ["2024-02-29T10:00:00.123456Z","2024-02-29T10:00:00.123Z"],
    ["2026-12-01T15:00:00+05:00","2026-12-01T10:00:00.000Z"]
  ])("maps created_at %s without calendar rollover or a local-time guess",async(created_at,expected)=>{
    const fetchMock=vi.fn().mockResolvedValueOnce(projectResponse()).mockResolvedValueOnce(response({data:[{
      id:RUN_ID,references:{project:{id:PROJECT_ID}},attributes:{phase:"ended",current_outcome:"failed",created_at}
    }],page:{next:null}}));
    vi.stubGlobal("fetch",fetchMock);
    const adapter=new CircleCiReadOnlyAdapter("token","gh/Znect-god/znect-forge","znect-forge","circleci-main");
    const [run]=await adapter.listRuns(scope,1);
    expect(run.createdAt).toBe(expected);
    expect(run).toMatchObject({id:RUN_ID,projectId:"znect-forge",status:"failed"});
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("keeps valid job completion but does not publish an invalid start as an observed timestamp",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(projectResponse()).mockResolvedValueOnce(response({data:{
      id:JOB_ID,references:{project:{id:PROJECT_ID},workflow:{id:WORKFLOW_ID}},attributes:{
        name:"unit-tests",phase:"completed",outcome:"failed",started_at:"2026-02-30T10:00:00Z",ended_at:"2026-03-02T10:01:00Z"
      }
    }})));
    const adapter=new CircleCiReadOnlyAdapter("token","gh/Znect-god/znect-forge","znect-forge","circleci-main");
    const job=await adapter.getJob(scope,JOB_ID);
    expect(job).not.toHaveProperty("startedAt");
    expect(job.completedAt).toBe("2026-03-02T10:01:00.000Z");
  });
});
