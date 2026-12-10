// Optional owner-authorized private relay transport. No credentials in envelopes.
// A recipient key is NOT a CI/Cloudflare/GitHub access credential.
import {createHash} from "node:crypto";
import {Buffer} from "node:buffer";
import {deriveSealedEvidence} from "./sealed-report-evidence.mjs";
const MAX=384*1024,MAX_ENVELOPE=540*1024;
const sha=x=>createHash("sha256").update(x).digest("hex");
const updateText=(h,s)=>{for(let i=0;i<s.length;){let end=Math.min(i+32768,s.length);if(end<s.length&&s.charCodeAt(end)>=0xdc00&&s.charCodeAt(end)<=0xdfff)end--;h.update(s.slice(i,end));i=end;}return h;};
const shaText=s=>updateText(createHash("sha256"),s).digest("hex");
const enc=x=>Buffer.from(x,"utf8");
const rec=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,keys)=>rec(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const need=(v,code="sealed_report_rejected")=>{if(!v)throw Error(code);};
const hex=(x,n)=>typeof x==="string"&&x.length===n&&/^[a-f0-9]+$/.test(x);
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const canonical=x=>Array.isArray(x)?"["+x.map(canonical).join(",")+"]":rec(x)?"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}":JSON.stringify(x);
function b64(x,max){
 need(typeof x==="string"&&x.length<=4*Math.ceil(max/3)&&/^[A-Za-z0-9+/]+={0,2}$/.test(x));
 const b=Buffer.from(x,"base64");need(b.length>0&&b.length<=max&&b.toString("base64")===x);return b;
}
const fields=["schema_version","request_id","route_id","run_id","product_id","recipe_sha","source_sha","destination_repository","destination_branch","bridge_origin","expires_at","recipient_spki","recipient_sha256"];
// Session grants are separate host settings, not inbox permissions. The policy
// digest prevents a policy change from silently expanding a recipient's scope.
// Only exact already-authorized immutable recipe pins are selectable.
const sessionFields=["schema_version","kind","session_id","not_before","expires_at","policy_sha256","bindings","recipient_spki","recipient_sha256","bridge_origin","destination_repository","destination_branch"];
const sessionBindingFields=["route_id","recipe_sha"];
const canonicalTime=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString()===x;
const validId=x=>typeof x==="string"&&/^[a-z0-9][a-z0-9-]{1,79}$/.test(x);
export const sealedPolicyDigest=policy=>sha(canonical(policy));
function parseSealedSession(g){
 need(exact(g,sessionFields)&&g.schema_version===3&&g.kind==="owner_recipe_session"&&validId(g.session_id)&&g.session_id.length>=8&&canonicalTime(g.not_before)&&canonicalTime(g.expires_at)&&hex(g.policy_sha256,64)&&hex(g.recipient_sha256,64),"sealed_session_rejected");
 const start=Date.parse(g.not_before),end=Date.parse(g.expires_at);
 need(end>start&&end-start<=60*60*1000&&Array.isArray(g.bindings)&&g.bindings.length>0&&g.bindings.length<=16,"sealed_session_rejected");
 const seen=new Set();
 for(const b of g.bindings){
  need(exact(b,sessionBindingFields)&&validId(b.route_id)&&hex(b.recipe_sha,40)&&!seen.has(b.route_id+":"+b.recipe_sha),"sealed_session_rejected");seen.add(b.route_id+":"+b.recipe_sha);
 }
 need(typeof g.destination_repository==="string"&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(g.destination_repository)&&g.destination_repository.split("/").every(x=>![".",".."].includes(x))&&typeof g.destination_branch==="string"&&g.destination_branch.length<=255&&g.destination_branch.split("/").every(x=>/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(x)&&!x.includes("..")&&!x.endsWith(".lock")),"sealed_session_rejected");
 const u=new URL(g.bridge_origin);need(u.protocol==="https:"&&u.origin===g.bridge_origin&&!u.username&&!u.password,"sealed_session_rejected");
 need(sha(b64(g.recipient_spki,1024))===g.recipient_sha256,"sealed_recipient_rejected");return g;
}
export function sessionReportRequestId(sessionId,routeId,recipeSha,runId){
 need(validId(sessionId)&&sessionId.length>=8&&validId(routeId)&&hex(recipeSha,40)&&uuid(runId),"sealed_session_scope_rejected");
 return "sealed-"+sha(canonical([sessionId,routeId,recipeSha,runId])).slice(0,48);
}
export function validateSealedSessionPolicy(g,policy){
 if(g?.schema_version!==3)return;
 need(sealedPolicyDigest(policy)===g.policy_sha256,"sealed_session_scope_rejected");
 for(const b of g.bindings){
  const route=policy.routes.find(r=>r.id===b.route_id),pin=route?.recipe_bindings?.filter(p=>p.recipe_sha===b.recipe_sha);
  const dest=route?.destination_id===undefined?policy.destination:policy.report_destinations?.find(d=>d.id===route.destination_id);
  need(route?.mode==="strict"&&route.branch_prefixes.length===0&&route.branches?.length===1&&pin?.length===1&&dest?.repository===g.destination_repository&&dest.branch===g.destination_branch,"sealed_session_scope_rejected");
 }
}
export function selectSealedGrant(g,ctx,policy,now){
 const q=ctx.request;
 // No matching explicit session opt-in: leave legacy compact and one-shot
 // paths unchanged. Explicit opt-in MUST NOT silently become a compact read.
 if(q.sealed_session_id===undefined)return g?.schema_version===3?null:admitSealedGrant(g,ctx);
 need(g?.schema_version===3&&g.session_id===q.sealed_session_id&&Number.isFinite(now)&&now>=Date.parse(g.not_before)&&now<Date.parse(g.expires_at)&&Date.parse(q.expires_at)<=Date.parse(g.expires_at)&&sealedPolicyDigest(policy)===g.policy_sha256,"sealed_session_scope_rejected");
 validateSealedSessionPolicy(g,policy);
 need(g.bindings.some(b=>b.route_id===q.route_id&&b.recipe_sha===q.recipe_sha)&&ctx.destination.repository===g.destination_repository&&ctx.destination.branch===g.destination_branch&&q.request_id===sessionReportRequestId(g.session_id,q.route_id,q.recipe_sha,q.run_id)&&q.expires_at===new Date(Math.min(Date.parse(g.expires_at),Date.parse(q.not_before)+86400000)).toISOString(),"sealed_session_scope_rejected");
 // All other immutable product/source/target/route/destination checks are
 // exactly the existing per-request v2 admission, not a new authorization path.
 const exactGrant={schema_version:2,request_id:q.request_id,route_id:q.route_id,run_id:q.run_id,product_id:q.product_id,recipe_sha:q.recipe_sha,source_sha:q.source_sha,destination_repository:ctx.destination.repository,destination_branch:ctx.destination.branch,bridge_origin:g.bridge_origin,expires_at:q.expires_at,recipient_spki:g.recipient_spki,recipient_sha256:g.recipient_sha256};
 return admitSealedGrant(parseSealedGrant(JSON.stringify(exactGrant)),ctx);
}
// Only trusted host settings can authorize this mode. Inbox cannot choose a recipient.
export function parseSealedGrant(raw){
 if(raw===undefined)return null;
 need(typeof raw==="string"&&enc(raw).length<=8192);
 const g=JSON.parse(raw);
 if(g?.schema_version===3)return parseSealedSession(g);
 need(exact(g,fields)&&[1,2].includes(g.schema_version)&&uuid(g.run_id)&&hex(g.recipe_sha,40)&&hex(g.source_sha,40)&&hex(g.recipient_sha256,64));
 for(const k of ["request_id","route_id","product_id"])need(typeof g[k]==="string"&&/^[a-z0-9][a-z0-9-]{1,79}$/.test(g[k]));
 need(typeof g.destination_repository==="string"&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(g.destination_repository)&&g.destination_repository.split("/").every(x=>![".",".."].includes(x)));
 need(typeof g.destination_branch==="string"&&g.destination_branch.length<=255&&g.destination_branch.split("/").every(x=>/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(x)&&!x.includes("..")&&!x.endsWith(".lock")));
 const u=new URL(g.bridge_origin);need(u.protocol==="https:"&&u.origin===g.bridge_origin&&!u.username&&!u.password);
 const end=Date.parse(g.expires_at);need(Number.isFinite(end)&&new Date(end).toISOString()===g.expires_at);
 need(sha(b64(g.recipient_spki,1024))===g.recipient_sha256,"sealed_recipient_rejected");
 return g;
}
export function admitSealedGrant(g,ctx){
 if(!g||g.request_id!==ctx.request.request_id)return null;
 const q=ctx.request,r=ctx.route,d=ctx.destination;
 need(r.mode==="strict"&&Array.isArray(r.recipe_bindings)&&r.branch_prefixes.length===0&&r.branches?.length===1&&r.branches[0]===q.recipe_branch&&q.build_request_id===undefined&&q.run_id===g.run_id&&q.route_id===g.route_id&&q.product_id===g.product_id&&q.recipe_sha===g.recipe_sha&&q.source_sha===g.source_sha&&q.expires_at===g.expires_at&&d.repository===g.destination_repository&&d.branch===g.destination_branch,"sealed_grant_scope_rejected");
 const pins=r.recipe_bindings.filter(b=>b.recipe_sha===q.recipe_sha);
 need(pins.length===1&&pins[0].source_sha===q.source_sha&&pins[0].target===q.target&&pins[0].product?.id===q.product_id&&pins[0].product.repository===q.source_repository&&pins[0].product.source_ref===q.source_ref&&pins[0].product.source_path===q.source_path,"sealed_grant_scope_rejected");
 return g;
}
export const headerFor=(g,ctx)=>({schema_version:1,kind:"cibridge_sealed_report",algorithm:"RSA-OAEP-3072+AES-256-GCM",request_id:g.request_id,route_id:g.route_id,run_id:g.run_id,product_id:g.product_id,recipe_sha:g.recipe_sha,source_sha:g.source_sha,project_id:ctx.route.project_id,connection_id:ctx.route.connection_id,destination_repository:g.destination_repository,destination_branch:g.destination_branch,recipient_sha256:g.recipient_sha256,expires_at:g.expires_at});
export async function sealReport(g,ctx,payload){
 need(g.schema_version===1&&admitSealedGrant(g,ctx)===g);
 const h=headerFor(g,ctx),plain=enc(JSON.stringify(payload));
 need(plain.length>0&&plain.length<=MAX,"sealed_report_size_limit");
 const key=await crypto.subtle.importKey("spki",b64(g.recipient_spki,1024),{name:"RSA-OAEP",hash:"SHA-256"},false,["encrypt"]);
 need(key.algorithm.modulusLength===3072&&Buffer.from(key.algorithm.publicExponent).equals(Buffer.from([1,0,1])),"sealed_recipient_rejected");
 const aes=await crypto.subtle.generateKey({name:"AES-GCM",length:256},true,["encrypt"]);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const wrapped=Buffer.from(await crypto.subtle.encrypt({name:"RSA-OAEP"},key,await crypto.subtle.exportKey("raw",aes)));
 const cipher=Buffer.from(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc(canonical(h)),tagLength:128},aes,plain));
 const envelope={header:h,iv:Buffer.from(iv).toString("base64"),wrapped_key:wrapped.toString("base64"),ciphertext:cipher.toString("base64"),ciphertext_sha256:sha(cipher)};
 need(enc(JSON.stringify(envelope)).length<=MAX_ENVELOPE,"sealed_report_size_limit");return envelope;
}
export function checkSealedEnvelope(g,ctx,e){
 need(exact(e,["header","iv","wrapped_key","ciphertext","ciphertext_sha256"])&&canonical(e.header)===canonical(headerFor(g,ctx))&&b64(e.iv,12).length===12&&b64(e.wrapped_key,384).length===384&&hex(e.ciphertext_sha256,64)&&sha(b64(e.ciphertext,MAX+16))===e.ciphertext_sha256,"sealed_envelope_rejected");return true;
}
// All reads use the existing internal scoped read API; no caller-provided URLs.
// Failure/overflow prevents ANY encrypted report publication; no prefix masquerades as complete.
export async function collectSealedReport(g,ctx,selected,read,active,knownSecrets=[],{readWholeLog,evidenceOnly=false}={}){
 const large=g.schema_version===2;
 need(large?(evidenceOnly||typeof readWholeLog==="function"):(!evidenceOnly&&!readWholeLog),"sealed_report_transport_unavailable");
 const q=ctx.request,r=ctx.route,projectId=r.project_id,connectionId=r.connection_id,runId=q.run_id;
 need(admitSealedGrant(g,ctx)===g&&selected.id===runId&&selected.commitSha===q.recipe_sha&&selected.branch===q.recipe_branch&&selected.providerPhase==="ended","sealed_run_identity");
 let calls=0,totalBytes=0;
 const readSafe=async(path,params={})=>{
  need(active()&&++calls<=40,"sealed_report_budget");
  const v=await read(path,params);need(active(),"sealed_report_budget");
  need(rec(v)&&v.response_truncated!==true&&v.network_budget?.limit_reached!==true,"sealed_report_incomplete");return v;
 };
 const run=await readSafe("/api/v1/runs/"+runId),d=run.diagnostics_summary;
 need(run.project?.id===projectId&&run.project.provider==="circleci"&&run.connection?.id===connectionId&&run.connection.provider==="circleci"&&run.run?.id===runId&&run.run.projectId===projectId&&run.run.branch===q.recipe_branch&&run.run.providerPhase==="ended"&&run.run.status===selected.status&&(run.run.commitSha===undefined||typeof run.run.commitSha==="string"&&/^[a-f0-9]{7,40}$/.test(run.run.commitSha)&&q.recipe_sha.startsWith(run.run.commitSha)),"sealed_run_identity");
 need(Array.isArray(run.workflows)&&run.workflows.length>0&&run.workflows.length<=10&&[undefined,"available"].includes(run.workflows_status)&&d?.incomplete===false&&d.workflows_total===run.workflows.length&&d.workflows_inspected===run.workflows.length&&d.workflows_truncated===false&&d.jobs_truncated===false&&d.jobs_unavailable===false&&run.network_budget?.limit_reached===false,"sealed_inventory_incomplete");
 const jobs=[],wids=new Set(),jids=new Set(),output=[];
 for(const row of run.workflows){
  const w=row.workflow;need(uuid(w?.id)&&w.runId===runId&&!wids.has(w.id)&&row.jobs_status==="available"&&Array.isArray(row.jobs)&&row.jobs_total===row.jobs.length&&row.jobs_truncated===false,"sealed_inventory_incomplete");wids.add(w.id);
  for(const j of row.jobs){need(uuid(j?.id)&&j.projectId===projectId&&j.workflowId===w.id&&j.runId===runId&&!jids.has(j.id),"sealed_job_identity");jids.add(j.id);jobs.push({job_id:j.id,workflow_id:w.id});}
 }
 need(jobs.length>0&&jobs.length<=12,"sealed_report_budget");jobs.sort((a,b)=>a.job_id.localeCompare(b.job_id));
 const scope={schema_version:1,bridge_origin:g.bridge_origin,provider:"circleci",project_id:projectId,connection_id:connectionId,request_id:q.request_id,route_id:q.route_id,target:q.target,product_id:q.product_id,source_repository:q.source_repository,source_ref:q.source_ref,source_path:q.source_path??null,source_sha:q.source_sha,recipe_repository:r.recipe_repository,recipe_branch:q.recipe_branch,recipe_sha:q.recipe_sha,run_id:runId,observed_jobs:jobs};
 const text=s=>{need(typeof s==="string"&&s.isWellFormed()&&!knownSecrets.some(k=>typeof k==="string"&&k.length>0&&s.includes(k)),"sealed_content_rejected");totalBytes+=Buffer.byteLength(s);need(totalBytes<=(large?25*1024*1024:MAX),"sealed_report_size_limit");return s;};
 const scoped=async(j,op,args={})=>{const v=await readSafe("/api/v1/jobs/"+j.job_id+(op?"/"+op:""),args);need(v.job_id===j.job_id&&v.project_id===projectId&&v.connection_id===connectionId&&v.read_only===true&&v.data_trust==="untrusted_ci_output","sealed_job_identity");return v;};
 let actions=0,streams=0;
 for(const j of jobs){
  const detail=await scoped(j,""),v=detail.job;
  need(v?.id===j.job_id&&v.projectId===projectId&&v.workflowId===j.workflow_id&&(v.runId===undefined||v.runId===runId)&&Array.isArray(v.steps)&&v.steps.length>0&&typeof v.status==="string","sealed_job_identity");
  const item={id:j.job_id,workflowId:j.workflow_id,status:v.status,steps_observed:true,actions:[],tests:null,artifacts:null},executions=new Set();
  for(const e of v.steps){
   need(integer(e?.execution,0,10000)&&!executions.has(e.execution)&&Array.isArray(e.actions)&&e.actions.length>0,"sealed_step_inventory");executions.add(e.execution);
   const steps=new Set();
   for(const a of e.actions){
    need(integer(a?.stepNumber,0,100000)&&!steps.has(a.stepNumber)&&++actions<=12,"sealed_step_inventory");steps.add(a.stepNumber);
    const action={execution:e.execution,step:a.stepNumber,streams:[]};
    for(const stream of ["stdout","stderr"]){
     if(large){
      let l;
      if(evidenceOnly){l=await scoped(j,"logs",{view:"scan",log_version:"2",step_num:String(a.stepNumber),execution:String(e.execution),stream,max_chars:"256"});need(l.view==="scan","sealed_log_incomplete");}
      else{
       need(active()&&++calls<=40,"sealed_report_budget");
       l=await readWholeLog(j,a.stepNumber,e.execution,stream);
       need(active()&&l?.job_id===j.job_id&&l.project_id===projectId&&l.connection_id===connectionId&&l.read_only===true&&l.data_trust==="untrusted_ci_output"&&l.network_budget?.limit_reached!==true,"sealed_job_identity");
      }
      need(l.step_num===a.stepNumber&&l.execution===e.execution&&l.stream===stream&&l.log_view_version===2&&l.coordinate_space==="normalized_redacted_utf16"&&l.coverage==="provider_response_eof"&&l.source_truncated===false&&l.provider_full_log_verified===false&&hex(l.snapshot,64)&&integer(l.observed_utf16_units,0,32*1024*1024)&&l.observed_end_reached===true,"sealed_log_incomplete");
      const entry={stream,snapshot:l.snapshot,observed_utf16_units:l.observed_utf16_units,coverage:"provider_response_eof"};
      if(!evidenceOnly){
       const value=text(l.text),key=JSON.stringify([projectId,connectionId,j.job_id,a.stepNumber,e.execution,stream]);
       need(value.length===l.observed_utf16_units&&updateText(createHash("sha256").update("cibridge-log-v2\0"+JSON.stringify(key)+"\0"),value).update("\0"+"0").digest("hex")===l.snapshot,"sealed_log_integrity");
       Object.assign(entry,{pages:1,sha256:shaText(value),text:value});
      }
      action.streams.push(entry);streams++;continue;
     }
     let offset=0,prior=null,parts=[],done=false;
     for(let page=0;page<16;page++){
      const l=await scoped(j,"logs",{view:"range",log_version:"2",step_num:String(a.stepNumber),execution:String(e.execution),stream,max_chars:"30000",offset:String(offset),...(prior?{snapshot:prior.snapshot}:{})});
      need(l.step_num===a.stepNumber&&l.execution===e.execution&&l.stream===stream&&l.log_view_version===2&&l.view==="range"&&l.coordinate_space==="normalized_redacted_utf16"&&l.source_truncated===false&&l.coverage==="provider_response_eof"&&l.provider_full_log_verified===false&&hex(l.snapshot,64)&&integer(l.observed_utf16_units,0,32*1024*1024)&&integer(l.observed_lines,0,32*1024*1024+1),"sealed_log_incomplete");
      if(!prior)prior={snapshot:l.snapshot,total:l.observed_utf16_units,lines:l.observed_lines};
      need(l.snapshot===prior.snapshot&&l.observed_utf16_units===prior.total&&l.observed_lines===prior.lines&&typeof l.output==="string"&&l.output.length<=30000&&l.offset===offset&&l.end_offset===offset+l.output.length&&l.end_offset<=prior.total,"sealed_log_coordinates");
      parts.push(text(l.output));offset=l.end_offset;
      if(offset===prior.total){need(l.observed_end_reached===true&&l.next_offset===null,"sealed_log_incomplete");const value=parts.join(""),key=JSON.stringify([projectId,connectionId,j.job_id,a.stepNumber,e.execution,stream]);need(sha("cibridge-log-v2\0"+JSON.stringify(key)+"\0"+value+"\0"+"0")===prior.snapshot&&!knownSecrets.some(k=>typeof k==="string"&&k.length>0&&value.includes(k)),"sealed_log_integrity");action.streams.push({stream,snapshot:prior.snapshot,pages:page+1,coverage:"provider_response_eof",sha256:sha(value),text:value});done=true;streams++;break;}
      need(l.observed_end_reached===false&&l.next_offset===offset&&l.output.length>0,"sealed_log_incomplete");
     }
     need(done,"sealed_log_incomplete");
    }
    item.actions.push(action);
   }
  }
  const tests=await scoped(j,"tests",{max_chars:"40000"});need(tests.format==="jsonl"&&tests.truncated===false,"sealed_tests_incomplete");item.tests={format:tests.format,truncated:false,text:text(tests.results),sha256:sha(tests.results)};
  const entries=[],ids=new Set(),paths=new Set();let offset=0,snapshot=null,total=null,catalogDone=false;
  for(let page=0;page<25;page++){
   const v=await scoped(j,"artifacts",{catalog_version:"2",catalog_limit:"40",catalog_offset:String(offset),...(snapshot?{catalog_snapshot:snapshot}:{})}),c=v.artifact_catalog;
   need(c?.format==="artifact-catalog-v2"&&c.provider_pagination_verified===true&&c.provider_catalog_complete===false&&c.coverage==="provider_pagination_end_observed"&&c.excluded_rows===0&&hex(c.snapshot,64)&&integer(c.observed_total,0,1000)&&c.source_observed_rows===c.observed_total&&c.offset===offset&&c.page_limit===40&&Array.isArray(v.artifacts)&&v.artifacts.length<=40&&c.end_offset===offset+v.artifacts.length&&c.end_offset<=c.observed_total,"sealed_catalog_incomplete");
   if(snapshot===null){snapshot=c.snapshot;total=c.observed_total;}need(c.snapshot===snapshot&&c.observed_total===total,"sealed_catalog_changed");
   for(const a of v.artifacts){
    need(rec(a)&&Object.keys(a).every(k=>["id","path","size","execution"].includes(k))&&typeof a.id==="string"&&a.id.length>0&&a.id.length<=1024&&!ids.has(a.id)&&typeof a.path==="string"&&a.path.length>0&&a.path.length<=512&&!a.path.includes("\\")&&!a.path.includes("://")&&!/[\x00-\x1f\x7f]/.test(a.id+a.path)&&a.path.split("/").every(x=>x&&x!=="."&&x!=="..")&&(a.size===undefined||integer(a.size,0,Number.MAX_SAFE_INTEGER))&&(a.execution===undefined||integer(a.execution,0,10000)),"sealed_catalog_row");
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
 const report={schema_version:1,kind:"circleci_observed_report",report_scope:scope,project_id:projectId,connection_id:connectionId,run_id:runId,run_status:selected.status,requested_recipe_sha:q.recipe_sha,requested_source_sha:q.source_sha,source_execution_verified:false,workflow_inventory_verified:true,step_inventory_verified:false,provider_full_log_verified:false,artifact_contents_verified:false,acceptance_verified:false,execution_authorized:false,core_write_authorized:false,status:"observed_collection_complete",stop_reason:null,jobs:output,coverage:{jobs_observed:jobs.length,jobs_read:output.length,actions_observed:actions,streams_read:streams,attempted_bridge_requests:calls}};
 // Avoid serializing a multi-MiB report merely to check known secrets.
 const forbidden=knownSecrets.filter(k=>typeof k==="string"&&k.length>0);
 const clean=v=>typeof v==="string"?!forbidden.some(k=>v.includes(k)):Array.isArray(v)?v.every(clean):rec(v)?Object.entries(v).every(([k,x])=>clean(k)&&clean(x)):true;
 need(large?clean(report):!forbidden.some(k=>JSON.stringify(report).includes(k)),"sealed_content_rejected");
 if(evidenceOnly)return {evidence:deriveSealedEvidence(report),provider_revision_verified:q.recipe_sha};
 return {report,provider_revision_verified:q.recipe_sha};
}
