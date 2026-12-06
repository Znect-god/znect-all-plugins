import test from "node:test";
import assert from "node:assert/strict";
import {refresh,P2_REFRESH,DEADLINE_REFRESH,verifyDeadlineDelta,P2_REVIEWED_DELTA,verifyP2Delta,parseGrant,metadata,fingerprint,upload,cloud,verifyReviewedLatest} from "../deploy/public/staging-update.mjs";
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


// Actual P2 profile: reuse the existing isolated worker, latest known trial
// differs by its one flag, never inherit that flag into ordinary candidate.
const p2=P2_REFRESH;
function p2Fixture({profile:p2=P2_REFRESH,mutateTrial,mutateBaseline,mutateNext,latestChanged=false,readFailures=0}={}){
 let posted=0,probes=0,latest=latestChanged?nextId:p2.latest.version;
 const old=version(p2.baselineSource,p2.baseline.version);
 old.annotations["workers/message"]=p2.baselineMessage;
 const trial=version(p2.baselineSource,p2.latest.version);
 trial.annotations["workers/message"]=p2.latest.message;
 trial.resources.bindings.push({name:"PUBLIC_ARTIFACT_DOWNLOADS",type:"plain_text",text:"true"});
 const next=version(p2.source,nextId);
 next.annotations["workers/message"]=p2.grant.request_id;
 if(mutateTrial)mutateTrial(trial);
 if(mutateBaseline)mutateBaseline(old);
 if(mutateNext)mutateNext(next);
 const get=async(path,body)=>{
  if(path==="/deployments?per_page=1")return {deployments:[{id:p2.baseline.deployment,versions:[{version_id:p2.baseline.version,percentage:100}]}]};
  if(path==="/versions?per_page=1")return {items:[{id:latest}]};
  if(path==="/versions/"+p2.baseline.version)return old;
  if(path==="/versions/"+p2.latest.version)return trial;
  if(path==="/versions/"+nextId){if(readFailures-->0)throw Error("cloud_http_404");return next;}
  if(path==="/subdomain")return {enabled:true,previews_enabled:false};
  if(path==="/schedules")return {schedules:[]};
  if(path==="/versions"&&body){
   posted++;const m=JSON.parse(await body.get("metadata").text());
   assert.equal(m.bindings_inherit,"strict");
   assert.equal(m.migrations,undefined);
   assert.equal(m.annotations["workers/tag"],p2.source);
   assert.equal(m.annotations["workers/message"],p2.grant.request_id);
   assert.equal(m.bindings.length,old.resources.bindings.length);
   assert.equal(m.bindings.some(b=>b.name==="PUBLIC_ARTIFACT_DOWNLOADS"),false);
   assert(m.bindings.filter(b=>b.type==="inherit").every(b=>b.old_name===b.name&&b.version_id==="latest"));
   latest=nextId;return {id:nextId};
  }
  throw Error("unexpected_path");
 };
 return {options:{profile:p2,get,verify:async()=>{},guard:()=>{},bundle:()=>Buffer.from("export default {}"),probe:async()=>{probes++;},pause:async()=>{}},counts:()=>({posted,probes})};
}
test("P2 exact fresh grant only, no historical grant",()=>{
 assert.equal(parseGrant(p2.grant,p2),p2.grant);
 for(const q of [grant,{...p2.grant,source_sha:p2.baselineSource},{...p2.grant,activate:true},{...p2.grant,request_id:"old"}])assert.throws(()=>parseGrant(q,p2),/grant_denied/);
});
test("P2 guard requires exact accepted product delta and pinned operator evidence",()=>{
 const paths=[...Object.keys(P2_REVIEWED_DELTA),".github/znect-cloudflare-request.json","plugins/znect-ci-bridge/deploy/public/staging-update.mjs","plugins/znect-ci-bridge/test/staging-update.node.mjs"];
 const read=p=>P2_REVIEWED_DELTA[p];
 verifyP2Delta(paths,read);
 for(const x of [paths.slice(1),[...paths,"plugins/znect-ci-bridge/src/ui.ts"],[...paths.slice(1),paths[1]]])assert.throws(()=>verifyP2Delta(x,read),/source_changed/);
 assert.throws(()=>verifyP2Delta(paths,()=>"0".repeat(40)),/reviewed_delta_changed/);
});
test("P2 known trial permits one inactive upload with exact ordinary binding inventory",async()=>{
 const f=p2Fixture({readFailures:2}),r=await upload(f.options);
 assert.equal(r.source_sha,p2.source);assert.equal(r.activated,false);assert.equal(r.production_changed,false);assert.equal(r.version_id,nextId);assert.deepEqual(f.counts(),{posted:1,probes:2});
});
test("P2 unknown latest or prior binding drift stops before POST",async()=>{
 const changes=[v=>{v.annotations["workers/message"]="wrong";},v=>{v.annotations["workers/tag"]="0".repeat(40);},v=>{v.resources.bindings=v.resources.bindings.filter(b=>b.name!=="PUBLIC_ARTIFACT_DOWNLOADS");},v=>{v.resources.bindings.find(b=>b.name==="PUBLIC_ARTIFACT_DOWNLOADS").text="false";},v=>{v.resources.bindings.push({name:"UNREVIEWED",type:"plain_text",text:"true"});},v=>{v.resources.bindings.find(b=>b.name==="PUBLIC_SESSION_STORE").namespace_id="9".repeat(32);}];
 for(const opts of [{latestChanged:true},{mutateBaseline:v=>{v.annotations["workers/message"]="wrong";}},...changes.map(mutateTrial=>({mutateTrial}))]){
  const f=p2Fixture(opts);await assert.rejects(upload(f.options));assert.equal(f.counts().posted,0);
 }
});
test("P2 rejects uploaded trial flag or changed namespace without replay",async()=>{
 for(const mutateNext of [v=>{v.resources.bindings.push({name:"PUBLIC_ARTIFACT_DOWNLOADS",type:"plain_text",text:"true"});},v=>{v.resources.bindings.find(b=>b.name==="PUBLIC_SESSION_STORE").namespace_id="9".repeat(32);}]){
  const f=p2Fixture({mutateNext});await assert.rejects(upload(f.options));assert.equal(f.counts().posted,1);
 }
});


test("deadline correction uses only the fresh isolated upload grant and exact reviewed runtime",()=>{
 const p=DEADLINE_REFRESH;
 assert.equal(parseGrant(p.grant,p),p.grant);
 for(const q of [P2_REFRESH.grant,refresh.grant,{...p.grant,source_sha:p.baselineSource},{...p.grant,activate:true}])assert.throws(()=>parseGrant(q,p),/grant_denied/);
 const paths=[".github/znect-cloudflare-request.json","plugins/znect-ci-bridge/deploy/public/staging-update.mjs","plugins/znect-ci-bridge/test/staging-update.node.mjs"];
 verifyDeadlineDelta(paths);
 for(const x of [paths.slice(1),[...paths,"plugins/znect-ci-bridge/src/security.ts"],[...paths.slice(1),paths[1]]])assert.throws(()=>verifyDeadlineDelta(x),/source_changed/);
});
test("deadline correction permits one inactive upload from the restored baseline and reviewed trial only",async()=>{
 const f=p2Fixture({profile:DEADLINE_REFRESH,readFailures:2}),r=await upload(f.options);
 assert.equal(r.source_sha,DEADLINE_REFRESH.source);assert.equal(r.activated,false);assert.equal(r.production_changed,false);assert.deepEqual(f.counts(),{posted:1,probes:2});
});
test("deadline correction refuses changed latest, binding or source before upload and never replays a write",async()=>{
 for(const opts of [{latestChanged:true},{mutateBaseline:v=>{v.annotations["workers/message"]="wrong";}},{mutateTrial:v=>{v.annotations["workers/tag"]="0".repeat(40);}},{mutateTrial:v=>{v.resources.bindings.find(b=>b.name==="PUBLIC_ARTIFACT_DOWNLOADS").text="false";}}]){
  const f=p2Fixture({profile:DEADLINE_REFRESH,...opts});await assert.rejects(upload(f.options));assert.equal(f.counts().posted,0);
 }
 const f=p2Fixture({profile:DEADLINE_REFRESH,mutateNext:v=>{v.resources.bindings.push({name:"PUBLIC_ARTIFACT_DOWNLOADS",type:"plain_text",text:"true"});}});
 await assert.rejects(upload(f.options));assert.equal(f.counts().posted,1);
});
