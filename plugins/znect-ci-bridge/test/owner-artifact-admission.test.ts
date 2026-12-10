import {afterEach,describe,it,expect,vi} from "vitest";
import {createHash} from "node:crypto";
import {Buffer} from "node:buffer";
import {ownerArtifactEnvironment} from "../src/owner-artifact-admission";
import {BuildEventStore} from "../src/events";
import {createScopedRelayReadContext} from "../src/read-api";
import {sealedPolicyDigest,sessionReportRequestId,selectSealedGrant} from "../scripts/sealed-relay.mjs";
import {parseRelayRequest} from "../scripts/configured-relay.mjs";
import {multipartHeader} from "../scripts/sealed-relay-v2.mjs";
vi.mock("../src/read-api",()=>({createScopedRelayReadContext:vi.fn()}));
const sha=(b:Uint8Array|string)=>createHash("sha256").update(b).digest("hex");
const gitSha=(b:Buffer)=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const uid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const web="1".repeat(64),mcp="2".repeat(64),ci="synthetic-provider",relay="synthetic-private-relay",origin="https://owner.example.invalid",project="example-ci",connection="example-conn",repo="ExampleOrg/Build",dest="ExampleOrg/PrivateReports",ref="reports",job=uid(3),workflow=uid(2),run=uid(1);
function fixture(){
 let now=Date.now(),mode="ok";
 vi.spyOn(Date,"now").mockImplementation(()=>now);
 const date=(n:number)=>new Date(now+n).toISOString();
 const route={id:"owner-central",project_id:project,connection_id:connection,recipe_repository:repo,targets:["linux-test"],branch_prefixes:[],branches:["main"],mode:"strict",recipe_bindings:[{recipe_sha:"a".repeat(40),source_sha:"b".repeat(40),target:"linux-test",product:{id:"example-product",repository:"ExampleOrg/Product",source_ref:"main"}}]};
 const policy={version:1,destination:{repository:dest,branch:ref},routes:[route]};
 // Admission verifies existing envelope header and digest, not possession of
 // recipient private key. Real RSA/AES multipart encryption is tested separately.
 const spki=Buffer.from("synthetic-public-key"),grant={schema_version:3,kind:"owner_recipe_session",session_id:"owner-fixture-session",not_before:date(-60000),expires_at:date(600000),policy_sha256:sealedPolicyDigest(policy),bindings:[{route_id:route.id,recipe_sha:route.recipe_bindings[0].recipe_sha}],recipient_spki:spki.toString("base64"),recipient_sha256:sha(spki),bridge_origin:origin,destination_repository:dest,destination_branch:ref};
 const q={version:1,request_id:sessionReportRequestId(grant.session_id,route.id,route.recipe_bindings[0].recipe_sha,run),route_id:route.id,target:"linux-test",recipe_sha:route.recipe_bindings[0].recipe_sha,recipe_branch:"main",run_id:run,source_sha:route.recipe_bindings[0].source_sha,product_id:"example-product",source_repository:"ExampleOrg/Product",source_ref:"main",sealed_session_id:grant.session_id,not_before:date(-120000),expires_at:grant.expires_at};
 const context=parseRelayRequest(JSON.stringify(q),policy,now),g=selectSealedGrant(grant,context,policy,now),cipher=Buffer.alloc(32,7);
 const envelope={header:multipartHeader(g,context),wrapped_key:Buffer.alloc(384,1).toString("base64"),nonce_prefix:Buffer.alloc(8,2).toString("base64"),manifest:cipher.toString("base64"),manifest_sha256:sha(cipher)};
 const inbox="ci-reports/relay-request-v2.json",manifest="ci-reports/v2/"+q.route_id+"/"+q.request_id+".sealed-v2/manifest.json";
 const file=(path:string,v:unknown)=>{const b=Buffer.from(JSON.stringify(v)+"\n");return Response.json({type:"file",path,encoding:"base64",sha:gitSha(b),size:b.length,content:b.toString("base64")});};
 const providerRun={id:run,projectId:project,branch:"main",commitSha:q.recipe_sha,createdAt:q.not_before,providerPhase:"ended",status:"success"};
 const adapter={getRun:vi.fn(async()=>providerRun),getJob:vi.fn(async()=>({id:job,projectId:project,workflowId:workflow})),listJobs:vi.fn(async()=>[{id:job,projectId:project,runId:mode==="foreign-job"?uid(9):run,workflowId:workflow}])};
 vi.mocked(createScopedRelayReadContext).mockImplementation((_e,_p,_c,budget)=>({project:{repositories:[{fullName:repo}]},connection:{projectSlug:"gh/"+repo},scope:{projectId:project,connectionId:connection},budget,adapter}) as never);
 const fetcher=vi.fn(async(raw:string,o:RequestInit)=>{
  const u=new URL(raw);expect(o.method).toBe("GET");expect(o.redirect).toBe("manual");
  if(u.origin==="https://circleci.com"){
   expect(u.pathname).toBe("/api/v2/pipeline/"+run);expect(new Headers(o.headers).get("Circle-Token")).toBe(ci);
   return Response.json({id:run,project_slug:"gh/"+repo,vcs:{branch:"main",revision:mode==="recipe"?"d".repeat(40):q.recipe_sha}});
  }
  expect(u.origin).toBe("https://api.github.com");expect(new Headers(o.headers).get("Authorization")).toBe("Bearer "+relay);
  const p=u.pathname.slice(("/repos/"+dest).length);expect(u.pathname.startsWith("/repos/"+dest)).toBe(true);
  if(p==="")return Response.json({full_name:dest,private:mode!=="public",visibility:mode==="public"?"public":"private",archived:false,default_branch:"main"});
  if(p==="/branches/"+ref)return Response.json({name:ref});
  expect(u.searchParams.get("ref")).toBe(ref);
  if(p==="/contents/"+inbox)return file(inbox,mode==="inbox"?{...q,run_id:uid(9)}:q);
  expect(p).toBe("/contents/"+manifest);
  if(mode==="missing")return new Response(null,{status:404});
  return file(manifest,mode==="manifest"?{...envelope,manifest_sha256:"0".repeat(64)}:envelope);
 });
 vi.stubGlobal("fetch",fetcher);
 const kv=new Map<string,unknown>(),state={storage:{sql:{exec:()=>({toArray:()=>[]})},get:async(k:string)=>structuredClone(kv.get(k)),put:async(k:string,v:unknown)=>{kv.set(k,structuredClone(v));}},blockConcurrencyWhile:async(fn:()=>Promise<unknown>)=>fn()} as unknown as DurableObjectState;
 const store=new BuildEventStore(state),names:string[]=[],quotaCalls:string[]=[];
 const namespace={idFromName:(n:string)=>{names.push(n);return n;},get:()=>({fetch:async(url:string,opts:RequestInit)=>{quotaCalls.push(new URL(url).pathname);return store.fetch(new Request(url,opts));}})} as unknown as DurableObjectNamespace;
 const env={CIRCLECI_TOKEN:ci,WEB_ACCESS_TOKEN:web,MCP_ACCESS_TOKEN:mcp,ZNECT_PRIVATE_RELAY_ENABLED:"true",ZNECT_OWNER_ARTIFACT_DOWNLOADS:"true",ZNECT_PRIVATE_RELAY_GITHUB_TOKEN:relay,ZNECT_RELAY_POLICY:JSON.stringify(policy),ZNECT_RELAY_SEALED_GRANT:JSON.stringify(grant),EVENT_STORE:namespace};
 const ctx={waitUntil:(_task:Promise<void>)=>{}} as ExecutionContext;
 const request=(path="/api/v1/jobs/"+job+"/artifact-download?project_id="+project+"&connection_id="+connection+"&artifact_path=reports%2Fresult.bin",token=web,base=origin)=>new Request(base+path,{headers:{Authorization:"Bearer "+token}});
 const attach=(req=request(),override={})=>ownerArtifactEnvironment(req,{...env,...override},ctx);
 return {attach,request,env,adapter,fetcher,quotaCalls,names,store,kv,advance:(ms:number)=>{now+=ms;},mode:(s:string)=>{mode=s;}};
}
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();vi.clearAllMocks();});
describe("direct owner artifact admission",()=>{
 it("capability requires explicit host opt-in, active session, origin and correct Web bearer; delegated MCP is not enabled",async()=>{
  const f=fixture(),info=f.request("/api/v1/bridge");
  expect((await f.attach(info)).ownerArtifactAdmission).toBe(true);
  for(const [req,env] of [[info,{ZNECT_OWNER_ARTIFACT_DOWNLOADS:"false"}],[f.request("/api/v1/bridge",mcp),{}],[f.request("/api/v1/bridge",web,"https://legacy-bridge.internal"),{}],[f.request("/mcp"),{}],[info,{ZNECT_RELAY_SEALED_GRANT:undefined}],[info,{MCP_ACCESS_TOKEN:web}],[info,{CIRCLECI_TOKEN:web}]] as const)expect((await f.attach(req,env)).ownerArtifactAdmission).toBeUndefined();
  f.advance(600001);expect((await f.attach(info)).ownerArtifactAdmission).toBeUndefined();
  expect(f.fetcher).not.toHaveBeenCalled();expect(f.quotaCalls).toEqual([]);
 });
 it("acquires existing durable quota, checks exact run revision and job, reserves bytes and releases",async()=>{
  const f=fixture(),env=await f.attach(),lease=await env.artifactAdmission!(new AbortController().signal);
  expect(f.names).toEqual(["owner-artifact-quota-v1"]);expect(f.quotaCalls).toEqual(["/artifact-acquire"]);
  expect(f.adapter.getRun).toHaveBeenCalledTimes(1);expect(f.adapter.listJobs).toHaveBeenCalledWith({projectId:project,connectionId:connection},run,workflow);
  await lease.reserve(20*1024*1024);expect(await lease.check()).toBe(true);await lease.release();
  expect(f.quotaCalls).toEqual(["/artifact-acquire","/artifact-reserve","/artifact-release"]);
  expect((f.kv.get("artifact-quota-v1") as any).global).toEqual({starts:0,bytes:0});expect((f.kv.get("artifact-quota-v1") as any).leases).toHaveLength(0);
  expect((await f.store.fetch(new Request("https://event-store/artifact-acquire",{method:"POST"}))).status).toBe(404);
 });
 for(const mode of ["public","missing","inbox","manifest","recipe","foreign-job"])it("rejects "+mode+" and releases lease without binary reservation",async()=>{
  const f=fixture();f.mode(mode);const env=await f.attach();
  await expect(env.artifactAdmission!(new AbortController().signal)).rejects.toMatchObject({status:401});
  expect(f.quotaCalls).toEqual(["/artifact-acquire","/artifact-release"]);
  expect((f.kv.get("artifact-quota-v1") as any).leases).toHaveLength(0);
  if(["public","missing","inbox","manifest"].includes(mode))expect(f.adapter.getRun).not.toHaveBeenCalled();
 });
 it("denies wrong project before provider access and checks the inbox again for active lease",async()=>{
  const f=fixture(),bad=await f.attach(f.request("/api/v1/jobs/"+job+"/artifact-download?project_id=foreign&connection_id="+connection+"&artifact_path=x.bin"));
  await expect(bad.artifactAdmission!(new AbortController().signal)).rejects.toMatchObject({status:401});expect(f.adapter.getRun).not.toHaveBeenCalled();
  const env=await f.attach(),lease=await env.artifactAdmission!(new AbortController().signal);
  f.mode("inbox");f.advance(6000);expect(await lease.check()).toBe(false);await expect(lease.reserve(1)).rejects.toMatchObject({status:401});await lease.release();
 });
 it("rechecks the inbox after provider proof and immediately before reservation, even within cache window",async()=>{
  const f=fixture(),original=f.adapter.listJobs.getMockImplementation()!;
  f.adapter.listJobs.mockImplementationOnce(async(...args)=>{const rows=await original(...args);f.mode("inbox");return rows;});
  let env=await f.attach();await expect(env.artifactAdmission!(new AbortController().signal)).rejects.toMatchObject({status:401});
  expect(f.quotaCalls).toEqual(["/artifact-acquire","/artifact-release"]);
  f.mode("ok");env=await f.attach();const lease=await env.artifactAdmission!(new AbortController().signal);
  f.mode("inbox");await expect(lease.reserve(1)).rejects.toMatchObject({status:401});await lease.release();
  expect(f.quotaCalls.filter(x=>x==="/artifact-reserve")).toHaveLength(0);
 });
 it("enforces existing one-concurrent-transfer quota before a second provider read",async()=>{
  const f=fixture(),env=await f.attach(),first=await env.artifactAdmission!(new AbortController().signal);
  try{await expect(env.artifactAdmission!(new AbortController().signal)).rejects.toMatchObject({status:429});expect(f.adapter.getRun).toHaveBeenCalledTimes(1);}
  finally{await first.release();}
 });
});
