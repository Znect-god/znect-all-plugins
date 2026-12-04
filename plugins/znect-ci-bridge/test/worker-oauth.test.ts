import {afterEach,describe,it,expect,vi} from "vitest";
import worker from "../src/index";
import {handleWorkerOAuth,OAUTH_PATH,METADATA_PATH} from "../src/worker-oauth";
const origin="https://bridge.example",issuer="https://idp.example";
const env={MCP_OAUTH_ENABLED:"true",MCP_RESOURCE_URL:origin+OAUTH_PATH,MCP_OAUTH_ISSUER:issuer,MCP_INTROSPECTION_URL:issuer+"/introspect",MCP_INTROSPECTION_CLIENT_ID:"fixture-client",MCP_INTROSPECTION_CLIENT_SECRET:"fixture-separate-secret",MCP_ALLOWED_SUBJECTS:'["owner"]',MCP_ACCESS_TOKEN:"static-mcp-token",WEB_ACCESS_TOKEN:"web-access-token",CIRCLECI_TOKEN:"circle-provider-token",CIRCLECI_WEBHOOK_SECRET:"",EVENT_STORE:undefined as any,MCP_RATE_LIMITER:{limit:async()=>({success:true})}};
const claims={active:true,iss:issuer,sub:"owner",aud:origin+OAUTH_PATH,scope:"ci:read",exp:Math.floor(Date.now()/1000)+3600};
const request=(path=OAUTH_PATH,token?:string,otherOrigin?:string)=>new Request(origin+path,{method:"POST",headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{}),...(otherOrigin?{origin:otherOrigin}:{})},body:"{}"});
afterEach(()=>vi.unstubAllGlobals());
describe("separate Worker OAuth MCP resource",()=>{
 it("is opt-in and advertises a resource-bound challenge without exposing credentials",async()=>{
  const f=vi.fn();vi.stubGlobal("fetch",f);
  const handler=vi.fn(async()=>new Response("ok"));
  expect((await handleWorkerOAuth(request(),{...env,MCP_OAUTH_ENABLED:undefined},handler)).status).toBe(404);
  const meta=await handleWorkerOAuth(new Request(origin+METADATA_PATH),env,handler);
  expect(await meta.json()).toMatchObject({resource:origin+OAUTH_PATH,authorization_servers:[issuer],scopes_supported:["ci:read"]});
  const denied=await handleWorkerOAuth(request(),env,handler);
  expect(denied.status).toBe(401);expect(denied.headers.get("www-authenticate")).toContain(origin+METADATA_PATH);
  expect(f).not.toHaveBeenCalled();expect(handler).not.toHaveBeenCalled();
 });
 it("rejects static tokens and untrusted origins before introspection",async()=>{
  const f=vi.fn();vi.stubGlobal("fetch",f);const handler=vi.fn(async()=>new Response("ok"));
  expect((await handleWorkerOAuth(request(OAUTH_PATH,env.MCP_ACCESS_TOKEN),env,handler)).status).toBe(401);
  expect((await handleWorkerOAuth(request(OAUTH_PATH,"oauth-token","https://evil.example"),env,handler)).status).toBe(403);
  expect(f).not.toHaveBeenCalled();expect(handler).not.toHaveBeenCalled();
 });
 it("verifies live introspection every time and denies invalid, revoked or mis-scoped claims",async()=>{
  const f=vi.fn(async(url:string,init:RequestInit)=>{expect(url).toBe(issuer+"/introspect");expect(init.redirect).toBe("manual");expect(String(init.body)).toContain("token=oauth-token");expect(typeof init.body).toBe("string");expect(new Headers(init.headers).get("cache-control")).toBe("no-store, no-cache");return Response.json(claims);});vi.stubGlobal("fetch",f);
  const handler=vi.fn(async(_req:Request,token:string)=>{expect(token).toBe("oauth-token");return new Response("ok");});
  expect((await handleWorkerOAuth(request(OAUTH_PATH,"oauth-token"),env,handler)).status).toBe(200);
  for(const [claim,status] of [[{active:false},401],[{aud:origin+"/mcp"},401],[{sub:"other"},403],[{scope:"other"},403],[{exp:1},401]] as const){
   f.mockImplementationOnce(async()=>Response.json({...claims,...claim}));
   expect((await handleWorkerOAuth(request(OAUTH_PATH,"oauth-token"),env,handler)).status).toBe(status);
  }
  expect(handler).toHaveBeenCalledTimes(1);expect(f).toHaveBeenCalledTimes(6);
  f.mockRejectedValueOnce(Error("private upstream error"));
  expect((await handleWorkerOAuth(request(OAUTH_PATH,"oauth-token"),env,handler)).status).toBe(503);
 });
 it("rejects every redirect and never forwards introspection credentials",async()=>{
  for(const status of [301,302,303,307,308]){
   const f=vi.fn(async(_input:string,init:RequestInit)=>{expect(init.redirect).toBe("manual");return new Response(null,{status,headers:{location:"https://evil.example/collect"}});});
   vi.stubGlobal("fetch",f);
   const handler=vi.fn(async()=>new Response("ok"));
   expect((await handleWorkerOAuth(request(OAUTH_PATH,"oauth-token"),env,handler)).status).toBe(503);
   expect(f).toHaveBeenCalledTimes(1);expect(handler).not.toHaveBeenCalled();
  }
 });
 it("preserves the host receiver of fetch in the default introspection transport",async()=>{
  let calls=0;
  vi.stubGlobal("fetch",function(this:unknown,_input:RequestInfo|URL,_init?:RequestInit){
   if(this!==globalThis)throw new TypeError("Invalid host receiver");
   calls++;return Promise.resolve(Response.json(claims));
  });
  const handler=vi.fn(async()=>new Response("ok"));
  expect((await handleWorkerOAuth(request(OAUTH_PATH,"oauth-token"),env,handler)).status).toBe(200);
  expect(calls).toBe(1);expect(handler).toHaveBeenCalledTimes(1);
 });
 it("rejects wrong resource origins and oversized bodies and fails closed on missing limiter",async()=>{
  const handler=vi.fn(async()=>new Response("ok"));vi.stubGlobal("fetch",vi.fn(async()=>Response.json(claims)));
  expect((await handleWorkerOAuth(request(OAUTH_PATH,"oauth-token"),{...env,MCP_RESOURCE_URL:"https://other.example"+OAUTH_PATH},handler)).status).toBe(503);
  expect((await handleWorkerOAuth(request(OAUTH_PATH,"oauth-token"),{...env,MCP_RATE_LIMITER:undefined},handler)).status).toBe(503);
  const oversized=new Request(origin+OAUTH_PATH,{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer oauth-token"},body:"x".repeat(65537)});
  expect((await handleWorkerOAuth(oversized,env,handler)).status).toBe(413);expect(handler).not.toHaveBeenCalled();
 });
 it("routes metadata and OAuth-only MCP on the actual combined Worker, preserving static route",async()=>{
  const ctx={} as ExecutionContext;
  const meta=await worker.fetch(new Request(origin+METADATA_PATH),env,ctx);expect(meta.status).toBe(200);
  expect((await worker.fetch(request(OAUTH_PATH,env.MCP_ACCESS_TOKEN),env,ctx)).status).toBe(401);
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json(claims)));
  const rpc=new Request(origin+OAUTH_PATH,{method:"POST",headers:{authorization:"Bearer oauth-token","content-type":"application/json",accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/list"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list",params:{_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}})});
  const res=await worker.fetch(rpc,env,ctx);expect(res.status).toBe(200);
  const raw=await res.text(),line=raw.split(/\r?\n/).find(l=>l.startsWith("data:"));
  const value=JSON.parse(line?line.slice(5).trim():raw);
  expect(value.result.tools.length).toBeGreaterThan(0);
  expect(value.result.tools.every((t:any)=>t._meta?.securitySchemes?.[0]?.type==="oauth2"&&t.annotations?.readOnlyHint===true)).toBe(true);
  expect(raw).not.toContain("oauth-token");
 });
});


describe("E6 private subject-specific OAuth grants",()=>{
 const registry="{\"version\":1,\"projects\":[{\"id\":\"alpha\",\"name\":\"Alpha\",\"repositories\":[{\"fullName\":\"Example/Alpha\"},{\"fullName\":\"Example/Foreign\"}],\"components\":[{\"id\":\"foreign-component\",\"name\":\"Hidden component\",\"repository\":\"Example/Foreign\"}],\"connections\":[{\"id\":\"circle\",\"provider\":\"circleci\",\"projectSlug\":\"gh/Example/Alpha\"},{\"id\":\"github\",\"provider\":\"github-actions\",\"repository\":\"Example/Foreign\",\"repositoryId\":123}]},{\"id\":\"beta\",\"name\":\"Beta\",\"repositories\":[{\"fullName\":\"Example/Beta\"}],\"connections\":[{\"id\":\"github\",\"provider\":\"github-actions\",\"repository\":\"Example/Beta\",\"repositoryId\":456}]}]}",grants="{\"version\":1,\"grants\":[{\"subject\":\"owner\",\"connections\":[{\"projectId\":\"alpha\",\"connectionId\":\"circle\",\"provider\":\"circleci\",\"projectSlug\":\"gh/Example/Alpha\"}]},{\"subject\":\"other\",\"connections\":[{\"projectId\":\"beta\",\"connectionId\":\"github\",\"provider\":\"github-actions\",\"repository\":\"Example/Beta\",\"repositoryId\":456}]}]}",credentials="{\"version\":1,\"connections\":[{\"projectId\":\"alpha\",\"connectionId\":\"github\",\"token\":\"github_pat_fixture_foreign_123\"},{\"projectId\":\"beta\",\"connectionId\":\"github\",\"token\":\"github_pat_fixture_beta_123\"}]}";
 const isolated={...env,MCP_ALLOWED_SUBJECTS:'["owner","other","revoked"]',MCP_OAUTH_SUBJECT_GRANTS:grants,ZNECT_PROJECT_REGISTRY:registry,ZNECT_GITHUB_ACTIONS_ENABLED:"true",ZNECT_GITHUB_ACTIONS_CREDENTIALS:credentials};
 function rpc(name:string,args:Record<string,unknown>={},token="oauth-alpha"){
  return new Request(origin+OAUTH_PATH,{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":name},body:JSON.stringify({jsonrpc:"2.0",id:9,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}})});
 }
 async function payload(r:Response){expect(r.status).toBe(200);const raw=await r.text(),line=raw.split(/\r?\n/).find(l=>l.startsWith("data:"));return JSON.parse(line?line.slice(5).trim():raw).result;}
 it("isolates registered connections in actual Worker MCP requests; denies absent/revoked grants and registry drift",async()=>{
  const io=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   expect(String(input)).toBe(issuer+"/introspect");
   const token=new URLSearchParams(String(init?.body)).get("token");
   return Response.json({...claims,sub:token==="oauth-beta"?"other":token==="oauth-revoked"?"revoked":"owner"});
  });vi.stubGlobal("fetch",io);const ctx={} as ExecutionContext;
  const a=await payload(await worker.fetch(rpc("list_projects"),isolated,ctx));expect(JSON.parse(a.content[0].text).projects).toMatchObject([{id:"alpha",connections:[{id:"circle",provider:"circleci"}]}]);expect(JSON.stringify(a)).not.toMatch(/Beta|Foreign|github_pat_/);
  const b=await payload(await worker.fetch(rpc("list_projects",{},"oauth-beta"),isolated,ctx));expect(JSON.parse(b.content[0].text).projects).toMatchObject([{id:"beta",connections:[{id:"github",provider:"github-actions"}]}]);expect(JSON.stringify(b)).not.toMatch(/Alpha|Foreign|github_pat_/);
  const foreign=await payload(await worker.fetch(rpc("check_connection",{project_id:"beta",connection_id:"github"}),isolated,ctx));expect(foreign.isError).toBe(true);
  expect((await worker.fetch(rpc("list_projects",{},"oauth-revoked"),isolated,ctx)).status).toBe(403);
  const drift=registry.replace("gh/Example/Alpha","gh/Example/Changed");
  expect((await worker.fetch(rpc("list_projects"),{...isolated,ZNECT_PROJECT_REGISTRY:drift},ctx)).status).toBe(403);
  expect((await worker.fetch(rpc("list_projects"),{...isolated,MCP_OAUTH_SUBJECT_GRANTS:'{"version":1,"grants":[]}'},ctx)).status).toBe(403);
  expect(io).toHaveBeenCalledTimes(6);
  expect((await worker.fetch(rpc("list_projects",{},"github_pat_fixture_beta_123"),isolated,ctx)).status).toBe(401);expect(io).toHaveBeenCalledTimes(6);
  expect((await worker.fetch(rpc("list_projects"),{...isolated,MCP_OAUTH_SUBJECT_GRANTS:"invalid"},ctx)).status).toBe(503);
 });
});
