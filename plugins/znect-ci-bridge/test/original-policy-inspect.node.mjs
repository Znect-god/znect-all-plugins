import test from "node:test";
import assert from "node:assert/strict";
import {request,stage,inspectGrant,classifyAllocation,inspectOriginalPolicyState} from "../deploy/public/original-policy-inspect.mjs";
import {policyPreview} from "../deploy/public/original-policy-upload.mjs";
import {parseRequest} from "../deploy/public/github-control.mjs";
const old=policyPreview.baseline_version,next=policyPreview.uploaded_version,foreign="12345678-1234-1234-1234-123456789abc";
const row=(version_id,percentage)=>({version_id,percentage});
test("read-only inspect is exact and cannot request restore or activation",()=>{assert.equal(parseRequest(request),request);assert.equal(inspectGrant(request),request);for(const q of [{...request,restore:true},{...request,request_id:"other"},{...request,operation:"restore"}])assert.throws(()=>inspectGrant(q));});
test("observed allocation distinguishes old-only, exact owned stage and foreign",()=>{
 assert.equal(classifyAllocation({id:foreign,versions:[row(old,100)]}).state,"old_only");
 assert.equal(classifyAllocation({id:stage,versions:[row(old,100),row(next,0)]}).state,"owned_zero_stage");
 for(const d of [{id:foreign,versions:[row(old,100),row(next,0)]},{id:stage,versions:[row(old,90),row(next,10)]},{id:stage,versions:[row(foreign,100)]}])assert.equal(classifyAllocation(d).state,"foreign_or_unexpected");
 assert.throws(()=>classifyAllocation({id:stage,versions:[row(old,50),row(old,50)]}));assert.throws(()=>classifyAllocation({id:stage,versions:[row(old,99)]}));
});
test("reconciliation rejects changed allocation without making a mutation",async()=>{
 let count=0;const get=async(...args)=>{assert.equal(args.length,1);const [path]=args;if(path==="/deployments?per_page=1")return {deployments:[{id:++count===1?stage:foreign,versions:[row(old,100),row(next,0)]}]};return {};};
 await assert.rejects(inspectOriginalPolicyState(request,get),/allocation_changed_during_inspection/);
});
