// Acceptance of the actual transformed Combined bundle, using mock CircleCI and IdP.
import assert from "node:assert/strict";
import {resolve,dirname} from "node:path";
import miniflare from "miniflare";
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const ResponseFixture=miniflare.Response??globalThis.Response;
const bundle=process.argv[2];assert.ok(bundle);
const origin="https://bridge.test",issuer="https://identity.test",resource=origin+"/mcp/oauth";
const admin="a".repeat(64),web="b".repeat(64),mcp="c".repeat(64),circle="fixture-circleci-only",oauth="fixture-oauth-only",introspection="fixture-introspection-only";
const rows=["North","River"].map((name,i)=>({name,repository:"https://github.com/SampleOrg/"+name,circleProject:"gh/SampleOrg/"+name,uuid:"123e4567-e89b-42d3-a456-"+String(100+i).padStart(12,"0")}));
let active=true,issuerRedirect=false,providerCalls=0,issuerCalls=0,issuerAttempts=0;
const issuerChecks=[];
const unexpected=[];
const reply=(value,status=200)=>new ResponseFixture(JSON.stringify(value),{status,headers:{"content-type":"application/json"}});
async function outboundService(request){
 const url=new URL(request.url);
 if(url.origin==="https://circleci.com"&&request.method==="GET"&&request.headers.get("authorization")==="Bearer "+circle){
  if(url.pathname==="/api/v3/projects"){
   const p=rows.find(p=>p.circleProject===url.searchParams.get("filter[slug]"));
   if(p){providerCalls++;return reply({data:[{id:p.uuid,attributes:{slug:p.circleProject}}]});}
  }
  if(url.pathname==="/api/v3/runs"&&rows.some(p=>p.uuid===url.searchParams.get("filter[project_id]"))){providerCalls++;return reply({data:[],page:{next:null}});}
 }
 if(url.href===issuer+"/introspect"){
  issuerAttempts++;
  const method=request.method==="POST",auth=request.headers.get("authorization")==="Basic "+Buffer.from("fixture-client:"+introspection).toString("base64"),contentType=(request.headers.get("content-type")||"").startsWith("application/x-www-form-urlencoded");
  let bodyOk=false;try{const body=new URLSearchParams(await request.text());bodyOk=body.get("token")===oauth&&body.get("token_type_hint")==="access_token";}catch{}
  issuerChecks.push({method,auth,contentType,bodyOk});
  if(method&&auth&&contentType&&bodyOk){issuerCalls++;if(issuerRedirect)return new ResponseFixture(null,{status:307,headers:{location:"https://denied.test/collect"}});return reply({active,iss:issuer,sub:"owner",aud:resource,scope:"ci:read",exp:Math.floor(Date.now()/1000)+3600});}
 }
 unexpected.push(request.method+" "+url.origin+url.pathname);
 return reply({error:"unexpected_fixture_request"},500);
}
const bindings={ZNECT_SETUP_ADMIN_TOKEN:admin,MCP_OAUTH_ENABLED:"true",MCP_RESOURCE_URL:resource,MCP_OAUTH_ISSUER:issuer,MCP_INTROSPECTION_URL:issuer+"/introspect",MCP_INTROSPECTION_CLIENT_ID:"fixture-client",MCP_INTROSPECTION_CLIENT_SECRET:introspection,MCP_ALLOWED_SUBJECTS:'["owner"]'};
const mf=new Miniflare(convertV4MiniflareOptions({modules:[{type:"ESModule",path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat"],bindings,cf:false,outboundService,ratelimits:{MCP_RATE_LIMITER:{namespace_id:"1234567",simple:{limit:60,period:60}}},durableObjects:{SETUP_STORE:{className:"SetupConfigurationStore",useSQLite:true},EVENT_STORE:{className:"BuildEventStore",useSQLite:true}}}));
try{
 const get=(path,token)=>mf.dispatchFetch(origin+path,{redirect:"manual",headers:token?{authorization:"Bearer "+token}:{}});
 const post=(path,payload,token=admin)=>mf.dispatchFetch(origin+path,{method:"POST",headers:{origin,authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(payload)});
 const first=await get("/");assert.equal(first.status,303);assert.equal(first.headers.get("location"),origin+"/setup");
 assert.equal((await get("/api/v1/projects")).status,503);
 const page=await get("/setup");assert.ok((await page.text()).includes("setup-complete"));
 const payload={circleToken:circle,webToken:web,mcpToken:mcp,projects:rows.map(({uuid,...p})=>p)};
 assert.equal((await post("/setup/complete",payload,"wrong")).status,401);assert.equal(providerCalls,0);
 const save=await post("/setup/complete",payload);assert.equal(save.status,201,await save.clone().text());assert.equal(providerCalls,4);
 assert.equal((await get("/")).status,200);
 const panel=await get("/connect/mcp");assert.equal(panel.status,200);assert.ok((await panel.text()).includes("/mcp/oauth"));
 assert.equal((await get("/api/v1/projects")).status,401);
 const projects=await get("/api/v1/projects",web);assert.equal(projects.status,200);assert.deepEqual((await projects.json()).projects.map(p=>p.id),["project-1","project-2"]);

 const browserHeaders={origin,"x-znect-browser":"1","sec-fetch-site":"same-origin"};
 const session=(method,headers={},mode="web")=>mf.dispatchFetch(origin+"/browser/session?mode="+mode,{method,headers:{...browserHeaders,...headers}});
 const created=await session("POST",{authorization:"Bearer "+web});assert.equal(created.status,201,await created.clone().text());
 const cookieHeader=created.headers.get("set-cookie");assert.ok(cookieHeader.includes("HttpOnly")&&cookieHeader.includes("Secure")&&cookieHeader.includes("SameSite=Strict")&&!cookieHeader.includes(web));
 const browserCookie=cookieHeader.split(";")[0];
 assert.equal((await session("GET",{cookie:browserCookie})).status,200);
 assert.equal((await mf.dispatchFetch(origin+"/browser/api/v1/projects",{headers:{...browserHeaders,cookie:browserCookie}})).status,200);
 assert.equal((await mf.dispatchFetch(origin+"/api/v1/projects",{headers:{cookie:browserCookie}})).status,401);
 assert.equal((await session("GET",{cookie:browserCookie,origin:"https://evil.test"})).status,403);
 assert.equal((await session("GET",{cookie:browserCookie},"mcp")).status,401);
 assert.equal((await session("DELETE",{cookie:browserCookie})).status,204);
 assert.equal((await session("GET",{cookie:browserCookie})).status,401);
 const persistent=await session("POST",{authorization:"Bearer "+web});assert.equal(persistent.status,201);
 const persistentCookie=persistent.headers.get("set-cookie").split(";")[0];
 const mcpSession=await session("POST",{authorization:"Bearer "+mcp},"mcp");assert.equal(mcpSession.status,201);
 const mcpCookie=mcpSession.headers.get("set-cookie").split(";")[0];
 const browserRpc=(path,headers={})=>mf.dispatchFetch(origin+path,{method:"POST",headers:{...browserHeaders,cookie:mcpCookie,"content-type":"application/json",accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/list",...headers},body:JSON.stringify({jsonrpc:"2.0",id:2,method:"tools/list",params:{_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}})});
 assert.equal((await browserRpc("/browser/mcp",{origin:"https://evil.test"})).status,403);
 assert.equal((await browserRpc("/browser/mcp",{"sec-fetch-site":"cross-site"})).status,403);
 assert.equal((await browserRpc("/mcp")).status,401);
 // A real session cookie plus explicit bearer must be rejected; an empty Cookie header is normalized away by the runtime.
 assert.equal((await browserRpc("/browser/mcp",{cookie:mcpCookie,authorization:"Bearer "+mcp})).status,400);
 const directBrowser=await mf.dispatchFetch(origin+"/browser/mcp",{method:"POST",headers:{...browserHeaders,authorization:"Bearer "+mcp,"content-type":"application/json",accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/list"},body:JSON.stringify({jsonrpc:"2.0",id:3,method:"tools/list",params:{_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}})});
 assert.equal(directBrowser.status,200,await directBrowser.clone().text());
 const mcpRead=await browserRpc("/browser/mcp");
 assert.equal(mcpRead.status,200,await mcpRead.clone().text());
 assert.equal((await session("DELETE",{cookie:mcpCookie},"mcp")).status,204);
 const metadata=await get("/.well-known/oauth-protected-resource/mcp/oauth");assert.equal(metadata.status,200);assert.equal((await metadata.json()).resource,resource);
 assert.equal((await get("/mcp/oauth",mcp)).status,401);assert.equal(issuerCalls,0);
 const rpc=(path,token)=>mf.dispatchFetch(origin+path,{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/list"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list",params:{_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}})});
 async function tools(path,token){const res=await rpc(path,token);assert.equal(res.status,200,JSON.stringify({path,status:res.status,retryAfter:res.headers.get("retry-after"),issuerAttempts,issuerCalls,issuerChecks,unexpected}));const raw=await res.text(),line=raw.split(/\r?\n/).find(l=>l.startsWith("data:"));return JSON.parse(line?line.slice(5).trim():raw).result.tools;}
 assert.ok((await tools("/mcp",mcp)).length>0);
 const external=await tools("/mcp/oauth",oauth);assert.ok(external.length>0&&external.every(t=>t.annotations?.readOnlyHint&&t._meta?.securitySchemes?.[0]?.type==="oauth2"));
 active=false;assert.equal((await rpc("/mcp/oauth",oauth)).status,401);assert.equal(issuerCalls,2);assert.equal(issuerAttempts,2);
 issuerRedirect=true;assert.equal((await rpc("/mcp/oauth",oauth)).status,503);assert.equal(issuerAttempts,3);assert.equal(issuerCalls,3);assert.deepEqual(unexpected,[]);
 const current=await post("/setup/manage/read",{});assert.equal(current.status,200);const config=await current.json();
 const rotated="d".repeat(64);const change=await post("/setup/manage/save",{revision:config.revision,projects:config.projects,removeIds:[],webToken:rotated});assert.equal(change.status,200);
 assert.equal((await get("/api/v1/projects",web)).status,401);assert.equal((await get("/api/v1/projects",rotated)).status,200);
 assert.equal((await session("GET",{cookie:persistentCookie})).status,401);
 assert.equal((await post("/setup/manage/save",{revision:config.revision,projects:config.projects,removeIds:[]})).status,409);
 assert.equal((await post("/webhooks/circleci",{})).status,503);
 assert.deepEqual(unexpected,[]);
 console.log(JSON.stringify({generated_combined_bundle:true,browser_session:true,browser_session_revocation:true,projects:2,first_run:true,rest:true,static_mcp:true,oauth_mcp:true,revocation:true,token_rotation:true,stale_update_denial:true,provider_fixture_calls:providerCalls,issuer_fixture_calls:issuerCalls,external_network:false,live_verified:false}));
}finally{await mf.dispose();}
