import {afterEach,describe,expect,it,vi} from "vitest";
import {parseArtifactCatalogOptions,projectArtifactCatalog,ArtifactCatalogError} from "../src/artifact-catalog";
import {listCircleCiArtifactInventory,listCircleCiJobArtifacts,getCircleCiJobArtifact} from "../src/circleci-v3";
import {NetworkBudget} from "../src/network-budget";
import {handleReadOnlyRequest} from "../src/read-api";
import type {CiArtifact} from "../src/providers/contract";
const projectId="123e4567-e89b-42d3-a456-426614174000",workflowId="123e4567-e89b-42d3-a456-426614174002",jobId="123e4567-e89b-42d3-a456-426614174003";
const scope={projectId:"znect-forge",connectionId:"forge-circleci"};
const env={CIRCLECI_TOKEN:"circle-test-token",ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:scope.projectId,name:"Forge",repositories:[{fullName:"Znect-god/znect-forge"}],components:[],connections:[{id:scope.connectionId,provider:"circleci",projectSlug:"gh/Znect-god/znect-forge"}]}]})};
const rows=(n:number,start=0):CiArtifact[]=>Array.from({length:n},(_,i)=>({id:"art-"+(i+start),jobId,path:"build/file-"+String(i+start).padStart(4,"0")+".zip",execution:0,size:32}));
const providerRows=(n:number,start=0)=>rows(n,start).map(({id,path,execution,size})=>({id,attributes:{path,execution,size,url:"https://fixture.s3.amazonaws.com/object?signature=never-emit"}}));
const params=(suffix="")=>new URLSearchParams("project_id=znect-forge&connection_id=forge-circleci&catalog_version=2"+suffix);
const request=(suffix="",job=jobId)=>new Request("https://internal.invalid/api/v1/jobs/"+job+"/artifacts?"+params(suffix));
afterEach(()=>vi.unstubAllGlobals());
describe("artifact catalog v2",()=>{
 it("requires explicit version, scope and snapshot for continuation, rejects duplicates and mixed parameters",()=>{
  expect(parseArtifactCatalogOptions(new URLSearchParams("project_id=x"),"artifacts")).toBeNull();
  expect(parseArtifactCatalogOptions(params(),"artifacts")).toEqual({offset:0,limit:20,snapshot:undefined});
  for(const q of [params("&catalog_offset=1"),params("&catalog_limit=41"),params("&catalog_limit=0"),params("&catalog_offset=-1"),params("&catalog_limit=01"),params("&catalog_limit=2&catalog_limit=3"),params("&catalog_snapshot=bad"),params("&extra=x"),params("&project_id=x"),new URLSearchParams("catalog_version=2&project_id=x"),new URLSearchParams("catalog_offset=1")]){
   expect(()=>parseArtifactCatalogOptions(q,"artifacts")).toThrow(ArtifactCatalogError);
  }
  expect(()=>parseArtifactCatalogOptions(params(),"logs")).toThrow(ArtifactCatalogError);
 });
 it("pages 121 records without loss, stable on provider reordering, and identifies final page",()=>{
  const inventory={items:rows(121),paginationVerified:true};
  const first=projectArtifactCatalog(inventory,scope,jobId,{offset:0,limit:40},env,true);
  expect(first.artifact_catalog).toMatchObject({observed_total:121,offset:0,end_offset:40,next_offset:40,provider_pagination_verified:true,provider_catalog_complete:false,selection_authority:false});
  expect(first.artifact_transfer?.candidates).toHaveLength(40);
  const gathered=[...first.artifacts];let next=first.artifact_catalog.next_offset;
  while(next!==null){const p=projectArtifactCatalog({...inventory,items:[...inventory.items].reverse()},scope,jobId,{offset:next,limit:40,snapshot:first.artifact_catalog.snapshot},env,true);gathered.push(...p.artifacts);next=p.artifact_catalog.next_offset;}
  expect(gathered.map(x=>x.id)).toEqual(inventory.items.map(x=>x.id));
  expect(()=>projectArtifactCatalog(inventory,scope,jobId,{offset:121,limit:1,snapshot:first.artifact_catalog.snapshot},env,true)).toThrow("artifact_catalog_offset_outside_view");
  const empty=projectArtifactCatalog({items:[],paginationVerified:true},scope,jobId,{offset:0,limit:40},env,false);expect(empty.artifact_catalog.next_offset).toBeNull();
 });
 it("binds snapshot to observed rows, coverage, scope, job and descriptor mode",()=>{
  const inventory={items:rows(101),paginationVerified:true},page=projectArtifactCatalog(inventory,scope,jobId,{offset:0,limit:20},env,true),opts={offset:20,limit:20,snapshot:page.artifact_catalog.snapshot};
  for(const fn of [
   ()=>projectArtifactCatalog({...inventory,items:rows(102)},scope,jobId,opts,env,true),
   ()=>projectArtifactCatalog({...inventory,paginationVerified:false},scope,jobId,opts,env,true),
   ()=>projectArtifactCatalog(inventory,{...scope,connectionId:"other"},jobId,opts,env,true),
   ()=>projectArtifactCatalog(inventory,scope,workflowId,opts,env,true),
   ()=>projectArtifactCatalog(inventory,scope,jobId,opts,env,false)
  ])expect(fn).toThrow("artifact_catalog_snapshot_changed");
 });
 it("omits unsafe rows and does not advertise ambiguous or unverified selection",()=>{
  const items=[...rows(101),{id:"duplicate-other",jobId,path:rows(1)[0].path,execution:0,size:32},{id:"unknown-execution",jobId,path:rows(1)[0].path},{id:"bad-path",jobId,path:"../file.zip"},{id:"private",jobId,path:"build/circle-test-token.zip"},{id:"https://fixture.s3.amazonaws.com/object?signature=never-emit",jobId,path:"safe.zip"}];
  const p=projectArtifactCatalog({items,paginationVerified:true},scope,jobId,{offset:0,limit:40},env,true);
  expect(p.artifact_catalog.excluded_rows).toBe(3);
  expect(p.artifact_transfer?.candidates.some(x=>x.artifact_path===rows(1)[0].path)).toBe(false);
  expect(JSON.stringify(p)).not.toMatch(/circle-test-token|signature=never-emit|\.\.\/file/);
  const observed=projectArtifactCatalog({items,paginationVerified:false},scope,jobId,{offset:0,limit:40},env,true);
  expect(observed.artifact_catalog.coverage).toBe("provider_response_observed");
  expect(observed.artifact_transfer?.candidates).toEqual([]);
  expect(()=>projectArtifactCatalog({items:[items[0],items[0]],paginationVerified:true},scope,jobId,{offset:0,limit:1},env,false)).toThrow("artifact_catalog_identity_invalid");
 });
});
describe("bounded upstream artifact inventory",()=>{
 it("preserves old 100-row guard and permits observed 121-row opt-in without claiming provider completeness",async()=>{
  const f=vi.fn(async()=>Response.json({data:providerRows(121)}));vi.stubGlobal("fetch",f);
  await expect(listCircleCiJobArtifacts("token",jobId)).rejects.toThrow("more than 100 artifacts");
  const inv=await listCircleCiArtifactInventory("token",jobId,new NetworkBudget());expect(inv.items).toHaveLength(121);expect(inv.paginationVerified).toBe(false);
  await expect(getCircleCiJobArtifact("token",jobId,rows(1)[0].path)).rejects.toThrow("completeness is not verified");expect(f).toHaveBeenCalledTimes(3);
 });
 it("reads a bounded explicit continuation on fixed origin; exact selection still refuses duplicates or unsafe URL",async()=>{
  const f=vi.fn(async(input:RequestInfo|URL)=>{
   const u=new URL(String(input));expect(u.origin).toBe("https://circleci.com");expect(u.pathname).toBe("/api/v3/jobs/"+jobId+"/artifacts");
   return u.searchParams.has("page[cursor]")?Response.json({data:providerRows(21,100),page:{next:null}}):Response.json({data:providerRows(100),page:{next:"opaque?value=/not/a/url"}});
  });vi.stubGlobal("fetch",f);
  const inv=await listCircleCiArtifactInventory("token",jobId,new NetworkBudget());
  expect(inv.items).toHaveLength(121);expect(inv.paginationVerified).toBe(true);
  expect(new URL(String(f.mock.calls[1][0])).searchParams.get("page[cursor]")).toBe("opaque?value=/not/a/url");
  const unsafe=providerRows(121);unsafe[120].attributes.url="https://attacker.example/file";
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({data:unsafe,page:{next:null}})));
  await expect(getCircleCiJobArtifact("token",jobId,unsafe[120].attributes.path)).rejects.toThrow("not on an allowed HTTPS host");
  const duplicate=[...providerRows(121),{id:"another",attributes:{...providerRows(1)[0].attributes}}];
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({data:duplicate,page:{next:null}})));
  await expect(getCircleCiJobArtifact("token",jobId,duplicate[0].attributes.path,100,0)).rejects.toThrow("ambiguous");
 });
 it("selects an exact artifact beyond the first 100 only after verified enumeration",async()=>{
  const selected=providerRows(1,120)[0],f=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const u=new URL(String(input));
   if(u.origin==="https://circleci.com")return Response.json({data:providerRows(121),page:{next:null}});
   expect(u.origin).toBe("https://fixture.s3.amazonaws.com");expect(new Headers(init?.headers).has("Circle-Token")).toBe(false);expect(new Headers(init?.headers).has("Authorization")).toBe(false);
   return new Response("verified");
  });vi.stubGlobal("fetch",f);
  await expect(getCircleCiJobArtifact("token",jobId,selected.attributes.path,100,0,new NetworkBudget())).resolves.toMatchObject({path:selected.attributes.path,execution:0,text:"verified",truncated:false});
  expect(f).toHaveBeenCalledTimes(2);
 });
 it("accepts exactly 1000 bounded source rows and retains verified v2 fallback pagination",async()=>{
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({data:providerRows(1000),page:{next:null}})));
  const boundary=await listCircleCiArtifactInventory("token",jobId,new NetworkBudget());expect(boundary.items).toHaveLength(1000);expect(boundary.paginationVerified).toBe(true);
  const slug="gh/Znect-god/znect-forge",legacyScope={projectId,projectSlug:slug,workflowId};
  const f=vi.fn(async(input:RequestInfo|URL)=>{
   const u=new URL(String(input));
   if(u.pathname==="/api/v3/jobs/"+jobId+"/artifacts")return new Response(null,{status:404});
   if(u.pathname==="/api/v2/jobs/"+jobId)return Response.json({id:jobId,project_id:projectId,job_number:123});
   if(u.pathname==="/api/v2/project/"+slug+"/job/123")return Response.json({number:123,project:{slug},latest_workflow:{id:workflowId}});
   if(u.pathname==="/api/v2/project/"+slug+"/123/artifacts"){
    const next=u.searchParams.get("page-token")==="opaque";
    return Response.json({items:providerRows(next?21:100,next?100:0).map(x=>({path:x.attributes.path,node_index:0,url:x.attributes.url})),next_page_token:next?null:"opaque"});
   }
   throw Error("unexpected fetch");
  });vi.stubGlobal("fetch",f);
  const inv=await listCircleCiArtifactInventory("token",jobId,new NetworkBudget(),legacyScope);expect(inv.items).toHaveLength(121);expect(inv.paginationVerified).toBe(true);expect(f).toHaveBeenCalledTimes(5);
 });
 it("corroborates 308 observed v3 rows with independently scoped terminal v2 pages; preserves exact metadata and enables exact selection",async()=>{
  const slug="gh/Znect-god/znect-forge",legacyScope={projectId,projectSlug:slug,workflowId},source=providerRows(308);
  const legacy=source.map(x=>({path:x.attributes.path,node_index:0,url:"https://fixture.s3.amazonaws.com/verified?signature=rotates"})).reverse();
  const f=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const u=new URL(String(input));
   if(u.origin!=="https://circleci.com"){expect(u.origin).toBe("https://fixture.s3.amazonaws.com");expect(new Headers(init?.headers).has("Circle-Token")).toBe(false);return new Response("verified");}
   if(u.pathname==="/api/v3/jobs/"+jobId+"/artifacts")return Response.json({data:source});
   if(u.pathname==="/api/v2/jobs/"+jobId)return Response.json({id:jobId,project_id:projectId,job_number:123});
   if(u.pathname==="/api/v2/project/"+slug+"/job/123")return Response.json({number:123,project:{slug},latest_workflow:{id:workflowId}});
   if(u.pathname==="/api/v2/project/"+slug+"/123/artifacts"){const next=u.searchParams.has("page-token");return Response.json({items:next?legacy.slice(200):legacy.slice(0,200),next_page_token:next?null:"opaque"});}
   throw Error("unexpected fetch");
  });vi.stubGlobal("fetch",f);
  const inv=await listCircleCiArtifactInventory("token",jobId,new NetworkBudget(),legacyScope);expect(inv.paginationVerified).toBe(true);expect(inv.items).toEqual(source);expect(f).toHaveBeenCalledTimes(5);
  await expect(getCircleCiJobArtifact("token",jobId,source[307].attributes.path,100,0,new NetworkBudget(),legacyScope)).resolves.toMatchObject({path:source[307].attributes.path,execution:0,text:"verified",truncated:false});
  expect(f).toHaveBeenCalledTimes(11);
 });
 it("keeps mismatched large observations non-authoritative; rejects duplicates, missing execution and unsafe URLs",async()=>{
  const slug="gh/Znect-god/znect-forge",legacyScope={projectId,projectSlug:slug,workflowId};
  const source=providerRows(121),legacy=source.map(x=>({path:x.attributes.path,node_index:0,url:x.attributes.url}));
  const missing=source.map((x,i)=>i===0?{...x,attributes:{...x.attributes,execution:undefined}}:x);
  const unsafe=source.map((x,i)=>i===0?{...x,attributes:{...x.attributes,url:"https://attacker.example/file"}}:x);
  const duplicate=source.map((x,i)=>i===120?{...x,attributes:{...source[0].attributes}}:x);
  for(const [observed,verified] of [[source,legacy.slice(1)],[source,legacy.map((x,i)=>i===120?{...x,path:"other.zip"}:x)],[missing,legacy],[unsafe,legacy],[duplicate,legacy]] as const){
   const f=vi.fn(async(input:RequestInfo|URL)=>{
    const u=new URL(String(input));expect(u.origin).toBe("https://circleci.com");
    if(u.pathname.startsWith("/api/v3/"))return Response.json({data:observed});
    if(u.pathname==="/api/v2/jobs/"+jobId)return Response.json({id:jobId,project_id:projectId,job_number:123});
    if(u.pathname.endsWith("/job/123"))return Response.json({number:123,project:{slug},latest_workflow:{id:workflowId}});
    return Response.json({items:verified,next_page_token:null});
   });vi.stubGlobal("fetch",f);
   const inv=await listCircleCiArtifactInventory("token",jobId,new NetworkBudget(),legacyScope);expect(inv.items).toHaveLength(121);expect(inv.paginationVerified).toBe(false);
   await expect(getCircleCiJobArtifact("token",jobId,source[120].attributes.path,100,0,new NetworkBudget(),legacyScope)).rejects.toThrow("completeness is not verified");expect(f).toHaveBeenCalledTimes(8);
  }
 });
 it("propagates v2 auth/throttle, wrong scope, malformed cursor and duplicates without authorizing a large selection",async()=>{
  const slug="gh/Znect-god/znect-forge",legacyScope={projectId,projectSlug:slug,workflowId},source=providerRows(121),legacy=source.map(x=>({path:x.attributes.path,node_index:0,url:x.attributes.url}));
  for(const kind of ["401","403","429","foreign-project","foreign-workflow","missing-terminal","duplicate","empty-continuation"]){
   const f=vi.fn(async(input:RequestInfo|URL)=>{
    const u=new URL(String(input));expect(u.origin).toBe("https://circleci.com");
    if(u.pathname.startsWith("/api/v3/"))return Response.json({data:source});
    if(u.pathname==="/api/v2/jobs/"+jobId){
     if(["401","403","429"].includes(kind))return new Response(null,{status:Number(kind)});
     return Response.json({id:jobId,project_id:kind==="foreign-project"?workflowId:projectId,job_number:123});
    }
    if(u.pathname.endsWith("/job/123"))return Response.json({number:123,project:{slug},latest_workflow:{id:kind==="foreign-workflow"?projectId:workflowId}});
    if(kind==="missing-terminal")return Response.json({items:legacy});
    if(kind==="duplicate")return Response.json({items:[...legacy,legacy[0]],next_page_token:null});
    return Response.json({items:[],next_page_token:"repeat"});
   });vi.stubGlobal("fetch",f);
   await expect(getCircleCiJobArtifact("token",jobId,source[120].attributes.path,100,0,new NetworkBudget(),legacyScope)).rejects.toThrow();
   expect(f.mock.calls.length).toBeLessThanOrEqual(5);
  }
 });
 it("corroborates small and empty unpaged scoped catalogs only with exact terminal legacy enumeration",async()=>{
  const slug="gh/Znect-god/znect-forge",legacyScope={projectId,projectSlug:slug,workflowId};
  for(const [count,kind] of [[1,"match"],[0,"match"],[1,"foreign"],[1,"mismatch"],[1,"missing-terminal"],[1,"unauthorized"]] as const){
   const source=providerRows(count).map(x=>({attributes:x.attributes})),legacy=source.map(x=>({path:x.attributes.path,node_index:0,url:x.attributes.url}));
   const f=vi.fn(async(input:RequestInfo|URL)=>{
    const u=new URL(String(input));expect(u.origin).toBe("https://circleci.com");
    if(u.pathname==="/api/v3/jobs/"+jobId+"/artifacts")return Response.json({data:source});
    if(u.pathname==="/api/v2/jobs/"+jobId)return kind==="unauthorized"?new Response(null,{status:403}):Response.json({id:jobId,project_id:kind==="foreign"?workflowId:projectId,job_number:123});
    if(u.pathname.endsWith("/job/123"))return Response.json({number:123,project:{slug},latest_workflow:{id:workflowId}});
    return Response.json({items:kind==="mismatch"?legacy.map(x=>({...x,path:"different.zip"})):legacy,...(kind==="missing-terminal"?{}:{next_page_token:null})});
   });vi.stubGlobal("fetch",f);
   if(kind==="match"||kind==="mismatch"){
    const observed=await listCircleCiArtifactInventory("token",jobId,new NetworkBudget(),legacyScope,true);
    expect(observed.paginationVerified).toBe(kind==="match");expect(observed.items).toHaveLength(count);expect(f).toHaveBeenCalledTimes(4);
    if(count)expect(observed.items[0].id).toMatch(/^observed:[a-f0-9]{64}$/);
   }else await expect(listCircleCiArtifactInventory("token",jobId,new NetworkBudget(),legacyScope,true)).rejects.toThrow();
  }
  const f=vi.fn(async()=>Response.json({data:providerRows(1)}));vi.stubGlobal("fetch",f);
  expect((await listCircleCiArtifactInventory("token",jobId,new NetworkBudget(),legacyScope)).paginationVerified).toBe(false);expect(f).toHaveBeenCalledTimes(1);
 });
 it("rejects duplicated resource IDs, repeated cursors, missing continuation metadata, count limit and throttle",async()=>{
  for(const pages of [
    [{data:[...providerRows(1),...providerRows(1)],page:{next:null}}],
    [{data:providerRows(1),page:{next:"a"}},{data:providerRows(1,1),page:{next:"a"}}],
    [{data:providerRows(1),page:{next:"a"}},{data:providerRows(1,1)}],
    [{data:providerRows(1001),page:{next:null}}]
  ]){
   let i=0;vi.stubGlobal("fetch",vi.fn(async()=>Response.json(pages[i++])));await expect(listCircleCiArtifactInventory("token",jobId,new NetworkBudget())).rejects.toThrow();expect(i).toBe(pages.length);
  }
  const f=vi.fn(async()=>new Response(null,{status:429,headers:{"retry-after":"9"}}));vi.stubGlobal("fetch",f);
  await expect(listCircleCiArtifactInventory("token",jobId,new NetworkBudget())).rejects.toMatchObject({retryAfterSeconds:9});expect(f).toHaveBeenCalledTimes(1);
 });
 it("enforces the existing upstream 1MB body limit",async()=>{
  const f=vi.fn(async()=>new Response(JSON.stringify({data:[],padding:"x".repeat(1_000_100)}),{headers:{"content-type":"application/json"}}));vi.stubGlobal("fetch",f);
  await expect(listCircleCiArtifactInventory("token",jobId,new NetworkBudget())).rejects.toThrow();expect(f).toHaveBeenCalledTimes(1);
 });
 it("allows stable synthesized IDs for old v3 metadata without resource IDs",async()=>{
  const f=vi.fn(async()=>Response.json({data:[{attributes:{path:"build/app.apk",execution:0}}]}));vi.stubGlobal("fetch",f);
  const first=await listCircleCiArtifactInventory("token",jobId),second=await listCircleCiArtifactInventory("token",jobId);
  expect(first.items[0].id).toMatch(/^observed:[a-f0-9]{64}$/);expect(first.items[0].id).toBe(second.items[0].id);
 });
});
describe("common REST/MCP read handler catalog v2",()=>{
 it("distinguishes legacy artifact overflow from a working scoped v2 catalog without exposing URLs",async()=>{
  const f=vi.fn(async(input:RequestInfo|URL)=>{
   const u=new URL(String(input));
   expect(u.origin).toBe("https://circleci.com");
   if(u.pathname==="/api/v3/projects")return Response.json({data:[{id:projectId,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
   if(u.pathname==="/api/v3/jobs/"+jobId)return Response.json({data:{id:jobId,references:{project:{id:projectId},workflow:{id:workflowId}},attributes:{name:"build",outcome:"success"}}});
   if(u.pathname==="/api/v3/jobs/"+jobId+"/artifacts")return Response.json({data:providerRows(121),page:{next:null}});
   throw Error("unexpected provider fetch");
  });vi.stubGlobal("fetch",f);
  const legacy=new URL(request().url);legacy.searchParams.delete("catalog_version");
  const failed=await handleReadOnlyRequest(new Request(legacy),env);
  expect(failed.status).toBe(502);const error=await failed.json();
  expect(error).toMatchObject({code:"job_artifact_legacy_limit"});
  expect(error.upstream_http).toBeUndefined();expect(failed.headers.get("x-znect-upstream-http")).toBeNull();
  const modern=await handleReadOnlyRequest(request("&catalog_limit=40"),env);
  expect(modern.status).toBe(200);const raw=await modern.text(),body=JSON.parse(raw);
  expect(body.artifacts).toHaveLength(40);expect(body.artifact_catalog).toMatchObject({observed_total:121,next_offset:40});
  expect(raw).not.toContain("signature=never-emit");
 });
 it.each([
  ["inventory", "job_artifact_inventory_limit"],
  ["duplicate", "job_artifact_metadata"],
  ["pagination", "job_artifact_pagination"]
 ])("classifies %s catalog faults without inventing upstream HTTP provenance",async(kind,code)=>{
  const f=vi.fn(async(input:RequestInfo|URL)=>{
   const u=new URL(String(input));
   if(u.pathname==="/api/v3/projects")return Response.json({data:[{id:projectId,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
   if(u.pathname==="/api/v3/jobs/"+jobId)return Response.json({data:{id:jobId,references:{project:{id:projectId},workflow:{id:workflowId}},attributes:{name:"build",outcome:"success"}}});
   if(u.pathname==="/api/v3/jobs/"+jobId+"/artifacts"){
    if(kind==="inventory")return Response.json({data:providerRows(1001),page:{next:null}});
    if(kind==="duplicate")return Response.json({data:[...providerRows(1),...providerRows(1)],page:{next:null}});
    return Response.json({data:[],page:{next:"continuation"}});
   }
   throw Error("unexpected provider fetch");
  });vi.stubGlobal("fetch",f);
  const response=await handleReadOnlyRequest(request(),env);
  expect(response.status).toBe(502);const body=await response.json();
  expect(body.code).toBe(code);expect(body.upstream_http).toBeUndefined();
  expect(response.headers.get("x-znect-upstream-http")).toBeNull();
 });
 it("reads a scoped 121-row catalog, rejects invalid continuations before provider access and drift after refetch",async()=>{
  let count=121;
  const f=vi.fn(async(input:RequestInfo|URL)=>{
   const u=new URL(String(input));
   if(u.pathname==="/api/v3/projects")return Response.json({data:[{id:projectId,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
   if(u.pathname==="/api/v3/jobs/"+jobId)return Response.json({data:{id:jobId,references:{project:{id:projectId},workflow:{id:workflowId}},attributes:{name:"build",outcome:"success"}}});
   if(u.pathname==="/api/v3/jobs/"+jobId+"/artifacts")return Response.json({data:providerRows(count),page:{next:null}});
   throw Error("unexpected provider fetch");
  });vi.stubGlobal("fetch",f);
  const invalid=await handleReadOnlyRequest(request("&catalog_offset=20"),env);expect(invalid.status).toBe(400);expect(f).not.toHaveBeenCalled();
  const first=await handleReadOnlyRequest(request("&catalog_limit=40&download_info=descriptor-v1"),env);expect(first.status).toBe(200);
  const raw=await first.text(),p=JSON.parse(raw);expect(p.artifacts).toHaveLength(40);expect(p.artifact_catalog.next_offset).toBe(40);expect(raw).not.toContain("signature=never-emit");
  const next="&catalog_limit=40&download_info=descriptor-v1&catalog_offset=40&catalog_snapshot="+p.artifact_catalog.snapshot;
  expect((await handleReadOnlyRequest(request(next),env)).status).toBe(200);
  count=122;const changed=await handleReadOnlyRequest(request(next),env);expect(changed.status).toBe(409);expect(await changed.json()).toMatchObject({error:"artifact_catalog_snapshot_changed"});
 });
 it("denies foreign scope without touching the provider",async()=>{
  const f=vi.fn();vi.stubGlobal("fetch",f);
  const p=params();p.set("project_id","foreign-project");const result=await handleReadOnlyRequest(new Request("https://internal.invalid/api/v1/jobs/"+jobId+"/artifacts?"+p),env);expect(result.status).toBe(404);expect(f).not.toHaveBeenCalled();
 });
});
