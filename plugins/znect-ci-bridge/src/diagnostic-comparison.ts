// Original Cibridge comparison kernel; no network or persistent storage.
import type { analyzeDiagnosticExcerpts } from "./intelligent-diagnostics";
import { observedInstantMillis as millis, type CiRun, type CiJob, type CiWorkflow } from "./providers/contract";
import type { NormalizedTestSummary } from "./normalize-test-results";
type Analysis = ReturnType<typeof analyzeDiagnosticExcerpts>;
export interface ComparisonSnapshot {
  projectId: string;
  connectionId: string;
  provider: string;
  runId: string;
  analysis: Analysis | null;
  runStatus?: string;
  branch?: string;
  createdAt?: string;
  metrics?: ComparisonMetrics;
  phaseBudget?: {requests_used:number;limit_reached:boolean};
}
export function compareDiagnosticSnapshots(baseline: ComparisonSnapshot, current: ComparisonSnapshot) {
  if (baseline.projectId !== current.projectId || baseline.connectionId !== current.connectionId ||
      baseline.provider !== current.provider || baseline.runId === current.runId)
    throw new Error("Incompatible comparison scope or identical run.");
  const a = baseline.analysis, b = current.analysis;
  const compatible = a !== null && b !== null && a.analysis_version === b.analysis_version &&
    a.fingerprint_scope === b.fingerprint_scope;
  const old = new Map((a?.findings ?? []).map(f => [f.fingerprint, f]));
  const next = new Map((b?.findings ?? []).map(f => [f.fingerprint, f]));
  const fingerprints = [...new Set([...old.keys(), ...next.keys()])].sort();
  const findings = fingerprints.map(fingerprint => {
    const before = old.get(fingerprint), after = next.get(fingerprint);
    const status = !compatible ? "unknown" : before && after ? "repeated" :
      after ? (a.coverage.incomplete ? "baseline_unknown" : "newly_observed") :
      b.coverage.incomplete ? "current_unknown" : "not_observed";
    return { fingerprint, status, baseline_occurrences: before?.occurrences ?? null,
      current_occurrences: after?.occurrences ?? null,
      baseline_evidence: before?.evidence ?? [], current_evidence: after?.evidence ?? [] };
  });
  const job_comparison=pairMetrics(baseline,current);
  const diagnostics_incomplete=!compatible||a?.coverage.incomplete!==false||b?.coverage.incomplete!==false;
  return { comparison_version: 1, baseline_run_id: baseline.runId, current_run_id: current.runId,
    scope: { project_id: baseline.projectId, connection_id: baseline.connectionId, provider: baseline.provider },
    baseline: { status: baseline.runStatus ?? null, created_at: millis(baseline.createdAt)!==null?baseline.createdAt:null },
    current: { status: current.runStatus ?? null, created_at: millis(current.createdAt)!==null?current.createdAt:null },
    branch_relation: name(baseline.branch)&&name(current.branch)?(baseline.branch===current.branch?"same":"different"):"unknown",
    attempt_identity: "not_available_in_run_model",
    comparison_basis: "observed_failed_step_rule_signatures_only",
    compatible, diagnostics_incomplete, incomplete:diagnostics_incomplete||job_comparison.incomplete,
    phase_budgets:{baseline:baseline.phaseBudget??null,current:current.phaseBudget??null},
    resolution_verified:false,findings,job_comparison };
}

// Only the authenticated internal diagnostic response may supply a snapshot.
// Identity is independently checked even when the response is partial. No raw
// log text, provider URL, commit message, or credential is retained.
export function snapshotFromDiagnostic(data: unknown, scope: Omit<ComparisonSnapshot, "analysis">): ComparisonSnapshot {
  if (!data || typeof data !== "object") throw new Error("Comparison diagnostic identity unavailable.");
  const d = data as Record<string, unknown>;
  const project = d.project as Record<string, unknown> | undefined;
  const connection = d.connection as Record<string, unknown> | undefined;
  const run = d.run as Record<string, unknown> | undefined;
  if (project?.id !== scope.projectId || project?.provider !== scope.provider ||
      connection?.id !== scope.connectionId || connection?.provider !== scope.provider ||
      run?.id !== scope.runId || run?.projectId !== scope.projectId)
    throw new Error("Comparison diagnostic identity mismatch or unavailable.");
  const raw = d.intelligent_diagnostics as (Analysis & {status?: string; scope?: string}) | undefined;
  const analysis = d.response_truncated !== true && raw?.status === "available" &&
    raw.scope === "observed_failed_step_log_excerpts_only" && raw.analysis_version === 1 &&
    raw.fingerprint_scope === "normalized_rule_signature" && typeof raw.coverage?.incomplete === "boolean" &&
    validComparisonFindings(raw.findings,scope.runId) ? raw : null;
  return {projectId:scope.projectId,connectionId:scope.connectionId,provider:scope.provider,runId:scope.runId,analysis,
    runStatus:typeof run.status==="string"?run.status:undefined,
    branch:name(run.branch)??undefined,
    createdAt:typeof run.createdAt==="string"&&millis(run.createdAt)!==null?run.createdAt:undefined,
    metrics:d.response_truncated!==true?decodeMetrics(d.comparison_metrics,scope.runId):undefined,
    phaseBudget:decodeBudget(d.phase_budget)};
}

type Counts = {total:number;passed:number;failed:number;skipped:number;unknown:number};
type JobMetric = {run_id:string;workflow_id:string;workflow_name:string|null;job_id:string;job_name:string|null;status:string;duration_ms:number|null;tests:Counts|null};
export type ComparisonMetrics = {jobs:JobMetric[];inventory_incomplete:boolean;workflow_names_unique:boolean;test_source:"circleci_jsonl_only"};
function name(value:unknown):string|null {
  return typeof value==="string"&&value.length>0&&value.length<=256&&!value.includes("[REDACTED")&&!/[\u0000-\u001f\u007f]/.test(value)?value:null;
}
function record(value:unknown):Record<string,unknown>|null {
  return value!==null&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:null;
}
function natural(value:unknown):value is number {
  return typeof value==="number"&&Number.isSafeInteger(value)&&value>=0;
}
// Only bounded, unique rule signatures and exact coordinate records may cross
// the internal projection boundary. Reject malformed or duplicate evidence
// rather than silently dropping it and inferring that a defect disappeared.
function validComparisonFindings(value:unknown,runId:string):boolean {
  if(!Array.isArray(value)||value.length>32)return false;
  const seen=new Set<string>();
  const evidenceKeys=new Set(["run_id","job_id","step_num","execution","stream","line_start","line_end"]);
  for(const entry of value){
    const f=record(entry);
    if(!f||typeof f.fingerprint!=="string"||f.fingerprint.length>160||
      !/^cibridge-rules-v1:[a-z0-9-]+:[a-z0-9_]+$/.test(f.fingerprint)||seen.has(f.fingerprint)||
      !natural(f.occurrences)||f.occurrences===0||!Array.isArray(f.evidence)||
      f.evidence.length<1||f.evidence.length>8||f.evidence.length>f.occurrences)return false;
    seen.add(f.fingerprint);
    const coordinates=new Set<string>();
    for(const entry of f.evidence){
      const e=record(entry);
      if(!e||Object.keys(e).some(key=>!evidenceKeys.has(key))||e.run_id!==runId||
        typeof e.job_id!=="string"||!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(e.job_id)||
        !natural(e.step_num)||(e.execution!==undefined&&!natural(e.execution))||
        (e.stream!=="stdout"&&e.stream!=="stderr")||
        !natural(e.line_start)||!natural(e.line_end)||e.line_start<1||e.line_end<e.line_start||e.line_end>2000)return false;
      const key=JSON.stringify([e.job_id,e.step_num,e.execution??null,e.stream,e.line_start,e.line_end]);
      if(coordinates.has(key))return false;
      coordinates.add(key);
    }
  }
  return true;
}
function decodeCounts(value:unknown):Counts|null {
  const x=record(value);if(!x)return null;
  const {total,passed,failed,skipped,unknown}=x;
  if(!natural(total)||!natural(passed)||!natural(failed)||!natural(skipped)||!natural(unknown)||
    total===0||total>10000||total!==passed+failed+skipped+unknown)return null;
  return {total,passed,failed,skipped,unknown};
}
function decodeMetrics(value:unknown,runId:string):ComparisonMetrics|undefined {
  const x=record(value);
  if(!x||x.test_source!=="circleci_jsonl_only"||typeof x.inventory_incomplete!=="boolean"||
    typeof x.workflow_names_unique!=="boolean"||!Array.isArray(x.jobs)||x.jobs.length>200)return undefined;
  const jobs:JobMetric[]=[];const seen=new Set<string>();
  for(const item of x.jobs){
    const row=record(item);
    if(!row||row.run_id!==runId||!name(row.workflow_id)||!name(row.job_id)||typeof row.status!=="string"||
      (row.duration_ms!==null&&!natural(row.duration_ms)))return undefined;
    const workflow_id=row.workflow_id as string,job_id=row.job_id as string;
    if(seen.has(job_id))return undefined;seen.add(job_id);
    jobs.push({run_id:runId,workflow_id,job_id,workflow_name:name(row.workflow_name),job_name:name(row.job_name),
      status:row.status,duration_ms:row.duration_ms as number|null,tests:decodeCounts(row.tests)});
  }
  return {jobs,inventory_incomplete:x.inventory_incomplete,workflow_names_unique:x.workflow_names_unique,test_source:"circleci_jsonl_only"};
}
function decodeBudget(value:unknown):ComparisonSnapshot["phaseBudget"] {
  const x=record(value);
  return x&&natural(x.requests_used)&&typeof x.limit_reached==="boolean"?{requests_used:x.requests_used,limit_reached:x.limit_reached}:undefined;
}
export function observedTestCounts(summary:NormalizedTestSummary):Counts|null {
  if(summary.status!=="available"||summary.incomplete||summary.sources!=="jsonl_only")return null;
  const {total,passed,failed,skipped,unknown}=summary;
  return {total,passed,failed,skipped,unknown};
}
export function jobMetric(workflow:CiWorkflow,job:CiJob):JobMetric {
  const start=millis(job.startedAt),end=millis(job.completedAt);
  return {run_id:workflow.runId,workflow_id:workflow.id,workflow_name:name(workflow.name),job_id:job.id,job_name:name(job.name),
    status:job.status,duration_ms:start!==null&&end!==null&&end>=start?end-start:null,tests:null};
}
function pairMetrics(a:ComparisonSnapshot,b:ComparisonSnapshot) {
  const left=a.metrics,right=b.metrics;
  const canMatch=Boolean(name(a.branch)&&name(b.branch)&&a.branch===b.branch&&left?.workflow_names_unique&&right?.workflow_names_unique&&
    left&&!left.inventory_incomplete&&right&&!right.inventory_incomplete);
  const index=(rows:JobMetric[])=>{
    const groups=new Map<string,JobMetric[]>();
    for(const row of rows){
      const w=name(row.workflow_name),j=name(row.job_name);
      if(!w||!j)continue;
      const key=JSON.stringify([w,j]);const group=groups.get(key)??[];group.push(row);groups.set(key,group);
    }
    return groups;
  };
  const old=index(left?.jobs??[]),next=index(right?.jobs??[]);
  const pairs=[];
  if(canMatch)for(const [key,rows] of old){
    const others=next.get(key);
    if(rows.length!==1||others?.length!==1)continue;
    const x=rows[0],y=others[0];
    const duration=x.duration_ms!==null&&y.duration_ms!==null?y.duration_ms-x.duration_ms:null;
    const counts=x.tests&&y.tests?{baseline:x.tests,current:y.tests,delta_failed:y.tests.failed-x.tests.failed,
      delta_total:y.tests.total-x.tests.total}:null;
    pairs.push({workflow_name:x.workflow_name,job_name:x.job_name,baseline_job_id:x.job_id,current_job_id:y.job_id,
      baseline_workflow_id:x.workflow_id,current_workflow_id:y.workflow_id,baseline_status:x.status,current_status:y.status,
      baseline_duration_ms:x.duration_ms,current_duration_ms:y.duration_ms,delta_duration_ms:duration,
      observed_test_records:counts});
  }
  // Eligible inventory is not itself a match. Empty, disjoint or wholly
  // ambiguous job sets contribute no duration/test comparison evidence.
  const matched=pairs.length>0;
  return {matching:"same_branch_unique_workflow_and_job_names_only",attempt_identity_verified:false,
    execution_equivalence_verified:false,duration_unit:"ms",test_source:"circleci_jsonl_only",
    test_counts_are_observed_records_not_suite_totals:true,
    comparison_status:matched?"name_matched_observations":"insufficient_or_incompatible_inventory",
    baseline_jobs_observed:left?.jobs.length??null,current_jobs_observed:right?.jobs.length??null,
    pairs,unmatched_or_ambiguous_baseline:left?left.jobs.length-pairs.length:null,
    unmatched_or_ambiguous_current:right?right.jobs.length-pairs.length:null,
    incomplete:!matched||pairs.length!==(left?.jobs.length??-1)||pairs.length!==(right?.jobs.length??-1)||
      pairs.some(p=>p.delta_duration_ms===null||p.observed_test_records===null)};
}
// Sample only: listRuns has verified provider ownership but no historical total.
// Candidate selection never assumes a missing branch/timestamp or a global latest run.
export function summarizeRunHistory(runs:readonly CiRun[],currentId:string|undefined,limit:number,projectId:string) {
  if(runs.some(r=>r.projectId!==projectId)||new Set(runs.map(r=>r.id)).size!==runs.length)
    throw Error("History scope or identity mismatch.");
  const sample=runs.slice(0,limit);
  const current=sample.find(r=>r.id===currentId);
  const currentTime=millis(current?.createdAt);
  const currentBranch=name(current?.branch);
  const candidates=current&&currentBranch&&currentTime!==null?sample.filter(r=>r.id!==current.id&&name(r.branch)===currentBranch&&
    r.status==="success"&&r.providerPhase==="ended"&&millis(r.createdAt)!==null&&millis(r.createdAt)!<currentTime):[];
  candidates.sort((a,b)=>millis(b.createdAt)!-millis(a.createdAt)!);
  const best=candidates[0], tied=best&&candidates.length>1&&millis(best.createdAt)===millis(candidates[1].createdAt);
  const counts={success:0,failed:0,other:0};
  for(const r of sample){if(r.status==="success"&&r.providerPhase==="ended")counts.success++;
    else if((r.status==="failed"||r.status==="failure")&&r.providerPhase==="ended")counts.failed++;else counts.other++;}
  const times=sample.map(r=>millis(r.createdAt)).filter((t):t is number=>t!==null);
  return {history_version:1,source:"circleci_verified_run_window",requested_limit:limit,observed_runs:sample.length,
    history_complete:false,count_scope:"observed_sample_only",counts,timestamps_known:times.length,
    observed_from:times.length?new Date(Math.min(...times)).toISOString():null,
    observed_to:times.length?new Date(Math.max(...times)).toISOString():null,
    current_run_id:currentId??null,baseline_candidate:best&&!tied?{run_id:best.id,created_at:best.createdAt,selection:"most_recent_observed_earlier_success_same_branch"}:null,
    baseline_status:!currentId?"not_requested":!current?"current_not_in_window":!currentBranch||currentTime===null?"current_metadata_missing":tied?"ambiguous_timestamp":best?"candidate":"no_eligible_observed_success",
    runs:sample.map(r=>({run_id:r.id,status:r.status,phase:r.providerPhase??null,branch:r.branch??null,created_at:millis(r.createdAt)!==null?r.createdAt:null}))};
}
