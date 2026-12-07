// Maintainer-only final P3 native POST: existing isolated module, no upload,
// no positive candidate traffic, one exact historical APK, no REST repetition.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {cloud,allocation,p2Fingerprint,p2ModuleBytes,DEADLINE_PROFILE} from "../../plugins/znect-ci-bridge/deploy/public/staging-binary-preview.mjs";
import {githubReader,verifyChecks} from "../../plugins/znect-ci-bridge/deploy/public/build.mjs";
import {runFinalNativePreview} from "./cibridge-web-staging.mjs";
const GRANT=Object.freeze({"operation":"staging_native_final","request_id":"p3-final-native-only-20261207-02","source_sha":"ca177a7364f77eb0977f0ebf5e22650b4ee77c87","baseline_version":"13921e5f-e599-4653-9515-2fb10afef702","baseline_deployment":"ea546603-fa83-4f3d-93e3-ad6a837cebb7","trial_version":"8d804737-4842-4383-be2c-602327d5ccbf","module_sha256":"2bb4da16a0b71d6cafb34f7c1a5606c00444c98ace837d198fb950840e872601","not_before":"2026-12-07T00:55:00Z","not_after":"2026-12-07T01:35:00Z"});
const PROFILE=Object.freeze({...DEADLINE_PROFILE,base:Object.freeze({...DEADLINE_PROFILE.base,deployment:GRANT.baseline_deployment}),grant:GRANT});
const ORIGIN="https://znect-ci-bridge-public-e6-oauth-staging.znect699.workers.dev";
const WORKER="znect-ci-bridge-public-e6-oauth-staging";
const APPROVAL=".github/cibridge-native-final-approval.json",REQUEST=".github/znect-cloudflare-request.json";
const SHA="2a4a2e16bdf4d0494b0b459991677efb58a48f20b2258afe0496e240a92b1c7d";
const need=(v,c)=>{if(!v)throw Error(c);};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const digest=b=>createHash("sha256").update(b).digest("hex");
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function parseGrant(q,now=Date.now()){
 need(q&&Object.keys(q).sort().join(",")===Object.keys(GRANT).sort().join(",")&&Object.entries(GRANT).every(([k,v])=>q[k]===v),"grant_denied");
 need(Number.isFinite(now)&&now>=Date.parse(GRANT.not_before)&&now<=Date.parse(GRANT.not_after),"grant_expired");
 return q;
}
function validateReceipt(r){
 const a=r?.evidence?.apk_trial;
 need(r?.receipt_version===2&&r.request_id===GRANT.request_id&&r.source_sha===GRANT.source_sha&&r.transport==="web-rest+mcp-protocol"&&r.direct_chat_http===false&&r.complete===true&&r.cleanup==="confirmed"&&r.failure===undefined,"receipt_failed");
 need(["health","anonymous_denied","session","scope","wrong_mode","foreign_scope","runs","mcp_catalog","mcp_wrong_mode","apk_binary_preview","repeat_authenticated_read"].every(k=>r.checks?.[k]===true),"receipt_checks_failed");
 need(a?.scope==="isolated_zero_traffic_native_only"&&a.native_tested_this_run===true&&a.native_bytes===48962243&&a.native_sha256===SHA&&a.native_one_use_http===409&&a.provider_oracle_match===true&&a.client_requests===6&&a.ordinary_route_disabled_http===404&&a.wrong_mode_http===401&&a.foreign_scope_http===404&&a.actual_browser_disk_tested===false&&a.raw_bytes_persisted===false&&a.rest_resumed_bytes===undefined&&a.job_sha256==="975b9b989a3f9219d60995566cedd27b9e930547f9023e937ca6ad6e29a37ffb"&&a.workflow_sha256==="12e938b3ad37cc07827762afe85743539e8b0e236788fb4647f058461005a0d3"&&a.path_sha256==="6ee56501276bd5958a3f217282e6f19be9610c0c8c9cc5ffdad039f0b47b7099"&&a.execution===0,"native_receipt_failed");
 return true;
}
const oldOnly=()=>({strategy:"percentage",versions:[{version_id:PROFILE.base.version,percentage:100}]});
const trialAllocation=()=>({strategy:"percentage",versions:[{version_id:PROFILE.base.version,percentage:100},{version_id:PROFILE.trial.version,percentage:0}]});
function safeCode(e){return /^[a-z0-9_]{1,80}$/.test(e?.message||"")?e.message:"operation_failed";}
async function trial({get,current,verify,probe,accept,wait=async()=>{}}){
 const out={source_sha:PROFILE.source,request_id:GRANT.request_id,baseline_version:PROFILE.base.version,baseline_deployment:PROFILE.base.deployment,trial_version:PROFILE.trial.version,stage_deployment:null,restored_deployment:null,restored_verified:false,complete:false,activated:false,production_changed:false,uploaded:false,ordinary_traffic_percent:100,preview_traffic_percent:0,failure:null,restore_failure:null};
 const alloc=(id,next)=>get("/deployments?per_page=1").then(x=>allocation(x,id,next,PROFILE));
 async function resources(){
  const [base,latest,sub,schedules,preview]=await Promise.all([get("/versions/"+PROFILE.base.version),get("/versions?per_page=1"),get("/subdomain"),get("/schedules"),get("/versions/"+PROFILE.trial.version)]);
  need(base.id===PROFILE.base.version&&base.annotations?.["workers/message"]===PROFILE.baseMessage&&latest.items?.[0]?.id===PROFILE.trial.version&&preview.id===PROFILE.trial.version&&preview.annotations?.["workers/message"]===PROFILE.trial.message&&sub.enabled===true&&sub.previews_enabled===false&&Array.isArray(schedules.schedules)&&schedules.schedules.length===0,"resource_drift");
  const fp=p2Fingerprint(base,false,PROFILE.source);need(p2Fingerprint(preview,true,PROFILE.source)===fp,"resource_drift");return fp;
 }
 let owned=null,writeAttempted=false;
 try{
  current();await verify();await alloc(PROFILE.base.deployment);
  const fp=await resources();await probe(null,404);
  const [base,preview]=await Promise.all([get("/module/"+PROFILE.base.version),get("/module/"+PROFILE.trial.version)]);
  const b=p2ModuleBytes(base,PROFILE.base.version,PROFILE.baseMessage,PROFILE.source),p=p2ModuleBytes(preview,PROFILE.trial.version,PROFILE.trial.message,PROFILE.source);
  need(b.length===PROFILE.trial.moduleBytes&&p.length===b.length&&digest(b)===GRANT.module_sha256&&digest(p)===GRANT.module_sha256,"module_drift");
  current();await alloc(PROFILE.base.deployment);need(await resources()===fp,"resource_drift");current();
  writeAttempted=true;const d=await get("/deployments",trialAllocation());need(uuid.test(d.id||"")&&d.id!==PROFILE.base.deployment,"stage_identity_invalid");owned=d.id;out.stage_deployment=owned;
  await alloc(owned,PROFILE.trial.version);await wait();await probe(null,404);await probe(PROFILE.trial.version,405);
  current();out.evidence=await accept(PROFILE.trial.version);validateReceipt(out.evidence);
  await alloc(owned,PROFILE.trial.version);need(await resources()===fp,"resource_drift");out.complete=true;
 }catch(e){out.failure=safeCode(e);}
 finally{
  if(owned){
   try{
    await alloc(owned,PROFILE.trial.version);
    const d=await get("/deployments",oldOnly());need(uuid.test(d.id||"")&&d.id!==owned,"restore_identity_invalid");out.restored_deployment=d.id;
    await alloc(d.id);await wait();await probe(null,404);out.restored_verified=true;
   }catch(e){out.restore_failure=safeCode(e);}
  }
 }
 out.manual_inspection_required=writeAttempted&&!out.restored_verified;
 out.complete=out.complete&&out.restored_verified;
 return out;
}
function git(args){return execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000,maxBuffer:16384,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"}}).trim();}
function current(){
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head,"context_denied");
 need(git(["ls-remote","https://github.com/Znect-god/znect-all-plugins.git","refs/heads/ci-bridge-2.0"])===head+"\trefs/heads/ci-bridge-2.0","stale_request");
 need(git(["diff","--name-only",head+"^",head])===REQUEST&&git(["status","--porcelain","--untracked-files=no"])==="","request_only_required");
 const q=readFileSync(REQUEST,"utf8");need(q===readFileSync(APPROVAL,"utf8")&&q.trim()===git(["show",head+"^:"+APPROVAL]),"approval_mismatch");parseGrant(JSON.parse(q));
}
async function probe(version,expected){
 const headers={Accept:"application/json",...(version?{"Cloudflare-Workers-Version-Overrides":WORKER+'="'+version+'"'}:{})};
 for(let attempt=0;attempt<5;attempt++){
  const h=await fetch(ORIGIN+"/health",{headers,redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(15000)});
  need(h.ok,"health_failed");const raw=await h.text();need(raw.length<=8192,"health_failed");const x=JSON.parse(raw);
  need(x.status==="ok"&&x.product_version==="2.0.0"&&x.configured_source_sha===PROFILE.source&&x.legacy_backend==="not_configured","wrong_runtime");
  const r=await fetch(ORIGIN+"/artifact-transfer/ticket",{headers,redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(15000)});const status=r.status;await r.body?.cancel();
  if(status===expected)return;if(status===404&&expected===405&&attempt<4){await pause(2000);continue;}throw Error("binary_route_mismatch");
 }
 throw Error("binary_route_mismatch");
}
function fixtureReceipt(){
 return {receipt_version:2,request_id:GRANT.request_id,source_sha:GRANT.source_sha,transport:"web-rest+mcp-protocol",direct_chat_http:false,complete:true,cleanup:"confirmed",checks:Object.fromEntries(["health","anonymous_denied","session","scope","wrong_mode","foreign_scope","runs","mcp_catalog","mcp_wrong_mode","apk_binary_preview","repeat_authenticated_read"].map(k=>[k,true])),evidence:{apk_trial:{scope:"isolated_zero_traffic_native_only",native_tested_this_run:true,native_bytes:48962243,native_sha256:SHA,native_one_use_http:409,provider_oracle_match:true,client_requests:6,ordinary_route_disabled_http:404,wrong_mode_http:401,foreign_scope_http:404,actual_browser_disk_tested:false,raw_bytes_persisted:false,job_sha256:"975b9b989a3f9219d60995566cedd27b9e930547f9023e937ca6ad6e29a37ffb",workflow_sha256:"12e938b3ad37cc07827762afe85743539e8b0e236788fb4647f058461005a0d3",path_sha256:"6ee56501276bd5958a3f217282e6f19be9610c0c8c9cc5ffdad039f0b47b7099",execution:0}}};
}
async function selfTest(){
 const now=Date.parse(GRANT.not_before);assert.equal(parseGrant(GRANT,now),GRANT);assert.throws(()=>parseGrant(GRANT,now-1),/grant_expired/);assert.throws(()=>parseGrant({...GRANT,trial_version:PROFILE.base.version},now),/grant_denied/);
 assert(validateReceipt(fixtureReceipt()));
 for(const mutate of [r=>r.cleanup="unconfirmed",r=>r.evidence.apk_trial.native_bytes--,r=>r.evidence.apk_trial.native_sha256="0".repeat(64),r=>r.evidence.apk_trial.native_one_use_http=200,r=>r.evidence.apk_trial.rest_resumed_bytes=1,r=>r.evidence.apk_trial.actual_browser_disk_tested=true,r=>r.checks.scope=false,r=>r.source_sha="0".repeat(40)]){const r=fixtureReceipt();mutate(r);assert.throws(()=>validateReceipt(r));}
 // Refuse drift before any write, even on an otherwise eligible provider.
 let writes=0;const r=await trial({current:()=>{},verify:async()=>{},get:async(p,b)=>{if(b)writes++;return {deployments:[]};},probe:async()=>{},accept:async()=>assert.fail("no read")});assert(!r.complete&&!r.manual_inspection_required);assert.equal(writes,0);
 console.log("Final native grant, receipt and fail-closed fixtures 13/13 PASS");
}
async function main(){
 if(process.argv[2]==="--self-test"){await selfTest();return;}
 current();
 if(process.argv[2]==="--validate-request"){console.log("FINAL_NATIVE_REQUEST_VALIDATED");return;}
 need(process.argv.length===2,"argument_denied");
 const pat=process.env.CIRCLECI_ACCEPTANCE_TOKEN;need(/^[!-~]{8,512}$/.test(pat||""),"acceptance_token_missing");
 const get=cloud({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},fetch,PROFILE);
 const result=await trial({get,current,verify:()=>verifyChecks(PROFILE.source,githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||"")),probe,accept:v=>runFinalNativePreview(v,pat),wait:()=>pause(4000)});
 console.log("FINAL_NATIVE_RECEIPT "+JSON.stringify(result));if(!result.complete)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("FINAL_NATIVE_FAILED "+safeCode(e));process.exitCode=1;});
