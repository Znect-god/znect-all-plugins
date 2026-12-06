import {requestId,projectUnobservedError} from "./streamguard-oauth-error-projection";
import {classifyOAuthIntent,wireDecision,type OAuthWireIntent} from "./streamguard-oauth-wire-intent";
import {createFinalReadAllowance} from "./streamguard-oauth-read-allowance";
import {createOAuthLogGate} from "./streamguard-oauth-gate";
import {allowedOAuthClient} from "./oauth-client-policy";
import {NetworkBudget} from "./network-budget";
import {consumeBoundedBytes} from "./security";
import {oauthDOStorage} from "./oauth-do-storage";
// Optional isolated public OAuth resource. Cloudflare's reviewed protocol
// library owns OAuth; Cibridge owns consent to one existing managed MCP key.
// No account identity, provider PAT, external login, or static-key fallback.
import {OAuthAuthorizationServer,OAuthResourceServer,OAuthError,insufficientScope,AuthorizationError,type ConsentDescription,type OAuthHelpers,type AuthRequest} from "@cloudflare/workers-oauth-provider";
import type {PublicSessionEnv,PublicMcpDelegation} from "./public-sessions";
export interface PublicOAuthEnv extends PublicSessionEnv {
 PUBLIC_OAUTH_ENABLED?:string;PUBLIC_OAUTH_ORIGIN?:string;PUBLIC_OAUTH_CLIENT_IDS?:string;OAUTH_KV?:KVNamespace;PUBLIC_OAUTH_STORAGE?:string;
}
export const PUBLIC_OAUTH_PATH="/mcp/oauth";
const AUTHORIZE="/oauth/authorize",TOKEN="/oauth/token",AS_META="/.well-known/oauth-authorization-server",RS_META="/.well-known/oauth-protected-resource"+PUBLIC_OAUTH_PATH;
export const isPublicOAuthPath=(path:string)=>[PUBLIC_OAUTH_PATH,AUTHORIZE,TOKEN,AS_META,RS_META].includes(path);
const READ="ci:read",OFFLINE="offline_access",hex=/^[a-f0-9]{64}$/,keyPattern=/^(?:[a-f0-9]{64}(?:\.[a-f0-9]{64})?|gha-(?:saved-)?mcp:[a-f0-9]{64}\.[a-f0-9]{64})$/;
const headers={"cache-control":"no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff","content-security-policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
const fail=(status:number,error:string,extra:Record<string,string>={})=>Response.json({error},{status,headers:{...headers,...extra}});
type Dispatch=(request:Request,delegation:PublicMcpDelegation)=>Promise<Response>;
type Grant={version:1;key:string;revision:string;provider:"circleci"|"github-actions";expiresAt:number|null};
type Settings={origin:string;resource:string;clients:Set<string>};
function settings(env:PublicOAuthEnv,url:URL):Settings|null{
 try{
  if(env.PUBLIC_OAUTH_ENABLED!=="true"||!env.OAUTH_KV&&env.PUBLIC_OAUTH_STORAGE!=="durable-object"||!hex.test(env.PUBLIC_SESSION_KEY||"")||!env.PUBLIC_QUOTA_STORE||!env.PUBLIC_ADMISSION_LIMITER)return null;
  const origin=new URL(env.PUBLIC_OAUTH_ORIGIN||"");
  if(origin.protocol!=="https:"||origin.href!==origin.origin+"/"||env.PUBLIC_OAUTH_ORIGIN!==origin.origin||url.origin!==origin.origin||url.protocol!=="https:")return null;
  if(typeof env.PUBLIC_OAUTH_CLIENT_IDS!=="string"||env.PUBLIC_OAUTH_CLIENT_IDS.length>4096)return null;
  const ids:unknown=JSON.parse(env.PUBLIC_OAUTH_CLIENT_IDS);
  if(!Array.isArray(ids)||ids.length<1||ids.length>8||new Set(ids).size!==ids.length||ids.some(x=>{
   if(typeof x!=="string"||x.length>512)return true;const u=new URL(x);
   return u.protocol!=="https:"||u.username||u.password||u.search||u.hash||u.pathname==="/"||u.href!==x;
  }))return null;
  return {origin:origin.origin,resource:origin.origin+PUBLIC_OAUTH_PATH,clients:new Set(ids)};
 }catch{return null;}
}
async function hash(value:string){return [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,"0")).join("");}
const object=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==="object"&&!Array.isArray(x);
function validGrant(x:unknown):x is Grant{return object(x)&&Object.keys(x).sort().join(",")==="expiresAt,key,provider,revision,version"&&x.version===1&&typeof x.key==="string"&&keyPattern.test(x.key)&&typeof x.revision==="string"&&hex.test(x.revision)&&(x.provider==="circleci"||x.provider==="github-actions")&&(x.expiresAt===null||typeof x.expiresAt==="number"&&Number.isSafeInteger(x.expiresAt)&&x.expiresAt>Date.now());}
async function subject(grant:Grant,env:PublicOAuthEnv){
 const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(env.PUBLIC_SESSION_KEY),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return [...new Uint8Array(await crypto.subtle.sign("HMAC",k,new TextEncoder().encode(JSON.stringify(["cibridge-oauth-subject-v1",grant.key,grant.revision]))))].map(x=>x.toString(16).padStart(2,"0")).join("");
}
async function admitted(env:PublicOAuthEnv,kind:"read"|"mutation"|"claim"|"code-claim",id?:string):Promise<Response|null>{
 try{
  const ns=env.PUBLIC_QUOTA_STORE,stub=ns.get(ns.idFromName("public-oauth-v1"));
  const r=await stub.fetch("https://public-quota/"+(kind==="claim"?"oauth-consent-claim":"oauth-"+kind),{method:"POST",...(id?{body:JSON.stringify({id})}:{})});
  if(r.status===204)return null;
  if(r.status===409)return fail(409,kind==="code-claim"?"authorization_code_already_used":"consent_already_used");
  if(r.status===429)return fail(429,"oauth_quota_exhausted",{"retry-after":r.headers.get("retry-after")||"60"});
  return fail(503,"oauth_admission_unavailable");
 }catch{return fail(503,"oauth_admission_unavailable");}
}
async function proof(dispatch:Dispatch,origin:string,key:string,expectedRevision?:string):Promise<{status:number;grant?:Grant}>{
 if(!keyPattern.test(key))return {status:401};
 let observed:Omit<Grant,"version"|"key">|undefined;
 const r=await dispatch(new Request(origin+"/public/security/mcp",{headers:{authorization:"Bearer "+key}}),{expectedRevision,observe:p=>{observed=p;}});
 await r.body?.cancel();
 if(r.status!==200||!observed)return {status:r.status===200?503:r.status};
 const grant:Grant={version:1,key,...observed};
 if(!validGrant(grant))return {status:401};
 return {status:200,grant};
}
async function form(request:Request,max:number):Promise<{values:URLSearchParams;body:string}>{
 if(!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get("content-type")||"")||!request.body)throw Error("form");
 const length=request.headers.get("content-length");if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))throw Error("size");
 const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let size=0,body="";
 try{for(;;){const x=await reader.read();if(x.done)break;size+=x.value.byteLength;if(size>max)throw Error("size");body+=decoder.decode(x.value,{stream:true});}body+=decoder.decode();}
 finally{try{await reader.cancel();}catch{}reader.releaseLock();}
 if(!body)throw Error("form");return {values:new URLSearchParams(body),body};
}
function exactScope(scope:string[]){return scope.includes(READ)&&scope.length===new Set(scope).size&&scope.every(s=>s===READ||s===OFFLINE);}
function validAuth(a:AuthRequest,cfg:Settings){return cfg.clients.has(a.clientId)&&a.resource===cfg.resource&&a.responseType==="code"&&a.codeChallengeMethod==="S256"&&typeof a.codeChallenge==="string"&&/^[A-Za-z0-9_-]{43}$/.test(a.codeChallenge)&&typeof a.state==="string"&&a.state.length>0&&a.state.length<=1024&&exactScope(a.scope);}
const escape=(x:string)=>x.replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
function consentPage(d:ConsentDescription,handle:string){
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cibridge — authorize AI</title><style>body{font:16px system-ui;max-width:38rem;margin:2rem auto;padding:1rem;background:#111827;color:#eee}input,button{box-sizing:border-box;font:inherit;padding:.75rem;max-width:100%}input[type=password]{width:100%}p{overflow-wrap:anywhere}button{margin:.5rem}</style><main><h1>Authorize AI / Подключить ИИ</h1><p>Client / Клиент: <strong>'+escape(d.clientName)+'</strong></p><p>Publisher / Издатель: '+escape(d.clientDomain||"Unverified")+'</p><p>Redirect / Адрес возврата: <strong>'+escape(d.redirectHost)+'</strong></p>'+(d.redirectIsLoopback?'<p>Local app: proceed only if you initiated this request.</p>':'')+'<p>Scopes / Права: '+escape(d.scope.join(", "))+'</p><p>Grant read-only access to all projects of exactly the existing MCP connection whose key you enter. No Web access or build execution. Tokens can refresh for up to 7 days, never beyond the original connection. Deleting the original connection stops delegated access. Do not enter a provider token.</p><p>Разрешить чтение всех проектов только указанного MCP-подключения. Без Web-доступа и запуска сборок. Обновление токена до 7 дней, не дольше исходного подключения. Удаление исходного подключения прекращает доступ. Не вводите токен провайдера.</p><p>Check your exact project selection in the existing MCP dashboard before approving. / Проверьте состав проектов в панели MCP до подтверждения.</p><form method="post" action="'+AUTHORIZE+'" autocomplete="off"><input type="hidden" name="handle" value="'+escape(handle)+'"><label>Existing MCP Bridge key / MCP-ключ <input type="password" name="bridge_key" maxlength="160" autocomplete="off" autocapitalize="none" spellcheck="false"></label><p><button name="decision" value="approve" type="submit">Allow read / Разрешить чтение</button><button name="decision" value="deny" type="submit">Deny / Отказать</button></p></form></main></html>';
}
function secured(h:Headers){for(const [k,v] of Object.entries(headers))h.set(k,v);return h;}
function redirect(h:Headers,to:string){h.set("location",to);return new Response(null,{status:302,headers:secured(h)});}
async function authorizePage(request:Request,url:URL,env:PublicOAuthEnv,cfg:Settings,oauth:OAuthHelpers,dispatch:Dispatch):Promise<Response>{
 if(request.method==="GET"){
  const client=url.searchParams.get("client_id");if(url.href.length>8192||url.searchParams.getAll("client_id").length!==1||!client||!cfg.clients.has(client))return fail(400,"client_not_allowed");
  const a=await oauth.parseAuthRequest(request);
  if(!validAuth(a,cfg))return fail(400,"authorization_request_not_allowed");
  const d=await oauth.describeConsent(a),c=await oauth.beginConsent(a);
  c.headers.set("content-type","text/html; charset=utf-8");return new Response(consentPage(d,c.handle),{headers:secured(c.headers)});
 }
 if(request.method!=="POST")return fail(405,"method_not_allowed");
 if(url.search||request.headers.get("origin")!==cfg.origin||request.headers.has("sec-fetch-site")&&request.headers.get("sec-fetch-site")!=="same-origin")return fail(403,"invalid_origin");
 let values:URLSearchParams;try{({values}=await form(request,4096));}catch{return fail(400,"invalid_form");}
 const handle=values.get("handle"),decision=values.get("decision"),key=values.get("bridge_key")||"";
 if(!handle||handle.length>128||!/^[A-Za-z0-9_-]+$/.test(handle)||!["approve","deny"].includes(decision||"")||values.getAll("handle").length!==1||values.getAll("decision").length!==1||values.getAll("bridge_key").length!==1)return fail(400,"invalid_form");
 if(decision==="deny"){const d=await oauth.denyConsent(request,handle);return redirect(d.headers,d.redirectTo);}
 // Library checks browser cookie and stored request. A separate strongly
 // consistent, bounded DO claim closes concurrent KV get/delete replay.
 const a=await oauth.approveConsent(request,handle);
 if(!validAuth(a.request,cfg))return fail(400,"authorization_request_not_allowed");
 const blocked=await admitted(env,"claim",await hash("oauth-consent-v1:"+handle));if(blocked)return blocked;
 const verified=await proof(dispatch,cfg.origin,key);
 if(!verified.grant)return fail(verified.status,"connection_not_verified");
 const g=verified.grant;if(g.expiresAt!==null&&g.expiresAt-Date.now()<120000)return fail(401,"connection_expires_too_soon");
 const complete=await oauth.completeAuthorization({request:a.request,userId:await subject(g,env),metadata:{},scope:a.request.scope,props:g,revokeExistingGrants:false});
 return redirect(a.headers,complete.redirectTo);
}
export async function fetchPublicOAuth(request:Request,env:PublicOAuthEnv,ctx:ExecutionContext,dispatch:Dispatch):Promise<Response>{
 const url=new URL(request.url),path=url.pathname;
 if(env.PUBLIC_OAUTH_ENABLED!=="true")return fail(404,"not_found");
 const cfg=settings(env,url);if(!cfg)return fail(503,"oauth_not_configured");
 if(env.PUBLIC_OAUTH_STORAGE==="durable-object")env={...env,OAUTH_KV:oauthDOStorage(env.PUBLIC_QUOTA_STORE)};
 if(!isPublicOAuthPath(path)||url.hash||url.search&&path!==AUTHORIZE)return fail(404,"not_found");
 try{
  // Metadata has no KV writes. Other requests use their own global cap, plus
  // the existing per-IP admission limiter. No DCR, token exchange or noauth.
  const mutation=path===AUTHORIZE||path===TOKEN;
  if(mutation||path===PUBLIC_OAUTH_PATH){
   const ip=request.headers.get("cf-connecting-ip")||"unknown";
   if(!(await env.PUBLIC_ADMISSION_LIMITER.limit({key:await hash("public-oauth:"+ip)})).success)return fail(429,"rate_limited",{"retry-after":"60"});
   const blocked=await admitted(env,mutation?"mutation":"read");if(blocked)return blocked;
  }
  const server=new OAuthAuthorizationServer<PublicOAuthEnv>({
   issuer:cfg.origin,resources:[cfg.resource],defaultResource:cfg.resource,authorizeEndpoint:AUTHORIZE,tokenEndpoint:TOKEN,
   scopesSupported:[READ,OFFLINE],clientIdMetadataDocumentEnabled:true,clientIdMetadataDocumentFallback:false,
   accessTokenTTL:900,refreshTokenTTL:604800,
   onError:()=>{/* Never emit token, client assertion, redirect or upstream diagnostics. */},
   tokenExchangeCallback:async options=>{
    if(!cfg.clients.has(options.clientId)||options.resource!==cfg.resource||!exactScope(options.requestedScope)||!validGrant(options.props)||await subject(options.props,env)!==options.userId)throw new OAuthError("invalid_grant",{description:"The authorized MCP connection is no longer available."});
    const verified=await proof(dispatch,cfg.origin,options.props.key,options.props.revision);
    if(!verified.grant){if(verified.status===401||verified.status===403||verified.status===404)throw new OAuthError("invalid_grant",{description:"The authorized MCP connection is no longer available."});throw new OAuthError("temporarily_unavailable",{description:"Connection verification temporarily unavailable.",statusCode:503,headers:{"Retry-After":"60"}});}
    const left=verified.grant.expiresAt===null?604800:Math.floor((verified.grant.expiresAt-Date.now())/1000);
    if(left<60)throw new OAuthError("invalid_grant",{description:"The authorized MCP connection is no longer available."});
    // The pinned library checks client, redirect and S256 verifier before
    // this callback. KV cannot serialize concurrent first code exchanges.
    // Atomic claim is grant-specific; no code or secret is stored here.
    if(options.grantType==="authorization_code"){
     const claim=await admitted(env,"code-claim",await hash(JSON.stringify(["oauth-code-v1",options.userId,options.grantId])));
     if(claim?.status===409)throw new OAuthError("invalid_request",{description:"This authorization code is already being exchanged or has been used."});
     if(claim)throw new OAuthError("temporarily_unavailable",{description:"Authorization code admission unavailable.",statusCode:503,headers:{"Retry-After":"60"}});
    }
    return {accessTokenTTL:Math.min(900,left),refreshTokenTTL:Math.min(604800,left)};
   }
  });
  if(path===AUTHORIZE)return await authorizePage(request,url,env,cfg,server.getOAuthApi(env),dispatch);
  if(path===TOKEN){
   if(request.method!=="POST"||request.headers.has("origin")&&request.headers.get("origin")!==cfg.origin)return fail(403,"invalid_request");
   let parsed:Awaited<ReturnType<typeof form>>;try{parsed=await form(request,24576);}catch{return fail(400,"invalid_form");}
   if(request.headers.has("authorization")||!allowedOAuthClient(parsed.values,cfg.clients))return fail(400,"client_not_allowed");
   const h=new Headers(request.headers);h.delete("content-length");h.delete("transfer-encoding");
   return await server.fetch(new Request(url,{method:"POST",headers:h,body:parsed.body,signal:request.signal}),env,ctx);
  }
  if(path===AS_META)return request.method==="GET"?await server.fetch(request,env,ctx):fail(405,"method_not_allowed");
  if(path===PUBLIC_OAUTH_PATH&&(request.headers.has("origin")&&request.headers.get("origin")!==cfg.origin||!["GET","POST","DELETE"].includes(request.method)))return fail(403,"invalid_request");
  const resource=new OAuthResourceServer<PublicOAuthEnv,Grant>({
   resourceMetadata:{resource:cfg.resource,authorization_servers:[cfg.origin],resource_name:"Cibridge 2.0 MCP"},
   requiredScopes:[READ],
   validateToken:()=>async(audience,token)=>server.validateToken<Grant>(audience,token,env),
   handler:{fetch:async(r,_env,c)=>{
    if(!c.auth.scope.includes(READ))return insufficientScope(c.auth,[READ]);
    if(!validGrant(c.props)||!c.auth.clientId||!cfg.clients.has(c.auth.clientId)||await subject(c.props,env)!==c.auth.userId)return fail(401,"invalid_token");
    const h=new Headers();
    for(const name of ["accept","content-type","mcp-protocol-version","mcp-method","mcp-name","mcp-session-id","last-event-id","cf-connecting-ip"]){const v=r.headers.get(name);if(v!==null)h.set(name,v);}
    h.set("authorization","Bearer "+c.props.key);
    let intent:OAuthWireIntent="other",wire:Uint8Array<ArrayBuffer>|undefined;
    if(r.method==="POST"){
      if(!r.body)return fail(400,"invalid_request");
      const cap=64*1024,buf=new Uint8Array(cap);let offset=0;
      try{
       const read=await consumeBoundedBytes(new Response(r.body),cap,new NetworkBudget({requests:1,bytes:cap,ms:5000}),x=>{buf.set(x,offset);offset+=x.byteLength;},r.signal);
       if(read.truncated)return fail(413,"oauth_request_too_large");
       wire=buf.slice(0,offset);
       try{intent=classifyOAuthIntent(new TextDecoder("utf-8",{fatal:true}).decode(wire));}catch{intent="uncertain";}
      }catch{return fail(503,"oauth_request_unavailable");}
    }
    const inner=new Request(cfg.origin+"/mcp",{method:r.method,headers:h,...(wire?{body:wire}:{}),signal:r.signal});
    let parentChecks=0,finalParent:((stop:AbortSignal)=>Promise<number>)|null=null;
    const gate=createOAuthLogGate(c.props.provider);
    let materialized=0,foreignMaterialized=false;
    const consistent=(decision:"pass"|"verify"|"deny")=>!foreignMaterialized&&(decision==="verify"?materialized===1:decision==="pass"&&materialized===0);
    const response=await dispatch(inner,{expectedRevision:c.props.revision,expectedProvider:c.props.provider,expectedExpiresAt:c.props.expiresAt,redactionOnlySecrets:[c.auth.token,c.props.key],registerFinalParent:verify=>{parentChecks++;finalParent=verify;},onBoundedOAuthLog:gate.mark,onMaterializedOAuthLog:provider=>{materialized++;if(provider!==c.props.provider)foreignMaterialized=true;}});
    const decision=gate.decision(response.status);
    // Only the otherwise-denied idle guarded 200 branch may project a fixed error.
    // No original response text, success result, metadata or provider data is returned.
    if(intent==="guarded"&&decision==="pass"&&consistent(decision)&&!gate.observedFailure()&&response.status===200&&wire){
      const deny=()=>fail(503,"oauth_final_scope_unavailable");
      const discard=()=>{try{void response.body?.cancel().catch(()=>{});}catch{}};
      try{
        const id=requestId(new TextDecoder("utf-8",{fatal:true}).decode(wire));
        if(id===undefined||!/^application\/json(?:;|$)/i.test(response.headers.get("content-type")||"")||!response.body||r.signal.aborted){discard();return deny();}
        const cap=8192,buffer=new Uint8Array(cap);let offset=0;
        const read=await consumeBoundedBytes(response,cap,new NetworkBudget({requests:1,bytes:cap,ms:1000}),x=>{buffer.set(x,offset);offset+=x.byteLength;},r.signal);
        if(read.truncated||r.signal.aborted||!validGrant(c.props)||!consistent("pass")||gate.decision(response.status)!=="pass"||gate.observedFailure())return deny();
        const projected=projectUnobservedError(id,new TextDecoder("utf-8",{fatal:true}).decode(buffer.subarray(0,offset)));
        if(!projected)return deny();
        return new Response(projected.body,{status:200,headers:{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff"}});
      }catch{discard();return deny();}
    }
    if(!consistent(decision)||!wireDecision(intent,decision,response.status,gate.observedFailure())){try{void response.body?.cancel().catch(()=>{});}catch{}return fail(503,"oauth_final_scope_unavailable");}
    if(response.status===401){
     await response.body?.cancel();
     return fail(401,"invalid_token",{"www-authenticate":'Bearer error="invalid_token", resource_metadata="'+cfg.origin+RS_META+'"'});
    }

    // Isolated experiment: only completed POST response bodies. No provisional
    // SDK bytes, no changes to authorization or token exchange. This tests the
    // second OAuth library validation AND the original managed record revision.
    // The local post-dispatch deadline/cap are not approved production limits.
    if(decision==="verify"){
     if(r.method!=="POST"||parentChecks!==1){try{void response.body?.cancel().catch(()=>{});}catch{}return fail(503,"oauth_final_scope_unavailable");}
     const cap=1024*1024,deadline=Date.now()+5000,timeout=AbortSignal.timeout(5000),stop=AbortSignal.any([r.signal,timeout]);
     const inactive=()=>stop.aborted||Date.now()>=deadline;
     const invalid=()=>fail(401,"invalid_token",{"www-authenticate":'Bearer error="invalid_token", resource_metadata="'+cfg.origin+RS_META+'"'});
     const unavailable=()=>fail(503,"oauth_final_verification_unavailable");
     const discard=(x:Response)=>{try{void x.body?.cancel().catch(()=>{});}catch{}};
     async function wait<T>(operation:Promise<T>,dispose?:(x:T)=>void):Promise<T>{
      let abort:()=>void=()=>{};
      const guarded=new Promise<T>((resolve,reject)=>{
       let done=false;abort=()=>{if(done)return;done=true;reject(Error("final_verification_stopped"));};
       stop.addEventListener("abort",abort,{once:true});if(stop.aborted)abort();
       operation.then(x=>{if(done){dispose?.(x);return;}done=true;resolve(x);},e=>{if(done)return;done=true;reject(e);});
      });
      try{return await guarded;}finally{stop.removeEventListener("abort",abort);}
     }
     if(inactive()){discard(response);return unavailable();}
     const type=response.headers.get("content-type")||"";
     if(!response.body||!/^(?:application\/json|text\/event-stream)(?:;|$)/i.test(type)){discard(response);return unavailable();}
     try{
      const parts:Uint8Array[]=[];let size=0;
      const read=await consumeBoundedBytes(response,cap,new NetworkBudget({requests:1,bytes:cap,ms:5000}),x=>{parts.push(x.slice());size+=x.byteLength;},stop);
      if(read.truncated||inactive())return unavailable();
      const bytes=new Uint8Array(size);let offset=0;for(const x of parts){bytes.set(x,offset);offset+=x.byteLength;}
      // Use the same pinned library, not a local token parser or cache.
      const grantAllowance=createFinalReadAllowance(1,stop),storage=env.OAUTH_KV;
      if(!storage)return unavailable();
      const finalStorage={get:async(...args:unknown[])=>{grantAllowance.take();const value=await Reflect.apply(storage.get,storage,args);if(stop.aborted)throw Error("final_grant_stopped");return value;},put:()=>grantAllowance.forbid(),delete:()=>grantAllowance.forbid(),list:()=>grantAllowance.forbid()} as unknown as KVNamespace;
      const finalEnv={...env,OAUTH_KV:finalStorage};
      const verifier=new OAuthResourceServer<PublicOAuthEnv,Grant>({
       resourceMetadata:{resource:cfg.resource,authorization_servers:[cfg.origin],resource_name:"Cibridge 2.0 MCP"},
       requiredScopes:[READ],
       validateToken:()=>async(audience,token)=>server.validateToken<Grant>(audience,token,finalEnv),
       handler:{fetch:async(_r,_e,fresh)=>{
        if(!validGrant(fresh.props)||!fresh.auth.scope.includes(READ)||fresh.auth.clientId!==c.auth.clientId||
           fresh.auth.userId!==c.auth.userId||fresh.props.key!==c.props.key||fresh.props.revision!==c.props.revision||
           fresh.props.provider!==c.props.provider||fresh.props.expiresAt!==c.props.expiresAt||
           await subject(fresh.props,env)!==fresh.auth.userId)return invalid();
        return new Response(null,{status:204});
       }}
      });
      let fresh:Response;try{fresh=await wait(verifier.fetch(new Request(cfg.resource,{headers:{authorization:"Bearer "+c.auth.token},signal:stop}),finalEnv,ctx),discard);}catch(e){grantAllowance.close();throw e;}
      if(fresh.status===204&&!grantAllowance.finish()){discard(fresh);return unavailable();}
      grantAllowance.close();
      if(inactive()){discard(fresh);return unavailable();}
      if(fresh.status!==204){discard(fresh);return fresh.status===401||fresh.status===403?invalid():unavailable();}
      // Fresh parent check (after library verification); scope and revision are
      // still checked by the existing isolated session router. Not atomic with
      // the grant check or delivery. No claim of instantaneous revocation.
      const verify=finalParent as ((stop:AbortSignal)=>Promise<number>)|null;
      if(!verify)return unavailable();
      const status=await wait(verify(stop));if(inactive())return unavailable();if(status!==204)return status===401?invalid():unavailable();
      if(inactive())return unavailable();
      if(gate.decision(response.status)!=="verify"||!consistent("verify")||!wireDecision(intent,"verify",response.status,gate.observedFailure())||parentChecks!==1)return unavailable();
      if(!validGrant(c.props))return invalid();
      return new Response(bytes,{status:response.status,headers:response.headers});
     }catch{return unavailable();}
    }
    return response;
   }}
  });
  return await resource.fetch(request,env,ctx);
 }catch(e){
  if(e instanceof AuthorizationError)return fail(400,"authorization_request_invalid");
  return fail(503,"oauth_unavailable");
 }
}
