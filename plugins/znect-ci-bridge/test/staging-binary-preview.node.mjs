import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {SOURCE,BASE,TRIAL,GRANT,NOT_BEFORE,requireElapsed,REVIEW_DOCS,PEER_OPERATOR_BLOBS,verifySourceDelta,parseGrant,binaryFingerprint,moduleBytes,previewBinary,cloud} from "../deploy/public/staging-binary-preview.mjs";
import {stagingConfig} from "../deploy/public/oauth-staging-create.mjs";
const next=TRIAL.version,stage="22345678-1234-4321-8765-123456789abc",restore="32345678-1234-4321-8765-123456789abc",bytes=Buffer.from("export default {}");
function version(id,enabled=false){const cfg=stagingConfig("/fixture/src/public-worker.ts");return {id,annotations:{"workers/tag":SOURCE,"workers/message":enabled?TRIAL.message:"e9-staging-corroboration-upload-20261206-01"},resources:{bindings:[...Object.entries(cfg.vars).map(([name,text])=>({name,type:"plain_text",text:name==="ZNECT_PUBLIC_SOURCE_SHA"?SOURCE:text})),{name:"PUBLIC_SESSION_KEY",type:"secret_text"},...cfg.durable_objects.bindings.map((b,i)=>({...b,type:"durable_object_namespace",namespace_id:String(i+1).repeat(32)})),...cfg.ratelimits.map(b=>({...b,type:"ratelimit"})),...(enabled?[{name:"PUBLIC_ARTIFACT_DOWNLOADS",type:"plain_text",text:"true"}]:[])],script_runtime:{migration_tag:"public-v2",compatibility_flags:cfg.compatibility_flags,compatibility_date:cfg.compatibility_date}}};}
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
 const accept=async()=>{if(competing)id=restore;return {complete:!fail,cleanup:"confirmed",evidence:{apk_trial:{provider_oracle_match:!fail,scope:wrongReceipt?"isolated_zero_traffic_binary_trial":"isolated_zero_traffic_rest_resume_only",native_tested_this_run:false,rest_resume_http:206,changed_validator_http:409},size_census:wrongCensus?null:{scope:"exact_existing_job_size_census",complete_observed_view:true,provider_pagination_verified:true,size_census:{multi_gb_transfer_tested:false,artifact_bytes_downloaded:0,download_authority:false}}}};};
 return {opts:{get,current:()=>{},verify:async()=>{},probe:async(v,s)=>probes.push([v,s]),accept,expectedModuleSha:wrongDigest?"0".repeat(64):createHash("sha256").update(bytes).digest("hex")},writes,probes};
}
test("do not admit before the full cooldown window",()=>{assert.throws(()=>requireElapsed(NOT_BEFORE-1),/rate_limit_observation_window/);assert.throws(()=>requireElapsed(NaN),/rate_limit_observation_window/);assert.doesNotThrow(()=>requireElapsed(NOT_BEFORE));});
test("source delta admits only exact audited E8 document blobs",()=>{
 const docs=Object.keys(REVIEW_DOCS),peers=Object.keys(PEER_OPERATOR_BLOBS),read=p=>REVIEW_DOCS[p]??PEER_OPERATOR_BLOBS[p];
 assert.doesNotThrow(()=>verifySourceDelta([".github/znect-cloudflare-request.json",...docs,...peers],read));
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
test("do not overwrite concurrent allocation",async()=>{const f=fixture({competing:true});const r=await previewBinary(f.opts);assert(!r.preview_passed&&!r.restored_verified&&r.manual_inspection_required);assert.equal(f.writes.length,1);});
test("adapter forbids nonstaging destinations and positive candidate allocation",async()=>{let calls=0;const get=cloud({account:"a".repeat(32),token:"fixture"},async()=>{calls++;return Response.json({success:true,result:{}});});for(const [p,b] of [["/subdomain",{}],["/module/"+stage,undefined],["/versions",new FormData()],["/versions/"+stage,undefined],["/deployments",{strategy:"percentage",versions:[{version_id:next,percentage:100}]}],["/deployments",{strategy:"percentage",versions:[{version_id:BASE.version,percentage:99},{version_id:next,percentage:1}]}]])await assert.rejects(get(p,b));assert.equal(calls,0);});
