// OAuth resource server. The operator provisions an external authorization server.
// Introspection is RFC 7662; no password database, token issuance, or custom login.
import { readBoundedJson,safeEqual,type SecretEnv } from "./security";
import { findProject,isCircleCiProjectSlug,parseProjectRegistry,readConfigText,type ProjectRegistry,type ProjectConnection } from "./registry";
import { githubActionsSecretValues,resolveGithubActionsConnection } from "./github-actions-config.mjs";
import type { ReadApiEnv } from "./read-api";
export const READ_SCOPE = "ci:read";
export interface OAuthConfig {
  resource: string; issuer: string; introspectionEndpoint: string;
  clientId: string; clientSecret: string; allowedSubjects: ReadonlySet<string>;
  subjectGrants?:ReadonlyMap<string,readonly OAuthConnectionGrant[]>;
}
type OAuthConnectionGrant={projectId:string;connectionId:string}&(
 {provider:"circleci";projectSlug:string}|{provider:"github-actions";repository:string;repositoryId:number});
const object=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(x:Record<string,unknown>,keys:readonly string[])=>Object.keys(x).length===keys.length&&Object.keys(x).every(k=>keys.includes(k));
const identifier=(x:unknown):x is string=>typeof x==="string"&&/^[a-z0-9][a-z0-9-]{1,62}$/.test(x);
function parseSubjectGrants(raw:string,allowed:ReadonlySet<string>):ReadonlyMap<string,readonly OAuthConnectionGrant[]>{
 const invalid=()=>new Error("Invalid OAuth subject connection grants.");
 if(new TextEncoder().encode(raw).byteLength>65536)throw invalid();
 let value:unknown;try{value=JSON.parse(raw);}catch{throw invalid();}
 if(!object(value)||!exact(value,["version","grants"])||value.version!==1||!Array.isArray(value.grants)||value.grants.length>100)throw invalid();
 const grants=new Map<string,readonly OAuthConnectionGrant[]>();let count=0;
 for(const row of value.grants){
  if(!object(row)||!exact(row,["subject","connections"])||typeof row.subject!=="string"||!allowed.has(row.subject)||grants.has(row.subject)||!Array.isArray(row.connections)||row.connections.length<1||row.connections.length>200)throw invalid();
  const connections:OAuthConnectionGrant[]=[],seen=new Set<string>();
  for(const entry of row.connections){
   if(++count>400||!object(entry)||!identifier(entry.projectId)||!identifier(entry.connectionId))throw invalid();
   const key=JSON.stringify([entry.projectId,entry.connectionId]);if(seen.has(key))throw invalid();seen.add(key);
   if(entry.provider==="circleci"&&exact(entry,["projectId","connectionId","provider","projectSlug"])&&typeof entry.projectSlug==="string"&&isCircleCiProjectSlug(entry.projectSlug)){
    connections.push({projectId:entry.projectId,connectionId:entry.connectionId,provider:"circleci",projectSlug:entry.projectSlug});
   }else if(entry.provider==="github-actions"&&exact(entry,["projectId","connectionId","provider","repository","repositoryId"])&&typeof entry.repository==="string"&&entry.repository.length<=200&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(entry.repository)&&entry.repository.split("/").every(p=>p!=="."&&p!=="..")&&typeof entry.repositoryId==="number"&&Number.isSafeInteger(entry.repositoryId)&&entry.repositoryId>0){
    connections.push({projectId:entry.projectId,connectionId:entry.connectionId,provider:"github-actions",repository:entry.repository,repositoryId:entry.repositoryId});
   }else throw invalid();
  }
  grants.set(row.subject,connections);
 }
 return grants;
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
  const allowedSubjects=new Set(subjects as string[]);
  if(allowedSubjects.size!==subjects.length)throw Error("Duplicate allowed subjects.");
  const subjectGrants=env.MCP_OAUTH_SUBJECT_GRANTS===undefined?undefined:parseSubjectGrants(env.MCP_OAUTH_SUBJECT_GRANTS,allowedSubjects);
  return {resource:resource.href,issuer,introspectionEndpoint:endpoint.href,clientId,clientSecret,allowedSubjects,...(subjectGrants?{subjectGrants}:{})};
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
  if(!config.allowedSubjects.has(c.sub)||config.subjectGrants&&!config.subjectGrants.has(c.sub))return {ok:false,status:403,reason:"subject_denied"};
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


// Private self-hosted operator grants only. An absent policy preserves the
// existing single-trust-domain mode; a present policy NEVER falls back to it.
// The issuer and subject are authenticated before this function is called.
function oauthKnownSecrets(env:SecretEnv&{ZNECT_PRIVATE_RELAY_GITHUB_TOKEN?:string;ARTIFACT_QUOTA_KEY?:string}):string[]{
 return [...new Set([env.CIRCLECI_TOKEN,env.WEB_ACCESS_TOKEN,env.MCP_ACCESS_TOKEN,env.ZNECT_SETUP_ADMIN_TOKEN,env.CIRCLECI_WEBHOOK_SECRET,env.ZNECT_BUILD_GITHUB_TOKEN,env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN,env.ARTIFACT_QUOTA_KEY,env.MCP_INTROSPECTION_CLIENT_SECRET,env.MCP_REQUEST_ACCESS_TOKEN,...githubActionsSecretValues(env.ZNECT_GITHUB_ACTIONS_CREDENTIALS),...(env.redactionOnlySecrets??[])].filter((v):v is string=>typeof v==="string"&&v.length>0))];
}
export async function oauthIsKnownCredential(token:string,env:SecretEnv,clientSecret:string):Promise<boolean>{
 for(const secret of oauthKnownSecrets({...env,MCP_INTROSPECTION_CLIENT_SECRET:clientSecret}))if(await safeEqual(token,secret))return true;
 return false;
}
export function scopeOAuthEnvironment(config:OAuthConfig,subject:string,env:ReadApiEnv):ReadApiEnv|null{
 if(!config.allowedSubjects.has(subject))return null;
 if(config.subjectGrants===undefined)return env;
 const grants=config.subjectGrants.get(subject);if(!grants?.length)return null;
 try{
  const registry=parseProjectRegistry(readConfigText(env,"ZNECT_PROJECT_REGISTRY")??"");
  const projects=new Map<string,ProjectRegistry["projects"][number]>(),credentials:{projectId:string;connectionId:string;token:string}[]=[];
  let circle=false;
  for(const grant of grants){
   const project=findProject(registry,grant.projectId),connection=project?.connections.find(c=>c.id===grant.connectionId);
   if(!project||!connection||connection.provider!==grant.provider)return null;
   let selected:ProjectConnection;
   if(grant.provider==="circleci"){
    if(!env.CIRCLECI_TOKEN||connection.projectSlug!==grant.projectSlug)return null;
    circle=true;selected={id:connection.id,provider:"circleci",projectSlug:grant.projectSlug};
   }else{
    if(env.ZNECT_GITHUB_ACTIONS_ENABLED!=="true"||connection.repository!==grant.repository||connection.repositoryId!==grant.repositoryId)return null;
    const binding=resolveGithubActionsConnection(registry,env.ZNECT_GITHUB_ACTIONS_CREDENTIALS,project.id,connection.id,[env.CIRCLECI_TOKEN,env.WEB_ACCESS_TOKEN,env.MCP_ACCESS_TOKEN,env.MCP_REQUEST_ACCESS_TOKEN,env.ZNECT_SETUP_ADMIN_TOKEN,env.MCP_INTROSPECTION_CLIENT_SECRET,env.CIRCLECI_WEBHOOK_SECRET,env.ZNECT_BUILD_GITHUB_TOKEN,env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN,env.ARTIFACT_QUOTA_KEY]);
    credentials.push({projectId:project.id,connectionId:connection.id,token:binding.token});
    selected={id:connection.id,provider:"github-actions",repository:grant.repository,repositoryId:grant.repositoryId};
   }
   let scoped=projects.get(project.id);
   if(!scoped){scoped={id:project.id,name:project.name,repositories:[],components:[],connections:[]};projects.set(project.id,scoped);}
   scoped.connections.push(selected);
   // No ungranted component metadata; only the repository required to
   // validate a granted GitHub connection or matching explicit CircleCI slug.
   const repo=grant.provider==="github-actions"?grant.repository:/^(?:gh|github)\/(.+)$/.exec(grant.projectSlug)?.[1];
   if(repo&&!scoped.repositories.some(r=>r.fullName.toLowerCase()===repo.toLowerCase())){
    const declared=project.repositories.find(r=>r.fullName.toLowerCase()===repo.toLowerCase());
    if(declared)scoped.repositories.push({fullName:declared.fullName});
   }
  }
  const raw=JSON.stringify({version:1,projects:[...projects.values()]});parseProjectRegistry(raw);
  return {CIRCLECI_TOKEN:circle?env.CIRCLECI_TOKEN:"",ZNECT_PROJECT_REGISTRY:raw,
   ...(credentials.length?{ZNECT_GITHUB_ACTIONS_ENABLED:"true",ZNECT_GITHUB_ACTIONS_CREDENTIALS:JSON.stringify({version:1,connections:credentials})}:{}),
   MCP_REQUEST_ACCESS_TOKEN:env.MCP_REQUEST_ACCESS_TOKEN,MCP_INTROSPECTION_CLIENT_SECRET:config.clientSecret,
   // Keep redaction coverage without retaining other providers' usable config.
   redactionOnlySecrets:oauthKnownSecrets(env)
  };
 }catch{return null;}
}
