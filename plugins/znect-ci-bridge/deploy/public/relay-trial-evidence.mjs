// Operator-only offline validation for a bounded scheduled acceptance trial.
// No provider calls, activation, inbox write, credential access, or report publication.
// A valid report is NOT itself proof of a real Cron invocation.
import {createHash} from "node:crypto";
import {parseRelayPolicy,parseRelayRequest} from "../../scripts/configured-relay.mjs";
import {matchesProductReceipt} from "../../scripts/relay-product-identity.mjs";
const hash=s=>createHash("sha256").update(s).digest("hex");
const sha=/^[a-f0-9]{40}$/,uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const need=(v,code)=>{if(!v)throw Error(code);};
const own=(x,k)=>Object.hasOwn(x,k);
const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,required,optional=[])=>record(x)&&required.every(k=>own(x,k))&&Object.keys(x).every(k=>required.includes(k)||optional.includes(k));
export const trialPin=Object.freeze({
 requestId:"cibridge-relay-live-20261203",routeId:"central-main",
 requestHash:"824b4c1d680eedb611f2fc53a6cd119c93e5dbed2a4ef45c6c376c8279e9c9f5",
 runHash:"bb2dba5bb2b8b6ef121cdc1b44d54cec292c8f5dee40676dc44113f65940cf0f",
 workflowHash:"5718bec87a5d14652ce7c36ebf1776bcd9e1fd4331cb2b3b43a087585a34adaf",
 notBefore:"2026-12-03T12:54:12.977Z",expires:"2026-12-04T12:54:12.977Z"
});
function parse(raw,max){
 need(typeof raw==="string"&&Buffer.byteLength(raw)>0&&Buffer.byteLength(raw)<=max,"trial_input_size");
 try{return JSON.parse(raw);}catch{throw Error("trial_input_invalid");}
}
function canonicalTime(s){return typeof s==="string"&&Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)).toISOString()===s;}
// Rebuild the exact request field ordering of prepareRelayRequest, rather than
// rejecting harmless JSON indentation or member order in the private inbox.
const requestKeys=["version","request_id","route_id","target","recipe_sha","recipe_branch","source_sha","product_id","source_repository","source_ref","source_path","run_id","expires_at","not_before"];
export function verifyTrialInbox(policyRaw,raw,now,pin=trialPin){
 const q=parse(raw,4096),policy=parseRelayPolicy(policyRaw);
 need(exact(q,requestKeys.filter(k=>k!=="source_path"),["source_path"]),"trial_request_shape");
 const ordered=Object.fromEntries(requestKeys.filter(k=>own(q,k)).map(k=>[k,q[k]]));
 need(hash(JSON.stringify(ordered))===pin.requestHash&&q.request_id===pin.requestId&&q.route_id===pin.routeId&&uuid.test(q.run_id||"")&&hash(q.run_id)===pin.runHash,"trial_request_identity");
 need(q.not_before===pin.notBefore&&q.expires_at===pin.expires&&canonicalTime(q.not_before)&&canonicalTime(q.expires_at)&&Number.isFinite(now),"trial_request_time");
 const ctx=parseRelayRequest(JSON.stringify(q),policy,now);
 need(ctx&&ctx.request.request_id===pin.requestId&&ctx.route.id===pin.routeId&&ctx.route.recipe_bindings?.length===1&&!ctx.route.api_bindings,"trial_request_expired_or_unbound");
 return {ctx,request_hash:pin.requestHash,run_fingerprint:pin.runHash};
}
// Check both legacy and configured inboxes. Future-dated requests are also
// occupied. A malformed or ambiguous existing file must not be overwritten.
export function assertExpiredInbox(raw,now){
 const q=parse(raw,4096);
 need(record(q)&&canonicalTime(q.not_before)&&canonicalTime(q.expires_at)&&Number.isFinite(now)&&Date.parse(q.not_before)<Date.parse(q.expires_at),"trial_prior_inbox_invalid");
 need(Date.parse(q.expires_at)<=now,"trial_prior_inbox_occupied");
 return true;
}
const fields=["schema_version","kind","request_id","route_id","target","project_id","connection_id","requested_product_id","requested_source_repository","requested_source_ref","product_binding_kind","recipe_repository","recipe_sha","recipe_branch","requested_source_sha","run_id","status","provider_phase","data_trust","source_sha_verified","provenance_verified","raw_logs_included","read_only_circleci","diagnostics_status","diagnostics_partial","workflows"];
const allowedErrors=new Set(["network_failed","rate_limited","access_denied","resource_unavailable","response_limit","provider_unavailable","legacy_workflows_pagination","workflows_pagination","legacy_run_identity_mismatch","legacy_identity_conflicting_revision","missing_recipe_revision"]);
export function verifyTrialReport({policyRaw,inboxRaw,reportRaw,observedAt,pin=trialPin}){
 const {ctx}=verifyTrialInbox(policyRaw,inboxRaw,observedAt,pin),q=ctx.request,r=ctx.route;
 const d=parse(reportRaw,65536);
 need(exact(d,fields,["report_destination_id","requested_source_path","diagnostics_error"]),"trial_report_shape");
 need(d.schema_version===2&&d.kind==="configured_ci_diagnostic"&&d.request_id===q.request_id&&d.route_id===r.id&&d.target===q.target&&d.project_id===r.project_id&&d.connection_id===r.connection_id&&d.report_destination_id===r.destination_id&&d.recipe_repository===r.recipe_repository&&d.recipe_sha===q.recipe_sha&&d.recipe_branch===q.recipe_branch&&d.requested_source_sha===q.source_sha&&d.run_id===q.run_id&&matchesProductReceipt(d,r,q)&&d.product_binding_kind==="operator_recipe_pin","trial_report_identity");
 need(d.status==="success"&&d.provider_phase==="ended"&&d.data_trust==="untrusted_ci_output"&&d.source_sha_verified===false&&d.provenance_verified===false&&d.raw_logs_included===false&&d.read_only_circleci===true,"trial_report_boundary");
 need(["available","partial","unavailable"].includes(d.diagnostics_status)&&d.diagnostics_partial===(d.diagnostics_status!=="available")&&Array.isArray(d.workflows)&&d.workflows.length<=1,"trial_report_diagnostics");
 if(d.diagnostics_status==="unavailable")need(d.workflows.length===0&&allowedErrors.has(d.diagnostics_error),"trial_report_unavailable");
 else{
  need(!own(d,"diagnostics_error"),"trial_report_diagnostics");
  if(d.diagnostics_status==="available")need(d.workflows.length===1,"trial_report_missing_workflow");
  for(const w of d.workflows)need(exact(w,["id","status","jobs_observed","failed_jobs"])&&uuid.test(w.id||"")&&hash(w.id)===pin.workflowHash&&w.status==="success"&&Number.isSafeInteger(w.jobs_observed)&&w.jobs_observed>=0&&w.jobs_observed<=1&&Array.isArray(w.failed_jobs)&&w.failed_jobs.length===0,"trial_report_workflow");
 }
 return {report_identity_verified:true,report_sha256:hash(reportRaw),run_fingerprint:pin.runHash,diagnostics_status:d.diagnostics_status,source_provenance_verified:false,scheduled_delivery_verified:false};
}
// A report must be created after the request, in a new single-file commit on
// the private report branch. The caller must independently obtain these facts
// from GitHub and confirm the exact Cron event; no assertion here proves origin.
export function verifyReportCreation({reportCommit,previousHead,requestCommit,reportPath}){
 need(sha.test(previousHead||"")&&sha.test(requestCommit||"")&&previousHead===requestCommit,"trial_report_parent");
 need(sha.test(reportCommit?.sha||"")&&reportCommit.sha!==previousHead&&Array.isArray(reportCommit.parents)&&reportCommit.parents.length===1&&reportCommit.parents[0].sha===previousHead,"trial_report_parent");
 need(Array.isArray(reportCommit.files)&&reportCommit.files.length===1&&reportCommit.files[0].filename===reportPath&&reportCommit.files[0].status==="added","trial_report_not_create_only");
 return {create_only_verified:true,commit_sha:reportCommit.sha,scheduled_delivery_verified:false};
}
