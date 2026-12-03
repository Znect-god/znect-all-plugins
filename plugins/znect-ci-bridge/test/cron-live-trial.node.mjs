import test from "node:test";
import assert from "node:assert/strict";
import {parseLiveTrial,classifyTrial,createTrialClient,executeTrial,recoverTrial,waitForHandler,verifyCandidateLive,readActivePolicy,candidate,liveMarker,restoreMarker} from "../deploy/public/cron-live-trial.mjs";
import {preflightLease as oldLease} from "../deploy/public/cron-trial-preflight.mjs";
import {trialPin} from "../deploy/public/relay-trial-evidence.mjs";
import {parseRequest} from "../deploy/public/github-control.mjs";
const stage="11111111-1111-4111-8111-111111111111",restored="22222222-2222-4222-8222-222222222222",time=Date.parse("2026-12-03T20:00:00.000Z"),q={operation:"cron_live_trial",request_id:"original-cron-live-retry3-20261203",inbox_hash:"a".repeat(64),inbox_commit_fingerprint:"b".repeat(64),expires_at:new Date(time+600000).toISOString()};
const row=(id,version,message)=>({id,versions:[{version_id:version,percentage:100}],annotations:{"workers/message":message}});
const old=row(oldLease.deployment,oldLease.version,"old"),live=row(stage,candidate,liveMarker),back=row(restored,oldLease.version,restoreMarker);
const wrap=(...deployments)=>({deployments});
test("live trial accepts only fixed operation and shortened expiry; no arbitrary target",()=>{assert.equal(parseRequest(q),q);assert.equal(parseLiveTrial(q),q);for(const retired of ["original-cron-live-trial-20261203","original-cron-live-retry-20261203","original-cron-live-retry2-20261203"])assert.throws(()=>parseLiveTrial({...q,request_id:retired}));for(const patch of [{version:"foreign"},{request_id:"other"},{inbox_hash:"wrong"},{expires_at:trialPin.expires}])assert.throws(()=>parseLiveTrial({...q,...patch}));});
test("only exact annotated live stage with known predecessor is owned",()=>{assert.equal(classifyTrial(wrap(old)).state,"baseline");assert.equal(classifyTrial(wrap(live,old)).state,"owned_live");assert.equal(classifyTrial(wrap(back,live,old)).state,"restored");for(const h of [wrap({...live,annotations:{}} ,old),wrap(live,{...old,id:restored}),wrap(back,old),wrap({...live,versions:[{version_id:candidate,percentage:50},{version_id:oldLease.version,percentage:50}]},old)])assert.equal(classifyTrial(h).state,"foreign");});
function fixture(p={}){
 let h=wrap(old),now=time,activations=0,restores=[],probes=0;const deps={history:async()=>h,verifyMetadata:async()=>{},current:async()=>{},eligible:async()=>({eligible:true,request_sha256:p.badHash?"wrong":q.inbox_hash,expires_at:q.expires_at,run_fingerprint:trialPin.runHash}),oldProbe:async()=>{probes++;return {id:"build"};},candidateProbe:async()=>{if(p.badProbe)throw Error("live_probe_failed");},clock:()=>now,pause:async ms=>{now+=ms??7000;},observe:async()=>({scheduled_publication_observed:!p.noMarker}),activate:async()=>{activations++;h=wrap(live,old);if(p.ambiguous)throw Error("live_outcome_unknown");return {id:stage};},restore:async force=>{restores.push(force);if(!force&&!p.standard){if(p.drift)h=wrap({...live,annotations:{}},old);return {policy_rejection:true};}h=wrap(back,live,old);if(p.restoreUnknown)throw Error("live_outcome_unknown");return {id:restored};}};
 return {deps,activations:()=>activations,restores,probes:()=>probes,set:h2=>h=h2};
}
test("live trial restores exact old lease before success; known policy rejection is narrowly forced",async()=>{const f=fixture(),v=await executeTrial(q,f.deps);assert.equal(v.restored_verified,true);assert.equal(v.scheduled_marker_verified,true);assert.equal(v.private_report_verified,false);assert.equal(f.activations(),1);assert.deepEqual(f.restores,[false,true]);assert.equal(f.probes(),2);});
test("missing receipt, stale expiry, failed candidate health and ambiguous activation are safe",async()=>{const a=fixture({badHash:true});await assert.rejects(executeTrial(q,a.deps));assert.equal(a.activations(),0);const b=fixture();await assert.rejects(executeTrial({...q,expires_at:new Date(time+1000).toISOString()},b.deps));assert.equal(b.activations(),0);for(const patch of [{badProbe:true},{ambiguous:true},{noMarker:true},{restoreUnknown:true}]){const f=fixture(patch),v=await executeTrial(q,f.deps);assert.equal(v.restored_verified,true);if(!patch.restoreUnknown)assert.equal(v.scheduled_marker_verified,false);assert.deepEqual(f.restores,[false,true]);}});
test("independent recovery is idempotent and never forces a foreign lease",async()=>{const f=fixture();f.set(wrap(live,old));assert.equal((await recoverTrial(f.deps)).restored_verified,true);assert.equal((await recoverTrial(f.deps)).already_old,true);assert.equal(f.activations(),0);const g=fixture({drift:true});g.set(wrap(live,old));await assert.rejects(recoverTrial(g.deps));assert.deepEqual(g.restores,[false]);});
test("API client writes exact versions and tags; no activation force",async()=>{const calls=[];const a=createTrialClient({account:"a".repeat(32),token:"fixture"},async(url,o)=>{calls.push({url,method:o.method,body:o.body?JSON.parse(o.body):null});return Response.json({success:true,result:o.method==="GET"?wrap(old):{id:stage}});});await a.history();await a.activate();await a.restore(true);assert.equal(calls[0].method,"GET");assert.equal(calls[1].body.versions[0].version_id,candidate);assert.ok(!calls[1].url.includes("force"));assert.equal(calls[2].body.versions[0].version_id,oldLease.version);assert.ok(calls[2].url.endsWith("?force=true"));});

test("bounded propagation waits only for the expected old or new runtime",async()=>{let n=0,delays=[];assert.equal(await waitForHandler(async()=>({http:++n<3?404:401}),401,async ms=>delays.push(ms)),3);assert.deepEqual(delays,[5000,5000]);n=0;await assert.rejects(waitForHandler(async()=>({http:(n++,404)}),401,async()=>{}),/live_candidate_not_propagated/);assert.equal(n,8);await assert.rejects(waitForHandler(async()=>({http:500}),401,async()=>{}),/live_handler_unexpected/);assert.equal(await waitForHandler(async()=>({http:404}),404,async()=>{}),1);});

import {refreshDigest} from "../deploy/public/original-policy-upload.mjs";
test("live policy reads the active route only, with fixed digest and no preview override",async()=>{
 const web="a".repeat(64),reference={project_id:"build",connection_id:"ci"};let reads=0,probes=0,matched=true,scope=reference;const delays=[];
 const reader=token=>readActivePolicy(token,async(url,o)=>{
  reads++;assert.equal(url,"https://znect-ci-bridge.znect699.workers.dev/internal/relay-policy-status");assert.equal(o.method,"GET");assert.equal(o.headers.Authorization,"Bearer "+web);assert.equal(o.headers["Cloudflare-Workers-Version-Overrides"],undefined);assert.equal(o.headers["x-znect-expected-policy-sha256"],refreshDigest);assert.equal(o.redirect,"error");
  if(reads===1)return new Response(null,{status:404});return Response.json({policy_matches:matched});
 });
 const args={handler:async()=>({http:++probes===1?404:401}),scope:async()=>scope,reference,web,pause:async ms=>delays.push(ms),readPolicy:reader};
 await verifyCandidateLive(args);assert.equal(reads,2);assert.equal(probes,2);assert.deepEqual(delays,[5000,5000]);
 matched=false;await assert.rejects(verifyCandidateLive(args),/live_policy_or_scope_mismatch/);
 matched=true;scope={project_id:"foreign"};await assert.rejects(verifyCandidateLive(args),/live_policy_or_scope_mismatch/);
});
test("active policy propagation is bounded and fails closed on other errors",async()=>{
 const web="a".repeat(64);let reads=0,scopes=0,delays=0;
 const args={handler:async()=>({http:401}),scope:async()=>{scopes++;return {};},reference:{},web,pause:async()=>{delays++;},readPolicy:async()=>{reads++;return {http:404};}};
 await assert.rejects(verifyCandidateLive(args),/live_policy_not_propagated/);assert.equal(reads,3);assert.equal(delays,2);assert.equal(scopes,0);
 for(const status of [401,403,429,500])await assert.rejects(readActivePolicy(web,async()=>new Response(null,{status})),new RegExp("live_policy_http_"+status));
 await assert.rejects(readActivePolicy("bad",async()=>{throw Error("unexpected");}),/live_policy_credentials/);
 for(const data of [{policy_matches:true,unexpected:"x"},{policy_matches:"true"},null])await assert.rejects(readActivePolicy(web,async()=>Response.json(data)),/live_policy_response_invalid/);
 await assert.rejects(readActivePolicy(web,async()=>new Response("x".repeat(1025))),/live_policy_response_limit/);
 await assert.rejects(readActivePolicy(web,async()=>{throw Error("private diagnostic");}),/live_policy_transport/);
});

test("late preflight cannot activate after the minimum remaining window is lost",async()=>{const f=fixture();f.deps.current=async()=>f.deps.pause(370000);await assert.rejects(executeTrial(q,f.deps),/live_expiry_window/);assert.equal(f.activations(),0);});
