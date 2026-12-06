// Operator-run OAuth discovery check. Public metadata only: no credentials, registration or login.
import { pathToFileURL } from "node:url";
import { readBoundedJson } from "../../../src/security";
function cleanHttps(raw:string):URL {
  let url:URL;
  try{url=new URL(raw);}catch{throw new Error("Invalid issuer or endpoint URL.");}
  if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash)throw new Error("Expected clean HTTPS URL.");
  return url;
}
function strings(value:unknown):string[]{return Array.isArray(value)&&value.every(item=>typeof item==="string")?value:[];}
export async function checkIssuer(issuer:string,introspectionEndpoint:string,fetcher:typeof fetch=fetch){
  const base=cleanHttps(issuer),introspection=cleanHttps(introspectionEndpoint);
  if(base.origin!==introspection.origin)throw new Error("Introspection must use the issuer origin.");
  // RFC 8414 places well-known before issuer path; OIDC places it after.
  const candidates=[new URL("/.well-known/oauth-authorization-server"+(base.pathname==="/"?"":base.pathname),base.origin).href,
    base.href.replace(/\/$/,"")+"/.well-known/openid-configuration"];
  let data:Record<string,unknown>|undefined;
  for(const url of candidates){
    const response=await fetcher(url,{method:"GET",headers:{Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(5000)});
    if(response.status===404){await response.body?.cancel();continue;}
    if(!response.ok){await response.body?.cancel();throw new Error("Issuer discovery unavailable.");}
    const payload=await readBoundedJson<unknown>(response,65536);
    if(!payload||typeof payload!=="object"||Array.isArray(payload))throw new Error("Invalid issuer metadata.");
    data=payload as Record<string,unknown>;break;
  }
  if(!data||data.issuer!==issuer)throw new Error("Issuer discovery identity mismatch or missing metadata.");
  for(const key of ["authorization_endpoint","token_endpoint"]){
    if(typeof data[key]!=="string")throw new Error("Missing required OAuth endpoint.");
    cleanHttps(data[key] as string);
  }
  if(!strings(data.code_challenge_methods_supported).includes("S256"))throw new Error("Issuer does not advertise PKCE S256.");
  if(!strings(data.response_types_supported).includes("code"))throw new Error("Issuer does not advertise authorization code response.");
  if(data.grant_types_supported!==undefined&&!strings(data.grant_types_supported).includes("authorization_code"))throw new Error("Issuer does not advertise authorization_code grant.");
  if(data.introspection_endpoint!==introspectionEndpoint)throw new Error("Configured introspection endpoint does not match discovery.");
  if(data.introspection_endpoint_auth_methods_supported!==undefined&&!strings(data.introspection_endpoint_auth_methods_supported).includes("client_secret_basic"))throw new Error("Issuer does not advertise client_secret_basic introspection.");
  let dynamicRegistration=false;
  if(data.registration_endpoint!==undefined){
    if(typeof data.registration_endpoint!=="string")throw new Error("Invalid registration endpoint.");
    cleanHttps(data.registration_endpoint);dynamicRegistration=true;
  }
  const methods=strings(data.token_endpoint_auth_methods_supported);
  const cimd=data.client_id_metadata_document_supported===true;
  return {metadata_verified:true,pkce_s256:true,authorization_code:true,introspection_endpoint_matches:true,
    client_id_metadata_document_supported:cimd,dynamic_registration_advertised:dynamicRegistration,
    token_endpoint_auth_methods:methods,scope_ci_read_advertised:strings(data.scopes_supported).includes("ci:read"),
    resource_bound_token_verified:false,live_oauth_verified:false,
    next:"Verify real resource-bound access token, subject, scope, registration and revocation with the chosen client."};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const issuer=process.env.MCP_OAUTH_ISSUER,endpoint=process.env.MCP_INTROSPECTION_URL;
  if(!issuer||!endpoint){console.error("Set public MCP_OAUTH_ISSUER and MCP_INTROSPECTION_URL.");process.exitCode=1;}
  else checkIssuer(issuer,endpoint).then(result=>console.log(JSON.stringify(result,null,2))).catch(()=>{console.error("Issuer metadata check failed; verify issuer, discovery, PKCE and introspection configuration.");process.exitCode=1;});
}
