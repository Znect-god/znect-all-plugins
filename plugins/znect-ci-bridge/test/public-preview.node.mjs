import test from "node:test";
import assert from "node:assert/strict";
import {previewPublicVersion,publicCloud} from "../deploy/public/public-preview.mjs";
const v="11111111-1111-4111-8111-111111111111",u="22222222-2222-4222-8222-222222222222",d="33333333-3333-4333-8333-333333333333",stage="44444444-4444-4444-8444-444444444444",restored="55555555-5555-4555-8555-555555555555",sha="a".repeat(40);
const q={operation:"public_preview",request_id:"public-2-0-preview-20261203-120001",source_sha:sha,baseline_source:"b".repeat(40),baseline_deployment:d,baseline_version:v,uploaded_version:u};
function fixture({fail=false,foreign=false,unknown=false,drift=false,afterFail=false}={}){
 let id=d,versions=[{version_id:v,percentage:100}],posts=[],reads=0;
 const get=async(path,body)=>{
  if(body){posts.push(body);if(unknown)throw Error("cloud_outcome_unknown");id=posts.length===1?stage:restored;versions=body.versions;return {id};}
  if(path==="/deployments?per_page=1")return {deployments:[{id,versions}]};
  if(path==="/versions?per_page=1")return {items:[{id:u}]};
  if(path==="/schedules")return {schedules:[]};
  if(path==="/subdomain")return {enabled:true,previews_enabled:false};
  if(path==="/versions/"+v)return {id:v};
  if(path==="/versions/"+u)return {id:u};
  throw Error("unexpected_path");
 };
 const deps={get,current:()=>{},verify:async()=>{},before:async()=>{},after:async()=>{if(afterFail)throw Error("baseline_runtime_changed");},validateMetadata:()=>drift&&++reads>1?"changed":"fp",preview:async()=>{if(foreign)id="66666666-6666-4666-8666-666666666666";return {source_sha:sha,live_complete:!fail};}};
 return {deps,posts};
}
test("zero traffic only and confirmed old-only restoration",async()=>{
 const f=fixture(),r=await previewPublicVersion(q,f.deps);
 assert.equal(r.preview_passed,true);assert.equal(r.restored_verified,true);assert.equal(r.activated,false);assert.equal(r.storage_migration_verified,false);assert.equal(r.manual_inspection_required,false);
 assert.deepEqual(f.posts.map(x=>x.versions),[[{version_id:v,percentage:100},{version_id:u,percentage:0}],[{version_id:v,percentage:100}]]);
});
test("failed auth still restores, never promotes",async()=>{
 const f=fixture({fail:true}),r=await previewPublicVersion(q,f.deps);
 assert.equal(r.preview_passed,false);assert.equal(r.restored_verified,true);assert.equal(f.posts.length,2);
});
test("foreign stage and unknown POST never overwrite or retry",async()=>{
 for(const args of [{foreign:true},{unknown:true}]){
  const f=fixture(args),r=await previewPublicVersion(q,f.deps);assert.equal(r.manual_inspection_required,true);assert.equal(r.restored_verified,false);assert.equal(f.posts.length,1);
 }
});
test("metadata drift before stage denies mutation; post-restore health failure remains open",async()=>{
 const f=fixture({drift:true});await assert.rejects(previewPublicVersion(q,f.deps),/metadata_changed/);assert.equal(f.posts.length,0);
 const b=fixture({afterFail:true}),r=await previewPublicVersion(q,b.deps);assert.equal(r.restored_verified,false);assert.equal(r.manual_inspection_required,true);
});
test("Cloudflare client denies other paths and nonzero candidate traffic",async()=>{
 let called=0;const get=publicCloud({account:"a".repeat(32),token:"fixture"},async()=>{called++;return Response.json({success:true,result:{id:stage}})});
 await assert.rejects(get("/secrets"),/cloud_path_denied/);
 await assert.rejects(get("/deployments",{strategy:"percentage",versions:[{version_id:v,percentage:99},{version_id:u,percentage:1}]}),/invalid_allocation/);assert.equal(called,0);
});

import {waitForPublicPreviewIdentity,isPropagationRetry} from "../deploy/public/public-preview.mjs";
const health=(source,version)=>({service:"znect-ci-bridge-public",status:"ok",mode:"isolated-sessions",legacy_backend:"available",configured_source_sha:source,product_version:version});
test("public preview waits for exact identity without credential exposure",async()=>{
 let calls=0,waits=0;
 const r=await waitForPublicPreviewIdentity(q,{attempts:3,sleep:async()=>{waits++;},fetcher:async(url,opts)=>{
  assert.match(url,/\/health$/);assert.equal(opts.credentials,"omit");assert.equal(opts.headers.Authorization,undefined);assert.equal(opts.headers["Cloudflare-Workers-Version-Overrides"],'znect-ci-bridge-public-candidate="'+q.uploaded_version+'"');
  return Response.json(++calls<3?health(q.baseline_source,"1.0.0"):health(q.source_sha,"2.0.0"));
 }});
 assert.deepEqual(r,{matched:true,attempts:3});assert.equal(waits,2);
});
test("public preview stops unknown runtime or wrong candidate version, bounds old-only propagation",async()=>{
 const opts=(x)=>({attempts:2,sleep:async()=>{},fetcher:async()=>Response.json(x)});
 await assert.rejects(waitForPublicPreviewIdentity(q,opts(health(q.source_sha,"1.0.0"))),/preview_candidate_version_mismatch/);
 await assert.rejects(waitForPublicPreviewIdentity(q,opts(health("unknown","2.0.0"))),/preview_unexpected_runtime/);
 await assert.rejects(waitForPublicPreviewIdentity(q,opts(health(q.baseline_source,"1.0.0"))),/preview_not_propagated/);
 assert.equal(isPropagationRetry(q),false);
});
