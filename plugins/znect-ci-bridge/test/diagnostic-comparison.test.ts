import { describe, expect, it } from "vitest";
import { analyzeDiagnosticExcerpts } from "../src/intelligent-diagnostics";
import { compareDiagnosticSnapshots, snapshotFromDiagnostic, summarizeRunHistory, jobMetric } from "../src/diagnostic-comparison";
const scope = { projectId:"app", connectionId:"ci", provider:"circleci" };
function snapshot(runId:string,text:string,incomplete=false) {
  return {...scope,runId,analysis:analyzeDiagnosticExcerpts([{runId,jobId:"job",stepNumber:0,stream:"stderr",text}],incomplete)};
}
describe("scoped rule comparison",()=>{
  it("preserves repeated, new and unobserved evidence without asserting resolution",()=>{
    const result=compareDiagnosticSnapshots(snapshot("old","error TS1234:\npermission denied"),snapshot("new","error TS1234:\nECONNRESET"));
    expect(result.findings.map(f=>f.status).sort()).toEqual(["newly_observed","not_observed","repeated"]);
    expect(result.resolution_verified).toBe(false);
    expect(result.attempt_identity).toBe("not_available_in_run_model");
    expect(result.findings.find(f=>f.status==="repeated")?.current_evidence[0].run_id).toBe("new");
  });
  it("never infers absence on either side from partial data",()=>{
    const result=compareDiagnosticSnapshots(snapshot("old","permission denied",true),snapshot("new","ECONNRESET",true));
    expect(result.findings.map(f=>f.status).sort()).toEqual(["baseline_unknown","current_unknown"]);
    expect(result.incomplete).toBe(true);
  });
  it("rejects foreign project, connection, provider and identical run",()=>{
    const a=snapshot("old","permission denied"), b=snapshot("new","ECONNRESET");
    for(const override of [{projectId:"other"},{connectionId:"other"},{provider:"other"},{runId:"old"}])
      expect(()=>compareDiagnosticSnapshots(a,{...b,...override})).toThrow();
  });
  it("checks response identity and degrades unavailable or truncated analysis",()=>{
    const a=snapshot("old","permission denied");
    const payload={project:{id:"app",provider:"circleci"},connection:{id:"ci",provider:"circleci"},
      run:{id:"old",projectId:"app",status:"failed"},
      intelligent_diagnostics:{...a.analysis,status:"available",scope:"observed_failed_step_log_excerpts_only"}};
    const expected={...scope,runId:"old"};
    expect(snapshotFromDiagnostic(payload,expected).analysis?.findings).toHaveLength(1);
    expect(snapshotFromDiagnostic({...payload,response_truncated:true},expected).analysis).toBeNull();
    expect(snapshotFromDiagnostic({...payload,intelligent_diagnostics:{status:"unavailable"}},expected).analysis).toBeNull();
    expect(()=>snapshotFromDiagnostic(payload,{...expected,connectionId:"other"})).toThrow();
    expect(()=>snapshotFromDiagnostic(payload,{...expected,runId:"foreign"})).toThrow();
    const forged={...payload,intelligent_diagnostics:{...payload.intelligent_diagnostics,findings:snapshot("foreign","permission denied").analysis.findings}};
    expect(snapshotFromDiagnostic(forged,expected).analysis).toBeNull();
    const result=compareDiagnosticSnapshots(snapshotFromDiagnostic({...payload,response_truncated:true},expected),snapshot("new","ECONNRESET"));
    expect(result.findings[0].status).toBe("unknown");
    expect(result.incomplete).toBe(true);
  });
});

describe("bounded comparison metrics and history",()=>{
  const workflow={id:"workflow",runId:"old",name:"build"};
  const job={id:"job-old",projectId:"app",name:"compile",status:"success",startedAt:"2026-12-01T10:00:00Z",completedAt:"2026-12-01T10:00:10Z"};
  const metric=jobMetric(workflow,job);
  const metrics={jobs:[metric],inventory_incomplete:false,workflow_names_unique:true,test_source:"circleci_jsonl_only" as const};
  const a={...snapshot("old",""),branch:"main",metrics};
  const b={...snapshot("new",""),branch:"main",metrics:{...metrics,jobs:[{...metric,job_id:"job-new",duration_ms:12000}]}};
  it("uses milliseconds and exposes unknown test counts",()=>{
    const result=compareDiagnosticSnapshots(a,b).job_comparison;
    expect(result.pairs[0]).toMatchObject({delta_duration_ms:2000,observed_test_records:null});
    expect(result.incomplete).toBe(true);
    expect(result.execution_equivalence_verified).toBe(false);
  });
  it("refuses ambiguous, partial and cross-branch matching",()=>{
    expect(compareDiagnosticSnapshots(a,{...b,branch:"other"}).job_comparison.pairs).toHaveLength(0);
    expect(compareDiagnosticSnapshots(a,{...b,metrics:{...metrics,inventory_incomplete:true}}).job_comparison.pairs).toHaveLength(0);
    expect(compareDiagnosticSnapshots(a,{...b,metrics:{...metrics,jobs:[metric,metric]}}).job_comparison.pairs).toHaveLength(0);
    expect(jobMetric(workflow,{...job,completedAt:"2026-11-01T00:00:00Z"}).duration_ms).toBeNull();
  });
  it("selects only observed earlier terminal successes on the same branch",()=>{
    const run=(id:string,createdAt:string,status:string,branch="main")=>({id,createdAt,status,branch,projectId:"app",providerPhase:"ended" as const});
    const rows=[run("current","2026-12-04T10:00:00Z","failed"),run("old","2026-12-03T10:00:00Z","success"),run("foreign-branch","2026-12-04T09:00:00Z","success","other"),run("future","2026-12-05T00:00:00Z","success")];
    const r=summarizeRunHistory(rows,"current",10,"app");
    expect(r.baseline_candidate?.run_id).toBe("old");
    expect(r.history_complete).toBe(false);
    expect(summarizeRunHistory([...rows,run("tie","2026-12-03T10:00:00Z","success")],"current",10,"app").baseline_status).toBe("ambiguous_timestamp");
    expect(summarizeRunHistory(rows,"missing",10,"app").baseline_candidate).toBeNull();
    expect(()=>summarizeRunHistory([{...rows[0],projectId:"other"}],"current",10,"app")).toThrow();
  });
});

it("rejects foreign/malformed projected metrics and redacted branch matches",()=>{
  const base={project:{id:"app",provider:"circleci"},connection:{id:"ci",provider:"circleci"},run:{id:"old",projectId:"app",branch:"[REDACTED]"}};
  const row=jobMetric({id:"wf",runId:"old",name:"build"},{id:"job",projectId:"app",status:"success",name:"compile"});
  const metrics={jobs:[row],inventory_incomplete:false,workflow_names_unique:true,test_source:"circleci_jsonl_only"};
  const a=snapshotFromDiagnostic({...base,comparison_metrics:metrics},{...scope,runId:"old"});
  expect(a.metrics?.jobs.length).toBe(1);expect(a.branch).toBeUndefined();
  expect(snapshotFromDiagnostic({...base,comparison_metrics:{...metrics,jobs:[{...row,run_id:"foreign"}]}},{...scope,runId:"old"}).metrics).toBeUndefined();
  expect(snapshotFromDiagnostic({...base,comparison_metrics:{...metrics,jobs:[row,row]}},{...scope,runId:"old"}).metrics).toBeUndefined();
  expect(snapshotFromDiagnostic({...base,comparison_metrics:{...metrics,jobs:[{...row,tests:{total:9,passed:1,failed:1,skipped:0,unknown:0}}]}},{...scope,runId:"old"}).metrics?.jobs[0].tests).toBeNull();
});

it("fails closed on malformed, duplicate or unexpected comparison evidence",()=>{
  const base={project:{id:"app",provider:"circleci"},connection:{id:"ci",provider:"circleci"},run:{id:"old",projectId:"app"}};
  const analysis=snapshot("old","permission denied").analysis;
  const f=analysis.findings[0], e=f.evidence[0];
  const decode=(findings:unknown[])=>snapshotFromDiagnostic({...base,intelligent_diagnostics:{
    ...analysis,status:"available",scope:"observed_failed_step_log_excerpts_only",findings
  }},{...scope,runId:"old"}).analysis;
  expect(decode([f])?.findings).toHaveLength(1);
  expect(decode([])?.findings).toHaveLength(0);
  for(const findings of [[null],[f,f],[{...f,evidence:[null]}],[{...f,evidence:[]}],
    [{...f,fingerprint:"cibridge-rules-v1:[REDACTED]"}],[{...f,evidence:[{...e,run_id:"other"}]}],
    [{...f,evidence:[{...e,line_start:0}]}],[{...f,evidence:[{...e,line_end:2001}]}],
    [{...f,evidence:[{...e,stream:"other"}]}],[{...f,evidence:[{...e,unexpected:"untrusted payload"}]}],
    [{...f,occurrences:2,evidence:[e,e]}]])expect(decode(findings)).toBeNull();
});
it("does not select a successful baseline on a redacted or invalid branch",()=>{
  const rows=(branch:string)=>[
    {id:"current",projectId:"app",branch,createdAt:"2026-12-04T10:00:00Z",status:"failed",providerPhase:"ended" as const},
    {id:"baseline",projectId:"app",branch,createdAt:"2026-12-03T10:00:00Z",status:"success",providerPhase:"ended" as const}
  ];
  for(const branch of ["[REDACTED]","feature/[REDACTED GITHUB TOKEN]","bad\nbranch","x".repeat(257)])
    expect(summarizeRunHistory(rows(branch),"current",10,"app")).toMatchObject({baseline_candidate:null,baseline_status:"current_metadata_missing"});
  expect(summarizeRunHistory(rows("main"),"current",10,"app").baseline_candidate?.run_id).toBe("baseline");
});

describe("job comparison with no matched observations",()=>{
 const metrics=(jobs:ReturnType<typeof jobMetric>[])=>({jobs,inventory_incomplete:false,workflow_names_unique:true,test_source:"circleci_jsonl_only" as const});
 const build=(id:string,name:string)=>jobMetric({id:"wf-"+id,runId:id,name:"build"},
   {id:"job-"+id,projectId:"app",name,status:"success",startedAt:"2026-12-01T10:00:00Z",completedAt:"2026-12-01T10:00:10Z"});
 const compare=(left:ReturnType<typeof jobMetric>[],right:ReturnType<typeof jobMetric>[])=>compareDiagnosticSnapshots(
   {...snapshot("old",""),branch:"main",metrics:metrics(left)},
   {...snapshot("new",""),branch:"main",metrics:metrics(right)});
 it("does not claim complete matches when both verified inventories are empty",()=>{
   const r=compare([],[]);
   expect(r.job_comparison).toMatchObject({
     comparison_status:"insufficient_or_incompatible_inventory",incomplete:true,
     baseline_jobs_observed:0,current_jobs_observed:0,pairs:[]
   });
   expect(r.incomplete).toBe(true);
 });
 it("does not claim name-matched observations when names are disjoint or wholly ambiguous",()=>{
   for(const [a,b] of [
     [[build("old","compile")],[build("new","test")]],
     [[build("old","compile"),{...build("old","compile"),job_id:"retry"}],[build("new","compile")]]
   ]){
     expect(compare(a,b).job_comparison).toMatchObject({
       comparison_status:"insufficient_or_incompatible_inventory",incomplete:true,pairs:[]
     });
   }
 });
 it("keeps a genuine matched pair, with unmatched jobs still incomplete",()=>{
   const a=build("old","compile"),b=build("new","compile");
   a.tests={total:1,passed:1,failed:0,skipped:0,unknown:0};b.tests=a.tests;
   expect(compare([a],[b]).job_comparison).toMatchObject({comparison_status:"name_matched_observations",incomplete:false});
   const r=compare([a,{...a,job_id:"old-extra",job_name:"test"}],[b]).job_comparison;
   expect(r).toMatchObject({comparison_status:"name_matched_observations",incomplete:true});
   expect(r.pairs).toHaveLength(1);
 });
});

it("does not manufacture durations or history ordering from malformed timestamps",()=>{
  const workflow={id:"wf",runId:"old",name:"build"};
  const job={id:"job",projectId:"app",status:"success",name:"compile",startedAt:"2026-02-30T10:00:00Z",completedAt:"2026-03-02T10:00:10Z"};
  expect(jobMetric(workflow,job).duration_ms).toBeNull();
  expect(jobMetric(workflow,{...job,startedAt:"2026-03-02T15:00:00+05:00"}).duration_ms).toBe(10000);
  expect(jobMetric(workflow,{...job,startedAt:"2026-03-02T10:00:00"}).duration_ms).toBeNull();
  const run=(id:string,createdAt:string,status:string)=>({id,createdAt,status,branch:"main",projectId:"app",providerPhase:"ended" as const});
  const rows=[run("current","2026-03-03T00:00:00Z","failed"),run("invalid","2026-02-30T00:00:00Z","success"),run("actual","2026-02-28T00:00:00Z","success")];
  const history=summarizeRunHistory(rows,"current",10,"app");
  expect(history).toMatchObject({baseline_candidate:{run_id:"actual"},timestamps_known:2});
  expect(history.runs.find(r=>r.run_id==="invalid")?.created_at).toBeNull();
  expect(summarizeRunHistory([run("current","2026-03-03","failed"),rows[2]],"current",10,"app")).toMatchObject({baseline_candidate:null,baseline_status:"current_metadata_missing"});
});


it("displays only validated observed timestamps in a comparison snapshot",()=>{
  const response={project:{id:"app",provider:"circleci"},connection:{id:"ci",provider:"circleci"},
    run:{id:"old",projectId:"app",status:"failed",createdAt:"2026-02-30T00:00:00Z"}};
  const invalid=snapshotFromDiagnostic(response,{...scope,runId:"old"});
  expect(invalid.createdAt).toBeUndefined();
  const valid=snapshotFromDiagnostic({...response,run:{...response.run,createdAt:"2024-02-29T04:05:06.123+01:00"}},{...scope,runId:"old"});
  expect(valid.createdAt).toBe("2024-02-29T04:05:06.123+01:00");
  expect(compareDiagnosticSnapshots({...invalid,createdAt:"2026-12-01"},{...valid,runId:"new"}).baseline.created_at).toBeNull();
});
