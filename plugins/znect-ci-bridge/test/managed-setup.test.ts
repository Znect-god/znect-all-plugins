import { afterEach,describe,expect,it,vi } from "vitest";
import { normalizeRepository,normalizeCircleProject,validateSetup,seal,unseal,resolveSetup,setupEnabled,SetupConfigurationStore } from "../src/managed-setup";
import worker from "../src/standard";
const admin="a".repeat(48),web="b".repeat(48),mcp="c".repeat(48),circle="fixture-circle-token";
const row={name:"My App",repository:"https://github.com/example/app",circleProject:"https://app.circleci.com/pipelines/github/example/app"};
const input={circleToken:circle,webToken:web,projects:[row]};
const host="https://bridge.example";
function envFixture(){
 let stored:string|null=null;
 const stub={fetch:vi.fn(async(_url:string,init?:RequestInit)=>{
  if(init?.method==="POST"){if(stored!==null)return new Response(null,{status:409});stored=String(init.body);return new Response(null,{status:201});}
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
  expect(normalizeCircleProject(row.circleProject)).toBe("github/example/app");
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
