// Explicit separate entrypoint. No private bindings, cron or webhook routes; optional isolated OAuth delegation.
import combined from "./index";
import {BRIDGE_VERSION} from "./bridge-info";
import {callNativeRead,NATIVE_SERVICE_ORIGIN,NATIVE_SERVICE_PROTOCOL} from "./native-service";
import {PublicSessionStore,PublicQuotaStore,publicSessionFetch,type PublicSessionEnv,type PublicMcpDelegation} from "./public-sessions";
import type {PublicOAuthEnv} from "./public-oauth";
import {publicLanding,publicDashboard} from "./public-ui";
import {handleNativeArtifact,isNativeArtifactRoute,nativeArtifactConfigured,nativeArtifactGate,type NativeArtifactGate} from "./native-artifact";
export {PublicSessionStore,PublicQuotaStore};
type Env=PublicOAuthEnv&{ZNECT_PUBLIC_SOURCE_SHA?:string;PUBLIC_READ_LIMITER:{limit(options:{key:string}):Promise<{success:boolean}>}};
const headers={"cache-control":"no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff","content-security-policy":"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"};
async function fetchPublic(request:Request,env:Env,ctx:ExecutionContext,gate?:NativeArtifactGate,delegation?:PublicMcpDelegation):Promise<Response>{
  const url=new URL(request.url);
  if(url.protocol!=="https:"||!env.PUBLIC_READ_LIMITER||!env.PUBLIC_SESSION_STORE||!env.PUBLIC_QUOTA_STORE||!env.PUBLIC_ADMISSION_LIMITER||!/^[a-f0-9]{64}$/.test(env.PUBLIC_SESSION_KEY||""))return Response.json({error:"public_sessions_unavailable"},{status:503,headers});
  const native=nativeArtifactConfigured(env.PUBLIC_ARTIFACT_DOWNLOADS,env.PUBLIC_SESSION_KEY,env.PUBLIC_QUOTA_STORE);
  if(isNativeArtifactRoute(request))return native&&!gate?handleNativeArtifact(request,{secret:env.PUBLIC_SESSION_KEY,namespace:env.PUBLIC_QUOTA_STORE,edition:"public",dispatch:(r,g)=>fetchPublic(r,env,ctx,g)}):Response.json({error:"not_found"},{status:404,headers});
  if(request.method==="GET"&&["/","/connect/web","/connect/mcp"].includes(url.pathname)){
   const nativeWeb=native&&url.pathname==="/connect/web";
   return new Response(url.pathname==="/"?publicLanding(env.PUBLIC_GITHUB_ACTIONS_ENABLED==="true"?{mcp:env.PUBLIC_GITHUB_ACTIONS_MCP_ENABLED==="true"}:undefined):publicDashboard(url.pathname==="/connect/web"?"web":"mcp",env.PUBLIC_GITHUB_ACTIONS_ENABLED==="true"&&(url.pathname==="/connect/web"||env.PUBLIC_GITHUB_ACTIONS_MCP_ENABLED==="true")?{saved:env.PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED==="true",binary:nativeWeb&&env.PUBLIC_GITHUB_ACTIONS_BINARY_DOWNLOADS==="true"}:undefined),{headers:{...headers,...(nativeWeb?{"content-security-policy":headers["content-security-policy"].replace("form-action 'none'","form-action 'self'"),"referrer-policy":"same-origin"}:{}),"content-type":"text/html; charset=utf-8"}});
  }
  if(request.method==="GET"&&url.pathname==="/health"){let legacy_backend="not_configured";if(env.LEGACY_BRIDGE){legacy_backend="unavailable";try{const r=await callNativeRead(env.LEGACY_BRIDGE,new Request(NATIVE_SERVICE_ORIGIN+"/health",{redirect:"manual"}));if(r.ok){const data=await r.json() as {service?:string;status?:string;product_version?:string;native_protocol?:string};if(data.service==="znect-ci-bridge"&&data.status==="ok"&&data.product_version===BRIDGE_VERSION&&data.native_protocol===NATIVE_SERVICE_PROTOCOL)legacy_backend="available";}else await r.body?.cancel();}catch{}}return Response.json({legacy_backend,service:"znect-ci-bridge-public",product_version:BRIDGE_VERSION,status:"ok",mode:"isolated-sessions",configured_source_sha:typeof env.ZNECT_PUBLIC_SOURCE_SHA==="string"&&/^[a-f0-9]{40}$/.test(env.ZNECT_PUBLIC_SOURCE_SHA)?env.ZNECT_PUBLIC_SOURCE_SHA:null},{headers});}
  // Explicit allowlist is enforced by publicSessionFetch. Construct a fresh
  // environment with ONLY this session's config and the per-key limiter.
  // Never spread the actual deployment environment into the private handler.
  // Outer access gateways may use cookies and identity headers. They are never
  // Bridge credentials. Strip them before the session router and read handlers.
  // This is not Access verification: a closed staging host must enforce its
  // Access policy at the edge on every route.
  const cleanHeaders=new Headers(request.headers);
  for(const name of ["cookie","cf-access-jwt-assertion","cf-access-authenticated-user-email","cf-access-client-id","cf-access-client-secret"])cleanHeaders.delete(name);
  return publicSessionFetch(new Request(request,{headers:cleanHeaders,signal:request.signal}),env,async(verified,config,artifactAdmission,logExportAdmission)=>{
   if(gate&&!await nativeArtifactGate(gate,config,env.PUBLIC_SESSION_KEY))return Response.json({error:"native_artifact_scope_changed"},{status:403,headers});
   return combined.fetch(verified,{
   CIRCLECI_TOKEN:config.CIRCLECI_TOKEN,WEB_ACCESS_TOKEN:config.WEB_ACCESS_TOKEN,
   MCP_ACCESS_TOKEN:config.MCP_ACCESS_TOKEN??"",ZNECT_PROJECT_REGISTRY:config.ZNECT_PROJECT_REGISTRY,DIRECT_CATALOG_COMPLETE:config.DIRECT_CATALOG_COMPLETE,
   ...(config.ZNECT_GITHUB_ACTIONS_ENABLED==="true"&&env.PUBLIC_GITHUB_ACTIONS_ENABLED==="true"?{ZNECT_GITHUB_ACTIONS_ENABLED:"true",ZNECT_GITHUB_ACTIONS_CREDENTIALS:config.ZNECT_GITHUB_ACTIONS_CREDENTIALS,...(artifactAdmission&&env.PUBLIC_ARTIFACT_DOWNLOADS==="true"&&env.PUBLIC_GITHUB_ACTIONS_BINARY_DOWNLOADS==="true"?{ZNECT_GITHUB_ACTIONS_BINARY_DOWNLOADS:"true"}:{})}:{}),
   CIRCLECI_WEBHOOK_SECRET:"",EVENT_STORE:undefined as unknown as DurableObjectNamespace,
   MCP_DELEGATED_OAUTH:delegation?.expectedRevision?true:undefined,redactionOnlySecrets:logExportAdmission?[...(delegation?.redactionOnlySecrets??[]),env.PUBLIC_SESSION_KEY,...[/^Bearer\s+(.+)$/i.exec(request.headers.get("authorization")??"")?.[1]].filter((s):s is string=>!!s)]:delegation?.redactionOnlySecrets,
   onBoundedOAuthLog:delegation?.expectedRevision?delegation.onBoundedOAuthLog:undefined,
   onMaterializedOAuthLog:delegation?.expectedRevision?delegation.onMaterializedOAuthLog:undefined,
   MCP_RATE_LIMITER:env.PUBLIC_READ_LIMITER,artifactAdmission:artifactAdmission?signal=>artifactAdmission(AbortSignal.any([signal,request.signal])):undefined,
   logExportAdmission:logExportAdmission?signal=>logExportAdmission(AbortSignal.any([signal,request.signal])):undefined
  },ctx);},typeof ctx.waitUntil==="function"?task=>ctx.waitUntil(task):undefined,!gate&&!delegation,delegation);
}
export default {fetch:async(request:Request,env:Env,ctx:ExecutionContext)=>{
 const path=new URL(request.url).pathname;
 if(["/mcp/oauth","/oauth/authorize","/oauth/token","/.well-known/oauth-authorization-server","/.well-known/oauth-protected-resource/mcp/oauth"].includes(path)){
  if(env.PUBLIC_OAUTH_ENABLED!=="true")return Response.json({error:"not_found"},{status:404,headers});
  const {fetchPublicOAuth}=await import("./public-oauth");
  return fetchPublicOAuth(request,env,ctx,(r,d)=>fetchPublic(r,env,ctx,undefined,d));
 }
 return fetchPublic(request,env,ctx);
}};
