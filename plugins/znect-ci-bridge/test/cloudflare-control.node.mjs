import test from "node:test";
import assert from "node:assert/strict";
import {parseRequest,makeGrant,activate} from "../deploy/public/github-control.mjs";
const sha="a".repeat(40),v="11111111-1111-1111-1111-111111111111",d="22222222-2222-2222-2222-222222222222",u="33333333-3333-3333-3333-333333333333";
test("strict request allowlist",()=>{
 assert.equal(parseRequest({operation:"inspect",request_id:"initial"}).operation,"inspect");
 assert.equal(parseRequest({operation:"original_receipts",request_id:"original-api-parameters-20261203"}).operation,"original_receipts");
 assert.throws(()=>parseRequest({operation:"original_receipts",request_id:"original-receipt-cursor-20261203"}));
 assert.throws(()=>parseRequest({operation:"original_receipts",request_id:"other"}));
 assert.throws(()=>parseRequest({operation:"original_receipts",request_id:"original-api-parameters-20261203",source_sha:sha}));
 assert.equal(parseRequest({operation:"deploy",request_id:"next",source_sha:sha}).source_sha,sha);
 assert.equal(parseRequest({operation:"acceptance",request_id:"test",source_sha:sha}).operation,"acceptance");
 assert.equal(parseRequest({operation:"original_upload",request_id:"original-2-0-0-upload-20261203",source_sha:sha,baseline_deployment:d,baseline_version:v}).operation,"original_upload");
 assert.throws(()=>parseRequest({operation:"original_upload",request_id:"original-policy-comparison-upload-20261203",source_sha:sha,baseline_deployment:d,baseline_version:v}));
 assert.throws(()=>parseRequest({operation:"original_upload",request_id:"other",source_sha:sha,baseline_deployment:d,baseline_version:v}));
 assert.equal(parseRequest({operation:"original_preview",request_id:"original-2-0-0-preview-20261203",source_sha:sha,baseline_deployment:d,baseline_version:v,uploaded_version:u}).operation,"original_preview");
 assert.throws(()=>parseRequest({operation:"original_preview",request_id:"original-routing-preview-receipts-20261203",source_sha:sha,baseline_deployment:d,baseline_version:v,uploaded_version:u}));
 assert.throws(()=>parseRequest({operation:"original_preview",request_id:"original-routing-preview-20261203",source_sha:sha,baseline_deployment:d,baseline_version:v,uploaded_version:u}));
 assert.throws(()=>parseRequest({operation:"original_preview",request_id:"original-routing-preview-evidence-20261203",source_sha:sha,baseline_deployment:d,baseline_version:v,uploaded_version:u}));
 assert.throws(()=>parseRequest({operation:"original_preview",request_id:"original-routing-preview-history-20261203",source_sha:sha,baseline_deployment:d,baseline_version:v,uploaded_version:u}));
 assert.throws(()=>parseRequest({operation:"original_preview",request_id:"original-routing-preview-20261203",source_sha:sha,baseline_deployment:d,baseline_version:v,uploaded_version:u,percentage:100}));
 for(const value of [null,{}, {operation:"shell",request_id:"x"},{operation:"legacy_update",request_id:"retired",source_sha:sha},{operation:"inspect",request_id:"x",worker:"other"},{operation:"deploy",request_id:"x",source_sha:"main"}])assert.throws(()=>parseRequest(value));
});
test("baseline must preserve configuration",()=>{
 const checks=Object.fromEntries(["durable_objects","rate_limits","session_secret_present","known_bindings_only","compatibility","migration","cron_disabled","preview_urls_disabled"].map(k=>[k,true]));
 checks.workers_dev_disabled=false;
 const report={status:"metadata_differs",deployment_id:d,active_version_id:v,checks};
 assert.deepEqual(makeGrant(report,sha),{kind:"upload",sha,deployment:d,version:v});
 assert.throws(()=>makeGrant({...report,checks:{...checks,session_secret_present:false}},sha));
});
test("activation uses only confirmed candidate and never force",async()=>{
 const creds={account:"a".repeat(32),token:"fixture"},grant={sha,version:v,deployment:d},result={uploaded_version_id:u,source_sha:sha,active_version_id:v,deployment_id:d,bindings_preserved:true,activated:false};
 let calls=0;
 const mock=async(url,options)=>{calls++;assert.ok(url.endsWith("/workers/scripts/znect-ci-bridge-public-candidate/deployments"));assert.equal(options.method,"POST");assert.equal(options.redirect,"error");assert.deepEqual(JSON.parse(options.body),{strategy:"percentage",versions:[{version_id:u,percentage:100}]});return new Response(JSON.stringify({success:true,result:{id:d}}));};
 await assert.rejects(activate(creds,grant,{...result,bindings_preserved:false},mock));
 assert.equal(calls,0);
 assert.equal(await activate(creds,grant,result,mock),d);
 assert.equal(calls,1);
 await assert.rejects(activate(creds,grant,result,async()=>new Response("",{status:403})),/HTTP 403/);
});

test("policy-comparison preview accepts only the new exact grant",()=>{const q={operation:"original_preview",request_id:"original-2-0-0-preview-20261203",source_sha:"a".repeat(40),baseline_deployment:"11111111-1111-4111-8111-111111111111",baseline_version:"22222222-2222-4222-8222-222222222222",uploaded_version:"33333333-3333-4333-8333-333333333333"};assert.equal(parseRequest(q).operation,"original_preview");assert.throws(()=>parseRequest({...q,request_id:"original-policy-comparison-preview-20261203"}));assert.throws(()=>parseRequest({...q,request_id:"original-routing-preview-receipts-20261203"}));});
