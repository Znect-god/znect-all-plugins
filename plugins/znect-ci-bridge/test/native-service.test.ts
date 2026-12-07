import {describe,it,expect,vi} from "vitest";
import {BRIDGE_VERSION} from "../src/bridge-info";
import {nativeOwnerRead,callNativeRead,markNativeResponse,NATIVE_SERVICE_ORIGIN,NATIVE_SERVICE_PROTOCOL,nativeWebReadAllowed,nativeMcpReadAllowed,type NativeReadService} from "../src/native-service";
const key="7".repeat(64),id="123e4567-e89b-42d3-a456-426614174030";
const req=(path:string,method="GET",headers:Record<string,string>={})=>new Request(NATIVE_SERVICE_ORIGIN+path,{method,headers:{authorization:"Bearer "+key,...headers}});
describe("native named service boundary",()=>{
 it("preserves every existing delegated read path, adds only authenticated bridge identity, excludes mutation and binary routes",()=>{
  for(const path of ["bridge","projects","status","report","runs","events","event-correlations","runs/"+id,"diagnostics/"+id,"jobs/"+id,...["details","logs","tests","artifacts","artifact"].map(x=>"jobs/"+id+"/"+x)])expect(nativeWebReadAllowed("/api/v1/"+path,"GET","")).toBe(true);
  for(const path of ["/","/health","/setup","/api/v1/setup","/internal/relay-policy-status","/webhooks/circleci","/api/v1/jobs/"+id+"/artifact-download","/artifact-transfer/ticket","/api/v1/unknown"])expect(nativeWebReadAllowed(path,"GET","")).toBe(false);
  expect(nativeWebReadAllowed("/api/v1/bridge","GET","?extra=1")).toBe(false);
  expect(nativeWebReadAllowed("/api/v1/projects","POST","")).toBe(false);
  for(const m of ["GET","POST","DELETE"])expect(nativeMcpReadAllowed("/mcp",m,"")).toBe(true);
  for(const p of ["/mcp/oauth","/browser/mcp","/setup","/mcp/"])expect(nativeMcpReadAllowed(p,"POST","")).toBe(false);
  expect(nativeMcpReadAllowed("/mcp","POST","?extra=1")).toBe(false);
 });
 it("runs the real authorization dispatcher only for allowed requests, strips untrusted headers and preserves body and response marker",async()=>{
  const dispatch=vi.fn(async(request:Request)=>{
   expect(request.headers.get("authorization")).toBe("Bearer "+key);
   expect(request.headers.get("mcp-method")).toBe("tools/call");
   for(const name of ["cookie","origin","cf-access-jwt-assertion","cloudflare-workers-version-overrides","x-znect-native-version","x-znect-native-protocol"])expect(request.headers.has(name)).toBe(false);
   expect(request.redirect).toBe("manual");expect(await request.json()).toEqual({jsonrpc:"2.0"});
   return Response.json({authenticated:true},{status:200});
  });
  const result=await nativeOwnerRead(new Request(NATIVE_SERVICE_ORIGIN+"/mcp",{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json","mcp-method":"tools/call",cookie:"bad",origin:"https://bad.example","cf-access-jwt-assertion":"bad","cloudflare-workers-version-overrides":"bad","x-znect-native-version":"1.0.0","x-znect-native-protocol":"bad"},body:JSON.stringify({jsonrpc:"2.0"})}),dispatch);
  expect(result.headers.get("x-znect-native-version")).toBe(BRIDGE_VERSION);expect(result.headers.get("x-znect-native-protocol")).toBe(NATIVE_SERVICE_PROTOCOL);
  expect(await result.json()).toEqual({authenticated:true});expect(dispatch).toHaveBeenCalledTimes(1);
 });
 it("denies wrong origin, wrong method, private route, missing bearer and binary route before dispatch",async()=>{
  const dispatch=vi.fn(async()=>Response.json({unexpected:true}));
  for(const request of [new Request("https://wrong.example/api/v1/projects"),req("/api/v1/projects","POST"),req("/internal/relay-policy-status"),req("/api/v1/jobs/"+id+"/artifact-download"),req("/mcp","POST",{authorization:"Bearer wrong"})]){
   expect([401,404]).toContain((await nativeOwnerRead(request,dispatch)).status);
  }
  expect(dispatch).not.toHaveBeenCalled();
  const health=await nativeOwnerRead(req("/health"),dispatch);expect(await health.json()).toMatchObject({product_version:BRIDGE_VERSION,native_protocol:NATIVE_SERVICE_PROTOCOL});expect(dispatch).not.toHaveBeenCalled();
 });
 it("rejects default fetch, absent RPC, wrong marker and wrong version without fallback",async()=>{
  const oldFetch=vi.fn(async()=>Response.json({old:true}));
  await expect(callNativeRead({fetch:oldFetch} as unknown as NativeReadService,req("/api/v1/projects"))).rejects.toThrow();
  expect(oldFetch).not.toHaveBeenCalled();
  for(const r of [Response.json({old:true}),Response.json({old:true},{headers:{"x-znect-native-protocol":NATIVE_SERVICE_PROTOCOL,"x-znect-native-version":"1.0.0"}})]){
   const service={readNativeV2:vi.fn(async()=>r),fetch:oldFetch};
   await expect(callNativeRead(service,req("/api/v1/projects"))).rejects.toThrow("native_service_identity_unverified");
   expect(service.readNativeV2).toHaveBeenCalledTimes(1);expect(oldFetch).not.toHaveBeenCalled();
  }
 });
 it("does not mistake native rejection for old fallback and preserves bodyless/rate-limited responses",async()=>{
  for(const status of [204,401,429]){
   const service={readNativeV2:vi.fn(async()=>markNativeResponse(new Response(null,{status,headers:{"retry-after":"3"}}))),fetch:vi.fn()};
   const r=await callNativeRead(service,req("/api/v1/projects"));expect(r.status).toBe(status);expect(r.headers.get("retry-after")).toBe("3");expect(service.fetch).not.toHaveBeenCalled();
  }
 });
});
