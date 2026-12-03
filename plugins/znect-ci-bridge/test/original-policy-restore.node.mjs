import test from "node:test";
import assert from "node:assert/strict";
import {request,restoreGrant,expectedSecretRejection,createRestoreClient,recoverOriginal} from "../deploy/public/original-policy-restore.mjs";
import {parseRequest} from "../deploy/public/github-control.mjs";
const restored="12345678-1234-4234-8234-123456789abc";
const err=message=>({success:false,errors:[{code:10220,message}]});
test("grant can restore only the exact old version and owned stage",()=>{assert.equal(parseRequest(request),request);assert.equal(restoreGrant(request),request);for(const k of Object.keys(request))assert.throws(()=>restoreGrant({...request,[k]:"wrong"}));assert.throws(()=>restoreGrant({...request,force:true}));});
test("only explicit single policy-secret rejection permits override",()=>{
 const message="Cannot rollback. The following secrets have changed: ZNECT_RELAY_POLICY";
 assert.equal(expectedSecretRejection(400,err(message)),true);
 for(const x of [err(message+", OTHER"),err("The following secrets have changed: OTHER"),{success:false,errors:[{code:10221,message}]},{success:false,errors:[...err(message).errors,{code:1,message:"other"}]}])assert.equal(expectedSecretRejection(400,x),false);
 assert.equal(expectedSecretRejection(500,err(message)),false);
});
test("API client sends only fixed old 100% allocation, no secret values in returned errors",async()=>{
 const calls=[];const post=createRestoreClient({account:"a".repeat(32),token:"fixture"},async(url,opt)=>{calls.push({url,opt});return calls.length===1?Response.json(err("The following secrets have changed: ZNECT_RELAY_POLICY"),{status:400}):Response.json({success:true,result:{id:restored}});});
 assert.deepEqual(await post(false),{id:null,expected_secret_change:true});assert.deepEqual(await post(true),{id:restored,expected_secret_change:false});
 for(const c of calls){assert.equal(c.opt.method,"POST");assert.equal(c.opt.redirect,"error");assert.deepEqual(JSON.parse(c.opt.body),{strategy:"percentage",versions:[{version_id:request.baseline_version,percentage:100}]});}
 assert.ok(calls[0].url.endsWith("/deployments"));assert.ok(calls[1].url.endsWith("/deployments?force=true"));
 const deny=createRestoreClient({account:"a".repeat(32),token:"fixture"},async()=>Response.json(err("secret value must not escape"),{status:400}));await assert.rejects(deny(),/^Error: restore_http_400$/);
});
function fixture({already=false,foreign=false,drift=false,unknown=false,standard=false,wrongReceipt=false,authDrift=false}={}){
 let state=already?"old_only":foreign?"foreign_or_unexpected":"owned_zero_stage",reads=0,probes=0;const calls=[];
 const inspect=async()=>{reads++;return {state:drift&&reads===3?"foreign_or_unexpected":state,deployment_id:state==="old_only"?restored:request.stage_deployment,old_percentage:100,candidate_percentage:0,unknown_version_count:0,latest_is_reviewed_clone:true,bindings_and_code_match:true,routing_preserved:true};};
 const post=async force=>{calls.push(force);if(unknown)throw Error("restore_outcome_unknown");if(!force&&!standard)return {id:null,expected_secret_change:true};state="old_only";return {id:wrongReceipt?"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa":restored,expected_secret_change:false};};
 return {calls,deps:{inspect,current:()=>{},probe:async()=>({project_id:authDrift&&++probes>1?"wrong":"build",connection_id:"circleci"}),post}};
}
test("known rejection allows one exact rechecked restore, never promotion",async()=>{
 const f=fixture(),r=await recoverOriginal(request,f.deps);assert.deepEqual(f.calls,[false,true]);assert.equal(r.restored_verified,true);assert.equal(r.force_used,true);assert.equal(r.activated,false);
 const s=fixture({standard:true}),v=await recoverOriginal(request,s.deps);assert.deepEqual(s.calls,[false]);assert.equal(v.force_used,false);
 const a=fixture({already:true});assert.equal((await recoverOriginal(request,a.deps)).already_restored,true);assert.equal(a.calls.length,0);
});
test("foreign stage, drift or unknown outcome cannot trigger forced write",async()=>{
 for(const patch of [{foreign:true},{drift:true},{unknown:true},{wrongReceipt:true},{authDrift:true}]){
  const f=fixture(patch);await assert.rejects(recoverOriginal(request,f.deps));assert.ok(f.calls.length<=(patch.foreign?0:patch.drift||patch.unknown?1:2));if(patch.drift||patch.unknown)assert.ok(!f.calls.includes(true));
 }
});
