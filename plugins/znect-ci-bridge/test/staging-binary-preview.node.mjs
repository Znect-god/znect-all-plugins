import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {SOURCE,BASE,TRIAL,GRANT,NOT_BEFORE,requireElapsed,REVIEW_DOCS,PEER_OPERATOR_BLOBS,REVIEWED_CLIENT_BLOBS,verifySourceDelta,validateBatchReceipt,parseGrant,binaryFingerprint,moduleBytes,previewBinary,cloud} from "../deploy/public/staging-binary-preview.mjs";
import {stagingConfig} from "../deploy/public/oauth-staging-create.mjs";
const next=TRIAL.version,stage="22345678-1234-4321-8765-123456789abc",restore="32345678-1234-4321-8765-123456789abc",bytes=Buffer.from("export default {}");
function version(id,enabled=false){const cfg=stagingConfig("/fixture/src/public-worker.ts");return {id,annotations:{"workers/tag":SOURCE,"workers/message":enabled?TRIAL.message:"e9-staging-corroboration-upload-20261206-01"},resources:{bindings:[...Object.entries(cfg.vars).map(([name,text])=>({name,type:"plain_text",text:name==="ZNECT_PUBLIC_SOURCE_SHA"?SOURCE:text})),{name:"PUBLIC_SESSION_KEY",type:"secret_text"},...cfg.durable_objects.bindings.map((b,i)=>({...b,type:"durable_object_namespace",namespace_id:String(i+1).repeat(32)})),...cfg.ratelimits.map(b=>({...b,type:"ratelimit"})),...(enabled?[{name:"PUBLIC_ARTIFACT_DOWNLOADS",type:"plain_text",text:"true"}]:[])],script_runtime:{migration_tag:"public-v2",compatibility_flags:cfg.compatibility_flags,compatibility_date:cfg.compatibility_date}}};}
function batchReceipt(){
 return {receipt_version:2,request_id:GRANT.request_id,source_sha:SOURCE,transport:"web-rest+mcp-protocol",direct_chat_http:false,complete:true,cleanup:"confirmed",
  checks:Object.fromEntries(["health","anonymous_denied","session","scope","wrong_mode","foreign_scope","runs","mcp_catalog","mcp_wrong_mode","apk_binary_preview","existing_artifact_size_census","repeat_authenticated_read"].map(k=>[k,true])),
  evidence:{apk_trial:{job_sha256:"975b9b989a3f9219d60995566cedd27b9e930547f9023e937ca6ad6e29a37ffb",workflow_sha256:"12e938b3ad37cc07827762afe85743539e8b0e236788fb4647f058461005a0d3",path_sha256:"6ee56501276bd5958a3f217282e6f19be9610c0c8c9cc5ffdad039f0b47b7099",execution:0,provider_oracle_match:true,scope:"isolated_zero_traffic_rest_resume_only",native_tested_this_run:false,rest_prefix_bytes:1048593,rest_resumed_bytes:48962243-1048593,rest_sha256:"2a4a2e16bdf4d0494b0b459991677efb58a48f20b2258afe0496e240a92b1c7d",rest_resume_http:206,changed_validator_http:409,ordinary_route_disabled_http:404,wrong_mode_http:401,foreign_scope_http:404,client_requests:6,raw_bytes_persisted:false,actual_browser_disk_tested:false},
  size_census:{scope:"exact_existing_job_size_census",job_sha256:"87e3323846f0d33ac06d4214f8f9e1684d15685fe7a8af5ecf7586e7b839e5f7",discovery:"exact_prior_provider_status",exact_job_found:true,run_details_read:0,complete_observed_view:true,provider_pagination_verified:true,provider_catalog_complete:false,coverage:"provider_pagination_end_observed",web_mcp_pages_identical:null,wrong_snapshot_http:null,download_authority:false,bytes_downloaded:0,snapshot:"a".repeat(64),source_observed_rows:308,observed_rows:308,safe_observed_total:308,excluded_rows:0,pages:8,descriptors_observed:308,size_census:{scope:"observed_known_sizes_only",rows:308,known_size_rows:0,unknown_size_rows:308,known_multi_gb_rows:0,above_transfer_cap_rows:0,eligible_multi_gb_rows:0,max_known_size_bytes:null,candidates:[],multi_gb_transfer_tested:false,artifact_bytes_downloaded:0,download_authority:false}}}};
}

function fixture({drift=false,fail=false,competing=false,wrongBytes=false,readFailures=0,readError="cloud_http_404",wrongProvenance=false,wrongTrialProvenance=false,wrongLatest=false,wrongDigest=false,wrongReceipt=false,wrongCensus=false}={}){
 let id=BASE.deployment,rows=[{version_id:BASE.version,percentage:100}],latest=wrongLatest?BASE.version:next;const writes=[],probes=[],old=version(BASE.version),newVersion=version(next,true);
 if(wrongProvenance)old.annotations["workers/message"]="wrong";if(wrongTrialProvenance)newVersion.annotations["workers/message"]="wrong";
 if(drift)newVersion.resources.bindings.find(b=>b.name==="PUBLIC_SESSION_STORE").namespace_id="9".repeat(32);
 const get=async(p,b)=>{
  if(p==="/deployments?per_page=1")return {deployments:[{id,versions:rows}]};
  if(p==="/versions?per_page=1")return {items:[{id:latest}]};
  if(p==="/versions/"+BASE.version)return old;if(p==="/versions/"+next){if(readFailures-->0)throw Error(readError);return newVersion;}
  if(p==="/module/"+BASE.version||p==="/module/"+next){const v=p.endsWith(next)?newVersion:old;return {...v,modules:[{name:"index.js",content_base64:(wrongBytes&&v.id===next?Buffer.from("changed"):bytes).toString("base64")} ]};}
  if(p==="/subdomain")return {enabled:true,previews_enabled:false};if(p==="/schedules")return {schedules:[]};
  if(p==="/deployments"&&b){rows=b.versions;id=rows.length===2?stage:restore;writes.push(rows.map(x=>[x.version_id,x.percentage]));return {id};}
  throw Error("unexpected_path");
 };
 const accept=async()=>{if(competing)id=restore;const r=batchReceipt();r.complete=!fail;r.evidence.apk_trial.provider_oracle_match=!fail;if(wrongReceipt)r.evidence.apk_trial.scope="isolated_zero_traffic_binary_trial";if(wrongCensus)r.evidence.size_census=null;return r;};
 return {opts:{get,current:()=>{},verify:async()=>{},probe:async(v,s)=>probes.push([v,s]),accept,expectedModuleSha:wrongDigest?"0".repeat(64):createHash("sha256").update(bytes).digest("hex")},writes,probes};
}
const receiptMutations=[
 r=>r.evidence.apk_trial.job_sha256="b".repeat(64),
 r=>r.evidence.apk_trial.workflow_sha256="b".repeat(64),
 r=>r.evidence.apk_trial.path_sha256="b".repeat(64),
 r=>r.evidence.apk_trial.execution=1,
 r=>delete r.evidence.apk_trial.rest_sha256,
 r=>r.evidence.apk_trial.rest_sha256="b".repeat(64),
 r=>r.evidence.apk_trial.rest_resumed_bytes--,
 r=>r.evidence.apk_trial.rest_prefix_bytes++,
 r=>r.evidence.apk_trial.client_requests=7,
 r=>r.evidence.apk_trial.raw_bytes_persisted=true,
 r=>r.evidence.apk_trial.foreign_scope_http=200,
 r=>r.evidence.apk_trial.native_bytes=1,
 r=>r.checks.repeat_authenticated_read=false,
 r=>r.cleanup="unconfirmed",
 r=>r.request_id="stale",
 r=>r.failure={code:"http_429"},
 r=>r.evidence.size_census.job_sha256="b".repeat(64),
 r=>r.evidence.size_census.observed_rows=307,
 r=>r.evidence.size_census.pages=7,
 r=>r.evidence.size_census.provider_catalog_complete=true,
 r=>r.evidence.size_census.web_mcp_pages_identical=true,
 r=>r.evidence.size_census.size_census.unknown_size_rows=307,
 r=>r.evidence.size_census.size_census.max_known_size_bytes=0,
 r=>r.evidence.size_census.size_census.eligible_multi_gb_rows=1,
 r=>r.evidence.size_census.size_census.download_authority=true,
 r=>r.evidence.size_census.size_census.artifact_bytes_downloaded=1,
 r=>r.evidence.size_census.size_census.candidates=[{path_sha256:"a".repeat(64),execution:0,size_bytes:2000000000}]
];
test("batch receipt requires byte proof, scope, cleanup and consistent bounded size census",()=>{
 assert.equal(validateBatchReceipt(batchReceipt()),true);
 for(const mutate of receiptMutations){const r=batchReceipt();mutate(r);assert.throws(()=>validateBatchReceipt(r),/binary_acceptance_failed/);}
 const r=batchReceipt(),z=r.evidence.size_census.size_census;
 Object.assign(z,{known_size_rows:3,unknown_size_rows:305,known_multi_gb_rows:3,above_transfer_cap_rows:1,eligible_multi_gb_rows:2,max_known_size_bytes:3000000001,candidates:[{path_sha256:"a".repeat(64),execution:0,size_bytes:3000000000},{path_sha256:"b".repeat(64),execution:1,size_bytes:2000000000}]});
 assert.equal(validateBatchReceipt(r),true);
 z.candidates.reverse();assert.throws(()=>validateBatchReceipt(r),/binary_acceptance_failed/);
});
test("do not admit before the full cooldown window",()=>{assert.throws(()=>requireElapsed(NOT_BEFORE-1),/rate_limit_observation_window/);assert.throws(()=>requireElapsed(NaN),/rate_limit_observation_window/);assert.doesNotThrow(()=>requireElapsed(NOT_BEFORE));});
test("source delta admits only exact audited E8 document blobs",()=>{
 const docs=Object.keys(REVIEW_DOCS),peers=Object.keys(PEER_OPERATOR_BLOBS),clients=Object.keys(REVIEWED_CLIENT_BLOBS),read=p=>REVIEW_DOCS[p]??PEER_OPERATOR_BLOBS[p]??REVIEWED_CLIENT_BLOBS[p];
 assert.doesNotThrow(()=>verifySourceDelta([".github/znect-cloudflare-request.json",...docs,...peers,...clients],read));
 for(const path of clients)assert.throws(()=>verifySourceDelta([...docs,...peers,...clients],p=>p===path?"0".repeat(40):read(p)),/reviewed_client_changed/);
 for(const path of peers)assert.throws(()=>verifySourceDelta([...docs,...peers],p=>p===path?"0".repeat(40):read(p)),/peer_operator_changed/);
 for(const path of ["plugins/znect-ci-bridge/src/security.ts","plugins/znect-ci-bridge/LICENSE.md","plugins/znect-ci-bridge/TECHNOLOGY_CATALOG.json","plugins/znect-ci-bridge/package-lock.json","plugins/znect-ci-bridge/documentation/new.md"])assert.throws(()=>verifySourceDelta([...docs,path],read),/source_changed/);
 for(const path of docs)assert.throws(()=>verifySourceDelta(docs,p=>p===path?"0".repeat(40):read(p)),/review_doc_changed/);
 assert.throws(()=>verifySourceDelta(docs,()=>undefined),/review_doc_changed/);
});
test("fresh exact reuse grant and one binary flag",()=>{assert.equal(parseGrant(GRANT),GRANT);for(const q of [{...GRANT,baseline_version:next},{...GRANT,trial_version:BASE.version},{...GRANT,worker:"production"},{...GRANT,request_id:TRIAL.message}])assert.throws(()=>parseGrant(q),/grant_denied/);assert.equal(binaryFingerprint(version(BASE.version),false),binaryFingerprint(version(next,true),true));assert.throws(()=>binaryFingerprint(version(next,true),false));assert.throws(()=>moduleBytes({...version(BASE.version),modules:[{name:"other.js",content_base64:"YQ=="}]},BASE.version));});
test("reuse identical verified module with zero-percent allocation and restoration, no upload",async()=>{const f=fixture();const r=await previewBinary(f.opts);assert(r.preview_passed&&r.restored_verified&&!r.activated&&r.uploaded_version===null&&r.reused_version===next);assert.deepEqual(f.writes,[[[BASE.version,100],[next,0]],[[BASE.version,100]]]);assert(f.probes.some(x=>x[0]===next&&x[1]===405));});
test("reject changed baseline, trial provenance, latest, bindings or digest before write",async()=>{for(const opts of [{wrongProvenance:true},{wrongTrialProvenance:true},{wrongLatest:true},{drift:true},{wrongBytes:true},{wrongDigest:true},{readFailures:1},{readFailures:1,readError:"cloud_http_403"}]){const f=fixture(opts);const r=await previewBinary(f.opts);assert(!r.preview_passed);assert.equal(f.writes.length,0);}});
test("restore owned zero-percent allocation even when binary acceptance fails",async()=>{const f=fixture({fail:true});const r=await previewBinary(f.opts);assert(!r.preview_passed&&r.restored_verified);assert.equal(f.writes.length,2);});
test("reject a full binary receipt when REST-only evidence was requested",async()=>{const f=fixture({wrongReceipt:true});const r=await previewBinary(f.opts);assert(!r.preview_passed&&r.restored_verified);assert.equal(f.writes.length,2);});
test("reject missing metadata-only census without losing REST evidence or rollback",async()=>{const f=fixture({wrongCensus:true});const r=await previewBinary(f.opts);assert(!r.preview_passed&&r.restored_verified);assert.equal(r.evidence.evidence.apk_trial.rest_resume_http,206);assert.equal(f.writes.length,2);});
test("do not allocate when preflight consumed the reserved testing window",async()=>{const f=fixture();let calls=0;f.opts.now=()=>calls++?120001:0;const r=await previewBinary(f.opts);assert.equal(r.failure,"preview_preflight_budget");assert.equal(f.writes.length,0);});
test("do not overwrite concurrent allocation",async()=>{const f=fixture({competing:true});const r=await previewBinary(f.opts);assert(!r.preview_passed&&!r.restored_verified&&r.manual_inspection_required);assert.equal(f.writes.length,1);});
test("adapter forbids nonstaging destinations and positive candidate allocation",async()=>{let calls=0;const get=cloud({account:"a".repeat(32),token:"fixture"},async()=>{calls++;return Response.json({success:true,result:{}});});for(const [p,b] of [["/subdomain",{}],["/module/"+stage,undefined],["/versions",new FormData()],["/versions/"+stage,undefined],["/deployments",{strategy:"percentage",versions:[{version_id:next,percentage:100}]}],["/deployments",{strategy:"percentage",versions:[{version_id:BASE.version,percentage:99},{version_id:next,percentage:1}]}]])await assert.rejects(get(p,b));assert.equal(calls,0);});

import {P2_UPLOAD,P2_UPLOAD_GRANT,P2_UPLOAD_PINS,parseP2UploadGrant,verifyP2UploadDelta,p2UploadCloud,uploadP2Inactive,DEADLINE_UPLOAD,DEADLINE_UPLOAD_GRANT,DEADLINE_UPLOAD_PINS,verifyDeadlineUploadDelta} from "../deploy/public/staging-binary-preview.mjs";
const p2next="42345678-1234-4321-8765-123456789abc";
function p2Fixture(o={}){
 const profile=o.profile||P2_UPLOAD,grant=profile===DEADLINE_UPLOAD?DEADLINE_UPLOAD_GRANT:P2_UPLOAD_GRANT;
 const old=version(BASE.version),trial=version(next,true);
 for(const [v,id,message] of [[old,profile.version,profile.message],[trial,p2next,grant.request_id]]){
  v.id=id;v.annotations={"workers/tag":profile.source,"workers/message":message};v.resources.bindings.find(b=>b.name==="ZNECT_PUBLIC_SOURCE_SHA").text=profile.source;
 }
 if(o.wrongProvenance)old.annotations["workers/message"]="wrong";if(o.drift)trial.resources.bindings.find(b=>b.name==="PUBLIC_SESSION_STORE").namespace_id="9".repeat(32);
 let latest=o.wrongLatest?p2next:old.id,attempts=0,reads=0;const writes=[],probes=[];
 const get=async(path,body)=>{
  if(path==="/deployments?per_page=1"){reads++;return {deployments:[{id:o.changedAllocation&&reads>2?"wrong":profile.deployment,versions:[{version_id:old.id,percentage:100}]}]};}
  if(path==="/versions?per_page=1")return {items:[{id:latest}]};
  if(path==="/subdomain")return {enabled:true,previews_enabled:false};
  if(path==="/schedules")return {schedules:[]};
  if(path==="/versions/"+old.id)return old;
  if(path==="/versions/"+trial.id){if(attempts++<(o.readFailures||0))throw Error(o.readError||"cloud_http_404");return trial;}
  if(path==="/module/"+old.id||path==="/module/"+trial.id){const v=path.endsWith(trial.id)?trial:old;return {...v,modules:[{name:"index.js",content_base64:(o.wrongBytes&&v===trial?Buffer.from("changed"):bytes).toString("base64")}]};}
  if(path==="/versions"&&body){writes.push(path);if(o.unknown)throw Error("cloud_outcome_unknown");const m=JSON.parse(await body.get("metadata").text());assert.equal(m.bindings_inherit,"strict");assert.equal(m.bindings.filter(b=>b.type!=="inherit").length,1);assert.equal(m.bindings.find(b=>b.name==="PUBLIC_ARTIFACT_DOWNLOADS").text,"true");assert.deepEqual(Buffer.from(await body.get("index.js").arrayBuffer()),bytes);latest=trial.id;return {id:trial.id};}
  throw Error("unexpected_path");
 };
 return {writes,probes,opts:{profile,get,current:()=>{},verify:async()=>{},probe:async()=>probes.push(true),expectedSha:o.wrongDigest?"0".repeat(64):createHash("sha256").update(bytes).digest("hex"),expectedBytes:bytes.length}};
}
test("P2 upload-only exact grant and source delta",()=>{
 assert.equal(parseP2UploadGrant(P2_UPLOAD_GRANT),P2_UPLOAD_GRANT);
 for(const q of [{...P2_UPLOAD_GRANT,request_id:GRANT.request_id},{...P2_UPLOAD_GRANT,baseline_version:BASE.version},{...P2_UPLOAD_GRANT,trial_version:p2next},{...P2_UPLOAD_GRANT,module_sha256:"0".repeat(64)}])assert.throws(()=>parseP2UploadGrant(q),/grant_denied/);
 const names=[...Object.keys(P2_UPLOAD_PINS),".github/znect-cloudflare-request.json","plugins/znect-ci-bridge/deploy/public/staging-binary-preview.mjs","plugins/znect-ci-bridge/test/staging-binary-preview.node.mjs"];
 assert.doesNotThrow(()=>verifyP2UploadDelta(names,p=>P2_UPLOAD_PINS[p]));
 assert.throws(()=>verifyP2UploadDelta([...names,"plugins/znect-ci-bridge/src/public-worker.ts"],p=>P2_UPLOAD_PINS[p]),/source_changed/);
 assert.throws(()=>verifyP2UploadDelta(names,p=>"0".repeat(40)),/reviewed_delta_changed/);
});
test("P2 upload copies exact active module with only one added flag and no deployment",async()=>{const f=p2Fixture();const r=await uploadP2Inactive(f.opts);assert(r.complete&&r.resources_verified&&r.allocation_unchanged&&!r.activated&&!r.production_changed);assert.equal(r.uploaded_version,p2next);assert.deepEqual(f.writes,["/versions"]);assert.equal(f.probes.length,3);});
test("P2 reject wrong provenance/latest/module before upload",async()=>{for(const o of [{wrongProvenance:true},{wrongLatest:true},{wrongDigest:true}]){const f=p2Fixture(o);assert(!(await uploadP2Inactive(f.opts)).complete);assert.equal(f.writes.length,0);}});
test("P2 retry exact transient read only, no duplicate upload",async()=>{const f=p2Fixture({readFailures:2});assert((await uploadP2Inactive(f.opts)).complete);assert.deepEqual(f.writes,["/versions"]);});
test("P2 reject bad module/resource/authorization, exhausted reads and allocation drift",async()=>{for(const o of [{wrongBytes:true},{drift:true},{readFailures:5},{readFailures:1,readError:"cloud_http_403"},{changedAllocation:true},{unknown:true}]){const f=p2Fixture(o),r=await uploadP2Inactive(f.opts);assert(!r.complete&&r.manual_inspection_required);assert.deepEqual(f.writes,["/versions"]);}});
test("P2 upload adapter rejects deployment writes, unrelated IDs and repeat ambiguous POST",async()=>{
 let calls=0;const get=p2UploadCloud({account:"a".repeat(32),token:"fixture"},async()=>{calls++;throw Error("ambiguous");});
 for(const [path,body] of [["/deployments",{}],["/versions/"+BASE.version,undefined],["/module/"+p2next,undefined],["/subdomain",{}]])await assert.rejects(get(path,body),/path_denied/);
 assert.equal(calls,0);await assert.rejects(get("/versions",new FormData()),/cloud_outcome_unknown/);await assert.rejects(get("/versions",new FormData()),/path_denied/);assert.equal(calls,1);
});

import {P2_PROFILE,P2_TRIAL,P2_TRIAL_GRANT,P2_TRIAL_PINS,parseP2TrialGrant,verifyP2TrialDelta,DEADLINE_PROFILE,DEADLINE_TRIAL,DEADLINE_TRIAL_GRANT,DEADLINE_TRIAL_PINS,DEADLINE_NOT_BEFORE,requireDeadlineElapsed,parseDeadlineTrialGrant,verifyDeadlineTrialDelta} from "../deploy/public/staging-binary-preview.mjs";
function p2TrialFixture(o={}){
 const p=o.profile||P2_PROFILE,profile={...p,trial:{...p.trial,moduleBytes:bytes.length}},base=profile.base,trial=profile.trial;
 const old=version(BASE.version),candidate=version(next,true);
 for(const [v,id,message] of [[old,base.version,profile.baseMessage],[candidate,trial.version,trial.message]]){
  v.id=id;v.annotations={"workers/tag":profile.source,"workers/message":message};v.resources.bindings.find(b=>b.name==="ZNECT_PUBLIC_SOURCE_SHA").text=profile.source;
 }
 if(o.wrongProvenance)candidate.annotations["workers/message"]="wrong";
 let id=base.deployment,rows=[{version_id:base.version,percentage:100}],writes=[],probes=[];
 const get=async(path,body)=>{
  if(path==="/deployments?per_page=1")return {deployments:[{id,versions:rows}]};
  if(path==="/versions?per_page=1")return {items:[{id:o.wrongLatest?base.version:trial.version}]};
  if(path==="/subdomain")return {enabled:true,previews_enabled:false};
  if(path==="/schedules")return {schedules:[]};
  if(path==="/versions/"+base.version)return old;
  if(path==="/versions/"+trial.version)return candidate;
  if(path==="/module/"+base.version||path==="/module/"+trial.version){const v=path.endsWith(trial.version)?candidate:old;return {...v,modules:[{name:"index.js",content_base64:(o.wrongBytes&&v===candidate?Buffer.from("changed"):bytes).toString("base64")}]};}
  if(path==="/deployments"&&body){rows=body.versions;id=rows.length===2?stage:restore;writes.push(rows.map(x=>[x.version_id,x.percentage]));return {id};}
  throw Error("unexpected_path");
 };
 const accept=async()=>{if(o.competing)id=restore;const r=batchReceipt();r.source_sha=o.oldReceipt?SOURCE:profile.source;r.request_id=o.oldReceipt?GRANT.request_id:profile.grant.request_id;if(o.fail){r.complete=false;r.failure={code:"http_429"};}return r;};
 return {writes,probes,opts:{profile,get,current:()=>{},verify:async()=>{},probe:async(v,s)=>probes.push([v,s]),accept,expectedModuleSha:createHash("sha256").update(bytes).digest("hex")}};
}
test("P2 trial grant binds exact new inactive version, digest and reader",()=>{
 assert.equal(parseP2TrialGrant(P2_TRIAL_GRANT),P2_TRIAL_GRANT);
 for(const q of [{...P2_TRIAL_GRANT,request_id:GRANT.request_id},{...P2_TRIAL_GRANT,trial_version:TRIAL.version},{...P2_TRIAL_GRANT,module_sha256:"0".repeat(64)},P2_UPLOAD_GRANT])assert.throws(()=>parseP2TrialGrant(q),/grant_denied/);
 const names=[...Object.keys(P2_TRIAL_PINS),".github/znect-cloudflare-request.json","plugins/znect-ci-bridge/deploy/public/staging-binary-preview.mjs","plugins/znect-ci-bridge/test/staging-binary-preview.node.mjs"];
 assert.doesNotThrow(()=>verifyP2TrialDelta(names,p=>P2_TRIAL_PINS[p]));assert.throws(()=>verifyP2TrialDelta(names,p=>P2_UPLOAD_PINS[p]),/reviewed_delta_changed/);
});
test("P2 exact trial accepts only current receipt and restores zero-percent allocation",async()=>{const f=p2TrialFixture();const r=await previewBinary(f.opts);assert(r.preview_passed&&r.restored_verified&&!r.activated&&r.uploaded_version===null&&r.reused_version===P2_TRIAL.version);assert.deepEqual(f.writes,[[[P2_PROFILE.base.version,100],[P2_TRIAL.version,0]],[[P2_PROFILE.base.version,100]]]);});
test("P2 reject stale receipt and rate-limit failure while restoring own deployment",async()=>{for(const o of [{oldReceipt:true},{fail:true}]){const f=p2TrialFixture(o),r=await previewBinary(f.opts);assert(!r.preview_passed&&r.restored_verified);assert.equal(f.writes.length,2);}});
test("P2 reject provenance, latest, module mismatch before allocation",async()=>{for(const o of [{wrongProvenance:true},{wrongLatest:true},{wrongBytes:true}]){const f=p2TrialFixture(o),r=await previewBinary(f.opts);assert(!r.preview_passed);assert.equal(f.writes.length,0);}});
test("P2 competing allocation never overwritten",async()=>{const f=p2TrialFixture({competing:true}),r=await previewBinary(f.opts);assert(!r.preview_passed&&!r.restored_verified&&r.manual_inspection_required);assert.equal(f.writes.length,1);});
test("P2 adapter rejects all uploads and historical IDs, only exact zero-traffic body allowed",async()=>{let calls=0;const get=cloud({account:"a".repeat(32),token:"fixture"},async()=>{calls++;return Response.json({success:true,result:{}});},P2_PROFILE);for(const [path,body] of [["/versions",new FormData()],["/module/"+TRIAL.version,undefined],["/deployments",{strategy:"percentage",versions:[{version_id:P2_PROFILE.base.version,percentage:99},{version_id:P2_TRIAL.version,percentage:1}]}]])await assert.rejects(get(path,body));assert.equal(calls,0);await get("/deployments",{strategy:"percentage",versions:[{version_id:P2_PROFILE.base.version,percentage:100},{version_id:P2_TRIAL.version,percentage:0}]});assert.equal(calls,1);});

test("deadline upload admits only exact current grant and reviewed operator delta",()=>{
 assert.equal(parseP2UploadGrant(DEADLINE_UPLOAD_GRANT,DEADLINE_UPLOAD),DEADLINE_UPLOAD_GRANT);
 for(const q of [P2_UPLOAD_GRANT,{...DEADLINE_UPLOAD_GRANT,source_sha:P2_UPLOAD.source},{...DEADLINE_UPLOAD_GRANT,module_sha256:"0".repeat(64)},{...DEADLINE_UPLOAD_GRANT,activate:true}])assert.throws(()=>parseP2UploadGrant(q,DEADLINE_UPLOAD),/grant_denied/);
 const names=[...Object.keys(DEADLINE_UPLOAD_PINS),".github/znect-cloudflare-request.json",".github/workflows/znect-cloudflare-control.yml","plugins/znect-ci-bridge/deploy/public/staging-binary-preview.mjs","plugins/znect-ci-bridge/test/staging-binary-preview.node.mjs"];
 verifyDeadlineUploadDelta(names,p=>DEADLINE_UPLOAD_PINS[p]);
 assert.throws(()=>verifyDeadlineUploadDelta([...names,"plugins/znect-ci-bridge/src/security.ts"],p=>DEADLINE_UPLOAD_PINS[p]),/source_changed/);
 assert.throws(()=>verifyDeadlineUploadDelta(names,()=>"0".repeat(40)),/reviewed_delta_changed/);
});
test("deadline upload preserves exact allocation and copies module only once",async()=>{
 const f=p2Fixture({profile:DEADLINE_UPLOAD,readFailures:2}),r=await uploadP2Inactive(f.opts);
 assert(r.complete&&r.resources_verified&&r.allocation_unchanged&&!r.activated&&!r.production_changed);
 assert.equal(r.source_sha,DEADLINE_UPLOAD.source);assert.equal(r.baseline_version,DEADLINE_UPLOAD.version);assert.deepEqual(f.writes,["/versions"]);
 for(const o of [{wrongProvenance:true},{wrongLatest:true},{wrongDigest:true}]){const x=p2Fixture({profile:DEADLINE_UPLOAD,...o});assert(!(await uploadP2Inactive(x.opts)).complete);assert.equal(x.writes.length,0);}
});
test("deadline upload rejects unexpected changes and ambiguous writes without replay",async()=>{
 for(const o of [{wrongBytes:true},{drift:true},{readFailures:5},{readFailures:1,readError:"cloud_http_403"},{changedAllocation:true},{unknown:true}]){
  const f=p2Fixture({profile:DEADLINE_UPLOAD,...o}),r=await uploadP2Inactive(f.opts);
  assert(!r.complete&&r.manual_inspection_required);assert.deepEqual(f.writes,["/versions"]);
 }
 let calls=0;const get=p2UploadCloud({account:"a".repeat(32),token:"fixture"},async()=>{calls++;throw Error("ambiguous");},DEADLINE_UPLOAD);
 for(const [path,body] of [["/deployments",{}],["/versions/"+P2_UPLOAD.version,undefined],["/module/"+P2_UPLOAD.version,undefined],["/subdomain",{}]])await assert.rejects(get(path,body),/path_denied/);
 assert.equal(calls,0);await assert.rejects(get("/versions",new FormData()),/cloud_outcome_unknown/);await assert.rejects(get("/versions",new FormData()),/path_denied/);assert.equal(calls,1);
});

test("deadline trial admits only exact new inactive version and exact reviewed runtime",()=>{
 assert.equal(parseDeadlineTrialGrant(DEADLINE_TRIAL_GRANT),DEADLINE_TRIAL_GRANT);
 for(const q of [P2_TRIAL_GRANT,DEADLINE_UPLOAD_GRANT,{...DEADLINE_TRIAL_GRANT,trial_version:P2_TRIAL.version},{...DEADLINE_TRIAL_GRANT,module_sha256:"0".repeat(64)}])assert.throws(()=>parseDeadlineTrialGrant(q),/grant_denied/);
 const names=[...Object.keys(DEADLINE_TRIAL_PINS).filter(p=>p!==".github/workflows/znect-cloudflare-control.yml"),".github/znect-cloudflare-request.json","plugins/znect-ci-bridge/deploy/public/staging-binary-preview.mjs","plugins/znect-ci-bridge/test/staging-binary-preview.node.mjs"];
 verifyDeadlineTrialDelta(names,p=>DEADLINE_TRIAL_PINS[p]);assert.throws(()=>verifyDeadlineTrialDelta([...names,".github/workflows/znect-cloudflare-control.yml"],p=>DEADLINE_TRIAL_PINS[p]),/source_changed/);assert.throws(()=>verifyDeadlineTrialDelta(names,p=>p===".github/workflows/znect-cloudflare-control.yml"?"0".repeat(40):DEADLINE_TRIAL_PINS[p]),/reviewed_delta_changed/);assert.throws(()=>verifyDeadlineTrialDelta([...names,"plugins/znect-ci-bridge/src/security.ts"],p=>DEADLINE_TRIAL_PINS[p]),/source_changed/);assert.throws(()=>verifyDeadlineTrialDelta(names,()=>"0".repeat(40)),/reviewed_delta_changed/);
 assert.throws(()=>requireDeadlineElapsed(DEADLINE_NOT_BEFORE-1),/rate_limit_observation_window/);requireDeadlineElapsed(DEADLINE_NOT_BEFORE);
});
test("deadline trial accepts only current receipt and restores the original 100 percent allocation",async()=>{
 const p=DEADLINE_PROFILE,f=p2TrialFixture({profile:p}),r=await previewBinary(f.opts);
 assert(r.preview_passed&&r.restored_verified&&!r.activated&&r.uploaded_version===null&&r.reused_version===DEADLINE_TRIAL.version);
 assert.deepEqual(f.writes,[[[p.base.version,100],[p.trial.version,0]],[[p.base.version,100]]]);
 for(const o of [{oldReceipt:true},{fail:true}]){const x=p2TrialFixture({profile:p,...o}),r=await previewBinary(x.opts);assert(!r.preview_passed&&r.restored_verified);assert.equal(x.writes.length,2);}
});
test("deadline trial rejects historical bytes, provenance, resource changes and concurrent allocation",async()=>{
 const p=DEADLINE_PROFILE;
 for(const o of [{wrongProvenance:true},{wrongLatest:true},{wrongBytes:true}]){const f=p2TrialFixture({profile:p,...o}),r=await previewBinary(f.opts);assert(!r.preview_passed);assert.equal(f.writes.length,0);}
 const f=p2TrialFixture({profile:p,competing:true}),r=await previewBinary(f.opts);assert(!r.preview_passed&&!r.restored_verified&&r.manual_inspection_required);assert.equal(f.writes.length,1);
 let calls=0;const get=cloud({account:"a".repeat(32),token:"fixture"},async()=>{calls++;return Response.json({success:true,result:{}});},p);
 for(const [path,body] of [["/versions",new FormData()],["/module/"+P2_TRIAL.version,undefined],["/deployments",{strategy:"percentage",versions:[{version_id:p.base.version,percentage:99},{version_id:p.trial.version,percentage:1}]}]])await assert.rejects(get(path,body));
 assert.equal(calls,0);await get("/deployments",{strategy:"percentage",versions:[{version_id:p.base.version,percentage:100},{version_id:p.trial.version,percentage:0}]});assert.equal(calls,1);
});
