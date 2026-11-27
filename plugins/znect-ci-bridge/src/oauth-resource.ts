// OAuth resource server. The operator provisions an external authorization server.
// Introspection is RFC 7662; no password database, token issuance, or custom login.
import { readBoundedJson } from "./security";
export const READ_SCOPE = "ci:read";
export interface OAuthConfig {
  resource: string; issuer: string; introspectionEndpoint: string;
  clientId: string; clientSecret: string; allowedSubjects: ReadonlySet<string>;
}
function required(env: Readonly<Record<string,string|undefined>>, key: string): string {
  const value=env[key];if(!value||value.trim()!==value)throw new Error("Missing or invalid "+key);
  return value;
}
function httpsUrl(value:string):URL {
  const url=new URL(value);
  if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash)throw new Error("OAuth URLs must be clean HTTPS URLs.");
  return url;
}
export function oauthConfiguration(env:Readonly<Record<string,string|undefined>>,resourcePath="/mcp"):OAuthConfig {
  const resource=httpsUrl(required(env,"MCP_RESOURCE_URL"));
  if(resource.pathname!==resourcePath)throw new Error("Invalid MCP resource path.");
  const issuer=required(env,"MCP_OAUTH_ISSUER");
  const issuerUrl=httpsUrl(issuer);
  const endpoint=httpsUrl(required(env,"MCP_INTROSPECTION_URL"));
  if(endpoint.origin!==issuerUrl.origin)throw new Error("Introspection URL must use the configured issuer origin.");
  const clientId=required(env,"MCP_INTROSPECTION_CLIENT_ID");
  const clientSecret=required(env,"MCP_INTROSPECTION_CLIENT_SECRET");
  if(clientSecret.length<16||clientSecret===env.CIRCLECI_TOKEN||clientSecret===env.MCP_ACCESS_TOKEN||clientSecret===env.WEB_ACCESS_TOKEN||clientSecret===env.ZNECT_SETUP_ADMIN_TOKEN)throw new Error("Use a separate introspection credential.");
  let subjects:unknown;
  try{subjects=JSON.parse(required(env,"MCP_ALLOWED_SUBJECTS"));}catch{throw new Error("MCP_ALLOWED_SUBJECTS must be a JSON array of stable subjects.");}
  if(!Array.isArray(subjects)||subjects.length<1||subjects.length>100||subjects.some(s=>typeof s!=="string"||!s.trim()||s.length>256))throw new Error("Invalid allowed subjects.");
  return {resource:resource.href,issuer,introspectionEndpoint:endpoint.href,clientId,clientSecret,allowedSubjects:new Set(subjects as string[])};
}
export function metadataUrl(config:OAuthConfig):string{return new URL("/.well-known/oauth-protected-resource"+new URL(config.resource).pathname,config.resource).href;}
export function protectedResourceMetadata(config:OAuthConfig){
  return {resource:config.resource,authorization_servers:[config.issuer],scopes_supported:[READ_SCOPE],bearer_methods_supported:["header"],resource_name:"Znect CI Bridge MCP"};
}
export type AuthResult={ok:true;subject:string}|{ok:false;status:401|403|503;reason:"invalid_token"|"insufficient_scope"|"unavailable"|"subject_denied"};
function invalid():AuthResult{return {ok:false,status:401,reason:"invalid_token"};}
export function validateIntrospection(value:unknown,config:OAuthConfig,now=Math.floor(Date.now()/1000)):AuthResult{
  if(!value||typeof value!=="object"||Array.isArray(value))return invalid();
  const c=value as Record<string,unknown>;
  // Require a trusted, resource-bound active ACCESS token; missing fields fail closed.
  if(c.active!==true||c.iss!==config.issuer||typeof c.sub!=="string"||!c.sub||
      typeof c.exp!=="number"||!Number.isSafeInteger(c.exp)||c.exp<=now||
      (c.nbf!==undefined&&(typeof c.nbf!=="number"||!Number.isSafeInteger(c.nbf)||c.nbf>now))||
      (c.token_type!==undefined&&(typeof c.token_type!=="string"||c.token_type.toLowerCase()!=="bearer")))return invalid();
  const audiences=typeof c.aud==="string"?[c.aud]:Array.isArray(c.aud)&&c.aud.every(a=>typeof a==="string")?c.aud:[];
  // Require this resource as the sole distinct audience; do not accept broadly reusable tokens.
  if(audiences.length!==1||audiences[0]!==config.resource)return invalid();
  if(typeof c.scope!=="string"||!c.scope.split(/\s+/).includes(READ_SCOPE))return {ok:false,status:403,reason:"insufficient_scope"};
  if(!config.allowedSubjects.has(c.sub))return {ok:false,status:403,reason:"subject_denied"};
  return {ok:true,subject:c.sub};
}
function formComponent(s:string):string{return new URLSearchParams({v:s}).toString().slice(2);}
export async function authorize(header:string|undefined,config:OAuthConfig,fetcher:typeof fetch=(input,init)=>globalThis.fetch(input,init)):Promise<AuthResult>{
  if(!header||header.length>8200)return invalid();
  const match=/^Bearer ([A-Za-z0-9._~+\/-]+=*)$/i.exec(header??"");
  if(!match||match[1].length>8192)return invalid();
  const token=match[1];
  // Send only to the fixed trusted issuer endpoint; never follow redirects.
  // Preserve the host receiver on Workers: a detached fetch function can throw before I/O.
  // POST is not cached by this application. Use explicit wire encoding and HTTP cache directives
  // rather than a runtime-specific Request.cache option on the introspection transport.
  try{
    const basic=btoa(formComponent(config.clientId)+":"+formComponent(config.clientSecret));
    const response=await fetcher(config.introspectionEndpoint,{method:"POST",headers:{Authorization:"Basic "+basic,"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json","Cache-Control":"no-store, no-cache"},body:new URLSearchParams({token,token_type_hint:"access_token"}).toString(),redirect:"manual",signal:AbortSignal.timeout(5000)});
    // Workerd rejects redirect:"error" before sending. Manual mode plus explicit
    // rejection of redirects preserves the same no-forwarding security boundary.
    if(!response.ok||response.redirected||response.status===0){try{await response.body?.cancel();}catch{}return {ok:false,status:503,reason:"unavailable"};}
    return validateIntrospection(await readBoundedJson<unknown>(response,16384),config);
  }catch{return {ok:false,status:503,reason:"unavailable"};}
}
export function challenge(config:OAuthConfig,result:Extract<AuthResult,{ok:false}>):string{
  return 'Bearer resource_metadata="'+metadataUrl(config)+'", scope="'+READ_SCOPE+'", error="'+(result.reason==="insufficient_scope"?"insufficient_scope":"invalid_token")+'"';
}
