import { describe, expect, it, vi } from "vitest";
import {
  collectJobReportArtifacts,
  MAX_REPORT_ARTIFACTS_PER_JOB,
  MAX_REPORT_BYTES_PER_JOB
} from "../src/diagnostic-artifacts";
import type { CiArtifact, CiArtifactContent, CiProjectScope } from "../src/providers/contract";

const scope: CiProjectScope = { projectId: "znect-forge", connectionId: "forge-circleci" };
const report = (path: string, execution?: number, size?: number): CiArtifact => ({
  id: path + (execution === undefined ? "" : ":" + execution),
  jobId: "job-1",
  path,
  ...(execution === undefined ? {} : { execution }),
  ...(size === undefined ? {} : { size })
});
const content = (path: string, value: string, execution?: number, truncated = false): CiArtifactContent => ({
  path, content: value, truncated, ...(execution === undefined ? {} : { execution })
});

function adapter(
  artifacts: CiArtifact[],
  retrieve: (path: string, maxBytes: number, execution?: number) => Promise<CiArtifactContent>
) {
  return {
    listArtifacts: vi.fn(async () => artifacts),
    listObservedArtifacts: vi.fn(async () => ({items:artifacts,paginationVerified:true})),
    getArtifact: vi.fn(async (_scope: CiProjectScope, _jobId: string, path: string, maxBytes: number, execution?: number) =>
      retrieve(path, maxBytes, execution))
  };
}

describe("bounded diagnostic JUnit artifact collection", () => {
  it("retains distinct parallel execution identities, including duplicate paths", async () => {
    const source = adapter(
      [report("junit/results.xml", 0), report("junit/results.xml", 1)],
      async (path, _maxBytes, execution) => content(path, "xml-" + execution, execution)
    );

    const result = await collectJobReportArtifacts(source, scope, "job-1");

    expect(result.artifacts).toMatchObject([
      { path: "junit/results.xml", execution: 0, content: "xml-0" },
      { path: "junit/results.xml", execution: 1, content: "xml-1" }
    ]);
    expect(source.getArtifact.mock.calls.map((call) => call[4])).toEqual([0, 1]);
    expect(result.incomplete).toBe(false);
  });

  it("rejects provider responses whose artifact path or execution identity differs from the listing", async () => {
    const wrongPath = adapter(
      [report("junit/results.xml", 0)],
      async (_path, _maxBytes, execution) => content("junit/other.xml", "wrong-path", execution)
    );
    const wrongExecution = adapter(
      [report("junit/results.xml", 1)],
      async (path, _maxBytes) => content(path, "wrong-execution", 0)
    );

    const pathResult = await collectJobReportArtifacts(wrongPath, scope, "job-1");
    const executionResult = await collectJobReportArtifacts(wrongExecution, scope, "job-1");

    expect(pathResult.artifacts).toMatchObject([{
      path: "junit/results.xml", execution: 0,
      error: "Retrieved report identity did not match the listed artifact."
    }]);
    expect(pathResult.artifacts[0].content).toBeUndefined();
    expect(executionResult.artifacts).toMatchObject([{
      path: "junit/results.xml", execution: 1,
      error: "Retrieved report identity did not match the listed artifact."
    }]);
    expect(executionResult.artifacts[0].content).toBeUndefined();
    expect(pathResult.incomplete).toBe(true);
    expect(executionResult.incomplete).toBe(true);
  });

  it("collects no more than four eligible reports and flags the count limit", async () => {
    const source = adapter(
      Array.from({ length: 5 }, (_, index) => report(`test-results/${index}.xml`, index)),
      async (path, _maxBytes, execution) => content(path, "ok", execution)
    );

    const result = await collectJobReportArtifacts(source, scope, "job-1");

    expect(MAX_REPORT_ARTIFACTS_PER_JOB).toBe(4);
    expect(result.artifacts).toHaveLength(4);
    expect(source.getArtifact).toHaveBeenCalledTimes(4);
    expect(result).toMatchObject({ incomplete: true, limitReached: true });
  });

  it("passes the remaining aggregate byte budget to each download, including unknown-size artifacts", async () => {
    const source = adapter(
      [report("junit/first.xml", 0), report("junit/second.xml", 1)],
      async (path, maxBytes, execution) => {
        const bytes = path.includes("first") ? 300_000 : Math.min(300_000, maxBytes);
        return content(path, "x".repeat(bytes), execution, bytes < 300_000);
      }
    );

    const result = await collectJobReportArtifacts(source, scope, "job-1");

    expect(MAX_REPORT_BYTES_PER_JOB).toBe(500_000);
    expect(source.getArtifact.mock.calls.map((call) => call[3])).toEqual([500_000, 200_000]);
    expect(result.artifacts.map((item) => item.content?.length)).toEqual([300_000, 200_000]);
    expect(result.incomplete).toBe(true);
  });

  it("skips a known oversized artifact and marks the result incomplete", async () => {
    const source = adapter(
      [report("junit/too-large.xml", 0, MAX_REPORT_BYTES_PER_JOB + 1)],
      async (path, _maxBytes, execution) => content(path, "should-not-fetch", execution)
    );

    const result = await collectJobReportArtifacts(source, scope, "job-1");

    expect(source.getArtifact).not.toHaveBeenCalled();
    expect(result).toMatchObject({ artifacts: [], incomplete: true, limitReached: true });
  });

  it("retains successful reports when another artifact retrieval fails", async () => {
    const source = adapter(
      [report("junit/fail.xml", 0), report("junit/success.xml", 1)],
      async (path, _maxBytes, execution) => {
        if (path.includes("fail")) throw new Error("private upstream detail");
        return content(path, "valid", execution);
      }
    );

    const result = await collectJobReportArtifacts(source, scope, "job-1");

    expect(result.artifacts).toMatchObject([
      { path: "junit/fail.xml", execution: 0, error: "Unable to retrieve this report artifact." },
      { path: "junit/success.xml", execution: 1, content: "valid" }
    ]);
    expect(JSON.stringify(result)).not.toContain("private upstream detail");
    expect(result.incomplete).toBe(true);
  });

  it("marks truncated provider responses incomplete", async () => {
    const source = adapter(
      [report("junit/truncated.xml", 0)],
      async (path, _maxBytes, execution) => content(path, "<testsuite/>", execution, true)
    );

    const result = await collectJobReportArtifacts(source, scope, "job-1");

    expect(result.artifacts[0].content).toBe("<testsuite/>");
    expect(result.incomplete).toBe(true);
    expect(result.limitReached).toBe(false);
  });

  it("fails closed if an adapter returns more bytes than the remaining budget", async () => {
    const source = adapter(
      [report("junit/oversized-response.xml", 0)],
      async (path, maxBytes, execution) => content(path, "x".repeat(maxBytes + 1), execution)
    );

    const result = await collectJobReportArtifacts(source, scope, "job-1");

    expect(result.artifacts).toMatchObject([{
      path: "junit/oversized-response.xml",
      error: "Retrieved report exceeded the remaining byte budget."
    }]);
    expect(result.artifacts[0].content).toBeUndefined();
    expect(result).toMatchObject({ incomplete: true, limitReached: true });
  });

  it("ignores artifacts that are not JUnit or test-results XML", async () => {
    const source = adapter(
      [report("logs/output.txt"), report("coverage/summary.json"), report("junit/results.xml")],
      async (path, _maxBytes, execution) => content(path, "xml", execution)
    );

    const result = await collectJobReportArtifacts(source, scope, "job-1");

    expect(source.getArtifact).toHaveBeenCalledTimes(1);
    expect(result.artifacts).toMatchObject([{ path: "junit/results.xml", content: "xml" }]);
  });

  it("propagates artifact-list failures so callers can report unavailable diagnostics", async () => {
    const source = {
      listArtifacts: vi.fn(async () => { throw new Error("list failed"); }),
      getArtifact: vi.fn()
    };

    await expect(collectJobReportArtifacts(source, scope, "job-1")).rejects.toThrow("list failed");
    expect(source.getArtifact).not.toHaveBeenCalled();
  });
});

describe("aggregate byte accounting for rejected report artifacts",()=>{
  it("counts returned body bytes even when artifact identity does not match",async()=>{
    const source=adapter([report("junit/bad.xml"),report("junit/good.xml")],
      async(path,maxBytes)=>path.includes("bad")?content("junit/other.xml","x".repeat(300_000)):
        content(path,"x".repeat(Math.min(maxBytes,250_000)),undefined,maxBytes<250_000));
    const result=await collectJobReportArtifacts(source,scope,"job-1");
    expect(source.getArtifact.mock.calls.map(call=>call[3])).toEqual([500_000,200_000]);
    expect(result.artifacts[0].error).toBe("Retrieved report identity did not match the listed artifact.");
    expect(result.artifacts[0].content).toBeUndefined();
    expect(result.artifacts[1].content?.length).toBe(200_000);
    expect(result.incomplete).toBe(true);
  });
  it("stops subsequent artifact reads after an adapter returns more than the remaining budget",async()=>{
    const source=adapter([report("junit/oversized.xml"),report("junit/next.xml")],
      async(path,maxBytes)=>content(path,"x".repeat(path.includes("oversized")?maxBytes+1:1)));
    const result=await collectJobReportArtifacts(source,scope,"job-1");
    expect(source.getArtifact).toHaveBeenCalledTimes(1);
    expect(result.artifacts).toHaveLength(1);
    expect(result.artifacts[0].error).toBe("Retrieved report exceeded the remaining byte budget.");
    expect(result.artifacts[0].content).toBeUndefined();
    expect(result).toMatchObject({incomplete:true,limitReached:true});
  });
  it("preserves aggregate cap and valid contents for matching bounded artifacts",async()=>{
    const source=adapter([report("junit/first.xml"),report("junit/second.xml")],
      async(path)=>content(path,"x".repeat(path.includes("first")?10:20)));
    const result=await collectJobReportArtifacts(source,scope,"job-1");
    expect(source.getArtifact.mock.calls.map(call=>call[3])).toEqual([500_000,499_990]);
    expect(result.artifacts).toHaveLength(2);expect(result.incomplete).toBe(false);
  });
});

describe("explicit observed artifact inventory coverage",()=>{
  it.each([true,false])("retains observed reports without claiming terminal pagination=%s",async(paginationVerified)=>{
    const source=adapter([report("junit/report.xml")],async(path)=>content(path,"<testsuite/>"));
    source.listObservedArtifacts.mockResolvedValueOnce({items:[report("junit/report.xml")],paginationVerified});
    const result=await collectJobReportArtifacts(source,scope,"job-1");
    expect(source.listObservedArtifacts).toHaveBeenCalledTimes(1);
    expect(source.listArtifacts).not.toHaveBeenCalled();
    expect(source.getArtifact).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({incomplete:!paginationVerified,limitReached:false,artifacts:[{content:"<testsuite/>"}]});
  });
  it("legacy unannotated empty artifact listing cannot prove no report artifacts",async()=>{
    const source={listArtifacts:vi.fn(async()=>[] as CiArtifact[]),getArtifact:vi.fn()};
    const result=await collectJobReportArtifacts(source,scope,"job-1");
    expect(source.listArtifacts).toHaveBeenCalledTimes(1);expect(source.getArtifact).not.toHaveBeenCalled();
    expect(result).toMatchObject({artifacts:[],incomplete:true,limitReached:false});
  });
});

describe("observed report coordinate ambiguity",()=>{
 it("does not fetch or count the same ambiguous path and execution twice",async()=>{
  const duplicate=[report("junit/repeated.xml",0,10),report("junit/repeated.xml",0,20)];
  const source=adapter([...duplicate,report("junit/independent.xml",1)],async(path,_,execution)=>content(path,"<testsuite/>",execution));
  const result=await collectJobReportArtifacts(source,scope,"job-1");
  expect(source.getArtifact.mock.calls.map(call=>[call[2],call[4]])).toEqual([["junit/independent.xml",1]]);
  expect(result).toMatchObject({incomplete:true,limitReached:false,artifacts:[
   {path:"junit/repeated.xml",execution:0,error:"Report artifact coordinates are ambiguous in the observed inventory."},
   {path:"junit/independent.xml",execution:1,content:"<testsuite/>"}
  ]});
  expect(result.artifacts[0].size).toBeUndefined();
 });
 it("does not request unqualified duplicate paths while keeping distinct known execution coordinates",async()=>{
  const path="junit/shared.xml";
  const source=adapter([report(path),report(path,0),report(path,1)],async(p,_,execution)=>content(p,"<testsuite/>",execution));
  const result=await collectJobReportArtifacts(source,scope,"job-1");
  expect(source.getArtifact.mock.calls.map(call=>call[4])).toEqual([0,1]);
  expect(result.artifacts).toMatchObject([
   {path,error:"Report artifact coordinates are ambiguous in the observed inventory."},
   {path,execution:0,content:"<testsuite/>"},{path,execution:1,content:"<testsuite/>"}
  ]);
  expect(result.incomplete).toBe(true);
 });
 it("bounds distinct report coordinates rather than wasting all slots on repeated rows",async()=>{
  const rows=Array.from({length:6},()=>report("junit/repeated.xml",0));
  rows.push(...Array.from({length:5},(_,i)=>report("junit/valid-"+i+".xml",i)));
  const source=adapter(rows,async(path,_,execution)=>content(path,"<testsuite/>",execution));
  const result=await collectJobReportArtifacts(source,scope,"job-1");
  expect(result.artifacts).toHaveLength(MAX_REPORT_ARTIFACTS_PER_JOB);
  expect(source.getArtifact.mock.calls.map(call=>call[2])).toEqual(["junit/valid-0.xml","junit/valid-1.xml","junit/valid-2.xml"]);
  expect(result).toMatchObject({incomplete:true,limitReached:true});
 });
});
