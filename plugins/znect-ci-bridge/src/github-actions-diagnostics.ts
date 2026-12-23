// Scoped second-provider diagnostics. Reuse the common bounded log projection,
// deterministic signatures and comparison engine without inventing steps,
// stdout/stderr, job-level JUnit attribution or full-run coverage.
import {GithubActionsMetadataReader,GithubActionsReadError,type GithubActionsConfig,type GithubActionsJob} from "./providers/github-actions.mjs";
import {NetworkBudget} from "./network-budget";
import {createStreamLogProjection} from "./large-log";
import {analyzeGithubCombinedExcerpts,compactDiagnosticAnalysis,type GithubCombinedLogExcerpt} from "./intelligent-diagnostics";
import {compareDiagnosticSnapshots} from "./diagnostic-comparison";
import type {SecretEnv} from "./security";
const JOBS=20,FAILED=3,LOG_BYTES=1024*1024;
type Scope={projectId:string;connectionId:string};
const time=(x:unknown)=>typeof x==="string"&&Number.isFinite(Date.parse(x))?Date.parse(x):null;
const duration=(j:GithubActionsJob)=>{const a=time(j.startedAt),b=time(j.completedAt);return a!==null&&b!==null&&b>=a?b-a:null;};
const safeName=(x:unknown)=>typeof x==="string"&&x.length>0&&x.length<=256&&!x.includes("[REDACTED")&&!/[\x00-\x1f\x7f]/.test(x)?x:null;
async function observe(config:GithubActionsConfig,scope:Scope,id:string,env:SecretEnv,budget:NetworkBudget,signal:AbortSignal){
 const reader=new GithubActionsMetadataReader(config,{budget,signal});
 const jobs=await reader.listJobs(scope,id,JOBS),failed=jobs.items.filter(j=>j.providerPhase==="ended"&&j.status==="failed");
 const excerpts:GithubCombinedLogExcerpt[]=[],unavailable:string[]=[],coverage:{job_id:string;source_bytes_read:number;excerpt_truncated:boolean;source_truncated:boolean}[]=[];
 for(const job of failed.slice(0,FAILED)){
  if(signal.aborted||budget.snapshot().limit_reached)break;
  try{
   const projection=createStreamLogProjection({version:2,view:"tail",maxChars:12000},JSON.stringify(["github-actions-diagnostic",config.repositoryId,scope.projectId,scope.connectionId,id,job.id]),env);
   const receipt=await reader.consumeJobLog(scope,job.id,chunk=>projection.accept(chunk),LOG_BYTES);
   const view=projection.finish(receipt.truncated);
   if(view.view!=="tail"||typeof view.output!=="string"||view.output.length>12000)throw Error("invalid excerpt");
   let text=view.output;
   // The tail can start mid-line. Discard its first line when clipped rather
   // than matching a fabricated prefix. Evidence is excerpt-relative only.
   if("offset" in view&&typeof view.offset==="number"&&view.offset>0){const first=text.indexOf("\n");text=first<0?"":text.slice(first+1);}
   excerpts.push({runId:id,jobId:job.id,stepNumber:null,stream:"combined",text,truncated:view.truncated||receipt.truncated});
   coverage.push({job_id:job.id,source_bytes_read:receipt.bytesRead,excerpt_truncated:view.truncated,source_truncated:receipt.truncated});
  }catch(error){if(error instanceof GithubActionsReadError&&error.code==="rate_limited")throw error;unavailable.push(job.id);}
 }
 // Provider history/inventory and complete log origin are not certified.
 // Keep absence conservative even when this returned page has no failures.
 const analysis=analyzeGithubCombinedExcerpts(excerpts,true);
 return {run:jobs.run,jobs:jobs.items,observedTotal:jobs.observedTotal,hasMore:jobs.hasMore,failed:failed.length,coverage,unavailable,analysis,budget:budget.snapshot()};
}
export async function diagnoseGithubRun(config:GithubActionsConfig,scope:Scope,id:string,env:SecretEnv,budget:NetworkBudget,signal:AbortSignal){
 const sample=await observe(config,scope,id,env,budget,signal);
 return {diagnostic_report_version:1,run:sample.run,diagnostic_scope:"observed_failed_combined_job_log_excerpts_only",provider_full_log_verified:false,step_logs_verified:false,run_test_coverage_verified:false,observed_jobs:sample.jobs.length,provider_reported_job_count:sample.observedTotal,inventory_complete:false,failed_jobs_observed:sample.failed,inspected_jobs:sample.coverage,unavailable_job_ids:sample.unavailable,failed_jobs_not_inspected:sample.failed-sample.coverage.length,limits:{jobs:JOBS,failed_logs:FAILED,bytes_per_log:LOG_BYTES,chars_per_excerpt:12000},intelligent_diagnostics:compactDiagnosticAnalysis(sample.analysis),incomplete:true};
}
export async function compareGithubRuns(config:GithubActionsConfig,scope:Scope,baselineId:string,currentId:string,env:SecretEnv,budget:NetworkBudget,signal:AbortSignal){
 if(baselineId===currentId)throw Error("identical attempts");
 const a=await observe(config,scope,baselineId,env,budget.forkHalf(),signal);
 const b=await observe(config,scope,currentId,env,budget.forkHalf(),signal);
 const snapshots=(x:typeof a)=>({...scope,provider:"github-actions",runId:x.run.id,analysis:x.analysis,runStatus:x.run.status,branch:x.run.branch,createdAt:x.run.createdAt,phaseBudget:x.budget});
 const shared=compareDiagnosticSnapshots(snapshots(a),snapshots(b));
 const sameWorkflow=a.run.native.workflowId===b.run.native.workflowId,sameBranch=safeName(a.run.branch)!==null&&a.run.branch===b.run.branch;
 const grouped=(jobs:GithubActionsJob[])=>{const out=new Map<string,GithubActionsJob[]>();for(const j of jobs){const n=safeName(j.name);if(n)out.set(n,[...(out.get(n)??[]),j]);}return out;};
 const left=grouped(a.jobs),right=grouped(b.jobs),pairs=[];
 // A page is not a stable global inventory. Only unique names in fully
 // observed returned pages, same workflow and branch, may be paired.
 if(sameWorkflow&&sameBranch&&!a.hasMore&&!b.hasMore)for(const [name,x] of left){
  const y=right.get(name);if(x.length!==1||y?.length!==1)continue;
  const before=duration(x[0]),after=duration(y[0]);pairs.push({job_name:name,baseline_job_id:x[0].id,current_job_id:y[0].id,baseline_status:x[0].status,current_status:y[0].status,baseline_duration_ms:before,current_duration_ms:after,delta_duration_ms:before!==null&&after!==null?after-before:null,observed_test_records:null});
 }
 return {...shared,attempt_identity:"verified_exact_attempt_ids",comparison_basis:"observed_failed_combined_job_log_excerpts_only",baseline_attempt:a.run.native.attempt,current_attempt:b.run.native.attempt,baseline_native_run_id:String(a.run.native.runId),current_native_run_id:String(b.run.native.runId),job_comparison:{matching:"same_native_workflow_branch_unique_observed_job_names",attempt_identity_verified:true,execution_equivalence_verified:false,duration_unit:"ms",test_source:"unsupported_run_artifacts_not_job_attributed",test_counts_are_observed_records_not_suite_totals:true,baseline_jobs_observed:a.jobs.length,current_jobs_observed:b.jobs.length,pairs,comparison_status:sameWorkflow&&sameBranch&&!a.hasMore&&!b.hasMore&&pairs.length>0?"name_matched_observations":"insufficient_or_incompatible_inventory",incomplete:true},incomplete:true,resolution_verified:false};
}
