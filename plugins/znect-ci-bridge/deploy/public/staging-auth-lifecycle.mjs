// Real HTTPS security-center and session lifecycle checks on isolated E8 staging.
// No OAuth client impersonation, consent approval, provider jobs, or deployment.
// Secrets live in memory only. Output fixed stages/statuses, never bodies or keys.
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {pathToFileURL} from "node:url";
const ORIGIN="https://znect-ci-bridge-public-e6-oauth-staging.znect699.workers.dev";
const SOURCE="b14efbe0be81ef5883b0a50a089ad774ca724e5f";
const key=/^[a-f0-9]{64}$/,pair=/^[a-f0-9]{64}\.[a-f0-9]{64}$/;
const need=(x,code="invalid_response")=>{if(!x)throw Error(code);};
const allowed=new Set(["/health","/public/session","/public/security/web","/public/security/mcp","/public/connection/web/check","/public/connection/mcp/check","/mcp/oauth","/oauth/authorize","/oauth/token"]);
const random=()=>randomBytes(32).toString("hex");
function client(fetcher=fetch){
 let calls=0;
 return async(path,{method="GET",token,body,form,query,origin=ORIGIN,expected=[200],json=false}={})=>{
  need(allowed.has(path)&&++calls<=60,"request_limit");
  const u=new URL(path,ORIGIN);if(query)u.search=new URLSearchParams(query).toString();
  const headers={Accept:"application/json",Origin:origin,...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json"}:form?{"Content-Type":"application/x-www-form-urlencoded"}:{})};
  let r;try{r=await fetcher(u.toString(),{method,headers,...(body?{body:JSON.stringify(body)}:form?{body:new URLSearchParams(form).toString()}:{}),redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(20000)});}catch{throw Error("network_failure");}
  if(!expected.includes(r.status)){await r.body?.cancel().catch(()=>{});throw Error("http_"+r.status);}
  if(!json){await r.body?.cancel().catch(()=>{});return {http:r.status};}
  let n=0;const chunks=[];for await(const c of r.body){n+=c.byteLength;need(n<=65536,"response_limit");chunks.push(c);}
  try{return {http:r.status,value:JSON.parse(Buffer.concat(chunks).toString("utf8"))};}catch{throw Error("invalid_response");}
 };
}
function session(s,now){
 need(pair.test(s?.webToken||"")&&pair.test(s?.mcpToken||"")&&s.webToken!==s.mcpToken&&s.webToken.split(".")[0]===s.mcpToken.split(".")[0],"session_shape");
 const expires=Date.parse(s.expiresAt),delta=expires-now;
 need(Number.isFinite(expires)&&delta>=3500000&&delta<=3605000,"session_ttl");
 return s;
}
function security(s,mode,expires){
 need(s?.schema==="public-security-v1"&&s.mode===mode&&s.provider==="circleci"&&s.permissions==="read-only"&&s.retention==="temporary"&&s.revocation_scope==="paired_session"&&s.expires_at===expires&&s.bridge_authentication==="verified_for_this_request"&&s.provider_connectivity==="not_checked"&&s.external_client_connection==="not_checked"&&s.provider_expiry_verified===false,"security_shape");
}
const safeError=e=>/^(?:http_[1-5][0-9]{2}|request_limit|network_failure|response_limit|invalid_response|wrong_runtime|session_shape|session_ttl|security_shape|key_reused|cleanup_failed|missing_credential|unexpected_scope)$/.test(e?.message||"")?e.message:"probe_failed";
export async function audit({pat,call,now=Date.now,webAlias=random(),mcpAlias=random()}){
 need(typeof pat==="string"&&pat.length>0&&pat!==webAlias&&pat!==mcpAlias&&key.test(webAlias)&&key.test(mcpAlias)&&webAlias!==mcpAlias,"missing_credential");
 const report={checks:[],cleanup:"not_created",elapsed_expiry_verified:false,actual_external_oauth_verified:false,oauth_grant_created:false,mutated_runtime:false};
 let stage="health",active=false,first,second;
 const mark=(name)=>report.checks.push(name);
 const sec=async(mode,token,expected=200,expires)=>{
  const r=await call("/public/security/"+mode,{token,expected:[expected],json:expected===200});
  if(expected===200)security(r.value,mode,expires);
 };
 const check=async(mode,token,expires)=>{
  const r=await call("/public/connection/"+mode+"/check",{method:"POST",token,json:true});
  need(r.value?.mode===mode&&r.value.registered===true&&r.value.retention==="temporary"&&r.value.expiresAt===expires,"security_shape");
 };
 const revoke=async()=>{await call("/public/session",{method:"DELETE",token:webAlias,expected:[204,401]});};
 const create=async()=>{
  active=true;report.cleanup="unconfirmed";
  const started=now();
  const r=await call("/public/session",{method:"POST",body:{circleToken:pat,projects:[{name:"Znect Build",repository:"https://github.com/Znect-god/znect-build",circleProject:"gh/Znect-god/znect-build"}],remember:false,manualWebToken:webAlias,manualMcpToken:mcpAlias},expected:[201],json:true});
  return session(r.value,started);
 };
 try{
  const h=await call("/health",{json:true});need(h.value?.status==="ok"&&h.value.product_version==="2.0.0"&&h.value.configured_source_sha===SOURCE&&h.value.legacy_backend==="not_configured","wrong_runtime");mark(stage);
  stage="anonymous_security";await sec("web",undefined,401);await sec("mcp",undefined,401);mark(stage);
  stage="oauth_client_denial";await call("/oauth/authorize",{query:{client_id:"https://example.invalid/client.json"},expected:[400]});await call("/oauth/authorize",{query:{response_type:"code"},expected:[400]});await call("/oauth/token",{method:"POST",form:{grant_type:"authorization_code",client_id:"https://example.invalid/client.json",code:"invalid"},expected:[400]});mark(stage);
  stage="oauth_origin_denial";await call("/oauth/authorize",{method:"POST",origin:"https://example.invalid",form:{handle:"invalid",decision:"deny",bridge_key:""},expected:[403]});await call("/oauth/token",{method:"POST",origin:"https://example.invalid",form:{grant_type:"refresh_token",refresh_token:"invalid"},expected:[403]});mark(stage);
  stage="first_session";first=await create();mark(stage);
  stage="security_center_modes";await sec("web",first.webToken,200,first.expiresAt);await sec("mcp",first.mcpToken,200,first.expiresAt);await sec("web",webAlias,200,first.expiresAt);await sec("mcp",mcpAlias,200,first.expiresAt);mark(stage);
  stage="check_metadata";await check("web",webAlias,first.expiresAt);await check("mcp",mcpAlias,first.expiresAt);report.temporary_ttl_seconds=3600;mark(stage);
  stage="mode_separation";await sec("mcp",first.webToken,401);await sec("web",first.mcpToken,401);await sec("mcp",webAlias,401);await sec("web",mcpAlias,401);mark(stage);
  stage="tampered_capability";const bad=first.mcpToken.slice(0,-1)+(first.mcpToken.endsWith("a")?"b":"a");await sec("mcp",bad,401);mark(stage);
  stage="oauth_no_static_fallback";for(const token of [first.webToken,first.mcpToken,mcpAlias])await call("/mcp/oauth",{token,expected:[401]});mark(stage);
  stage="first_revocation";await revoke();for(const [mode,token] of [["web",first.webToken],["mcp",first.mcpToken],["web",webAlias],["mcp",mcpAlias]])await sec(mode,token,401);active=false;report.cleanup="confirmed";mark(stage);
  stage="reregister_same_aliases";second=await create();need(second.webToken!==first.webToken&&second.mcpToken!==first.mcpToken,"key_reused");await sec("web",webAlias,200,second.expiresAt);await sec("mcp",mcpAlias,200,second.expiresAt);mark(stage);
  stage="old_capabilities_stay_revoked";await sec("web",first.webToken,401);await sec("mcp",first.mcpToken,401);mark(stage);
 }catch(e){report.failure={stage,code:safeError(e)};}
 finally{
  if(active){try{await revoke();for(const [mode,token] of [["web",webAlias],["mcp",mcpAlias],...(second?[["web",second.webToken],["mcp",second.mcpToken]]:first?[["web",first.webToken],["mcp",first.mcpToken]]:[])])await sec(mode,token,401);report.cleanup="confirmed";mark("final_revocation");}catch{report.cleanup="unconfirmed";if(!report.failure)report.failure={stage:"cleanup",code:"cleanup_failed"};}}
 }
 report.complete=!report.failure&&report.cleanup==="confirmed"&&report.checks.length===14;
 return report;
}
async function selfTest(){
 const aliases=["a".repeat(64),"b".repeat(64)],now=Date.parse("2026-12-05T10:00:00Z");
 let generation=0,live=false;
 const expiresAt=new Date(now+3600000).toISOString();
 const creds=n=>({webToken:String(n).repeat(64)+"."+"c".repeat(64),mcpToken:String(n).repeat(64)+"."+"d".repeat(64),expiresAt});
 const fixture=async(p,o={})=>{
  let http=200,value;
  if(p==="/health")value={status:"ok",product_version:"2.0.0",configured_source_sha:SOURCE,legacy_backend:"not_configured"};
  else if(p==="/oauth/authorize"||p==="/oauth/token")http=o.origin==="https://example.invalid"?403:400;
  else if(p==="/mcp/oauth")http=401;
  else if(p==="/public/session"&&o.method==="POST"){live=true;generation++;http=201;value=creds(generation);}
  else if(p==="/public/session"&&o.method==="DELETE"){http=live?204:401;live=false;}
  else {
   const mode=p.includes("/web")?"web":"mcp",valid=live&&[aliases[mode==="web"?0:1],creds(generation)[mode+"Token"]].includes(o.token);
   if(!valid)http=401;
   else if(p.endsWith("/check"))value={mode,registered:true,retention:"temporary",expiresAt};
   else value={schema:"public-security-v1",mode,provider:"circleci",permissions:"read-only",retention:"temporary",revocation_scope:"paired_session",expires_at:expiresAt,bridge_authentication:"verified_for_this_request",provider_connectivity:"not_checked",external_client_connection:"not_checked",provider_expiry_verified:false};
  }
  need((o.expected??[200]).includes(http),"http_"+http);return {http,value};
 };
 const run=()=>audit({pat:"fixture_secret",call:fixture,now:()=>now,webAlias:aliases[0],mcpAlias:aliases[1]});
 const good=await run();assert.equal(good.checks.length,14);assert(good.complete&&!live&&good.cleanup==="confirmed"&&!JSON.stringify(good).includes("fixture_secret"));
 assert.equal(good.elapsed_expiry_verified,false);assert.equal(good.actual_external_oauth_verified,false);
 generation=0;
 const failure=await audit({pat:"fixture_secret",call:async(p,o)=>{if(p==="/public/security/mcp"&&o?.token===aliases[1]&&o.expected?.[0]===200)throw Error("http_503");return fixture(p,o);},now:()=>now,webAlias:aliases[0],mcpAlias:aliases[1]});
 assert(!failure.complete&&!live&&failure.cleanup==="confirmed");assert.equal(failure.failure.stage,"security_center_modes");
 assert.throws(()=>session({...creds(1),expiresAt:new Date(now+7200000).toISOString()},now),/session_ttl/);
 assert.throws(()=>session({...creds(1),mcpToken:creds(1).webToken},now),/session_shape/);
 assert.throws(()=>security({mode:"web"},"web",expiresAt),/security_shape/);
 const request=client(async(u,o)=>{assert(u.startsWith(ORIGIN));assert.equal(o.redirect,"error");return Response.json({status:"ok"});});
 assert.equal((await request("/health",{json:true})).value.status,"ok");
 await assert.rejects(()=>request("https://example.invalid"),/request_limit/);
 console.log("E8 auth lifecycle fixtures PASS");
}
async function main(){
 if(process.argv[2]==="--self-test"){await selfTest();return;}
 if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REPOSITORY!=="Znect-god/znect-all-plugins"||process.env.GITHUB_REF!=="refs/heads/ci-bridge-2.0"||process.env.GITHUB_EVENT_NAME!=="push"||process.env.GITHUB_RUN_ATTEMPT!=="1")throw Error("context_denied");
 const report=await audit({pat:process.env.CIRCLECI_ACCEPTANCE_TOKEN,call:client()});
 console.log(JSON.stringify({e8_auth_lifecycle:report}));
 if(!report.complete)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error("E8 auth lifecycle rejected");process.exitCode=1;});
