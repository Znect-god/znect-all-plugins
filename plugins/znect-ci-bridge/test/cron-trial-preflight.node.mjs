import test from "node:test";
import assert from "node:assert/strict";
import {preflightGrant,parseCronPreflight,eventEvidence,queryCron,oldLease,preflightLease} from "../deploy/public/cron-trial-preflight.mjs";
import {parseRequest} from "../deploy/public/github-control.mjs";
const from=1000000,to=1100000,version=oldLease.version,opts={from,to,version};
const event={timestamp:1050000,"$workers":{scriptName:"znect-ci-bridge",scriptVersion:{id:version},eventType:"cron"},"$metadata":{message:"configured-private-relay: published"}};
const wrap=events=>({events:{events}});
test("exact read-only preflight grant",()=>{assert.equal(parseRequest(preflightGrant),preflightGrant);assert.equal(parseCronPreflight(preflightGrant),preflightGrant);assert.throws(()=>parseRequest({...preflightGrant,activate:true}));});
test("only genuine scoped scheduled events and exact publication marker count",()=>{
 assert.equal(eventEvidence(wrap([event]),opts).version_confirmed,true);
 assert.equal(eventEvidence(wrap([event]),{...opts,published:true}).scheduled_publication_observed,true);
 for(const patch of [{timestamp:from-1},{"$workers":{...event["$workers"],eventType:"fetch"}},{"$workers":{...event["$workers"],scriptVersion:{id:"foreign"}}},{"$workers":{...event["$workers"],preview:{id:"x"}}}])assert.equal(eventEvidence(wrap([{...event,...patch}]),opts).matched_events,0);
 assert.equal(eventEvidence(wrap([{...event,"$metadata":{message:"configured-private-relay: already_exists"}}]),{...opts,published:true}).matched_events,0);
});
test("telemetry query is bounded, scoped and no raw response is returned",async()=>{
 const creds={account:"a".repeat(32),token:"fixture"};
 const result=await queryCron(creds,opts,async(url,o)=>{assert.ok(url.endsWith("/workers/observability/telemetry/query"));assert.equal(o.method,"POST");const q=JSON.parse(o.body);assert.equal(q.dry,true);assert.equal(q.limit,50);assert.equal(q.parameters.filters[1].value,version);return Response.json({success:true,result:wrap([event])});});
 assert.equal(result.matched_events,1);assert.ok(!JSON.stringify(result).includes(version));
 await assert.rejects(queryCron(creds,{...opts,version:"other"},async()=>{throw Error("unexpected");}),/cron_query_scope/);
});

test("restored preflight uses a new read-only lease without changing historical recovery pins",()=>{assert.equal(preflightLease.version,oldLease.version);assert.notEqual(preflightLease.deployment,oldLease.deployment);assert.throws(()=>parseCronPreflight({operation:"cron_trial_preflight",request_id:"original-cron-trial-preflight-20261203"}));});
