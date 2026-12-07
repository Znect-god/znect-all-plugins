// Native-only owner service protocol. The existing public service binding may
// retain its historical name, but default fetch is NEVER used for delegation.
import {BRIDGE_VERSION} from "./bridge-info";
export const NATIVE_SERVICE_ORIGIN="https://legacy-bridge.internal";
export const NATIVE_SERVICE_PROTOCOL="native-read-v2";
export const NATIVE_SERVICE_ENTRYPOINT="ZnectNativeReadV2";
export interface NativeReadService {
 readNativeV2(request:Request):Promise<Response>;
}
const webPath=/^\/api\/v1\/(?:bridge|projects|status|report|runs|events|event-correlations|(?:runs|diagnostics)\/[a-f0-9-]{36}|jobs\/[a-f0-9-]{36}(?:\/(?:details|logs|tests|artifacts|artifact))?)$/i;
const forwarded=["authorization","accept","content-type","mcp-protocol-version","mcp-session-id","mcp-method","mcp-name","last-event-id"];
export function nativeWebReadAllowed(path:string,method:string,search:string){
 return method==="GET"&&webPath.test(path)&&(!/^\/api\/v1\/bridge$/i.test(path)||!search);
}
export function nativeMcpReadAllowed(path:string,method:string,search:string){
 return path==="/mcp"&&["GET","POST","DELETE"].includes(method)&&!search;
}
export function markNativeResponse(response:Response){
 const headers=new Headers(response.headers);
 headers.set("x-znect-native-protocol",NATIVE_SERVICE_PROTOCOL);
 headers.set("x-znect-native-version",BRIDGE_VERSION);
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
// No preflight-only identity assumption: each actual RPC response must carry
// the expected protocol/version. Absent method, throw, wrong response or old
// target never cause a second call to the default HTTP handler.
export async function callNativeRead(service:NativeReadService,request:Request){
 const response=await service.readNativeV2(request);
 if(response.headers.get("x-znect-native-protocol")!==NATIVE_SERVICE_PROTOCOL||response.headers.get("x-znect-native-version")!==BRIDGE_VERSION){
  await response.body?.cancel().catch(()=>{});
  throw Error("native_service_identity_unverified");
 }
 return response;
}
export async function nativeOwnerRead(request:Request,dispatch:(request:Request)=>Promise<Response>){
 const u=new URL(request.url);
 const deny=(status:number,error:string)=>markNativeResponse(Response.json({error},{status,headers:{"cache-control":"no-store"}}));
 if(u.origin!==NATIVE_SERVICE_ORIGIN||u.username||u.password||u.hash)return deny(404,"not_found");
 if(u.pathname==="/health"&&request.method==="GET"&&!u.search){
  return markNativeResponse(Response.json({service:"znect-ci-bridge",status:"ok",product_version:BRIDGE_VERSION,native_protocol:NATIVE_SERVICE_PROTOCOL},{headers:{"cache-control":"no-store"}}));
 }
 if(!nativeWebReadAllowed(u.pathname,request.method,u.search)&&!nativeMcpReadAllowed(u.pathname,request.method,u.search))return deny(404,"not_found");
 if(!/^Bearer [a-f0-9]{64}$/.test(request.headers.get("authorization")||""))return deny(401,"Unauthorized");
 const headers=new Headers();
 for(const name of forwarded){const value=request.headers.get(name);if(value)headers.set(name,value);}
 // The native Combined handler still performs its own mode-specific
 // authentication, per-key rate limit and project authorization. No bypass.
 return markNativeResponse(await dispatch(new Request(request,{headers,redirect:"manual"})));
}
