// Independent read-only audit of existing public workflow references.
// No Cloudflare credentials, deployments, dispatches or raw provider output.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {fileURLToPath,pathToFileURL} from "node:url";
import {client,probe} from "./legacy-update.mjs";
const origin="https://znect-ci-bridge.znect699.workers.dev";
export const receiptRequest="original-api-capability-after-cron-20261203";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const slugRE=/^(?:gh|github|circleci)\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const validSlug=v=>typeof v==="string"&&slugRE.test(v)&&!v.split("/").some(x=>x==="."||x==="..");
const normalize=v=>v.toLowerCase().replace(/^github\//,"gh/");
const need=(ok,code)=>{if(!ok)throw Error(code);};
// These two workflow references were already published in hosted-catalog-diagnostics.mjs.
// Never add private Build identifiers to this public file.
export const knownWorkflows=Object.freeze(["ed45228c-d553-4181-b812-164d73e691a0","2da59b0a-46b8-47e8-bbfe-5077f962f01e"]);
// Private historical identifiers are represented solely by SHA-256 fingerprints.
// Match immutable IDs/revisions, never branch labels, dates, or arbitrary new runs.
const digest=v=>createHash("sha256").update(String(v)).digest("hex");
export const historicalPins=Object.freeze([
 {label:"failed-preflight",run:"45c52598f8a0fdb933734f6d7894929cc80f81944b4593584b5ec19b3d578d79",recipe:"3244bf452bf056164d838d14a9aab344a65d43ca1a3fcdae222762dcdfac1a5b",workflow:"3e541ab6cfa4d8fe82162af47ee2be3ff7c534dbd9de224ce05b6437a53f449b",job:"effb08a61e012481b728523a00eb8b469a6565d848c2b19c3d702f2a7bd0251a",status:"failed"},
 {label:"failed-cache",recipe:"743461280ce4d8e4c3198bdeefd8c078967ab37f527ab61cc10a8a02192a4af4",workflow:"ede501258d01047c9189908f5af8eb6f0458eeabae1a6e8434d559441b5639a3",job:"ea30b3cfefbdaf56af773eac2a7e4325c2394955f1e154b35cd9be0df30ef61d",status:"failed"},
 {label:"successful-fixture",recipe:"e5cfcbbbb00fe8736e3792bd0806980cb517ddb957894d8c99814b0260253d54",workflow:"ec36fa78bba6464e2f37c5e62721cf87b092fcb6aadff9e08174c5752aa8a911",job:"e346fde4b93c0b4f328ee31d3fd6e920a2de9f77cd066ad9379b12653b72ef52",status:"success"}
]);
export async function resolvePinnedWorkflows({slug,get,pins=historicalPins}){
 need(validSlug(slug)&&Array.isArray(pins)&&pins.length>0&&pins.length<=3,"receipt_pin_scope");
 const hashes=/^[a-f0-9]{64}$/;
 need(pins.every(p=>hashes.test(p.recipe)&&hashes.test(p.workflow)&&hashes.test(p.job)&&(!p.run||hashes.test(p.run))&&["failed","success"].includes(p.status)),"receipt_pins_invalid");
 const candidates=new Map(pins.map(p=>[p,[]])),seen=new Set(),cursors=new Set();let cursor=null;
 for(let page=0;page<3;page++){
  const path="/api/v2/project/"+slug.split("/").map(encodeURIComponent).join("/")+"/pipeline"+(cursor===null?"":"?"+new URLSearchParams({"page-token":cursor}));
  const body=await get(path);
  need(Array.isArray(body?.items)&&body.items.length<=100,"receipt_pipeline_page_invalid");
  for(const x of body.items){
   need(uuid.test(x?.id||"")&&validSlug(x.project_slug)&&normalize(x.project_slug)===normalize(slug)&&!seen.has(x.id),"receipt_pipeline_identity");
   seen.add(x.id);
   for(const p of pins){
    const revision=x.vcs?.revision,matched=p.run?digest(x.id)===p.run:typeof revision==="string"&&/^[a-f0-9]{40}$/i.test(revision)&&digest(revision.toLowerCase())===p.recipe;
    if(matched){const a=candidates.get(p);need(a.length<3,"receipt_pipeline_ambiguous");a.push(x.id);}
   }
  }
  if(pins.every(p=>candidates.get(p).length>0))break;
  if(body.next_page_token===null)break;
  need(typeof body.next_page_token==="string"&&body.next_page_token.length>0&&body.next_page_token.length<=4096&&!cursors.has(body.next_page_token),"receipt_pipeline_cursor");cursor=body.next_page_token;cursors.add(cursor);
 }
 const matches=[],reports=[];
 for(const p of pins){
  const found=[];let code=null,cursorUnconfirmed=false;
  try{
   for(const runId of candidates.get(p)){
    let next=null;const workflows=new Set(),tokens=new Set();
    for(let page=0;page<3;page++){
     const body=await get("/api/v2/pipeline/"+runId+"/workflow"+(next===null?"":"?"+new URLSearchParams({"page-token":next})));
     need(Array.isArray(body?.items)&&body.items.length<=100,"receipt_workflow_page_invalid");
     for(const w of body.items){
      need(uuid.test(w?.id||"")&&w.pipeline_id===runId&&!workflows.has(w.id),"receipt_workflow_identity");
      workflows.add(w.id);
      if(digest(w.id)===p.workflow)found.push({id:w.id,runId,jobHash:p.job,status:p.status});
     }
     if(body.next_page_token===null)break;
     // A missing/empty cursor cannot prove enumeration completeness. An exact
     // fingerprint already observed can be independently re-read by UUID.
     if(body.next_page_token===undefined||body.next_page_token===""){
      cursorUnconfirmed=true;break;
     }
     need(typeof body.next_page_token==="string"&&body.next_page_token.length>0&&body.next_page_token.length<=4096&&!tokens.has(body.next_page_token)&&page<2,"receipt_workflow_cursor");next=body.next_page_token;tokens.add(next);
    }
   }
   need(found.length===1,"receipt_pin_not_unique");
   matches.push(found[0]);
  }catch(e){code=safeCode(e);}
  reports.push({label:p.label,candidates:candidates.get(p).length,matched:code===null,cursor_unconfirmed:cursorUnconfirmed,code});
 }
 return {matches,reports};
}
const outcome=v=>v==="succeeded"||v==="success"?"success":v==="failed"?"failed":"other";
const safeCode=e=>/^(?:receipt_[a-z0-9_]+|history_[a-z0-9_]+|bridge_http_[0-9]+|artifact_or_log_fixture_unavailable|run_fixture_missing|job_fixture_missing|historical_run_identity_failed|run_parity_failed|run_detail_mismatch|workflow_parity_failed|job_parity_failed|artifact_identity_failed|artifact_parity_failed|artifact_content_failed|log_parity_failed)$/.test(e?.message||"")?e.message:"receipt_read_failed";
export async function inspectExactReceipts({slug,projectId,get,checkRun,workflowIds=knownWorkflows,expected=new Map()}){
 need(validSlug(slug)&&uuid.test(projectId),"receipt_scope_invalid");
 need(Array.isArray(workflowIds)&&workflowIds.length>0&&workflowIds.length<=6&&new Set(workflowIds).size===workflowIds.length&&workflowIds.every(x=>uuid.test(x)),"receipt_pins_invalid");
 const rows=[],runs=new Map();
 for(const [index,id] of workflowIds.entries()){
  const row={reference:index+1,workflow:"other",run:"other",jobs:{success:0,failed:0,other:0},owned:false,bridge_parity:false,job_cursor_unconfirmed:false,code:null};
  try{
   const w=await get("/api/v2/workflow/"+id);
   need(w?.id===id&&uuid.test(w.pipeline_id||"")&&validSlug(w.project_slug)&&normalize(w.project_slug)===normalize(slug),"receipt_workflow_identity");
   const pin=expected.get(id);if(pin)need(w.pipeline_id===pin.runId,"receipt_pinned_run_identity");
   row.workflow=outcome(w.status);
   const p=await get("/api/v2/pipeline/"+w.pipeline_id);
   need(p?.id===w.pipeline_id&&validSlug(p.project_slug)&&normalize(p.project_slug)===normalize(slug),"receipt_pipeline_identity");
   const v=(await get("/api/v3/runs/"+w.pipeline_id,true))?.data;
   need(v?.id===w.pipeline_id&&v.references?.project?.id===projectId,"receipt_run_identity");
   row.owned=true;
   row.run=v.attributes?.phase==="ended"?outcome(v.attributes?.current_outcome):"other";
   let cursor=null;const jobs=new Map(),cursors=new Set();
   for(let page=0;page<4;page++){
    const q=cursor===null?"":"?"+new URLSearchParams({"page-token":cursor});
    const body=await get("/api/v2/workflow/"+id+"/job"+q);
    need(Array.isArray(body?.items)&&body.items.length<=100,"receipt_jobs_invalid");
    for(const j of body.items){
     need(uuid.test(j?.id||"")&&!jobs.has(j.id)&&validSlug(j.project_slug)&&normalize(j.project_slug)===normalize(slug),"receipt_job_identity");
     jobs.set(j.id,outcome(j.status));
    }
    if(body.next_page_token===null)break;
    // Do not infer completion. Accept observed jobs only after exact equality
    // with BOTH scoped Bridge job sets below. Empty sets are not fixtures.
    if(body.next_page_token===undefined||body.next_page_token===""){row.job_cursor_unconfirmed=true;break;}
    cursor=body.next_page_token;need(typeof cursor==="string"&&cursor.length>0&&cursor.length<=4096&&!cursors.has(cursor)&&page<3,"receipt_job_pagination");cursors.add(cursor);
   }
   need(jobs.size>0,"receipt_jobs_empty");
   if(pin)need(row.run===pin.status&&[...jobs].some(([jid,status])=>digest(jid)===pin.jobHash&&status===pin.status),"receipt_pinned_job_status");
   for(const status of jobs.values())row.jobs[status]++;
   const evidence=await checkRun(v.id,id,row.run,jobs);
   need(evidence===true,"receipt_bridge_parity");
   row.bridge_parity=true;
   if(row.run!=="other")runs.set(v.id,{id:v.id,status:row.run});
  }catch(e){row.code=safeCode(e);}
  rows.push(row);
 }
 const historyRuns=[...runs.values()];
 return {rows,historyRuns,success_run:historyRuns.some(x=>x.status==="success"),failed_run:historyRuns.some(x=>x.status==="failed"),successful_job:rows.some(x=>x.bridge_parity&&x.jobs.success>0),failed_job:rows.some(x=>x.bridge_parity&&x.jobs.failed>0)};
}
async function provider(token,path,v3,fetcher=fetch){
 need(/^\/api\/v2\/(?:project\/(?:gh|github|circleci)\/[A-Za-z0-9_.%~-]+\/[A-Za-z0-9_.%~-]+(?:\/pipeline(?:\?page-token=[^#&]+)?)?|workflow\/[a-f0-9-]{36}(?:\/job(?:\?page-token=[^#&]+)?)?|pipeline\/[a-f0-9-]{36}(?:\/workflow(?:\?page-token=[^#&]+)?)?)$/.test(path)||/^\/api\/v3\/runs\/[a-f0-9-]{36}$/.test(path),"receipt_path_denied");
 let response;
 try{response=await fetcher("https://circleci.com"+path,{method:"GET",headers:{...(v3?{Authorization:"Bearer "+token}:{"Circle-Token":token}),Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});}catch{throw Error("receipt_provider_unavailable");}
 if(!response.ok){await response.body?.cancel();throw Error("receipt_http_"+response.status);}
 const chunks=[];let size=0;for await(const chunk of response.body){size+=chunk.length;need(size<=1000000,"receipt_response_limit");chunks.push(chunk);}
 try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("receipt_response_invalid");}
}
// Capability measurement only: a field's presence is not source provenance.
const apiParameterKeys=Object.freeze(["request_id","project_id","source_repository","source_ref","source_sha","build_target","build_profile","run_central_build"]);
export async function inspectApiParameterAvailability({slug,projectId,get,checkIdentity}){
 need(validSlug(slug)&&uuid.test(projectId),"receipt_scope_invalid");
 const page=await get("/api/v2/project/"+slug.split("/").map(encodeURIComponent).join("/")+"/pipeline");
 need(Array.isArray(page?.items)&&page.items.length<=100,"receipt_pipeline_page_invalid");
 const sampled=page.items.slice(0,12),seen=new Set(),counts={inspected:0,api:0,verified_terminal_api:0,parameters_object:0,all_required_types:0,missing:0,invalid:0,source_provenance_verified:false};
 for(const item of sampled){
  need(uuid.test(item?.id||"")&&validSlug(item.project_slug)&&normalize(item.project_slug)===normalize(slug)&&!seen.has(item.id),"receipt_pipeline_identity");seen.add(item.id);
  const p=await get("/api/v2/pipeline/"+item.id);
  need(p?.id===item.id&&validSlug(p.project_slug)&&normalize(p.project_slug)===normalize(slug)&&typeof item.vcs?.revision==="string"&&/^[a-f0-9]{40}$/i.test(item.vcs.revision)&&p.vcs?.revision===item.vcs.revision,"receipt_pipeline_identity");
  counts.inspected++;
  if(p.trigger?.type!=="api")continue;
  counts.api++;
  const v=(await get("/api/v3/runs/"+item.id,true))?.data;
  need(v?.id===item.id&&v.references?.project?.id===projectId,"receipt_run_identity");
  const status=v.attributes?.phase==="ended"?outcome(v.attributes?.current_outcome):"other";
  if(status==="other")continue;
  need(await checkIdentity(item.id,status)===true,"receipt_bridge_parity");
  counts.verified_terminal_api++;
  const params=p.trigger_parameters;
  if(params===undefined||params===null){counts.missing++;continue;}
  if(typeof params!=="object"||Array.isArray(params)){counts.invalid++;continue;}
  counts.parameters_object++;
  const has=k=>Object.hasOwn(params,k);
  if(!apiParameterKeys.every(has)){counts.missing++;continue;}
  if(apiParameterKeys.slice(0,-1).every(k=>typeof params[k]==="string"&&params[k].length>0)&&[true,false,"true","false"].includes(params.run_central_build))counts.all_required_types++;
  else counts.invalid++;
 }
 return counts;
}


// Fixed terminal receipt for the single reviewed maintainer acceptance. Private
// provider identifiers and private recipe commit are represented only by hashes.
const cibridgePin=Object.freeze({
 label:"cibridge-acceptance",
 recipe:"308fe4972b3a1bab73c7da7cfed3953ea64ee6efa2f859c3ecfa55a21457a652",
 workflow:"5718bec87a5d14652ce7c36ebf1776bcd9e1fd4331cb2b3b43a087585a34adaf",
 job:"421606b406ad506e8f1f93d6252fcb3382e6f1451c735d7eb3e6ef01a2ff4f3a",
 request:"2e691d2a16a0a6d0e1bb815d698ec6b6f192c42c4f648bb7dbec384ea13afaa0",
 status:"success"
});
const cibridgeSource=Object.freeze({source_commit:"91e3df0d362b1db2961da82ac793aedcee384c48",
 source_tree:"424ff3cf415615a103419002d6cfcda96f836c7b",source_subtree:"a490c4aebab5622be69109c8ba50a4211c921dba",
 image:"node@sha256:7c400d78797d8cbe3f6bb21d2227b86af4cd24b0014cc9f62ff989cc16de988e"});
const cibridgeStages=Object.freeze(["stage_standard","stage_mcp","standard_lock","mcp_lock","combined_install","combined_check","combined_bundle","public_bundle","combined_scheduled_fixture","public_session_fixture","public_persistence_fixture","standard_install","standard_check","standard_bundle","standard_scheduled_fixture","mcp_install","mcp_check"]);
const cibridgeChecks=Object.freeze(["credentials","mounts","network","nonroot","privileges","resources"]);
const lockEvidence=Object.freeze([
 {edition:"combined",packages:247,lock_sha256:"d785f836405798f1c4a84081dcc0fd2e6290c10c799794d3348208b7d7f343e3"},
 {edition:"standard",packages:157,lock_sha256:"785fc754bb2915bb5df3c4dfafa27e1e6afd673036809eb7032a1449303c4125"},
 {edition:"mcp",packages:40,lock_sha256:"d30e6bc60fc48551fcd468cffa1a62ccb221991d821748985605cf380e7ab7bf"}
]);
export function verifyCibridgeAcceptanceSummary(e,pin=cibridgePin,source=cibridgeSource){
 need(e?.schema_version===1&&e.scope==="cibridge-central-acceptance-only"&&e.status==="passed"&&e.stage==="complete"&&digest(e.recipe_sha)===pin.recipe&&digest(e.request_id)===pin.request&&Object.entries(source).every(([k,v])=>e[k]===v),"receipt_cibridge_summary_identity");
 need(e.node==="v22.23.5"&&e.npm==="10.9.9"&&e.checks&&Object.keys(e.checks).sort().join(",")===cibridgeChecks.join(",")&&Object.values(e.checks).every(v=>v===true),"receipt_cibridge_isolation");
 need(Array.isArray(e.stages)&&e.stages.length===cibridgeStages.length&&e.stages.every((s,i)=>s?.id===cibridgeStages[i]&&s.status==="passed"&&s.exit_code===0),"receipt_cibridge_stages");
 need(Array.isArray(e.locks)&&e.locks.length===lockEvidence.length&&e.locks.every((s,i)=>Object.entries(lockEvidence[i]).every(([k,v])=>s?.[k]===v)),"receipt_cibridge_locks");
 need(e.cache&&Number.isSafeInteger(e.cache.files)&&e.cache.files>0&&e.cache.files<=50000&&Number.isSafeInteger(e.cache.bytes)&&e.cache.bytes>0&&e.cache.bytes<=1073741824&&/^[a-f0-9]{64}$/.test(e.cache.sha256||""),"receipt_cibridge_cache");
 need(e.deployment_performed===false&&["dependency_audit","live_scheduled_delivery","browser_acceptance"].every(k=>e[k]==="not_run"),"receipt_cibridge_boundary");
 return {status:"passed",stage_count:e.stages.length,isolation_checks:Object.keys(e.checks).length,lock_editions:e.locks.length,cache_files:e.cache.files,cache_bytes:e.cache.bytes,node:e.node,npm:e.npm,dependency_audit:"not_run",browser_acceptance:"not_run",live_scheduled_delivery:"not_run",deployment_performed:false};
}
export async function inspectCibridgeAcceptance({slug,projectId,get,checkRun,read,rpc,pin=cibridgePin,source=cibridgeSource}){
 const pinned=await resolvePinnedWorkflows({slug,get,pins:[pin]});
 need(pinned.matches.length===1,"receipt_cibridge_not_found");
 const found=pinned.matches[0],expected=new Map([[found.id,found]]);
 const verified=await inspectExactReceipts({slug,projectId,get,checkRun,workflowIds:[found.id],expected});
 need(verified.rows.length===1&&verified.rows[0].owned&&verified.rows[0].bridge_parity&&verified.rows[0].run==="success"&&verified.rows[0].workflow==="success"&&verified.rows[0].jobs.success===1&&verified.rows[0].jobs.failed===0&&verified.rows[0].jobs.other===0,"receipt_cibridge_terminal");
 const p=await get("/api/v2/pipeline/"+found.runId);
 need(p?.id===found.runId&&validSlug(p.project_slug)&&normalize(p.project_slug)===normalize(slug)&&digest(p.vcs?.revision?.toLowerCase())===pin.recipe,"receipt_cibridge_recipe");
 const j=await get("/api/v2/workflow/"+found.id+"/job");
 need(Array.isArray(j?.items)&&j.items.length===1&&j.items.every(x=>uuid.test(x.id||"")&&digest(x.id)===pin.job&&outcome(x.status)==="success"&&x.name==="cibridge-isolated-acceptance"),"receipt_cibridge_job");
 const jid=j.items[0].id,base="/api/v1/jobs/"+jid;
 const [ja,jb]=await Promise.all([read(base),rpc("get_job_details",{job_id:jid})]);
 need([ja,jb].every(x=>x?.job?.id===jid&&x.job.workflowId===found.id&&outcome(x.job.status)==="success"&&x.response_truncated!==true),"receipt_cibridge_job_parity");
 const [la,lb]=await Promise.all([read(base+"/artifacts"),rpc("list_job_artifacts",{job_id:jid})]);
 function choose(list){
  need(list?.job_id===jid&&Array.isArray(list.artifacts)&&list.response_truncated!==true,"receipt_cibridge_artifact_list");
  const hits=list.artifacts.filter(a=>typeof a.path==="string"&&/(?:^|\/)cibridge-acceptance-report\/summary\.json$/.test(a.path));
  need(hits.length===1&&!hits[0].url&&!hits[0].download_url,"receipt_cibridge_artifact_identity");return hits[0];
 }
 const a=choose(la),b=choose(lb);
 need(a.path===b.path&&a.execution===b.execution,"receipt_cibridge_artifact_identity");
 const params={artifact_path:a.path,max_chars:16000,...(Number.isSafeInteger(a.execution)?{execution:a.execution}:{})};
 const [wa,ma]=await Promise.all([read(base+"/artifact",params),rpc("get_job_artifact",{job_id:jid,...params})]);
 need([wa,ma].every(x=>x?.job_id===jid&&x.artifact_path===a.path&&x.truncated!==true&&typeof x.content==="string"&&x.content.length>0&&x.content.length<=16000)&&wa.content===ma.content,"receipt_cibridge_artifact_parity");
 let e;try{e=JSON.parse(wa.content);}catch{throw Error("receipt_cibridge_summary_json");}
 return {...verifyCibridgeAcceptanceSummary(e,pin,source),provider_terminal:true,web_mcp_parity:true,artifact_identical:true,recipe_verified:true,run_fingerprint:digest(found.runId),workflow_fingerprint:pin.workflow,job_fingerprint:pin.job,summary_sha256:digest(wa.content)};
}

// Shared read-only receipt finder. The same verified evidence is reused by
// the baseline preflight; no second search implementation or raw ID export.
export async function readVerifiedReceipts(web,mcp,token,{apiOnly=false,cibridgeOnly=false}={}){
 need(/^[a-f0-9]{64}$/.test(web||"")&&/^[a-f0-9]{64}$/.test(mcp||"")&&web!==mcp&&typeof token==="string"&&token.length>0&&token!==web&&token!==mcp,"receipt_keys_missing");
 const c=client(origin,web,mcp),w=c.select(await c.call("/api/v1/projects",web)),m=c.select(await c.rpc("list_projects",{}));
 need(w.project_id===m.project_id&&w.connection_id===m.connection_id,"receipt_bridge_scope");
 const slug=(await c.call("/api/v1/event-correlations?"+new URLSearchParams({...w,event_limit:"1",run_limit:"1"}),web))?.connection?.project_slug;
 need(validSlug(slug),"receipt_scope_invalid");
 const get=(path,v3=false)=>provider(token,path,v3);
 const p=await get("/api/v2/project/"+slug.split("/").map(encodeURIComponent).join("/"));
 need(uuid.test(p?.id||"")&&validSlug(p.slug)&&normalize(p.slug)===normalize(slug),"receipt_project_identity");
 if(apiOnly){
  return inspectApiParameterAvailability({slug,projectId:p.id,get,checkIdentity:async(runId,status)=>{
   const a=await c.call("/api/v1/runs/"+runId+"?"+new URLSearchParams(w),web),b=await c.rpc("get_run_details",{...m,run_id:runId});
   return [a,b].every(x=>x.response_truncated!==true&&x.run?.id===runId&&x.run.projectId===w.project_id&&outcome(x.run.status)===status);
  }});
 }
 const checkRun=async(runId,workflowId,status,jobs)=>{
  const a=await c.call("/api/v1/runs/"+runId+"?"+new URLSearchParams(w),web),b=await c.rpc("get_run_details",{...m,run_id:runId});
  for(const x of [a,b]){
   need(x.response_truncated!==true&&x.run?.id===runId&&x.run.projectId===w.project_id&&(status==="other"||outcome(x.run.status)===status)&&Array.isArray(x.workflows),"receipt_bridge_run");
   const entry=x.workflows.find(y=>y.workflow?.id===workflowId);
   need(entry?.response_truncated!==true&&Array.isArray(entry?.jobs)&&entry.jobs.length===jobs.size&&new Set(entry.jobs.map(j=>j.id)).size===jobs.size&&entry.jobs.every(j=>jobs.has(j.id)&&outcome(j.status)===jobs.get(j.id)),"receipt_bridge_jobs");
  }
  return true;
 };
 if(cibridgeOnly){
  const read=(path,params={})=>c.call(path+"?"+new URLSearchParams({...w,...params}),web),rpc=(name,args)=>c.rpc(name,{...m,...args});
  return inspectCibridgeAcceptance({slug,projectId:p.id,get,checkRun,read,rpc});
 }
 let pinned={matches:[],reports:[]},discoveryError=null;
 try{pinned=await resolvePinnedWorkflows({slug,get});}catch(e){discoveryError=safeCode(e);}
 const expected=new Map(pinned.matches.map(x=>[x.id,x]));
 const workflowIds=[...new Set([...knownWorkflows,...expected.keys()])];
 const result=await inspectExactReceipts({slug,projectId:p.id,get,checkRun,workflowIds,expected});
 return {...result,pins:pinned.reports,discovery_error:discoveryError};
}
export function requireVerifiedHistory(result){
 need(result?.success_run===true&&result?.failed_run===true&&result?.successful_job===true&&result?.failed_job===true&&Array.isArray(result.historyRuns)&&result.historyRuns.length>=2&&result.historyRuns.length<=6&&new Set(result.historyRuns.map(x=>x.id)).size===result.historyRuns.length&&result.historyRuns.every(x=>uuid.test(x.id||"")&&["success","failed"].includes(x.status))&&result.historyRuns.some(x=>x.status==="success")&&result.historyRuns.some(x=>x.status==="failed"),"receipt_classes_missing");
 return result.historyRuns;
}
async function main(){
 const q=JSON.parse(readFileSync(fileURLToPath(new URL("../../../../.github/znect-cloudflare-request.json",import.meta.url)),"utf8"));
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&q.operation==="original_receipts"&&q.request_id===receiptRequest&&Object.keys(q).sort().join(",")==="operation,request_id","receipt_grant_invalid");
 const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN,token=process.env.CIRCLECI_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{64}$/.test(web||"")&&/^[a-f0-9]{64}$/.test(mcp||"")&&web!==mcp&&typeof token==="string"&&token.length>0&&token!==web&&token!==mcp,"receipt_keys_missing");
 const result=await readVerifiedReceipts(web,mcp,token,{apiOnly:true});
 console.log(JSON.stringify({api_capability_after_cron:result,mutated:false}));

}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("RECEIPT AUDIT FAILED: "+safeCode(e));process.exitCode=1;});
