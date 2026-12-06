import test from "node:test";
import assert from "node:assert/strict";
import {activate,cloud,grant,next,parseGrant,ACTIVATION_PINS,verifyActivationDelta,DEADLINE_ACTIVATION,DEADLINE_ACTIVATION_PINS,verifyDeadlineActivationDelta} from "../deploy/public/staging-activate.mjs";
import {P2_REFRESH as refresh} from "../deploy/public/staging-update.mjs";
import {stagingConfig} from "../deploy/public/oauth-staging-create.mjs";
const {baseline,source,baselineSource:stagingSource,grant:uploadGrant}=refresh;
const activeId="12345678-1234-4321-8765-123456789abc",restoreId="22345678-1234-4321-8765-123456789abc";
function version(sha,id,profile={refresh,next,grant}){
 const {refresh:{source,grant:uploadGrant}}=profile;
 const c=stagingConfig("/fixture/src/public-worker.ts");
 return {id,annotations:{"workers/tag":sha,...(sha===source?{"workers/message":uploadGrant.request_id}:{})},resources:{bindings:[...Object.entries(c.vars).map(([name,text])=>({name,type:"plain_text",text:name==="ZNECT_PUBLIC_SOURCE_SHA"?sha:text})),{name:"PUBLIC_SESSION_KEY",type:"secret_text"},...c.durable_objects.bindings.map((b,i)=>({...b,type:"durable_object_namespace",namespace_id:String(i+1).repeat(32)})),...c.ratelimits.map(b=>({...b,type:"ratelimit"}))],script_runtime:{migration_tag:"public-v2",compatibility_flags:c.compatibility_flags,compatibility_date:c.compatibility_date}}};
}
function fixture({profile={refresh,next,grant},stale=false,drift=false,failHealth=false,competing=false,unknown=false,wrongProvenance=false,binaryFlag=false}={}){
 const {next,refresh}=profile,{baseline,source,baselineSource:stagingSource}=refresh;
 let id=stale?activeId:baseline.deployment,v=baseline.version;
 const writes=[],probes=[],old=version(stagingSource,baseline.version,profile),newVersion=version(source,next,profile);
 old.annotations["workers/message"]=wrongProvenance?"other":refresh.baselineMessage;
 if(binaryFlag)newVersion.resources.bindings.push({name:"PUBLIC_ARTIFACT_DOWNLOADS",type:"plain_text",text:"true"});
 if(drift)newVersion.resources.bindings.find(b=>b.name==="PUBLIC_SESSION_STORE").namespace_id="9".repeat(32);
 const get=async(p,b)=>{
  if(p==="/deployments?per_page=1")return {deployments:[{id,versions:[{version_id:v,percentage:100}]}]};
  if(p==="/versions?per_page=1")return {items:[{id:next}]};
  if(p==="/versions/"+baseline.version)return old;
  if(p==="/versions/"+next)return newVersion;
  if(p==="/subdomain")return {enabled:true,previews_enabled:false};
  if(p==="/schedules")return {schedules:[]};
  if(p==="/deployments"&&b){v=b.versions[0].version_id;writes.push(v);id=v===next?activeId:restoreId;if(unknown)throw Error("network");return {id};}
  throw Error("unexpected_path");
 };
 const probe=async sha=>{probes.push(sha);if(sha===source&&failHealth){if(competing)id=restoreId;throw Error("health");}};
 return {opts:{get,verify:async()=>{},guard:()=>{},probe,profile},writes,probes};
}
test("exact grant only",()=>{assert.equal(parseGrant(grant),grant);for(const q of [{operation:"staging_activate",request_id:"e6-staging-scope-fix-activate-20261205",source_sha:stagingSource,version_id:baseline.version},{...grant,version_id:baseline.version},{...grant,worker:"production"},{...grant,source_sha:stagingSource},null])assert.throws(()=>parseGrant(q),/grant_denied/);});
test("activate exact version and preserve resources",async()=>{const f=fixture();const r=await activate(f.opts);assert.equal(r.activated,true);assert.equal(r.deployment_id,activeId);assert.deepEqual(f.writes,[next]);assert.deepEqual(f.probes,[stagingSource,source]);});
test("refuse stale baseline or resource drift before writes",async()=>{for(const opts of [{stale:true},{drift:true},{wrongProvenance:true},{binaryFlag:true}]){const f=fixture(opts);await assert.rejects(activate(f.opts));assert.equal(f.writes.length,0);}});
test("rollback confirmed on health failure",async()=>{const f=fixture({failHealth:true});await assert.rejects(activate(f.opts),/activation_failed_rollback_confirmed/);assert.deepEqual(f.writes,[next,baseline.version]);assert.deepEqual(f.probes,[stagingSource,source,stagingSource]);});
test("do not overwrite concurrent deployment or blindly retry unknown write",async()=>{for(const [opts,code] of [[{failHealth:true,competing:true},/rollback_unconfirmed_reconcile/],[{unknown:true},/activation_outcome_reconcile/]]){const f=fixture(opts);await assert.rejects(activate(f.opts),code);assert.deepEqual(f.writes,[next]);}});
test("cloud adapter denies unpinned versions, routes and uploads",async()=>{let calls=0;const get=cloud({account:"a".repeat(32),token:"fixture"},async()=>{calls++;return Response.json({success:true,result:{}});});for(const [p,b] of [["/versions",{}],["/subdomain",{}],["/deployments",{strategy:"percentage",versions:[{version_id:activeId,percentage:100}]}],["/deployments",{strategy:"percentage",versions:[{version_id:next,percentage:50}]}]])await assert.rejects(get(p,b));assert.equal(calls,0);});

test("exact P2 source delta, not a wildcard grant",()=>{
 const paths=[...Object.keys(ACTIVATION_PINS),".github/znect-cloudflare-request.json","plugins/znect-ci-bridge/deploy/public/staging-activate.mjs","plugins/znect-ci-bridge/test/staging-activate.node.mjs"];
 verifyActivationDelta(paths,p=>ACTIVATION_PINS[p]);
 for(const x of [paths.slice(1),[...paths,"plugins/znect-ci-bridge/src/ui.ts"],[...paths.slice(1),paths[1]]])assert.throws(()=>verifyActivationDelta(x,p=>ACTIVATION_PINS[p]),/source_changed/);
 assert.throws(()=>verifyActivationDelta(paths,()=>"0".repeat(40)),/reviewed_delta_changed/);
});


test("deadline activation admits only exact newly uploaded staging version and source",()=>{
 const p=DEADLINE_ACTIVATION;
 assert.equal(parseGrant(p.grant,p),p.grant);
 for(const q of [grant,{...p.grant,version_id:p.refresh.baseline.version},{...p.grant,source_sha:p.refresh.baselineSource},{...p.grant,worker:"production"}])assert.throws(()=>parseGrant(q,p),/grant_denied/);
 const paths=[...Object.keys(DEADLINE_ACTIVATION_PINS),".github/znect-cloudflare-request.json","plugins/znect-ci-bridge/deploy/public/staging-activate.mjs","plugins/znect-ci-bridge/test/staging-activate.node.mjs"];
 verifyDeadlineActivationDelta(paths,p=>DEADLINE_ACTIVATION_PINS[p]);
 assert.throws(()=>verifyDeadlineActivationDelta([...paths,"plugins/znect-ci-bridge/src/security.ts"],p=>DEADLINE_ACTIVATION_PINS[p]),/source_changed/);
 assert.throws(()=>verifyDeadlineActivationDelta(paths,()=>"0".repeat(40)),/reviewed_delta_changed/);
});
test("deadline activation verifies current staging allocation and exact isolated resources",async()=>{
 const p=DEADLINE_ACTIVATION,f=fixture({profile:p});
 const r=await activate(f.opts);
 assert.equal(r.source_sha,p.refresh.source);assert.equal(r.version_id,p.next);assert.equal(r.production_changed,false);
 assert.deepEqual(f.writes,[p.next]);assert.deepEqual(f.probes,[p.refresh.baselineSource,p.refresh.source]);
 for(const opts of [{stale:true},{drift:true},{wrongProvenance:true},{binaryFlag:true}]){const x=fixture({profile:p,...opts});await assert.rejects(activate(x.opts));assert.equal(x.writes.length,0);}
});
test("deadline activation rolls back only its own deployment and never repeats ambiguous writes",async()=>{
 const p=DEADLINE_ACTIVATION,f=fixture({profile:p,failHealth:true});
 await assert.rejects(activate(f.opts),/activation_failed_rollback_confirmed/);assert.deepEqual(f.writes,[p.next,p.refresh.baseline.version]);
 for(const [opts,code] of [[{failHealth:true,competing:true},/rollback_unconfirmed_reconcile/],[{unknown:true},/activation_outcome_reconcile/]]){const x=fixture({profile:p,...opts});await assert.rejects(activate(x.opts),code);assert.deepEqual(x.writes,[p.next]);}
});
test("deadline cloud adapter only permits new staging version or exact old rollback",async()=>{
 const p=DEADLINE_ACTIVATION;let calls=0;
 const get=cloud({account:"a".repeat(32),token:"fixture"},async()=>{calls++;return Response.json({success:true,result:{}});},p);
 for(const [path,b] of [["/versions/"+refresh.baseline.version,undefined],["/deployments",{strategy:"percentage",versions:[{version_id:refresh.baseline.version,percentage:100}]}],["/deployments",{strategy:"percentage",versions:[{version_id:p.next,percentage:50}]}],["/subdomain",{}]])await assert.rejects(get(path,b));
 assert.equal(calls,0);
 for(const id of [p.next,p.refresh.baseline.version])await get("/deployments",{strategy:"percentage",versions:[{version_id:id,percentage:100}]});
 assert.equal(calls,2);
});
