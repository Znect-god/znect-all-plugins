import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {grant,policyUploadGrant,validatePolicy,policyArgs,uploadPolicyVersion,executePolicyClone,parseVersionReceipt,verifyHistory,refreshGrant,policyRefreshGrant,deriveAcceptancePolicy,refreshDigest} from "../deploy/public/original-policy-upload.mjs";
import {parseRequest} from "../deploy/public/github-control.mjs";
const canonical=v=>Array.isArray(v)?"["+v.map(canonical).join(",")+"]":v!==null&&typeof v==="object"?"{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}":JSON.stringify(v);
const digest=v=>createHash("sha256").update(canonical(v)).digest("hex");
const candidate={version:1,destination:{repository:"Example/private",branch:"reports"},routes:Array.from({length:5},(_,i)=>({id:"route-"+i,project_id:"build",connection_id:"circleci",recipe_repository:"Example/build",targets:["debug"],branch_prefixes:["requests/r"+i+"/"],product:{id:"product-"+i,repository:"Example/product"+i,source_ref:"current"}}))};
const old=JSON.parse(JSON.stringify(candidate));for(const r of old.routes)delete r.product;
const pins={candidate:digest(candidate),archive:digest(old)};
test("fixed grant rejects every substituted field or extra deploy flag",()=>{
 assert.equal(parseRequest(grant),grant);assert.equal(policyUploadGrant(grant),grant);
 for(const k of Object.keys(grant))assert.throws(()=>parseRequest({...grant,[k]:"wrong"}));
 assert.throws(()=>parseRequest({...grant,activate:true}));
});
test("policy canonicalization accepts only five bound routes with exact archive lineage",()=>{
 assert.equal(validatePolicy(JSON.stringify(candidate,null,2),pins),canonical(candidate));
 assert.throws(()=>validatePolicy(JSON.stringify(candidate)),/digest_mismatch/);
 for(const raw of ["",undefined,"not-json","x".repeat(65537)])assert.throws(()=>validatePolicy(raw,pins));
 const changed=structuredClone(candidate);changed.routes[0].targets.push("other");
 assert.throws(()=>validatePolicy(JSON.stringify(changed),{...pins,candidate:digest(changed)}),/archive_digest_mismatch/);
 const main=structuredClone(candidate);main.routes[0].branches=["main"];
 assert.throws(()=>validatePolicy(JSON.stringify(main),{...pins,candidate:digest(main)}),/scope_mismatch/);
});
test("only fixed version-secret command; no secret values on command line",()=>{
 assert.deepEqual(policyArgs("private.toml"),["versions","secret","put","ZNECT_RELAY_POLICY","--name","znect-ci-bridge","--config","private.toml","--tag",grant.source_sha,"--message",grant.request_id]);
});
test("missing or substituted private policy cannot read provider or write",async()=>{
 let calls=0;const deps={get:()=>{calls++;},current:()=>{calls++;},verify:()=>{calls++;},prepare:()=>{calls++;},write:()=>{calls++;}};
 for(const raw of ["",JSON.stringify(candidate)])await assert.rejects(uploadPolicyVersion(grant,raw,deps));assert.equal(calls,0);
});
test("historical receipt from wrong branch is denied even when reported successful",async()=>{
 await assert.rejects(verifyHistory(async()=>({id:47078888418,head_sha:grant.source_sha,head_branch:"ci-bridge-2.0",event:"push",status:"completed",conclusion:"success",path:".github/workflows/znect-ci-bridge.yml",head_repository:{full_name:"Znect-god/znect-all-plugins"}})),/historical_ci_identity_mismatch/);
});

import {secretNames} from "../deploy/public/legacy-update.mjs";
const next="abcd1111-1111-4111-8111-111111111111",foreign="abcd2222-2222-4222-8222-222222222222";
const oldSource="f4c5af29b3acff735896c6674560b8fecb4126d1";
function fixture({drift=false,unknown=false,wrongReceipt=false,changedCode=false,wrongMessage=false,missingEtag=false}={}){
 let latest=grant.uploaded_version,calls=0,reads=0;
 const metadata=id=>({id,annotations:{"workers/tag":id===grant.baseline_version?oldSource:grant.source_sha,...(id===next?{"workers/message":wrongMessage?"wrong":grant.request_id}:{})},resources:{bindings:[...secretNames.map(name=>({name,type:"secret_text"})),{name:"EVENT_STORE",type:"durable_object_namespace",class_name:"BuildEventStore",namespace_id:"a".repeat(32)},{name:"MCP_RATE_LIMITER",type:"ratelimit",namespace_id:"2026111101",simple:{limit:60,period:60}}],script_runtime:{compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],migration_tag:"v1"},script:missingEtag?{}:{etag:id===next&&changedCode?"f".repeat(64):"e".repeat(64)}}});
 const get=async path=>{
  if(path==="/deployments?per_page=1")return {deployments:[{id:grant.baseline_deployment,versions:[{version_id:grant.baseline_version,percentage:100}]}]};
  if(path==="/versions?per_page=1")return {items:[{id:latest}]};
  if(path==="/schedules")return {schedules:[{cron:"* * * * *"}]};
  if(path==="/subdomain")return {enabled:true,previews_enabled:true};
  if(path.startsWith("/versions/"))return metadata(path.slice(10));
  throw Error("unexpected_path");
 };
 return {deps:{get,current:()=>{},verify:async()=>{},prepare:async()=>{if(drift)latest=foreign;},write:async()=>{calls++;latest=next;if(unknown)throw Error("unknown");return wrongReceipt?foreign:next;}},calls:()=>calls};
}
test("single inactive clone preserves content hash and binding metadata and matches CLI receipt",async()=>{
 const f=fixture(),r=await executePolicyClone("validated fixture",f.deps);
 assert.equal(f.calls(),1);assert.equal(r.uploaded_version_id,next);assert.equal(r.activated,false);assert.equal(r.script_content_hash_preserved,true);assert.equal(r.policy_runtime_verified,false);
});
test("latest drift or missing code hash prevents mutation",async()=>{
 for(const patch of [{drift:true},{missingEtag:true}]){const f=fixture(patch);await assert.rejects(executePolicyClone("fixture",f.deps));assert.equal(f.calls(),0);}
});
test("unknown write, mismatched receipt, changed code or wrong message never retries",async()=>{
 for(const patch of [{unknown:true},{wrongReceipt:true},{changedCode:true},{wrongMessage:true}]){const f=fixture(patch);await assert.rejects(executePolicyClone("fixture",f.deps));assert.equal(f.calls(),1);}
});
test("receipt parser requires exactly one actual version id",()=>{
 const line="Success! Created version "+next+" with secret ZNECT_RELAY_POLICY.";
 assert.equal(parseVersionReceipt(line),next);for(const output of ["",line+"\n"+line,"Created version "+next,"Success! Created version "+next+" with secret OTHER."])assert.throws(()=>parseVersionReceipt(output));
});

test("refresh grant is exact and new policy input fails closed without protected base",()=>{
 assert.equal(parseRequest(refreshGrant),refreshGrant);assert.equal(policyRefreshGrant(refreshGrant),refreshGrant);
 for(const k of Object.keys(refreshGrant))assert.throws(()=>parseRequest({...refreshGrant,[k]:"wrong"}));
 assert.throws(()=>parseRequest({...refreshGrant,activate:true}));
 assert.throws(()=>deriveAcceptancePolicy(JSON.stringify(candidate)),/digest_mismatch/);
 assert.throws(()=>deriveAcceptancePolicy(""),/policy_payload/);
 assert.deepEqual(policyArgs("private.toml",refreshGrant).slice(-4),["--tag",grant.source_sha,"--message",refreshGrant.request_id]);
 assert.equal(refreshGrant.policy_sha256,refreshDigest);
 assert.throws(()=>policyArgs("private.toml",{...refreshGrant}),/policy_grant_denied/);
});
function refreshFixture({wrongPriorMessage=false,wrongBaseCode=false,wrongLatest=false}={}){
 let latest=wrongLatest?foreign:refreshGrant.uploaded_version,writes=0;
 const metadata=id=>({id,annotations:{"workers/tag":id===grant.baseline_version?oldSource:grant.source_sha,...(id===refreshGrant.uploaded_version?{"workers/message":wrongPriorMessage?"wrong":grant.request_id}:id===next?{"workers/message":refreshGrant.request_id}:{})},resources:{bindings:[...secretNames.map(name=>({name,type:"secret_text"})),{name:"EVENT_STORE",type:"durable_object_namespace",class_name:"BuildEventStore",namespace_id:"a".repeat(32)},{name:"MCP_RATE_LIMITER",type:"ratelimit",namespace_id:"2026111101",simple:{limit:60,period:60}}],script_runtime:{compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],migration_tag:"v1"},script:{etag:wrongBaseCode&&id===grant.uploaded_version?"f".repeat(64):"e".repeat(64)}}});
 const get=async path=>{
 if(path==="/deployments?per_page=1")return {deployments:[{id:refreshGrant.baseline_deployment,versions:[{version_id:grant.baseline_version,percentage:100}]}]};
 if(path==="/versions?per_page=1")return {items:[{id:latest}]};
 if(path==="/schedules")return {schedules:[{cron:"* * * * *"}]};
 if(path==="/subdomain")return {enabled:true,previews_enabled:true};
 if(path.startsWith("/versions/"))return metadata(path.slice(10));
 throw Error("unexpected_path");
 };
 return {deps:{get,current:()=>{},verify:async()=>{},prepare:async()=>{},write:async()=>{writes++;latest=next;return next;}},writes:()=>writes};
}
test("refresh clone keeps old allocation and prior code identity; drift denies any write",async()=>{
 const good=refreshFixture(),r=await executePolicyClone("validated fixture",good.deps,refreshGrant);
 assert.equal(good.writes(),1);assert.equal(r.activated,false);assert.equal(r.policy_input_sha256,refreshDigest);assert.equal(r.base_version,refreshGrant.uploaded_version);
 for(const patch of [{wrongPriorMessage:true},{wrongBaseCode:true},{wrongLatest:true}]){
 const f=refreshFixture(patch);await assert.rejects(executePolicyClone("fixture",f.deps,refreshGrant));assert.equal(f.writes(),0);
 }
});
