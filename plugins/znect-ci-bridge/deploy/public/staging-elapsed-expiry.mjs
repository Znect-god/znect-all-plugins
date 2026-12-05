// First phase of an elapsed-expiry observation on the existing isolated worker.
// No runner sleep, no saved connection, no deployment, no raw keys in receipts.
// A separate fresh request and positive control are required after expires_at.
import assert from "node:assert/strict";
import {createHmac,createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
const ORIGIN="https://znect-ci-bridge-public-e6-oauth-staging.znect699.workers.dev";
const SOURCE="b14efbe0be81ef5883b0a50a089ad774ca724e5f";
const REQUEST=Object.freeze({operation:"staging_expiry_start",request_id:"e8-elapsed-expiry-start-20261205"});
const key=/^[a-f0-9]{64}$/,pair=/^[a-f0-9]{64}\.[a-f0-9]{64}$/;
const need=(value,code="invalid_response")=>{if(!value)throw Error(code);};
const allowed=new Set(["/health","/public/session","/public/security/web","/public/security/mcp"]);
function aliases(pat){
 need(typeof pat==="string"&&pat.length>0,"missing_credential");
 const derive=mode=>createHmac("sha256",pat).update("znect-ci-bridge/e8/elapsed-expiry/v1\0"+ORIGIN+"\0"+REQUEST.request_id+"\0"+mode).digest("hex");
 const web=derive("web"),mcp=derive("mcp");
 need(web!==mcp&&web!==pat&&mcp!==pat,"alias_collision");
 return {web,mcp,commitment:createHash("sha256").update(web+"\0"+mcp).digest("hex")};
}
function requestShape(value){assert.deepEqual(value,REQUEST);return value;}
function client(fetcher=fetch){
 let count=0;
 return async(path,{method="GET",token,body,expected=200,json=false}={})=>{
  need(allowed.has(path)&&++count<=20,"request_limit");
  const headers={Accept:"application/json",Origin:ORIGIN,...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json"}:{})};
  let r;try{r=await fetcher(ORIGIN+path,{method,headers,...(body?{body:JSON.stringify(body)}:{}),redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(20000)});}catch{throw Error("network_failure");}
  if(r.status!==expected){await r.body?.cancel().catch(()=>{});throw Error("http_"+r.status);}
  if(!json){await r.body?.cancel().catch(()=>{});return;}
  let n=0;const chunks=[];for await(const c of r.body){n+=c.byteLength;need(n<=65536,"response_limit");chunks.push(c);}
  try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("invalid_response");}
 };
}
function security(s,mode,expires){
 need(s?.schema==="public-security-v1"&&s.mode===mode&&s.provider==="circleci"&&s.permissions==="read-only"&&s.retention==="temporary"&&s.revocation_scope==="paired_session"&&s.expires_at===expires&&s.bridge_authentication==="verified_for_this_request"&&s.provider_connectivity==="not_checked"&&s.external_client_connection==="not_checked","security_shape");
}
const safeError=e=>/^(?:http_[1-5][0-9]{2}|request_limit|network_failure|response_limit|invalid_response|wrong_runtime|session_shape|session_ttl|security_shape|missing_credential|alias_collision|context_denied)$/.test(e?.message||"")?e.message:"probe_failed";
export async function start({pat,call,now=Date.now}){
 const a=aliases(pat),report={request_id:REQUEST.request_id,source_sha:SOURCE,phase:"start",checks:[],elapsed_expiry_verified:false,complete:false,cleanup:"not_created"};
 let stage="health",attempted=false;
 const mark=()=>report.checks.push(stage);
 const sec=(mode,token,expected=200)=>call("/public/security/"+mode,{token,expected,json:expected===200});
 try{
  const h=await call("/health",{json:true});
  need(h?.status==="ok"&&h.product_version==="2.0.0"&&h.configured_source_sha===SOURCE&&h.legacy_backend==="not_configured","wrong_runtime");mark();
  stage="unused_aliases";await sec("web",a.web,401);await sec("mcp",a.mcp,401);mark();
  stage="create_temporary_session";const started=now();attempted=true;
  const s=await call("/public/session",{method:"POST",body:{circleToken:pat,projects:[{name:"Znect Build",repository:"https://github.com/Znect-god/znect-build",circleProject:"gh/Znect-god/znect-build"}],remember:false,manualWebToken:a.web,manualMcpToken:a.mcp},expected:201,json:true});
  need(pair.test(s?.webToken||"")&&pair.test(s?.mcpToken||"")&&s.webToken!==s.mcpToken&&s.webToken.split(".")[0]===s.mcpToken.split(".")[0],"session_shape");
  const expires=Date.parse(s.expiresAt),returned=now();
  need(Number.isFinite(expires)&&new Date(expires).toISOString()===s.expiresAt&&expires>=started+3600000&&expires<=returned+3600000+5000,"session_ttl");
  mark();stage="positive_aliases";security(await sec("web",a.web),"web",s.expiresAt);security(await sec("mcp",a.mcp),"mcp",s.expiresAt);mark();
  stage="mode_separation";await sec("web",a.mcp,401);await sec("mcp",a.web,401);mark();
  report.started_at=new Date(started).toISOString();report.observed_at=new Date(now()).toISOString();report.expires_at=s.expiresAt;
  need(Date.parse(report.observed_at)<expires,"session_ttl");
  report.alias_commitment=a.commitment;report.temporary_ttl_seconds=3600;
  report.cleanup="intentionally_left_for_natural_expiry";report.complete=true;
 }catch(e){report.failure={stage,code:safeError(e)};
  if(attempted){report.cleanup="unconfirmed";try{
   // A failed probe must not deliberately leave an authenticated test session.
   try{await call("/public/session",{method:"DELETE",token:a.web,expected:204});}catch(e){if(e?.message!=="http_401")throw e;}
   await sec("web",a.web,401);await sec("mcp",a.mcp,401);report.cleanup="confirmed";
  }catch{}}
 }
 return report;
}
async function selfTest(){
 const pat="fixture-credential",a=aliases(pat),now=Date.parse("2026-12-05T11:00:00Z");
 assert(key.test(a.web)&&key.test(a.mcp)&&key.test(a.commitment));assert.notEqual(a.web,a.mcp);
 assert.deepEqual(aliases(pat),a);assert.notEqual(aliases("different").commitment,a.commitment);
 assert.throws(()=>requestShape({...REQUEST,extra:true}));assert.throws(()=>requestShape({...REQUEST,request_id:"old"}));requestShape(REQUEST);
 let live=false,deleted=0,created=0;
 const expiresAt=new Date(now+3600000).toISOString();
 const fixture=async(p,o={})=>{
  let http=200,value;
  if(p==="/health")value={status:"ok",product_version:"2.0.0",configured_source_sha:SOURCE,legacy_backend:"not_configured"};
  else if(p==="/public/session"&&o.method==="POST"){assert.equal(o.body.remember,false);assert.equal(o.body.manualWebToken,a.web);assert.equal(o.body.manualMcpToken,a.mcp);live=true;created++;http=201;value={webToken:"a".repeat(64)+"."+"b".repeat(64),mcpToken:"a".repeat(64)+"."+"c".repeat(64),expiresAt};}
  else if(p==="/public/session"&&o.method==="DELETE"){live=false;deleted++;http=204;}
  else {const mode=p.endsWith("/web")?"web":"mcp";if(!live||o.token!==a[mode])http=401;else value={schema:"public-security-v1",mode,provider:"circleci",permissions:"read-only",retention:"temporary",revocation_scope:"paired_session",expires_at:expiresAt,bridge_authentication:"verified_for_this_request",provider_connectivity:"not_checked",external_client_connection:"not_checked"};}
  need(http===(o.expected??200),"http_"+http);return value;
 };
 const run=call=>start({pat,call,now:()=>now});
 const ok=await run(fixture);assert(ok.complete&&live&&deleted===0&&created===1);assert.equal(ok.checks.length,5);assert.equal(ok.elapsed_expiry_verified,false);
 const serialized=JSON.stringify(ok);for(const secret of [pat,a.web,a.mcp])assert(!serialized.includes(secret));
 const repeated=await run(fixture);assert(!repeated.complete&&live&&created===1&&deleted===0);
 live=false;
 const failure=await run(async(p,o)=>{if(p==="/public/security/mcp"&&o?.expected===200)throw Error("http_503");return fixture(p,o);});
 assert(!failure.complete&&!live&&failure.cleanup==="confirmed"&&deleted===1);
 const wrong=await run(async(p,o)=>p==="/health"?{status:"ok",product_version:"1.0.0"}:fixture(p,o));assert(!wrong.complete&&created===2);
 const req=client(async(u,o)=>{assert(u.startsWith(ORIGIN));assert.equal(o.redirect,"error");return Response.json({status:"ok"});});
 assert.equal((await req("/health",{json:true})).status,"ok");await assert.rejects(()=>req("/outside"),/request_limit/);
 console.log("E8 elapsed-expiry start fixtures PASS");
}
export { aliases, client, security };
async function main(){
 if(process.argv[2]==="--self-test"){await selfTest();return;}
 if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REPOSITORY!=="Znect-god/znect-all-plugins"||process.env.GITHUB_REF!=="refs/heads/ci-bridge-2.0"||process.env.GITHUB_EVENT_NAME!=="push"||process.env.GITHUB_RUN_ATTEMPT!=="1")throw Error("context_denied");
 requestShape(JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8")));
 const receipt=await start({pat:process.env.CIRCLECI_ACCEPTANCE_TOKEN,call:client()});
 console.log(JSON.stringify({e8_elapsed_expiry_start:receipt}));if(!receipt.complete)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error("E8 elapsed-expiry start rejected");process.exitCode=1;});
