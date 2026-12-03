import {describe,it,expect} from "vitest";
// @ts-expect-error engineering JS helper
import {verifyIdentity,verifyChecks,configForSource,waitForChecks,inspectHosted,parseBuildMode,requireUploadBaseline,pinUploadDeployment,prepareUpload,confirmUpload,uploadConfig,uploadArgs,githubReader} from "../deploy/public/build.mjs";
const sha="a".repeat(40),env={WORKERS_CI:"1",WORKERS_CI_BRANCH:"ci-bridge-2.0",WORKERS_CI_COMMIT_SHA:sha};
const names=["TypeScript, tests, audit and Worker dry-run","Independent standard package","Independent mcp package","Unified verified source candidate (not release)"];
const run={head_sha:sha,head_branch:"ci-bridge-2.0",event:"push",head_repository:{full_name:"Znect-god/znect-all-plugins"},status:"completed",conclusion:"success",id:12};
const jobs=names.map(name=>({name,status:"completed",conclusion:"success"}));
const fixture=(r=run,j=jobs)=>async(path:string)=>path.startsWith("workflows/")?{workflow_runs:[r]}:{jobs:j};
describe("public build identity and exact CI gate",()=>{
 it("accepts only matching Cloudflare checkout and current branch tip",()=>{
  expect(verifyIdentity(env,sha,sha)).toBe(sha);
  for(const branch of ["old","ci-bridge-dev","ci-bridge","ci-bridge-experimental","ci-bridge-2x0","ci-bridge-2.0/experiment"])expect(()=>verifyIdentity({...env,WORKERS_CI_BRANCH:branch},sha,sha)).toThrow("Wrong");
  expect(()=>verifyIdentity(env,sha,"b".repeat(40))).toThrow("Stale");
  expect(()=>verifyIdentity(env,"b".repeat(40),"b".repeat(40))).toThrow("Stale");
 });
 it("requires the exact successful workflow and all four distinct jobs",async()=>{
  expect(await verifyChecks(sha,fixture())).toBe(12);
  await expect(verifyChecks(sha,fixture({...run,head_sha:"b".repeat(40)}))).rejects.toThrow("not passed");
  await expect(verifyChecks(sha,fixture({...run,conclusion:"failure"}))).rejects.toThrow("not passed");
  await expect(verifyChecks(sha,fixture(run,jobs.slice(1)))).rejects.toThrow("not passed");
  await expect(verifyChecks(sha,fixture(run,[...jobs,jobs[0]]))).rejects.toThrow("not passed");
  await expect(verifyChecks(sha,fixture(run,[...jobs.slice(1),{...jobs[0],conclusion:"failure"}]))).rejects.toThrow("not passed");
 });
 it("derives compatibility config but refuses another target or enabled public routes",()=>{
  const base='name = "znect-ci-bridge-public-candidate"\nmain = "../../src/public-worker.ts"\nworkers_dev = false\npreview_urls = false\n[build]\ncwd = "../.."';
  expect(configForSource(base)).toContain('main = "src/public-worker.ts"');
  expect(()=>configForSource(base.replace("workers_dev = false","workers_dev = true"))).toThrow("Unsafe");
  expect(()=>configForSource(base.replace("public-candidate","other"))).toThrow("Unsafe");
  expect(()=>configForSource(base+"\n[[routes]]")).toThrow("Unsafe");
 });
});


describe("CI synchronization and safe Cloudflare inventory",()=>{
 it("waits for the exact latest CI and rechecks the branch tip before every attempt",async()=>{
  let reads=0,tipChecks=0,waits=0;
  const get=async(path:string)=>path.startsWith("workflows/")?{workflow_runs:[++reads===1?{...run,status:"in_progress",conclusion:null}:run]}:{jobs};
  expect(await waitForChecks(sha,get,()=>{tipChecks++;},async()=>{waits++;},3)).toBe(12);
  expect([reads,tipChecks,waits]).toEqual([2,2,1]);
 });
 it("does not wait through failed exact CI or accept a stale successful rerun",async()=>{
  let waits=0;
  await expect(waitForChecks(sha,async()=>({workflow_runs:[run,{...run,id:13,conclusion:"failure"}]}),()=>{},async()=>{waits++;},3)).rejects.toThrow("not passed");
  expect(waits).toBe(0);
  await expect(waitForChecks(sha,async()=>({workflow_runs:[]}),()=>{},async()=>{waits++;},3)).rejects.toThrow("not passed");
  expect(waits).toBe(2);
 });
 const account="a".repeat(32),token="fixture-private-token",deployment="11111111-1111-4111-8111-111111111111",version="22222222-2222-4222-8222-222222222222";
 const worker="znect-ci-bridge-public-candidate";
 const bindings=[{name:"PUBLIC_SESSION_STORE",type:"durable_object_namespace",class_name:"PublicSessionStore",namespace_id:"1".repeat(32)},{name:"PUBLIC_QUOTA_STORE",type:"durable_object_namespace",class_name:"PublicQuotaStore",namespace_id:"2".repeat(32)},{name:"PUBLIC_ADMISSION_LIMITER",type:"ratelimit",namespace_id:"2026112701",simple:{limit:60,period:60}},{name:"PUBLIC_READ_LIMITER",type:"ratelimit",namespace_id:"2026112702",simple:{limit:60,period:60}},{name:"PUBLIC_SESSION_KEY",type:"secret_text",text:"must-not-print"}];
 const runtime={compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],migration_tag:"public-v2"};
 function cloud({change=false,split=false,denied=false,keyed=false,malformed=false,moved=false}={}){
  const paths:string[]=[];
  const fetcher=async(raw:string,init:RequestInit)=>{
   const u=new URL(raw);expect(u.origin).toBe("https://api.cloudflare.com");expect(u.pathname.startsWith("/client/v4/accounts/"+account+"/workers/scripts/"+worker+"/")).toBe(true);
   expect(init.method).toBe("GET");expect(init.redirect).toBe("error");expect((init.headers as Record<string,string>).Authorization).toBe("Bearer "+token);paths.push(u.pathname);
   const send=(result:unknown)=>Response.json({success:true,result});
   if(denied)return new Response("sensitive raw error",{status:403});
   if(u.pathname.endsWith("/deployments"))return send({deployments:[{id:moved&&paths.length>1?"33333333-3333-4333-8333-333333333333":deployment,versions:[{version_id:version,percentage:split?50:100}]}]});
   if(u.pathname.endsWith("/versions/"+version)){
    const list=change?[...bindings,{name:"unknown",type:"plain_text",text:"must-not-print"}]:bindings;
    const metadata=malformed?{PUBLIC_SESSION_STORE:{name:"unexpected",type:"durable_object_namespace"}}:keyed?Object.fromEntries(list.map(({name,...entry})=>[name,entry])):list;
    return send({id:version,resources:{bindings:metadata,script_runtime:change?{...runtime,migration_tag:"public-v1"}:runtime}});
   }
   if(u.pathname.endsWith("/subdomain"))return send({enabled:change,previews_enabled:false});
   if(u.pathname.endsWith("/schedules"))return send({schedules:[]});
   throw Error("unexpected");
  };
  return {paths,fetcher};
 }
 it("reads only the active candidate metadata without claiming activation or printing credentials",async()=>{
  const f=cloud(),report=await inspectHosted({account,token},f.fetcher);
  expect(report).toMatchObject({status:"metadata_matches_candidate",deployment_id:deployment,active_version_id:version,upload_approved:false,activation_approved:false,route_and_access_policy_verified:false});
  expect(f.paths).toHaveLength(5);expect(JSON.stringify(report)).not.toContain(token);expect(JSON.stringify(report)).not.toContain("must-not-print");
 });
 it("accepts explicitly typed name-keyed version bindings but rejects ambiguous names",async()=>{
  const f=cloud({keyed:true});expect(await inspectHosted({account,token},f.fetcher)).toMatchObject({status:"metadata_matches_candidate",upload_approved:false});
  const bad=cloud({malformed:true});expect(await inspectHosted({account,token},bad.fetcher)).toMatchObject({status:"unavailable",reason:"cloudflare_response_invalid"});
 });
 it("refuses a mixed snapshot if the active deployment changes while inspecting",async()=>{
  const f=cloud({moved:true});expect(await inspectHosted({account,token},f.fetcher)).toMatchObject({status:"unavailable",reason:"deployment_changed_during_inspection",upload_approved:false});
 });
 it("reports migration, binding and route mismatches rather than changing them",async()=>{
  const f=cloud({change:true}),report=await inspectHosted({account,token},f.fetcher);
  expect(report).toMatchObject({status:"metadata_differs",checks:{migration:false,known_bindings_only:false,workers_dev_disabled:false},upload_approved:false});
 });
 it("does not send credentials without a valid account; rejects split traffic and sanitizes access denial",async()=>{
  const f=cloud({split:true});expect(await inspectHosted({account:"",token},f.fetcher)).toMatchObject({status:"unavailable",reason:"build_metadata_credentials_unavailable"});expect(f.paths).toHaveLength(0);
  expect(await inspectHosted({account,token},f.fetcher)).toMatchObject({status:"unavailable",reason:"single_active_version_not_confirmed"});expect(f.paths).toHaveLength(1);
  const denied=cloud({denied:true});expect(await inspectHosted({account,token},denied.fetcher)).toEqual({status:"unavailable",reason:"cloudflare_http_403",upload_approved:false,activation_approved:false});
 });
});


describe("pinned upload-only gate",()=>{
 const deployment="11111111-1111-4111-8111-111111111111",version="22222222-2222-4222-8222-222222222222",next="33333333-3333-4333-8333-333333333333";
 const grant=parseBuildMode(["--upload-only",sha,deployment,version]);
 const creds={account:"a".repeat(32),token:"fixture-secret"};
 const bindings=[{name:"PUBLIC_SESSION_STORE",type:"durable_object_namespace",class_name:"PublicSessionStore",namespace_id:"1".repeat(32)},{name:"PUBLIC_QUOTA_STORE",type:"durable_object_namespace",class_name:"PublicQuotaStore",namespace_id:"2".repeat(32)},{name:"PUBLIC_ADMISSION_LIMITER",type:"ratelimit",namespace_id:"2026112701",simple:{limit:60,period:60}},{name:"PUBLIC_READ_LIMITER",type:"ratelimit",namespace_id:"2026112702",simple:{limit:60,period:60}},{name:"PUBLIC_SESSION_KEY",type:"secret_text"}];
 const runtime={compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],migration_tag:"public-v2"};
 function cloud({latest=version,changedBinding=false,marker=sha,active=version,previews=false}={}){
  return async(raw:string,init:RequestInit)=>{
   expect(init.method).toBe("GET");
   const u=new URL(raw),send=(result:unknown)=>Response.json({success:true,result});
   if(u.pathname.endsWith("/deployments"))return send({deployments:[{id:deployment,versions:[{version_id:active,percentage:100}]}]});
   if(u.pathname.endsWith("/subdomain"))return send({enabled:true,previews_enabled:previews});
   if(u.pathname.endsWith("/schedules"))return send({schedules:[]});
   if(u.pathname.endsWith("/versions"))return send({items:[{id:latest}]});
   if(u.pathname.endsWith("/versions/"+version))return send({id:version,resources:{bindings,script_runtime:runtime}});
   if(u.pathname.endsWith("/versions/"+next))return send({id:next,resources:{bindings:[...bindings.map(b=>changedBinding&&b.name==="PUBLIC_SESSION_STORE"?{...b,namespace_id:"9".repeat(32)}:b),{name:"ZNECT_PUBLIC_SOURCE_SHA",type:"plain_text",text:marker},{name:"LEGACY_BRIDGE",type:"service",service:"znect-ci-bridge",environment:"production"}],script_runtime:runtime}});
   throw Error("unexpected request");
  };
 }
 it("requires explicit pinned approval, rejects invalid arguments, never activates",()=>{
  expect(parseBuildMode([])).toEqual({kind:"check"});
  expect(parseBuildMode(["--local-check"])).toEqual({kind:"local"});
  expect(grant).toMatchObject({kind:"upload",sha,deployment,version});
  for(const args of [["--upload-only"],["--upload-only","wrong",deployment,version],["--activate"]])expect(()=>parseBuildMode(args)).toThrow("Invalid build mode");
  const cfg='name = "znect-ci-bridge-public-candidate"\nmain = "../../src/public-worker.ts"\nworkers_dev = false\npreview_urls = false\n[observability]\nenabled = false\n[build]\ncwd = "../.."';
  expect(uploadConfig(cfg)).toContain("workers_dev = true");expect(uploadConfig(cfg)).toContain('service = "znect-ci-bridge"');expect(uploadConfig(cfg)).toContain('required = ["PUBLIC_SESSION_KEY"]');expect(cfg).toContain("workers_dev = false");
  expect(uploadArgs("fixture.toml",sha)).toEqual(["versions","upload","--config","fixture.toml","--keep-vars","--strict","--var","ZNECT_PUBLIC_SOURCE_SHA:"+sha,"--tag",sha]);
  expect(uploadArgs("fixture.toml",sha,true)).toContain("--dry-run");
 });
 it("pins the observed deployment only for the explicitly expected active version",()=>{
  const mode=parseBuildMode(["--upload-only-active",sha,version]);
  const report={status:"metadata_differs",deployment_id:deployment,active_version_id:version,checks:{durable_objects:true,rate_limits:true,session_secret_present:true,known_bindings_only:true,compatibility:true,migration:true,cron_disabled:true,preview_urls_disabled:true,workers_dev_disabled:false}};
  expect(pinUploadDeployment(report,mode)).toEqual(grant);
  expect(()=>pinUploadDeployment({...report,active_version_id:next},mode)).toThrow("Expected active version");
  expect(()=>pinUploadDeployment({...report,checks:{...report.checks,migration:false}},mode)).toThrow("Hosted baseline");
 });
 it("refuses a different latest upload, changed active deployment, or enabled previews",async()=>{
  await expect(prepareUpload(creds,grant,cloud({latest:next}))).rejects.toThrow("Latest upload");
  await expect(prepareUpload(creds,grant,cloud({active:next}))).rejects.toThrow("Hosted baseline");
  await expect(prepareUpload(creds,grant,cloud({previews:true}))).rejects.toThrow("Hosted baseline");
 });
 it("checks new version bindings and SHA while preserving active deployment",async()=>{
  const fingerprint=await prepareUpload(creds,grant,cloud());
  expect(await confirmUpload(creds,grant,fingerprint,cloud({latest:next}))).toMatchObject({uploaded_version_id:next,active_version_id:version,bindings_preserved:true,activated:false,activation_approved:false});
  await expect(confirmUpload(creds,grant,fingerprint,cloud({latest:next,changedBinding:true}))).rejects.toThrow("not verified");
  await expect(confirmUpload(creds,grant,fingerprint,cloud({latest:next,marker:"b".repeat(40)}))).rejects.toThrow("not verified");
  await expect(confirmUpload(creds,grant,fingerprint,cloud())).rejects.toThrow("not observed");
 });
});


describe("GitHub CI API credential and rate limit handling",()=>{
 const path="workflows/znect-ci-bridge.yml/runs?event=push&head_sha="+sha+"&per_page=30";
 it("uses only the fixed GitHub read endpoint and optionally authenticates",async()=>{
  const read=githubReader("fixture-read-token",async(url:string,init:RequestInit)=>{
   expect(url).toBe("https://api.github.com/repos/Znect-god/znect-all-plugins/actions/"+path);
   expect(init.method).toBe("GET");expect(init.redirect).toBe("error");
   expect((init.headers as Record<string,string>).Authorization).toBe("Bearer fixture-read-token");
   return Response.json({workflow_runs:[]});
  });
  expect(await read(path)).toEqual({workflow_runs:[]});
  await expect(read("https://untrusted.invalid")).rejects.toThrow("Unexpected GitHub CI endpoint");
  expect(()=>githubReader("invalid\nheader")).toThrow("Invalid GitHub CI read credential");
 });
 it("reports primary limits and retry hints without returning raw response or credential",async()=>{
  const read=githubReader("fixture-read-token",async()=>new Response("private response fixture-read-token",{status:403,headers:{"x-ratelimit-remaining":"0","x-ratelimit-reset":"1795978800","retry-after":"60"}}));
  await expect(read(path)).rejects.toThrow("HTTP 403 rate_limited reset_epoch=1795978800 retry_after_seconds=60; credential=configured");
 });
 it("does not assume every 403 is a rate limit and never retries denial automatically",async()=>{
  let calls=0;
  const read=githubReader("",async(_url:string,init:RequestInit)=>{
   calls++;expect((init.headers as Record<string,string>).Authorization).toBeUndefined();
   return new Response("private error body",{status:403});
  });
  await expect(read(path)).rejects.toThrow("HTTP 403 access_denied_or_secondary_limit; credential=anonymous");
  expect(calls).toBe(1);
 });
});
