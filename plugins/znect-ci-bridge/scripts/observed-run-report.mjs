// Shared, transport-independent CircleCI observed-run collection. Trusted callers
// must establish read authorization before supplying read/readWholeLog callbacks.
// This module neither accepts credentials nor creates grants, storage destinations,
// provider requests or execution permissions. The owner wrapper remains separate.
import {createHash} from "node:crypto";
import {Buffer} from "node:buffer";
import {blankJsonlLine,parseStructuredJsonlRecord} from "./report-json.mjs";
const MAX=384*1024;
const sha=x=>createHash("sha256").update(x).digest("hex");
const updateText=(h,s)=>{for(let i=0;i<s.length;){let end=Math.min(i+32768,s.length);if(end<s.length&&s.charCodeAt(end)>=0xdc00&&s.charCodeAt(end)<=0xdfff)end--;h.update(s.slice(i,end));i=end;}return h;};
const shaText=s=>updateText(createHash("sha256"),s).digest("hex");
const rec=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
// The scoped tests endpoint is bounded to 40,000 UTF-16 units. A matching
// digest cannot establish the JSONL format of its observed records.
const validObservedTestJsonl=value=>{
 if(typeof value!=="string"||value.length>40000||!value.isWellFormed())return false;
 for(const raw of value.split(/\r?\n/)){
  if(blankJsonlLine(raw))continue;
  try{if(!rec(parseStructuredJsonlRecord(raw)))return false;}catch{return false;}
 }
 return true;
};
// A correct digest alone cannot establish that the text is normalized.
const rawLogControls=s=>/[\x00-\x08\x0b-\x1f\x7f-\x9f]/.test(s);
// Match the safe artifact catalog projection: metadata is not authority to
// follow a provider URL or read a path classified as secret material.
const safeArtifactIdentity=(id,path)=>typeof id==="string"&&id.length>0&&id.length<=1024&&!id.includes("://")&&typeof path==="string"&&path.length>0&&path.length<=512&&!path.includes("\\")&&!path.includes("://")&&!/[\x00-\x1f\x7f]/.test(id+path)&&path.split("/").every(x=>x&&x!=="."&&x!=="..")&&!/(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(path);
const observedLineCount=s=>{let n=0;for(let i=0;i<s.length;i++)if(s.charCodeAt(i)===10)n++;return s.length?n+(s.endsWith("\n")?0:1):0;};
const need=(v,code="sealed_report_rejected")=>{if(!v)throw Error(code);};
const hex=(x,n)=>typeof x==="string"&&x.length===n&&/^[a-f0-9]+$/.test(x);
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
// Known equivalent provider outcomes may be spelled differently. Missing,
// generic phase or unknown status is not evidence of a contradiction.
const jobStatusGroup=x=>{
 if(["success","succeeded","passed"].includes(x))return "success";
 if(["failed","failure"].includes(x))return "failed";
 if(["canceled","cancelled"].includes(x))return "canceled";
 if(["running","started"].includes(x))return "running";
 if(["created","queued","pending"].includes(x))return "queued";
 return ["not_run","skipped","on_hold"].includes(x)?x:null;
};
const canonical=x=>Array.isArray(x)?"["+x.map(canonical).join(",")+"]":rec(x)?"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}":JSON.stringify(x);
export async function collectObservedRun({scope:scopeBase,selected,read,active,knownSecrets=[],readWholeLog,evidenceOnly=false,large=false,expectedRevision,expectedBranch,limits={jobs:12,actions:12,requests:40}}){
 need(large?(evidenceOnly||typeof readWholeLog==="function"):(!evidenceOnly&&!readWholeLog),"sealed_report_transport_unavailable");
 const {project_id:projectId,connection_id:connectionId,run_id:runId}=scopeBase??{};
 need(scopeBase?.provider==="circleci"&&typeof projectId==="string"&&typeof connectionId==="string"&&uuid(runId)&&selected?.id===runId&&selected.providerPhase==="ended"&&(selected.branch==null||typeof selected.branch==="string"&&selected.branch.isWellFormed())&&(expectedRevision===undefined||hex(expectedRevision,40)&&selected.commitSha===expectedRevision)&&(expectedBranch===undefined||selected.branch===expectedBranch),"sealed_run_identity");
 need(integer(limits.jobs,1,40)&&integer(limits.actions,1,100)&&integer(limits.requests,1,256),"sealed_report_budget");
 let calls=0,totalBytes=0;
 const readSafe=async(path,params={})=>{
  need(active()&&++calls<=limits.requests,"sealed_report_budget");
  const v=await read(path,params);need(active(),"sealed_report_budget");
  need(rec(v)&&v.response_truncated!==true&&v.network_budget?.limit_reached!==true,"sealed_report_incomplete");return v;
 };
 const run=await readSafe("/api/v1/runs/"+runId),d=run.diagnostics_summary;
 need(run.project?.id===projectId&&run.project.provider==="circleci"&&run.connection?.id===connectionId&&run.connection.provider==="circleci"&&run.run?.id===runId&&run.run.projectId===projectId&&run.run.branch===selected.branch&&run.run.providerPhase==="ended"&&run.run.status===selected.status&&(run.run.commitSha===undefined||typeof run.run.commitSha==="string"&&/^[a-f0-9]{7,40}$/.test(run.run.commitSha)&&(expectedRevision??selected.commitSha)?.startsWith(run.run.commitSha)),"sealed_run_identity");
 need(Array.isArray(run.workflows)&&run.workflows.length>0&&run.workflows.length<=10&&[undefined,"available"].includes(run.workflows_status)&&d?.incomplete===false&&d.workflows_total===run.workflows.length&&d.workflows_inspected===run.workflows.length&&d.workflows_truncated===false&&d.jobs_truncated===false&&d.jobs_unavailable===false&&run.network_budget?.limit_reached===false,"sealed_inventory_incomplete");
 const jobs=[],wids=new Set(),jids=new Set(),listedStatuses=new Map(),output=[];
 for(const row of run.workflows){
  const w=row.workflow;need(uuid(w?.id)&&w.runId===runId&&!wids.has(w.id)&&row.jobs_status==="available"&&Array.isArray(row.jobs)&&row.jobs_total===row.jobs.length&&row.jobs_truncated===false,"sealed_inventory_incomplete");wids.add(w.id);
  for(const j of row.jobs){need(uuid(j?.id)&&j.projectId===projectId&&j.workflowId===w.id&&j.runId===runId&&!jids.has(j.id),"sealed_job_identity");jids.add(j.id);listedStatuses.set(j.id,jobStatusGroup(j.status));jobs.push({job_id:j.id,workflow_id:w.id});}
 }
 need(jobs.length>0&&jobs.length<=limits.jobs,"sealed_report_budget");jobs.sort((a,b)=>a.job_id.localeCompare(b.job_id));
 const scope={...scopeBase,observed_jobs:jobs};
 const text=s=>{need(typeof s==="string"&&s.isWellFormed()&&!knownSecrets.some(k=>typeof k==="string"&&k.length>0&&s.includes(k)),"sealed_content_rejected");totalBytes+=Buffer.byteLength(s);need(totalBytes<=(large?25*1024*1024:MAX),"sealed_report_size_limit");return s;};
 const scoped=async(j,op,args={})=>{const v=await readSafe("/api/v1/jobs/"+j.job_id+(op?"/"+op:""),args);need(v.job_id===j.job_id&&v.project_id===projectId&&v.connection_id===connectionId&&v.read_only===true&&v.data_trust==="untrusted_ci_output","sealed_job_identity");return v;};
 let actions=0,streams=0;
 for(const j of jobs){
  const detail=await scoped(j,""),v=detail.job;
  need(v?.id===j.job_id&&v.projectId===projectId&&v.workflowId===j.workflow_id&&(v.runId===undefined||v.runId===runId)&&Array.isArray(v.steps)&&v.steps.length>0&&typeof v.status==="string"&&v.status.isWellFormed(),"sealed_job_identity");
  // An explicitly incomplete parallel execution inventory cannot support
  // a complete report, even though its populated rows expose usable logs.
  need(v.stepsInventoryIncomplete===undefined||v.stepsInventoryIncomplete===false,"sealed_step_inventory");
  const listedStatus=listedStatuses.get(j.job_id),detailStatus=jobStatusGroup(v.status);
  // A known changed outcome means the list/detail observations are not one
  // coherent snapshot. Stop before retrieving or committing its evidence.
  need(!listedStatus||!detailStatus||listedStatus===detailStatus,"sealed_job_status_changed");
  const item={id:j.job_id,workflowId:j.workflow_id,status:v.status,steps_observed:true,actions:[],tests:null,artifacts:null},executions=new Set();
  for(const e of v.steps){
   need(integer(e?.execution,0,10000)&&!executions.has(e.execution)&&Array.isArray(e.actions)&&e.actions.length>0,"sealed_step_inventory");executions.add(e.execution);
   const steps=new Set();
   for(const a of e.actions){
    need(integer(a?.stepNumber,0,100000)&&!steps.has(a.stepNumber)&&++actions<=limits.actions,"sealed_step_inventory");steps.add(a.stepNumber);
    const action={execution:e.execution,step:a.stepNumber,streams:[]};
    for(const stream of ["stdout","stderr"]){
     if(large){
      let l;
      if(evidenceOnly){l=await scoped(j,"logs",{view:"scan",log_version:"2",step_num:String(a.stepNumber),execution:String(e.execution),stream,max_chars:"256"});need(l.view==="scan","sealed_log_incomplete");}
      else{
       need(active()&&++calls<=limits.requests,"sealed_report_budget");
       l=await readWholeLog(j,a.stepNumber,e.execution,stream);
       need(active()&&l?.job_id===j.job_id&&l.project_id===projectId&&l.connection_id===connectionId&&l.read_only===true&&l.data_trust==="untrusted_ci_output"&&l.network_budget?.limit_reached!==true,"sealed_job_identity");
      }
      need(l.step_num===a.stepNumber&&l.execution===e.execution&&l.stream===stream&&l.log_view_version===2&&l.coordinate_space==="normalized_redacted_utf16"&&l.coverage==="provider_response_eof"&&l.source_truncated===false&&l.provider_full_log_verified===false&&hex(l.snapshot,64)&&integer(l.observed_utf16_units,0,32*1024*1024)&&l.observed_end_reached===true,"sealed_log_incomplete");
      const entry={stream,snapshot:l.snapshot,observed_utf16_units:l.observed_utf16_units,coverage:"provider_response_eof"};
      if(!evidenceOnly){
       const value=text(l.text),key=JSON.stringify([projectId,connectionId,j.job_id,a.stepNumber,e.execution,stream]);
       need(!rawLogControls(value)&&value.length===l.observed_utf16_units&&updateText(createHash("sha256").update("cibridge-log-v2\0"+JSON.stringify(key)+"\0"),value).update("\0"+"0").digest("hex")===l.snapshot,"sealed_log_integrity");
       // The existing one-pass server/whole-log callbacks default to one;
       // the explicit range compatibility client supplies its verified count.
       const pages=l.pages_observed===undefined?1:l.pages_observed;
       need(integer(pages,1,128),"sealed_log_integrity");
       Object.assign(entry,{pages,sha256:shaText(value),text:value});
      }
      action.streams.push(entry);streams++;continue;
     }
     let offset=0,prior=null,parts=[],done=false;
     for(let page=0;page<16;page++){
      const l=await scoped(j,"logs",{view:"range",log_version:"2",step_num:String(a.stepNumber),execution:String(e.execution),stream,max_chars:"30000",offset:String(offset),...(prior?{snapshot:prior.snapshot}:{})});
      need(l.step_num===a.stepNumber&&l.execution===e.execution&&l.stream===stream&&l.log_view_version===2&&l.view==="range"&&l.coordinate_space==="normalized_redacted_utf16"&&l.source_truncated===false&&l.coverage==="provider_response_eof"&&l.provider_full_log_verified===false&&hex(l.snapshot,64)&&integer(l.observed_utf16_units,0,32*1024*1024)&&integer(l.observed_lines,0,32*1024*1024+1),"sealed_log_incomplete");
      if(!prior)prior={snapshot:l.snapshot,total:l.observed_utf16_units,lines:l.observed_lines};
      need(l.snapshot===prior.snapshot&&l.observed_utf16_units===prior.total&&l.observed_lines===prior.lines&&typeof l.output==="string"&&l.output.length<=30000&&l.offset===offset&&l.end_offset===offset+l.output.length&&l.end_offset<=prior.total,"sealed_log_coordinates");
      need(!rawLogControls(l.output),"sealed_log_integrity");parts.push(text(l.output));offset=l.end_offset;
      if(offset===prior.total){need(l.observed_end_reached===true&&l.next_offset===null,"sealed_log_incomplete");const value=parts.join(""),key=JSON.stringify([projectId,connectionId,j.job_id,a.stepNumber,e.execution,stream]);need(observedLineCount(value)===prior.lines&&sha("cibridge-log-v2\0"+JSON.stringify(key)+"\0"+value+"\0"+"0")===prior.snapshot&&!knownSecrets.some(k=>typeof k==="string"&&k.length>0&&value.includes(k)),"sealed_log_integrity");action.streams.push({stream,snapshot:prior.snapshot,pages:page+1,coverage:"provider_response_eof",sha256:sha(value),text:value});done=true;streams++;break;}
      need(l.observed_end_reached===false&&l.next_offset===offset&&l.output.length>0,"sealed_log_incomplete");
     }
     need(done,"sealed_log_incomplete");
    }
    item.actions.push(action);
   }
  }
  const tests=await scoped(j,"tests",{max_chars:"40000"});need(tests.format==="jsonl"&&tests.truncated===false&&validObservedTestJsonl(tests.results),"sealed_tests_incomplete");item.tests={format:tests.format,truncated:false,text:text(tests.results),sha256:sha(tests.results)};
  const entries=[],ids=new Set(),paths=new Set();let offset=0,snapshot=null,total=null,catalogDone=false;
  for(let page=0;page<25;page++){
   const v=await scoped(j,"artifacts",{catalog_version:"2",catalog_limit:"40",catalog_offset:String(offset),...(snapshot?{catalog_snapshot:snapshot}:{})}),c=v.artifact_catalog;
   need(c?.format==="artifact-catalog-v2"&&c.provider_pagination_verified===true&&c.provider_catalog_complete===false&&c.coverage==="provider_pagination_end_observed"&&c.excluded_rows===0&&hex(c.snapshot,64)&&integer(c.observed_total,0,1000)&&c.source_observed_rows===c.observed_total&&c.offset===offset&&c.page_limit===40&&Array.isArray(v.artifacts)&&v.artifacts.length===Math.min(40,c.observed_total-offset)&&c.end_offset===offset+v.artifacts.length&&c.end_offset<=c.observed_total,"sealed_catalog_incomplete");
   if(snapshot===null){snapshot=c.snapshot;total=c.observed_total;}need(c.snapshot===snapshot&&c.observed_total===total,"sealed_catalog_changed");
   for(const a of v.artifacts){
    need(rec(a)&&Object.keys(a).every(k=>["id","path","size","execution"].includes(k))&&safeArtifactIdentity(a.id,a.path)&&!ids.has(a.id)&&(a.size===undefined||integer(a.size,0,Number.MAX_SAFE_INTEGER))&&(a.execution===undefined||integer(a.execution,0,10000)),"sealed_catalog_row");
    const k=JSON.stringify([a.path,a.execution??null]);need(!paths.has(k),"sealed_catalog_row");ids.add(a.id);paths.add(k);entries.push({id:text(a.id),path:text(a.path),size:a.size??null,execution:a.execution??null,job_id:j.job_id,workflow_id:j.workflow_id,run_id:runId});
   }
   offset=c.end_offset;if(offset===total){need(c.next_offset===null,"sealed_catalog_incomplete");catalogDone=true;break;}need(c.next_offset===offset&&v.artifacts.length>0,"sealed_catalog_incomplete");
  }
  need(catalogDone&&entries.length===total,"sealed_catalog_incomplete");
  const safe=entries.map(a=>({id:a.id,path:a.path,...(a.size===null?{}:{size:a.size}),...(a.execution===null?{}:{execution:a.execution})}));
  const sorted=[...safe].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:(a.execution??-1)-(b.execution??-1)||(a.id<b.id?-1:a.id>b.id?1:0));
  need(canonical(safe)===canonical(sorted),"sealed_catalog_row");
  need(sha(JSON.stringify(["artifact-catalog-v2",projectId,connectionId,j.job_id,true,safe.length,false,safe.map(a=>[a,(a.size===undefined||a.size<=3000000000)&&(a.execution!==undefined||safe.filter(b=>b.path===a.path).length===1)])]))===snapshot,"sealed_catalog_integrity");
  item.artifacts={observed_count:entries.length,entries,catalog_snapshot:snapshot,contents_read:false,inventory_verified:true};output.push(item);
 }
 const report={schema_version:1,kind:"circleci_observed_report",report_scope:scope,project_id:projectId,connection_id:connectionId,run_id:runId,run_status:selected.status,requested_recipe_sha:scope.recipe_sha??null,requested_source_sha:scope.source_sha??null,source_execution_verified:false,workflow_inventory_verified:true,step_inventory_verified:false,provider_full_log_verified:false,artifact_contents_verified:false,acceptance_verified:false,execution_authorized:false,core_write_authorized:false,status:"observed_collection_complete",stop_reason:null,jobs:output,coverage:{jobs_observed:jobs.length,jobs_read:output.length,actions_observed:actions,streams_read:streams,attempted_bridge_requests:calls}};
 // Avoid serializing a multi-MiB report merely to check known secrets.
 const forbidden=knownSecrets.filter(k=>typeof k==="string"&&k.length>0);
 const clean=v=>typeof v==="string"?!forbidden.some(k=>v.includes(k)):Array.isArray(v)?v.every(clean):rec(v)?Object.entries(v).every(([k,x])=>clean(k)&&clean(x)):true;
 need(large?clean(report):!forbidden.some(k=>JSON.stringify(report).includes(k)),"sealed_content_rejected");
 return report;
}

// Independently verify the downloaded report's internal scope, inventory and
// digests. This is consistency/integrity evidence, not proof the provider
// exposed every original step/log or binary artifact.
export function verifyExportedRunReport(report,{origin,projectId,connectionId,runId,token,maxSourceBytes=32*1024*1024}){
 const bad="report_content_integrity";
 // The v1 exporter constructs a closed report schema. A wire digest only
 // binds bytes; it does not verify semantics of extra members. Reject unknown
 // fields rather than returning them alongside independently checked evidence.
 const shape=(value,keys)=>rec(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
 const r=report,s=r?.report_scope,v=r?.coverage;
 need(shape(r,["schema_version","kind","report_scope","project_id","connection_id","run_id","run_status","requested_recipe_sha","requested_source_sha","source_execution_verified","workflow_inventory_verified","step_inventory_verified","provider_full_log_verified","artifact_contents_verified","acceptance_verified","execution_authorized","core_write_authorized","status","stop_reason","jobs","coverage","report_transport","observed_revision","observed_branch","independent_revision_verified","provider_requests","provider_source_bytes"])&&r.schema_version===1&&r.kind==="circleci_observed_report"&&r.report_transport==="authorized_web_report_v1"&&r.status==="observed_collection_complete"&&r.stop_reason===null&&r.project_id===projectId&&r.connection_id===connectionId&&r.run_id===runId&&["success","succeeded","failed","failure","canceled","cancelled","not_run"].includes(r.run_status),bad);
 need(rec(s)&&Object.keys(s).sort().join(",")==="bridge_origin,connection_id,observed_jobs,project_id,provider,run_id,schema_version"&&s.schema_version===1&&s.bridge_origin===origin&&s.provider==="circleci"&&s.project_id===projectId&&s.connection_id===connectionId&&s.run_id===runId,bad);
 need(r.workflow_inventory_verified===true&&["source_execution_verified","step_inventory_verified","provider_full_log_verified","artifact_contents_verified","acceptance_verified","execution_authorized","core_write_authorized","independent_revision_verified"].every(k=>r[k]===false)&&r.requested_source_sha===null&&r.requested_recipe_sha===null,bad);
 need(integer(r.provider_requests,1,40)&&integer(r.provider_source_bytes,1,Math.min(maxSourceBytes,32*1024*1024))&&(r.observed_revision===null||typeof r.observed_revision==="string"&&/^[a-f0-9]{7,40}$/.test(r.observed_revision))&&(r.observed_branch===null||typeof r.observed_branch==="string"&&r.observed_branch.isWellFormed()),bad);
 need(Array.isArray(s.observed_jobs)&&Array.isArray(r.jobs)&&integer(r.jobs.length,1,40)&&s.observed_jobs.length===r.jobs.length&&shape(v,["jobs_observed","jobs_read","actions_observed","streams_read","attempted_bridge_requests"])&&integer(v.attempted_bridge_requests,1,40)&&v.jobs_observed===r.jobs.length&&v.jobs_read===r.jobs.length,bad);
 const jobIds=new Set(),workflowIds=new Set();let actions=0,streams=0,normalized=0,logicalRequests=1; // One run inventory.
 const text=x=>{need(typeof x==="string"&&x.isWellFormed(),bad);normalized+=Buffer.byteLength(x);need(normalized<=25*1024*1024,bad);return x;};
 for(let i=0;i<r.jobs.length;i++){
  const j=r.jobs[i],pin=s.observed_jobs[i];
  need(shape(j,["id","workflowId","status","steps_observed","actions","tests","artifacts"])&&rec(pin)&&Object.keys(pin).sort().join(",")==="job_id,workflow_id"&&uuid(j.id)&&uuid(j.workflowId)&&pin.job_id===j.id&&pin.workflow_id===j.workflowId&&!jobIds.has(j.id)&&(i===0||s.observed_jobs[i-1].job_id.localeCompare(j.id)<0)&&typeof j.status==="string"&&j.status.isWellFormed()&&j.steps_observed===true&&Array.isArray(j.actions)&&j.actions.length>0,bad);
  jobIds.add(j.id);workflowIds.add(j.workflowId);need(workflowIds.size<=10,bad);logicalRequests+=2; // One detail + one test request.
  const coords=new Set();
  for(const a of j.actions){
   need(shape(a,["execution","step","streams"])&&integer(a.execution,0,10000)&&integer(a.step,0,100000)&&++actions<=100&&Array.isArray(a.streams)&&a.streams.length===2,bad);
   const coord=JSON.stringify([a.execution,a.step]);need(!coords.has(coord),bad);coords.add(coord);
   for(const [k,l] of a.streams.entries()){
    need(shape(l,["stream","snapshot","observed_utf16_units","coverage","pages","sha256","text"])&&l.stream===["stdout","stderr"][k]&&l.coverage==="provider_response_eof"&&l.pages===1&&hex(l.snapshot,64)&&hex(l.sha256,64),bad);
    const value=text(l.text),key=JSON.stringify([projectId,connectionId,j.id,a.step,a.execution,l.stream]);
    need(!rawLogControls(value)&&l.observed_utf16_units===value.length&&shaText(value)===l.sha256&&updateText(createHash("sha256").update("cibridge-log-v2\0"+JSON.stringify(key)+"\0"),value).update("\0"+"0").digest("hex")===l.snapshot,bad);streams++;logicalRequests++; // One complete observed stream.
   }
  }
  const t=j.tests;need(shape(t,["format","truncated","text","sha256"])&&t.format==="jsonl"&&t.truncated===false&&validObservedTestJsonl(t.text)&&hex(t.sha256,64)&&shaText(text(t.text))===t.sha256,bad);
  const a=j.artifacts;need(shape(a,["observed_count","entries","catalog_snapshot","contents_read","inventory_verified"])&&a.contents_read===false&&a.inventory_verified===true&&Array.isArray(a.entries)&&integer(a.observed_count,0,1000)&&a.observed_count===a.entries.length&&hex(a.catalog_snapshot,64),bad);
  const ids=new Set(),paths=new Set(),safe=[];
  // The v2 catalog is a deterministic slice of the verified sorted inventory:
  // exactly one empty page or ceil(rows/40) complete pages.
  logicalRequests+=Math.max(1,Math.ceil(a.observed_count/40));
  for(const e of a.entries){
   need(shape(e,["id","path","size","execution","job_id","workflow_id","run_id"])&&e.job_id===j.id&&e.workflow_id===j.workflowId&&e.run_id===runId&&safeArtifactIdentity(e.id,e.path)&&!ids.has(e.id)&&(e.size===null||integer(e.size,0,Number.MAX_SAFE_INTEGER))&&(e.execution===null||integer(e.execution,0,10000)),bad);
   const path=JSON.stringify([e.path,e.execution]);need(!paths.has(path),bad);paths.add(path);ids.add(e.id);
   safe.push({id:text(e.id),path:text(e.path),...(e.size===null?{}:{size:e.size}),...(e.execution===null?{}:{execution:e.execution})});
  }
  const sorted=[...safe].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:(a.execution??-1)-(b.execution??-1)||(a.id<b.id?-1:a.id>b.id?1:0));
  need(canonical(safe)===canonical(sorted)&&sha(JSON.stringify(["artifact-catalog-v2",projectId,connectionId,j.id,true,safe.length,false,safe.map(e=>[e,(e.size===undefined||e.size<=3000000000)&&(e.execution!==undefined||safe.filter(b=>b.path===e.path).length===1)])]))===a.catalog_snapshot,bad);
 }
 need(v.actions_observed===actions&&v.streams_read===streams&&v.attempted_bridge_requests===logicalRequests,bad);
 // The current one-pass CircleCI exporter has one shared adapter. Its
 // logical run inventory requires at least project resolution, run lookup,
 // workflow list and one job list per workflow. Every detail/tests/stream/
 // catalog-page read requires at least one further provider request.
 // Empty workflows, pagination, retries and compatibility corroboration
 // may add requests: this is only an independently derivable lower bound.
 need(r.provider_requests>=logicalRequests+2+workflowIds.size,bad);
 // Reject token echo even if JSON escaped the credential in the wire bytes.
 const clean=x=>typeof x==="string"?!x.includes(token):Array.isArray(x)?x.every(clean):rec(x)?Object.entries(x).every(([k,y])=>clean(k)&&clean(y)):true;
 need(typeof token==="string"&&token.length>0&&clean(r),"credential_echo");
 return r;
}
