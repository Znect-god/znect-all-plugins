import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {eligibilityGrant,parseEligibilityGrant,inspectEligibility} from "../deploy/public/relay-eligibility.mjs";
import {parseRequest} from "../deploy/public/github-control.mjs";
const id="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",recipe="a".repeat(40),source="b".repeat(40),created="2026-12-03T12:53:36.000Z",now=Date.parse(created)+3600000,project={id:"build",provider:"circleci"},scope={project_id:"build",connection_id:"circleci"};
const product={id:"bridge",repository:"Example/Bridge",source_ref:"current",source_path:"plugins/bridge"};
const policyRaw=JSON.stringify({version:1,destination:{repository:"Example/Private",branch:"reports"},routes:[{id:"central-main",project_id:"build",connection_id:"circleci",recipe_repository:"Example/Build",targets:["acceptance"],branch_prefixes:[],branches:["main"],mode:"observed",recipe_bindings:[{recipe_sha:recipe,source_sha:source,target:"acceptance",product}]}]});
const hash=x=>createHash("sha256").update(x).digest("hex");
function fixture(patch={}){
 const run={id,projectId:"build",branch:"main",commitSha:recipe,status:"success",providerPhase:"ended",createdAt:created,...patch.run};
 let reads=0;const args={policyRaw,now,scope,rows:{project,runs:[run],...patch.rows},slug:"gh/Example/Build",readPipeline:async()=>{reads++;return {id,project_slug:"gh/Example/Build",vcs:{branch:"main",revision:recipe},...patch.pipeline};},readValues:async()=>{throw Error("unexpected_values");},expectedRunHash:hash(id),...patch.args};
 return {args,reads:()=>reads};
}
test("exact read-only request grant",()=>{assert.equal(parseRequest(eligibilityGrant),eligibilityGrant);assert.equal(parseEligibilityGrant(eligibilityGrant),eligibilityGrant);assert.throws(()=>parseRequest({...eligibilityGrant,write:true}));assert.throws(()=>parseRequest({...eligibilityGrant,request_id:"other"}));});
test("exact eligible receipt is prepared, no private UUID leaves report",async()=>{const f=fixture(),r=await inspectEligibility(f.args);assert.equal(r.eligible,true);assert.equal(r.not_before,created);assert.equal(r.expires_at,"2026-12-04T12:53:36.000Z");assert.equal(r.mutated,false);assert.equal(f.reads(),1);assert.ok(!JSON.stringify(r).includes(id));});
test("missing and expiring run do not read provider",async()=>{const a=fixture({run:{id:other}}),b=fixture({args:{now:Date.parse(created)+86400000-1000}});for(const f of [a,b]){assert.equal((await inspectEligibility(f.args)).eligible,false);assert.equal(f.reads(),0);}});
test("foreign identity, incomplete list, nonterminal and wrong independent revision fail",async()=>{for(const p of [{rows:{response_truncated:true}},{run:{status:"running"}},{run:{branch:"other"}},{run:{projectId:"foreign"}},{pipeline:{vcs:{branch:"main",revision:"c".repeat(40)}}}])await assert.rejects(inspectEligibility(fixture(p).args));});

test("new retry can only shorten the approved original window and use the exact second request id",async()=>{const f=fixture({args:{expiresAt:new Date(now+600000).toISOString(),requestId:"cibridge-relay-live-retry-20261203"}});const a=await inspectEligibility(f.args);assert.equal(a.eligible,true);assert.equal(a.expires_at,f.args.expiresAt);assert.equal((await inspectEligibility({...f.args,requestId:"cibridge-relay-live-retry2-20261203"})).eligible,true);await assert.rejects(inspectEligibility(fixture({args:{requestId:"foreign"}}).args));await assert.rejects(inspectEligibility(fixture({args:{expiresAt:"2026-12-05T12:53:36.000Z"}}).args));});

test("fourth bounded live receipt uses exact fresh id, still within original lifetime",async()=>{const f=fixture({args:{expiresAt:new Date(now+600000).toISOString(),requestId:"cibridge-relay-live-retry3-20261203"}});const a=await inspectEligibility(f.args);assert.equal(a.eligible,true);assert.equal(a.expires_at,f.args.expiresAt);});
