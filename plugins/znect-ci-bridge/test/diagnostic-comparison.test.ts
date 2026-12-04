import { describe, expect, it } from "vitest";
import { analyzeDiagnosticExcerpts } from "../src/intelligent-diagnostics";
import { compareDiagnosticSnapshots, snapshotFromDiagnostic } from "../src/diagnostic-comparison";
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
