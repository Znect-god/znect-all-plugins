import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {grant,policyUploadGrant,validatePolicy,policyArgs,uploadPolicyVersion,verifyHistory} from "../deploy/public/original-policy-upload.mjs";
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
