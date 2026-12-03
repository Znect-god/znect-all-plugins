import {describe,it,expect} from "vitest";
// @ts-expect-error JS operator helper
import {observePublic} from "../scripts/public-health-observation.mjs";
const sha="a".repeat(40);
const healthy={service:"znect-ci-bridge-public",mode:"isolated-sessions",status:"ok",product_version:"1.0.0",configured_source_sha:sha};
describe("credential-free public health observation",()=>{
 it("contacts only the two fixed health endpoints and never asserts hosted acceptance",async()=>{
  const seen:string[]=[];
  const results=await observePublic(sha,async(url:string,init:RequestInit)=>{
   seen.push(url);expect(init.method).toBe("GET");expect(init.redirect).toBe("manual");expect(init.credentials).toBe("omit");
   expect(init.headers).toEqual({Accept:"application/json"});
   return Response.json({...healthy,secret:"must-not-print"});
  });
  expect(seen).toEqual(["https://znect-ci-bridge-public-candidate.znect699.workers.dev/health","https://znect-ci-bridge-public.znect699.workers.dev/health"]);
  expect(results.every((r:any)=>r.state==="marker_matches"&&!r.live_acceptance)).toBe(true);
  expect(JSON.stringify(results)).not.toContain("must-not-print");
 });
 it("reports both supported hosted versions without claiming acceptance",async()=>{
  let count=0;const r=await observePublic(sha,async()=>Response.json({...healthy,product_version:++count===1?"1.0.0":"2.0.0"}));
  expect(r.map((v:any)=>v.observed_product_version)).toEqual(["1.0.0","2.0.0"]);expect(r.every((v:any)=>!v.live_acceptance)).toBe(true);
 });
 it("separates a different or absent marker from a matching marker",async()=>{
  let count=0;
  const r=await observePublic(sha,async()=>Response.json({...healthy,configured_source_sha:++count===1?"b".repeat(40):undefined}));
  expect(r.map((v:any)=>v.state)).toEqual(["marker_differs","marker_absent"]);
 });
 it("does not follow redirects or expose error bodies",async()=>{
  let count=0;
  const r=await observePublic(sha,async()=>++count===1?new Response("private response",{status:302,headers:{Location:"https://untrusted.invalid"}}):new Response("secret",{status:403}));
  expect(r.map((v:any)=>v.state)).toEqual(["redirect_not_followed","access_restricted"]);
  expect(JSON.stringify(r)).not.toMatch(/untrusted|secret|private response/);
 });
 it("classifies malformed, oversized and wrong-service responses",async()=>{
  for(const [response,state] of [[()=>new Response("{",{headers:{"content-type":"application/json"}}),"invalid_health_response"],[()=>Response.json({padding:"x".repeat(9000)}),"invalid_health_response"],[()=>Response.json({...healthy,service:"other"}),"unexpected_health_identity"],[()=>new Response("html"),"unexpected_content_type"]] as const){
   const r=await observePublic(sha,async()=>response());
   expect(r.every((v:any)=>v.state===state)).toBe(true);
  }
 });
 it("reports network failure and refuses invalid expected revision before requests",async()=>{
  const r=await observePublic(sha,async()=>{throw Error("private network error");});expect(r.every((v:any)=>v.state==="network_unavailable")).toBe(true);
  await expect(observePublic("not-a-sha",async()=>{throw Error("unexpected request");})).rejects.toThrow("Invalid expected revision");
 });
});
