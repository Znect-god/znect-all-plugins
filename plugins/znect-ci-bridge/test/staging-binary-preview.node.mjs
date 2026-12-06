import test from "node:test";
import assert from "node:assert/strict";
import {SOURCE,BASE,GRANT,parseGrant,binaryFingerprint,trialMetadata,moduleBytes,previewBinary,cloud} from "../deploy/public/staging-binary-preview.mjs";
import {stagingConfig} from "../deploy/public/oauth-staging-create.mjs";
const next="12345678-1234-4321-8765-123456789abc",stage="22345678-1234-4321-8765-123456789abc",restore="32345678-1234-4321-8765-123456789abc",bytes=Buffer.from("export default {}");
function version(id,enabled=false){const cfg=stagingConfig("/fixture/src/public-worker.ts");return {id,annotations:{"workers/tag":SOURCE,"workers/message":enabled?GRANT.request_id:"e9-staging-corroboration-upload-20261206-01"},resources:{bindings:[...Object.entries(cfg.vars).map(([name,text])=>({name,type:"plain_text",text:name==="ZNECT_PUBLIC_SOURCE_SHA"?SOURCE:text})),{name:"PUBLIC_SESSION_KEY",type:"secret_text"},...cfg.durable_objects.bindings.map((b,i)=>({...b,type:"durable_object_namespace",namespace_id:String(i+1).repeat(32)})),...cfg.ratelimits.map(b=>({...b,type:"ratelimit"})),...(enabled?[{name:"PUBLIC_ARTIFACT_DOWNLOADS",type:"plain_text",text:"true"}]:[])],script_runtime:{migration_tag:"public-v2",compatibility_flags:cfg.compatibility_flags,compatibility_date:cfg.compatibility_date}}};}
function fixture({drift=false,fail=false,competing=false,wrongBytes=false,readFailures=0,readError="cloud_http_404",wrongProvenance=false}={}){
 let id=BASE.deployment,rows=[{version_id:BASE.version,percentage:100}],latest=BASE.version;const writes=[],probes=[],old=version(BASE.version),newVersion=version(next,true);
 if(wrongProvenance)old.annotations["workers/message"]="wrong";
 if(drift)newVersion.resources.bindings.find(b=>b.name==="PUBLIC_SESSION_STORE").namespace_id="9".repeat(32);
 const get=async(p,b)=>{
  if(p==="/deployments?per_page=1")return {deployments:[{id,versions:rows}]};
  if(p==="/versions?per_page=1")return {items:[{id:latest}]};
  if(p==="/versions/"+BASE.version)return old;if(p==="/versions/"+next){if(readFailures-->0)throw Error(readError);return newVersion;}
  if(p==="/module/"+BASE.version||p==="/module/"+next){const v=p.endsWith(next)?newVersion:old;return {...v,modules:[{name:"index.js",content_base64:(wrongBytes&&v.id===next?Buffer.from("changed"):bytes).toString("base64")} ]};}
  if(p==="/subdomain")return {enabled:true,previews_enabled:false};if(p==="/schedules")return {schedules:[]};
  if(p==="/versions"&&b){const m=JSON.parse(await b.get("metadata").text());assert.equal(m.bindings_inherit,"strict");assert.equal(m.bindings.find(x=>x.name==="PUBLIC_ARTIFACT_DOWNLOADS").text,"true");assert.deepEqual(Buffer.from(await b.get("index.js").arrayBuffer()),bytes);latest=next;writes.push("upload");return {id:next};}
  if(p==="/deployments"&&b){rows=b.versions;id=rows.length===2?stage:restore;writes.push(rows.map(x=>[x.version_id,x.percentage]));return {id};}
  throw Error("unexpected_path");
 };
 const accept=async()=>{if(competing)id=restore;return {complete:!fail,cleanup:"confirmed",evidence:{apk_trial:{provider_oracle_match:!fail}}};};
 return {opts:{get,current:()=>{},verify:async()=>{},probe:async(v,s)=>probes.push([v,s]),accept},writes,probes};
}
test("exact fresh grant and only additional binary flag",()=>{assert.equal(parseGrant(GRANT),GRANT);for(const q of [{...GRANT,baseline_version:next},{...GRANT,worker:"production"},{...GRANT,request_id:"old"}])assert.throws(()=>parseGrant(q),/grant_denied/);const m=trialMetadata(version(BASE.version));assert.equal(m.bindings.filter(b=>b.type!=="inherit").length,1);assert.equal(binaryFingerprint(version(BASE.version),false),binaryFingerprint(version(next,true),true));assert.throws(()=>binaryFingerprint(version(next,true),false));assert.throws(()=>moduleBytes({...version(BASE.version),modules:[{name:"other.js",content_base64:"YQ=="}]},BASE.version));});
test("identical module zero-percent trial and restoration",async()=>{const f=fixture();const r=await previewBinary(f.opts);assert(r.preview_passed&&r.restored_verified&&!r.activated);assert.deepEqual(f.writes,["upload",[[BASE.version,100],[next,0]],[[BASE.version,100]]]);assert(f.probes.some(x=>x[0]===next&&x[1]===405));});
test("reject changed baseline provenance before write",async()=>{const f=fixture({wrongProvenance:true});const r=await previewBinary(f.opts);assert(!r.preview_passed);assert.equal(f.writes.length,0);});
test("retry only exact transient read-after-upload without repeating write",async()=>{const f=fixture({readFailures:2});const r=await previewBinary(f.opts);assert(r.preview_passed&&r.restored_verified);assert.equal(f.writes.filter(x=>x==="upload").length,1);});
test("no allocation after exhausted or unauthorized reconciliation",async()=>{for(const opts of [{readFailures:5},{readFailures:1,readError:"cloud_http_403"}]){const f=fixture(opts);const r=await previewBinary(f.opts);assert(!r.preview_passed);assert.deepEqual(f.writes,["upload"]);}});
test("fail before traffic allocation on namespace or module drift",async()=>{for(const opts of [{drift:true},{wrongBytes:true}]){const f=fixture(opts);const r=await previewBinary(f.opts);assert(!r.preview_passed);assert.deepEqual(f.writes,["upload"]);}});
test("restore owned zero-percent allocation even when binary acceptance fails",async()=>{const f=fixture({fail:true});const r=await previewBinary(f.opts);assert(!r.preview_passed&&r.restored_verified);assert.equal(f.writes.length,3);});
test("do not overwrite concurrent allocation",async()=>{const f=fixture({competing:true});const r=await previewBinary(f.opts);assert(!r.preview_passed&&!r.restored_verified&&r.manual_inspection_required);assert.equal(f.writes.length,2);});
test("adapter forbids nonstaging destinations and positive candidate allocation",async()=>{let calls=0;const get=cloud({account:"a".repeat(32),token:"fixture"},async()=>{calls++;return Response.json({success:true,result:{}});});for(const [p,b] of [["/subdomain",{}],["/module/"+next,undefined],["/deployments",{strategy:"percentage",versions:[{version_id:next,percentage:100}]}],["/deployments",{strategy:"percentage",versions:[{version_id:BASE.version,percentage:99},{version_id:next,percentage:1}]}]])await assert.rejects(get(p,b));assert.equal(calls,0);});
