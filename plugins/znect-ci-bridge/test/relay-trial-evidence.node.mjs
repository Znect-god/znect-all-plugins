import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {assertExpiredInbox,verifyTrialInbox,verifyTrialReport,verifyReportCreation} from "../deploy/public/relay-trial-evidence.mjs";
const hash=s=>createHash("sha256").update(s).digest("hex");
const run="11111111-1111-4111-8111-111111111111",workflow="22222222-2222-4222-8222-222222222222",recipe="a".repeat(40),source="b".repeat(40),start="2026-12-03T12:54:12.977Z",end="2026-12-04T12:54:12.977Z",now=Date.parse(start)+600000;
const product={id:"bridge",repository:"Example/Bridge",source_ref:"current",source_path:"plugins/bridge"};
const policyRaw=JSON.stringify({version:1,destination:{repository:"Example/Private",branch:"reports"},routes:[{id:"central-main",project_id:"build",connection_id:"circleci",recipe_repository:"Example/Build",targets:["acceptance"],branch_prefixes:[],branches:["main"],mode:"observed",recipe_bindings:[{recipe_sha:recipe,source_sha:source,target:"acceptance",product}]}]});
const q={version:1,request_id:"trial-acceptance",route_id:"central-main",target:"acceptance",recipe_sha:recipe,recipe_branch:"main",source_sha:source,product_id:product.id,source_repository:product.repository,source_ref:product.source_ref,source_path:product.source_path,run_id:run,expires_at:end,not_before:start};
const pin={requestId:q.request_id,routeId:q.route_id,requestHash:hash(JSON.stringify(q)),runHash:hash(run),workflowHash:hash(workflow),notBefore:start,expires:end};
const inboxRaw=JSON.stringify(q);
const d={schema_version:2,kind:"configured_ci_diagnostic",request_id:q.request_id,route_id:q.route_id,target:q.target,project_id:"build",connection_id:"circleci",requested_product_id:product.id,requested_source_repository:product.repository,requested_source_ref:product.source_ref,requested_source_path:product.source_path,product_binding_kind:"operator_recipe_pin",recipe_repository:"Example/Build",recipe_sha:recipe,recipe_branch:"main",requested_source_sha:source,run_id:run,status:"success",provider_phase:"ended",data_trust:"untrusted_ci_output",source_sha_verified:false,provenance_verified:false,raw_logs_included:false,read_only_circleci:true,diagnostics_status:"partial",diagnostics_partial:true,workflows:[{id:workflow,status:"success",jobs_observed:1,failed_jobs:[]}]};
const verify=x=>verifyTrialReport({policyRaw,inboxRaw,reportRaw:JSON.stringify(x),observedAt:now,pin});
test("prior inbox must be expired and well formed, including future windows",()=>{
 assert.equal(assertExpiredInbox(JSON.stringify({not_before:start,expires_at:end}),Date.parse(end)),true);
 for(const x of [{not_before:start,expires_at:end},{not_before:end,expires_at:"2026-12-05T12:54:12.977Z"},{not_before:"bad",expires_at:start},{not_before:end,expires_at:start}])assert.throws(()=>assertExpiredInbox(JSON.stringify(x),now));
});
test("prepared inbox exact hash is stable across formatting and member order",()=>{
 const r=verifyTrialInbox(policyRaw,JSON.stringify(Object.fromEntries(Object.entries(q).reverse()),null,2),now,pin);assert.equal(r.request_hash,pin.requestHash);
 for(const patch of [{run_id:workflow},{source_sha:recipe},{expires_at:start},{request_id:"other-acceptance"},{extra:true}])assert.throws(()=>verifyTrialInbox(policyRaw,JSON.stringify({...q,...patch}),now,pin));
 assert.throws(()=>verifyTrialInbox(policyRaw,inboxRaw,Date.parse(end),pin));
});
test("report identity is verified separately from real Cron delivery",()=>{
 const r=verify(d);assert.equal(r.report_identity_verified,true);assert.equal(r.scheduled_delivery_verified,false);assert.equal(r.source_provenance_verified,false);assert.equal(r.diagnostics_status,"partial");assert.ok(!JSON.stringify(r).includes(run));assert.ok(!JSON.stringify(r).includes(workflow));
});
test("mismatched report, false provenance, raw data or wrong workflow fail",()=>{
 for(const patch of [{run_id:workflow},{requested_product_id:"other"},{recipe_sha:source},{source_sha_verified:true},{provenance_verified:true},{raw_logs_included:true},{status:"failed"},{raw_log:"secret"},{workflows:[{...d.workflows[0],id:run}]},{workflows:[{...d.workflows[0],failed_jobs:[{}]}]}])assert.throws(()=>verify({...d,...patch}));
});
test("partial and unavailable diagnostics never become complete",()=>{
 for(const code of ["provider_unavailable","diagnostics_legacy_workflows_pagination","diagnostics_network_budget"])assert.equal(verify({...d,diagnostics_status:"unavailable",diagnostics_error:code,workflows:[]}).diagnostics_status,"unavailable");
 assert.equal(verify({...d,workflows:[{...d.workflows[0],status:"succeeded"}]}).report_identity_verified,true);
 assert.throws(()=>verify({...d,diagnostics_status:"unavailable",diagnostics_error:"provider_unavailable"}));
 assert.throws(()=>verify({...d,diagnostics_status:"available",diagnostics_partial:false,workflows:[]}));
 assert.throws(()=>verify({...d,diagnostics_error:"provider_unavailable"}));
 assert.throws(()=>verify({...d,diagnostics_status:"unavailable",diagnostics_error:"untrusted text",workflows:[]}));
});
test("only a single create-only report commit on the exact request parent qualifies",()=>{
 const path="ci-reports/v2/central-main/trial-acceptance.json",parent="c".repeat(40),commit={sha:"d".repeat(40),parents:[{sha:parent}],files:[{filename:path,status:"added"}]};
 const args={reportCommit:commit,previousHead:parent,requestCommit:parent,reportPath:path};
 assert.equal(verifyReportCreation(args).scheduled_delivery_verified,false);
 for(const p of [{previousHead:recipe},{reportCommit:{...commit,parents:[{sha:recipe}]}},{reportCommit:{...commit,files:[{filename:path,status:"modified"}]}},{reportCommit:{...commit,files:[...commit.files,{filename:"other",status:"added"}]}}])assert.throws(()=>verifyReportCreation({...args,...p}));
});
