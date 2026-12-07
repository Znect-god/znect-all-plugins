// Exact central acceptance receipt through the isolated 2.0 Web/MCP transport.
// No network or credentials here; the existing staging operator owns the session.
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
export const CENTRAL_V2_RUNTIME="ca177a7364f77eb0977f0ebf5e22650b4ee77c87";
const IMAGE="node@sha256:7c400d78797d8cbe3f6bb21d2227b86af4cd24b0014cc9f62ff989cc16de988e";
const SHA=/^[a-f0-9]{40}$/;
const HASH=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const UTC=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const RID=/^cibridge-acceptance-\d{8}-\d{6}$/;
const STAGES=Object.freeze(["stage_standard","stage_mcp","standard_lock","mcp_lock","combined_install","combined_check","combined_bundle","public_bundle","combined_scheduled_fixture","public_session_fixture","public_persistence_fixture","direct_log_node","direct_artifact_node","direct_log_worker","direct_cli_https","standard_install","standard_check","standard_bundle","standard_scheduled_fixture","mcp_install","mcp_check"]);
const CHECKS=Object.freeze(["credentials","mounts","network","nonroot","privileges","resources"]);
const LOCKS=Object.freeze([
 {edition:"combined",packages:248,lock_sha256:"1d823f0871ca1b663d7f2d31468a3ae18c5c8f708068d3d8da46444021f755ca"},
 {edition:"standard",packages:157,lock_sha256:"785fc754bb2915bb5df3c4dfafa27e1e6afd673036809eb7032a1449303c4125"},
 {edition:"mcp",packages:40,lock_sha256:"d30e6bc60fc48551fcd468cffa1a62ccb221991d821748985605cf380e7ab7bf"}
]);
const require=(v,code="identity_mismatch")=>{if(!v)throw Error(code);};
const keys=(v,k)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(",")===k.split(",").sort().join(",");
const hash=v=>createHash("sha256").update(v).digest("hex");
const idHash=v=>hash(v.toLowerCase());
const success=v=>["success","succeeded"].includes(v);
const canon=v=>Array.isArray(v)?"["+v.map(canon).join(",")+"]":v!==null&&typeof v==="object"?"{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canon(v[k])).join(",")+"}":JSON.stringify(v);
const date=v=>typeof v==="string"&&UTC.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().replace(".000Z","Z")===v;
const pathOk=v=>typeof v==="string"&&v.length<=512&&/^(?:[0-9]+\/)?cibridge-acceptance-report\/summary\.json$/.test(v);
export function validateCentralGrant(q,now=Date.now()){
 const k="operation,request_id,source_sha,source_commit,source_tree,source_subtree,recipe_sha,build_request_id,run_sha256,workflow_sha256,job_sha256,artifact_path,execution,catalog_revision_policy,not_before,not_after";
 require(keys(q,k)&&q.operation==="web_staging_central_v2"&&typeof q.request_id==="string"&&/^p5-central-v2-\d{8}-\d{6}$/.test(q.request_id)&&q.source_sha===CENTRAL_V2_RUNTIME&&[q.source_commit,q.source_tree,q.source_subtree,q.recipe_sha].every(v=>typeof v==="string"&&SHA.test(v))&&typeof q.build_request_id==="string"&&RID.test(q.build_request_id)&&[q.run_sha256,q.workflow_sha256,q.job_sha256].every(v=>typeof v==="string"&&HASH.test(v))&&pathOk(q.artifact_path)&&(q.execution===null||Number.isSafeInteger(q.execution)&&q.execution>=0&&q.execution<=10000)&&["exact_or_absent","consistent_matching_prefix"].includes(q.catalog_revision_policy)&&date(q.not_before)&&date(q.not_after),"invalid_request");
 const a=Date.parse(q.not_before),b=Date.parse(q.not_after);
 require(Number.isFinite(now)&&a<=now&&now<b&&b-a<=20*60*1000,"invalid_request");
 return q;
}
// An abbreviated catalog revision is not full provenance. Only an explicitly
// approved mode permits all three fields to agree on a matching hex prefix.
// The complete central receipt still MUST contain the exact full recipe SHA.
export function catalogRevisionProof(observed,grant){
 require(Array.isArray(observed)&&observed.length<=3);
 if(observed.length===0)return {provider_catalog_recipe_verified:false,provider_catalog_recipe_prefix_verified:false,catalog_revision_kind:"absent"};
 if(observed.every(v=>v===grant.recipe_sha))return {provider_catalog_recipe_verified:true,provider_catalog_recipe_prefix_verified:false,catalog_revision_kind:"exact"};
 const v=observed[0];
 require(grant.catalog_revision_policy==="consistent_matching_prefix"&&observed.length===3&&typeof v==="string"&&/^[a-f0-9]{7,39}$/.test(v)&&grant.recipe_sha.startsWith(v)&&observed.every(x=>x===v));
 return {provider_catalog_recipe_verified:false,provider_catalog_recipe_prefix_verified:true,catalog_revision_kind:"matching_prefix",catalog_revision_prefix_length:v.length};
}
// Separate metadata-only discovery grant. Never requests artifact bodies.
export function validateCentralDiscoveryGrant(q,now=Date.now()){
 const k="operation,request_id,source_sha,source_commit,source_tree,source_subtree,recipe_sha,build_request_id,workflow_sha256,job_sha256,run_not_before,run_not_after,catalog_revision_policy,not_before,not_after";
 require(keys(q,k)&&q.operation==="web_staging_central_v2_discover"&&date(q.run_not_before)&&date(q.run_not_after),"invalid_request");
 const a=Date.parse(q.run_not_before),b=Date.parse(q.run_not_after);
 require(a<b&&b-a<=20*60*1000&&b<=now,"invalid_request");
 const {run_not_before,run_not_after,...rest}=q;
 validateCentralGrant({...rest,operation:"web_staging_central_v2",run_sha256:"0".repeat(64),artifact_path:"cibridge-acceptance-report/summary.json",execution:null},now);
 return q;
}
export async function discoverCentralV2({read,rpc,scope,list,grant,progress={},corroborate}){
 progress.step="list_shape";
 require(Array.isArray(list?.runs)&&list.runs.length<=30&&list.response_truncated!==true);
 const a=Date.parse(grant.run_not_before),b=Date.parse(grant.run_not_after);
 progress.step="candidate_filter";
 const candidates=list.runs.filter(r=>UUID.test(r?.id||"")&&(r.commitSha===grant.recipe_sha||(Date.parse(r.createdAt)>=a&&Date.parse(r.createdAt)<=b&&(r.branch===undefined||r.branch==="main"))));
 require(candidates.length>0&&candidates.length<=5&&new Set(candidates.map(r=>r.id)).size===candidates.length,"no_evidence");
 const locate=(d,id)=>{
  require(d?.run?.id===id&&d.response_truncated!==true&&Array.isArray(d.workflows));
  const found=[];for(const w of d.workflows)if(UUID.test(w?.workflow?.id||"")&&idHash(w.workflow.id)===grant.workflow_sha256)for(const j of w.jobs||[])if(UUID.test(j?.id||"")&&idHash(j.id)===grant.job_sha256)found.push({job:j.id,workflow:w.workflow.id});
  require(found.length<=1);return found[0];
 };
 progress.candidates_checked=candidates.length;
 const matches=[];
 for(const r of candidates){
  progress.step="web_run_details";const d=await read("/api/v1/runs/"+r.id);progress.step="web_run_identity";const match=locate(d,r.id);
  if(match)matches.push({r,d,...match});
 }
 progress.step="unique_match";progress.matches=matches.length;require(matches.length===1,"no_evidence");const x=matches[0];
 progress.step="run_terminal";progress.run_success=success(x.r.status);require(progress.run_success);
 const run_id=x.r.id,job_id=x.job,base="/api/v1/jobs/"+job_id;
 progress.step="mcp_run_details";const md=await rpc("get_run_details",{...scope,run_id});progress.step="mcp_run_identity";const match=locate(md,run_id);
 require(match?.job===job_id&&match.workflow===x.workflow);
 progress.step="recipe_identity";
 const observed=[x.r.commitSha,x.d.run.commitSha,md.run.commitSha].filter(v=>v!==undefined&&v!==null&&v!=="");
 progress.recipe_fields=observed.length;progress.recipe_match=observed.every(v=>v===grant.recipe_sha);
 let revisionProof;try{revisionProof=catalogRevisionProof(observed,grant);}catch{

  const classify=v=>typeof v!=="string"?"non_string":v===grant.recipe_sha?"exact":v.toLowerCase()===grant.recipe_sha?"case_only":/^[a-f0-9]{7,39}$/i.test(v)&&grant.recipe_sha.startsWith(v.toLowerCase())?"matching_prefix":v==="[REDACTED]"?"redacted":SHA.test(v)?"different_full_sha":"other";
  progress.revision_classes=observed.map(classify);progress.revision_fields_agree=observed.every(v=>v===observed[0]);
  if(corroborate){progress.step="independent_provider_revision";progress.provider=await corroborate({run:run_id,workflow:x.workflow,job:job_id,recipe:grant.recipe_sha,observed});progress.step="recipe_identity";}
  require(false);
 }
 const identity=v=>v?.job_id===job_id&&v.project_id===scope.project_id&&v.connection_id===scope.connection_id&&v.read_only===true&&v.response_truncated!==true;
 progress.step="job_details";const [wj,mj]=await Promise.all([read(base),rpc("get_job_details",{...scope,job_id})]);
 progress.step="job_identity";require([wj,mj].every(v=>identity(v)&&v.job?.id===job_id&&v.job.workflowId===x.workflow&&success(v.job.status)));
 progress.step="artifact_catalog";const [wl,ml]=await Promise.all([read(base+"/artifacts"),rpc("list_job_artifacts",{...scope,job_id})]);
 const pick=v=>{require(identity(v)&&Array.isArray(v.artifacts));const hits=v.artifacts.filter(y=>pathOk(y?.path));require(hits.length===1&&!hits[0].url&&!hits[0].download_url);const z=hits[0];require(z.execution==null||Number.isSafeInteger(z.execution)&&z.execution>=0&&z.execution<=10000);return {artifact_path:z.path,execution:z.execution??null};};
 progress.step="web_artifact_identity";const p=pick(wl);progress.step="mcp_artifact_identity";const q=pick(ml);progress.step="artifact_parity";require(p.artifact_path===q.artifact_path&&p.execution===q.execution);
 return {...p,run_sha256:idHash(run_id),workflow_sha256:grant.workflow_sha256,job_sha256:grant.job_sha256,...revisionProof,job_status:"success",candidates_checked:candidates.length,metadata_only:true,artifact_reads:0};
}
export function verifyCentralSummary(text,q){
 require(typeof text==="string"&&text.length>0&&Buffer.byteLength(text,"utf8")<=16000);
 let v;try{v=JSON.parse(text);}catch{throw Error("identity_mismatch");}
 // The trusted Python generator emits sorted JSON. Reject duplicates, alternate
 // representations and excess nesting by requiring its canonical wire shape.
 require(keys(v,"scope,schema_version,request_id,source_commit,source_tree,source_subtree,image,status,stage,recipe_sha,checks,node,npm,stages,locks,cache,dependency_audit,live_scheduled_delivery,browser_acceptance,deployment_performed"));
 require(v.scope==="cibridge-central-acceptance-only"&&v.schema_version===1&&v.status==="passed"&&v.stage==="complete"&&v.request_id===q.build_request_id&&v.source_commit===q.source_commit&&v.source_tree===q.source_tree&&v.source_subtree===q.source_subtree&&v.recipe_sha===q.recipe_sha&&v.image===IMAGE);
 require(v.node==="v22.23.5"&&v.npm==="10.9.9"&&keys(v.checks,CHECKS.join(","))&&Object.values(v.checks).every(x=>x===true));
 require(Array.isArray(v.stages)&&v.stages.length===STAGES.length&&v.stages.every((s,i)=>keys(s,"id,status,exit_code")&&s.id===STAGES[i]&&s.status==="passed"&&s.exit_code===0));
 require(Array.isArray(v.locks)&&v.locks.length===LOCKS.length&&v.locks.every((s,i)=>keys(s,"edition,packages,lock_sha256")&&Object.entries(LOCKS[i]).every(([k,x])=>s[k]===x)));
 require(keys(v.cache,"files,bytes,sha256")&&Number.isSafeInteger(v.cache.files)&&v.cache.files>0&&v.cache.files<=50000&&Number.isSafeInteger(v.cache.bytes)&&v.cache.bytes>0&&v.cache.bytes<=1073741824&&typeof v.cache.sha256==="string"&&HASH.test(v.cache.sha256));
 require(v.deployment_performed===false&&["dependency_audit","live_scheduled_delivery","browser_acceptance"].every(k=>v[k]==="not_run"));
 require(text.replace(/"(?:\\.|[^"\\])*"|\s+/g,x=>x.startsWith('"')?x:"")===canon(v));
 return {summary_sha256:hash(text),summary_chars:text.length,stage_count:21,isolation_checks:6,lock_editions:3,lock_hashes_verified:true,source_verified:true,recipe_verified:true,request_verified:true,dependency_audit:"not_run",browser_acceptance:"not_run",live_scheduled_delivery:"not_run",deployment_performed:false};
}
export async function verifyCentralV2({read,rpc,scope,list,grant}){
 require(Array.isArray(list?.runs)&&list.runs.length<=30&&list.response_truncated!==true);
 const rs=list.runs.filter(r=>UUID.test(r?.id||"")&&idHash(r.id)===grant.run_sha256);
 require(rs.length===1,"no_evidence");const r=rs[0];require(success(r.status));
 const run_id=r.id;
 const [wr,mr]=await Promise.all([read("/api/v1/runs/"+run_id),rpc("get_run_details",{...scope,run_id})]);
 const locate=d=>{
  require(d?.run?.id===run_id&&d.response_truncated!==true&&Array.isArray(d.workflows));
  const found=[];for(const w of d.workflows)if(UUID.test(w?.workflow?.id||"")&&idHash(w.workflow.id)===grant.workflow_sha256)for(const j of w.jobs||[])if(UUID.test(j?.id||"")&&idHash(j.id)===grant.job_sha256)found.push({job:j.id,workflow:w.workflow.id});
  require(found.length===1);return found[0];
 };
 const a=locate(wr),b=locate(mr);require(a.job===b.job&&a.workflow===b.workflow);
 const observed=[r.commitSha,wr.run.commitSha,mr.run.commitSha].filter(v=>v!==undefined&&v!==null&&v!=="");
 const revisionProof=catalogRevisionProof(observed,grant);
 const job_id=a.job,base="/api/v1/jobs/"+job_id;
 const identity=x=>x?.job_id===job_id&&x.project_id===scope.project_id&&x.connection_id===scope.connection_id&&x.read_only===true&&x.response_truncated!==true;
 const [wj,mj]=await Promise.all([read(base),rpc("get_job_details",{...scope,job_id})]);
 require([wj,mj].every(x=>identity(x)&&x.job?.id===job_id&&x.job.workflowId===a.workflow&&success(x.job.status)));
 const [wl,ml]=await Promise.all([read(base+"/artifacts"),rpc("list_job_artifacts",{...scope,job_id})]);
 for(const x of [wl,ml]){
  require(identity(x)&&Array.isArray(x.artifacts));
  const hits=x.artifacts.filter(y=>pathOk(y?.path));
  require(hits.length===1&&hits[0].path===grant.artifact_path&&(hits[0].execution??null)===grant.execution&&!hits[0].url&&!hits[0].download_url);
 }
 const params={artifact_path:grant.artifact_path,max_chars:16000,...(grant.execution===null?{}:{execution:grant.execution})};
 const [wa,ma]=await Promise.all([read(base+"/artifact",params),rpc("get_job_artifact",{...scope,job_id,...params})]);
 require([wa,ma].every(x=>identity(x)&&x.artifact_path===grant.artifact_path&&(x.execution??null)===grant.execution&&x.truncated===false&&typeof x.content==="string"));
 require(wa.content===ma.content);
 return {...verifyCentralSummary(wa.content,grant),web_mcp_identical:true,artifact_reads:2,...revisionProof,job_status:"success",run_sha256:grant.run_sha256,workflow_sha256:grant.workflow_sha256,job_sha256:grant.job_sha256};
}
export async function centralReceiptSelfTest(exercise){
 const run="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",workflow="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",job="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
 const now=Date.parse("2026-12-07T01:05:00Z");
 const q={operation:"web_staging_central_v2",request_id:"p5-central-v2-20261207-010500",source_sha:CENTRAL_V2_RUNTIME,source_commit:"a".repeat(40),source_tree:"b".repeat(40),source_subtree:"c".repeat(40),recipe_sha:"d".repeat(40),build_request_id:"cibridge-acceptance-20261207-010000",run_sha256:idHash(run),workflow_sha256:idHash(workflow),job_sha256:idHash(job),artifact_path:"0/cibridge-acceptance-report/summary.json",execution:0,catalog_revision_policy:"exact_or_absent",not_before:"2026-12-07T01:00:00Z",not_after:"2026-12-07T01:15:00Z"};
 assert.equal(validateCentralGrant(q,now),q);
 for(const patch of [{source_sha:"0".repeat(40)},{recipe_sha:"x"},{request_id:"old"},{request_id:[q.request_id]},{extra:true},{not_after:"2026-12-07T01:04:59Z"},{not_after:"2026-12-07T02:00:00Z"},{not_before:"2026-12-07T01:06:00Z"},{not_before:"2026-11-31T01:00:00Z"},{artifact_path:"../summary.json"},{execution:false},{catalog_revision_policy:"ignore"}])assert.throws(()=>validateCentralGrant({...q,...patch},now),/invalid_request/);
 const v={scope:"cibridge-central-acceptance-only",schema_version:1,request_id:q.build_request_id,source_commit:q.source_commit,source_tree:q.source_tree,source_subtree:q.source_subtree,image:IMAGE,status:"passed",stage:"complete",recipe_sha:q.recipe_sha,checks:Object.fromEntries(CHECKS.map(x=>[x,true])),node:"v22.23.5",npm:"10.9.9",stages:STAGES.map(id=>({id,status:"passed",exit_code:0})),locks:LOCKS,cache:{files:10,bytes:1024,sha256:"e".repeat(64)},dependency_audit:"not_run",live_scheduled_delivery:"not_run",browser_acceptance:"not_run",deployment_performed:false};
 const body=canon(v);
 assert.equal(verifyCentralSummary(body,q).stage_count,21);
 for(const patch of [{recipe_sha:"e".repeat(40)},{source_commit:"e".repeat(40)},{source_tree:"e".repeat(40)},{source_subtree:"e".repeat(40)},{request_id:"other"},{status:"failed"},{stage:"guard"},{image:"node:latest"},{node:"v20"},{checks:{...v.checks,network:false}},{stages:v.stages.slice(1)},{stages:[{...v.stages[0],exit_code:false},...v.stages.slice(1)]},{locks:[{...LOCKS[0],packages:247},...LOCKS.slice(1)]},{locks:[LOCKS[1],LOCKS[0],LOCKS[2]]},{cache:{...v.cache,bytes:1073741825}},{browser_acceptance:"passed"},{deployment_performed:true},{raw:"PRIVATE"}])assert.throws(()=>verifyCentralSummary(canon({...v,...patch}),q),/identity_mismatch/);
 assert.throws(()=>verifyCentralSummary(body.replace('"schema_version":1','"schema_version":1,"schema_version":1'),q),/identity_mismatch/);
 const scope={project_id:"fixture",connection_id:"circleci"},base={...scope,job_id:job,read_only:true},detail={run:{id:run,commitSha:q.recipe_sha},workflows:[{workflow:{id:workflow},jobs:[{id:job}]}]},j={...base,job:{id:job,workflowId:workflow,status:"success"}},a={...base,artifacts:[{path:q.artifact_path,execution:0}]},x={...base,artifact_path:q.artifact_path,execution:0,content:body,truncated:false};
 const list={runs:[{id:run,status:"success",commitSha:q.recipe_sha}]};
 const read=async p=>p.includes("/runs/")?detail:p.endsWith("/artifacts")?a:p.endsWith("/artifact")?x:j;
 const rpc=async n=>n==="get_run_details"?detail:n==="list_job_artifacts"?a:n==="get_job_artifact"?x:j;
 const opts={scope,list,read,rpc,grant:q};
 const good=await verifyCentralV2(opts);assert(good.web_mcp_identical&&good.provider_catalog_recipe_verified&&good.stage_count===21&&!JSON.stringify(good).includes(body));
 const hidden=await verifyCentralV2({...opts,list:{runs:[{id:run,status:"success"}]},read:async p=>p.includes("/runs/")?{...detail,run:{id:run}}:read(p),rpc:async n=>n==="get_run_details"?{...detail,run:{id:run}}:rpc(n)});assert(!hidden.provider_catalog_recipe_verified&&hidden.recipe_verified);
 for(const [name,mutate] of [["get_run_details",d=>({...d,run:{...d.run,commitSha:"f".repeat(40)}})],["get_run_details",d=>({...d,workflows:[]})],["get_job_details",d=>({...d,job:{...d.job,status:"failed"}})],["get_job_details",d=>({...d,project_id:"foreign"})],["list_job_artifacts",d=>({...d,artifacts:[...d.artifacts,...d.artifacts]})],["list_job_artifacts",d=>({...d,artifacts:[{...d.artifacts[0],url:"https://invalid.invalid"}]})],["get_job_artifact",d=>({...d,truncated:true})],["get_job_artifact",d=>({...d,execution:1})],["get_job_artifact",d=>({...d,content:"wrong"})]])await assert.rejects(()=>verifyCentralV2({...opts,rpc:async n=>{const d=await rpc(n);return n===name?mutate(d):d;}}),/identity_mismatch/);
 await assert.rejects(()=>verifyCentralV2({...opts,list:{runs:[...list.runs,...list.runs]}}),/no_evidence/);
 const prefix=q.recipe_sha.slice(0,12),pq={...q,catalog_revision_policy:"consistent_matching_prefix"};
 assert.throws(()=>catalogRevisionProof([prefix,prefix,prefix],q),/identity_mismatch/);
 assert.equal(catalogRevisionProof([prefix,prefix,prefix],pq).catalog_revision_kind,"matching_prefix");
 for(const bad of [[prefix,prefix],[prefix,prefix,q.recipe_sha],["fffffff","fffffff","fffffff"],["d","d","d"],["[REDACTED]","[REDACTED]","[REDACTED]"],["f".repeat(40),"f".repeat(40),"f".repeat(40)]])assert.throws(()=>catalogRevisionProof(bad,pq),/identity_mismatch/);
 const prefixDetail={...detail,run:{...detail.run,commitSha:prefix}},prefixList={runs:[{...list.runs[0],commitSha:prefix,createdAt:"2026-12-07T01:00:00Z"}]};
 const prefixRead=async p=>p.includes("/runs/")?prefixDetail:read(p),prefixRpc=async n=>n==="get_run_details"?prefixDetail:rpc(n);
 const prefixProof=await verifyCentralV2({...opts,grant:pq,list:prefixList,read:prefixRead,rpc:prefixRpc});
 assert(prefixProof.recipe_verified&&!prefixProof.provider_catalog_recipe_verified&&prefixProof.provider_catalog_recipe_prefix_verified);
 await assert.rejects(()=>verifyCentralV2({...opts,grant:pq,list:prefixList,read:prefixRead,rpc:async n=>n==="get_job_artifact"?{...x,content:canon({...v,recipe_sha:"f".repeat(40)})}:prefixRpc(n)}),/identity_mismatch/);
 const {run_sha256,artifact_path,execution,...common}=q;
 const dq={...common,operation:"web_staging_central_v2_discover",run_not_before:"2026-12-07T00:55:00Z",run_not_after:"2026-12-07T01:03:00Z"};
 assert.equal(validateCentralDiscoveryGrant(dq,now),dq);
 assert.throws(()=>validateCentralDiscoveryGrant({...dq,run_sha256},now),/invalid_request/);
 assert.throws(()=>validateCentralDiscoveryGrant({...dq,run_not_before:"2026-12-07T00:00:00Z"},now),/invalid_request/);
 const dr=async p=>{assert(!p.endsWith("/artifact"));return read(p);},dm=async n=>{assert(n!=="get_job_artifact");return rpc(n);};
 const disc=await discoverCentralV2({...opts,read:dr,rpc:dm,grant:dq});
 assert(disc.metadata_only&&disc.artifact_reads===0&&disc.run_sha256===q.run_sha256&&disc.artifact_path===q.artifact_path&&disc.execution===q.execution);
 await assert.rejects(()=>discoverCentralV2({...opts,read:dr,rpc:dm,grant:{...dq,job_sha256:"0".repeat(64)}}),/no_evidence/);
 await assert.rejects(()=>discoverCentralV2({...opts,read:dr,rpc:async n=>n==="list_job_artifacts"?{...a,artifacts:[...a.artifacts,...a.artifacts]}:dm(n),grant:dq}),/identity_mismatch/);
 await assert.rejects(()=>discoverCentralV2({...opts,list:{runs:[...list.runs,...list.runs]},read:dr,rpc:dm,grant:dq}),/no_evidence/);
 const pd={};let diagnosticCalls=0;
 const mismatched={...detail,run:{...detail.run,commitSha:"f".repeat(40)}};
 await assert.rejects(()=>discoverCentralV2({...opts,grant:dq,progress:pd,list:{runs:[{...list.runs[0],commitSha:"f".repeat(40),createdAt:"2026-12-07T01:00:00Z"}]},read:async p=>p.includes("/runs/")?mismatched:assert.fail("no artifact reads"),rpc:async n=>n==="get_run_details"?mismatched:assert.fail("no artifact reads"),corroborate:async v=>{diagnosticCalls++;assert.equal(v.job,job);return {revision_exact:true};}}),/identity_mismatch/);
 assert.equal(diagnosticCalls,1);assert.deepEqual(pd.revision_classes,["different_full_sha","different_full_sha","different_full_sha"]);assert(pd.provider.revision_exact&&!pd.recipe_match);
 const prefixDiscovery=await discoverCentralV2({...opts,grant:{...dq,catalog_revision_policy:"consistent_matching_prefix"},list:prefixList,read:prefixRead,rpc:prefixRpc});
 assert(prefixDiscovery.metadata_only&&prefixDiscovery.provider_catalog_recipe_prefix_verified&&!prefixDiscovery.provider_catalog_recipe_verified);
 console.log("P5 catalog prefix classification and exact full receipt negative controls PASS");
 console.log("P5 2.0 bounded exact workflow/job metadata discovery fixtures PASS");
 if(exercise)await exercise({q,scope,list,read,rpc,detail,j,a,x});
 console.log("P5 2.0 central receipt: strict grant, canonical summary, 21 stages, scoped Web/MCP parity and negative controls PASS");
}
