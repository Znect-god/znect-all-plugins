import test from "node:test";
import assert from "node:assert/strict";
import {originalBaseline} from "../deploy/public/original-upload.mjs";
import {uploaded,previewGrant,validatePolicySummary,previewOriginalVersion} from "../deploy/public/original-preview.mjs";
import {secretNames} from "../deploy/public/legacy-update.mjs";
const stage="11111111-1111-4111-8111-111111111111",restored="22222222-2222-4222-8222-222222222222",foreign="33333333-3333-4333-8333-333333333333";
const q={operation:"original_preview",request_id:"original-routing-preview-20261203",source_sha:uploaded.source,baseline_deployment:originalBaseline.deployment,baseline_version:originalBaseline.version,uploaded_version:uploaded.version};
const meta=id=>({id,annotations:{"workers/tag":id===uploaded.version?uploaded.source:"f4c5af29b3acff735896c6674560b8fecb4126d1"},resources:{bindings:[...secretNames.map(name=>({name,type:"secret_text"})),{name:"EVENT_STORE",type:"durable_object_namespace",class_name:"BuildEventStore",namespace_id:"a".repeat(32)},{name:"MCP_RATE_LIMITER",type:"ratelimit",namespace_id:"2026111101",simple:{limit:60,period:60}}],script_runtime:{compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],migration_tag:"v1"}}});
const policy={schema_version:1,policy_state:"valid",route_count:5,bound_route_count:0,registered_route_count:5,shared_main_route_count:0,source_attribution:"unverified",relay_enabled:true};
function fixture(change={}){
 let id=originalBaseline.deployment,versions=[{version_id:originalBaseline.version,percentage:100}],writes=[],after=0;
 const options={get:async(path,body)=>{
  if(path==="/deployments?per_page=1")return {deployments:[{id,versions}]};
  if(path==="/versions?per_page=1")return {items:[{id:change.latest?originalBaseline.version:uploaded.version}]};
  if(path==="/schedules")return {schedules:[{cron:"* * * * *"}]};
  if(path==="/subdomain")return {enabled:true,previews_enabled:true};
  if(path.startsWith("/versions/"))return meta(path.slice(10));
  if(path==="/deployments"){writes.push(body);versions=body.versions;id=writes.length===1?stage:restored;if(change.unknown&&writes.length===1)throw Error("unknown");return {id};}
  throw Error("unexpected");
 },current:()=>{},verify:async()=>{},before:async()=>({}),preview:async()=>{if(change.foreign){id=foreign;throw Error("probe_failed");}if(change.fail)throw Error("probe_failed");return {policy:validatePolicySummary(policy),reads:{runs:2}};},after:async()=>{after++;}};
 return {options,writes,after:()=>after};
}
test("exact grant and closed policy summary",()=>{
 assert.equal(previewGrant(q),q);assert.throws(()=>previewGrant({...q,uploaded_version:foreign}));assert.throws(()=>previewGrant({...q,percentage:100}));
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
