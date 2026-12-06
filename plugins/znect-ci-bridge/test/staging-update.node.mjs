import test from "node:test";
import assert from "node:assert/strict";
import {refresh,parseGrant,metadata,fingerprint,upload,cloud,verifyReviewedLatest} from "../deploy/public/staging-update.mjs";
import {stagingConfig} from "../deploy/public/oauth-staging-create.mjs";
const {baseline,source,grant,baselineSource:stagingSource}=refresh;
const retiredGrant={operation:"staging_update_upload",request_id:"e9-staging-catalog-theme-upload-20261206-01",source_sha:stagingSource};
const nextId="12345678-1234-4321-8765-123456789abc";
function version(sha=stagingSource,id=baseline.version){
 const c=stagingConfig("/fixture/src/public-worker.ts");
 return {id,annotations:{"workers/tag":sha,...(sha===source?{"workers/message":grant.request_id}:{})},resources:{bindings:[...Object.entries(c.vars).map(([name,text])=>({name,type:"plain_text",text:name==="ZNECT_PUBLIC_SOURCE_SHA"?sha:text})),{name:"PUBLIC_SESSION_KEY",type:"secret_text"},...c.durable_objects.bindings.map((b,i)=>({...b,type:"durable_object_namespace",namespace_id:String(i+1).repeat(32)})),...c.ratelimits.map(b=>({...b,type:"ratelimit"}))],script_runtime:{migration_tag:"public-v2",compatibility_flags:c.compatibility_flags,compatibility_date:c.compatibility_date}}};
}
function reviewedLatest(){const v=version(stagingSource,refresh.latest.version);v.annotations["workers/message"]=refresh.latest.message;return v;}
function fixture({mutate,mutateLatest,stale=false,existing=false,readFailures=0,readError="cloud_http_404"}={}){
 let posted=0,probes=0,baselineReads=0,latest=existing?nextId:refresh.latest.version;
 const old=reviewedLatest(),next=version(source,nextId),prior=reviewedLatest();if(mutate)mutate(next);if(mutateLatest)mutateLatest(prior);
 const get=async(p,body)=>{
  if(p==="/deployments?per_page=1")return {deployments:[{id:stale?nextId:baseline.deployment,versions:[{version_id:baseline.version,percentage:100}]}]};
  if(p==="/versions?per_page=1")return {items:[{id:latest}]};
  if(p==="/versions/"+baseline.version)return ++baselineReads%2===1?old:prior;
  if(p==="/versions/"+nextId){if(readFailures-->0)throw Error(readError);return next;}
  if(p==="/subdomain")return {enabled:true,previews_enabled:false};
  if(p==="/schedules")return {schedules:[]};
  if(p==="/versions"&&body){posted++;const m=JSON.parse(await body.get("metadata").text());assert.equal(m.bindings_inherit,"strict");assert.equal(m.migrations,undefined);assert.equal(m.bindings.find(b=>b.name==="PUBLIC_SESSION_KEY").type,"inherit");assert.equal(m.bindings.some(b=>b.name==="PUBLIC_ARTIFACT_DOWNLOADS"),false);assert(m.bindings.filter(b=>b.type==="inherit").every(b=>b.version_id==="latest"));latest=nextId;return {id:nextId};}
  throw Error("unexpected_path");
 };
 return {options:{get,verify:async()=>{},guard:()=>{},bundle:()=>Buffer.from("export default {}"),probe:async()=>{probes++;},pause:async()=>{}},counts:()=>({posted,probes})};
}
test("exact grant only",()=>{assert.equal(parseGrant(grant),grant);for(const q of [retiredGrant,{...grant,source_sha:stagingSource},{...grant,worker:"production"},{...grant,operation:"oauth_staging_create"},null])assert.throws(()=>parseGrant(q),/grant_denied/);});
test("inherit all unchanged bindings strictly, no secrets or migrations",()=>{const m=metadata(version());assert.equal(m.bindings.length,version().resources.bindings.length);assert.equal(m.bindings.filter(b=>b.type==="inherit").length,m.bindings.length-1);assert.equal(m.bindings.find(b=>b.name==="ZNECT_PUBLIC_SOURCE_SHA").text,source);assert.equal(m.bindings_inherit,"strict");assert.equal(m.migrations,undefined);assert.equal(m.annotations["workers/tag"],source);assert.equal(m.annotations["workers/message"],grant.request_id);assert.equal(fingerprint(version(),stagingSource),fingerprint(version(source,nextId),source));});
test("upload inactive, no deployment write",async()=>{const f=fixture();const r=await upload(f.options);assert.equal(r.activated,false);assert.equal(r.version_id,nextId);assert.deepEqual(f.counts(),{posted:1,probes:2});});
test("reconcile transient read-after-write 404 without replaying POST",async()=>{const f=fixture({readFailures:2});const r=await upload(f.options);assert.equal(r.version_id,nextId);assert.equal(f.counts().posted,1);});
test("bounded post-upload read retries never replay POST and never retry auth errors",async()=>{for(const opts of [{readFailures:5},{readFailures:1,readError:"cloud_http_403"}]){const f=fixture(opts);await assert.rejects(upload(f.options),/cloud_http_404|cloud_http_403/);assert.equal(f.counts().posted,1);}});
test("reject changed baseline or unreviewed newer version before upload",async()=>{for(const opts of [{stale:true},{existing:true}]){const f=fixture(opts);await assert.rejects(upload(f.options),/baseline_changed|latest_changed/);assert.equal(f.counts().posted,0);}});
test("reject changed namespace after inactive upload",async()=>{const f=fixture({mutate:v=>{v.resources.bindings.find(b=>b.name==="PUBLIC_SESSION_STORE").namespace_id="9".repeat(32);}});await assert.rejects(upload(f.options),/uploaded_resources_changed/);assert.equal(f.counts().posted,1);});
test("reject changed migration and source annotation",async()=>{for(const mutate of [v=>{v.resources.script_runtime.migration_tag="other";},v=>{v.annotations["workers/tag"]=stagingSource;}]){const f=fixture({mutate});await assert.rejects(upload(f.options));assert.equal(f.counts().posted,1);}});
test("cloud adapter denies activation, route changes and arbitrary paths",async()=>{let calls=0;const get=cloud({account:"a".repeat(32),token:"fixture"},async()=>{calls++;return Response.json({success:true,result:{}});});for(const p of ["/deployments","/subdomain","/schedules","/versions/../../other"])await assert.rejects(get(p,new FormData()),/path_denied/);assert.equal(calls,0);});

test("latest must be exact active; reject flag or provenance/resource drift before POST",async()=>{verifyReviewedLatest(reviewedLatest(),fingerprint(version(),stagingSource));for(const mutateLatest of [v=>{v.annotations["workers/message"]="other";},v=>{v.annotations["workers/tag"]="a".repeat(40);},v=>{v.resources.bindings.push({name:"PUBLIC_ARTIFACT_DOWNLOADS",type:"plain_text",text:"true"});},v=>{v.resources.bindings.push({name:"UNREVIEWED",type:"plain_text",text:"true"});},v=>{v.resources.bindings.find(b=>b.name==="PUBLIC_SESSION_STORE").namespace_id="9".repeat(32);},v=>{v.id=nextId;}]){const f=fixture({mutateLatest});await assert.rejects(upload(f.options));assert.equal(f.counts().posted,0);}});
