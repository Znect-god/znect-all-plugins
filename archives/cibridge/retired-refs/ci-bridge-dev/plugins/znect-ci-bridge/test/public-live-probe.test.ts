import {describe,it,expect} from "vitest";
// @ts-expect-error engineering JS helper
import {probePublic} from "../scripts/public-live-probe.mjs";
const opts={origin:"https://bridge.example.invalid",expectedSha:"a".repeat(40),scopes:[{name:"alpha",web:"1".repeat(64),mcp:"2".repeat(64)},{name:"beta",web:"3".repeat(64),mcp:"4".repeat(64)}]};
const ids=["11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222"];
function fixture({wrongSha=false,wrongScope=false,wrongDenial=false,empty=false,version="1.0.0"}={}){
 const calls:string[]=[];
 const fetcher=async(input:string,init:RequestInit)=>{
  const u=new URL(input),auth=(init.headers as Record<string,string>).Authorization;
  expect(u.origin).toBe(opts.origin);expect(init.redirect).toBe("error");expect(init.credentials).toBe("omit");
  calls.push(u.pathname);
  const reply=(obj:unknown,status=200)=>Response.json(obj,{status});
  if(u.pathname==="/health"){expect(auth).toBeUndefined();return reply({service:"znect-ci-bridge-public",product_version:version,mode:"isolated-sessions",status:"ok",configured_source_sha:wrongSha?"b".repeat(40):opts.expectedSha});}
  if(u.pathname==="/setup")return reply({},404);
  const web=opts.scopes.findIndex(s=>auth==="Bearer "+s.web),mcp=opts.scopes.findIndex(s=>auth==="Bearer "+s.mcp);
  const data=(i:number)=>({projects:[{id:"project-1",name:opts.scopes[wrongScope?1-i:i].name,connections:[{id:"circleci",provider:"circleci"}]}]});
  if(u.pathname==="/mcp"){expect(init.method).toBe("POST");expect(JSON.parse(init.body as string).params.name).toBe("list_projects");if(mcp<0)return reply({},401);return reply({jsonrpc:"2.0",id:1,result:{content:[{type:"text",text:JSON.stringify(data(mcp))}]}});}
  expect(init.method).toBe("GET");
  if(web<0)return reply({},401);
  if(u.pathname.endsWith("/projects"))return reply(data(web));
  if(u.pathname.endsWith("/runs"))return reply({runs:empty?[]:[{id:ids[web],projectId:"project-1"}]});
  expect(u.pathname.endsWith(ids[1-web])).toBe(true);return reply({code:wrongDenial?"diagnostics_run_failed":"diagnostics_run_ownership"},502);
 };
 return {fetcher,calls};
}
describe("public live operator probe (mock HTTP)",()=>{
 it("verifies independent mode reads and explicit run denial, not deployment provenance",async()=>{
  const f=fixture(),proof=await probePublic(opts,f.fetcher);
  expect(proof).toMatchObject({independent_connections:2,existing_scoped_runs:"passed",cross_scope_run_denial:"passed",wrong_mode_denial:"passed",deployment_proven:false,external_ai_client_verified:false});
  expect(JSON.stringify(proof)).not.toContain(opts.scopes[0].web);
 });
 it("does not send credentials to a mismatched deployment marker",async()=>{const f=fixture({wrongSha:true});await expect(probePublic(opts,f.fetcher)).rejects.toThrow("configured_source_mismatch");expect(f.calls).toEqual(["/health"]);});
 it("checks explicitly selected 2.0.0 before sending credentials and rejects version mismatch",async()=>{
  const good=fixture({version:"2.0.0"});expect(await probePublic({...opts,expectedVersion:"2.0.0"},good.fetcher)).toMatchObject({product_version:"2.0.0"});
  const bad=fixture();await expect(probePublic({...opts,expectedVersion:"2.0.0"},bad.fetcher)).rejects.toThrow("wrong_runtime");expect(bad.calls).toEqual(["/health"]);
  const invalid=fixture();await expect(probePublic({...opts,expectedVersion:"unknown"},invalid.fetcher)).rejects.toThrow("invalid_expected_version");expect(invalid.calls).toEqual([]);
 });
 it("rejects another user's registered scope",async()=>{const f=fixture({wrongScope:true});await expect(probePublic(opts,f.fetcher)).rejects.toThrow("registry_scope_mismatch");});
 it("does not count an arbitrary upstream error as isolation",async()=>{const f=fixture({wrongDenial:true});await expect(probePublic(opts,f.fetcher)).rejects.toThrow("cross_scope_denial_not_proven");});
 it("does not treat an empty run list as provider acceptance",async()=>{const f=fixture({empty:true});await expect(probePublic(opts,f.fetcher)).rejects.toThrow("existing_scoped_run_required");});
 it("rejects duplicate keys before network IO",async()=>{const f=fixture();await expect(probePublic({...opts,scopes:[opts.scopes[0],{...opts.scopes[1],web:opts.scopes[0].web}]},f.fetcher)).rejects.toThrow("invalid_test_scopes");expect(f.calls).toEqual([]);});
});
