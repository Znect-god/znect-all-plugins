import { describe, expect, it, vi } from "vitest";
import { BuildEventStore, normalizeCircleCiWebhook, verifyCircleCiSignature } from "../src/events";

const workflowPayload = {
  id: "3888f21b-eaa7-38e3-8f3d-75a63bba8895",
  type: "workflow-completed",
  happened_at: new Date().toISOString(),
  project: { slug: "gh/Znect-god/znect-forge" },
  workflow: {
    id: "fda08377-fe7e-46b1-8992-3a7aaecac9c3",
    name: "build-test",
    status: "failed",
    url: "https://app.circleci.com/pipelines/github/Znect-god/znect-forge/1/workflows/fda08377-fe7e-46b1-8992-3a7aaecac9c3"
  },
  pipeline: {
    id: "1285fe1d-d3a6-44fc-8886-8979558254c4",
    number: 130,
    vcs: { branch: "work/0.7.0", revision: "a".repeat(40), commit: { subject: "Fix tests" } }
  }
};

describe("CircleCI webhook verification", () => {
  it("canonicalizes signed-event aliases only to a unique configured slug", () => {
    const exact="gh/Znect-god/znect-forge";
    for(const slug of ["github/znect-god/ZNECT-FORGE","gh/ZNECT-GOD/znect-forge"]) {
      expect(normalizeCircleCiWebhook({...workflowPayload,project:{slug}},"workflow-completed",new Set([exact]))?.project_slug).toBe(exact);
    }
    for(const slug of ["gh/Znect-god/znect-\u0000forge","gh/Znect-god/znect-forge\n","gh/Znect-god/other"]) expect(normalizeCircleCiWebhook({...workflowPayload,project:{slug}},"workflow-completed",new Set([exact]))).toBeNull();
    expect(normalizeCircleCiWebhook(workflowPayload,"workflow-completed",new Set([exact,"github/znect-god/znect-forge"]))).toBeNull();
  });
  it("keeps the legacy default identity unambiguous without falling back from an explicit empty registry", () => {
    const exact="gh/Znect-god/znect-forge";
    const alias={...workflowPayload,project:{slug:"github/znect-god/ZNECT-FORGE"}};
    expect(normalizeCircleCiWebhook(workflowPayload,"workflow-completed")?.project_slug).toBe(exact);
    expect(normalizeCircleCiWebhook(alias,"workflow-completed")?.project_slug).toBe(exact);
    expect(normalizeCircleCiWebhook(alias,"workflow-completed",new Set())).toBeNull();
    expect(normalizeCircleCiWebhook(alias,"workflow-completed",new Set([exact,"github/Znect-god/znect-forge"]))).toBeNull();
  });
  it("accepts an opaque GitHub App project slug only if explicitly registered",()=>{
    const slug="circleci/34R3kN5RtfEE7v4sa4nWAU/4nYdoKGkb6RXn7JGt8SQtg";
    const payload={...workflowPayload,project:{slug}};
    expect(normalizeCircleCiWebhook(payload,"workflow-completed")).toBeNull();
    expect(normalizeCircleCiWebhook(payload,"workflow-completed",new Set([slug]))?.project_slug).toBe(slug);
  });
  it("accepts the documented HMAC-SHA256 example", async () => {
    const body = new TextEncoder().encode("foo").buffer;
    expect(await verifyCircleCiSignature(
      body,
      "v1=773ba44693c7553d6ee20f61ea5d2757a9a4f4a44d2841ae4e95b52e4cd62db4",
      "secret"
    )).toBe(true);
  });

  it("rejects an invalid signature and missing v1 signature", async () => {
    const body = new TextEncoder().encode("foo").buffer;
    expect(await verifyCircleCiSignature(body, "v1=not-a-valid-signature", "secret")).toBe(false);
    expect(await verifyCircleCiSignature(body, "v1=" + "a".repeat(64) + ",v2=" + "b".repeat(64), "secret")).toBe(false);
    expect(await verifyCircleCiSignature(body, "v2=" + "a".repeat(64), "secret")).toBe(false);
    expect(await verifyCircleCiSignature(body, Array(9).fill("v1=" + "a".repeat(64)).join(","), "secret")).toBe(false);
    expect(await verifyCircleCiSignature(body, "v1=" + "a".repeat(1024), "secret")).toBe(false);
    expect(await verifyCircleCiSignature(body, "v1=" + "a".repeat(64) + ",v1=" + "b".repeat(64), "secret")).toBe(false);
  });

  it("normalizes only Forge workflow completion events", () => {
    const event = normalizeCircleCiWebhook(workflowPayload, "workflow-completed");
    expect(event).toMatchObject({
      id: workflowPayload.id,
      type: "workflow-completed",
      project_slug: "gh/Znect-god/znect-forge",
      workflow_status: "failed",
      branch: "work/0.7.0",
      commit_subject: "Fix tests"
    });
    expect(event?.workflow_url).toBe(workflowPayload.workflow.url);
  });

  it("normalizes a non-Forge project only when its registered slug is allowlisted", () => {
    const payload = {
      ...workflowPayload,
      project: { slug: "gh/Znect-god/znect-ai" }
    };
    expect(normalizeCircleCiWebhook(payload, "workflow-completed")).toBeNull();
    const event = normalizeCircleCiWebhook(
      payload,
      "workflow-completed",
      new Set(["gh/Znect-god/znect-ai"])
    );
    expect(event?.project_slug).toBe("gh/Znect-god/znect-ai");
  });

  it("acknowledges abbreviated CircleCI ping payloads without storing them", () => {
    expect(normalizeCircleCiWebhook({ type: "ping", webhook: { name: "Preview" } }, "ping")).toBeNull();
    expect(normalizeCircleCiWebhook({ webhook: { name: "Preview" } }, "workflow-completed")).toBeNull();
    expect(normalizeCircleCiWebhook({}, null)).toBeNull();
  });

  it("ignores events from other projects", () => {
    expect(normalizeCircleCiWebhook({
      ...workflowPayload,
      project: { slug: "gh/someone/else" }
    }, "workflow-completed")).toBeNull();
  });

  it("rejects a mismatched event type and unsafe workflow URLs", () => {
    expect(() => normalizeCircleCiWebhook(workflowPayload, "job-completed")).toThrow(/event type mismatch/i);
    const event = normalizeCircleCiWebhook({
      ...workflowPayload,
      workflow: { ...workflowPayload.workflow, url: "https://attacker.example/run" }
    }, "workflow-completed");
    expect(event?.workflow_url).toBeUndefined();
  });

  it("rejects CircleCI workflow URLs that use a non-default HTTPS port", () => {
    const event = normalizeCircleCiWebhook({
      ...workflowPayload,
      workflow: { ...workflowPayload.workflow, url: "https://app.circleci.com:8443/pipelines/run" }
    }, "workflow-completed");
    expect(event?.workflow_url).toBeUndefined();
  });

  it("omits workflow URLs carrying query parameters or fragments without discarding the signed event", () => {
    for (const suffix of ["?token=fixture-only", "#fixture-only", "?redirect=https%3A%2F%2Fexample.invalid", "?", "#"]) {
      const event = normalizeCircleCiWebhook({
        ...workflowPayload,
        workflow: { ...workflowPayload.workflow, url: workflowPayload.workflow.url + suffix }
      }, "workflow-completed");
      expect(event?.id).toBe(workflowPayload.id);
      expect(event?.workflow_url).toBeUndefined();
      expect(JSON.stringify(event)).not.toContain("fixture-only");
    }
    expect(normalizeCircleCiWebhook(workflowPayload, "workflow-completed")?.workflow_url).toBe(workflowPayload.workflow.url);
  });

  it("ignores stale webhook events rather than asking CircleCI to retry them", () => {
    expect(normalizeCircleCiWebhook({
      ...workflowPayload,
      happened_at: "2001-01-01T00:00:00.000Z"
    }, "workflow-completed")).toBeNull();
  });
});


describe("Durable event inbox storage contract", () => {
  class FakeSql {
    rows: Array<{ seq: number; event_id: string; happened_at: string; event_json: string }> = [];
    seen: Array<{ event_id: string; happened_at: string }> = [];
    next = 1;

    exec(query: string, ...values: unknown[]) {
      const sql = query.replace(/\s+/g, " ").trim();
      if (sql.startsWith("INSERT OR IGNORE INTO seen_event_ids") && sql.includes("SELECT event_id, happened_at FROM build_events")) {
        for (const row of this.rows) {
          if (!this.seen.some((entry) => entry.event_id === row.event_id)) {
            this.seen.push({ event_id: row.event_id, happened_at: row.happened_at });
          }
        }
        return { toArray: () => [] };
      }
      if (sql.startsWith("SELECT event_id FROM seen_event_ids")) {
        const id = String(values[0]);
        const found = this.seen.some((entry) => entry.event_id === id) || this.rows.some((entry) => entry.event_id === String(values[1]));
        return { toArray: () => found ? [{ event_id: id }] : [] };
      }
      if (sql.startsWith("INSERT OR IGNORE INTO seen_event_ids")) {
        const id = String(values[0]);
        if (!this.seen.some((entry) => entry.event_id === id)) {
          this.seen.push({ event_id: id, happened_at: String(values[1]) });
        }
        return { toArray: () => [] };
      }
      if (sql.startsWith("DELETE FROM seen_event_ids")) {
        this.seen = this.seen.filter((entry) => entry.happened_at >= String(values[0]));
        return { toArray: () => [] };
      }
      if (sql.startsWith("INSERT INTO build_events")) {
        this.rows.push({
          seq: this.next++,
          event_id: String(values[0]),
          happened_at: String(values[1]),
          event_json: String(values[2])
        });
        return { toArray: () => [] };
      }
      if (sql.startsWith("DELETE FROM build_events WHERE happened_at")) {
        this.rows = this.rows.filter((entry) => entry.happened_at >= String(values[0]));
        return { toArray: () => [] };
      }
      if (sql.startsWith("DELETE FROM build_events WHERE seq NOT IN")) {
        const keep = Number(values[0]);
        this.rows = this.rows.sort((a, b) => b.seq - a.seq).slice(0, keep);
        return { toArray: () => [] };
      }
      if (sql.startsWith("SELECT seq, event_json FROM build_events WHERE happened_at >= ? ORDER BY seq DESC")) {
        const cutoff = String(values[0]), limit = Number(values[1]);
        return {
          toArray: () => this.rows.filter((entry) => entry.happened_at >= cutoff)
            .sort((a, b) => b.seq - a.seq).slice(0, limit)
            .map((entry) => ({ seq: entry.seq, event_json: entry.event_json }))
        };
      }
      if (sql.startsWith("SELECT seq, event_json FROM build_events WHERE seq > ? AND happened_at >= ?")) {
        const after = Number(values[0]), cutoff = String(values[1]), limit = Number(values[2]);
        return {
          toArray: () => this.rows.filter((entry) => entry.seq > after && entry.happened_at >= cutoff)
            .sort((a, b) => a.seq - b.seq).slice(0, limit)
            .map((entry) => ({ seq: entry.seq, event_json: entry.event_json }))
        };
      }
      if (sql.startsWith("SELECT seq, event_json FROM build_events ORDER BY seq DESC")) {
        const limit = Number(values[0]);
        return {
          toArray: () => [...this.rows]
            .sort((a, b) => b.seq - a.seq)
            .slice(0, limit)
            .map((entry) => ({ seq: entry.seq, event_json: entry.event_json }))
        };
      }
      if (sql.startsWith("SELECT seq, event_json FROM build_events WHERE seq >")) {
        const after = Number(values[0]);
        const limit = Number(values[1]);
        return {
          toArray: () => this.rows
            .filter((entry) => entry.seq > after)
            .sort((a, b) => a.seq - b.seq)
            .slice(0, limit)
            .map((entry) => ({ seq: entry.seq, event_json: entry.event_json }))
        };
      }
      return { toArray: () => [] };
    }
  }

  it("rejects malformed, stale, oversized and non-JSON event-store append requests", async () => {
    const sql = new FakeSql();
    const store = new BuildEventStore({ storage: { sql } } as unknown as DurableObjectState);
    const valid = normalizeCircleCiWebhook(workflowPayload, "workflow-completed")!;
    const post = (body: string, headers: Record<string, string> = { "content-type": "application/json" }) =>
      store.fetch(new Request("https://event-store/append", { method: "POST", headers, body }));

    expect((await post(JSON.stringify({ ...valid, happened_at: "yesterday" }))).status).toBe(400);
    expect((await post(JSON.stringify({ ...valid, project_slug: "gh/attacker/foreign" }))).status).toBe(400);
    expect((await post(JSON.stringify({ ...valid, project_slug: "gh/" + "a".repeat(260) + "/repo" }))).status).toBe(400);
    expect((await post(JSON.stringify({ ...valid, branch: "" }))).status).toBe(400);
    expect((await post(JSON.stringify({ ...valid, workflow_name: "x".repeat(257) }))).status).toBe(400);
    expect((await post(JSON.stringify({ ...valid, workflow_url: "https://attacker.example/run" }))).status).toBe(400);
    expect((await post(JSON.stringify({ ...valid, author_email: "private@example.invalid" }))).status).toBe(400);
    expect((await post(JSON.stringify(valid), { "content-type": "text/plain" })).status).toBe(415);
    expect((await post("{}", { "content-type": "application/json", "content-length": "9000" })).status).toBe(413);
    expect(sql.rows).toHaveLength(0);
    expect(sql.seen).toHaveLength(0);
  });

  it("rejects unsafe URLs on append and omits them from legacy history reads without changing stored cursors", async () => {
    const sql = new FakeSql();
    const store = new BuildEventStore({ storage: { sql } } as unknown as DurableObjectState);
    const valid = normalizeCircleCiWebhook(workflowPayload, "workflow-completed")!;
    const unsafe = [workflowPayload.workflow.url + "?token=fixture-only", workflowPayload.workflow.url + "#fixture-only", "https://example.invalid/fixture-only"];
    for (const workflow_url of unsafe) {
      const rejected = await store.fetch(new Request("https://event-store/append", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...valid, workflow_url })
      }));
      expect(rejected.status).toBe(400);
    }
    expect(sql.rows).toHaveLength(0);
    for (const [index, workflow_url] of unsafe.entries()) {
      sql.rows.push({ seq: index + 1, event_id: valid.id, happened_at: valid.happened_at, event_json: JSON.stringify({ ...valid, workflow_url }) });
    }
    sql.rows.push({ seq: 4, event_id: valid.id, happened_at: valid.happened_at, event_json: JSON.stringify(valid) });
    for (const [after, cursors] of [[0, [4, 3, 2, 1]], [1, [2, 3, 4]]] as const) {
      const response = await store.fetch(new Request("https://event-store/events?after=" + after + "&limit=10"));
      const body = await response.text();
      expect(body).not.toContain("fixture-only");
      const data = JSON.parse(body);
      expect(data.next_cursor).toBe(4);
      expect(data.events.map((event: { cursor: number }) => event.cursor)).toEqual(cursors);
      for (const event of data.events) {
        expect(event.id).toBe(valid.id);
        expect(event.workflow_url).toBe(event.cursor === 4 ? valid.workflow_url : undefined);
      }
    }
    // Read projection is not a storage migration; preserve replay keys and rows.
    expect(sql.rows).toHaveLength(4);
    expect(sql.rows[0].event_json).toContain("fixture-only");
  });

  it("filters expired history before pagination without deleting rows or replay keys on read", async () => {
    const sql = new FakeSql();
    const store = new BuildEventStore({ storage: { sql } } as unknown as DurableObjectState);
    const valid = normalizeCircleCiWebhook(workflowPayload, "workflow-completed")!;
    const now = Date.now(), age = 30 * 24 * 60 * 60 * 1000;
    for (const [seq, expired] of [[1, false], [2, true], [3, false], [4, true]] as const) {
      const id = "3888f21b-eaa7-38e3-8f3d-75a63bba000" + seq;
      const happened_at = new Date(now - (expired ? age + 60000 : age - 60000)).toISOString();
      sql.rows.push({ seq, event_id: id, happened_at, event_json: JSON.stringify({ ...valid, id, happened_at }) });
      sql.seen.push({ event_id: id, happened_at });
    }
    const read = async (after: number, limit: number) => {
      const r = await store.fetch(new Request("https://event-store/events?after=" + after + "&limit=" + limit));
      expect(r.status).toBe(200);
      return await r.json() as { events: Array<{ cursor: number }>; next_cursor: number };
    };
    const recent = await read(0, 1);
    expect(recent.events.map(e => e.cursor)).toEqual([3]);
    expect(recent.next_cursor).toBe(3);
    const incremental = await read(1, 1);
    expect(incremental.events.map(e => e.cursor)).toEqual([3]);
    expect(incremental.next_cursor).toBe(3);
    expect(await read(3, 10)).toEqual({ events: [], next_cursor: 3 });
    expect(sql.rows).toHaveLength(4);
    expect(sql.seen).toHaveLength(4);
  });

  it("retains replay protection after older events leave the 500-event history window", async () => {
    const sql = new FakeSql();
    const store = new BuildEventStore({ storage: { sql } } as unknown as DurableObjectState);
    const makeEvent = (index: number) => normalizeCircleCiWebhook({
      ...workflowPayload,
      id: "3888f21b-eaa7-38e3-8f3d-75a63bba" + index.toString(16).padStart(4, "0")
    }, "workflow-completed")!;
    const append = (event: ReturnType<typeof makeEvent>) => store.fetch(new Request("https://event-store/append", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(event)
    }));

    for (let index = 1; index <= 501; index++) {
      const response = await append(makeEvent(index));
      expect(response.status).toBe(200);
    }
    expect(sql.rows).toHaveLength(500);
    expect(sql.seen).toHaveLength(501);
    await expect((await append(makeEvent(1))).json()).resolves.toMatchObject({
      accepted: true,
      duplicate: true
    });
  });

  it("migrates replay keys from event records created before the separate deduplication table", async () => {
    const sql = new FakeSql();
    const legacyEvent = normalizeCircleCiWebhook(workflowPayload, "workflow-completed")!;
    sql.rows.push({
      seq: 1,
      event_id: legacyEvent.id,
      happened_at: legacyEvent.happened_at,
      event_json: JSON.stringify(legacyEvent)
    });
    const store = new BuildEventStore({ storage: { sql } } as unknown as DurableObjectState);

    expect(sql.seen).toEqual([{
      event_id: legacyEvent.id,
      happened_at: legacyEvent.happened_at
    }]);
    const response = await store.fetch(new Request("https://event-store/append", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(legacyEvent)
    }));
    await expect(response.json()).resolves.toMatchObject({ accepted: true, duplicate: true });
    expect(sql.rows).toHaveLength(1);
  });

  it("does not allow event JSON to override the authoritative SQLite cursor", async () => {
    const sql = new FakeSql();
    const store = new BuildEventStore({ storage: { sql } } as unknown as DurableObjectState);
    const event = normalizeCircleCiWebhook(workflowPayload, "workflow-completed")!;
    const append = await store.fetch(new Request("https://event-store/append", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...event, cursor: 999_999 })
    }));
    expect(append.status).toBe(200);
    const response = await store.fetch(new Request("https://event-store/events?after=0&limit=10"));
    await expect(response.json()).resolves.toMatchObject({
      events: [{ cursor: 1, id: event.id }],
      next_cursor: 1
    });
  });

  it("returns the newest events on the initial read and only newer events after the cursor", async () => {
    const sql = new FakeSql();
    const store = new BuildEventStore({
      storage: { sql }
    } as unknown as DurableObjectState);
    const makeEvent = (suffix: string) => normalizeCircleCiWebhook({
      ...workflowPayload,
      id: "3888f21b-eaa7-38e3-8f3d-75a63bba889" + suffix
    }, "workflow-completed");
    const events = ["1", "2", "3"].map((suffix) => makeEvent(suffix)!);
    expect(events.every(Boolean)).toBe(true);

    const append = (event: typeof events[number]) => store.fetch(new Request("https://event-store/append", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(event)
    }));
    for (const event of events) {
      await expect((await append(event)).json()).resolves.toMatchObject({ accepted: true, duplicate: false });
    }
    await expect((await append(events[0])).json()).resolves.toMatchObject({ accepted: true, duplicate: true });

    const initial = await store.fetch(new Request("https://event-store/events?after=0&limit=2"));
    await expect(initial.json()).resolves.toMatchObject({
      events: [
        { cursor: 3, id: "3888f21b-eaa7-38e3-8f3d-75a63bba8893", workflow_status: "failed" },
        { cursor: 2, id: "3888f21b-eaa7-38e3-8f3d-75a63bba8892", workflow_status: "failed" }
      ],
      next_cursor: 3
    });

    const newest = makeEvent("4")!;
    await append(newest);
    const updates = await store.fetch(new Request("https://event-store/events?after=3&limit=10"));
    await expect(updates.json()).resolves.toMatchObject({
      events: [{ cursor: 4, id: "3888f21b-eaa7-38e3-8f3d-75a63bba8894" }],
      next_cursor: 4
    });
  });
});

describe("raw webhook event timestamp evidence",()=>{
  it.each(["2026-02-30T00:00:00Z","2026-03-02T00:00:00","2026-03-02","2026-03-02T00:00:00Z\n","2026-03-02T00:00:00\u0000Z"])("rejects malformed raw instant %j before producing a normalized observation",happened_at=>{
    vi.useFakeTimers();vi.setSystemTime(new Date("2026-03-03T00:00:00Z"));
    try{
      expect(()=>normalizeCircleCiWebhook({...workflowPayload,happened_at},"workflow-completed")).toThrow("Invalid CircleCI webhook timestamp.");
    }finally{vi.useRealTimers();}
  });
  it("preserves valid explicit offsets and existing signed-event time window semantics",()=>{
    vi.useFakeTimers();vi.setSystemTime(new Date("2026-03-03T00:00:00Z"));
    try{
      const payload=(happened_at:string)=>({...workflowPayload,happened_at});
      expect(normalizeCircleCiWebhook(payload("2026-03-02T03:00:00.123+03:00"),"workflow-completed")?.happened_at).toBe("2026-03-02T00:00:00.123Z");
      expect(normalizeCircleCiWebhook(payload("2026-01-01T00:00:00Z"),"workflow-completed")).toBeNull();
      expect(()=>normalizeCircleCiWebhook(payload("2026-03-03T00:06:00Z"),"workflow-completed")).toThrow("in the future.");
    }finally{vi.useRealTimers();}
  });
});
