import { afterEach,describe,expect,it,vi } from "vitest";
import { normalizeRepository,normalizeCircleProject,validateSetup,validateUpdate,seal,unseal,resolveSetup,setupEnabled,SetupConfigurationStore } from "../src/managed-setup";
import worker from "../src/standard";
const admin="a".repeat(48),web="b".repeat(48),mcp="c".repeat(48),circle="fixture-circle-token";
const row={name:"My App",repository:"https://github.com/example/app",circleProject:"https://app.circleci.com/pipelines/github/example/app"};
const input={circleToken:circle,webToken:web,projects:[row]};
const host="https://bridge.example";
function envFixture(){
 let stored:string|null=null;
 const stub={fetch:vi.fn(async(_url:string,init?:RequestInit)=>{
  if(init?.method==="POST"){if(stored!==null)return new Response(null,{status:409});stored=String(init.body);return new Response(null,{status:201});}
  if(init?.method==="PUT"){
   if(stored===null)return new Response(null,{status:409});
   const body=JSON.parse(String(init.body)),old=stored;
   const revision=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(old))),v=>v.toString(16).padStart(2,"0")).join("");
   if(body.expected!==revision||stored!==old)return new Response(null,{status:409});
   stored=JSON.stringify(body.envelope);return new Response(null,{status:204});
  }
  return stored===null?new Response(null,{status:404}):new Response(stored,{headers:{"content-type":"application/json"}});
 })};
 const env={ZNECT_SETUP_ADMIN_TOKEN:admin,SETUP_STORE:{idFromName:()=>1,get:()=>stub} as any,API_RATE_LIMITER:{limit:async()=>({success:true})},EVENT_STORE:undefined as any,CIRCLECI_TOKEN:"",WEB_ACCESS_TOKEN:"",CIRCLECI_WEBHOOK_SECRET:""};
 return {env,stub,stored:()=>stored};
}
const post=(payload:unknown=input,token=admin,origin=host)=>new Request(host+"/setup/complete",{method:"POST",headers:{Origin:origin,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(payload)});
function provider(){
 const f=vi.fn(async(raw:string|URL|Request,init?:RequestInit)=>{
  const u=new URL(String(raw));expect(u.origin).toBe("https://circleci.com");expect(init?.method??"GET").toBe("GET");
  expect(new Headers(init?.headers).get("authorization")).toBe("Bearer "+circle);
  if(u.pathname==="/api/v3/projects")return Response.json({data:[{id:"123e4567-e89b-42d3-a456-426614174001",attributes:{slug:u.searchParams.get("filter[slug]")}}]});
  if(u.pathname==="/api/v3/runs")return Response.json({data:[],page:{next:null}});
  throw Error("unexpected provider path");
 });
 vi.stubGlobal("fetch",f);return f;
}
afterEach(()=>vi.unstubAllGlobals());
describe("protected first-run setup",()=>{
 it("normalizes exact links and refuses arbitrary URLs and mismatched repositories",()=>{
  expect(normalizeRepository(row.repository)).toBe("example/app");
  expect(normalizeCircleProject(row.circleProject)).toBe("gh/example/app");
  expect(normalizeCircleProject("circleci/opaque-org/opaque-project")).toBe("circleci/opaque-org/opaque-project");
  for(const s of ["https://evil.example/pipelines/github/example/app","https://app.circleci.com/pipelines","https://app.circleci.com/pipelines/github/example/app/123"])expect(()=>normalizeCircleProject(s)).toThrow();
  expect(()=>validateSetup({...input,projects:[{...row,circleProject:"gh/example/other"}]},false,admin)).toThrow();
  expect(()=>validateSetup({...input,webToken:admin},false,admin)).toThrow();
  expect(()=>validateSetup({...input,projects:[row,row]},false,admin)).toThrow();
 });
 it("encrypts with randomized authenticated encryption and rejects wrong key",async()=>{
  const config=validateSetup({...input,mcpToken:mcp},true,admin);
  const x=await seal(config,admin),y=await seal(config,admin);
  expect(x.iv).not.toBe(y.iv);expect(JSON.stringify(x)).not.toContain(circle);
  expect(await unseal(x,admin)).toEqual(config);
  await expect(unseal(x,"z".repeat(48))).rejects.toThrow();
 });
 it("does not touch existing env configuration or enable without explicit setup secret",async()=>{
  const f=envFixture();const env={...f.env,CIRCLECI_TOKEN:circle,WEB_ACCESS_TOKEN:web,ZNECT_PROJECT_REGISTRY:validateSetup(input,false,admin).ZNECT_PROJECT_REGISTRY};
  expect(setupEnabled(env)).toBe(false);expect(setupEnabled({...f.env,ZNECT_SETUP_ADMIN_TOKEN:undefined})).toBe(false);
  expect(setupEnabled({...f.env,ZNECT_PROJECT_REGISTRY_PART_01:"old"})).toBe(false);
  expect((await resolveSetup(new Request(host+"/setup"),env,false)).response?.status).toBe(404);
  expect((await resolveSetup(new Request(host+"/"),env,false)).env).toBe(env);
  expect(f.stub.fetch).not.toHaveBeenCalled();
 });
 it("redirects first run, blocks anonymous and cross-origin writes, verifies all projects before saving",async()=>{
  const f=envFixture(),net=provider();
  const first=await worker.fetch(new Request(host+"/"),f.env,{} as any);
  expect(first.status).toBe(303);expect(first.headers.get("location")).toBe(host+"/setup");
  const page=await worker.fetch(new Request(host+"/setup"),f.env,{} as any);
  expect(await page.text()).toContain("setup-complete");
  expect((await worker.fetch(post(input,"x".repeat(48)),f.env,{} as any)).status).toBe(401);
  expect((await worker.fetch(post(input,admin,"https://evil.example"),f.env,{} as any)).status).toBe(403);
  expect(net).not.toHaveBeenCalled();expect(f.stored()).toBeNull();
  const success=await worker.fetch(post({...input,projects:[row,{name:"Other",repository:"https://github.com/example/other",circleProject:"gh/example/other"}]}),f.env,{} as any);
  expect(success.status).toBe(201);expect(await success.json()).toEqual({configured:true,next:"/"});
  expect(net).toHaveBeenCalledTimes(4);expect(f.stored()).not.toContain(circle);expect(f.stored()).not.toContain(web);
  const listed=await worker.fetch(new Request(host+"/api/v1/projects",{headers:{Authorization:"Bearer "+web}}),f.env,{} as any);
  expect(listed.status).toBe(200);const body=await listed.text();expect(body).toContain("project-2");expect(body).not.toContain(circle);
  expect((await worker.fetch(post(),f.env,{} as any)).status).toBe(409);
  expect((await worker.fetch(new Request(host+"/"),f.env,{} as any)).status).toBe(200);
 });
 it("does not save on upstream failure",async()=>{
  const f=envFixture();vi.stubGlobal("fetch",vi.fn(async()=>new Response(null,{status:401})));
  expect((await worker.fetch(post(),f.env,{} as any)).status).toBe(422);
  expect(f.stored()).toBeNull();
 });
});

describe("managed configuration edits",()=>{
 it("preserves IDs and credentials, verifies only changed projects, requires explicit removal",()=>{
  const config=validateSetup({...input,projects:[row,{name:"Other",repository:"https://github.com/example/other",circleProject:"gh/example/other"}]},false,admin);
  const p={...row,id:"project-1",name:"New name"};
  expect(()=>validateUpdate({projects:[p],removeIds:[]},false,admin,config)).toThrow("explicit_removal_required");
  const updated=validateUpdate({projects:[p],removeIds:["project-2"],webToken:"q".repeat(48)},false,admin,config);
  expect(updated.config.CIRCLECI_TOKEN).toBe(circle);expect(updated.config.WEB_ACCESS_TOKEN).toBe("q".repeat(48));
  expect(JSON.parse(updated.config.ZNECT_PROJECT_REGISTRY).projects[0].id).toBe("project-1");expect(updated.verify).toHaveLength(0);
  const added=validateUpdate({projects:[p,{name:"New",repository:"https://github.com/example/new",circleProject:"gh/example/new"}],removeIds:["project-2"]},false,admin,config);
  expect(added.verify).toHaveLength(1);expect(added.verify[0].id).not.toBe("project-2");
 });
 it("refuses arbitrary project IDs and mismatched or reused tokens",()=>{
  const config=validateSetup(input,false,admin);
  for(const body of [{projects:[{...row,id:"invented"}],removeIds:[]},{projects:[{...row,id:"project-1"}],removeIds:[],webToken:admin}])expect(()=>validateUpdate(body,false,admin,config)).toThrow();
 });
 it("does not expose existing tokens through configuration read",async()=>{
  const f=envFixture();provider();await worker.fetch(post(),f.env,{} as any);
  const request=(token:string)=>new Request(host+"/setup/manage/read",{method:"POST",headers:{Origin:host,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:"{}"});
  expect((await worker.fetch(request(web),f.env,{} as any)).status).toBe(401);
  const r=await worker.fetch(request(admin),f.env,{} as any);expect(r.status).toBe(200);const body=await r.text();
  expect(body).not.toContain(circle);expect(body).not.toContain(web);expect(body).not.toContain(admin);expect(JSON.parse(body).projects[0].id).toBe("project-1");
 });
});

describe("admin-only project discovery",()=>{
 const orgId="123e4567-e89b-42d3-a456-426614174010",projectA="123e4567-e89b-42d3-a456-426614174011",projectB="123e4567-e89b-42d3-a456-426614174012";
 const discovery=(value:unknown,token=admin,origin=host)=>new Request(host+"/setup/discover",{method:"POST",headers:{Origin:origin,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(value)});
 it("lists visible orgs and follows project cursors without registering or leaking credentials",async()=>{
  const f=envFixture(),net=vi.fn(async(raw:string|URL|Request,init?:RequestInit)=>{
   const u=new URL(String(raw));expect(u.origin).toBe("https://circleci.com");expect(init?.method).toBe("GET");if(u.pathname==="/api/v2/me/collaborations"){expect(new Headers(init?.headers).get("circle-token")).toBe(circle);return Response.json([]);}expect(new Headers(init?.headers).get("authorization")).toBe("Bearer "+circle);
   if(u.pathname==="/api/v3/orgs"){if(u.searchParams.has("filter[slug]"))expect(u.searchParams.get("filter[slug]")).toBe("gh/example");return Response.json({data:[{id:orgId,attributes:{slug:"github/example",name:"Example",secret:circle}}],page:{next:null}});}
   expect(u.pathname).toBe("/api/v3/projects");expect(u.searchParams.get("filter[org_id]")).toBe(orgId);
   if(!u.searchParams.get("page[cursor]"))return Response.json({data:[{id:projectA,attributes:{slug:"gh/example/app",name:"App"}}],page:{next:"next+opaque"}});
   expect(u.searchParams.get("page[cursor]")).toBe("next+opaque");
   return Response.json({data:[{id:projectB,attributes:{slug:"circleci/org/project",name:"Other"}}],page:{next:null}});
  });vi.stubGlobal("fetch",net);
  expect((await worker.fetch(discovery({circleToken:circle},web),f.env,{} as any)).status).toBe(401);
  expect((await worker.fetch(discovery({circleToken:circle},admin,"https://evil.test"),f.env,{} as any)).status).toBe(403);
  expect((await worker.fetch(discovery({circleToken:circle,organization:"https://evil.test"}),f.env,{} as any)).status).toBe(400);
  expect(net).not.toHaveBeenCalled();
  const found=await worker.fetch(discovery({circleToken:circle,organization:"https://app.circleci.com/pipelines/github/example"}),f.env,{} as any);
  expect(found.status).toBe(200);expect(await found.json()).toEqual({organizations:[{id:orgId,name:"Example",slug:"github/example"}],projects:[],complete:true});
  const result=await worker.fetch(discovery({circleToken:circle,orgId}),f.env,{} as any);expect(result.status).toBe(200);
  const raw=await result.text();expect(raw).not.toContain(circle);expect(JSON.parse(raw).projects).toEqual([{id:projectA,name:"App",circleProject:"gh/example/app",repository:"https://github.com/example/app"},{id:projectB,name:"Other",circleProject:"circleci/org/project",repository:""}]);
  expect(net).toHaveBeenCalledTimes(4);expect(f.stored()).toBeNull();
  const denied=await worker.fetch(discovery({circleToken:circle,orgId:projectA}),f.env,{} as any);expect(denied.status).toBe(422);
 });
 it("rejects repeating cursors rather than looping",async()=>{
  const f=envFixture();let i=0;
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({data:[{id:i++?projectB:orgId,attributes:{name:"Org"}}],page:{next:"repeat"}})));
  expect((await worker.fetch(discovery({circleToken:circle}),f.env,{} as any)).status).toBe(422);
  expect(i).toBe(2);expect(f.stored()).toBeNull();
 });
});

describe("discovery real-world compatibility",()=>{
 it("uses the supplied Pipelines organization slug preserving case and accepts terminal project pages without a cursor",async()=>{
  const f=envFixture(),org="123e4567-e89b-42d3-a456-426614174020",id="123e4567-e89b-42d3-a456-426614174021";
  const request=(body:unknown)=>new Request(host+"/setup/discover",{method:"POST",headers:{Origin:host,Authorization:"Bearer "+admin,"Content-Type":"application/json"},body:JSON.stringify(body)});
  vi.stubGlobal("fetch",vi.fn(async(raw:string)=>{
   const u=new URL(raw);
   if(u.pathname==="/api/v3/orgs"){expect(u.searchParams.get("filter[slug]")).toBe("gh/Example");return Response.json({data:[{id:org,attributes:{slug:"github/Example",name:"Example"}}]});}
   expect(u.searchParams.get("filter[org_id]")).toBe(org);
   return Response.json({data:[{id,attributes:{slug:"gh/Example/build",name:"Build"}}]});
  }));
  const r=await worker.fetch(request({circleToken:circle,organization:"https://app.circleci.com/pipelines/github/Example?useNewPipelines=true",orgId:org}),f.env,{} as any);
  expect(r.status).toBe(200);expect(await r.json()).toMatchObject({complete:true,projects:[{id,circleProject:"gh/Example/build"}]});expect(f.stored()).toBeNull();
 });
 it("returns only safe status and stage when CircleCI rejects the token",async()=>{
  const f=envFixture();
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(circle,{status:401})));
  const r=await worker.fetch(new Request(host+"/setup/discover",{method:"POST",headers:{Origin:host,Authorization:"Bearer "+admin,"Content-Type":"application/json"},body:JSON.stringify({circleToken:circle})}),f.env,{} as any);
  expect(r.status).toBe(422);expect(await r.json()).toEqual({error:"circleci_token_invalid",stage:"organizations",upstream_status:401});
 });
});

describe("collaboration discovery fallback",()=>{
 it("finds a legacy organization even when v3 returns an empty organization list",async()=>{
  const f=envFixture(),org="123e4567-e89b-42d3-a456-426614174030",project="123e4567-e89b-42d3-a456-426614174031";
  const request=(body:unknown)=>new Request(host+"/setup/discover",{method:"POST",headers:{Origin:host,Authorization:"Bearer "+admin,"Content-Type":"application/json"},body:JSON.stringify(body)});
  const net=vi.fn(async(raw:string,init?:RequestInit)=>{
   const u=new URL(raw);expect(u.origin).toBe("https://circleci.com");expect(init?.method).toBe("GET");
   if(u.pathname==="/api/v3/orgs")return Response.json({data:[],page:{next:null}});
   if(u.pathname==="/api/v2/me/collaborations"){
    expect(new Headers(init?.headers).get("circle-token")).toBe(circle);
    return Response.json([{id:org,slug:"github/Example",name:"Example",avatar_url:"https://example.test/"+circle}]);
   }
   expect(u.pathname).toBe("/api/v3/projects");expect(u.searchParams.get("filter[org_id]")).toBe(org);
   return Response.json({data:[{id:project,attributes:{slug:"gh/Example/build",name:"Build"}}]});
  });vi.stubGlobal("fetch",net);
  const input={circleToken:circle,organization:"https://app.circleci.com/pipelines/github/Example?useNewPipelines=true"};
  const first=await worker.fetch(request(input),f.env,{} as any);expect(first.status).toBe(200);expect(await first.json()).toMatchObject({organizations:[{id:org,name:"Example",slug:"github/Example"}]});
  const result=await worker.fetch(request({...input,orgId:org}),f.env,{} as any);expect(result.status).toBe(200);
  const raw=await result.text();expect(raw).not.toContain(circle);expect(JSON.parse(raw)).toMatchObject({projects:[{id:project,circleProject:"gh/Example/build"}]});expect(f.stored()).toBeNull();expect(net).toHaveBeenCalledTimes(5);
 });
});

describe("missing project slugs in live catalog",()=>{
 it("recovers classic GitHub slugs only when an exact lookup matches the listed project UUID",async()=>{
  const f=envFixture(),org="123e4567-e89b-42d3-a456-426614174040",a="123e4567-e89b-42d3-a456-426614174041",b="123e4567-e89b-42d3-a456-426614174042";
  const request=new Request(host+"/setup/discover",{method:"POST",headers:{Origin:host,Authorization:"Bearer "+admin,"Content-Type":"application/json"},body:JSON.stringify({circleToken:circle,orgId:org})});
  const net=vi.fn(async(raw:string,init?:RequestInit)=>{
   const u=new URL(raw);expect(u.origin).toBe("https://circleci.com");expect(init?.method).toBe("GET");
   if(u.pathname==="/api/v3/orgs")return Response.json({data:[{id:org,attributes:{slug:"github/Example",name:"Example"}}]});
   if(u.pathname.startsWith("/api/v2/project/"))return new Response(null,{status:404});
   if(u.pathname.startsWith("/api/v3/projects/"))return Response.json({data:{id:u.pathname.split("/").pop(),attributes:{name:"No slug"}}});
   const slug=u.searchParams.get("filter[slug]");
   if(slug)return Response.json({data:[{id:a,attributes:{}}]}); // The second name intentionally resolves to a different UUID.
   expect(u.searchParams.get("filter[org_id]")).toBe(org);
   return Response.json({data:[{id:a,attributes:{name:"build"}},{id:b,attributes:{name:"other"}}]});
  });vi.stubGlobal("fetch",net);
  const response=await worker.fetch(request,f.env,{} as any);expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({complete:true,projects:[{id:a,name:"build",circleProject:"gh/Example/build",repository:"https://github.com/Example/build"},{id:b,name:"other",circleProject:"",repository:""}]});
  expect(f.stored()).toBeNull();
 });
});

describe("real catalog without organization or project slugs",()=>{
 it("selects only the UUID-matched canonical v2 project even when the org list omits its slug",async()=>{
  const f=envFixture(),org="123e4567-e89b-42d3-a456-426614174050",id="123e4567-e89b-42d3-a456-426614174051";
  const request=new Request(host+"/setup/discover",{method:"POST",headers:{Origin:host,Authorization:"Bearer "+admin,"Content-Type":"application/json"},body:JSON.stringify({circleToken:circle,orgId:org})});
  vi.stubGlobal("fetch",vi.fn(async(raw:string,init?:RequestInit)=>{
   const u=new URL(raw);expect(u.origin).toBe("https://circleci.com");expect(init?.method).toBe("GET");
   if(u.pathname==="/api/v3/orgs")return Response.json({data:[{id:org,attributes:{name:"Example"}}]});
   if(u.pathname==="/api/v3/projects/"+id)return Response.json({data:{id,attributes:{name:"build"}}});
   if(u.pathname==="/api/v3/projects")return Response.json({data:[{id,attributes:{name:"build"}}]});
   expect(u.pathname).toBe("/api/v2/project/gh/Example/build");expect(new Headers(init?.headers).get("circle-token")).toBe(circle);
   return Response.json({id,slug:"github/Example/build",organization_id:org,vcs_info:{vcs_url:"https://github.com/Example/build"}});
  }));
  const r=await worker.fetch(request,f.env,{} as any);expect(r.status).toBe(200);
  expect(await r.json()).toMatchObject({complete:true,projects:[{id,name:"build",circleProject:"github/Example/build",repository:"https://github.com/Example/build"}]});expect(f.stored()).toBeNull();
 });
});

it("identifies which project and read stage failed without exposing provider response or tokens",async()=>{
 const f=envFixture();let n=0;
 vi.stubGlobal("fetch",vi.fn(async(raw:string)=>{
  const u=new URL(raw);
  if(u.pathname==="/api/v3/projects")return Response.json({data:[{id:"123e4567-e89b-42d3-a456-426614174001",attributes:{slug:u.searchParams.get("filter[slug]")}}]});
  if(++n===1)return Response.json({data:[],page:{next:null}});
  return new Response(circle,{status:403});
 }));
 const r=await worker.fetch(post({...input,projects:[row,{name:"Other",repository:"https://github.com/example/other",circleProject:"gh/example/other"}]}),f.env,{} as any);
 expect(r.status).toBe(422);expect(await r.json()).toEqual({error:"circleci_access_denied",project_number:2,stage:"runs",upstream_status:403});expect(f.stored()).toBeNull();
});

describe("organization catalog access fallback",()=>{
 const org="123e4567-e89b-42d3-a456-426614174060",project="123e4567-e89b-42d3-a456-426614174061";
 const request=(body:unknown)=>new Request(host+"/setup/discover",{method:"POST",headers:{Origin:host,Authorization:"Bearer "+admin,"Content-Type":"application/json"},body:JSON.stringify(body)});
 it.each([403,404])("recovers an authorized legacy organization when v3 returns %s",async(status)=>{
  const f=envFixture();
  const net=vi.fn(async(raw:string,init?:RequestInit)=>{
   const u=new URL(raw);expect(u.origin).toBe("https://circleci.com");expect(init?.method).toBe("GET");
   if(u.pathname==="/api/v3/orgs")return new Response(circle,{status});
   if(u.pathname==="/api/v2/me/collaborations"){
    expect(new Headers(init?.headers).get("circle-token")).toBe(circle);
    return Response.json([{id:org,slug:"github/Example",name:"Example"}]);
   }
   expect(u.pathname).toBe("/api/v3/projects");expect(u.searchParams.get("filter[org_id]")).toBe(org);
   return Response.json({data:[{id:project,attributes:{slug:"gh/Example/build",name:"Build"}}]});
  });vi.stubGlobal("fetch",net);
  const first=await worker.fetch(request({circleToken:circle}),f.env,{} as any);
  expect(first.status).toBe(200);expect(await first.json()).toMatchObject({organizations:[{id:org}],complete:false});
  const result=await worker.fetch(request({circleToken:circle,orgId:org}),f.env,{} as any);
  expect(result.status).toBe(200);const raw=await result.text();expect(raw).not.toContain(circle);
  expect(JSON.parse(raw)).toMatchObject({projects:[{id:project,circleProject:"gh/Example/build"}]});
  expect(f.stored()).toBeNull();expect(net).toHaveBeenCalledTimes(5);
 });
 it.each([401,429])("does not fall back after authentication or rate-limit status %s",async(status)=>{
  const f=envFixture(),net=vi.fn(async()=>new Response(circle,{status}));vi.stubGlobal("fetch",net);
  const r=await worker.fetch(request({circleToken:circle}),f.env,{} as any);
  expect(r.status).toBe(status===429?429:422);expect(net).toHaveBeenCalledTimes(1);expect(await r.text()).not.toContain(circle);expect(f.stored()).toBeNull();
 });
 it("preserves the original authorization failure when v2 reveals no matching organization",async()=>{
  const f=envFixture(),net=vi.fn(async(raw:string)=>new URL(raw).pathname==="/api/v3/orgs"?new Response(circle,{status:403}):Response.json([]));vi.stubGlobal("fetch",net);
  const r=await worker.fetch(request({circleToken:circle,organization:"gh/Example"}),f.env,{} as any);
  expect(r.status).toBe(422);expect(await r.json()).toEqual({error:"circleci_access_denied",stage:"organizations",upstream_status:403});expect(net).toHaveBeenCalledTimes(2);expect(f.stored()).toBeNull();
 });
});

describe("managed save and reconnect acceptance",()=>{
 const call=(path:string,body:unknown,token=admin)=>new Request(host+path,{method:"POST",headers:{Origin:host,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)});
 const readProjects=(token:string)=>new Request(host+"/api/v1/projects",{headers:{Authorization:"Bearer "+token}});
 it("saves an added project, preserves existing access, rejects a stale edit and revokes replaced web access",async()=>{
  const f=envFixture(),net=provider();
  expect((await worker.fetch(post(),f.env,{} as any)).status).toBe(201);
  const old=await (await worker.fetch(call("/setup/manage/read",{}),f.env,{} as any)).json() as any;
  const changes={revision:old.revision,projects:[...old.projects,{name:"Other",repository:"https://github.com/example/other",circleProject:"gh/example/other"}],removeIds:[]};
  const result=await worker.fetch(call("/setup/manage/save",changes),f.env,{} as any);
  expect(result.status).toBe(200);expect(await result.json()).toEqual({configured:true,next:"/"});
  expect(net).toHaveBeenCalledTimes(4);
  const latest=await (await worker.fetch(call("/setup/manage/read",{}),f.env,{} as any)).json() as any;
  expect(latest.revision).not.toBe(old.revision);expect(latest.projects).toHaveLength(2);expect(latest.projects[0].id).toBe(old.projects[0].id);
  expect((await worker.fetch(readProjects(web),f.env,{} as any)).status).toBe(200);
  expect((await worker.fetch(call("/setup/manage/save",changes),f.env,{} as any)).status).toBe(409);
  expect((await worker.fetch(call("/setup/manage/save",{revision:latest.revision,projects:latest.projects,removeIds:[],webToken:"q".repeat(48)},web),f.env,{} as any)).status).toBe(401);
  expect((await worker.fetch(call("/setup/manage/save",{revision:latest.revision,projects:latest.projects,removeIds:[],webToken:"q".repeat(48)}),f.env,{} as any)).status).toBe(200);
  expect((await worker.fetch(readProjects(web),f.env,{} as any)).status).toBe(401);
  expect((await worker.fetch(readProjects("q".repeat(48)),f.env,{} as any)).status).toBe(200);
  expect(net).toHaveBeenCalledTimes(4);
  for(const secret of [circle,web,admin,"q".repeat(48)])expect(f.stored()).not.toContain(secret);
 });
 it("keeps the previous saved configuration if a newly added project fails verification",async()=>{
  const f=envFixture();provider();expect((await worker.fetch(post(),f.env,{} as any)).status).toBe(201);
  const previous=f.stored(),old=await (await worker.fetch(call("/setup/manage/read",{}),f.env,{} as any)).json() as any;
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(null,{status:403})));
  const response=await worker.fetch(call("/setup/manage/save",{revision:old.revision,projects:[...old.projects,{name:"Denied",repository:"https://github.com/example/denied",circleProject:"gh/example/denied"}],removeIds:[]}),f.env,{} as any);
  expect(response.status).toBe(422);expect(f.stored()).toBe(previous);
  expect((await worker.fetch(readProjects(web),f.env,{} as any)).status).toBe(200);
 });
});


describe("exact organization and bounded project discovery",()=>{
 const org="123e4567-e89b-42d3-a456-426614174070";
 const request=(body:unknown)=>new Request(host+"/setup/discover",{method:"POST",headers:{Origin:host,Authorization:"Bearer "+admin,"Content-Type":"application/json"},body:JSON.stringify(body)});
 it("accepts a project Pipelines URL and the exact filtered organization with omitted slug",async()=>{
   const f=envFixture();vi.stubGlobal("fetch",vi.fn(async(raw:string)=>{const u=new URL(raw);expect(u.searchParams.get("filter[slug]")).toBe("circleci/OrgABC");return Response.json({data:[{id:org,attributes:{name:"Example"}}],page:{next:null}});}));
   const response=await worker.fetch(request({circleToken:circle,organization:"https://app.circleci.com/pipelines/circleci/OrgABC/ProjectABC?branch=main"}),f.env,{} as any);
   expect(response.status).toBe(200);expect(await response.json()).toMatchObject({organizations:[{id:org,slug:"circleci/OrgABC"}],complete:true});
 });
 it("does not match opaque organizations by case or trust a fallback row with no matching slug",async()=>{
   const f=envFixture();vi.stubGlobal("fetch",vi.fn(async(raw:string)=>new URL(raw).pathname==="/api/v3/orgs"?Response.json({data:[{id:org,attributes:{slug:"circleci/orgabc",name:"Other"}}],page:{next:null}}):Response.json([{id:org,slug:"circleci/orgabc",name:"Other"}])));
   const response=await worker.fetch(request({circleToken:circle,organization:"circleci/OrgABC"}),f.env,{} as any);
   expect(response.status).toBe(200);expect(await response.json()).toMatchObject({organizations:[],projects:[]});
 });
 it("marks the catalog incomplete if a short page causes the final page to cross the 200-row cap",async()=>{
   const f=envFixture();let page=0,offset=0;
   vi.stubGlobal("fetch",vi.fn(async(raw:string)=>{const u=new URL(raw);if(u.pathname==="/api/v3/orgs")return Response.json({data:[{id:org,attributes:{slug:"gh/Example",name:"Example"}}],page:{next:null}});const count=page++===0?49:50;const data=Array.from({length:count},()=>{const n=++offset;return {id:"123e4567-e89b-42d3-a456-"+String(n).padStart(12,"0"),attributes:{slug:"gh/Example/repo"+n,name:"repo"+n}};});return Response.json({data,...(page<5?{page:{next:"cursor"+page}}:{})});}));
   const response=await worker.fetch(request({circleToken:circle,orgId:org}),f.env,{} as any);expect(response.status).toBe(200);const data=await response.json() as any;expect(data.projects).toHaveLength(200);expect(data.complete).toBe(false);
 });
});
