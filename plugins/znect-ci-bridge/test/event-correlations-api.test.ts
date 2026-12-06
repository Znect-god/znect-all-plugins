import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";

const FIXTURE_TIME = Date.now() - 60 * 60 * 1000;
const fixtureTime = (offset: number) => new Date(FIXTURE_TIME + offset).toISOString();
const PROJECT_UUID = "123e4567-e89b-42d3-a456-426614174000";
const RUN_UUID = "123e4567-e89b-42d3-a456-426614174001";
const EVENT_ID = "3888f21b-eaa7-4383-8f3d-75a63bba0001";
const REVISION = "a".repeat(40);
const REGISTRY = JSON.stringify({
  version: 1,
  projects: [{
    id: "znect-forge",
    name: "Znect Forge",
    repositories: [{ fullName: "Znect-god/znect-forge" }],
    components: [],
    connections: [{
      id: "forge-circleci",
      provider: "circleci",
      projectSlug: "gh/Znect-god/znect-forge"
    }]
  }]
});
const env = {
  CIRCLECI_TOKEN: "circle-test-token",
  MCP_ACCESS_TOKEN: "bridge-test-token",
  WEB_ACCESS_TOKEN: "web-test-token",
  ZNECT_PROJECT_REGISTRY: REGISTRY,
  MCP_RATE_LIMITER: { limit: async () => ({ success: true }) }
};
const ctx = {} as ExecutionContext;

afterEach(() => vi.unstubAllGlobals());

describe("read-only browser event correlation API", () => {
  it("does not match events from another configured connection even with the same revision",async()=>{
    const registry=JSON.parse(REGISTRY);
    registry.projects[0].connections.push({id:"other-circle",provider:"circleci",projectSlug:"gh/Znect-god/other"});
    const eventStore={idFromName:()=> "forge",get:()=>({fetch:async()=>Response.json({events:[{cursor:1,id:EVENT_ID,type:"workflow-completed",happened_at:fixtureTime(30000),project_slug:"gh/Znect-god/other",branch:"work/bridge",revision:REVISION}],next_cursor:1})})};
    vi.stubGlobal("fetch",vi.fn().mockImplementation(async(input:RequestInfo|URL)=>{
      const path=new URL(String(input)).pathname;
      if(path==="/api/v3/projects")return Response.json({data:[{id:PROJECT_UUID,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
      return Response.json({data:[{id:RUN_UUID,attributes:{created_at:fixtureTime(0)},references:{project:{id:PROJECT_UUID},event:{attributes:{vcs:{branch:"work/bridge",revision:REVISION}}}}}],page:{next:null}});
    }));
    const response=await worker.fetch(new Request("https://bridge.example/api/v1/event-correlations?project_id=znect-forge&connection_id=forge-circleci",{headers:{authorization:"Bearer web-test-token"}}),{...env,ZNECT_PROJECT_REGISTRY:JSON.stringify(registry),EVENT_STORE:eventStore} as Parameters<typeof worker.fetch>[1],ctx);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({correlations:[],next_cursor:1});
    const report=await worker.fetch(new Request("https://bridge.example/api/v1/report?project_id=znect-forge&connection_id=forge-circleci&event_limit=1",{headers:{authorization:"Bearer web-test-token"}}),{...env,ZNECT_PROJECT_REGISTRY:JSON.stringify(registry),EVENT_STORE:eventStore} as Parameters<typeof worker.fetch>[1],ctx);
    expect(report.status).toBe(200);
    const exported=await report.json();
    expect(exported).toMatchObject({events:{items:[],returned:0,scanned:1,next_cursor:1,cursor_scope:"project_event_store"},correlations:[],completeness:{events_limited:true}});
    expect(JSON.stringify(exported)).not.toContain("gh/Znect-god/other");
  });
  it("returns bounded correlations between stored webhook events and CircleCI API v3 runs", async () => {
    const eventStore = {
      idFromName: (name: string) => name,
      get: () => ({
        fetch: async (input: RequestInfo | URL) => {
          expect(String(input)).toContain("/events?after=0&limit=5");
          return new Response(JSON.stringify({
            events: [{
              cursor: 1,
              id: EVENT_ID,
              type: "workflow-completed",
              happened_at: fixtureTime(30000),
              project_slug: "gh/Znect-god/znect-forge",
              branch: "work/bridge",
              revision: REVISION
            }],
            next_cursor: 1
          }), { status: 200 });
        }
      })
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/v3/projects") {
        return new Response(JSON.stringify({
          data: [{ id: PROJECT_UUID, attributes: { slug: "gh/Znect-god/znect-forge" } }]
        }), { status: 200 });
      }
      if (url.pathname === "/api/v3/runs") {
        return new Response(JSON.stringify({
          data: [{
            id: RUN_UUID,
            attributes: {
              phase: "completed",
              current_outcome: "success",
              created_at: fixtureTime(-60000),
              ended_at: fixtureTime(0)
            },
            references: {
              project: { id: PROJECT_UUID },
              event: { attributes: { vcs: { branch: "work/bridge", revision: REVISION } } }
            }
          }],
          page: { next: null }
        }), { status: 200 });
      }
      throw new Error("Unexpected CircleCI request: " + url.pathname);
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await worker.fetch(
      new Request("https://bridge.example/api/v1/event-correlations?project_id=znect-forge&event_limit=5&run_limit=5", {
        headers: { authorization: "Bearer web-test-token" }
      }),
      { ...env, EVENT_STORE: eventStore } as Parameters<typeof worker.fetch>[1],
      ctx
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      project: { id: "znect-forge" },
      correlations: [{
        event: { id: EVENT_ID, cursor: 1 },
        status: "candidate",
        candidates: [{
          run: { id: RUN_UUID, commitSha: REVISION, branch: "work/bridge" },
          time_delta_ms: 90_000,
          match_basis: "commit+branch+created-at"
        }]
      }],
      next_cursor: 1
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not expose CircleCI provider errors or credentials from the correlation endpoint", async () => {
    const eventStore = {
      idFromName: () => "forge",
      get: () => ({ fetch: async () => new Response(JSON.stringify({ events: [], next_cursor: 0 }), { status: 200 }) })
    };
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("upstream secret token detail"); }));
    const response = await worker.fetch(
      new Request("https://bridge.example/api/v1/event-correlations?project_id=znect-forge", {
        headers: { authorization: "Bearer web-test-token" }
      }),
      { ...env, EVENT_STORE: eventStore } as Parameters<typeof worker.fetch>[1],
      ctx
    );
    expect(response.status).toBe(502);
    const body = await response.text();
    expect(body).toContain("CircleCI run data is temporarily unavailable");
    expect(body).not.toContain("upstream secret token detail");
    expect(body).not.toContain("circle-test-token");
  });


  it("rejects malformed event-store records and cursors", async () => {
    const eventStore = {
      idFromName: () => "forge",
      get: () => ({
        fetch: async () => new Response(JSON.stringify({
          events: [{
            cursor: 9,
            id: EVENT_ID,
            type: "workflow-completed",
            project_slug: "gh/Znect-god/znect-forge",
            happened_at: fixtureTime(30000)
          }],
          next_cursor: 8
        }), { status: 200 })
      })
    };
    const response = await worker.fetch(
      new Request("https://bridge.example/api/v1/events?project_id=znect-forge", {
        headers: { authorization: "Bearer web-test-token" }
      }),
      { ...env, EVENT_STORE: eventStore } as Parameters<typeof worker.fetch>[1],
      ctx
    );
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      error: "Event storage is temporarily unavailable or returned invalid data."
    });
  });

  it("projects a historical alias onto the configured identity without changing ID or cursor", async () => {
    const old={cursor:7,id:EVENT_ID,type:"workflow-completed",project_slug:"github/ZNECT-GOD/ZNECT-FORGE",happened_at:fixtureTime(30000)};
    const eventStore={idFromName:()=>"forge",get:()=>({fetch:async()=>Response.json({events:[old],next_cursor:7})})};
    const upstream=vi.fn();vi.stubGlobal("fetch",upstream);
    const response=await worker.fetch(new Request("https://bridge.example/api/v1/events?project_id=znect-forge&after=6",{headers:{authorization:"Bearer web-test-token"}}),{...env,EVENT_STORE:eventStore} as Parameters<typeof worker.fetch>[1],ctx);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({events:[{...old,project_slug:"gh/Znect-god/znect-forge"}],next_cursor:7});
    expect(old.project_slug).toBe("github/ZNECT-GOD/ZNECT-FORGE");
    expect(upstream).not.toHaveBeenCalled();
  });

  it("rejects event records owned by a different registered project slug", async () => {
    const eventStore = {
      idFromName: () => "forge",
      get: () => ({
        fetch: async () => new Response(JSON.stringify({
          events: [{
            cursor: 1,
            id: EVENT_ID,
            type: "workflow-completed",
            project_slug: "gh/attacker/foreign-repo",
            happened_at: fixtureTime(30000)
          }],
          next_cursor: 1
        }), { status: 200 })
      })
    };
    const response = await worker.fetch(
      new Request("https://bridge.example/api/v1/events?project_id=znect-forge", {
        headers: { authorization: "Bearer web-test-token" }
      }),
      { ...env, EVENT_STORE: eventStore } as Parameters<typeof worker.fetch>[1],
      ctx
    );
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      error: "Event storage is temporarily unavailable or returned invalid data."
    });
  });

  it("rejects event pages with CircleCI workflow URLs on non-default ports", async () => {
    const eventStore = {
      idFromName: () => "forge",
      get: () => ({
        fetch: async () => new Response(JSON.stringify({
          events: [{
            cursor: 1,
            id: EVENT_ID,
            type: "workflow-completed",
            project_slug: "gh/Znect-god/znect-forge",
            happened_at: fixtureTime(30000),
            workflow_url: "https://app.circleci.com:8443/pipelines/run"
          }],
          next_cursor: 1
        }), { status: 200 })
      })
    };
    const response = await worker.fetch(
      new Request("https://bridge.example/api/v1/events?project_id=znect-forge", {
        headers: { authorization: "Bearer web-test-token" }
      }),
      { ...env, EVENT_STORE: eventStore } as Parameters<typeof worker.fetch>[1],
      ctx
    );
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      error: "Event storage is temporarily unavailable or returned invalid data."
    });
  });

  it.each(["?token=private-value", "#private-value", "?", "#"])(
    "rejects legacy workflow URL query or fragment data (%s)",
    async (suffix) => {
      const eventStore = {
        idFromName: () => "forge",
        get: () => ({ fetch: async () => Response.json({
          events: [{ cursor: 1, id: EVENT_ID, type: "workflow-completed",
            project_slug: "gh/Znect-god/znect-forge", happened_at: fixtureTime(0),
            workflow_url: "https://app.circleci.com/pipelines/run" + suffix }],
          next_cursor: 1
        }) })
      };
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      for (const endpoint of ["events", "event-correlations"]) {
        const response = await worker.fetch(new Request(
          "https://bridge.example/api/v1/" + endpoint + "?project_id=znect-forge",
          { headers: { authorization: "Bearer web-test-token" } }
        ), { ...env, EVENT_STORE: eventStore } as Parameters<typeof worker.fetch>[1], ctx);
        expect(response.status).toBe(503);
        expect(await response.text()).not.toContain("private-value");
      }
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it.each([
    { offset: -30 * 24 * 60 * 60 * 1000 - 1, status: 503 },
    { offset: -30 * 24 * 60 * 60 * 1000, status: 200 },
    { offset: 5 * 60 * 1000, status: 200 },
    { offset: 5 * 60 * 1000 + 1, status: 503 }
  ])("enforces event age and future skew at the API boundary ($offset ms)", async ({ offset, status }) => {
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    try {
      const eventStore = {
        idFromName: () => "forge",
        get: () => ({ fetch: async () => Response.json({
          events: [{ cursor: 1, id: EVENT_ID, type: "workflow-completed",
            project_slug: "gh/Znect-god/znect-forge", happened_at: new Date(now + offset).toISOString(),
            workflow_url: "https://app.circleci.com/pipelines/run" }],
          next_cursor: 1
        }) })
      };
      const response = await worker.fetch(new Request(
        "https://bridge.example/api/v1/events?project_id=znect-forge",
        { headers: { authorization: "Bearer web-test-token" } }
      ), { ...env, EVENT_STORE: eventStore } as Parameters<typeof worker.fetch>[1], ctx);
      expect(response.status).toBe(status);
      if (status === 200) expect(await response.json()).toMatchObject({
        events: [{ id: EVENT_ID, workflow_url: "https://app.circleci.com/pipelines/run" }], next_cursor: 1
      });
    } finally { clock.mockRestore(); }
  });

  it("rejects event pages containing fields outside the privacy allowlist", async () => {
    const eventStore = {
      idFromName: () => "forge",
      get: () => ({
        fetch: async () => new Response(JSON.stringify({
          events: [{
            cursor: 1,
            id: EVENT_ID,
            type: "workflow-completed",
            project_slug: "gh/Znect-god/znect-forge",
            happened_at: fixtureTime(30000),
            author_email: "private@example.invalid"
          }],
          next_cursor: 1
        }), { status: 200 })
      })
    };
    const response = await worker.fetch(
      new Request("https://bridge.example/api/v1/events?project_id=znect-forge", {
        headers: { authorization: "Bearer web-test-token" }
      }),
      { ...env, EVENT_STORE: eventStore } as Parameters<typeof worker.fetch>[1],
      ctx
    );
    expect(response.status).toBe(503);
    const body = await response.text();
    expect(body).not.toContain("private@example.invalid");
  });

  it("rejects duplicate or incorrectly ordered pagination cursors", async () => {
    const eventStore = {
      idFromName: () => "forge",
      get: () => ({
        fetch: async () => new Response(JSON.stringify({
          events: [
            { cursor: 3, id: EVENT_ID, type: "workflow-completed", project_slug: "gh/Znect-god/znect-forge", happened_at: fixtureTime(30000) },
            { cursor: 3, id: "4888f21b-eaa7-4383-8f3d-75a63bba0001", type: "job-completed", project_slug: "gh/Znect-god/znect-forge", happened_at: fixtureTime(31000) }
          ],
          next_cursor: 3
        }), { status: 200 })
      })
    };
    const response = await worker.fetch(
      new Request("https://bridge.example/api/v1/events?project_id=znect-forge", {
        headers: { authorization: "Bearer web-test-token" }
      }),
      { ...env, EVENT_STORE: eventStore } as Parameters<typeof worker.fetch>[1],
      ctx
    );
    expect(response.status).toBe(503);
  });

  it("rejects an event page whose initial snapshot cursors are not newest-first", async () => {
    const eventStore = {
      idFromName: () => "forge",
      get: () => ({
        fetch: async () => new Response(JSON.stringify({
          events: [
            { cursor: 1, id: EVENT_ID, type: "workflow-completed", project_slug: "gh/Znect-god/znect-forge", happened_at: fixtureTime(30000) },
            { cursor: 3, id: "4888f21b-eaa7-4383-8f3d-75a63bba0001", type: "job-completed", project_slug: "gh/Znect-god/znect-forge", happened_at: fixtureTime(31000) }
          ],
          next_cursor: 3
        }), { status: 200 })
      })
    };
    const response = await worker.fetch(
      new Request("https://bridge.example/api/v1/events?project_id=znect-forge", {
        headers: { authorization: "Bearer web-test-token" }
      }),
      { ...env, EVENT_STORE: eventStore } as Parameters<typeof worker.fetch>[1],
      ctx
    );
    expect(response.status).toBe(503);
  });

  it("rejects an empty event page that advances beyond the requested cursor", async () => {
    const eventStore = {
      idFromName: () => "forge",
      get: () => ({
        fetch: async () => new Response(JSON.stringify({ events: [], next_cursor: 1 }), { status: 200 })
      })
    };
    const response = await worker.fetch(
      new Request("https://bridge.example/api/v1/events?project_id=znect-forge&after=0", {
        headers: { authorization: "Bearer web-test-token" }
      }),
      { ...env, EVENT_STORE: eventStore } as Parameters<typeof worker.fetch>[1],
      ctx
    );
    expect(response.status).toBe(503);
  });

  it("rejects stale event cursors at or before a requested incremental cursor", async () => {
    const eventStore = {
      idFromName: () => "forge",
      get: () => ({
        fetch: async () => new Response(JSON.stringify({
          events: [{
            cursor: 4,
            id: EVENT_ID,
            type: "workflow-completed",
            project_slug: "gh/Znect-god/znect-forge",
            happened_at: fixtureTime(30000)
          }],
          next_cursor: 4
        }), { status: 200 })
      })
    };
    const response = await worker.fetch(
      new Request("https://bridge.example/api/v1/events?project_id=znect-forge&after=5", {
        headers: { authorization: "Bearer web-test-token" }
      }),
      { ...env, EVENT_STORE: eventStore } as Parameters<typeof worker.fetch>[1],
      ctx
    );
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      error: "Event storage is temporarily unavailable or returned invalid data."
    });
  });

  it("rejects out-of-range event and run limits before contacting CircleCI", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await worker.fetch(
      new Request("https://bridge.example/api/v1/event-correlations?project_id=znect-forge&event_limit=51&run_limit=31", {
        headers: { authorization: "Bearer web-test-token" }
      }),
      env as Parameters<typeof worker.fetch>[1],
      ctx
    );
    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
