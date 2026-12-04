// Optional external OAuth MCP resource, isolated from the browser's static bearer route.
import { authorize,challenge,oauthConfiguration,protectedResourceMetadata,oauthIsKnownCredential,type OAuthConfig } from "./oauth-resource";
export const OAUTH_PATH="/mcp/oauth";
export const METADATA_PATH="/.well-known/oauth-protected-resource"+OAUTH_PATH;
export interface WorkerOAuthEnv {
 MCP_OAUTH_ENABLED?:string;
 MCP_RESOURCE_URL?:string;
 MCP_OAUTH_ISSUER?:string;
 MCP_INTROSPECTION_URL?:string;
 MCP_INTROSPECTION_CLIENT_ID?:string;
 MCP_INTROSPECTION_CLIENT_SECRET?:string;
 MCP_ALLOWED_SUBJECTS?:string;
 MCP_OAUTH_SUBJECT_GRANTS?:string;
 ZNECT_GITHUB_ACTIONS_ENABLED?:string; ZNECT_GITHUB_ACTIONS_CREDENTIALS?:string;
 CIRCLECI_TOKEN?:string; WEB_ACCESS_TOKEN?:string; MCP_ACCESS_TOKEN?:string; ZNECT_SETUP_ADMIN_TOKEN?:string;
 MCP_RATE_LIMITER?:{limit(options:{key:string}):Promise<{success:boolean}>};
}
export function workerOAuthConfiguration(env:WorkerOAuthEnv,origin:string):OAuthConfig|null {
 if(env.MCP_OAUTH_ENABLED!=="true")return null;
 const config=oauthConfiguration({
  MCP_RESOURCE_URL:env.MCP_RESOURCE_URL,MCP_OAUTH_ISSUER:env.MCP_OAUTH_ISSUER,
  MCP_INTROSPECTION_URL:env.MCP_INTROSPECTION_URL,MCP_INTROSPECTION_CLIENT_ID:env.MCP_INTROSPECTION_CLIENT_ID,
  MCP_INTROSPECTION_CLIENT_SECRET:env.MCP_INTROSPECTION_CLIENT_SECRET,MCP_ALLOWED_SUBJECTS:env.MCP_ALLOWED_SUBJECTS,MCP_OAUTH_SUBJECT_GRANTS:env.MCP_OAUTH_SUBJECT_GRANTS,
  CIRCLECI_TOKEN:env.CIRCLECI_TOKEN,WEB_ACCESS_TOKEN:env.WEB_ACCESS_TOKEN,MCP_ACCESS_TOKEN:env.MCP_ACCESS_TOKEN,ZNECT_SETUP_ADMIN_TOKEN:env.ZNECT_SETUP_ADMIN_TOKEN
 },OAUTH_PATH);
 if(config.resource!==origin+OAUTH_PATH)throw Error("Resource origin mismatch.");
 return config;
}
const headers={"cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"};
const deny=(status:number,extra:Record<string,string>={})=>new Response(null,{status,headers:{...headers,...extra}});
async function readBody(request:Request):Promise<ArrayBuffer|null>{
 if(!request.body)return null;
 const reader=request.body.getReader(),out=new Uint8Array(65536);let offset=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(offset+value.length>out.length){await reader.cancel();return null;}out.set(value,offset);offset+=value.length;}}finally{reader.releaseLock();}
 return offset?out.slice(0,offset).buffer:null;
}
export async function handleWorkerOAuth(request:Request,env:WorkerOAuthEnv,run:(request:Request,token:string,subject:string,config:OAuthConfig)=>Promise<Response>):Promise<Response>{
 const url=new URL(request.url);
 if(env.MCP_OAUTH_ENABLED!=="true")return deny(404);
 if(url.protocol!=="https:"||url.search||url.hash)return deny(400);
 let cfg:OAuthConfig|null;
 try{cfg=workerOAuthConfiguration(env,url.origin);}catch{return deny(503);}
 if(!cfg||!env.CIRCLECI_TOKEN&&!(cfg.subjectGrants&&env.ZNECT_GITHUB_ACTIONS_ENABLED==="true"&&env.ZNECT_GITHUB_ACTIONS_CREDENTIALS))return deny(503);
 if(url.pathname===METADATA_PATH||url.pathname==="/.well-known/oauth-protected-resource"){
  if(request.method!=="GET")return deny(405,{"allow":"GET"});
  return Response.json(protectedResourceMetadata(cfg),{headers});
 }
 if(url.pathname!==OAUTH_PATH)return deny(404);
 const origin=request.headers.get("origin");
 if(origin!==null&&origin!==url.origin)return deny(403);
 if(!["GET","POST","DELETE"].includes(request.method))return deny(405,{"allow":"GET, POST, DELETE"});
 if(request.method==="POST"){
  if(!/^application\/json(?:;|$)/i.test(request.headers.get("content-type")||""))return deny(415);
  const size=request.headers.get("content-length");
  if(size!==null&&(!/^\d+$/.test(size)||Number(size)>65536||Number(size)<1))return deny(413);
 }
 const auth=request.headers.get("authorization")||"";
 const token=/^Bearer ([A-Za-z0-9._~+\/-]+=*)$/i.exec(auth)?.[1];
 if(!token||token.length>8192)return deny(401,{"www-authenticate":challenge(cfg,{ok:false,status:401,reason:"invalid_token"})});
 if(!env.MCP_RATE_LIMITER)return deny(503,{"retry-after":"60"});
 // Admission is bounded before any external introspection; no token-derived cardinality.
 try{if(!(await env.MCP_RATE_LIMITER.limit({key:"oauth-admission"})).success)return deny(429,{"retry-after":"60"});}catch{return deny(503,{"retry-after":"60"});}
 if(await oauthIsKnownCredential(token,env,cfg.clientSecret))return deny(401,{"www-authenticate":challenge(cfg,{ok:false,status:401,reason:"invalid_token"})});
 const result=await authorize(auth,cfg);
 if(!result.ok)return result.status===503?deny(503,{"retry-after":"5"}):deny(result.status,{"www-authenticate":challenge(cfg,result)});
 let forwarded=request;
 if(request.method==="POST"){
  let body:ArrayBuffer|null;try{body=await readBody(request);}catch{return deny(400);}
  if(!body)return deny(413);
  forwarded=new Request(request,{body});
 }
 // Verified bearer is never sent to CircleCI. It is included only in redaction context.
 try{return await run(forwarded,token,result.subject,cfg);}catch{return deny(500);}
}
