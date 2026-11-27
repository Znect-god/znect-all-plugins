import {afterEach,describe,expect,it,vi} from "vitest";
import {publicSessionFetch,PublicSessionStore,type PublicSessionEnv} from "../src/public-sessions";
const host="https://public.example",circleA="fixture-circle-a",circleB="fixture-circle-b";
const input=(name:string,token:string,remember=false)=>({circleToken:token,remember,projects:[{name,repository:"https://github.com/example/"+name,circleProject:"gh/example/"+name}]});
function fixture(){
 const stores=new Map<string,PublicSessionStore>(),values=new Map<string,Map<string,unknown>>();
 const env={PUBLIC_SESSION_KEY:"a".repeat(64),PUBLIC_ADMISSION_LIMITER:{limit:async()=>({success:true})},PUBLIC_SESSION_STORE:{idFromName:(id:string)=>id,get:(id:string)=>{
  if(!stores.has(id)){
   const map=new Map<string,unknown>();values.set(id,map);
   const storage={get:async(k:string)=>map.get(k),put:async(k:string,v:unknown)=>{map.set(k,v);},deleteAll:async()=>map.clear(),setAlarm:async()=>{},deleteAlarm:async()=>{}};
   stores.set(id,new PublicSessionStore({storage,blockConcurrencyWhile:async(fn:()=>Promise<unknown>)=>fn()} as any));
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
 return {call,dispatch,values,stores};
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
