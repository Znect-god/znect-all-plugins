import test from "node:test";
import assert from "node:assert/strict";
import {originalBaseline} from "../deploy/public/original-upload.mjs";
import {uploaded,previewBaseline,previewGrant,validatePolicySummary,validatePolicyComparison,previewOriginalVersion} from "../deploy/public/original-preview.mjs";
import {secretNames,selectPreviewRuns,spreadPreviewJobs} from "../deploy/public/legacy-update.mjs";
import {collectHistory,readHistoricalRuns} from "../deploy/public/historical-fixtures.mjs";
import {inspectExactReceipts,resolvePinnedWorkflows,requireVerifiedHistory,inspectApiParameterAvailability} from "../deploy/public/receipt-fixtures.mjs";
import {createHash} from "node:crypto";
const stage="11111111-1111-4111-8111-111111111111",restored="22222222-2222-4222-8222-222222222222",foreign="33333333-3333-4333-8333-333333333333";
const q={operation:"original_preview",request_id:"original-2-0-0-preview-20261203",source_sha:uploaded.source,baseline_deployment:previewBaseline.deployment,baseline_version:originalBaseline.version,uploaded_version:uploaded.version};
const meta=id=>({id,annotations:{"workers/tag":id===uploaded.version?uploaded.source:"f4c5af29b3acff735896c6674560b8fecb4126d1"},resources:{bindings:[...secretNames.map(name=>({name,type:"secret_text"})),{name:"EVENT_STORE",type:"durable_object_namespace",class_name:"BuildEventStore",namespace_id:"a".repeat(32)},{name:"MCP_RATE_LIMITER",type:"ratelimit",namespace_id:"2026111101",simple:{limit:60,period:60}}],script_runtime:{compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],migration_tag:"v1"}}});
const policy={schema_version:1,policy_state:"valid",route_count:5,bound_route_count:0,registered_route_count:5,shared_main_route_count:0,source_attribution:"unverified",relay_enabled:true};
function fixture(change={}){
 let id=previewBaseline.deployment,versions=[{version_id:originalBaseline.version,percentage:100}],writes=[],after=0;
 const options={get:async(path,body)=>{
  if(path==="/deployments?per_page=1")return {deployments:[{id,versions}]};
  if(path==="/versions?per_page=1")return {items:[{id:change.latest?originalBaseline.version:uploaded.version}]};
  if(path==="/schedules")return {schedules:[{cron:"* * * * *"}]};
  if(path==="/subdomain")return {enabled:true,previews_enabled:true};
  if(path.startsWith("/versions/"))return meta(path.slice(10));
  if(path==="/deployments"){writes.push(body);versions=body.versions;id=writes.length===1?stage:restored;if(change.unknown&&writes.length===1)throw Error("unknown");return {id};}
  throw Error("unexpected");
 },current:()=>{},verify:async()=>{},before:async()=>({}),preview:async(_reference,evidence)=>{if(change.partial){evidence.policy(policy);evidence.reads({runs:30,empty:1,nonempty:0,downloaded:0,log_chars:50});throw Error("artifact_or_log_fixture_unavailable");}if(change.foreign){id=foreign;throw Error("probe_failed");}if(change.fail)throw Error("probe_failed");evidence.comparison({policy_matches:!change.mismatch});return {policy:validatePolicySummary(policy),reads:{runs:2}};},after:async()=>{after++;}};
 return {options,writes,after:()=>after};
}
test("exact grant and closed policy summary",()=>{
 assert.equal(previewGrant(q),q);assert.throws(()=>previewGrant({...q,request_id:"original-policy-comparison-preview-20261203"}));assert.throws(()=>previewGrant({...q,uploaded_version:foreign}));assert.throws(()=>previewGrant({...q,percentage:100}));
 assert.equal(validatePolicySummary(policy).policy_ready,true);assert.equal(validatePolicySummary(policy).all_routes_product_bound,false);
 for(const patch of [{route_count:201},{bound_route_count:6},{source_attribution:"verified"},{policy:"secret"},{relay_enabled:false}])assert.throws(()=>validatePolicySummary({...policy,...patch}));
});
test("zero candidate traffic, then old-only restoration",async()=>{
 const f=fixture(),r=await previewOriginalVersion(q,f.options);assert.equal(r.preview_passed,true);assert.equal(r.restored_verified,true);assert.equal(r.activated,false);assert.equal(f.after(),1);
 assert.deepEqual(f.writes,[{strategy:"percentage",versions:[{version_id:originalBaseline.version,percentage:100},{version_id:uploaded.version,percentage:0}]},{strategy:"percentage",versions:[{version_id:originalBaseline.version,percentage:100}]}]);
});
test("probe failure still restores original",async()=>{const f=fixture({fail:true}),r=await previewOriginalVersion(q,f.options);assert.equal(r.preview_passed,false);assert.equal(r.restored_verified,true);assert.equal(f.writes.length,2);});
test("unknown stage or foreign deployment never retries or overwrites",async()=>{for(const patch of [{unknown:true},{foreign:true}]){const f=fixture(patch),r=await previewOriginalVersion(q,f.options);assert.equal(r.manual_inspection_required,true);assert.equal(r.restored_verified,false);assert.equal(f.writes.length,1);}});
test("unexpected latest upload prevents any mutation",async()=>{const f=fixture({latest:true});await assert.rejects(previewOriginalVersion(q,f.options));assert.equal(f.writes.length,0);});

test("failed fixture coverage retains validated policy and bounded counts, never passes preview",async()=>{const f=fixture({partial:true}),r=await previewOriginalVersion(q,f.options);assert.equal(r.preview_passed,false);assert.equal(r.restored_verified,true);assert.equal(r.policy.route_count,5);assert.equal(r.read_evidence.downloaded,0);assert.equal(r.failure,"artifact_or_log_fixture_unavailable");});
test("diverse fixtures are bounded and prioritize both outcomes and distinct runs",()=>{const ids=Array.from({length:12},(_,i)=>"11111111-1111-4111-8111-"+String(i).padStart(12,"0"));const rows=ids.map((id,i)=>({id,status:i<6?"failed":"success"}));assert.deepEqual(selectPreviewRuns(rows).map(x=>x.id),[ids[0],ids[6],ids[1],ids[7],ids[2],ids[8]]);assert.deepEqual(spreadPreviewJobs([ids.slice(0,6),ids.slice(6)]),[ids[0],ids[6],ids[1],ids[7],ids[2],ids[8],ids[3],ids[9]]);assert.throws(()=>selectPreviewRuns(rows.slice(0,6)));assert.throws(()=>previewGrant({...q,request_id:"original-routing-preview-20261203"}));});

test("historical search scopes pages, preserves both outcomes and caps reads",async()=>{
 const p="11111111-1111-4111-8111-111111111111",f="22222222-2222-4222-8222-222222222222",s="33333333-3333-4333-8333-333333333333";
 const row=(id,status,project=p)=>({id,references:{project:{id:project}},attributes:{phase:"ended",current_outcome:status}});
 const pages=[{data:[row(f,"failed")],page:{next:"next"}},{data:[row(s,"succeeded")],page:{next:null}}];
 const calls=[];const rows=await collectHistory(p,async path=>{calls.push(path);return pages.shift();});
 assert.deepEqual(rows,[{id:f,status:"failed"},{id:s,status:"success"}]);assert.ok(calls.every(path=>new URL(path,"https://circleci.com").searchParams.get("filter[project_id]")===p));
 await assert.rejects(collectHistory(p,async()=>({data:[row(f,"failed",s)],page:{next:null}})),/history_identity_invalid/);
 await assert.rejects(collectHistory(p,async()=>({data:[row(f,"failed")],page:{next:null}})),/historical_run_fixture_missing/);
 let n=0;await assert.rejects(collectHistory(p,async()=>({data:[],page:{next:String(++n)}})),/historical_run_fixture_missing/);assert.equal(n,5);
});
test("historical lookup does not accept a mismatched registered project",async()=>{
 const c={web:"web",mcp:"mcp",select:()=>({project_id:"build",connection_id:"ci"}),call:async path=>path==="/api/v1/projects"?{}:{connection:{project_slug:"gh/Example/Build"}}};
 let calls=0;
 await assert.rejects(readHistoricalRuns(c,"provider",async(url,init)=>{calls++;assert.equal(url,"https://circleci.com/api/v2/project/gh/Example/Build");assert.equal(init.method,"GET");return Response.json({id:"11111111-1111-4111-8111-111111111111",slug:"gh/Example/Other"});}),/history_project_mismatch/);
 assert.equal(calls,1);
});
test("failed full baseline preflight cannot stage or restore a deployment",async()=>{
 const f=fixture();f.options.before=async()=>{throw Error("historical_run_fixture_missing");};
 await assert.rejects(previewOriginalVersion(q,f.options),/historical_run_fixture_missing/);assert.equal(f.writes.length,0);
});

test("exact workflow receipts distinguish job success from terminal run success",async()=>{
 const ids=Array.from({length:6},(_,i)=>"11111111-1111-4111-8111-"+String(i).padStart(12,"0"));
 const [p,w1,w2,r1,r2,j]=ids,slug="gh/Example/Build",calls=[];
 const get=async path=>{
  calls.push(path);
  if(path==="/api/v2/workflow/"+w1)return {id:w1,pipeline_id:r1,project_slug:slug,status:"success"};
  if(path==="/api/v2/workflow/"+w2)return {id:w2,pipeline_id:r2,project_slug:slug,status:"failed"};
  if(path.startsWith("/api/v2/pipeline/"))return {id:path.split("/").at(-1),project_slug:slug};
  if(path.startsWith("/api/v3/runs/"))return {data:{id:path.split("/").at(-1),references:{project:{id:p}},attributes:{phase:"ended",current_outcome:"failed"}}};
  if(path.endsWith("/job"))return {items:[{id:j,project_slug:slug,status:path.includes(w1)?"success":"failed"}],next_page_token:null};
  throw Error("unexpected");
 };
 const result=await inspectExactReceipts({slug,projectId:p,get,checkRun:async()=>true,workflowIds:[w1,w2]});
 assert.equal(result.successful_job,true);assert.equal(result.failed_job,true);assert.equal(result.success_run,false);assert.equal(result.failed_run,true);assert.equal(calls.length,8);
 const bad=await inspectExactReceipts({slug,projectId:p,get:async path=>path.startsWith("/api/v3/")?{data:{id:r1,references:{project:{id:r2}}}}:get(path),checkRun:async()=>{throw Error("must_not_read");},workflowIds:[w1]});
 assert.equal(bad.rows[0].code,"receipt_run_identity");assert.equal(bad.rows[0].owned,false);assert.equal(bad.historyRuns.length,0);
 const denied=await inspectExactReceipts({slug,projectId:p,get,checkRun:async()=>false,workflowIds:[w1]});
 assert.equal(denied.rows[0].code,"receipt_bridge_parity");assert.equal(denied.successful_job,false);assert.equal(denied.historyRuns.length,0);
});

test("pinned historical resolution matches exact digests and rejects foreign scope",async()=>{
 const ids=Array.from({length:5},(_,i)=>"11111111-1111-4111-8111-"+String(i).padStart(12,"0"));
 const [p,r,w,j,other]=ids,slug="gh/Example/Build",sha="a".repeat(40),hash=v=>createHash("sha256").update(v).digest("hex");
 const pin={label:"failed",run:hash(r),recipe:hash(sha),workflow:hash(w),job:hash(j),status:"failed"};
 const get=async path=>path.includes("/project/")?{items:[{id:other,project_slug:slug,vcs:{revision:sha}},{id:r,project_slug:slug,vcs:{revision:sha}}],next_page_token:null}:{items:[{id:w,pipeline_id:r}],next_page_token:null};
 const result=await resolvePinnedWorkflows({slug,get,pins:[pin]});
 assert.deepEqual(result.matches,[{id:w,runId:r,jobHash:hash(j),status:"failed"}]);assert.equal(result.reports[0].matched,true);
 await assert.rejects(resolvePinnedWorkflows({slug,get:async()=>({items:[{id:r,project_slug:"gh/Example/Other"}],next_page_token:null}),pins:[pin]}),/receipt_pipeline_identity/);
 const missing=await resolvePinnedWorkflows({slug,get:async()=>({items:[],next_page_token:null}),pins:[pin]});assert.equal(missing.matches.length,0);assert.equal(missing.reports[0].code,"receipt_pin_not_unique");
 const detail=async path=>path.includes("/v2/workflow/")&&!path.endsWith("/job")?{id:w,pipeline_id:r,project_slug:slug,status:"failed"}:path.endsWith("/job")?{items:[{id:j,project_slug:slug,status:"success"}],next_page_token:null}:path.includes("/v2/pipeline/")?{id:r,project_slug:slug}:{data:{id:r,references:{project:{id:p}},attributes:{phase:"ended",current_outcome:"failed"}}};
 const wrong=await inspectExactReceipts({slug,projectId:p,get:detail,checkRun:async()=>true,workflowIds:[w],expected:new Map([[w,result.matches[0]]])});assert.equal(wrong.rows[0].code,"receipt_pinned_job_status");assert.equal(wrong.failed_run,false);
});

test("missing legacy cursors retain only exact observed evidence; bad cursors or parity still fail",async()=>{
 const ids=Array.from({length:4},(_,i)=>"11111111-1111-4111-8111-"+String(i).padStart(12,"0"));
 const [p,r,w,j]=ids,slug="gh/Example/Build",sha="a".repeat(40),hash=v=>createHash("sha256").update(v).digest("hex");
 const pin={label:"failed",run:hash(r),recipe:hash(sha),workflow:hash(w),job:hash(j),status:"failed"};
 const pipeline={items:[{id:r,project_slug:slug,vcs:{revision:sha}}],next_page_token:null};
 for(const cursor of [undefined,"",null,42]){
  const wf={items:[{id:w,pipeline_id:r}],...(cursor===undefined?{}:{next_page_token:cursor})};
  const found=await resolvePinnedWorkflows({slug,pins:[pin],get:async path=>path.includes("/project/")?pipeline:wf});
  assert.equal(found.matches.length,cursor===42?0:1);assert.equal(found.reports[0].cursor_unconfirmed,cursor===undefined||cursor==="");
  const detail=async path=>path.endsWith("/job")?{items:[{id:j,project_slug:slug,status:"failed"}],...(cursor===undefined?{}:{next_page_token:cursor})}:path.includes("/v2/workflow/")?{id:w,pipeline_id:r,project_slug:slug,status:"failed"}:path.includes("/v2/pipeline/")?{id:r,project_slug:slug}:{data:{id:r,references:{project:{id:p}},attributes:{phase:"ended",current_outcome:"failed"}}};
  let checked=0;
  const good=await inspectExactReceipts({slug,projectId:p,get:detail,workflowIds:[w],expected:new Map([[w,{id:w,runId:r,jobHash:hash(j),status:"failed"}]]),checkRun:async(_r,_w,_s,jobs)=>{checked++;return jobs.size===1&&jobs.get(j)==="failed";}});
  assert.equal(good.failed_run,cursor!==42);assert.equal(checked,cursor===42?0:1);
  const mismatch=await inspectExactReceipts({slug,projectId:p,get:detail,workflowIds:[w],checkRun:async()=>false});
  assert.equal(mismatch.failed_run,false);
 }
});

test("preview requires independently verified historical success and failure classes",()=>{
 const valid={success_run:true,failed_run:true,successful_job:true,failed_job:true,historyRuns:[{id:stage,status:"success"},{id:restored,status:"failed"}]};
 assert.deepEqual(requireVerifiedHistory(valid),valid.historyRuns);
 for(const patch of [{failed_run:false},{failed_job:false},{historyRuns:[]},{historyRuns:[{id:stage,status:"success"},{id:stage,status:"failed"}]},{historyRuns:[{id:stage,status:"success"},{id:restored,status:"success"}]}])assert.throws(()=>requireVerifiedHistory({...valid,...patch}),/receipt_classes_missing/);
 assert.throws(()=>previewGrant({...q,request_id:"original-routing-preview-history-20261203"}));
});

test("policy comparison discloses boolean only and preserves old deployment on mismatch",async()=>{
 for(const v of [null,{}, {policy_matches:"true"},{policy_matches:true,digest:"secret"}])assert.throws(()=>validatePolicyComparison(v));
 const f=fixture({mismatch:true}),r=await previewOriginalVersion(q,f.options);assert.equal(r.archive_policy_matches,false);assert.equal(r.preview_passed,false);assert.equal(r.failure,"archived_policy_mismatch");assert.equal(r.restored_verified,true);assert.equal(r.activated,false);
 const g=fixture(),ok=await previewOriginalVersion(q,g.options);assert.equal(ok.archive_policy_matches,true);
 assert.throws(()=>previewGrant({...q,request_id:"original-routing-preview-receipts-20261203"}));
});

test("API capability measurement is scoped, bounded and never exports values",async()=>{
 const slug="gh/Example/Build",projectId="11111111-1111-4111-8111-111111111111",run="22222222-2222-4222-8222-222222222222",rev="a".repeat(40);
 const item={id:run,project_slug:slug,vcs:{revision:rev}};
 const params={request_id:"private",project_id:"private",source_repository:"private",source_ref:"private",source_sha:"private",build_target:"private",build_profile:"private",run_central_build:true};
 const read=(patch={})=>async path=>path.endsWith("/pipeline")?{items:[item]}:path.includes("/api/v3/")?{data:{id:run,references:{project:{id:projectId}},attributes:{phase:"ended",current_outcome:"failed"}}}:{...item,trigger:{type:"api"},trigger_parameters:params,...patch};
 const checkIdentity=async(id,status)=>id===run&&status==="failed";
 const good=await inspectApiParameterAvailability({slug,projectId,get:read(),checkIdentity});
 assert.equal(good.all_required_types,1);assert.equal(good.verified_terminal_api,1);assert.equal(good.source_provenance_verified,false);assert.ok(!JSON.stringify(good).includes("private"));assert.ok(!JSON.stringify(good).includes(run));
 const missing=await inspectApiParameterAvailability({slug,projectId,get:read({trigger_parameters:undefined}),checkIdentity});assert.equal(missing.missing,1);assert.equal(missing.all_required_types,0);
 const wrong=await inspectApiParameterAvailability({slug,projectId,get:read({trigger_parameters:{...params,run_central_build:1}}),checkIdentity});assert.equal(wrong.invalid,1);
 const push=await inspectApiParameterAvailability({slug,projectId,get:read({trigger:{type:"webhook"}}),checkIdentity});assert.equal(push.api,0);
 await assert.rejects(inspectApiParameterAvailability({slug,projectId,get:read({project_slug:"gh/Example/Other"}),checkIdentity}),/receipt_pipeline_identity/);
 await assert.rejects(inspectApiParameterAvailability({slug,projectId,get:read(),checkIdentity:async()=>false}),/receipt_bridge_parity/);
});

import {policyPreview,policyPreviewGrant,grant as policyUpload} from "../deploy/public/original-policy-upload.mjs";
test("policy clone grant is fixed and distinct from historical preview",()=>{
 assert.equal(policyPreviewGrant(policyPreview),policyPreview);
 for(const k of Object.keys(policyPreview))assert.throws(()=>policyPreviewGrant({...policyPreview,[k]:"wrong"}));
 assert.throws(()=>policyPreviewGrant({...policyPreview,activate:true}));
 assert.throws(()=>previewGrant(policyPreview));
});
function policyFixture(patch={}){
 const q=policyPreview,base=fixture();let id=q.baseline_deployment,versions=[{version_id:q.baseline_version,percentage:100}],writes=[];
 const get=async(path,body)=>{
  if(path==="/deployments?per_page=1")return {deployments:[{id,versions}]};
  if(path==="/versions?per_page=1")return {items:[{id:q.uploaded_version}]};
  if(path==="/deployments"){writes.push(body);id=writes.length===1?stage:restored;versions=body.versions;return {id};}
  if(path.startsWith("/versions/")){
   const k=path.slice(10),v=meta(k);
   if(k!==q.baseline_version)v.annotations["workers/tag"]=q.source_sha;
   if(k===q.uploaded_version)v.annotations["workers/message"]=policyUpload.request_id;
   v.resources.script={etag:patch.changedCode&&k===q.uploaded_version?"b".repeat(64):"a".repeat(64)};return v;
  }
  return base.options.get(path,body);
 };
 return {writes,options:{...base.options,get,preview:async(_,e)=>{const s={...policy,bound_route_count:patch.unbound?0:5};e.comparison({policy_matches:!patch.badDigest});e.policy(s);return {policy:validatePolicySummary(s),reads:{runs:2}};}}};
}
test("exact bound policy clone preview restores old-only lease",async()=>{
 const f=policyFixture(),r=await previewOriginalVersion(policyPreview,f.options);assert.equal(r.preview_passed,true);assert.equal(r.restored_verified,true);assert.equal(r.candidate_policy_matches,true);assert.equal(r.policy.bound_route_count,5);assert.equal(r.activated,false);assert.deepEqual(f.writes.map(x=>x.versions),[[{version_id:policyPreview.baseline_version,percentage:100},{version_id:policyPreview.uploaded_version,percentage:0}],[{version_id:policyPreview.baseline_version,percentage:100}]]);
});
test("policy clone denies changed executable before mutation; wrong digest or unbound routes restore",async()=>{
 const bad=policyFixture({changedCode:true});await assert.rejects(previewOriginalVersion(policyPreview,bad.options),/policy_clone_code_changed/);assert.equal(bad.writes.length,0);
 for(const patch of [{badDigest:true},{unbound:true}]){const f=policyFixture(patch),r=await previewOriginalVersion(policyPreview,f.options);assert.equal(r.preview_passed,false);assert.equal(r.restored_verified,true);assert.equal(f.writes.length,2);}
});

import {verifyCibridgeAcceptanceSummary,inspectCibridgeAcceptance} from "../deploy/public/receipt-fixtures.mjs";
const testHash=v=>createHash("sha256").update(v).digest("hex");
const receiptPin={label:"synthetic",recipe:testHash("recipe"),request:testHash("request"),status:"success"};
const receiptSource={source_commit:"source",source_tree:"tree",source_subtree:"subtree",image:"image"};
const receiptStages=["stage_standard","stage_mcp","standard_lock","mcp_lock","combined_install","combined_check","combined_bundle","public_bundle","combined_scheduled_fixture","public_session_fixture","public_persistence_fixture","standard_install","standard_check","standard_bundle","standard_scheduled_fixture","mcp_install","mcp_check"];
const receiptBody=()=>({schema_version:1,scope:"cibridge-central-acceptance-only",recipe_sha:"recipe",request_id:"request",...receiptSource,status:"passed",stage:"complete",
 node:"v22.23.5",npm:"10.9.9",checks:{credentials:true,mounts:true,network:true,nonroot:true,privileges:true,resources:true},
 stages:receiptStages.map(id=>({id,status:"passed",exit_code:0})),locks:[
 {edition:"combined",packages:247,lock_sha256:"d785f836405798f1c4a84081dcc0fd2e6290c10c799794d3348208b7d7f343e3"},
 {edition:"standard",packages:157,lock_sha256:"785fc754bb2915bb5df3c4dfafa27e1e6afd673036809eb7032a1449303c4125"},
 {edition:"mcp",packages:40,lock_sha256:"d30e6bc60fc48551fcd468cffa1a62ccb221991d821748985605cf380e7ab7bf"}],
 cache:{files:338,bytes:146234410,sha256:"a".repeat(64)},deployment_performed:false,dependency_audit:"not_run",live_scheduled_delivery:"not_run",browser_acceptance:"not_run"});
test("Cibridge terminal summary checks all exact identities and all 17 stages",()=>{
 const e=receiptBody();assert.equal(verifyCibridgeAcceptanceSummary(e,receiptPin,receiptSource).stage_count,17);
 for(const key of ["recipe_sha","request_id","source_commit","source_tree","source_subtree","image","node","status","checks","stages","locks","cache","deployment_performed","live_scheduled_delivery"]){
  const v=receiptBody();v[key]="wrong";assert.throws(()=>verifyCibridgeAcceptanceSummary(v,receiptPin,receiptSource));
 }
 const bad=receiptBody();bad.stages[3].exit_code=1;assert.throws(()=>verifyCibridgeAcceptanceSummary(bad,receiptPin,receiptSource));
});
test("Cibridge terminal receipt rejects missing exact provider match before reading artifacts",async()=>{
 const p={...receiptPin,workflow:"b".repeat(64),job:"c".repeat(64)};
 await assert.rejects(inspectCibridgeAcceptance({slug:"gh/Example/Repo",projectId:"11111111-1111-4111-8111-111111111111",get:async()=>({items:[],next_page_token:null}),checkRun:()=>{throw Error("unexpected");},read:()=>{throw Error("unexpected");},rpc:()=>{throw Error("unexpected");},pin:p,source:receiptSource}),/receipt_cibridge_not_found/);
});

import {refreshPreview,refreshPreviewGrant,refreshGrant} from "../deploy/public/original-policy-upload.mjs";
test("refreshed preview grant binds exact upload and known restoration lease",()=>{
 assert.equal(refreshPreviewGrant(refreshPreview),refreshPreview);
 for(const k of Object.keys(refreshPreview))assert.throws(()=>refreshPreviewGrant({...refreshPreview,[k]:"wrong"}));
 assert.throws(()=>refreshPreviewGrant({...refreshPreview,force:true}));
});
function refreshedFixture(patch={}){
 const q=refreshPreview,old=originalBaseline.version;let id=q.baseline_deployment,versions=[{version_id:old,percentage:100}],stageWrites=0,restores=[];
 const get=async(path,body)=>{
  if(path==="/deployments?per_page=1")return {deployments:[{id,versions}]};
  if(path==="/versions?per_page=1")return {items:[{id:q.uploaded_version}]};
  if(path==="/deployments"){stageWrites++;id=stage;versions=body.versions;return {id};}
  if(path.startsWith("/versions/")){
   const k=path.slice(10),v=meta(k);
   if(k!==old)v.annotations["workers/tag"]=q.source_sha;
   if(k===q.uploaded_version)v.annotations["workers/message"]=refreshGrant.request_id;
   if(k===refreshGrant.uploaded_version)v.annotations["workers/message"]=patch.priorDrift?"wrong":policyUpload.request_id;
   v.resources.script={etag:patch.codeDrift&&k===q.uploaded_version?"b".repeat(64):"a".repeat(64)};return v;
  }
  return fixture().options.get(path,body);
 };
 const restore=async force=>{restores.push(force);if(patch.unknown)throw Error("restore_outcome_unknown");if(!force&&!patch.standard){if(patch.foreign)id=foreign;return {id:null,expected_secret_change:true};}id=restored;versions=[{version_id:old,percentage:100}];return {id,expected_secret_change:false};};
 const options={get,restore,current:()=>{},verify:async()=>{},before:async()=>({}),after:async()=>{},preview:async(_,e)=>{const s={...policy,route_count:6,registered_route_count:6,bound_route_count:6,shared_main_route_count:patch.badCount?0:1};e.policy(s);e.comparison({policy_matches:!patch.badDigest});return {policy:validatePolicySummary(s),reads:{web_mcp_scope_parity:true}};}};
 return {options,restores,stageWrites:()=>stageWrites};
}
test("refreshed preview verifies six routes, restores after known single secret change",async()=>{
 const f=refreshedFixture(),r=await previewOriginalVersion(refreshPreview,f.options);assert.equal(r.preview_passed,true);assert.equal(r.restored_verified,true);assert.equal(r.force_used,true);assert.equal(r.activated,false);assert.deepEqual(f.restores,[false,true]);assert.equal(f.stageWrites(),1);
 const g=refreshedFixture({standard:true});assert.equal((await previewOriginalVersion(refreshPreview,g.options)).restored_verified,true);assert.deepEqual(g.restores,[false]);
});
test("refresh preview fails closed on digest/count, code/lineage drift, and ambiguous restore",async()=>{
 for(const patch of [{priorDrift:true},{codeDrift:true}]){const f=refreshedFixture(patch);await assert.rejects(previewOriginalVersion(refreshPreview,f.options));assert.equal(f.stageWrites(),0);assert.equal(f.restores.length,0);}
 for(const patch of [{badCount:true},{badDigest:true}]){const f=refreshedFixture(patch),r=await previewOriginalVersion(refreshPreview,f.options);assert.equal(r.preview_passed,false);assert.equal(r.restored_verified,true);}
 for(const patch of [{foreign:true},{unknown:true}]){const f=refreshedFixture(patch),r=await previewOriginalVersion(refreshPreview,f.options);assert.equal(r.restored_verified,false);assert.equal(r.manual_inspection_required,true);assert.deepEqual(f.restores,[false]);}
});
