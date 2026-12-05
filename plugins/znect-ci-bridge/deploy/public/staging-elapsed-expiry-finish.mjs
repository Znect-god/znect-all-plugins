// Second phase: exact prior observation, no credential persisted between jobs.
// The two manual aliases are derived from the same existing protected credential.
// Do not claim exact boundary time, physical erasure, generated-token or OAuth expiry.
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {aliases,client,security} from "./staging-elapsed-expiry.mjs";
const PRIOR=Object.freeze({
 run_id:47512652593,job_id:145651199296,head:"b72d2fd1723e66c38a668f0542120ae3d8c65eb7",
 source:"b14efbe0be81ef5883b0a50a089ad774ca724e5f",
 observed_at:"2026-12-05T11:05:32.074Z",expires_at:"2026-12-05T12:05:30.762Z",
 alias_commitment:"eb05bccc2c115ab1d215215b06a5e8f7f3f7f9f2a7dbb3c18ff43fc8a72cc0c4"
});
const REQUEST=Object.freeze({operation:"staging_expiry_finish",request_id:"e8-elapsed-expiry-finish-20261205"});
const need=(v,code="invalid_response")=>{if(!v)throw Error(code);};
const key=/^[a-f0-9]{64}$/,pair=/^[a-f0-9]{64}\.[a-f0-9]{64}$/;
const safe=e=>/^(?:http_[1-5][0-9]{2}|invalid_response|wrong_runtime|not_yet_expired|credential_changed|old_alias_still_valid|session_shape|session_ttl|security_shape|request_limit|network_failure|response_limit|missing_credential|alias_collision|context_denied)$/.test(e?.message||"")?e.message:"probe_failed";
export async function finish({pat,call,now=Date.now,prior=PRIOR,fresh={web:randomBytes(32).toString("hex"),mcp:randomBytes(32).toString("hex")}}){
 const report={request_id:REQUEST.request_id,phase:"finish",prior_run_id:prior.run_id,source_sha:prior.source,checks:[],elapsed_expiry_verified:false,complete:false,old_cleanup:"not_attempted",control_cleanup:"not_created"};
 let stage="eligibility",old,controlAttempted=false;
 const mark=()=>report.checks.push(stage);
 const sec=(mode,token,expected=200)=>call("/public/security/"+mode,{token,expected,json:expected===200});
 const revoke=async(a)=>{try{await call("/public/session",{method:"DELETE",token:a.web,expected:204});}catch(e){if(e?.message!=="http_401")throw e;}await sec("web",a.web,401);await sec("mcp",a.mcp,401);};
 try{
  need(Number.isFinite(Date.parse(prior.expires_at))&&Date.parse(prior.observed_at)<Date.parse(prior.expires_at)&&now()>=Date.parse(prior.expires_at)+5000,"not_yet_expired");
  old=aliases(pat);need(old.commitment===prior.alias_commitment,"credential_changed");mark();
  stage="health";const h=await call("/health",{json:true});need(h?.status==="ok"&&h.product_version==="2.0.0"&&h.configured_source_sha===prior.source&&h.legacy_backend==="not_configured","wrong_runtime");mark();
  stage="old_aliases_denied";const observationStart=now();let unexpected=false;
  for(const mode of ["web","mcp"]){try{await sec(mode,old[mode],401);}catch(e){if(e?.message==="http_200")unexpected=true;else throw e;}}
  if(unexpected){report.old_cleanup="unconfirmed";try{await revoke(old);report.old_cleanup="revoked_after_failed_expiry";}catch{}throw Error("old_alias_still_valid");}
  report.old_cleanup="both_denied_without_revocation";report.expiry_observed_at=new Date(now()).toISOString();report.minimum_elapsed_after_expiry_ms=observationStart-Date.parse(prior.expires_at);mark();
  stage="fresh_control_aliases";need(key.test(fresh.web)&&key.test(fresh.mcp)&&fresh.web!==fresh.mcp&&[fresh.web,fresh.mcp].every(k=>k!==pat&&k!==old.web&&k!==old.mcp),"alias_collision");await sec("web",fresh.web,401);await sec("mcp",fresh.mcp,401);mark();
  stage="fresh_control_session";controlAttempted=true;report.control_cleanup="unconfirmed";const t=now();
  const s=await call("/public/session",{method:"POST",body:{circleToken:pat,projects:[{name:"Znect Build",repository:"https://github.com/Znect-god/znect-build",circleProject:"gh/Znect-god/znect-build"}],remember:false,manualWebToken:fresh.web,manualMcpToken:fresh.mcp},expected:201,json:true});
  need(pair.test(s?.webToken||"")&&pair.test(s?.mcpToken||"")&&s.webToken!==s.mcpToken&&s.webToken.split(".")[0]===s.mcpToken.split(".")[0],"session_shape");
  const expires=Date.parse(s.expiresAt);need(Number.isFinite(expires)&&new Date(expires).toISOString()===s.expiresAt&&expires>=t+3595000&&expires<=now()+3605000,"session_ttl");
  security(await sec("web",fresh.web),"web",s.expiresAt);security(await sec("mcp",fresh.mcp),"mcp",s.expiresAt);mark();
  stage="control_revocation";await revoke(fresh);report.control_cleanup="confirmed";controlAttempted=false;mark();
  report.elapsed_expiry_verified=true;report.complete=true;
 }catch(e){report.failure={stage,code:safe(e)};}
 finally{if(controlAttempted){try{await revoke(fresh);report.control_cleanup="confirmed";}catch{}}}
 return report;
}
async function selfTest(){
 const pat="fixture-credential",old=aliases(pat),fresh={web:"d".repeat(64),mcp:"e".repeat(64)},now=Date.parse(PRIOR.expires_at)+6000;
 const prior={...PRIOR,alias_commitment:old.commitment};let live=false,oldLive=false,calls=0,deleted=0;
 const fixture=async(p,o={})=>{calls++;let status=200,value;
  if(p==="/health")value={status:"ok",product_version:"2.0.0",configured_source_sha:prior.source,legacy_backend:"not_configured"};
  else if(p==="/public/session"&&o.method==="POST"){live=true;status=201;value={webToken:"a".repeat(64)+"."+"b".repeat(64),mcpToken:"a".repeat(64)+"."+"c".repeat(64),expiresAt:new Date(now+3600000).toISOString()};}
  else if(p==="/public/session"&&o.method==="DELETE"){if(o.token===old.web){oldLive=false;}else live=false;deleted++;status=204;}
  else {const mode=p.endsWith("/web")?"web":"mcp",valid=live&&o.token===fresh[mode]||oldLive&&o.token===old[mode];if(!valid)status=401;else value={schema:"public-security-v1",mode,provider:"circleci",permissions:"read-only",retention:"temporary",revocation_scope:"paired_session",expires_at:new Date(now+3600000).toISOString(),bridge_authentication:"verified_for_this_request",provider_connectivity:"not_checked",external_client_connection:"not_checked"};}
  need(status===(o.expected??200),"http_"+status);return value;};
 const run=(opts={})=>finish({pat,prior,fresh,call:fixture,now:()=>now,...opts});
 const early=await run({now:()=>now-2000});assert.equal(early.failure.code,"not_yet_expired");assert.equal(calls,0);
 const rotated=await run({pat:"different"});assert.equal(rotated.failure.code,"credential_changed");assert.equal(calls,0);
 const ok=await run();assert(ok.complete&&ok.elapsed_expiry_verified&&ok.checks.length===6&&deleted===1&&!live);assert.equal(ok.minimum_elapsed_after_expiry_ms,6000);
 for(const secret of [pat,old.web,old.mcp,fresh.web,fresh.mcp])assert(!JSON.stringify(ok).includes(secret));
 oldLive=true;const bad=await run();assert(!bad.complete&&!bad.elapsed_expiry_verified&&!oldLive&&bad.old_cleanup==="revoked_after_failed_expiry");
 const fail=await run({call:async(p,o)=>p==="/public/security/mcp"&&o?.token===fresh.mcp&&o.expected===200?Promise.reject(Error("http_503")):fixture(p,o)});assert(!fail.complete&&!live&&fail.control_cleanup==="confirmed");
 console.log("E8 elapsed-expiry finish fixtures PASS");
}
async function main(){
 if(process.argv[2]==="--self-test"){await selfTest();return;}
 if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REPOSITORY!=="Znect-god/znect-all-plugins"||process.env.GITHUB_REF!=="refs/heads/ci-bridge-2.0"||process.env.GITHUB_EVENT_NAME!=="push"||process.env.GITHUB_RUN_ATTEMPT!=="1")throw Error("context_denied");
 assert.deepEqual(JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8")),REQUEST);
 const receipt=await finish({pat:process.env.CIRCLECI_ACCEPTANCE_TOKEN,call:client()});
 console.log(JSON.stringify({e8_elapsed_expiry_finish:receipt}));if(!receipt.complete)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error("E8 elapsed-expiry finish rejected");process.exitCode=1;});
