import { afterEach, describe, expect, it, vi } from "vitest";
import {
  circleV3Get,
  circleV3GetText,
  getCircleCiJob,
  getCircleCiRun,
  getCircleCiRunForProject,
  getCircleCiWorkflowForRun,
  assertCircleCiJobOwnership,
  assertCircleCiRunOwnership,
  getCircleCiJobStepOutput,
  getCircleCiJobTests,
  getCircleCiJobArtifact,
  openCircleCiJobArtifactStream,
  listCircleCiJobArtifacts,
  isCircleCiUuid,
  listCircleCiJobs,
  listCircleCiRuns,
  listCircleCiWorkflows,
  resolveCircleCiProject, verifyLegacySingleExecution
} from "../src/circleci-v3";

const PROJECT_ID = "123e4567-e89b-42d3-a456-426614174000";
const RUN_ID = "123e4567-e89b-42d3-a456-426614174001";
const WORKFLOW_ID = "123e4567-e89b-42d3-a456-426614174002";
const JOB_ID = "123e4567-e89b-42d3-a456-426614174003";

describe("CircleCI API v3 client", () => {
  it("resolves the complete opaque project slug through the fixed API filter",async()=>{
    const slug="circleci/34R3kN5RtfEE7v4sa4nWAU/4nYdoKGkb6RXn7JGt8SQtg";
    const mock=vi.fn().mockImplementation(()=>Response.json({data:[{id:PROJECT_ID,attributes:{slug}}]}));
    vi.stubGlobal("fetch",mock);
    await expect(resolveCircleCiProject("token",slug)).resolves.toMatchObject({id:PROJECT_ID});
    expect(new URL(mock.mock.calls[0][0]).searchParams.get("filter[slug]")).toBe(slug);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("rejects duplicated job identities in the same workflow collection", async () => {
    vi.stubGlobal("fetch",vi.fn().mockImplementation(()=>Response.json({data:[{id:JOB_ID},{id:JOB_ID}]})));
    await expect(listCircleCiJobs("token",WORKFLOW_ID)).rejects.toThrow("repeated a job ID");
  });

  it("recognizes UUIDs and rejects slug-like resource IDs", () => {
    expect(isCircleCiUuid(PROJECT_ID)).toBe(true);
    expect(isCircleCiUuid("gh/Znect-god/znect-forge")).toBe(false);
  });

  it("uses fixed API v3 origin, GET and Bearer authentication", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: [], page: { next: null } }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(circleV3Get("synthetic-token", "/api/v3/runs?filter%5Bproject_id%5D=" + PROJECT_ID))
      .resolves.toEqual({ data: [], page: { next: null } });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("https://circleci.com/api/v3/runs?");
    expect(init).toMatchObject({
      method: "GET",
      headers: {
        Authorization: "Bearer synthetic-token",
        Accept: "application/json"
      },
      redirect: "manual"
    });
    expect(init.signal).toBeDefined();
  });

  it("rejects paths that attempt to escape the fixed API origin", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(circleV3Get("token", "https://attacker.example/api/v3/runs"))
      .rejects.toThrow("Invalid internal CircleCI API v3 path.");
    await expect(circleV3Get("token", "/api/v3/../v2/me"))
      .rejects.toThrow("Invalid internal CircleCI API v3 path.");
    await expect(circleV3Get("token", "/api/v3//evil"))
      .rejects.toThrow("Invalid internal CircleCI API v3 path.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([401, 403, 404, 429])("sanitizes upstream HTTP %i errors", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response("sensitive upstream details", {
        status,
        headers: status === 429 ? { "retry-after": "17" } : undefined
      })
    ));
    const expected = status === 401
      ? "CircleCI API v3 authentication failed (HTTP 401). Check whether CIRCLECI_TOKEN is a valid, unexpired Personal API Token."
      : status === 403
        ? "CircleCI API v3 authorization failed (HTTP 403). The authenticated account or token does not have access to this project."
        : status === 404
          ? "The requested CircleCI API v3 resource was not found or is not accessible."
          : "CircleCI API v3 rate limit exceeded. Retry after 17 seconds.";
    await expect(circleV3Get("token", "/api/v3/runs")).rejects.toThrow(expected);
  });

  it("reports the upstream Retry-After interval for text endpoints and discards error bodies", async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new TextEncoder().encode("sensitive upstream details")); },
      cancel() { cancelled = true; }
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, {
      status: 429,
      headers: { "retry-after": "17" }
    })));
    await expect(circleV3GetText("token", `/api/v3/jobs/${JOB_ID}/stdout`))
      .rejects.toThrow("CircleCI API v3 rate limit exceeded. Retry after 17 seconds.");
    expect(cancelled).toBe(true);
  });

  it("normalizes upstream network and timeout failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(
      new DOMException("sensitive runtime detail", "TimeoutError")
    ));
    await expect(circleV3Get("token", "/api/v3/runs"))
      .rejects.toThrow("CircleCI API request timed out.");

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(
      new TypeError("sensitive socket detail")
    ));
    await expect(circleV3GetText("token", "/api/v3/jobs/" + JOB_ID + "/stdout"))
      .rejects.toThrow("CircleCI API request failed due to a network or TLS error.");
  });

  it("rejects malformed and oversized JSON bodies", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("{broken", { status: 200 })));
    await expect(circleV3Get("token", "/api/v3/runs"))
      .rejects.toThrow("CircleCI API returned invalid JSON.");

    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ data: "x".repeat(1_000_001) }), { status: 200 })
    ));
    await expect(circleV3Get("token", "/api/v3/runs"))
      .rejects.toThrow("CircleCI API response exceeded the configured size limit.");
  });

  it("resolves one project by slug and validates its returned UUID", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: [{ id: PROJECT_ID, attributes: { slug: "gh/Znect-god/znect-forge" } }]
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(resolveCircleCiProject("token", "gh/Znect-god/znect-forge"))
      .resolves.toMatchObject({ id: PROJECT_ID });
    expect(fetchMock.mock.calls[0][0]).toContain("filter%5Bslug%5D=gh%2FZnect-god%2Fznect-forge");
  });

  it("resolves the explicitly supported github/ CircleCI API v3 slug alias", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: [{ id: PROJECT_ID, attributes: { slug: "github/Znect-god/znect-forge" } }]
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(resolveCircleCiProject("token", "github/Znect-god/znect-forge"))
      .resolves.toMatchObject({ id: PROJECT_ID });
    expect(fetchMock.mock.calls[0][0]).toContain("filter%5Bslug%5D=github%2FZnect-god%2Fznect-forge");
  });

  it("rejects unsupported CircleCI project slug prefixes before network access", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(resolveCircleCiProject("token", "gitlab/Znect-god/znect-forge"))
      .rejects.toThrow("Invalid CircleCI GitHub project slug.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects zero, multiple, or explicitly mismatched project resolutions", async () => {
    vi.stubGlobal("fetch", vi.fn()
       .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(null,{status:404}))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: PROJECT_ID }, { id: RUN_ID }]
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: PROJECT_ID, attributes: { slug: "gh/other/repo" } }]
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: PROJECT_ID, attributes: {} }]
      }), { status: 200 })));

    await expect(resolveCircleCiProject("token", "gh/Znect-god/znect-forge"))
      .rejects.toThrow("API v2 project lookup failed");
    await expect(resolveCircleCiProject("token", "gh/Znect-god/znect-forge"))
      .rejects.toThrow("did not resolve to exactly one project");
    await expect(resolveCircleCiProject("token", "gh/Znect-god/znect-forge"))
      .rejects.toThrow("did not match the configured slug");
    await expect(resolveCircleCiProject("token", "gh/Znect-god/znect-forge"))
      .resolves.toMatchObject({ id: PROJECT_ID });
  });

  it("verifies run ownership through the documented project-scoped runs collection", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: RUN_ID, references: { project: { id: PROJECT_ID } } }], page: { next: null }
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: { id: RUN_ID, attributes: { phase: "ended" }, references: { project: { id: PROJECT_ID } } }
      }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getCircleCiRunForProject("token", RUN_ID, PROJECT_ID))
      .resolves.toMatchObject({ id: RUN_ID });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toContain("filter%5Bproject_id%5D=" + PROJECT_ID);
  });

  it("rejects project-scoped run collection entries with a mismatched project reference", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: [{ id: RUN_ID, references: { project: { id: WORKFLOW_ID } } }],
      page: { next: null }
    }), { status: 200 })));
    await expect(listCircleCiRuns("token", PROJECT_ID, 10))
      .rejects.toThrow("does not belong to the selected project");
  });

  it("rejects a run detail whose project reference differs from the verified collection", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: RUN_ID, references: { project: { id: PROJECT_ID } } }],
        page: { next: null }
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: { id: RUN_ID, references: { project: { id: WORKFLOW_ID } } }
      }), { status: 200 })));
    await expect(getCircleCiRunForProject("token", RUN_ID, PROJECT_ID))
      .rejects.toThrow("does not belong to the selected project");
  });

  it("rejects runs absent from the selected project-scoped collection", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: [{ id: WORKFLOW_ID, references: { project: { id: PROJECT_ID } } }], page: { next: null }
    }), { status: 200 })));

    await expect(getCircleCiRunForProject("token", RUN_ID, PROJECT_ID))
      .rejects.toThrow("does not belong to the selected project");
  });

  it("fails closed when run ownership cannot be established within the scan window", async () => {
    const pages = Array.from({ length: 20 }, (_, index) => new Response(JSON.stringify({
      data: [{
        id: `00000000-0000-4000-8000-${String(index + 10).padStart(12, "0")}`,
        references: { project: { id: PROJECT_ID } }
      }],
      page: { next: `cursor-${index + 1}` }
    }), { status: 200 }));
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(pages.shift())));

    await expect(getCircleCiRunForProject("token", RUN_ID, PROJECT_ID))
      .rejects.toThrow("400-run safety window");
  });
  it("rejects a run whose explicit project reference is missing or mismatched", () => {
    expect(() => assertCircleCiRunOwnership({
      id: RUN_ID, references: { project: { id: PROJECT_ID } }
    }, PROJECT_ID)).not.toThrow();
    expect(() => assertCircleCiRunOwnership({ id: RUN_ID }, PROJECT_ID))
      .toThrow("does not belong to the selected project");
    expect(() => assertCircleCiRunOwnership({
      id: RUN_ID, references: { project: { id: WORKFLOW_ID } }
    }, PROJECT_ID)).toThrow("does not belong to the selected project");
  });

  it("checks job project and workflow references before exposing job data", () => {
    const job = {
      id: JOB_ID,
      references: { project: { id: PROJECT_ID }, workflow: { id: WORKFLOW_ID } }
    };
    expect(() => assertCircleCiJobOwnership(job, PROJECT_ID, WORKFLOW_ID)).not.toThrow();
    expect(() => assertCircleCiJobOwnership(job, RUN_ID, WORKFLOW_ID))
      .toThrow("does not belong to the selected project");
    expect(() => assertCircleCiJobOwnership(job, PROJECT_ID, RUN_ID))
      .toThrow("does not belong to the selected run workflow");
    expect(() => assertCircleCiJobOwnership({ id: JOB_ID }, PROJECT_ID))
      .toThrow("does not belong to the selected project");
    expect(() => assertCircleCiJobOwnership({
      id: JOB_ID, references: { project: { id: PROJECT_ID } }
    }, PROJECT_ID)).toThrow("valid workflow ownership reference");
  });

  it("paginates runs using opaque cursors and caps the result at 30", async () => {
    const first = Array.from({ length: 20 }, (_, i) => ({
      id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
      references: { project: { id: PROJECT_ID } }
    }));
    const second = Array.from({ length: 10 }, (_, i) => ({
      id: `00000000-0000-4000-8001-${String(i + 1).padStart(12, "0")}`,
      references: { project: { id: PROJECT_ID } }
    }));
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: first, page: { next: "opaque/cursor+value", prev: null }
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: second, page: { next: null, prev: "opaque" }
      }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const runs = await listCircleCiRuns("token", PROJECT_ID, 30);
    expect(runs).toHaveLength(30);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toContain("page%5Bcursor%5D=opaque%2Fcursor%2Bvalue");
  });

  it("rejects collection pages with missing pagination metadata", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: RUN_ID, references: { project: { id: PROJECT_ID } } }]
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: WORKFLOW_ID }]
      }), { status: 200 }))
      .mockResolvedValueOnce(Response.json({items:[]})));
    await expect(listCircleCiRuns("token", PROJECT_ID, 10))
      .rejects.toThrow("invalid runs pagination metadata");
    await expect(listCircleCiWorkflows("token", RUN_ID))
      .rejects.toThrow("legacy workflow pagination invalid");
  });

  it("rejects run and workflow pages that exceed the requested API page limit", async () => {
    const oversizedRuns = Array.from({ length: 11 }, (_, index) => ({
      id: `00000000-0000-4000-8001-${String(index + 1).padStart(12, "0")}`,
      references: { project: { id: PROJECT_ID } }
    }));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      data: oversizedRuns, page: { next: null }
    }), { status: 200 })));
    await expect(listCircleCiRuns("token", PROJECT_ID, 10))
      .rejects.toThrow("more runs than the requested page limit");

    const oversizedWorkflows = Array.from({ length: 21 }, (_, index) => ({
      id: `00000000-0000-4000-8001-${String(index + 1).padStart(12, "0")}`
    }));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      data: oversizedWorkflows, page: { next: null }
    }), { status: 200 })));
    await expect(listCircleCiWorkflows("token", RUN_ID))
      .rejects.toThrow("more workflows than the requested page limit");
  });

  it("rejects malformed run resource IDs returned by the API", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: [{ id: "not-a-uuid" }], page: { next: null }
    }), { status: 200 })));
    await expect(listCircleCiRuns("token", PROJECT_ID, 10))
      .rejects.toThrow("Invalid CircleCI run ID.");
  });

  it("rejects repeated cursors and invalid page sizes", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: RUN_ID, references: { project: { id: PROJECT_ID } } }], page: { next: "same" }
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: RUN_ID, references: { project: { id: PROJECT_ID } } }], page: { next: "same" }
      }), { status: 200 })));
    await expect(listCircleCiRuns("token", PROJECT_ID, 30))
      .rejects.toThrow("repeated a pagination cursor");
    await expect(listCircleCiRuns("token", PROJECT_ID, 31))
      .rejects.toThrow("between 1 and 30");
  });

  it("traverses run to workflow to jobs with UUID validation", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: RUN_ID, attributes: { phase: "ended", current_outcome: "succeeded" } } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: WORKFLOW_ID }], page: { next: null, prev: null } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: JOB_ID }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: JOB_ID, attributes: { name: "typecheck" } } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getCircleCiRun("token", RUN_ID)).resolves.toMatchObject({
      id: RUN_ID,
      attributes: { current_outcome: "succeeded" }
    });
    await expect(listCircleCiWorkflows("token", RUN_ID)).resolves.toHaveLength(1);
    await expect(listCircleCiJobs("token", WORKFLOW_ID)).resolves.toHaveLength(1);
    await expect(getCircleCiJob("token", JOB_ID)).resolves.toMatchObject({
      id: JOB_ID,
      attributes: { name: "typecheck" }
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("rejects mismatched IDs in single-resource responses", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: { id: WORKFLOW_ID }
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: { id: WORKFLOW_ID }
      }), { status: 200 })));

    await expect(getCircleCiRun("token", RUN_ID))
      .rejects.toThrow("invalid or mismatched run resource");
    await expect(getCircleCiJob("token", JOB_ID))
      .rejects.toThrow("invalid or mismatched job resource");
  });

  it("paginates workflows and reads the unpaginated jobs collection", async () => {
    const workflow2 = "123e4567-e89b-42d3-a456-426614174004";
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: WORKFLOW_ID }], page: { next: "workflow-cursor", prev: null }
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: workflow2 }], page: { next: null, prev: "workflow-cursor" }
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: JOB_ID }]
      }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(listCircleCiWorkflows("token", RUN_ID)).resolves.toHaveLength(2);
    await expect(listCircleCiJobs("token", WORKFLOW_ID)).resolves.toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1][0]).toContain("page%5Bcursor%5D=workflow-cursor");
    expect(fetchMock.mock.calls[0][0]).toContain("page%5Blimit%5D=20");
    expect(fetchMock.mock.calls[2][0]).toContain("filter%5Bworkflow_id%5D=" + WORKFLOW_ID);
    expect(fetchMock.mock.calls[2][0]).not.toContain("page%5B");
  });

  it("rejects repeated cursors while traversing workflows", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: WORKFLOW_ID }], page: { next: "repeat" }
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: WORKFLOW_ID }], page: { next: "repeat" }
      }), { status: 200 })));
    await expect(listCircleCiWorkflows("token", RUN_ID))
      .rejects.toThrow("repeated a pagination cursor while listing workflows");
  });

  it("rejects duplicate run and workflow resources across distinct pagination pages", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: RUN_ID, references: { project: { id: PROJECT_ID } } }],
        page: { next: "run-next" }
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: RUN_ID, references: { project: { id: PROJECT_ID } } }],
        page: { next: null }
      }), { status: 200 })));
    await expect(listCircleCiRuns("token", PROJECT_ID, 2))
      .rejects.toThrow("repeated a run ID in a paginated collection");

    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: WORKFLOW_ID }], page: { next: "workflow-next" }
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: WORKFLOW_ID }], page: { next: null }
      }), { status: 200 })));
    await expect(listCircleCiWorkflows("token", RUN_ID))
      .rejects.toThrow("repeated a workflow ID in a paginated collection");
  });

  it("enforces a caller-selected page ceiling for workflow collections", async () => {
    const nextJobId = "123e4567-e89b-42d3-a456-426614174006";
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: JOB_ID }], page: { next: "cursor-1" }
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: nextJobId }], page: { next: "cursor-2" }
      }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(listCircleCiWorkflows("token", RUN_ID, 2))
      .rejects.toThrow("safety limit of 40 items");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reads bounded stdout and uses the documented step/execution filters", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("line1\nline2\nline3", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getCircleCiJobStepOutput("token", JOB_ID, 2, "stdout", 1, 8))
      .resolves.toEqual({ text: "line1\nli", truncated: true });
    expect(fetchMock.mock.calls[0][0]).toContain("/api/v3/jobs/" + JOB_ID + "/stdout?");
    expect(fetchMock.mock.calls[0][0]).toContain("filter%5Bstep_num%5D=2");
    expect(fetchMock.mock.calls[0][0]).toContain("filter%5Bexecution%5D=1");
  });

  it("handles no-content output and sanitizes text endpoint failures", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response("secret body", { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(circleV3GetText("token", "/api/v3/jobs/" + JOB_ID + "/stdout?filter%5Bstep_num%5D=0"))
      .resolves.toEqual({ text: "", truncated: false });
    await expect(circleV3GetText("token", "/api/v3/jobs/" + JOB_ID + "/stdout?filter%5Bstep_num%5D=0"))
      .rejects.toThrow("CircleCI API v3 authorization failed (HTTP 403). The authenticated account or token does not have access to this project.");
  });

  it("reads bounded structured test results as JSON Lines", async () => {
    const body = '{"name":"sampleTest","result":"failure"}\n';
    const fetchMock = vi.fn().mockResolvedValue(new Response(body, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getCircleCiJobTests("token", JOB_ID, 128))
      .resolves.toEqual({ text: body, truncated: false });
    expect(fetchMock.mock.calls[0][0]).toBe("https://circleci.com/api/v3/jobs/" + JOB_ID + "/tests");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: "GET",
      headers: { Authorization: "Bearer token", Accept: "text/plain" },
      redirect: "manual"
    });
  });

  it("rejects invalid response byte budgets before making network requests", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(circleV3GetText("token", `/api/v3/jobs/${JOB_ID}/stdout`, -1))
      .rejects.toThrow("maxBytes must be a non-negative safe integer.");
    await expect(circleV3GetText("token", `/api/v3/jobs/${JOB_ID}/stdout`, Number.MAX_SAFE_INTEGER + 1))
      .rejects.toThrow("maxBytes must be a non-negative safe integer.");
    await expect(getCircleCiJobArtifact("token", JOB_ID, "report.xml", -1))
      .rejects.toThrow("maxBytes must be a non-negative safe integer.");

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns an empty test result when CircleCI has no test data", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(getCircleCiJobTests("token", JOB_ID))
      .resolves.toEqual({ text: "", truncated: false });
  });

  it("lists artifact metadata without altering or exposing the API response shape", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: [
        { id: "artifact-1", attributes: { path: "test-results/junit.xml", url: "https://example.s3.amazonaws.com/file", size: 512, node_index: 0, execution: 1 } }
      ]
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(listCircleCiJobArtifacts("token", JOB_ID)).resolves.toMatchObject([
      { id: "artifact-1", attributes: { path: "test-results/junit.xml", size: 512, node_index: 0, execution: 1 } }
    ]);
    expect(fetchMock.mock.calls[0][0]).toBe("https://circleci.com/api/v3/jobs/" + JOB_ID + "/artifacts");
  });

  it("rejects an invalid artifacts collection and excessive artifact count", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: {} }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: Array.from({ length: 101 }, () => ({})) }), { status: 200 })));
    await expect(listCircleCiJobArtifacts("token", JOB_ID))
      .rejects.toThrow("invalid artifacts collection");
    await expect(listCircleCiJobArtifacts("token", JOB_ID))
      .rejects.toThrow("more than 100 artifacts");
  });


  it("downloads a listed artifact by exact path through an allowlisted URL", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ id: "artifact-1", attributes: { path: "test-results/junit.xml", url: "https://s3.amazonaws.com/bucket/report.xml" } }]
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response("<testsuite failures=\"1\"/>", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getCircleCiJobArtifact("token", JOB_ID, "test-results/junit.xml", 256))
      .resolves.toEqual({ path: "test-results/junit.xml", text: "<testsuite failures=\"1\"/>", truncated: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: "GET", redirect: "manual" });
  });

  it("selects a same-path artifact by its parallel execution index", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [
          { id: "artifact-0", attributes: { path: "reports/junit.xml", url: "https://s3.amazonaws.com/bucket/zero.xml", execution: 0 } },
          { id: "artifact-1", attributes: { path: "reports/junit.xml", url: "https://s3.amazonaws.com/bucket/one.xml", execution: 1 } }
        ]
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response("<testsuite name=\"worker-one\"/>", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getCircleCiJobArtifact("token", JOB_ID, "reports/junit.xml", 256, 1))
      .resolves.toEqual({
        path: "reports/junit.xml",
        execution: 1,
        text: "<testsuite name=\"worker-one\"/>",
        truncated: false
      });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe("https://s3.amazonaws.com/bucket/one.xml");
  });

  it("refuses an ambiguous same-path artifact when no execution is specified", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: [
        { id: "artifact-0", attributes: { path: "reports/junit.xml", url: "https://s3.amazonaws.com/bucket/zero.xml", execution: 0 } },
        { id: "artifact-1", attributes: { path: "reports/junit.xml", url: "https://s3.amazonaws.com/bucket/one.xml", execution: 1 } }
      ]
    }), { status: 200 })));
    await expect(getCircleCiJobArtifact("token", JOB_ID, "reports/junit.xml"))
      .rejects.toThrow("specify its parallel execution index");
  });

  it("rejects path traversal and artifact URLs outside the allowlist", async () => {
    await expect(getCircleCiJobArtifact("token", JOB_ID, "../secrets.txt"))
      .rejects.toThrow("Invalid CircleCI artifact path.");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: [{ id: "artifact-1", attributes: { path: "report.xml", url: "https://attacker.example/report.xml" } }]
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getCircleCiJobArtifact("token", JOB_ID, "report.xml"))
      .rejects.toThrow("not on an allowed HTTPS host");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

});

describe("legacy workflow pagination fallback",()=>{
  afterEach(()=>vi.unstubAllGlobals());
  const wf={id:WORKFLOW_ID,pipeline_id:RUN_ID,name:"forge-build",status:"failed"};
  it("uses an independent complete v2 list when v3 omits pagination and preserves relationships",async()=>{
    const mock=vi.fn().mockResolvedValueOnce(Response.json({data:[{id:WORKFLOW_ID}],page:{}}))
      .mockResolvedValueOnce(Response.json({items:[wf],next_page_token:"opaque+cursor/1"}))
      .mockResolvedValueOnce(Response.json({items:[],next_page_token:null}));
    vi.stubGlobal("fetch",mock);
    const result=await listCircleCiWorkflows("token",RUN_ID,2);
    expect(result).toEqual([{id:WORKFLOW_ID,attributes:{name:"forge-build",status:"failed"},references:{run:{id:RUN_ID}}}]);
    expect(mock).toHaveBeenCalledTimes(3);
    expect(mock.mock.calls[1][0]).toBe("https://circleci.com/api/v2/pipeline/"+RUN_ID+"/workflow");
    expect(new URL(mock.mock.calls[2][0]).searchParams.get("page-token")).toBe("opaque+cursor/1");
    expect(mock.mock.calls[1][1]).toMatchObject({method:"GET",redirect:"manual",headers:{"Circle-Token":"token"}});
  });
  it("rejects a foreign run and repeated cursor in the fallback",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(Response.json({data:[]}))
      .mockResolvedValueOnce(Response.json({items:[{...wf,pipeline_id:PROJECT_ID}],next_page_token:null})));
    await expect(listCircleCiWorkflows("token",RUN_ID)).rejects.toThrow("legacy workflow identity mismatch");
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(Response.json({data:[]}))
      .mockResolvedValueOnce(Response.json({items:[wf],next_page_token:"same"}))
      .mockResolvedValueOnce(Response.json({items:[],next_page_token:"same"})));
    await expect(listCircleCiWorkflows("token",RUN_ID,2)).rejects.toThrow("legacy workflow pagination invalid");
  });
  it("does not try the fallback for valid pagination or a repeated v3 cursor",async()=>{
    const mock=vi.fn().mockResolvedValueOnce(Response.json({data:[{id:WORKFLOW_ID}],page:{next:null}}));
    vi.stubGlobal("fetch",mock);
    await expect(listCircleCiWorkflows("token",RUN_ID)).resolves.toHaveLength(1);
    expect(mock).toHaveBeenCalledTimes(1);
    const repeat=vi.fn().mockResolvedValueOnce(Response.json({data:[{id:WORKFLOW_ID}],page:{next:"same"}}))
      .mockResolvedValueOnce(Response.json({data:[],page:{next:"same"}}));
    vi.stubGlobal("fetch",repeat);
    await expect(listCircleCiWorkflows("token",RUN_ID,2)).rejects.toThrow("repeated a pagination cursor");
    expect(repeat).toHaveBeenCalledTimes(2);
  });
});

describe("targeted workflow detail",()=>{
 afterEach(()=>vi.unstubAllGlobals());
 it("verifies workflow ID and explicit parent run without enumeration",async()=>{
   const mock=vi.fn().mockResolvedValueOnce(Response.json({data:{id:WORKFLOW_ID,references:{run:{id:RUN_ID}}}}));
   vi.stubGlobal("fetch",mock);
   await expect(getCircleCiWorkflowForRun("token",WORKFLOW_ID,RUN_ID)).resolves.toMatchObject({id:WORKFLOW_ID});
   expect(mock).toHaveBeenCalledTimes(1);
   expect(mock.mock.calls[0][0]).toBe("https://circleci.com/api/v3/workflows/"+WORKFLOW_ID);
   vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(Response.json({data:{id:WORKFLOW_ID,references:{run:{id:PROJECT_ID}}}})));
   await expect(getCircleCiWorkflowForRun("token",WORKFLOW_ID,RUN_ID)).rejects.toThrow("does not belong");
 });
});

describe("bounded legacy pipeline error observation",()=>{
  it("returns only safe classifications and verifies the pipeline and configured project",async()=>{
    const {observeLegacyPipelineErrors}=await import("../src/circleci-v3");
    const project_slug="gh/Znect-god/znect-forge";
    for(const [patch,expected] of [
      [{errors:[{type:"config-deprecated-syntax",message:"private secret"}]},{status:"config_error_observed",error_count:1}],
      [{errors:[{type:"other",message:"private secret"}]},{status:"pipeline_error_observed",error_count:1}],
      [{errors:[]},{status:"no_errors_reported",error_count:0}],
      [{errors:undefined},{status:"metadata_missing"}],
      [{errors:[{type:3}]},{status:"metadata_invalid"}],
      [{errors:Array.from({length:101},()=>({type:"config"}))},{status:"metadata_invalid"}],
      [{id:PROJECT_ID,errors:[]},{status:"identity_mismatch"}],
      [{project_slug:"gh/foreign/repo",errors:[]},{status:"identity_mismatch"}]
    ] as const){
      const mock=vi.fn().mockResolvedValueOnce(Response.json({id:RUN_ID,project_slug,...patch}));
      vi.stubGlobal("fetch",mock);
      const result=await observeLegacyPipelineErrors("token",RUN_ID,project_slug);
      expect(result).toEqual(expected);
      expect(JSON.stringify(result)).not.toContain("private secret");
      expect(mock).toHaveBeenCalledTimes(1);
      expect(mock.mock.calls[0][0]).toBe("https://circleci.com/api/v2/pipeline/"+RUN_ID);
      expect(mock.mock.calls[0][1]).toMatchObject({method:"GET",redirect:"manual"});
    }
  });
  it("does not retry a rate limit or forward provider response content",async()=>{
    const {observeLegacyPipelineErrors}=await import("../src/circleci-v3");
    for(const [http,expected] of [[429,"rate_limited"],[403,"unavailable"],[503,"unavailable"]] as const){
      const mock=vi.fn().mockResolvedValueOnce(new Response("secret",{status:http,headers:{"Retry-After":"12"}}));
      vi.stubGlobal("fetch",mock);
      expect(await observeLegacyPipelineErrors("token",RUN_ID,"gh/Znect-god/znect-forge")).toEqual({status:expected});
      expect(mock).toHaveBeenCalledTimes(1);
    }
  });
});

it("uses the v2 canonical project record if the v3 slug index is empty",async()=>{
 const slug="gh/Example/build",net=vi.fn(async(raw:string,init?:RequestInit)=>{
  const u=new URL(raw);expect(u.origin).toBe("https://circleci.com");expect(init?.method).toBe("GET");
  if(u.pathname==="/api/v3/projects")return Response.json({data:[]});
  expect(u.pathname).toBe("/api/v2/project/"+slug);expect(new Headers(init?.headers).get("circle-token")).toBe("test-token");
  return Response.json({id:PROJECT_ID,slug:"github/Example/build",organization_id:RUN_ID});
 });
 vi.stubGlobal("fetch",net);
 try{await expect(resolveCircleCiProject("test-token",slug)).resolves.toMatchObject({id:PROJECT_ID});expect(net).toHaveBeenCalledTimes(2);}
 finally{vi.unstubAllGlobals();}
});

describe("bounded recent run window without v3 pagination metadata",()=>{
 it("accepts a full verified one-run window without pretending to know total history",async()=>{
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({data:[{id:RUN_ID,references:{project:{id:PROJECT_ID}}}]})));
  try{await expect(listCircleCiRuns("token",PROJECT_ID,1)).resolves.toHaveLength(1);}finally{vi.unstubAllGlobals();}
 });
 it("uses v2 for an underfilled v3 window and validates every returned run's project",async()=>{
  const slug="gh/Example/build";
  const net=vi.fn(async(raw:string,init?:RequestInit)=>{
   const u=new URL(raw);expect(u.origin).toBe("https://circleci.com");expect(init?.method).toBe("GET");
   if(u.pathname==="/api/v3/runs")return Response.json({data:[]});
   if(u.pathname==="/api/v2/project/"+slug+"/pipeline")return Response.json({items:[{id:RUN_ID,project_slug:"github/Example/build"}],next_page_token:null});
   expect(u.pathname).toBe("/api/v3/runs/"+RUN_ID);
   return Response.json({data:{id:RUN_ID,references:{project:{id:PROJECT_ID}}}});
  });
  vi.stubGlobal("fetch",net);
  try{await expect(listCircleCiRuns("token",PROJECT_ID,10,undefined,slug)).resolves.toMatchObject([{id:RUN_ID}]);expect(net).toHaveBeenCalledTimes(3);}finally{vi.unstubAllGlobals();}
 });
 it("rejects foreign v2 pipelines even if the request itself was scoped",async()=>{
  const net=vi.fn().mockImplementationOnce(()=>Response.json({data:[]})).mockImplementationOnce(()=>Response.json({items:[{id:RUN_ID,project_slug:"gh/other/repo"}],next_page_token:null}));
  vi.stubGlobal("fetch",net);
  try{await expect(listCircleCiRuns("token",PROJECT_ID,1,undefined,"gh/Example/build")).rejects.toThrow("legacy run identity");expect(net).toHaveBeenCalledTimes(2);}finally{vi.unstubAllGlobals();}
 });
});


describe("legacy single-execution identity",()=>{
  afterEach(()=>vi.unstubAllGlobals());
  it("rejects an opaque project ID differing only by case before requesting job details",async()=>{
    const net=vi.fn(async()=>Response.json({items:[{id:JOB_ID,job_number:1,project_slug:"circleci/Org/project"}]}));
    vi.stubGlobal("fetch",net);
    expect(await verifyLegacySingleExecution("token","circleci/Org/Project",WORKFLOW_ID,JOB_ID)).toBe(false);
    expect(net).toHaveBeenCalledTimes(1);
  });
  it("rejects mismatched opaque identity in the job detail and still permits GitHub aliases",async()=>{
    for(const [configured,reported,ok] of [["circleci/Org/Project","circleci/Org/project",false],["gh/Example/Repo","github/example/repo",true]] as const){
      const net=vi.fn(async(raw:string)=>new URL(raw).pathname.includes("/workflow/")?Response.json({items:[{id:JOB_ID,job_number:1,project_slug:configured}]}):Response.json({number:1,project:{slug:reported},latest_workflow:{id:WORKFLOW_ID},parallelism:1,parallel_runs:[{index:0}]}));
      vi.stubGlobal("fetch",net);expect(await verifyLegacySingleExecution("token",configured,WORKFLOW_ID,JOB_ID)).toBe(ok);expect(net).toHaveBeenCalledTimes(2);
    }
  });
});

describe("verified legacy artifact fallback",()=>{
 const scope={projectId:PROJECT_ID,projectSlug:"gh/Znect-god/znect-build",workflowId:WORKFLOW_ID};
 const exact={id:JOB_ID,job_number:123,project_id:PROJECT_ID};
 const detail={number:123,project:{slug:scope.projectSlug},latest_workflow:{id:WORKFLOW_ID}};
 afterEach(()=>vi.unstubAllGlobals());
 function mock(pages:Response[]){
  const f=vi.fn();for(const page of pages)f.mockResolvedValueOnce(page);vi.stubGlobal("fetch",f);return f;
 }
 it("returns confirmed empty v2 collection for a v3 404",async()=>{
  const f=mock([new Response(null,{status:404}),Response.json(exact),Response.json(detail),Response.json({items:[],next_page_token:null})]);
  await expect(listCircleCiJobArtifacts("token",JOB_ID,undefined,scope)).resolves.toEqual([]);
  expect(f.mock.calls.map(c=>new URL(c[0]).pathname)).toEqual(["/api/v3/jobs/"+JOB_ID+"/artifacts","/api/v2/jobs/"+JOB_ID,"/api/v2/project/"+scope.projectSlug+"/job/123","/api/v2/project/"+scope.projectSlug+"/123/artifacts"]);
 });
 it("refuses cross-project job and never requests artifacts",async()=>{
  const f=mock([new Response(null,{status:404}),Response.json({...exact,project_id:RUN_ID})]);
  await expect(listCircleCiJobArtifacts("token",JOB_ID,undefined,scope)).rejects.toThrow("identity mismatch");expect(f).toHaveBeenCalledTimes(2);
 });
 it("refuses inconsistent workflow identity",async()=>{
  const f=mock([new Response(null,{status:404}),Response.json(exact),Response.json({...detail,latest_workflow:{id:RUN_ID}})]);
  await expect(listCircleCiJobArtifacts("token",JOB_ID,undefined,scope)).rejects.toThrow("scope mismatch");expect(f).toHaveBeenCalledTimes(3);
 });
 it("does not fallback on authentication errors or without verified scope",async()=>{
  const f=mock([new Response(null,{status:403}),new Response(null,{status:404})]);
  await expect(listCircleCiJobArtifacts("token",JOB_ID,undefined,scope)).rejects.toThrow("403");
  await expect(listCircleCiJobArtifacts("token",JOB_ID)).rejects.toThrow("not found");
  expect(f).toHaveBeenCalledTimes(2);
 });
 it("rejects missing cursor instead of claiming complete empty list",async()=>{
  mock([new Response(null,{status:404}),Response.json(exact),Response.json(detail),Response.json({items:[]})]);
  await expect(listCircleCiJobArtifacts("token",JOB_ID,undefined,scope)).rejects.toThrow("pagination");
 });
 it("normalizes explicit v2 node index and follows bounded pagination",async()=>{
  const f=mock([new Response(null,{status:404}),Response.json(exact),Response.json(detail),Response.json({items:[{path:"report.txt",url:"https://s3.amazonaws.com/bucket/report.txt",node_index:0}],next_page_token:"next"}),Response.json({items:[{path:"report.txt",url:"https://s3.amazonaws.com/bucket/report2.txt",node_index:1}],next_page_token:null})]);
  await expect(listCircleCiJobArtifacts("token",JOB_ID,undefined,scope)).resolves.toMatchObject([{attributes:{execution:0,path:"report.txt"}},{attributes:{execution:1,path:"report.txt"}}]);
  expect(new URL(f.mock.calls[4][0]).searchParams.get("page-token")).toBe("next");
 });
 it("downloads exact fallback artifact without leaking provider token to artifact host",async()=>{
  const f=mock([new Response(null,{status:404}),Response.json(exact),Response.json(detail),Response.json({items:[{path:"report.txt",url:"https://s3.amazonaws.com/bucket/report.txt",node_index:0}],next_page_token:null}),new Response("report")]);
  await expect(getCircleCiJobArtifact("token",JOB_ID,"report.txt",100,0,undefined,scope)).resolves.toMatchObject({text:"report",execution:0});
  expect(new Headers(f.mock.calls[4][1].headers).has("Circle-Token")).toBe(false);expect(new Headers(f.mock.calls[4][1].headers).has("Authorization")).toBe(false);
 });
});



describe("internal opaque artifact transfer",()=>{
  afterEach(()=>vi.unstubAllGlobals());
  const scope={projectId:PROJECT_ID,projectSlug:"gh/Znect-god/znect-forge",workflowId:WORKFLOW_ID};
  const path="build/app.apk",url="https://output.circle-artifacts.com/output/job/"+JOB_ID+"/artifacts/"+path;
  const catalog=(size?:number)=>Response.json({data:[{attributes:{path,url,execution:0,...(size===undefined?{}:{size})}}]});
  it("streams a 100 MiB binary without an aggregate buffer, and never forwards token on redirect",async()=>{
    const size=100*1024*1024,chunk=new Uint8Array(64*1024).fill(0xa5);let generated=0;
    const body=new ReadableStream<Uint8Array>({pull(c){if(generated===size){c.close();return;}generated+=chunk.length;c.enqueue(chunk);}}, {highWaterMark:0});
    const mock=vi.fn().mockResolvedValueOnce(catalog(size)).mockResolvedValueOnce(new Response(null,{status:302,headers:{location:"https://fixture.s3.amazonaws.com/object?signature=private"}})).mockResolvedValueOnce(new Response(body,{headers:{"content-length":String(size)}}));
    vi.stubGlobal("fetch",mock);
    const {NetworkBudget}=await import("../src/network-budget");
    const result=await openCircleCiJobArtifactStream("fixture-token",JOB_ID,path,0,new NetworkBudget(),scope,new AbortController().signal);
    expect(result.size).toBe(size);expect(generated).toBe(0);
    expect(new Headers(mock.mock.calls[1][1].headers).get("Circle-Token")).toBe("fixture-token");
    expect(new Headers(mock.mock.calls[2][1].headers).has("Circle-Token")).toBe(false);
    expect(Object.keys(result).sort()).toEqual(["body","execution","path","size"]);
    let count=0;const reader=result.body.getReader();
    for(;;){const r=await reader.read();if(r.done)break;expect(r.value[0]).toBe(0xa5);count+=r.value.length;}
    expect(count).toBe(size);expect(mock).toHaveBeenCalledTimes(3);
  });
  it("rejects mismatched length, over-limit, forbidden paths and unauthorized redirects",async()=>{
    const {NetworkBudget}=await import("../src/network-budget");
    const open=(p=path)=>openCircleCiJobArtifactStream("fixture-token",JOB_ID,p,0,new NetworkBudget(),scope,new AbortController().signal);
    let mock=vi.fn().mockResolvedValueOnce(catalog(4)).mockResolvedValueOnce(new Response(new Uint8Array(3),{headers:{"content-length":"3"}}));
    vi.stubGlobal("fetch",mock);await expect(open()).rejects.toThrow("Artifact size mismatch");
    mock=vi.fn().mockResolvedValueOnce(catalog(3_000_000_001));vi.stubGlobal("fetch",mock);await expect(open()).rejects.toThrow("transfer limit");expect(mock).toHaveBeenCalledTimes(1);
    mock=vi.fn();vi.stubGlobal("fetch",mock);await expect(open("../credentials.txt")).rejects.toThrow("Invalid binary artifact identity");expect(mock).not.toHaveBeenCalled();
    mock=vi.fn().mockResolvedValueOnce(catalog(4)).mockResolvedValueOnce(new Response(null,{status:302,headers:{location:"https://attacker.example/file"}}));vi.stubGlobal("fetch",mock);await expect(open()).rejects.toThrow("redirect target is not allowed");expect(mock).toHaveBeenCalledTimes(2);
  });
  it("fails a short or oversized body rather than returning successful EOF; propagates cancellation",async()=>{
    const {boundedArtifactStream}=await import("../src/security");
    for(const n of [2,4]){
      const r=await boundedArtifactStream(new Response(new Uint8Array(n),{headers:{"content-length":"3"}}),3,new AbortController().signal);
      const reader=r.body.getReader();
      if(n===2)expect((await reader.read()).value?.length).toBe(2);
      await expect(reader.read()).rejects.toThrow("length mismatch");
    }
    const trailing=new ReadableStream<Uint8Array>({start(c){c.enqueue(new Uint8Array(3));c.enqueue(new Uint8Array(1));c.close();}});
    const extra=await boundedArtifactStream(new Response(trailing,{headers:{"content-length":"3"}}),3,new AbortController().signal);
    await expect(extra.body.getReader().read()).rejects.toThrow("length mismatch");
    const cancel=vi.fn();const ac=new AbortController();
    const upstream=new ReadableStream<Uint8Array>({pull(){return new Promise(()=>{});},cancel},{highWaterMark:0});
    const r=await boundedArtifactStream(new Response(upstream,{headers:{"content-length":"3"}}),3,ac.signal);
    const reader=r.body.getReader(),pending=reader.read();ac.abort();
    await expect(pending).rejects.toThrow("cancelled");expect(cancel).toHaveBeenCalledTimes(1);
    await expect(boundedArtifactStream(new Response("abc"),undefined,new AbortController().signal)).rejects.toThrow("length is not verified");
    const stuckCancel=vi.fn(()=>new Promise<void>(()=>{}));
    const unknownLength=new Response(new ReadableStream<Uint8Array>({cancel:stuckCancel},{highWaterMark:0}));
    await expect(boundedArtifactStream(unknownLength,undefined,new AbortController().signal)).rejects.toThrow("length is not verified");
    expect(stuckCancel).toHaveBeenCalledTimes(1);
  });
});

describe("explicit jobs collection pagination contradiction",()=>{
 it.each([{next:"more-jobs"},{next:""}, {next:17}, {}, null])("refuses an explicit incomplete or malformed page: %j",async page=>{
  const fetchMock=vi.fn().mockResolvedValueOnce(Response.json({data:[{id:JOB_ID}],page}));
  vi.stubGlobal("fetch",fetchMock);
  await expect(listCircleCiJobs("token",WORKFLOW_ID)).rejects.toThrow("jobs pagination");
  expect(fetchMock).toHaveBeenCalledTimes(1);
 });
 it.each([undefined,{next:null}])("preserves the unpaginated and explicit terminal jobs forms: %j",async page=>{
  const fetchMock=vi.fn().mockResolvedValueOnce(Response.json({data:[{id:JOB_ID}],...(page===undefined?{}:{page})}));
  vi.stubGlobal("fetch",fetchMock);
  await expect(listCircleCiJobs("token",WORKFLOW_ID)).resolves.toHaveLength(1);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][0]).not.toContain("page%5B");
 });
});

describe("structured test report byte integrity",()=>{
 afterEach(()=>vi.unstubAllGlobals());
 const malformed=(prefix:string,suffix:string)=>new Response(Uint8Array.from([
  ...new TextEncoder().encode(prefix),0xFF,...new TextEncoder().encode(suffix)
 ]));
 it("rejects corrupted JSONL rather than manufacturing a new valid testcase name",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(malformed('{"name":"case-','","result":"success"}\n')));
  await expect(getCircleCiJobTests("fixture",JOB_ID,1024)).rejects.toThrow("Provider response contains invalid UTF-8.");
 });
 it("retains complete JSONL records without manufacturing an invalid clipped final name",async()=>{
  const prefix='{"name":"good","result":"success"}\n{"name":"';
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(prefix+'é","result":"success"}\n')));
  await expect(getCircleCiJobTests("fixture",JOB_ID,new TextEncoder().encode(prefix).byteLength+1))
    .resolves.toEqual({text:prefix,truncated:true});
 });
 it.each(["reports/junit.xml","test-results/suite.xml"])("refuses a corrupted structured JUnit artifact %s",async(path)=>{
  const fetchMock=vi.fn().mockResolvedValueOnce(Response.json({data:[{id:"fixture",attributes:{path,url:"https://s3.amazonaws.com/fixture/artifact"}}]}))
    .mockResolvedValueOnce(malformed('<testsuite><testcase name="case-','"/></testsuite>'));
  vi.stubGlobal("fetch",fetchMock);
  await expect(getCircleCiJobArtifact("fixture",JOB_ID,path,1024)).rejects.toThrow("Provider response contains invalid UTF-8.");
  expect(fetchMock).toHaveBeenCalledTimes(2);
 });
 it("keeps existing non-report text artifact display behavior",async()=>{
  const path="reports/output.txt",fetchMock=vi.fn().mockResolvedValueOnce(Response.json({data:[{id:"fixture",attributes:{path,url:"https://s3.amazonaws.com/fixture/artifact"}}]}))
    .mockResolvedValueOnce(malformed("log-","-line"));
  vi.stubGlobal("fetch",fetchMock);
  await expect(getCircleCiJobArtifact("fixture",JOB_ID,path,1024)).resolves.toMatchObject({text:"log-\uFFFD-line",truncated:false});
 });
});

describe("structured report exact artifact byte evidence",()=>{
 afterEach(()=>vi.unstubAllGlobals());
 const xml='<testsuite><testcase name="case-é"/></testsuite>',path="junit/results.xml";
 const body=new TextEncoder().encode("\uFEFF"+xml);
 const fixture=(size:number)=>vi.fn().mockResolvedValueOnce(Response.json({data:[{id:"fixture",attributes:{path,size,url:"https://s3.amazonaws.com/fixture/artifact"}}]}))
   .mockResolvedValueOnce(new Response(body));
 it.each([body.byteLength-1,body.byteLength+1])("rejects a complete JUnit body that disagrees with re-listed byte size %i",async(size)=>{
  const fetchMock=fixture(size);vi.stubGlobal("fetch",fetchMock);
  await expect(getCircleCiJobArtifact("fixture",JOB_ID,path,1024)).rejects.toThrow("Structured report byte count did not match the listed artifact.");
  expect(fetchMock).toHaveBeenCalledTimes(2);
 });
 it("provides raw source byte count to the internal diagnostic adapter without changing the existing default return shape",async()=>{
  vi.stubGlobal("fetch",fixture(body.byteLength));
  await expect(getCircleCiJobArtifact("fixture",JOB_ID,path,1024,undefined,undefined,undefined,true))
    .resolves.toEqual({path,text:xml,truncated:false,sourceBytesRead:body.byteLength});
  vi.stubGlobal("fetch",fixture(body.byteLength));
  await expect(getCircleCiJobArtifact("fixture",JOB_ID,path,1024)).resolves.toEqual({path,text:xml,truncated:false});
 });
});
