import test from "node:test";
import assert from "node:assert/strict";
import {originalBaseline,previousCandidate,originalGrant,originalUploadArgs,uploadOriginalVersion} from "../deploy/public/original-upload.mjs";
import {secretNames} from "../deploy/public/legacy-update.mjs";
const source="a".repeat(40),next="11111111-1111-4111-8111-111111111111";
const q={operation:"original_upload",request_id:"original-2-0-0-upload-20261203",source_sha:source,baseline_deployment:originalBaseline.deployment,baseline_version:originalBaseline.version};
const meta=id=>({id,annotations:{"workers/tag":id===next?source:id===previousCandidate.version?previousCandidate.source:"f4c5af29b3acff735896c6674560b8fecb4126d1"},resources:{bindings:[...secretNames.map(name=>({name,type:"secret_text"})),{name:"EVENT_STORE",type:"durable_object_namespace",class_name:"BuildEventStore",namespace_id:"a".repeat(32)},{name:"MCP_RATE_LIMITER",type:"ratelimit",namespace_id:"2026111101",simple:{limit:60,period:60}}],script_runtime:{compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],migration_tag:"v1"}}});
function fixture(change={}){
 let latest=previousCandidate.version,real=0,dry=0,checks=0;
 const options={get:async(path)=>{
  if(path==="/deployments?per_page=1")return {deployments:[{id:originalBaseline.deployment,versions:[{version_id:originalBaseline.version,percentage:100}]}]};
  if(path==="/versions?per_page=1")return {items:[{id:change.pending?next:latest}]};
  if(path==="/schedules")return {schedules:change.cron?[]:[{cron:"* * * * *"}]};
  if(path==="/subdomain")return {enabled:true,previews_enabled:true};
  if(path.startsWith("/versions/")){const id=path.slice(10),v=meta(id);if(change.binding&&id===next)v.resources.bindings.pop();if((change.tag&&id===next)||(change.priorTag&&id===previousCandidate.version))v.annotations["workers/tag"]="b".repeat(40);if(change.priorBinding&&id===previousCandidate.version)v.resources.bindings.pop();return v;}
  throw Error("unexpected path");
 },verify:async()=>{checks++;if(change.ci)throw Error("ci_failed");},current:()=>{},run:async(_source,isDry)=>{if(isDry){dry++;if(change.dry)throw Error("dry_failed");}else{real++;latest=next;if(change.unknown)throw Error("unknown");}}};
 return {options,counts:()=>({real,dry,checks})};
}
test("strict original grant and upload-only args",()=>{
 assert.equal(originalGrant(q),q);
 for(const patch of [{operation:"deploy"},{request_id:"old"},{request_id:"original-policy-comparison-upload-20261203"},{baseline_version:next},{baseline_deployment:next},{source_sha:"main"},{worker:"other"}])assert.throws(()=>originalGrant({...q,...patch}));
 assert.deepEqual(originalUploadArgs("/tmp/config.toml",source,false),["versions","upload","--config","/tmp/config.toml","--keep-vars","--strict","--tag",source]);
 assert.ok(originalUploadArgs("/tmp/config.toml",source,true).includes("--dry-run"));
});
test("only uploads after verified baseline and CI, never activates",async()=>{
 const f=fixture(),r=await uploadOriginalVersion(q,f.options);assert.deepEqual(f.counts(),{real:1,dry:1,checks:2});assert.equal(r.uploaded_version_id,next);assert.equal(r.activated,false);assert.equal(r.secret_values_verified,false);assert.equal(r.preview_verified,false);
});
test("stale upload, CI failure, changed cron or dry-run block mutation",async()=>{
 for(const patch of [{pending:true},{ci:true},{cron:true},{dry:true},{priorTag:true},{priorBinding:true}]){const f=fixture(patch);await assert.rejects(uploadOriginalVersion(q,f.options));assert.equal(f.counts().real,0);}
});
test("unknown upload outcome, changed bindings or source tag stop without retry",async()=>{
 for(const patch of [{unknown:true},{binding:true},{tag:true}]){const f=fixture(patch);await assert.rejects(uploadOriginalVersion(q,f.options));assert.equal(f.counts().real,1);}
});
