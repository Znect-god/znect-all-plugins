import {afterEach,describe,expect,it,vi} from "vitest";
import {createHash} from "node:crypto";
import {publicSessionFetch,PublicSessionStore,PublicQuotaStore,PUBLIC_DAILY_QUOTA,PUBLIC_ARTIFACT_LIMITS,type PublicSessionEnv} from "../src/public-sessions";
import publicWorker from "../src/public-worker";
import {markNativeResponse} from "../src/native-service";
import {handleNativeArtifact} from "../src/native-artifact";
import {publicLanding,publicDashboard,PUBLIC_SECURITY_SCRIPT} from "../src/public-ui";
import {Script,runInNewContext} from "node:vm";
import {seal,unseal,sealGithubSession,unsealGithubSession} from "../src/managed-setup";
const host="https://public.example",circleA="fixture-circle-a",circleB="fixture-circle-b";
const input=(name:string,token:string,remember=false)=>({circleToken:token,remember,projects:[{name,repository:"https://github.com/example/"+name,circleProject:"gh/example/"+name}]});
function fixture(){
 const serial=()=>{let tail:Promise<unknown>=Promise.resolve();return <T>(fn:()=>Promise<T>)=>{const next=tail.then(fn);tail=next.catch(()=>{});return next;};};
 const stores=new Map<string,PublicSessionStore>(),values=new Map<string,Map<string,unknown>>();
 const counters=new Map<string,unknown>(),quotaStore=new PublicQuotaStore({storage:{get:async(k:string)=>counters.get(k),put:async(k:string,v:unknown)=>{counters.set(k,v);}},blockConcurrencyWhile:serial()} as any);
 const env={PUBLIC_QUOTA_STORE:{idFromName:(id:string)=>id,get:()=>({fetch:(url:string,init?:RequestInit)=>quotaStore.fetch(new Request(url,init))})},PUBLIC_SESSION_KEY:"a".repeat(64),PUBLIC_ADMISSION_LIMITER:{limit:async()=>({success:true})},PUBLIC_SESSION_STORE:{idFromName:(id:string)=>id,get:(id:string)=>{
  if(!stores.has(id)){
   const map=new Map<string,unknown>();values.set(id,map);
   const storage={get:async(k:string)=>map.get(k),put:async(k:string,v:unknown)=>{map.set(k,v);},delete:async(k:string)=>map.delete(k),deleteAll:async()=>map.clear(),setAlarm:async()=>{},deleteAlarm:async()=>{}};
   stores.set(id,new PublicSessionStore({storage,blockConcurrencyWhile:serial()} as any));
  }
  return {fetch:(url:string,init?:RequestInit)=>stores.get(id)!.fetch(new Request(url,init))};
 }}} as unknown as PublicSessionEnv;
 vi.stubGlobal("fetch",vi.fn(async(raw:string)=>{
  const u=new URL(raw);
  if(u.pathname==="/api/v3/projects")return Response.json({data:[{id:"123e4567-e89b-42d3-a456-426614174001",attributes:{slug:u.searchParams.get("filter[slug]")}}]});
  if(u.pathname==="/api/v3/runs")return Response.json({data:[],page:{next:null}});
  throw Error("unexpected upstream");
 }));
 const dispatch=vi.fn(async(_request:Request,config:any)=>Response.json(JSON.parse(config.ZNECT_PROJECT_REGISTRY).projects.map((p:any)=>p.name)));
 const call=(path:string,method="GET",token?:string,data?:unknown,origin=host)=>publicSessionFetch(new Request(host+path,{method,headers:{Origin:origin,...(token?{Authorization:"Bearer "+token}:{}),...(data?{"content-type":"application/json"}:{})},...(data?{body:JSON.stringify(data)}:{})}),env,dispatch);
 return {call,dispatch,values,stores,env,counters};
}
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
describe("public capability session candidate",()=>{
 it("isolates two users even when registry project IDs overlap, rejects mixed and swapped capabilities",async()=>{
  const f=fixture(),ar=await f.call("/public/session","POST",undefined,input("alpha",circleA)),br=await f.call("/public/session","POST",undefined,input("beta",circleB,true));
  expect(ar.status).toBe(201);expect(br.status).toBe(201);
  const a=await ar.json() as any,b=await br.json() as any;
  expect(a.webToken).not.toBe(a.mcpToken);expect(a.webToken.split(".")[0]).not.toBe(b.webToken.split(".")[0]);
  expect(await (await f.call("/api/v1/projects","GET",a.webToken)).json()).toEqual(["alpha"]);
  expect(await (await f.call("/api/v1/projects","GET",b.webToken)).json()).toEqual(["beta"]);
  expect((await f.call("/api/v1/projects","GET",a.mcpToken)).status).toBe(401);
  expect((await f.call("/mcp","POST",a.webToken)).status).toBe(401);
  expect((await f.call("/api/v1/projects","GET",a.webToken.split(".")[0]+"."+b.webToken.split(".")[1])).status).toBe(401);
  expect(await (await f.call("/mcp","POST",a.mcpToken)).json()).toEqual(["alpha"]);
  const stored=JSON.stringify([...f.values.values()].map(m=>[...m.values()]));
  for(const secret of [circleA,circleB,a.webToken,a.mcpToken,b.webToken,b.mcpToken])expect(stored).not.toContain(secret);
  expect((await f.call("/setup/manage","GET",a.webToken)).status).toBe(404);
  expect((await f.call("/public/session","DELETE",a.mcpToken)).status).toBe(401);
  expect((await f.call("/public/session","DELETE",a.webToken)).status).toBe(204);
  expect((await f.call("/mcp","POST",a.mcpToken)).status).toBe(401);
  expect((await f.call("/api/v1/projects","GET",b.webToken)).status).toBe(200);
 });
 it("rejects foreign origin creation, expired sessions and unverified projects",async()=>{
  const f=fixture();
  expect((await f.call("/public/session","POST",undefined,input("alpha",circleA),"https://foreign.example")).status).toBe(403);
  const r=await f.call("/public/session","POST",undefined,input("alpha",circleA));expect(r.status).toBe(201);const a=await r.json() as any;
  const id=a.webToken.split(".")[0];const stored=f.values.get(id)!.get("session") as any;
  vi.spyOn(Date,"now").mockReturnValue(stored.expires+1);
  expect((await f.call("/api/v1/projects","GET",a.webToken)).status).toBe(401);expect(f.values.get(id)!.size).toBe(0);
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(null,{status:403})));
  expect((await f.call("/public/session","POST",undefined,input("beta",circleB))).status).toBe(422);
  expect(f.values.size).toBe(1);
 });
});

describe("public Worker boundary",()=>{
 it("rejects foreign CircleCI project/connection locally with a typed Web 404 and no provider read",async()=>{
  const f=fixture(),env={...f.env,PUBLIC_READ_LIMITER:{limit:async()=>({success:true})}};
  const request=(path:string,method="GET",token?:string,data?:unknown)=>publicWorker.fetch(new Request(host+path,{method,headers:{Origin:host,...(token?{Authorization:"Bearer "+token}:{}),...(data?{"content-type":"application/json"}:{})},...(data?{body:JSON.stringify(data)}:{})}),env,{} as any);
  const created=await request("/public/session","POST",undefined,input("alpha",circleA));
  expect(created.status).toBe(201);
  const keys=await created.json() as any;
  const catalog=await (await request("/api/v1/projects","GET",keys.webToken)).json() as any;
  const p=catalog.projects[0],c=p.connections[0],id="123e4567-e89b-42d3-a456-426614174001";
  vi.mocked(fetch).mockClear();
  for(const path of ["/api/v1/runs","/api/v1/status","/api/v1/runs/"+id,"/api/v1/diagnostics/"+id,"/api/v1/jobs/"+id]){
   for(const scope of [{project_id:"private-foreign-probe",connection_id:c.id},{project_id:p.id,connection_id:"private-foreign-probe"}]){
    const res=await request(path+"?"+new URLSearchParams(scope),"GET",keys.webToken);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({error:"scope_not_found"});
    expect(res.headers.has("x-znect-upstream-http")).toBe(false);
   }
  }
  const empty=await request("/api/v1/runs?"+new URLSearchParams({project_id:p.id,connection_id:""}),"GET",keys.webToken);
  expect(empty.status).toBe(400);expect(await empty.json()).toEqual({error:"invalid_connection_id"});
  expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  const valid=await request("/api/v1/runs?"+new URLSearchParams({project_id:p.id,connection_id:c.id}),"GET",keys.webToken);
  expect(valid.status).toBe(200);
  expect(vi.mocked(fetch)).toHaveBeenCalled();
  expect((await request("/public/session","DELETE",keys.webToken)).status).toBe(204);
 });
 it("serves separate UI pages and does not expose private routes",async()=>{
  const f=fixture(),env={...f.env,PUBLIC_READ_LIMITER:{limit:async()=>({success:true})}};
  const request=(path:string,method="GET",token?:string,data?:unknown)=>publicWorker.fetch(new Request(host+path,{method,headers:{Origin:host,...(token?{Authorization:"Bearer "+token}:{}),...(data?{"content-type":"application/json"}:{})},...(data?{body:JSON.stringify(data)}:{})}),env,{} as any);
  const a=await (await request("/public/session","POST",undefined,input("alpha",circleA))).json() as any;
  const b=await (await request("/public/session","POST",undefined,input("beta",circleB))).json() as any;
  for(const [keys,own,other] of [[a,"alpha","beta"],[b,"beta","alpha"]] as const){
   const response=await request("/api/v1/projects","GET",keys.webToken);expect(response.status).toBe(200);
   const payload=await response.text();expect(payload).toContain(own);expect(payload).not.toContain(other);expect(payload).not.toContain(circleA);expect(payload).not.toContain(circleB);
  }
  expect((await request("/api/v1/projects")).status).toBe(401);
  for(const path of ["/setup","/setup/manage","/browser/session","/mcp/oauth","/.well-known/oauth-protected-resource","/webhooks/circleci"])expect((await request(path,"GET",a.webToken)).status).toBe(404);
  expect((await request("/public/session","DELETE",a.webToken)).status).toBe(204);
  expect((await request("/api/v1/projects","GET",a.webToken)).status).toBe(401);
  expect((await request("/api/v1/projects","GET",b.webToken)).status).toBe(200);
 });
 it("renders the direct provider selector and its translation on both localized dashboard pages",()=>{
  for(const mode of ["web","mcp"] as const){const html=publicDashboard(mode);expect(html.match(/id="public-provider-token"/g)).toHaveLength(1);expect(html).toContain('data-ui-text="Treat the entered value as a CircleCI token (including 64-character tokens)"');expect(html).toContain('id="public-catalog-status"');expect(html).toContain(mode==="web"?'data-ui-text="Web access token or CircleCI API token"':'data-ui-text="MCP access token or CircleCI API token"');}
 });
 it("keeps script syntax valid, recognizes generated token shape and disables legacy cookie initialization",()=>{
  const pages=[publicLanding(),publicDashboard("web"),publicDashboard("mcp")];
  for(const page of pages)for(const match of page.matchAll(/<script>([\s\S]*?)<\/script>/g))expect(()=>new Script(match[1])).not.toThrow();
  const pattern=pages[0].match(/if\(!([^\n;]+?\.test\(data\.webToken\))/)?.[1];
  expect(pattern).toBeTruthy();
  expect(runInNewContext(pattern!,{data:{webToken:"a".repeat(64)+"."+"b".repeat(64)}})).toBe(true);
  expect(runInNewContext(pattern!,{data:{webToken:"a".repeat(64)}})).toBe(false);
  for(const page of pages.slice(1))expect(page).not.toContain("sessionControl=mountBrowserSession(");
  expect(pages[2]).toContain('var browserRoute=location.protocol==="https:";');
 });
});

describe("global public admission and capability authentication",()=>{
 it("rejects invented locators before session object lookup and separates token purposes",async()=>{
  const f=fixture(),unknown="1".repeat(64)+"."+"2".repeat(64);
  expect((await f.call("/api/v1/projects","GET",unknown)).status).toBe(401);
  expect(f.values.size).toBe(0);
  expect(f.counters.size).toBe(0);
  const a=await (await f.call("/public/session","POST",undefined,input("alpha",circleA))).json() as any;
  const before=f.values.size;
  expect((await f.call("/mcp","POST",a.webToken)).status).toBe(401);
  expect((await f.call("/api/v1/projects","GET","f".repeat(64)+"."+a.webToken.split(".")[1])).status).toBe(401);
  expect(f.values.size).toBe(before);
 });
 it("fails closed at global quota, retains revocation and resets the counter next UTC day",async()=>{
  const f=fixture(),a=await (await f.call("/public/session","POST",undefined,input("alpha",circleA))).json() as any;
  const day=Math.floor(Date.now()/86400000);
  f.counters.set("quota",{day,setup:PUBLIC_DAILY_QUOTA.setup,read:PUBLIC_DAILY_QUOTA.read});
  const read=await f.call("/api/v1/projects","GET",a.webToken);
  expect(read.status).toBe(429);expect(Number(read.headers.get("retry-after"))).toBeGreaterThan(0);
  expect((await f.call("/public/session","POST",undefined,input("beta",circleB))).status).toBe(429);
  expect((await f.call("/public/discover","POST",undefined,{circleToken:circleB})).status).toBe(429);
  expect((await f.call("/public/session","DELETE",a.webToken)).status).toBe(204);
  vi.spyOn(Date,"now").mockReturnValue((day+1)*86400000+1);
  expect((await f.call("/public/session","POST",undefined,input("beta",circleB))).status).toBe(201);
  expect(f.counters.get("quota")).toEqual({day:day+1,setup:1,read:0});
 });
});

it("keeps both public mode links enabled and uses the public web route",()=>{
 for(const page of [publicDashboard("web"),publicDashboard("mcp")]){
  const nav=page.match(/<nav id="mode-navigation"[\s\S]*?<\/nav>/)?.[0];
  expect(nav).toBeTruthy();expect(nav).toContain('href="/connect/web"');expect(nav).toContain('href="/connect/mcp"');
  expect(nav).not.toContain('aria-disabled="true"');
 }
});
it("distinguishes safe public error statuses and clears stale discovery choices",()=>{
 const page=publicLanding();
 expect(page).toContain('error.status===429?"Public request limit reached. Retry later."');
 expect(page).toContain('error.status===401?"The key is invalid, expired or not registered on this server."');
 expect(page).toContain('[get("public-circle"),organization])node.addEventListener("input",invalidateDiscovery)');
 expect(page).toContain('discoveryRevision++;clearResults();');
 expect(page).toContain('id="public-project-append" type="button" disabled');
 expect(page).toContain('circleci_token_invalid:"CircleCI rejected the API token (401)"');
 expect(page).toContain('check.disabled=!p.circleProject');
 expect(page).toContain('if(additions.length>10-rows.children.length+empty.length)');
 expect(page).not.toContain('querySelectorAll("main button")');
});

describe("public provider discovery boundary",()=>{
 it("discovers projects using only the supplied CircleCI token and reports safe errors",async()=>{
  const f=fixture(),org="123e4567-e89b-42d3-a456-426614174000",project="123e4567-e89b-42d3-a456-426614174001";
  const request=vi.fn(async(raw:string,init?:RequestInit)=>{
   const u=new URL(String(raw));expect(u.origin).toBe("https://circleci.com");expect(init?.method).toBe("GET");
   expect(new Headers(init?.headers).get("authorization")).toBe("Bearer "+circleA);
   if(u.pathname==="/api/v3/orgs")return Response.json({data:[{id:org,attributes:{slug:"gh/example",name:"Example"}}],page:{next:null}});
   expect(u.pathname).toBe("/api/v3/projects");expect(u.searchParams.get("filter[org_id]")).toBe(org);expect(u.searchParams.get("filter[name]")).toBe("alpha");
   return Response.json({data:[{id:project,attributes:{slug:"gh/example/alpha",name:"alpha"}}],page:{next:null}});
  });vi.stubGlobal("fetch",request);
  const a=await f.call("/public/discover","POST",undefined,{circleToken:circleA,organization:"https://app.circleci.com/pipelines/github/example"});expect(a.status).toBe(200);
  expect(await a.json()).toMatchObject({organizations:[{id:org}],complete:true});
  const b=await f.call("/public/discover","POST",undefined,{circleToken:circleA,orgId:org,name:"alpha"});expect(b.status).toBe(200);
  expect(await b.json()).toMatchObject({projects:[{id:project,circleProject:"gh/example/alpha",repository:"https://github.com/example/alpha"}],complete:true});
  expect(f.values.size).toBe(0);
  vi.stubGlobal("fetch",vi.fn(async()=>new Response("private rate limit",{status:429,headers:{"retry-after":"42"}})));
  const limited=await f.call("/public/discover","POST",undefined,{circleToken:circleA});expect(limited.status).toBe(429);expect(limited.headers.get("retry-after")).toBe("42");expect(await limited.json()).toEqual({error:"rate_limited",stage:"organizations",upstream_status:429});
  vi.stubGlobal("fetch",vi.fn(async()=>new Response("untrusted "+circleA,{status:401})));
  const denied=await f.call("/public/discover","POST",undefined,{circleToken:circleA});expect(denied.status).toBe(422);
  const body=await denied.text();expect(body).not.toContain(circleA);expect(JSON.parse(body)).toEqual({error:"circleci_token_invalid",stage:"organizations",upstream_status:401});
 });
});

describe("public browser MCP origin boundary",()=>{
 it("validates browser origin and forwards only the authenticated session to MCP",async()=>{
  const f=fixture(),a=await (await f.call("/public/session","POST",undefined,input("alpha",circleA))).json() as any;
  const send=(origin:string,token:string,marker=true)=>publicSessionFetch(new Request(host+"/browser/mcp",{method:"POST",headers:{Origin:origin,Authorization:"Bearer "+token,...(marker?{"X-Znect-Browser":"1"}:{}),"Content-Type":"application/json"},body:'{"jsonrpc":"2.0"}'}),f.env,f.dispatch);
  expect((await send("https://foreign.example",a.mcpToken)).status).toBe(403);
  expect((await send(host,a.mcpToken,false)).status).toBe(403);
  expect((await send(host,a.webToken)).status).toBe(401);
  expect(f.dispatch).not.toHaveBeenCalled();
  expect(await (await send(host,a.mcpToken)).json()).toEqual(["alpha"]);
  const forwarded=f.dispatch.mock.calls[0][0];
  expect(new URL(forwarded.url).pathname).toBe("/mcp");expect(forwarded.headers.has("origin")).toBe(false);expect(forwarded.headers.has("x-znect-browser")).toBe(false);expect(await forwarded.text()).toBe('{"jsonrpc":"2.0"}');
 });
 it("does not charge reads to global quota for deleted capabilities",async()=>{
  const f=fixture(),a=await (await f.call("/public/session","POST",undefined,input("alpha",circleA))).json() as any;
  expect((await f.call("/public/session","DELETE",a.webToken)).status).toBe(204);
  const old=JSON.stringify(f.counters.get("quota"));
  expect((await f.call("/api/v1/projects","GET",a.webToken)).status).toBe(401);
  expect(JSON.stringify(f.counters.get("quota"))).toBe(old);
 });
});

describe("outer access gateway compatibility",()=>{
 it("requires Bridge bearer independently of edge cookies and never forwards gateway identity to the provider",async()=>{
  const f=fixture(),env={...f.env,PUBLIC_READ_LIMITER:{limit:async()=>({success:true})}};
  const gateway={Cookie:"CF_Authorization=fixture-edge-cookie","CF-Access-Jwt-Assertion":"fixture-edge-jwt","CF-Access-Authenticated-User-Email":"fixture@example.invalid"};
  const request=(path:string,method="GET",token?:string,data?:unknown)=>publicWorker.fetch(new Request(host+path,{method,headers:{Origin:host,...gateway,...(token?{Authorization:"Bearer "+token}:{}),...(data?{"content-type":"application/json"}:{})},...(data?{body:JSON.stringify(data)}:{})}),env,{} as any);
  expect((await request("/api/v1/projects")).status).toBe(401);
  const created=await request("/public/session","POST",undefined,input("alpha",circleA));
  expect(created.status).toBe(201);
  const keys=await created.json() as any;
  expect((await request("/api/v1/projects","GET",keys.mcpToken)).status).toBe(401);
  const list=await request("/api/v1/projects","GET",keys.webToken);expect(list.status).toBe(200);
  const text=await list.text();expect(text).toContain("alpha");expect(text).not.toContain("fixture-edge");expect(text).not.toContain("fixture@example.invalid");
  expect((await request("/setup/manage","GET",keys.webToken)).status).toBe(404);
  expect((await request("/public/session","DELETE",keys.webToken)).status).toBe(204);
  expect((await request("/api/v1/projects","GET",keys.webToken)).status).toBe(401);
  for(const [,init] of vi.mocked(fetch).mock.calls){const headers=new Headers(init?.headers);expect(headers.has("cookie")).toBe(false);expect(headers.has("cf-access-jwt-assertion")).toBe(false);}
 });
 it("allows same-origin gateway credentials on all public browser pages without private cookie login",()=>{
  for(const page of [publicLanding(),publicDashboard("web"),publicDashboard("mcp")]){
   expect(page).toContain('credentials:"same-origin"');
   expect(page).not.toContain('sessionControl=mountBrowserSession(');
  }
 });
});

describe("previously created Web/MCP keys",()=>{
 const web="c".repeat(64),mcp="d".repeat(64);
 it("registers existing keys and keeps both automatic capabilities working independently",async()=>{
  const f=fixture(),created=await f.call("/public/session","POST",undefined,{...input("alpha",circleA),manualWebToken:web,manualMcpToken:mcp});
  expect(created.status).toBe(201);
  const a=await created.json() as any;
  const b=await (await f.call("/public/session","POST",undefined,input("beta",circleB))).json() as any;
  for(const key of [web,a.webToken])expect(await (await f.call("/api/v1/projects","GET",key)).json()).toEqual(["alpha"]);
  for(const key of [mcp,a.mcpToken])expect(await (await f.call("/mcp","POST",key)).json()).toEqual(["alpha"]);
  expect((await f.call("/mcp","POST",web)).status).toBe(401);
  expect((await f.call("/api/v1/projects","GET",mcp)).status).toBe(401);
  expect(await (await f.call("/api/v1/projects","GET",b.webToken)).json()).toEqual(["beta"]);
  const stored=JSON.stringify([...f.values.values()].map(m=>[...m.values()]));
  expect(stored).not.toContain(web);expect(stored).not.toContain(mcp);
  expect((await f.call("/public/session","DELETE",web)).status).toBe(204);
  for(const key of [web,a.webToken])expect((await f.call("/api/v1/projects","GET",key)).status).toBe(401);
  for(const key of [mcp,a.mcpToken])expect((await f.call("/mcp","POST",key)).status).toBe(401);
  expect((await f.call("/api/v1/projects","GET",b.webToken)).status).toBe(200);
  expect((await f.call("/public/session","POST",undefined,{...input("alpha",circleA),manualWebToken:web,manualMcpToken:mcp})).status).toBe(201);
 });
 it("does not overwrite registered keys or leave a partial usable session on conflict",async()=>{
  const f=fixture(),a=await (await f.call("/public/session","POST",undefined,{...input("alpha",circleA),manualWebToken:web,manualMcpToken:mcp})).json() as any;
  const other="e".repeat(64);
  expect((await f.call("/public/session","POST",undefined,{...input("beta",circleB),manualWebToken:other,manualMcpToken:mcp})).status).toBe(409);
  expect((await f.call("/api/v1/projects","GET",other)).status).toBe(401);
  expect(await (await f.call("/api/v1/projects","GET",web)).json()).toEqual(["alpha"]);
  expect(await (await f.call("/mcp","POST",mcp)).json()).toEqual(["alpha"]);
  expect((await f.call("/public/session","DELETE",a.webToken)).status).toBe(204);
 });
 it("rejects identical, malformed and server-secret keys; bounds unknown manual lookups",async()=>{
  const f=fixture();
  for(const keys of [{manualWebToken:web,manualMcpToken:web},{manualWebToken:"short"},{manualWebToken:f.env.PUBLIC_SESSION_KEY}])expect((await f.call("/public/session","POST",undefined,{...input("alpha",circleA),...keys})).status).toBe(400);
  const before=f.values.size;
  f.counters.set("quota",{day:Math.floor(Date.now()/86400000),setup:0,read:0,manual:PUBLIC_DAILY_QUOTA.manual});
  expect((await f.call("/api/v1/projects","GET",web)).status).toBe(429);expect(f.values.size).toBe(before);
  const a=await (await f.call("/public/session","POST",undefined,input("alpha",circleA))).json() as any;
  expect((await f.call("/api/v1/projects","GET",a.webToken)).status).toBe(200);
 });
});

describe("independent saved connection login",()=>{
 const web="c".repeat(64),mcp="d".repeat(64);
 const saved=(mode:"web"|"mcp",name:string,token:string,accessToken:string)=>({...input(name,token),remember:undefined,accessToken,retain:true});
 it("works without an API session, survives temporary expiry and revokes each mode independently",async()=>{
  const f=fixture();
  const wr=await f.call("/public/connection/web","POST",undefined,saved("web","alpha",circleA,web));
  const mr=await f.call("/public/connection/mcp","POST",undefined,saved("mcp","beta",circleB,mcp));
  expect(wr.status).toBe(201);expect(mr.status).toBe(201);
  expect(await wr.json()).toEqual({mode:"web",saved:true,retention:"until_deleted"});
  expect(await (await f.call("/api/v1/projects","GET",web)).json()).toEqual(["alpha"]);
  expect(await (await f.call("/mcp","POST",mcp)).json()).toEqual(["beta"]);
  expect((await f.call("/api/v1/projects","GET",mcp)).status).toBe(401);
  expect((await f.call("/mcp","POST",web)).status).toBe(401);
  const a=await (await f.call("/public/session","POST",undefined,input("gamma",circleA))).json() as any;
  const future=Date.now()+8*86400000;vi.spyOn(Date,"now").mockReturnValue(future);
  for(const store of f.stores.values())await store.alarm();
  expect((await f.call("/api/v1/projects","GET",a.webToken)).status).toBe(401);
  expect(await (await f.call("/api/v1/projects","GET",web)).json()).toEqual(["alpha"]);
  expect(await (await f.call("/mcp","POST",mcp)).json()).toEqual(["beta"]);
  expect((await f.call("/public/session","DELETE",web)).status).toBe(401);
  expect((await f.call("/public/connection/mcp","DELETE",web)).status).toBe(401);
  expect((await f.call("/public/connection/web","DELETE",web)).status).toBe(204);
  expect((await f.call("/api/v1/projects","GET",web)).status).toBe(401);
  expect(await (await f.call("/mcp","POST",mcp)).json()).toEqual(["beta"]);
  expect((await f.call("/public/connection/mcp","DELETE",mcp)).status).toBe(204);
 });
 it("requires explicit retention, checks project access, denies overwrites and hides original credentials",async()=>{
  const f=fixture(),data=saved("web","alpha",circleA,web);
  expect((await f.call("/public/connection/web","POST",undefined,{...data,retain:false})).status).toBe(400);
  expect((await f.call("/public/connection/web","POST",undefined,data,"https://foreign.example")).status).toBe(403);
  expect((await f.call("/public/connection/web","POST",undefined,data)).status).toBe(201);
  expect((await f.call("/public/connection/web","POST",undefined,saved("web","beta",circleB,web))).status).toBe(409);
  expect((await f.call("/public/session","POST",undefined,{...input("beta",circleB),manualWebToken:web})).status).toBe(409);
  expect(await (await f.call("/api/v1/projects","GET",web)).json()).toEqual(["alpha"]);
  expect(JSON.stringify([...f.values.values()].map(m=>[...m.values()]))).not.toContain(circleA);
  expect(JSON.stringify([...f.values.values()].map(m=>[...m.values()]))).not.toContain(web);
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(null,{status:403})));
  expect((await f.call("/public/connection/mcp","POST",undefined,saved("mcp","beta",circleB,mcp))).status).toBe(422);
  expect((await f.call("/mcp","POST",mcp)).status).toBe(401);
 });
});

describe("recover saved independent connections from an existing API session",()=>{
 const web="c".repeat(64),mcp="d".repeat(64);
 it("recovers both existing keys without resubmitting CircleCI and keeps them after the session is deleted",async()=>{
  const f=fixture(),created=await f.call("/public/session","POST",undefined,{...input("alpha",circleA),manualWebToken:web,manualMcpToken:mcp});
  expect(created.status).toBe(201);
  const a=await created.json() as any;
  for(const [mode,accessToken] of [["web",web],["mcp",mcp]]){
   const response=await f.call("/public/connection/"+mode,"POST",a.webToken,{accessToken,retain:true});
   expect(response.status).toBe(201);
   expect(await response.json()).toEqual({mode,saved:true,retention:"until_deleted"});
  }
  expect((await f.call("/public/session","DELETE",a.webToken)).status).toBe(204);
  expect((await f.call("/api/v1/projects","GET",a.webToken)).status).toBe(401);
  expect((await f.call("/mcp","POST",a.mcpToken)).status).toBe(401);
  expect(await (await f.call("/api/v1/projects","GET",web)).json()).toEqual(["alpha"]);
  expect(await (await f.call("/mcp","POST",mcp)).json()).toEqual(["alpha"]);
  expect((await f.call("/public/connection/web","DELETE",web)).status).toBe(204);
  expect(await (await f.call("/mcp","POST",mcp)).json()).toEqual(["alpha"]);
 });
 it("rejects foreign, wrong-mode, expired, revoked and unconsented recovery without affecting other owners",async()=>{
  const f=fixture();
  const a=await (await f.call("/public/session","POST",undefined,input("alpha",circleA))).json() as any;
  const b=await (await f.call("/public/session","POST",undefined,{...input("beta",circleB),manualWebToken:web})).json() as any;
  const path="/public/connection/web",payload={accessToken:web,retain:true};
  expect((await f.call(path,"POST",a.webToken,payload,"https://foreign.example")).status).toBe(403);
  expect((await f.call(path,"POST",a.mcpToken,payload)).status).toBe(401);
  expect((await f.call(path,"POST",a.webToken,{...payload,retain:false})).status).toBe(400);
  expect((await f.call(path,"POST",a.webToken,payload)).status).toBe(409);
  expect(await (await f.call("/api/v1/projects","GET",web)).json()).toEqual(["beta"]);
  expect((await f.call("/public/session","DELETE",a.webToken)).status).toBe(204);
  expect((await f.call(path,"POST",a.webToken,{accessToken:mcp,retain:true})).status).toBe(401);
  const stored=f.values.get(b.webToken.split(".")[0])!.get("session") as any;
  vi.spyOn(Date,"now").mockReturnValue(stored.expires+1);
  expect((await f.call(path,"POST",b.webToken,payload)).status).toBe(401);
 });
 it("returns an explicit safe diagnostic for an unregistered 64-character key",async()=>{
  const f=fixture(),response=await f.call("/api/v1/projects","GET",web);
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({error:"bridge_key_not_registered_or_expired"});
 });
});

describe("saved connection confirmation",()=>{
 it("confirms only the independently saved key for its own mode",async()=>{
  const f=fixture(),web="c".repeat(64),mcp="d".repeat(64);
  const a=await (await f.call("/public/session","POST",undefined,{...input("alpha",circleA),manualWebToken:web})).json() as any;
  const path="/public/connection/web/verify";
  expect((await f.call(path,"POST",web)).status).toBe(401);
  expect((await f.call(path,"POST",a.webToken)).status).toBe(401);
  expect((await f.call("/public/connection/web","POST",a.webToken,{accessToken:web,retain:true})).status).toBe(201);
  expect((await f.call("/public/connection/mcp","POST",a.webToken,{accessToken:mcp,retain:true})).status).toBe(201);
  expect(await (await f.call(path,"POST",web)).json()).toEqual({mode:"web",saved:true,retention:"until_deleted",projects:1});
  expect((await f.call(path,"POST",mcp)).status).toBe(401);
  expect((await f.call(path,"POST",web,undefined,"https://foreign.example")).status).toBe(403);
  expect((await f.call("/public/session","DELETE",a.webToken)).status).toBe(204);
  expect((await f.call(path,"POST",web)).status).toBe(200);
  expect((await f.call("/public/connection/web","DELETE",web)).status).toBe(204);
  expect((await f.call(path,"POST",web)).status).toBe(401);
  expect(await (await f.call("/public/connection/mcp/verify","POST",mcp)).json()).toEqual({mode:"mcp",saved:true,retention:"until_deleted",projects:1});
 });
 it("places recovery after temporary session deletion and has separate result fields",()=>{
  const page=publicLanding();
  expect(page.indexOf('id="public-delete"')).toBeLessThan(page.indexOf("Restore independent access using this session"));
  for(const mode of ["web","mcp"])for(const kind of ["save","recover"])expect(page).toContain('id="public-'+kind+'-'+mode+'-status"');
 });
});

describe("existing-key checks",()=>{
 it("checks permanent and temporary registration without API input or modifying the connection",async()=>{
  const f=fixture(),web="c".repeat(64),mcp="d".repeat(64),path="/public/connection/web/check";
  expect((await f.call(path,"POST",web)).status).toBe(401);
  const a=await (await f.call("/public/session","POST",undefined,{...input("alpha",circleA),manualWebToken:web})).json() as any;
  for(const key of [web,a.webToken])expect(await (await f.call(path,"POST",key)).json()).toEqual({mode:"web",registered:true,retention:"temporary",expiresAt:a.expiresAt});
  expect((await f.call(path,"POST",a.mcpToken)).status).toBe(401);
  expect(await (await f.call("/public/connection/mcp/check","POST",a.mcpToken)).json()).toEqual({mode:"mcp",registered:true,retention:"temporary",expiresAt:a.expiresAt});
  expect((await f.call("/public/connection/web","POST",a.webToken,{accessToken:web,retain:true})).status).toBe(201);
  expect((await f.call("/public/connection/mcp","POST",a.webToken,{accessToken:mcp,retain:true})).status).toBe(201);
  expect(await (await f.call(path,"POST",web)).json()).toEqual({mode:"web",registered:true,retention:"until_deleted"});
  expect((await f.call(path,"POST",mcp)).status).toBe(401);
  expect((await f.call(path,"POST",web,undefined,"https://foreign.example")).status).toBe(403);
  expect((await f.call("/public/session","DELETE",a.webToken)).status).toBe(204);
  expect((await f.call(path,"POST",a.webToken)).status).toBe(401);
  expect(await (await f.call(path,"POST",web)).json()).toEqual({mode:"web",registered:true,retention:"until_deleted"});
  expect((await f.call("/public/connection/web","DELETE",web)).status).toBe(204);
  expect((await f.call(path,"POST",web)).status).toBe(401);
 });
 it("keeps key management collapsed initially, containing the creation and checking controls",()=>{
  const page=publicLanding();
  const start=page.indexOf('<details id="public-access-keys" class="public-key-settings">'),end=page.indexOf("</details>",start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(page.slice(start,end)).toMatch(/<summary\b[^>]*>Create and save access tokens<\/summary>/);
  for(const mode of ["web","mcp"])for(const suffix of ["","-generate","-verify","-copy"])expect(page.slice(start,end)).toContain('id="public-save-'+mode+suffix+'"');
  expect(page.indexOf('id="public-create"')).toBeGreaterThan(end);
 });
});

describe("public access navigation placement",()=>{
 it("places Web/MCP access directly after the temporary-session explanation and before key management",()=>{
  const page=publicLanding(),form=page.slice(page.indexOf('id="public-form"'),page.indexOf('id="public-created"'));
  const explanation=form.indexOf("Closing the page does not immediately delete them."),nav=form.indexOf('<nav class="public-mode-links">'),keys=form.indexOf('id="public-access-keys"');
  expect(explanation).toBeGreaterThanOrEqual(0);
  expect(nav).toBeGreaterThan(explanation);
  expect(keys).toBeGreaterThan(nav);
  expect(form.slice(nav,keys)).toMatch(/href="\/connect\/web"[^>]*>Web access<\/a>/);
  expect(form.slice(nav,keys)).toMatch(/href="\/connect\/mcp"[^>]*>MCP access<\/a>/);
  expect(page.slice(0,page.indexOf('id="public-form"'))).not.toContain('<nav class="public-mode-links">');
 });
});


describe("public project verification errors",()=>{
 it("reports the exact project and stage without storing a failed session or exposing provider messages",async()=>{
  const f=fixture();let calls=0;
  vi.stubGlobal("fetch",vi.fn(async(raw:string)=>{const u=new URL(raw);if(u.pathname==="/api/v3/projects")return Response.json({data:[{id:"123e4567-e89b-42d3-a456-426614174001",attributes:{slug:u.searchParams.get("filter[slug]")}}]});if(++calls===1)return Response.json({data:[],page:{next:null}});return new Response(circleA+" private upstream error",{status:403});}));
  const body={...input("alpha",circleA),projects:[...input("alpha",circleA).projects,...input("beta",circleA).projects]};
  const r=await f.call("/public/session","POST",undefined,body);expect(r.status).toBe(422);
  const raw=await r.text();expect(raw).not.toContain(circleA);expect(raw).not.toContain("private upstream error");expect(JSON.parse(raw)).toEqual({error:"circleci_access_denied",project_number:2,stage:"runs",upstream_status:403});expect(f.values.size).toBe(0);
 });
 it.each(["/public/session","/public/connection/web","/public/connection/mcp"])("preserves upstream 429 and Retry-After for %s",async(path)=>{
  const f=fixture(),net=vi.fn(async()=>new Response(circleA,{status:429,headers:{"retry-after":"37"}}));vi.stubGlobal("fetch",net);
  const data=path==="/public/session"?input("alpha",circleA):{circleToken:circleA,projects:input("alpha",circleA).projects,accessToken:"9".repeat(64),retain:true};
  const r=await f.call(path,"POST",undefined,data);expect(r.status).toBe(429);expect(r.headers.get("retry-after")).toBe("37");expect(await r.json()).toEqual({error:"rate_limited",project_number:1,stage:"project",upstream_status:429});expect(net).toHaveBeenCalledTimes(1);expect(f.values.size).toBe(0);
 });
 it("leaves a previously issued session valid when recovery verification is rate limited",async()=>{
  const f=fixture(),issued=await(await f.call("/public/session","POST",undefined,input("alpha",circleA))).json() as any;
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(null,{status:429,headers:{"retry-after":"12"}})));
  const r=await f.call("/public/connection/web","POST",issued.webToken,{accessToken:"8".repeat(64),retain:true});expect(r.status).toBe(429);expect(r.headers.get("retry-after")).toBe("12");
  expect((await f.call("/api/v1/projects","GET",issued.webToken)).status).toBe(200);
  expect((await f.call("/api/v1/projects","GET","8".repeat(64))).status).toBe(401);
 });
});


describe("manual key uniqueness and quota-independent revocation",()=>{
 const token="6".repeat(64),payload={...input("alpha",circleA),remember:undefined,accessToken:token,retain:true};
 it("rejects cross-mode duplicate saved and temporary registrations, even concurrent attempts",async()=>{
  const f=fixture();
  const responses=await Promise.all([f.call("/public/connection/web","POST",undefined,payload),f.call("/public/connection/mcp","POST",undefined,payload)]);
  expect(responses.map(r=>r.status).sort()).toEqual([201,409]);
  const mode=responses[0].status===201?"web":"mcp",other=mode==="web"?"mcp":"web";
  expect((await f.call("/public/session","POST",undefined,{...input("beta",circleB),[other==="web"?"manualWebToken":"manualMcpToken"]:token})).status).toBe(409);
  expect((await f.call("/public/connection/"+other,"DELETE",token)).status).toBe(401);
  expect((await f.call("/public/connection/"+mode,"DELETE",token)).status).toBe(204);
 });
 it("does not promote a temporary Web alias into MCP using the same key",async()=>{
  const f=fixture(),session=await (await f.call("/public/session","POST",undefined,{...input("alpha",circleA),manualWebToken:token})).json() as any;
  expect((await f.call("/public/connection/mcp","POST",session.webToken,{accessToken:token,retain:true})).status).toBe(409);
  expect((await f.call("/mcp","POST",token)).status).toBe(401);
  expect((await f.call("/public/connection/web","POST",session.webToken,{accessToken:token,retain:true})).status).toBe(201);
 });
 it("allows saved deletion and temporary manual revocation at exhausted daily quotas",async()=>{
  const f=fixture(),temporary="7".repeat(64);
  expect((await f.call("/public/connection/web","POST",undefined,payload)).status).toBe(201);
  expect((await f.call("/public/session","POST",undefined,{...input("beta",circleB),manualWebToken:temporary})).status).toBe(201);
  const exhausted={day:Math.floor(Date.now()/86400000),setup:PUBLIC_DAILY_QUOTA.setup,read:PUBLIC_DAILY_QUOTA.read,manual:PUBLIC_DAILY_QUOTA.manual};
  f.counters.set("quota",exhausted);
  vi.spyOn(f.env.PUBLIC_ADMISSION_LIMITER,"limit").mockImplementation(async({key})=>({success:key===await (async()=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("revoke:unknown"))),x=>x.toString(16).padStart(2,"0")).join(""))()}));
  expect((await f.call("/public/connection/web","DELETE",token)).status).toBe(204);
  expect((await f.call("/public/session","DELETE",temporary)).status).toBe(204);
  expect(f.counters.get("quota")).toEqual(exhausted);
 });
 it("preserves existing legacy saved connections and blocks new opposite-mode registration",async()=>{
  const f=fixture();expect((await f.call("/public/connection/web","POST",undefined,payload)).status).toBe(201);
  const shared=[...f.values.entries()].find(([id,m])=>id.startsWith("manual:shared:")&&m.has("connection"))!;
  const enc=new TextEncoder(),key=await crypto.subtle.importKey("raw",enc.encode(f.env.PUBLIC_SESSION_KEY),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const legacy="manual:web:"+Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode("znect-public-manual-v1:web:"+token))),x=>x.toString(16).padStart(2,"0")).join("");
  const record=shared[1].get("connection") as any,config=await unseal(record.envelope,f.env.PUBLIC_SESSION_KEY+":"+shared[0]) as any;
  config.PUBLIC_MANUAL_WEB_ALIAS=legacy;
  f.env.PUBLIC_SESSION_STORE.get(f.env.PUBLIC_SESSION_STORE.idFromName(legacy));f.values.get(legacy)!.set("connection",{envelope:await seal(config,f.env.PUBLIC_SESSION_KEY+":"+legacy)});shared[1].clear();
  expect(await (await f.call("/api/v1/projects","GET",token)).json()).toEqual(["alpha"]);
  expect((await f.call("/public/connection/mcp","POST",undefined,payload)).status).toBe(409);
  expect((await f.call("/public/connection/web","DELETE",token)).status).toBe(204);
 });
});


describe("legacy migration and conditional revocation",()=>{
 const token="6".repeat(64),payload={...input("alpha",circleA),remember:undefined,accessToken:token,retain:true};
 it("does not allow a delayed deletion to remove a newly registered opposite-mode connection",async()=>{
  const f=fixture();expect((await f.call("/public/connection/web","POST",undefined,payload)).status).toBe(201);
  const [alias,values]=[...f.values.entries()].find(([id,m])=>id.startsWith("manual:shared:")&&m.has("connection"))!;
  const previousIv=(values.get("connection") as any).envelope.iv;
  expect((await f.call("/public/connection/web","DELETE",token)).status).toBe(204);
  expect((await f.call("/public/connection/mcp","POST",undefined,payload)).status).toBe(201);
  const store=f.stores.get(alias)!;
  const delayed=await store.fetch(new Request("https://public-session/connection",{method:"DELETE",body:JSON.stringify({expectedIv:previousIv})}));
  expect(delayed.status).toBe(409);expect(await (await f.call("/mcp","POST",token)).json()).toEqual(["alpha"]);
  expect((await f.call("/public/connection/mcp","DELETE",token)).status).toBe(204);
 });
 it("keeps a legacy temporary key readable but saves only under a new shared key",async()=>{
  const f=fixture(),session=await (await f.call("/public/session","POST",undefined,{...input("alpha",circleA),manualWebToken:token})).json() as any;
  const id=session.webToken.split(".")[0],stored=f.values.get(id)!.get("session") as any;
  const config=await unseal(stored.envelope,f.env.PUBLIC_SESSION_KEY+":"+id) as any;
  const shared=config.PUBLIC_MANUAL_WEB_ALIAS,enc=new TextEncoder(),key=await crypto.subtle.importKey("raw",enc.encode(f.env.PUBLIC_SESSION_KEY),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const legacy="manual:web:"+Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode("znect-public-manual-v1:web:"+token))),x=>x.toString(16).padStart(2,"0")).join("");
  f.env.PUBLIC_SESSION_STORE.get(f.env.PUBLIC_SESSION_STORE.idFromName(legacy));f.values.get(legacy)!.set("alias",{id,expires:stored.expires});f.values.get(shared)!.clear();
  config.PUBLIC_MANUAL_WEB_ALIAS=legacy;stored.envelope=await seal(config,f.env.PUBLIC_SESSION_KEY+":"+id);
  expect(await (await f.call("/api/v1/projects","GET",token)).json()).toEqual(["alpha"]);
  expect((await f.call("/public/connection/web","POST",session.webToken,{accessToken:token,retain:true})).status).toBe(409);
  expect((await f.call("/public/connection/mcp","POST",session.webToken,{accessToken:token,retain:true})).status).toBe(409);
  const newKey="7".repeat(64);
  expect((await f.call("/public/connection/web","POST",session.webToken,{accessToken:newKey,retain:true})).status).toBe(201);
  expect((await f.call("/public/session","DELETE",token)).status).toBe(204);
  expect(await (await f.call("/api/v1/projects","GET",newKey)).json()).toEqual(["alpha"]);
 });
});


describe("public dashboard credential selection stays independent of temporary session cache",()=>{
 function harness(mode:"web"|"mcp"){
  const pair=(prefix:string)=>({webToken:prefix.repeat(64)+"."+"b".repeat(64),mcpToken:prefix.repeat(64)+"."+"c".repeat(64),expiresAt:new Date(Date.now()+3600000).toISOString()});
  let cached:ReturnType<typeof pair>|null=pair("a");
  const original=cached,clear=vi.fn(()=>{cached=null;});
  const input={value:""},choice={checked:true},status={textContent:""},listeners=new Map<string,(()=>void)[]>();
  const button=(name:string)=>({addEventListener:(_event:string,fn:()=>void)=>{listeners.set(name,[...(listeners.get(name)||[]),fn]);},click:vi.fn(()=>{for(const fn of listeners.get(name)||[])fn();})});
  const connect=button("connect"),disconnect=button("disconnect");
  let pageShow:((e:{persisted:boolean})=>void)|undefined,tick:(()=>void)|undefined;
  const elements:Record<string,unknown>={[mode==="web"?"token":"mcp-token"]:input,[mode==="web"?"connect":"mcp-connect"]:connect,[mode==="web"?"disconnect":"mcp-disconnect"]:disconnect,"public-tab-status":status,"public-provider-token":choice};
  const source=[...publicDashboard(mode).matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes("function restore()")&&s.includes("znectPublicTab")&&s.includes("public-tab-status"));
  expect(source).toBeTruthy();
  runInNewContext(source!,{document:{getElementById:(id:string)=>elements[id],documentElement:{lang:"en"}},location:{pathname:"/connect/"+mode},window:{znectPublicTab:{read:()=>cached,clear},addEventListener:(event:string,fn:(e:{persisted:boolean})=>void)=>{if(event==="pageshow")pageShow=fn;}},Date,setInterval:(fn:()=>void)=>{tick=fn;}});
  return {input,choice,status,connect,disconnect,clear,original,read:()=>cached,expire:()=>{cached=null;},replace:()=>{cached=pair("d");return cached;},pageShow:()=>pageShow!({persisted:true}),tick:()=>tick!()};
 }
 it.each(["web","mcp"] as const)("preserves saved and direct %s choices, and never clears the independent temporary cache",mode=>{
  const h=harness(mode),paired=mode==="web"?h.original.webToken:h.original.mcpToken;
  expect(h.input.value).toBe(paired);expect(h.choice.checked).toBe(false);expect(h.connect.click).toHaveBeenCalledTimes(1);
  const saved="e".repeat(64);h.input.value=saved;h.connect.click();
  h.pageShow();expect(h.input.value).toBe(saved);expect(h.connect.click).toHaveBeenCalledTimes(2);
  h.disconnect.click();expect(h.clear).not.toHaveBeenCalled();expect(h.read()).toEqual(h.original);
  h.choice.checked=true;h.input.value="fixture-direct-alpha";h.connect.click();
  h.pageShow();expect(h.input.value).toBe("fixture-direct-alpha");expect(h.choice.checked).toBe(true);
  h.disconnect.click();expect(h.clear).not.toHaveBeenCalled();expect(h.read()).toEqual(h.original);
  h.input.value=saved;h.choice.checked=false;h.connect.click();h.expire();h.tick();
  expect(h.disconnect.click).toHaveBeenCalledTimes(2);expect(h.clear).not.toHaveBeenCalled();
 });
 it.each(["web","mcp"] as const)("clears only the selected paired %s generation and preserves a replacement",mode=>{
  const h=harness(mode);const replacement=h.replace();h.tick();
  expect(h.disconnect.click).toHaveBeenCalledTimes(1);expect(h.clear).not.toHaveBeenCalled();expect(h.read()).toEqual(replacement);
  h.input.value=mode==="web"?replacement.webToken:replacement.mcpToken;h.choice.checked=false;h.connect.click();
  h.disconnect.click();expect(h.clear).toHaveBeenCalledTimes(1);expect(h.read()).toBeNull();
 });
});

describe("direct CircleCI provider access without registration",()=>{
 const org="123e4567-e89b-42d3-a456-426614174010",owner="123e4567-e89b-42d3-a456-426614174011",alpha="123e4567-e89b-42d3-a456-426614174012",beta="123e4567-e89b-42d3-a456-426614174013";
 function provider(){
  return vi.fn(async(raw:string,init:RequestInit)=>{
   const u=new URL(raw),h=new Headers(init.headers),token=h.get("Circle-Token")||h.get("authorization")?.replace(/^Bearer /,"");
   expect(u.origin).toBe("https://circleci.com");expect(init.method).toBe("GET");expect(init.redirect).toBe("manual");
   if(token!=="fixture-direct-alpha"&&token!=="fixture-direct-beta")return new Response("sensitive provider error",{status:401});
   const isA=token==="fixture-direct-alpha",name=isA?"alpha":"beta";
   if(u.pathname==="/api/v2/me")throw Error("Direct authorization must not depend on v2 identity");
   if(u.pathname==="/api/v3/orgs")return Response.json({data:[{id:org,attributes:{slug:"gh/example",name:"example"}}],page:{next:null}});
   if(u.pathname==="/api/v3/projects"&&u.searchParams.get("filter[org_id]")===org)return Response.json({data:[{id:isA?alpha:beta,attributes:{slug:"gh/example/"+name,name}}],page:{next:null}});
   throw Error("unexpected provider path");
  });
 }
 it.each(["web","mcp"] as const)("keeps saved Web and MCP, direct API access and temporary sessions independent when deleting %s first",async(first)=>{
  const f=fixture(),pat="fixture-direct-alpha",web="c".repeat(64),mcp="d".repeat(64);
  const credentials={circleToken:pat,projects:input("alpha",pat).projects};
  expect((await f.call("/public/connection/web","POST",undefined,{...credentials,accessToken:web,retain:true})).status).toBe(201);
  expect((await f.call("/public/connection/mcp","POST",undefined,{...credentials,accessToken:mcp,retain:true})).status).toBe(201);
  const temp=await f.call("/public/session","POST",undefined,input("alpha",pat));
  expect(temp.status).toBe(201);const paired=await temp.json() as any;
  const upstream=provider();vi.stubGlobal("fetch",upstream);
  const route=(mode:"web"|"mcp")=>mode==="web"?"/api/v1/projects":"/mcp";
  const method=(mode:"web"|"mcp")=>mode==="web"?"GET":"POST";
  const read=(mode:"web"|"mcp",token:string)=>f.call(route(mode),method(mode),token);
  const keys={web,mcp},other=first==="web"?"mcp":"web";
  const records=()=>JSON.stringify([...f.values.entries()].map(([id,map])=>[id,[...map.entries()]]));
  const assertBothDirect=async()=>{
   const before=records();
   for(const mode of ["web","mcp"] as const)expect(await (await read(mode,"circleci-"+mode+":"+pat)).json()).toEqual(["alpha"]);
   expect(records()).toBe(before);
  };
  // Independently saved credentials work before any direct provider login.
  for(const mode of ["web","mcp"] as const)expect(await (await read(mode,keys[mode])).json()).toEqual(["alpha"]);
  expect(upstream).not.toHaveBeenCalled();await assertBothDirect();
  expect((await read("web",mcp)).status).toBe(401);expect((await read("mcp",web)).status).toBe(401);
  expect((await f.call("/public/session","DELETE","circleci-web:"+pat)).status).toBe(401);
  expect((await f.call("/public/connection/"+first,"DELETE","circleci-"+first+":"+pat)).status).toBe(401);
  expect((await f.call("/public/session","DELETE",paired.webToken)).status).toBe(204);
  expect((await read("web",paired.webToken)).status).toBe(401);expect((await read("mcp",paired.mcpToken)).status).toBe(401);
  for(const mode of ["web","mcp"] as const)expect(await (await read(mode,keys[mode])).json()).toEqual(["alpha"]);
  await assertBothDirect();
  expect((await f.call("/public/connection/"+first,"DELETE",keys[first])).status).toBe(204);
  expect((await read(first,keys[first])).status).toBe(401);
  expect(await (await read(other,keys[other])).json()).toEqual(["alpha"]);
  await assertBothDirect();
  expect((await f.call("/public/connection/"+other,"DELETE",keys[other])).status).toBe(204);
  expect((await read(other,keys[other])).status).toBe(401);await assertBothDirect();
  // A new direct request must revalidate the provider credential, not inherit saved auth.
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(null,{status:401})));
  for(const mode of ["web","mcp"] as const)expect((await read(mode,"circleci-"+mode+":"+pat)).status).toBe(401);
 });
 it("accepts independent provider tokens in both modes, revalidates every time, and stores no credentials or aliases",async()=>{
  const f=fixture(),upstream=provider();vi.stubGlobal("fetch",upstream);
  expect(await (await f.call("/api/v1/projects","GET","circleci-web:fixture-direct-alpha")).json()).toEqual(["alpha"]);
  expect(await (await f.call("/mcp","POST","circleci-mcp:fixture-direct-beta")).json()).toEqual(["beta"]);
  expect(f.values.size).toBe(0);
  expect(f.dispatch.mock.calls[0][1].CIRCLECI_TOKEN).toBe("fixture-direct-alpha");
  expect(f.dispatch.mock.calls[1][1].CIRCLECI_TOKEN).toBe("fixture-direct-beta");
  const config=f.dispatch.mock.calls[0][1];
  expect(config.WEB_ACCESS_TOKEN).not.toContain("fixture-direct-alpha");
  expect(config.WEB_ACCESS_TOKEN).not.toBe(config.MCP_ACCESS_TOKEN);
  const dispatched=f.dispatch.mock.calls[0][0];expect(dispatched.headers.get("authorization")).toBe("Bearer "+config.WEB_ACCESS_TOKEN);
  expect(upstream.mock.calls.filter(([url])=>new URL(url).pathname==="/api/v3/orgs")).toHaveLength(2); // one authenticated org catalog per request, not per project
  const count=upstream.mock.calls.length;
  expect((await f.call("/mcp","POST","circleci-web:fixture-direct-alpha")).status).toBe(401);
  expect((await f.call("/api/v1/projects","GET","circleci-mcp:fixture-direct-beta")).status).toBe(401);
  expect((await f.call("/public/session","DELETE","circleci-web:fixture-direct-alpha")).status).toBe(401);
  expect((await f.call("/webhooks/circleci","POST","circleci-web:fixture-direct-alpha")).status).toBe(404);
  expect((await f.call("/api/v1/runs","POST","circleci-web:fixture-direct-alpha")).status).toBe(404);
  expect((await f.call("/api/v1/projects","GET","circleci-web:github_pat_not_a_circle_token")).status).toBe(401);
  expect((await f.call("/api/v1/projects","GET","circleci-web:"+"a".repeat(64))).status).toBe(401);
  expect(upstream.mock.calls.length).toBe(count);
  const bad=await f.call("/api/v1/projects","GET","circleci-web:expired-provider-token");
  expect(bad.status).toBe(401);expect(await bad.json()).toEqual({error:"circleci_token_invalid",stage:"organizations"});
  expect(f.values.size).toBe(0);
 });
 it("does not fall back from unregistered Bridge keys to provider authentication",async()=>{
  const f=fixture(),upstream=provider();vi.stubGlobal("fetch",upstream);
  expect((await f.call("/api/v1/projects","GET","b".repeat(64))).status).toBe(401);
  expect(upstream).not.toHaveBeenCalled();expect(f.dispatch).not.toHaveBeenCalled();
 });
 it("routes direct Web through the real public Worker and does not expose another account's projects",async()=>{
  const f=fixture();vi.stubGlobal("fetch",provider());
  const env={...f.env,PUBLIC_READ_LIMITER:{limit:async()=>({success:true})}};
  const request=(token:string,path="/api/v1/projects")=>publicWorker.fetch(new Request(host+path,{headers:{Authorization:"Bearer "+token}}),env,{} as any);
  const res=await request("circleci-web:fixture-direct-alpha");expect(res.status).toBe(200);
  const data=await res.json() as any;expect(data).toMatchObject({authentication:"circleci_direct",catalog_complete:true,projects:[{id:"cc-"+alpha,name:"alpha"}]});
  expect(JSON.stringify(data)).not.toContain("fixture-direct-alpha");
  const other=await request("circleci-web:fixture-direct-beta");expect((await other.json() as any).projects).toMatchObject([{id:"cc-"+beta,name:"beta"}]);
  const denied=await request("circleci-web:fixture-direct-alpha","/api/v1/status?project_id=cc-"+beta+"&connection_id=circleci");expect(denied.status).not.toBe(200);
  expect(f.values.size).toBe(0);
 });
 it("executes real MCP tool dispatch for direct credentials, including the browser route",async()=>{
  const f=fixture();vi.stubGlobal("fetch",provider());
  const env={...f.env,PUBLIC_READ_LIMITER:{limit:async()=>({success:true})}};
  const request=(token:string,path:string,origin=host)=>publicWorker.fetch(new Request(host+path,{method:"POST",headers:{...(path==="/browser/mcp"?{Origin:origin,"X-Znect-Browser":"1"}:{}),Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":"list_projects"},body:JSON.stringify({jsonrpc:"2.0",id:9,method:"tools/call",params:{name:"list_projects",arguments:{},_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}})}),env,{} as any);
  for(const [path,key,id,name] of [["/browser/mcp","fixture-direct-alpha",alpha,"alpha"],["/mcp","fixture-direct-beta",beta,"beta"]]){
   const response=await request("circleci-mcp:"+key,path);expect(response.status).toBe(200);
   const payload=await response.text();expect(payload).not.toContain(key);
   const message=payload.startsWith("{")?JSON.parse(payload):JSON.parse(payload.split("\n").find(x=>x.startsWith("data: "))!.slice(6));
   expect(message.error).toBeUndefined();expect(message.result.isError).not.toBe(true);
   expect(JSON.parse(message.result.content[0].text)).toMatchObject({authentication:"circleci_direct",catalog_complete:true,projects:[{id:"cc-"+id,name}]});
  }
  expect((await request("circleci-mcp:fixture-direct-alpha","/browser/mcp","https://foreign.example")).status).toBe(403);
  expect(f.values.size).toBe(0);
 });
 it("reports the rejected catalog stage without treating Bridge keys as CircleCI tokens",async()=>{
  const f=fixture();
  for(const [status,code] of [[403,"circleci_access_denied"],[429,"circleci_rate_limited"],[302,"circleci_catalog_unavailable"]] as const){
   vi.stubGlobal("fetch",vi.fn(async()=>new Response("private response",{status,headers:{"retry-after":"42"}})));
   const response=await f.call("/api/v1/projects","GET","circleci-web:fixture-direct-alpha");
   expect(response.status).toBe(status===302?503:status);expect(await response.json()).toEqual({error:code,stage:"organizations"});
   if(status===429)expect(response.headers.get("retry-after")).toBe("42");
  }
  vi.stubGlobal("fetch",vi.fn(async(raw:string)=>{
   const u=new URL(raw);
   if(u.pathname==="/api/v3/orgs")return Response.json({data:[{id:org,attributes:{slug:"gh/example",name:"example"}}],page:{next:null}});
   if(u.pathname==="/api/v3/projects")return new Response("private response",{status:401});
   throw Error("unexpected provider path");
  }));
  const denied=await f.call("/mcp","POST","circleci-mcp:fixture-direct-alpha");
  expect(denied.status).toBe(401);expect(await denied.json()).toEqual({error:"circleci_token_invalid",stage:"projects"});
  expect(f.dispatch).not.toHaveBeenCalled();expect(f.values.size).toBe(0);

 });
});


describe("public setup and two-mode navigation",()=>{
 it("keeps API setup on the main page and only Web and MCP in dashboard navigation",()=>{
  for(const mode of ["web","mcp"] as const){
   const page=publicDashboard(mode);
   const nav=page.match(/<nav id="mode-navigation"[^>]*>[\s\S]*?<\/nav>/)?.[0];
   expect(nav).toBeTruthy();
   expect(nav).toContain('href="/connect/web"');expect(nav).toContain('href="/connect/mcp"');
   expect(nav?.match(/class="mode-tab"/g)).toHaveLength(2);
   expect(nav).not.toContain('href="/"');
   expect(page).toContain('class="public-provider-choice"');
   expect(page).toContain('class="public-api-link" href="/#public-access-keys"');
  }
  const landing=publicLanding();
  expect(landing).not.toContain('public-api-navigation');
  expect(landing).toContain('id="public-circle"');
  expect(landing).toContain('id="public-create"');
  expect(landing).toContain('{circleToken:get("public-circle").value.trim(),projects,remember:get("public-long").checked}');
  expect(landing).toContain('href="/connect/web"');
  expect(landing).toContain('href="/connect/mcp"');
 });
});

 describe("original bridge delegation",()=>{
 it("delegates unknown legacy keys only to the original service, preserving mode and existing isolation",async()=>{
  const f=fixture(),web="7".repeat(64),mcp="8".repeat(64);
  const legacy=vi.fn(async(req:Request)=>{
   const u=new URL(req.url);expect(u.origin).toBe("https://legacy-bridge.internal");expect(req.headers.has("cookie")).toBe(false);expect(req.headers.has("origin")).toBe(false);
   const expected=u.pathname==="/mcp"?mcp:web;
   if(req.headers.get("authorization")!=="Bearer "+expected)return new Response("denied",{status:401});
   if(req.method==="POST")expect(await req.json()).toEqual({jsonrpc:"2.0"});
   return Response.json({authenticated:true},{headers:{"set-cookie":"private=secret"}});
  });
  f.env.LEGACY_BRIDGE={readNativeV2:async request=>markNativeResponse(await legacy(request))};
  const ok=await f.call("/api/v1/projects","GET",web);expect(ok.status).toBe(200);expect(ok.headers.has("set-cookie")).toBe(false);
  expect((await f.call("/mcp","POST",mcp,{jsonrpc:"2.0"})).status).toBe(200);
  expect((await f.call("/api/v1/projects","GET",mcp)).status).toBe(401);
  expect((await f.call("/mcp","POST",web,{jsonrpc:"2.0"})).status).toBe(401);
  const before=legacy.mock.calls.length;
  expect((await f.call("/public/connection/web/check","POST",web)).status).toBe(401);
  expect((await f.call("/api/v1/setup","GET",web)).status).toBe(401);
  expect(legacy.mock.calls).toHaveLength(before);
  expect(f.dispatch).not.toHaveBeenCalled();
 });
});

 describe("classic project catalog recovery",()=>{
 it("recovers an empty v3 organization catalog from followed projects without crossing organization boundaries",async()=>{
  const f=fixture(),org="123e4567-e89b-42d3-a456-426614174030",project="123e4567-e89b-42d3-a456-426614174031",foreign="123e4567-e89b-42d3-a456-426614174032";
  const fetcher=vi.fn(async(raw:string,init:RequestInit)=>{const u=new URL(raw);expect(u.origin).toBe("https://circleci.com");expect(init.method).toBe("GET");
   if(u.pathname==="/api/v3/orgs")return Response.json({data:[{id:org,attributes:{name:"Example",slug:"gh/Example"}}],page:{next:null}});
   if(u.pathname==="/api/v3/projects")return Response.json({data:[],page:{next:null}});
   expect(new Headers(init.headers).get("Circle-Token")).toBe(circleA);
   if(u.pathname==="/api/v1.1/projects")return Response.json([{vcs_type:"github",username:"Example",reponame:"alpha"},{vcs_type:"github",username:"Example",reponame:"wrong"},{vcs_type:"github",username:"Other",reponame:"hidden"}]);
   if(u.pathname==="/api/v2/project/gh/Example/alpha")return Response.json({id:project,slug:"gh/Example/alpha",name:"alpha",organization_id:org});
   if(u.pathname==="/api/v2/project/gh/Example/wrong")return Response.json({id:foreign,slug:"gh/Example/wrong",organization_id:foreign});
   throw Error("Unexpected request");
  });vi.stubGlobal("fetch",fetcher);
  const result=await f.call("/public/discover","POST",undefined,{circleToken:circleA,orgId:org});expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({projects:[{id:project,name:"alpha",circleProject:"gh/Example/alpha",repository:"https://github.com/Example/alpha"}],complete:false});
  expect(fetcher).toHaveBeenCalledTimes(5);expect(f.values.size).toBe(0);
 });
 it("shows discovery status next to project search",()=>{const p=publicLanding();expect(p.indexOf('id="public-discovery-status"')).toBeGreaterThan(p.indexOf('id="public-project-find"'));expect(p.indexOf('id="public-discovery-status"')).toBeLessThan(p.indexOf('id="public-results"'));});
});

 describe("catalog guidance",()=>{
 it("distinguishes empty and filtered catalogs from rejected credentials and explains exact manual slugs",()=>{const html=publicLanding();for(const message of ["CircleCI returned no projects for this organization. The token was accepted, but project access is not confirmed. Open CircleCI from its home page and copy the exact project slug from Project Settings.","No projects were returned within the catalog search limits. Clear the name filter or enter the exact project slug from CircleCI Project Settings.","No projects match this name or are visible to the token. Clear the name filter and search again.","CircleCI returned no organizations visible to this token. Check the organization on the CircleCI home page.","For manual entry, copy the exact CircleCI project slug from Project Settings. GitHub OAuth uses gh/owner/repository; GitHub App uses an opaque circleci/organization/project slug. Do not construct opaque identifiers from repository names."])expect(html).toContain(message);expect(html).toContain("https://app.circleci.com/");});
});


it("renders one collapsed localized author support disclosure on every public page",()=>{
 for(const page of [publicLanding(),publicDashboard("web"),publicDashboard("mcp")]){
  expect(page.match(/id="public-author-support"/g)).toHaveLength(1);
  expect(page).toContain('<footer id="public-author-support"><details><summary>');
  expect(page).toContain('data-ui-text="Support the author"');
  expect(page).toContain('href="https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge"');
  expect(page).not.toContain('https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-dev/plugins/znect-ci-bridge');
  expect(page).toContain('href="https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/LICENSE.md"');
  expect(page).toContain('href="https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge-2.0/plugins/znect-ci-bridge/THIRD_PARTY_NOTICES.md"');
  expect(page).toContain('href="https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md"');
  expect(page).toContain('data-ui-text="Third-party notices"');
  expect(page).toContain('--author-accent:#500e20');
  expect(page).toContain('--author-accent:#e7c77f');
  expect(page).toContain('href="https://finance.ozon.ru/apps/sbp/ozonbankpay/01a2196f-a34c-7551-bd02-a4ca200d0e0b"');
  expect(page).toContain('src="data:image/png;base64,iVBORw0KGgo');
  expect(page.indexOf('id="public-author-support"')).toBeLessThan(page.lastIndexOf("</main>"));
  expect(page.indexOf('</footer>',page.indexOf('id="public-author-support"'))).toBeGreaterThan(page.indexOf('id="public-author-support"'));
 }
});


describe("public legacy outage boundary",()=>{
 it("distinguishes typed upstream failure from unknown bridge failure, then reuses the same key",async()=>{
  const f=fixture(),key="7".repeat(64),legacy=vi.fn()
   .mockResolvedValueOnce(new Response("private upstream body",{status:502,headers:{"content-type":"application/json","x-znect-upstream-http":"500","set-cookie":"private=secret"}}))
   .mockResolvedValueOnce(new Response("unclassified private error",{status:502,headers:{"content-type":"application/json","x-znect-upstream-http":"401"}}))
   .mockResolvedValueOnce(Response.json({runs:[]}));
  f.env.LEGACY_BRIDGE={readNativeV2:async request=>markNativeResponse(await legacy(request))};const path="/api/v1/runs?project_id=znect-build&connection_id=circleci-main&limit=1";
  const upstream=await f.call(path,"GET",key);expect(upstream.status).toBe(503);expect(await upstream.json()).toEqual({error:"circleci_upstream_error",provider_error:"circleci_upstream_error",upstream_http:500,retryable:true});expect(upstream.headers.has("set-cookie")).toBe(false);
  const unknown=await f.call(path,"GET",key);expect(unknown.status).toBe(503);expect(await unknown.json()).toEqual({error:"legacy_bridge_unavailable"});
  const recovered=await f.call(path,"GET",key);expect(recovered.status).toBe(200);expect(await recovered.json()).toEqual({runs:[]});expect(legacy).toHaveBeenCalledTimes(3);expect(f.dispatch).not.toHaveBeenCalled();
 });
 it("includes fixed outage guidance in both generated public dashboard modes",()=>{
  for(const mode of ["web","mcp"] as const){const html=publicDashboard(mode);expect(html).toContain("CircleCI API unavailable. Retry without changing your keys.");expect(html).toContain("Bridge or provider temporarily unavailable. Retry without changing your keys.");}
 });
});

describe("public compact diagnostic continuation",()=>{
 it("delivers fresh scoped deltas through Web and MCP without cross-session reuse",async()=>{
  const f=fixture(),env={...f.env,PUBLIC_READ_LIMITER:{limit:async()=>({success:true})}};
  const pid="123e4567-e89b-42d3-a456-426614174001",rid="123e4567-e89b-42d3-a456-426614174002",wid="123e4567-e89b-42d3-a456-426614174003",jid="123e4567-e89b-42d3-a456-426614174004";
  let raw="ERESOLVE\ncompilation failed\n"+"private fixture detail ".repeat(100)+"\n";
  const provider=vi.fn(async(input:RequestInfo|URL)=>{
   const u=new URL(String(input));
   if(u.pathname==="/api/v3/projects")return Response.json({data:[{id:pid,attributes:{slug:u.searchParams.get("filter[slug]")}}]});
   if(u.pathname==="/api/v3/runs")return Response.json({data:[{id:rid,references:{project:{id:pid}}}],page:{next:null}});
   if(u.pathname==="/api/v3/runs/"+rid)return Response.json({data:{id:rid,references:{project:{id:pid}},attributes:{current_outcome:"failed",phase:"ended"}}});
   if(u.pathname==="/api/v3/workflows")return Response.json({data:[{id:wid,references:{run:{id:rid}},attributes:{name:"build-and-test"}}],page:{next:null}});
   if(u.pathname==="/api/v3/jobs")return Response.json({data:[{id:jid,references:{project:{id:pid},workflow:{id:wid}},attributes:{name:"build",phase:"completed",outcome:"failed"}}]});
   if(u.pathname==="/api/v3/jobs/"+jid)return Response.json({data:{id:jid,references:{project:{id:pid},workflow:{id:wid}},attributes:{name:"build",parallel_executions:[[{name:"compile",num:7,phase:"completed",type:"run",outcome:"failed",exit_code:1}]]}}});
   if(u.pathname==="/api/v3/jobs/"+jid+"/stdout"||u.pathname==="/api/v3/jobs/"+jid+"/stderr")return new Response(raw);
   if(u.pathname==="/api/v3/jobs/"+jid+"/tests")return new Response(null,{status:204});
   if(u.pathname==="/api/v3/jobs/"+jid+"/artifacts")return Response.json({data:[]});
   throw Error("unexpected provider route");
  });vi.stubGlobal("fetch",provider);
  const request=(path:string,method="GET",token?:string,data?:unknown,extra:Record<string,string>={})=>publicWorker.fetch(new Request(host+path,{method,headers:{...(path==="/mcp"?{}:{Origin:host}),...(token?{Authorization:"Bearer "+token}:{}),...(data?{"content-type":"application/json"}:{}),...extra},...(data?{body:JSON.stringify(data)}:{})}),env,{} as any);
  const a=await (await request("/public/session","POST",undefined,input("alpha",circleA))).json() as any;
  const b=await (await request("/public/session","POST",undefined,input("beta",circleB))).json() as any;
  expect(a.webToken).toBeTruthy();expect(b.webToken).toBeTruthy();
  const beforeInfo=provider.mock.calls.length;
  const metadata=await request("/api/v1/bridge","GET",a.webToken);
  expect(metadata.status).toBe(200);
  expect(await metadata.json()).toMatchObject({product_version:"2.0.0",client_authentication:"verified_for_this_request",provider_connectivity:"not_checked",diagnostic_protocol:{report_formats:["compact-v1"],checkpoint:"client_comparison_hint_v1",log_view_versions:[1,2]}});
  expect((await request("/api/v1/bridge","GET",a.mcpToken)).status).toBe(401);
  expect((await request("/api/v1/bridge")).status).toBe(401);
  expect(provider.mock.calls.length).toBe(beforeInfo);
  const path="/api/v1/diagnostics/"+rid+"?project_id=project-1&connection_id=circleci&analysis=rules-v1";
  const compactPath=path+"&report_format=compact-v1";
  const measure=async(p:string,token:string)=>{
   const before=provider.mock.calls.length,start=performance.now(),response=await request(p,"GET",token),body=await response.text();
   expect(response.status).toBe(200);
   return {data:JSON.parse(body),bytes:new TextEncoder().encode(body).length,requests:provider.mock.calls.length-before,elapsed_ms:Math.round((performance.now()-start)*100)/100};
  };
  const full=await measure(path,a.webToken),compact=await measure(compactPath,a.webToken);
  expect(compact.data.delivery).toBe("full");expect(compact.data.intelligent_diagnostics.findings.length).toBeGreaterThan(0);
  expect(JSON.stringify(compact.data)).not.toContain("private fixture detail");
  const next=await measure(compactPath+"&checkpoint="+compact.data.checkpoint,a.webToken);
  expect(next.data).toMatchObject({delivery:"delta",unchanged_sections:["diagnostics_summary","intelligent_diagnostics"]});
  expect(compact.requests).toBe(full.requests);expect(next.requests).toBe(full.requests);
  expect(next.bytes).toBeLessThan(compact.bytes);expect(compact.bytes).toBeLessThan(full.bytes);
  const args={project_id:"project-1",connection_id:"circleci",run_id:rid,analysis:"rules-v1",report_format:"compact-v1",checkpoint:compact.data.checkpoint};
  const mcp=await request("/mcp","POST",a.mcpToken,{jsonrpc:"2.0",id:12,method:"tools/call",params:{name:"diagnose_run",arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}},{"Accept":"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":"diagnose_run"});
  expect(mcp.status).toBe(200);const body=await mcp.text(),rpc=JSON.parse(body.split(/\r?\n/).find(x=>x.startsWith("data:"))?.slice(5).trim()??body);
  expect(rpc.result?.isError).not.toBe(true);expect(JSON.parse(rpc.result.content[0].text)).toEqual(next.data);
  const before=provider.mock.calls.length;
  expect((await request(compactPath+"&checkpoint="+compact.data.checkpoint,"GET",b.webToken)).status).toBe(409);
  expect((await request(compactPath+"&checkpoint="+compact.data.checkpoint,"GET",a.mcpToken)).status).toBe(401);
  expect(provider.mock.calls.length).toBe(before);
  raw="permission denied\n";const changed=await measure(compactPath+"&checkpoint="+compact.data.checkpoint,a.webToken);
  expect(changed.data.intelligent_diagnostics.findings.some((x:any)=>x.category==="permission")).toBe(true);
  expect(changed.data.unchanged_sections).not.toContain("intelligent_diagnostics");
  expect(changed.data.checkpoint).not.toBe(compact.data.checkpoint);
  const metric=({bytes,requests,elapsed_ms}:{bytes:number;requests:number;elapsed_ms:number})=>({bytes,requests,elapsed_ms});
  console.info("E3_COMPACT_FIXTURE_METRICS "+JSON.stringify({full:metric(full),compact:metric(compact),delta:metric(next),changed:metric(changed)}));
 });
});


describe("internal artifact quota isolation",()=>{
 const id=(n:number)=>n.toString(16).padStart(64,"0");
 const quotaFixture=()=>{const f=fixture(),ns=f.env.PUBLIC_QUOTA_STORE,stub=ns.get(ns.idFromName("global-daily-v1"));return async(op:string,owner:number,lease:number,size?:number)=>stub.fetch("https://public-quota/artifact-"+op,{method:"POST",body:JSON.stringify({owner:id(owner),id:id(lease),...(size===undefined?{}:{size})})});};
 it("serializes concurrent admissions and isolates owners and lease release",async()=>{
  const q=quotaFixture(),pair=await Promise.all([q("acquire",1,101),q("acquire",1,102)]);
  expect(pair.map(r=>r.status).sort()).toEqual([201,429]);
  const active=pair[0].status===201?101:102;
  expect((await q("release",2,active)).status).toBe(404);
  expect((await q("reserve",2,active,1)).status).toBe(409);
  expect((await q("acquire",2,103)).status).toBe(201);
  expect((await q("acquire",3,104)).status).toBe(201);
  expect((await q("acquire",4,105)).status).toBe(201);
  expect((await q("acquire",5,106)).status).toBe(429);
  expect((await q("release",1,active)).status).toBe(204);
  expect((await q("acquire",5,106)).status).toBe(201);
 });
 it("charges exact bytes once, refuses over-cap requests, does not refund aborted downloads",async()=>{
  const q=quotaFixture();expect((await q("acquire",1,101)).status).toBe(201);
  expect((await q("reserve",1,101,3_000_000_001)).status).toBe(400);
  expect((await q("reserve",1,101,3_000_000_000)).status).toBe(204);
  expect((await q("reserve",1,101,1)).status).toBe(409);
  expect((await q("release",1,101)).status).toBe(204);
  expect((await q("acquire",1,102)).status).toBe(201);
  expect((await q("reserve",1,102,3_000_000_000)).status).toBe(204);
  expect((await q("release",1,102)).status).toBe(204);
  expect((await q("acquire",1,103)).status).toBe(429);
  expect((await q("acquire",2,104)).status).toBe(201);
 });
 it("expires abandoned leases and preserves active leases across UTC day rollover",async()=>{
  const midnight=Date.UTC(2026,11,5),clock=vi.spyOn(Date,"now").mockReturnValue(midnight-1000);
  const q=quotaFixture();expect((await q("acquire",1,101)).status).toBe(201);
  clock.mockReturnValue(midnight+1000);expect((await q("acquire",1,102)).status).toBe(429);
  clock.mockReturnValue(midnight+PUBLIC_ARTIFACT_LIMITS.leaseMs);
  expect((await q("reserve",1,101,1)).status).toBe(409);
  expect((await q("acquire",1,102)).status).toBe(201);
 });
});


describe("opt-in authenticated public binary download",()=>{
 const pid="123e4567-e89b-42d3-a456-426614174001",wid="123e4567-e89b-42d3-a456-426614174003",jid="123e4567-e89b-42d3-a456-426614174004";
 const path="build/app.apk",route="/api/v1/jobs/"+jid+"/artifact-download?"+new URLSearchParams({project_id:"project-1",connection_id:"circleci",artifact_path:path,execution:"0"});
 function binaryFixture(enabled=true){
  const f=fixture(),legacy=vi.fn(async()=>Response.json({error:"legacy fixture must not receive native requests"},{status:403})),env={...f.env,PUBLIC_READ_LIMITER:{limit:async()=>({success:true})},PUBLIC_ARTIFACT_DOWNLOADS:enabled?"true":"false",LEGACY_BRIDGE:{readNativeV2:legacy}};
  const bytes=new Uint8Array([0,255,1,128]),cancel=vi.fn(),size=bytes.length*4;
  let etag='"provider-fixture-v1"',rangeBehavior="valid",storageQuery="signature=private";
  const provider=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const u=new URL(String(input));
   if(u.pathname==="/api/v3/projects")return Response.json({data:[{id:pid,attributes:{slug:u.searchParams.get("filter[slug]")}}]});
   if(u.pathname==="/api/v3/runs")return Response.json({data:[],page:{next:null}});
   if(u.pathname==="/api/v3/jobs/"+jid)return Response.json({data:{id:jid,references:{project:{id:pid},workflow:{id:wid}},attributes:{name:"build",outcome:"success"}}});
   if(u.pathname==="/api/v3/jobs/"+jid+"/artifacts")return Response.json({data:[{attributes:{path,url:"https://fixture.s3.amazonaws.com/app.apk?"+storageQuery,size,execution:0}}]});
   if(u.hostname==="fixture.s3.amazonaws.com"){
    const range=new Headers(init?.headers).get("range");
    if(range&&rangeBehavior!=="ignore"){
      const start=Number(/^bytes=(\d+)-$/.exec(range)?.[1]);
      return new Response(new Uint8Array(Array.from({length:size-start},(_,i)=>bytes[(start+i)%bytes.length])),{status:206,headers:{"content-length":String(size-start),"content-range":"bytes "+(rangeBehavior==="wrong_start"?start+1:start)+"-"+(size-1)+"/"+size,"etag":etag}});
    }
    let n=0;return new Response(new ReadableStream<Uint8Array>({pull(c){if(n++===4)c.close();else c.enqueue(bytes);},cancel},{highWaterMark:0}),{headers:{"content-length":String(size),"content-type":"text/html","set-cookie":"private=secret","x-private-header":"secret","accept-ranges":"bytes","etag":etag}});
   }
   throw Error("unexpected provider route");
  });vi.stubGlobal("fetch",provider);
  const call=(p:string,method="GET",token?:string,data?:unknown,extra:Record<string,string>={})=>publicWorker.fetch(new Request(host+p,{method,headers:{Origin:host,...(token?{Authorization:"Bearer "+token}:{}),...(data?{"content-type":"application/json"}:{}),...extra},...(data?{body:JSON.stringify(data)}:{})}),env,{} as any);
  const session=async()=>{const r=await call("/public/session","POST",undefined,input("alpha",circleA));expect(r.status).toBe(201);return await r.json() as any;};
  const redeem=(ticket:string,extra:Record<string,string>={},suffix="")=>publicWorker.fetch(new Request(host+"/artifact-transfer/redeem"+suffix,{method:"POST",headers:{Origin:host,"Content-Type":"application/x-www-form-urlencoded","Sec-Fetch-Site":"same-origin",...extra},body:"ticket="+ticket}),env,{} as any);
  return {call,session,provider,cancel,redeem,legacy,setEtag:(value:string)=>{etag=value;},setRangeBehavior:(value:string)=>{rangeBehavior=value;},setStorageQuery:(value:string)=>{storageQuery=value;}};
 }
 it("keeps download disabled by default and rejects wrong mode, anonymous and range before provider reads",async()=>{
  const disabled=binaryFixture(false),a=await disabled.session(),before=disabled.provider.mock.calls.length;
  expect((await disabled.call(route,"GET",a.webToken)).status).toBe(404);
  expect(await (await disabled.call("/api/v1/bridge","GET",a.webToken)).json()).not.toHaveProperty("artifact_download");
  expect(disabled.provider.mock.calls.length).toBe(before);
  const enabled=binaryFixture(),b=await enabled.session(),n=enabled.provider.mock.calls.length;
  expect((await enabled.call(route,"GET",b.mcpToken)).status).toBe(401);
  expect((await enabled.call(route)).status).toBe(401);
  expect((await enabled.call(route,"GET",b.webToken,undefined,{Range:"bytes=4-"})).status).toBe(400);
  expect((await enabled.call(route+"&artifact_path=other.apk","GET",b.webToken)).status).toBe(400);
  expect(enabled.provider.mock.calls.length).toBe(n);
 });
 it("streams exact opaque bytes, strips upstream headers, shares owner concurrency and releases on cancellation",async()=>{
  const f=binaryFixture(),a=await f.session(),b=await f.session();
  const info=await (await f.call("/api/v1/bridge","GET",a.webToken)).json();expect(info).toMatchObject({artifact_download:{format:"opaque-binary-v1",max_bytes:3_000_000_000,range_supported:true}});
  const r=await f.call(route,"GET",a.webToken);
  expect(r.status).toBe(200);expect(r.headers.get("content-type")).toBe("application/octet-stream");
  expect(r.headers.get("content-disposition")).toBe('attachment; filename="app.apk"');
  expect(r.headers.get("x-znect-artifact-size")).toBe("16");expect(r.headers.has("set-cookie")).toBe(false);expect(r.headers.has("x-private-header")).toBe(false);
  const before=f.provider.mock.calls.length;
  expect((await f.call(route,"GET",b.webToken)).status).toBe(429);expect(f.provider.mock.calls.length).toBe(before);
  const reader=r.body!.getReader();expect(Array.from((await reader.read()).value??[])).toEqual([0,255,1,128]);await reader.cancel();expect(f.cancel).toHaveBeenCalledTimes(1);
  const again=await f.call(route,"GET",b.webToken);expect(again.status).toBe(200);
  expect(Array.from(new Uint8Array(await again.arrayBuffer()))).toEqual([0,255,1,128,0,255,1,128,0,255,1,128,0,255,1,128]);
 });
 it("resumes only a fresh matching strong scoped validator and exact range, never appends a full replacement",async()=>{
  const f=binaryFixture(),a=await f.session(),first=await f.call(route,"GET",a.webToken);
  expect(first.status).toBe(200);const tag=first.headers.get("etag")!;
  expect(tag).toMatch(/^"zb1-[a-f0-9]{64}"$/);expect(tag).not.toContain("provider-fixture");expect(first.headers.get("accept-ranges")).toBe("bytes");
  const reader=first.body!.getReader(),prefix=(await reader.read()).value!;await reader.cancel();
  const headers={Range:"bytes=4-","If-Range":tag};
  f.setStorageQuery("signature=rotated");
  const resumed=await f.call(route,"GET",a.webToken,undefined,headers);
  expect(resumed.status).toBe(206);expect(resumed.headers.get("content-range")).toBe("bytes 4-15/16");expect(resumed.headers.get("content-length")).toBe("12");expect(resumed.headers.get("x-znect-artifact-size")).toBe("16");expect(resumed.headers.get("etag")).toBe(tag);
  expect([...prefix,...new Uint8Array(await resumed.arrayBuffer())]).toEqual([0,255,1,128,0,255,1,128,0,255,1,128,0,255,1,128]);
  const outbound=new Headers(f.provider.mock.calls.at(-1)?.[1]?.headers);
  expect(outbound.get("range")).toBe("bytes=4-");expect(outbound.has("if-range")).toBe(false);expect(outbound.has("authorization")).toBe(false);
  for(const [etag,behavior] of [['"provider-fixture-v2"',"valid"],['W/"provider-fixture-v1"',"valid"],['"provider-fixture-v1"',"wrong_start"],['"provider-fixture-v1"',"ignore"]]){
    f.setEtag(etag);f.setRangeBehavior(behavior);
    const rejected=await f.call(route,"GET",a.webToken,undefined,headers);
    expect(rejected.status).toBe(409);expect(await rejected.json()).toMatchObject({restart_required:true});
  }
  f.setRangeBehavior("valid");f.setEtag('"provider-fixture-v1"');f.setStorageQuery("signature=rotated&versionId=other");
  const changedObject=await f.call(route,"GET",a.webToken,undefined,headers);expect(changedObject.status).toBe(409);
  expect(await changedObject.json()).toMatchObject({restart_required:true});
  f.setStorageQuery("signature=rotated&unknown_selector=other");
  const changedSelector=await f.call(route,"GET",a.webToken,undefined,headers);expect(changedSelector.status).toBe(409);
  expect(await changedSelector.json()).toMatchObject({restart_required:true});
  const before=f.provider.mock.calls.length;
  for(const range of ["bytes=0-","bytes=4-7","bytes=-4","bytes=4-,8-","bytes=3000000000-"])expect((await f.call(route,"GET",a.webToken,undefined,{Range:range,"If-Range":tag})).status).toBe(400);
  expect((await f.call(route,"GET",a.webToken,undefined,{Range:"bytes=4-","If-Range":"W/"+tag})).status).toBe(400);
  expect(f.provider.mock.calls.length).toBe(before);
 });
 it("issues only scoped Web tickets, consumes once, and rejects tampering, foreign origin and expired or revoked grants",async()=>{
  const f=binaryFixture(),a=await f.session(),scope={project_id:"project-1",connection_id:"circleci",job_id:jid,artifact_path:path,execution:0};
  const issue=()=>f.call("/artifact-transfer/ticket","POST",a.webToken,scope);
  expect((await f.call("/artifact-transfer/ticket","POST",a.mcpToken,scope)).status).toBe(401);
  expect((await f.call("/artifact-transfer/ticket","POST","b".repeat(64),scope)).status).toBe(401);
  expect(f.legacy).not.toHaveBeenCalled();
  expect((await f.call("/artifact-transfer/ticket","POST",a.webToken,{...scope,artifact_path:"unknown.apk"})).status).toBe(403);
  expect((await f.call("/artifact-transfer/ticket","POST",a.webToken,scope,{Origin:"https://evil.example"})).status).toBe(403);
  expect((await f.call("/artifact-transfer/ticket","GET",a.webToken)).status).toBe(405);
  const r=await issue();expect(r.status).toBe(201);const data=await r.json() as any;
  expect(data.format).toBe("native-post-v1");expect(data.expires_in_seconds).toBe(60);
  expect(data.ticket).not.toContain(a.webToken);expect(data.ticket).not.toContain("circle-test");expect(r.headers.get("cache-control")).toContain("no-store");
  const parts=data.ticket.split(".");parts[2]=(parts[2][0]==="A"?"B":"A")+parts[2].slice(1);
  const before=f.provider.mock.calls.length;
  expect((await f.redeem(parts.join("."))).status).toBe(403);
  expect((await f.redeem(data.ticket,{Origin:"https://evil.example"})).status).toBe(403);
  expect((await f.redeem(data.ticket,{"Sec-Fetch-Site":"cross-site"})).status).toBe(403);
  expect((await f.redeem(data.ticket,{},"?extra=1")).status).toBe(403);
  expect((await f.redeem(data.ticket,{Range:"bytes=4-"})).status).toBe(403);
  expect(f.provider.mock.calls.length).toBe(before);
  const both=await Promise.all([f.redeem(data.ticket),f.redeem(data.ticket)]);
  expect(both.map(x=>x.status).sort()).toEqual([200,409]);
  const download=both.find(x=>x.status===200)!;
  expect(download.headers.get("accept-ranges")).toBe("none");expect(download.headers.has("etag")).toBe(false);
  expect(download.headers.get("content-disposition")).toBe('attachment; filename="app.apk"');
  expect([...new Uint8Array(await download.arrayBuffer())]).toEqual([0,255,1,128,0,255,1,128,0,255,1,128,0,255,1,128]);
  const expired=await (await issue()).json() as any;
  const now=Date.now();const clock=vi.spyOn(Date,"now").mockReturnValue(now+61_000);
  expect((await f.redeem(expired.ticket)).status).toBe(403);clock.mockRestore();
  const revoked=await (await issue()).json() as any;
  expect((await f.call("/public/session","DELETE",a.webToken)).status).toBe(204);
  expect((await f.redeem(revoked.ticket)).status).toBe(401);
  const disabled=binaryFixture(false),b=await disabled.session();
  expect((await disabled.call("/artifact-transfer/ticket","POST",b.webToken,scope)).status).toBe(404);
 });
 it("rechecks a revoked temporary session at a stream boundary",async()=>{
  const f=binaryFixture(),a=await f.session(),r=await f.call(route,"GET",a.webToken);
  expect(r.status).toBe(200);const reader=r.body!.getReader();expect((await reader.read()).done).toBe(false);
  expect((await f.call("/public/session","DELETE",a.webToken)).status).toBe(204);
  const now=Date.now();vi.spyOn(Date,"now").mockReturnValue(now+31_000);
  // Reauthorization cadence uses elapsed monotonic time, not session wall time.
  const elapsed=performance.now();vi.spyOn(performance,"now").mockReturnValue(elapsed+31_000);
  await expect(reader.read()).rejects.toThrow("Artifact authorization expired or revoked");
  expect((await f.call(route,"GET",a.webToken)).status).toBe(401);
 });
});

describe("native artifact internal redirect contract",()=>{
 it("uses portable manual redirects and rejects redirect responses at issue and redemption",async()=>{
  const scope={project_id:"project-1",connection_id:"circleci",job_id:"123e4567-e89b-42d3-a456-426614174004",artifact_path:"build/app.apk",execution:0};
  const redirect=()=>new Response(null,{status:302,headers:{location:"https://untrusted.example/"}});
  let responseMode="redirect";
  const dispatch=vi.fn(async(request:Request,gate:{capture?:(value:string)=>void;expected?:string})=>{
   expect(request.redirect).toBe("manual");expect(request.method).toBe("GET");
   expect(new URL(request.url).origin).toBe(host);
   expect(request.headers.get("authorization")).toBe("Bearer fixture-web");
   if(responseMode==="redirect")return redirect();
   gate.capture?.("b".repeat(64));
   return Response.json({job_id:scope.job_id,project_id:scope.project_id,connection_id:scope.connection_id,read_only:true,artifact_transfer:{format:"descriptor-v1",candidates:[{artifact_path:scope.artifact_path,execution:0}]}});
  });
  const consume=vi.fn(async()=>new Response(null,{status:204}));
  const options={secret:"a".repeat(64),namespace:{idFromName:()=> "fixture",get:()=>({fetch:consume})} as any,edition:"public" as const,dispatch};
  const issue=()=>handleNativeArtifact(new Request(host+"/artifact-transfer/ticket",{method:"POST",headers:{origin:host,authorization:"Bearer fixture-web","content-type":"application/json"},body:JSON.stringify(scope)}),options);
  const denied=await issue();expect(denied.status).toBe(403);expect(denied.headers.has("location")).toBe(false);expect(dispatch).toHaveBeenCalledTimes(1);expect(consume).not.toHaveBeenCalled();
  responseMode="catalog";const issued=await issue();expect(issued.status).toBe(201);
  const {ticket}=await issued.json() as {ticket:string};
  responseMode="redirect";
  const redeemed=await handleNativeArtifact(new Request(host+"/artifact-transfer/redeem",{method:"POST",headers:{origin:host,"content-type":"application/x-www-form-urlencoded"},body:"ticket="+ticket}),options);
  expect(redeemed.status).toBe(502);expect(redeemed.headers.has("location")).toBe(false);expect(consume).toHaveBeenCalledTimes(1);expect(dispatch).toHaveBeenCalledTimes(3);
  expect(dispatch.mock.calls[2][1].expected).toBe("b".repeat(64));
 });
});

describe("public isolated GitHub-only Web session",()=>{
 const path="/public/github-actions/session",repo={repository:"Example/Forge",repositoryId:123,token:"github_pat_fixture_read_only"};
 function githubFixture(){
  const f=fixture();f.env.PUBLIC_GITHUB_ACTIONS_ENABLED="true";
  const provider=vi.fn(async(raw:string,init?:RequestInit)=>{
   const u=new URL(raw);expect(u.origin).toBe("https://api.github.com");expect(init?.method).toBe("GET");
   expect(new Headers(init?.headers).get("authorization")).toBe("Bearer "+repo.token);
   return Response.json(u.pathname.endsWith("/actions/runs")?{total_count:0,workflow_runs:[]}:{id:123,full_name:"Example/Forge"});
  });vi.stubGlobal("fetch",provider);return {...f,provider};
 }
 it("requires opt-in and explicit repository before network; no plaintext credential",async()=>{
  const f=githubFixture();f.env.PUBLIC_GITHUB_ACTIONS_ENABLED="false";
  expect((await f.call(path,"POST",undefined,repo)).status).toBe(404);expect(f.provider).not.toHaveBeenCalled();
  f.env.PUBLIC_GITHUB_ACTIONS_ENABLED="true";
  expect((await f.call(path,"POST",undefined,{...repo,repositoryId:0})).status).toBe(400);
  expect((await f.call(path,"POST",undefined,repo,"https://foreign.example")).status).toBe(403);
  expect(f.provider).not.toHaveBeenCalled();
  const response=await f.call(path,"POST",undefined,repo);expect(response.status).toBe(201);
  const data=await response.json() as any;expect(data).toMatchObject({provider:"github-actions",mode:"web"});
  expect(data.mcpToken).toBeUndefined();expect(data.webToken).toMatch(/^gha-web:[a-f0-9]{64}\.[a-f0-9]{64}$/);expect(f.provider).toHaveBeenCalledTimes(2);
  expect(JSON.stringify([...f.values.values()].map(m=>[...m.values()]))).not.toContain(repo.token);
  expect((await f.call("/api/v1/projects","GET",data.webToken)).status).toBe(200);
  const config=f.dispatch.mock.calls.at(-1)![1];expect(config.CIRCLECI_TOKEN).toBe("");expect(config.MCP_ACCESS_TOKEN).toBeUndefined();
  expect(config.ZNECT_GITHUB_ACTIONS_ENABLED).toBe("true");
  for(const endpoint of ["/api/v1/runs","/api/v1/github-actions/artifacts/gha-artifact:100:300/download","/mcp","/public/connection/web","/public/session"]){
   expect((await f.call(endpoint,"GET",data.webToken)).status).toBe(401);
  }
  expect((await f.call("/mcp","POST",data.webToken)).status).toBe(401);
  expect((await f.call(path,"DELETE",data.webToken)).status).toBe(204);
  expect((await f.call("/api/v1/projects","GET",data.webToken)).status).toBe(401);
 });
 it("rejects foreign repository ID and prevents cross-session/legacy credentials",async()=>{
  const f=githubFixture();
  expect((await f.call(path,"POST",undefined,{...repo,repositoryId:456})).status).toBe(422);
  expect(f.values.size).toBe(0);
  const a=await (await f.call(path,"POST",undefined,repo)).json() as any,b=await (await f.call(path,"POST",undefined,repo)).json() as any;
  const forged=a.webToken.split(".")[0]+"."+b.webToken.split(".")[1];
  expect((await f.call("/api/v1/projects","GET",forged)).status).toBe(401);
  expect((await f.call("/api/v1/projects","GET",a.webToken.slice(8))).status).toBe(401);
  expect((await f.call("/api/v1/github-actions/runs","GET","f".repeat(64))).status).toBe(401);
  f.env.PUBLIC_GITHUB_ACTIONS_ENABLED="false";
  expect((await f.call("/api/v1/projects","GET",a.webToken)).status).toBe(404);
  expect((await f.call(path,"DELETE",a.webToken)).status).toBe(204);
  f.env.PUBLIC_GITHUB_ACTIONS_ENABLED="true";
  expect((await f.call("/api/v1/projects","GET",b.webToken)).status).toBe(200);
  const id=b.webToken.slice(8).split(".")[0],stored=f.values.get(id)!.get("session") as any;
  vi.spyOn(Date,"now").mockReturnValue(stored.expires+1);
  expect((await f.call("/api/v1/projects","GET",b.webToken)).status).toBe(401);
 });
 it("uses a separate encryption domain, rejects wrong locator and legacy decoding",async()=>{
  const envelope=await sealGithubSession(repo,"fixture-locator");
  expect(JSON.stringify(envelope)).not.toContain(repo.token);
  expect(await unsealGithubSession(envelope,"fixture-locator")).toEqual(repo);
  await expect(unsealGithubSession(envelope,"other-locator")).rejects.toThrow();
  await expect(unseal(envelope,"fixture-locator")).rejects.toThrow();
 });
});

describe("public GitHub-only MCP isolation",()=>{
 it("creates a separately encrypted MCP capability, rejects Web and mixed modes, and revokes",async()=>{
  const f=fixture(),repo={repository:"Example/Forge",repositoryId:123,token:"github_pat_fixture_read_only"},path="/public/github-actions/mcp/session";
  f.env.PUBLIC_GITHUB_ACTIONS_ENABLED="true";
  const provider=vi.fn(async(raw:string,init?:RequestInit)=>{
   const u=new URL(raw);expect(u.origin).toBe("https://api.github.com");expect(new Headers(init?.headers).get("authorization")).toBe("Bearer "+repo.token);
   return Response.json(u.pathname.endsWith("/actions/runs")?{total_count:0,workflow_runs:[]}:{id:123,full_name:"Example/Forge"});
  });vi.stubGlobal("fetch",provider);
  expect((await f.call(path,"POST",undefined,repo)).status).toBe(404);expect(provider).not.toHaveBeenCalled();
  f.env.PUBLIC_GITHUB_ACTIONS_MCP_ENABLED="true";
  const response=await f.call(path,"POST",undefined,repo);expect(response.status).toBe(201);
  const a=await response.json() as any;expect(a.webToken).toBeUndefined();expect(a.mcpToken).toMatch(/^gha-mcp:[a-f0-9]{64}\.[a-f0-9]{64}$/);
  expect((await f.call("/api/v1/projects","GET",a.mcpToken)).status).toBe(401);
  expect((await f.call("/public/github-actions/session","DELETE",a.mcpToken)).status).toBe(401);
  expect((await f.call("/mcp","POST",a.mcpToken,[{jsonrpc:"2.0",method:"tools/list"}])).status).toBe(400);
  const message={jsonrpc:"2.0",id:1,method:"tools/list"};
  expect((await f.call("/mcp","POST",a.mcpToken,message)).status).toBe(200);
  expect(f.dispatch.mock.calls.at(-1)![1]).toMatchObject({CIRCLECI_TOKEN:"",WEB_ACCESS_TOKEN:"",MCP_ACCESS_TOKEN:a.mcpToken,ZNECT_GITHUB_ACTIONS_ENABLED:"true"});
  expect((await f.call("/mcp","POST","gha-web:"+a.mcpToken.slice(8),message)).status).toBe(401);
  const encrypted=await sealGithubSession(repo,"fixture-locator","mcp");
  await expect(unsealGithubSession(encrypted,"fixture-locator","web")).rejects.toThrow();
  expect(await unsealGithubSession(encrypted,"fixture-locator","mcp")).toEqual(repo);
  f.env.PUBLIC_GITHUB_ACTIONS_MCP_ENABLED="false";
  expect((await f.call("/mcp","POST",a.mcpToken,message)).status).toBe(404);
  expect((await f.call(path,"DELETE",a.mcpToken)).status).toBe(204);
  f.env.PUBLIC_GITHUB_ACTIONS_MCP_ENABLED="true";
  expect((await f.call("/mcp","POST",a.mcpToken,message)).status).toBe(401);
 });
});

describe("explicit public GitHub saved connections",()=>{
 it("requires opt-in and retention consent, separates modes and lifetime, revokes independently",async()=>{
  const f=fixture(),repo={repository:"Example/Forge",repositoryId:123,token:"github_pat_fixture_read_only"},webPath="/public/github-actions/web/connection",mcpPath="/public/github-actions/mcp/connection";
  f.env.PUBLIC_GITHUB_ACTIONS_ENABLED="true";f.env.PUBLIC_GITHUB_ACTIONS_MCP_ENABLED="true";
  const provider=vi.fn(async(raw:string,init?:RequestInit)=>{
   const u=new URL(raw);expect(u.origin).toBe("https://api.github.com");expect(new Headers(init?.headers).get("authorization")).toBe("Bearer "+repo.token);
   return Response.json(u.pathname.endsWith("/actions/runs")?{total_count:0,workflow_runs:[]}:{id:123,full_name:"Example/Forge"});
  });vi.stubGlobal("fetch",provider);
  expect((await f.call(webPath,"POST",undefined,{...repo,retain:true})).status).toBe(404);
  f.env.PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED="true";
  expect((await f.call(webPath,"POST",undefined,repo)).status).toBe(400);
  expect((await f.call(webPath,"POST",undefined,{...repo,retain:true,token:"ghs_fixture_installation"})).status).toBe(400);
  expect((await f.call(webPath,"POST",undefined,{...repo,retain:true,token:"ghs_123_"+"a-".repeat(260)+".b-c.d-e"})).status).toBe(400);
  expect(provider).not.toHaveBeenCalled();
  const wr=await f.call(webPath,"POST",undefined,{...repo,retain:true}),mr=await f.call(mcpPath,"POST",undefined,{...repo,retain:true});
  expect(wr.status).toBe(201);expect(mr.status).toBe(201);
  const w=await wr.json() as any,m=await mr.json() as any;
  expect(w).toMatchObject({saved:true,retention:"until_deleted",provider_expiry_verified:false,mode:"web"});
  expect(w.expiresAt).toBeUndefined();expect(w.mcpToken).toBeUndefined();expect(m.webToken).toBeUndefined();
  expect(w.webToken).toMatch(/^gha-saved-web:[a-f0-9]{64}\.[a-f0-9]{64}$/);expect(m.mcpToken).toMatch(/^gha-saved-mcp:[a-f0-9]{64}\.[a-f0-9]{64}$/);
  expect(JSON.stringify([...f.values.values()].map(map=>[...map.values()]))).not.toContain(repo.token);
  const id=w.webToken.split(":")[1].split(".")[0];expect(f.values.get(id)!.has("connection")).toBe(true);expect(f.values.get(id)!.has("session")).toBe(false);
  vi.spyOn(Date,"now").mockReturnValue(Date.now()+8*24*60*60*1000);
  expect((await f.call("/api/v1/projects","GET",w.webToken)).status).toBe(200);
  expect((await f.call("/api/v1/projects","GET",m.mcpToken)).status).toBe(401);
  expect((await f.call("/public/github-actions/session","DELETE",w.webToken)).status).toBe(401);
  const rpc={jsonrpc:"2.0",id:1,method:"tools/list"};
  expect((await f.call("/mcp","POST",m.mcpToken,rpc)).status).toBe(200);
  expect((await f.call("/mcp","POST",w.webToken,rpc)).status).toBe(401);
  expect((await f.call("/api/v1/projects","GET",w.webToken.replace("gha-saved-web:","gha-web:"))).status).toBe(401);
  f.env.PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED="false";
  expect((await f.call("/api/v1/projects","GET",w.webToken)).status).toBe(404);
  expect((await f.call(webPath,"DELETE",w.webToken)).status).toBe(204);
  f.env.PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED="true";
  expect((await f.call("/api/v1/projects","GET",w.webToken)).status).toBe(401);
  expect((await f.call("/mcp","POST",m.mcpToken,rpc)).status).toBe(200);
  expect((await f.call(mcpPath,"DELETE",m.mcpToken)).status).toBe(204);
  expect((await f.call("/mcp","POST",m.mcpToken,rpc)).status).toBe(401);
  const envelope=await sealGithubSession(repo,"fixture-locator","web",true);
  await expect(unsealGithubSession(envelope,"fixture-locator","web")).rejects.toThrow();
  await expect(unsealGithubSession(envelope,"fixture-locator","mcp",true)).rejects.toThrow();
  expect(await unsealGithubSession(envelope,"fixture-locator","web",true)).toEqual(repo);
 });
});

describe("public GitHub binary artifact admission",()=>{
 const repo={repository:"Example/Forge",repositoryId:123,token:"github_pat_fixture_read_only"};
 const route="/api/v1/github-actions/artifacts/gha-artifact:100:300/download?project_id=project-1&connection_id=github-actions";
 const bytes=Uint8Array.from({length:64},(_,i)=>(i*31)&255);
 const digest="sha256:"+createHash("sha256").update(bytes).digest("hex");
 function binary(){
  const f=fixture(),env={...f.env,PUBLIC_READ_LIMITER:{limit:async()=>({success:true})},PUBLIC_GITHUB_ACTIONS_ENABLED:"true",PUBLIC_GITHUB_ACTIONS_MCP_ENABLED:"true",PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED:"true",PUBLIC_ARTIFACT_DOWNLOADS:"true",PUBLIC_GITHUB_ACTIONS_BINARY_DOWNLOADS:"false"};
  const trace:string[]=[],storageCancel=vi.fn();let checksum=digest;
  const run={id:100,run_attempt:2,workflow_id:5,repository:{id:123,full_name:"Example/Forge"},status:"completed",conclusion:"success"};
  const provider=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const u=new URL(String(input)),h=new Headers(init?.headers);trace.push(u.pathname);
   expect(init?.redirect).toBe("manual");
   if(u.hostname==="productionresultssa1.blob.core.windows.net"){
    expect(h.has("authorization")).toBe(false);expect(h.has("cookie")).toBe(false);expect(h.has("range")).toBe(false);
    let at=0;return new Response(new ReadableStream<Uint8Array>({pull(c){if(at===bytes.length)c.close();else{c.enqueue(bytes.slice(at,at+16));at+=16;}},cancel:storageCancel},{highWaterMark:0}),{headers:{"content-length":String(bytes.length),"content-type":"application/zip","accept-ranges":"bytes",etag:'"opaque"',"x-private-header":"private"}});
   }
   expect(u.origin).toBe("https://api.github.com");expect(h.get("authorization")).toBe("Bearer "+repo.token);
   if(u.pathname.endsWith("/zip"))return new Response(null,{status:302,headers:{location:"https://productionresultssa1.blob.core.windows.net/report.zip?sig=fixture-private"}});
   return Response.json(u.pathname.endsWith("/artifacts/300")?{id:300,workflow_run:{id:100,repository_id:123},size_in_bytes:bytes.length,expired:false,digest:checksum}:u.pathname.endsWith("/runs/100")?run:u.pathname.endsWith("/actions/runs")?{total_count:1,workflow_runs:[run]}:{id:123,full_name:"Example/Forge"});
  });vi.stubGlobal("fetch",provider);
  const call=(path:string,method="GET",token?:string,data?:unknown,extra:Record<string,string>={})=>publicWorker.fetch(new Request(host+path,{method,headers:{Origin:host,...(token?{Authorization:"Bearer "+token}:{}),...(data?{"content-type":"application/json"}:{}),...extra},...(data?{body:JSON.stringify(data)}:{})}),env,{} as any);
  const create=async(mode:"web"|"mcp",saved=false)=>{const path=saved?"/public/github-actions/"+mode+"/connection":"/public/github-actions/"+(mode==="mcp"?"mcp/":"")+"session";const r=await call(path,"POST",undefined,{...repo,...(saved?{retain:true}:{})});expect(r.status).toBe(201);const data=await r.json() as any;return mode==="web"?data.webToken as string:data.mcpToken as string;};
  const redeem=(ticket:string,extra:Record<string,string>={})=>publicWorker.fetch(new Request(host+"/artifact-transfer/redeem",{method:"POST",headers:{Origin:host,"Content-Type":"application/x-www-form-urlencoded","Sec-Fetch-Site":"same-origin",...extra},body:"ticket="+ticket}),env,{} as any);
  return {env,call,create,redeem,trace,provider,storageCancel,counters:f.counters,setChecksum:(value:string)=>{checksum=value;}};
 }
 it("requires both opt-ins, rejects wrong mode and range without provider reads, streams exact bytes",async()=>{
  const f=binary(),web=await f.create("web"),mcp=await f.create("mcp");f.trace.length=0;
  expect((await f.call(route,"GET",web)).status).toBe(401);
  f.env.PUBLIC_GITHUB_ACTIONS_BINARY_DOWNLOADS="true";f.env.PUBLIC_ARTIFACT_DOWNLOADS="false";
  expect((await f.call(route,"GET",web)).status).toBe(401);
  f.env.PUBLIC_ARTIFACT_DOWNLOADS="true";
  expect((await f.call(route,"GET",mcp)).status).toBe(401);expect((await f.call(route)).status).toBe(401);
  expect((await f.call(route,"GET",web,undefined,{Range:"bytes=1-"})).status).toBe(409);expect(f.trace).toEqual([]);
  const r=await f.call(route,"GET",web);expect(r.status).toBe(200);
  expect(r.headers.get("accept-ranges")).toBe("none");expect(r.headers.get("etag")).toBeNull();expect(r.headers.get("x-private-header")).toBeNull();
  expect(r.headers.get("content-disposition")).toBe('attachment; filename="github-actions-100-300.zip"');
  expect(new Uint8Array(await r.arrayBuffer())).toEqual(bytes);
  expect(f.trace).toEqual(["/repos/Example/Forge","/repos/Example/Forge/actions/runs/100","/repos/Example/Forge/actions/artifacts/300","/repos/Example/Forge/actions/artifacts/300/zip","/report.zip"]);
 });
 it("shares owner concurrency between retained and temporary keys, revokes active transfer at recheck",async()=>{
  const f=binary(),web=await f.create("web"),saved=await f.create("web",true);f.env.PUBLIC_GITHUB_ACTIONS_BINARY_DOWNLOADS="true";
  const first=await f.call(route,"GET",web);expect(first.status).toBe(200);const n=f.trace.length;
  expect((await f.call(route,"GET",saved)).status).toBe(429);expect(f.trace.length).toBe(n);
  const reader=first.body!.getReader();expect((await reader.read()).value).toEqual(bytes.slice(0,16));
  expect((await f.call("/public/github-actions/session","DELETE",web)).status).toBe(204);
  const now=Date.now();vi.spyOn(Date,"now").mockReturnValue(now+31000);
  // Advance the same monotonic reauthorization interval as the CircleCI stream.
  const elapsed=performance.now();vi.spyOn(performance,"now").mockReturnValue(elapsed+31_000);
  await expect(reader.read()).rejects.toThrow();await reader.cancel().catch(()=>{});
  vi.restoreAllMocks();await vi.waitFor(()=>{expect(f.storageCancel).toHaveBeenCalledTimes(1);expect((f.counters.get("artifact-quota-v1") as {leases:unknown[]}).leases).toHaveLength(0);});expect((await f.call(route,"GET",web)).status).toBe(401);
  const second=await f.call(route,"GET",saved);expect(second.status).toBe(200);expect(new Uint8Array(await second.arrayBuffer())).toEqual(bytes);
 });
 it("binds native GitHub ticket to exact repository and artifact, never MCP or another origin",async()=>{
  const f=binary(),web=await f.create("web"),mcp=await f.create("mcp"),scope={provider:"github-actions",project_id:"project-1",connection_id:"github-actions",artifact_id:"gha-artifact:100:300"};
  expect((await f.call("/artifact-transfer/ticket","POST",web,scope)).status).toBe(401);
  f.env.PUBLIC_GITHUB_ACTIONS_BINARY_DOWNLOADS="true";
  const issue=()=>f.call("/artifact-transfer/ticket","POST",web,scope);
  expect((await f.call("/artifact-transfer/ticket","POST",mcp,scope)).status).toBe(401);
  expect((await f.call("/artifact-transfer/ticket","POST",web,{...scope,artifact_id:"gha-artifact:999:300"})).status).toBe(403);
  expect((await f.call("/artifact-transfer/ticket","POST",web,scope,{Origin:"https://other.invalid"})).status).toBe(403);
  const r=await issue();expect(r.status).toBe(201);const data=await r.json() as any;expect(data.format).toBe("native-post-v1");expect(data.ticket).not.toContain(web);expect(data.ticket).not.toContain(repo.token);
  const n=f.trace.length;expect((await f.redeem(data.ticket,{Origin:"https://other.invalid"})).status).toBe(403);
  const parts=data.ticket.split(".");parts[2]=(parts[2][0]==="A"?"B":"A")+parts[2].slice(1);
  expect((await f.redeem(parts.join("."))).status).toBe(403);expect(f.trace.length).toBe(n);
  const both=await Promise.all([f.redeem(data.ticket),f.redeem(data.ticket)]);
  expect(both.map(x=>x.status).sort()).toEqual([200,409]);const download=both.find(x=>x.status===200)!;
  expect(download.headers.get("content-disposition")).toBe('attachment; filename="github-actions-100-300.zip"');
  expect(new Uint8Array(await download.arrayBuffer())).toEqual(bytes);
  const grant=await (await issue()).json() as any;expect((await f.call("/public/github-actions/session","DELETE",web)).status).toBe(204);
  const before=f.trace.length;expect((await f.redeem(grant.ticket)).status).toBe(401);expect(f.trace.length).toBe(before);
 });
 it("withholds final bytes on digest mismatch and releases the transfer slot",async()=>{
  const f=binary(),web=await f.create("web");f.env.PUBLIC_GITHUB_ACTIONS_BINARY_DOWNLOADS="true";f.setChecksum("sha256:"+"0".repeat(64));
  const corrupt=await f.call(route,"GET",web);expect(corrupt.status).toBe(200);await expect(corrupt.arrayBuffer()).rejects.toThrow();
  await vi.waitFor(()=>expect((f.counters.get("artifact-quota-v1") as {leases:unknown[]}).leases).toHaveLength(0));f.setChecksum(digest);const again=await f.call(route,"GET",web);expect(again.status).toBe(200);expect(new Uint8Array(await again.arrayBuffer())).toEqual(bytes);
 });
});

describe("E6 authenticated public security status",()=>{
 const web="/public/security/web",mcp="/public/security/mcp";
 it("distinguishes bridge authentication from provider and external client; denies wrong mode and revocation",async()=>{
  const f=fixture(),created=await (await f.call("/public/session","POST",undefined,input("alpha",circleA))).json() as any;
  const provider=vi.mocked(globalThis.fetch);provider.mockClear();f.dispatch.mockClear();
  const response=await f.call(web,"GET",created.webToken);expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const status=await response.json();expect(status).toMatchObject({schema:"public-security-v1",mode:"web",provider:"circleci",bridge_authentication:"verified_for_this_request",provider_connectivity:"not_checked",external_client_connection:"not_checked",retention:"temporary",expires_at:created.expiresAt,revocation_scope:"paired_session",quota_policy:{remaining:"not_disclosed"}});
  for(const secret of [circleA,created.webToken,created.mcpToken,"alpha"])expect(JSON.stringify(status)).not.toContain(secret);
  expect((await f.call(mcp,"GET",created.mcpToken)).status).toBe(200);
  expect((await f.call(mcp,"GET",created.webToken)).status).toBe(401);
  expect((await f.call(web,"GET",created.mcpToken)).status).toBe(401);
  expect((await f.call(web,"GET",created.webToken,undefined,"https://foreign.example")).status).toBe(403);
  expect((await f.call(web+"?extra=1","GET",created.webToken)).status).toBe(403);
  expect((await f.call(web,"POST",created.webToken,{})).status).toBe(405);
  expect((await f.call(web,"GET","circleci-web:"+circleA)).status).toBe(401);
  expect((await f.call("/public/session","DELETE",created.webToken)).status).toBe(204);
  expect((await f.call(web,"GET",created.webToken)).status).toBe(401);
  expect((await f.call(mcp,"GET",created.mcpToken)).status).toBe(401);
  expect(provider).not.toHaveBeenCalled();expect(f.dispatch).not.toHaveBeenCalled();
 });
 it("reports saved GitHub retention independently and checks mode, disabled flags and deletion without provider calls",async()=>{
  const f=fixture(),repo={repository:"Example/Forge",repositoryId:123,token:"github_pat_fixture_read_only",retain:true};
  f.env.PUBLIC_GITHUB_ACTIONS_ENABLED="true";f.env.PUBLIC_GITHUB_ACTIONS_MCP_ENABLED="true";f.env.PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED="true";
  const provider=vi.fn(async(raw:string)=>Response.json(new URL(raw).pathname.endsWith("/actions/runs")?{total_count:0,workflow_runs:[]}:{id:123,full_name:"Example/Forge"}));
  vi.stubGlobal("fetch",provider);
  const wp="/public/github-actions/web/connection",mp="/public/github-actions/mcp/connection";
  const w=await (await f.call(wp,"POST",undefined,repo)).json() as any,m=await (await f.call(mp,"POST",undefined,repo)).json() as any;
  provider.mockClear();
  const response=await f.call(web,"GET",w.webToken);expect(response.status).toBe(200);
  const status=await response.json();expect(status).toMatchObject({provider:"github-actions",mode:"web",retention:"until_deleted",expires_at:null,provider_expiry_verified:false,external_client_connection:"not_checked",revocation_scope:"this_connection"});
  for(const secret of [repo.token,repo.repository,w.webToken,m.mcpToken])expect(JSON.stringify(status)).not.toContain(secret);
  expect((await f.call(mcp,"GET",w.webToken)).status).toBe(401);
  expect((await f.call(web,"GET",m.mcpToken)).status).toBe(401);
  expect((await f.call(mcp,"GET",m.mcpToken)).status).toBe(200);
  f.env.PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED="false";
  expect((await f.call(web,"GET",w.webToken)).status).toBe(404);
  expect((await f.call(wp,"DELETE",w.webToken)).status).toBe(204);
  f.env.PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED="true";
  expect((await f.call(web,"GET",w.webToken)).status).toBe(401);
  expect((await f.call(mcp,"GET",m.mcpToken)).status).toBe(200);
  expect(provider).not.toHaveBeenCalled();expect(f.dispatch).not.toHaveBeenCalled();
 });
});

describe("E6 browser security center",()=>{
 const key="1".repeat(64)+"."+"2".repeat(64);
 const valid={schema:"public-security-v1",service:"znect-ci-bridge-public",mode:"web",provider:"circleci",permissions:"read-only",bridge_authentication:"verified_for_this_request",provider_connectivity:"not_checked",external_client_connection:"not_checked",provider_expiry_verified:false,retention:"temporary",expires_at:new Date(Date.now()+60000).toISOString(),revocation_scope:"paired_session",quota_policy:{scope:"shared_public_service",window:"utc_day",remaining:"not_disclosed",daily_limits:{setup:100,read:3000,manual:3000},artifact_limits:{dailyStarts:100,dailyBytes:24000000000,perOwnerDailyStarts:20,perOwnerDailyBytes:6000000000,concurrent:4,perOwnerConcurrent:1}}};
 function harness(mode="web"){
  type Node={value:string;hidden:boolean;disabled:boolean;checked:boolean;textContent:string;dataset:Record<string,string>;onclick?:()=>unknown;onchange?:()=>unknown;addEventListener:(type:string,handler:()=>void)=>void;click:()=>void;emit:(type:string)=>void};
  const nodes=new Map<string,Node>();
  const get=(id:string)=>{if(!nodes.has(id)){const listeners=new Map<string,(()=>void)[]>();const n:Node={value:"",hidden:false,disabled:false,checked:false,textContent:"",dataset:{},addEventListener(type,handler){listeners.set(type,[...(listeners.get(type)||[]),handler]);},emit(type){for(const f of listeners.get(type)||[])f();},click(){n.emit("click");n.onclick?.();}};nodes.set(id,n);}return nodes.get(id)!;};
  get("public-security").dataset.mode=mode;get("security-provider").value="circleci";get(mode==="web"?"token":"mcp-token").value=key;
  const request=vi.fn(async(_path:string,_init:RequestInit)=>Response.json({...valid,mode}));
  const win={addEventListener:()=>{},bridgeSetUiText:(n:Node,k:string)=>{n.textContent=k;}};
  runInNewContext(PUBLIC_SECURITY_SCRIPT,{document:{getElementById:get},window:win,fetch:request,AbortController,TextDecoder,Date,setTimeout,clearTimeout});
  return {get,request,check:()=>get("security-check").onclick?.(),revoke:()=>get("security-revoke").onclick?.()};
 }
 it("checks explicitly, confirms paired Web revocation, then verifies old-key denial",async()=>{
  const h=harness();expect(h.request).not.toHaveBeenCalled();await h.check();
  expect(h.request).toHaveBeenCalledTimes(1);expect(h.get("security-result").textContent).toContain("Provider and external AI client not checked.");
  expect(h.get("security-revoke").disabled).toBe(true);
  h.get("security-confirm").checked=true;h.get("security-confirm").onchange?.();expect(h.get("security-revoke").disabled).toBe(false);
  h.request.mockImplementationOnce(async()=>new Response(null,{status:204})).mockImplementationOnce(async()=>Response.json({error:"session_invalid_or_expired"},{status:401}));
  await h.revoke();
  expect(h.request.mock.calls.map(([path,init])=>[path,init.method])).toEqual([["/public/security/web","GET"],["/public/session","DELETE"],["/public/security/web","GET"]]);
  expect(h.get("security-message").textContent).toBe("Revocation confirmed; the old key is denied.");
  expect(h.get("security-result").textContent).not.toContain(key);
 });
 it("does not grant revocation for paired MCP or send direct PAT or stale authorization",async()=>{
  const h=harness("mcp");await h.check();expect(h.get("security-confirm-label").hidden).toBe(true);
  h.get("mcp-token").value="3".repeat(40);h.get("mcp-token").emit("input");await h.check();expect(h.request).toHaveBeenCalledTimes(1);
  h.get("mcp-token").value=key;h.get("mcp-token").emit("input");
  let finish!:(r:Response)=>void;h.request.mockImplementationOnce(()=>new Promise<Response>(resolve=>{finish=resolve;}));
  const pending=h.check();h.get("mcp-token").value="4".repeat(64);h.get("mcp-token").emit("input");finish(Response.json({...valid,mode:"mcp"}));await pending;
  expect(h.get("security-result").hidden).toBe(true);expect(h.get("security-revoke").disabled).toBe(true);
 });
 it("never revokes a different key assigned programmatically after verification",async()=>{
  const h=harness();await h.check();h.get("security-confirm").checked=true;h.get("security-confirm").onchange?.();
  h.get("token").value="5".repeat(64);await h.revoke();
  expect(h.request).toHaveBeenCalledTimes(1);expect(h.get("security-result").hidden).toBe(true);expect(h.get("security-revoke").disabled).toBe(true);
 });
 it("renders localized status controls in both pages without new credential input",()=>{
  for(const mode of ["web","mcp"] as const){
   const page=publicDashboard(mode,{saved:true});expect(page).toContain('id="public-security" data-mode="'+mode+'"');expect(page).toContain('data-ui-text="Security center"');expect(page).toContain('id="security-revoke" disabled');expect(page).toContain('value="github-actions"');
  }
 });
});

it("preserves public session routing and catalog clearing after private security helper integration",()=>{
 for(const mode of ["web","mcp"] as const){
  const html=publicDashboard(mode,{saved:true});expect(html).toContain('id="private-security" data-enabled="false" hidden');
  expect(html).not.toContain('credentials:remembered?"same-origin":"omit"');
  expect(html).not.toContain('credentials:sessionActive?"same-origin":"omit"');
 }
 expect(publicDashboard("mcp")).toContain('function disconnect(){privateSecurity.reset();var n=get("public-catalog-status");if(n){n.hidden=true;n.textContent="";}invalidate();');
});


it("keeps the Security Center same-origin gateway credential mode without treating cookies as Bridge auth",()=>{
 expect(PUBLIC_SECURITY_SCRIPT).toContain('headers:{Authorization:"Bearer "+key,Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",referrerPolicy:"no-referrer"');
});


describe("E6 OAuth atomic admission",()=>{
 it("claims a grant code only once, separates consent and code claims, expires bounded records",async()=>{
  const f=fixture(),ns=f.env.PUBLIC_QUOTA_STORE,stub=ns.get(ns.idFromName("public-oauth-v1")),id="5".repeat(64),now=Date.now();
  const claim=(kind:string,value=id)=>stub.fetch("https://public-quota/"+kind,{method:"POST",body:JSON.stringify({id:value})});
  const simultaneous=await Promise.all(Array.from({length:8},()=>claim("oauth-code-claim")));
  expect(simultaneous.map(r=>r.status).sort()).toEqual([204,409,409,409,409,409,409,409]);
  expect((await claim("oauth-consent-claim")).status).toBe(204);
  expect((await claim("oauth-code-claim","not-hex")).status).toBe(400);
  vi.spyOn(Date,"now").mockReturnValue(now+661000);
  expect((await claim("oauth-code-claim")).status).toBe(204);
  expect((await claim("oauth-consent-claim")).status).toBe(204);
 });
 it("keeps the conservative daily OAuth mutation ceiling independent of CI read quota",async()=>{
  const f=fixture(),ns=f.env.PUBLIC_QUOTA_STORE,stub=ns.get(ns.idFromName("public-oauth-v1"));
  const invoke=(kind:string)=>stub.fetch("https://public-quota/"+kind,{method:"POST"});
  for(let i=0;i<48;i++)expect((await invoke("oauth-mutation")).status).toBe(204);
  expect((await invoke("oauth-mutation")).status).toBe(429);expect((await invoke("oauth-read")).status).toBe(204);expect((await invoke("read")).status).toBe(204);
 });
});


describe("E6 OAuth client allowlist hint",()=>{
 it("selects only allowed exact client IDs and never permits conflicting assertion identities",async()=>{
  const {allowedOAuthClient}=await import("../src/oauth-client-policy");
  const id="https://chatgpt.com/oauth/client.json",clients=new Set([id]),type="urn:ietf:params:oauth:client-assertion-type:jwt-bearer";
  const token=(iss:string,sub=iss)=>Buffer.from('{"alg":"ES256"}').toString("base64url")+"."+Buffer.from(JSON.stringify({iss,sub})).toString("base64url")+".fake";
  const values=(assertion:string,client?:string)=>new URLSearchParams({client_assertion:assertion,client_assertion_type:type,...(client===undefined?{}:{client_id:client})});
  expect(allowedOAuthClient(new URLSearchParams({client_id:id}),clients)).toBe(id);
  expect(allowedOAuthClient(values(token(id)),clients)).toBe(id);
  expect(allowedOAuthClient(values(token(id),id),clients)).toBe(id);
  for(const form of [values(token("https://foreign.example/client")),values(token(id,"other")),values(token(id),"https://foreign.example/client"),values("not-a-jwt"),new URLSearchParams("client_id="+encodeURIComponent(id)+"&client_id="+encodeURIComponent(id)),new URLSearchParams({client_id:id,client_secret:"fake"})])expect(allowedOAuthClient(form,clients)).toBeNull();
 });
});

it("shares Necromantis with public landing and both provider dashboards",()=>{
 for(const page of [publicLanding(),publicDashboard("web"),publicDashboard("mcp")]){
  for(const name of ["angelus","daimon","necromantis"])expect(page).toContain('<option value="'+name+'">');
  expect(page).toContain('--author-primary:#a3da79');
  expect(page).toContain('--author-secondary:#d5cdb0');
 }
});


describe("isolated public full-run export",()=>{
 it("binds two real session-router identities to independent provider projects and one quota start per report",async()=>{
  const f=fixture(),env={...f.env,PUBLIC_READ_LIMITER:{limit:async()=>({success:true})},PUBLIC_FULL_LOG_EXPORTS:"true"};
  const request=(path:string,method="GET",token?:string,data?:unknown)=>publicWorker.fetch(new Request(host+path,{method,headers:{Origin:host,...(token?{Authorization:"Bearer "+token}:{}),...(data?{"content-type":"application/json"}:{})},...(data?{body:JSON.stringify(data)}:{})}),env,{} as any);
  const a=await (await request("/public/session","POST",undefined,input("alpha",circleA))).json() as any,b=await (await request("/public/session","POST",undefined,input("beta",circleB))).json() as any;
  expect(a.webToken).toBeTruthy();expect(b.webToken).toBeTruthy();
  const id=(n:number)=>"123e4567-e89b-42d3-a456-"+String(n).padStart(12,"0");
  const calls:{token:string;path:string}[]=[];
  vi.stubGlobal("fetch",vi.fn(async(raw:string,init?:RequestInit)=>{
   const u=new URL(raw),token=new Headers(init?.headers).get("authorization")?.replace(/^Bearer /,"")??"";
   expect([circleA,circleB]).toContain(token);const a=token===circleA,base=a?100:200,pid=id(base),rid=id(base+1),wid=id(base+2),jid=id(base+3);
   const p=u.pathname;calls.push({token,path:p});
   const run={id:rid,references:{project:{id:pid}},attributes:{phase:"ended",current_outcome:"success"}};
   const job={id:jid,references:{project:{id:pid},workflow:{id:wid}},attributes:{name:"build",phase:"completed",outcome:"success"}};
   if(p==="/api/v3/projects")return Response.json({data:[{id:pid,attributes:{slug:"gh/example/"+(a?"alpha":"beta")}}]});
   if(p==="/api/v3/runs")return Response.json({data:[run],page:{next:null}});
   if(p==="/api/v3/runs/"+rid)return Response.json({data:run});
   if(p==="/api/v3/workflows")return Response.json({data:[{id:wid,references:{run:{id:rid}},attributes:{name:"build"}}],page:{next:null}});
   if(p==="/api/v3/jobs")return Response.json({data:[job],page:{next:null}});
   if(p==="/api/v3/jobs/"+jid)return Response.json({data:{...job,attributes:{...job.attributes,parallel_executions:[[{name:"build",num:0,phase:"completed",type:"run",outcome:"success"}]]}}});
   if(p==="/api/v3/jobs/"+jid+"/stdout")return new Response((a?"alpha-only":"beta-only")+" "+token+" "+(a?keysA:keysB)+"\n");
   if(p==="/api/v3/jobs/"+jid+"/stderr"||p==="/api/v3/jobs/"+jid+"/tests")return new Response("");
   if(p==="/api/v3/jobs/"+jid+"/artifacts")return Response.json({data:[],page:{next:null}});
   throw Error("unexpected or foreign provider call");
  }));
  const keysA=a.webToken,keysB=b.webToken,route=(base:number)=>"/api/v1/runs/"+id(base+1)+"/report-export?project_id=project-1&connection_id=circleci";
  const info=await (await request("/api/v1/bridge","GET",keysA)).json();expect(info).toMatchObject({full_run_export:{one_lease_per_report:true}});
  expect((await request(route(100),"GET",a.mcpToken)).status).toBe(401);
  for(const [key,base,own,other] of [[keysA,100,"alpha-only","beta-only"],[keysB,200,"beta-only","alpha-only"]] as const){
   const response=await request(route(base),"GET",key);expect(response.status).toBe(200);
   const body=await response.text();expect(body).toContain(own);expect(body).not.toContain(other);expect(body).not.toContain(key);expect(body).not.toContain(circleA);expect(body).not.toContain(circleB);
   expect(JSON.parse(body)).toMatchObject({run_id:id(base+1),status:"observed_collection_complete",coverage:{jobs_read:1,streams_read:2}});
  }
  const quota=f.counters.get("artifact-quota-v1") as {global:{starts:number};leases:unknown[]};
  expect(quota.global.starts).toBe(2);expect(quota.leases).toHaveLength(0);
  const before=calls.length,foreign=await request(route(200),"GET",keysA);expect(foreign.ok).toBe(false);expect(foreign.headers.get("x-znect-report-sha256")).toBeNull();expect(calls.slice(before).every(x=>x.token===circleA&&!/\/(?:stdout|stderr)$/.test(x.path))).toBe(true);
  expect((await request("/public/session","DELETE",keysA)).status).toBe(204);
  expect((await request(route(100),"GET",keysA)).status).toBe(401);
 });
});
