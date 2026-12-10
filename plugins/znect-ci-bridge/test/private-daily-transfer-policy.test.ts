import {describe,it,expect} from "vitest";
import {PublicQuotaStore,OwnerArtifactQuotaStore,PUBLIC_ARTIFACT_LIMITS} from "../src/artifact-admission";
import {PublicQuotaStore as StandardQuotaStore} from "../src/standard";
import {ARTIFACT_TRANSFER_MAX_BYTES} from "../src/security";

const id=(n:number)=>n.toString(16).padStart(64,"0");
const owner=id(1);
const caps=PUBLIC_ARTIFACT_LIMITS;
function fixture(klass:typeof PublicQuotaStore,exhausted=true){
 const counters=new Map<string,any>();
 const global={starts:exhausted?caps.dailyStarts:0,bytes:exhausted?caps.dailyBytes:0};
 const counter={starts:exhausted?caps.perOwnerDailyStarts:0,bytes:exhausted?caps.perOwnerDailyBytes:0};
 counters.set("artifact-quota-v1",{day:Math.floor(Date.now()/86400000),global,owners:{[owner]:counter},leases:[]});
 const state={storage:{get:async(k:string)=>structuredClone(counters.get(k)),put:async(k:string,v:unknown)=>{counters.set(k,structuredClone(v));}},blockConcurrencyWhile:async(fn:()=>Promise<unknown>)=>fn()} as unknown as DurableObjectState;
 // Cloudflare supplies an environment argument. It must not select policy.
 const store=Reflect.construct(klass,[state,{artifactPolicy:"owner",dailyArtifactLimited:false}]) as PublicQuotaStore;
 const call=(op:string,n:number,size?:number,o=owner,extra:Record<string,unknown>={})=>store.fetch(new Request("https://public-quota/artifact-"+op,{method:"POST",body:JSON.stringify({owner:o,id:id(n),...(size===undefined?{}:{size}),...extra})}));
 return {call,counters,global,counter};
}
describe("private owner transfer admission",()=>{
 for(const klass of [OwnerArtifactQuotaStore,StandardQuotaStore]){
  it("admits more than 20 transfers even after previous public daily starts and bytes are exhausted",async()=>{
   const f=fixture(klass);
   for(let n=100;n<125;n++){
    expect((await f.call("acquire",n)).status).toBe(201);
    expect((await f.call("reserve",n,ARTIFACT_TRANSFER_MAX_BYTES)).status).toBe(204);
    expect((await f.call("release",n)).status).toBe(204);
   }
   const state=f.counters.get("artifact-quota-v1");
   expect(state.global).toEqual(f.global);
   expect(state.owners[owner]).toEqual(f.counter);
   expect(state.leases).toEqual([]);
  });
  it("retains live concurrency, lease ownership, byte bounds and one reservation",async()=>{
   const f=fixture(klass);
   expect((await f.call("acquire",101)).status).toBe(201);
   const blocked=await f.call("acquire",102);
   expect(blocked.status).toBe(429);expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
   expect((await f.call("reserve",101,1,id(2))).status).toBe(409);
   expect((await f.call("release",101,undefined,id(2))).status).toBe(404);
   expect((await f.call("reserve",101,ARTIFACT_TRANSFER_MAX_BYTES+1)).status).toBe(400);
   expect((await f.call("reserve",101,1)).status).toBe(204);
   expect((await f.call("reserve",101,1)).status).toBe(409);
   expect((await f.call("release",101)).status).toBe(204);
   expect((await f.call("acquire",102)).status).toBe(201);
  });
 }
 it("public deployment remains quota limited even with owner-like environment or request fields",async()=>{
  const f=fixture(PublicQuotaStore);
  expect((await f.call("acquire",101)).status).toBe(429);
  expect((await f.call("acquire",101,undefined,owner,{artifactPolicy:"owner"})).status).toBe(400);
  const clean=fixture(PublicQuotaStore,false);
  expect((await clean.call("acquire",101)).status).toBe(201);
  expect((await clean.call("reserve",101,1024)).status).toBe(204);
  expect((await clean.call("release",101)).status).toBe(204);
  const state=clean.counters.get("artifact-quota-v1");
  expect(state.global).toEqual({starts:1,bytes:1024});
  expect(state.owners[owner]).toEqual({starts:1,bytes:1024});
 });
});
