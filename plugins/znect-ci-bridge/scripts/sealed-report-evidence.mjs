// Semantic receipt, independent of page size, encryption and transport framing.
// Each v2 snapshot commits to the scoped normalized redacted text, including EOF.
import {createHash} from "node:crypto";
const sha=x=>createHash("sha256").update(x).digest("hex");
const need=(x)=>{if(!x)throw Error("sealed_evidence_rejected");};
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
export const canonicalEvidence=x=>Array.isArray(x)?"["+x.map(canonicalEvidence).join(",")+"]":x!==null&&typeof x==="object"?"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonicalEvidence(x[k])).join(",")+"}":JSON.stringify(x);
export function deriveSealedEvidence(report){
 const scope=report.report_scope;
 need(scope&&report.status==="observed_collection_complete"&&report.workflow_inventory_verified===true&&Array.isArray(scope.observed_jobs)&&Array.isArray(report.jobs));
 const expected=new Map(scope.observed_jobs.map(j=>[j.job_id,j.workflow_id])),seen=new Set();
 need(expected.size===scope.observed_jobs.length&&report.jobs.length===expected.size);
 const jobs=report.jobs.map(j=>{
  need(expected.has(j.id)&&expected.get(j.id)===j.workflowId&&!seen.has(j.id)&&typeof j.status==="string"&&Array.isArray(j.actions)&&j.actions.length>0&&j.tests?.truncated===false&&hex(j.tests.sha256)&&j.artifacts?.inventory_verified===true&&hex(j.artifacts.catalog_snapshot));
  seen.add(j.id);const actionKeys=new Set();
  const actions=j.actions.map(a=>{
   const k=a.execution+":"+a.step;
   need(Number.isSafeInteger(a.execution)&&a.execution>=0&&Number.isSafeInteger(a.step)&&a.step>=0&&!actionKeys.has(k)&&Array.isArray(a.streams)&&a.streams.length===2);actionKeys.add(k);
   const streams=a.streams.map(s=>{
    const units=typeof s.text==="string"?s.text.length:s.observed_utf16_units;
    need(["stdout","stderr"].includes(s.stream)&&s.coverage==="provider_response_eof"&&hex(s.snapshot)&&Number.isSafeInteger(units)&&units>=0&&(s.observed_utf16_units===undefined||s.observed_utf16_units===units));
    return {stream:s.stream,snapshot:s.snapshot,utf16_units:units};
   }).sort((a,b)=>a.stream.localeCompare(b.stream));
   need(streams[0].stream==="stderr"&&streams[1].stream==="stdout");
   return {execution:a.execution,step:a.step,streams};
  }).sort((a,b)=>a.execution-b.execution||a.step-b.step);
  return {job_id:j.id,workflow_id:j.workflowId,status:j.status,actions,tests_sha256:j.tests.sha256,artifact_catalog_sha256:j.artifacts.catalog_snapshot};
 }).sort((a,b)=>a.job_id.localeCompare(b.job_id));
 const a=jobs.reduce((n,j)=>n+j.actions.length,0),c=report.coverage;
 need(c?.jobs_observed===jobs.length&&c.jobs_read===jobs.length&&c.actions_observed===a&&c.streams_read===2*a&&Number.isSafeInteger(c.attempted_bridge_requests)&&c.attempted_bridge_requests>=1&&c.attempted_bridge_requests<=40);
 const value={schema_version:2,kind:"sealed_observed_evidence",scope,run_status:report.run_status,jobs};
 return {value,sha256:sha(canonicalEvidence(value))};
}
