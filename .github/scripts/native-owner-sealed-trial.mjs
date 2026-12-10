// Fresh exact owner-only trial. Public Worker, existing policy and secret bindings remain unchanged.
// Replace the consumed expired v1 grant with a fresh exact v2 request for the same recipient and run.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {pathToFileURL} from "node:url";
import {cloud,fingerprint,client,secretNames} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
import {inspectHosted,verifyChecks,githubReader} from "../../plugins/znect-ci-bridge/deploy/public/build.mjs";
import {derive} from "../../plugins/znect-ci-bridge/scripts/native-owner-policy-preflight.mjs";
import {parseSealedGrant,collectSealedReport} from "../../plugins/znect-ci-bridge/scripts/sealed-relay.mjs";
import {verifyConfiguredRevision} from "../../plugins/znect-ci-bridge/scripts/configured-relay.mjs";
import {resolveRun} from "./native-owner-relay-diagnostics-promote.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",worker="znect-ci-bridge",requestPath=".github/znect-cloudflare-request.json";
const source="2f99d447da96204eefb2bda9eb4903f9b1b2203f",engineering=48502681184,artifactRun=48503100601,artifactSource="e2250458b6f014ebf512d7a4bddeb61eaf7b561d",artifactId=16379699738,artifactName="cibridge-native-owner-offline-2f99d44",zipDigest="sha256:2817c2f82d8ac11be22f90fb62b30e1dccfce7bcc98728373a9e6e32d2d8029a",moduleHash="acd60531225510107ab11452efd6a01b6b85a7eaba654493fc5cf33d8017dc15",moduleBytes=2477969;
const old="51bf0837-5ab4-4333-b002-62c1d22a4a4c",oldSource="5157dde8fdd0880852cacaa437d351f60dd7e9d6",initial="3dc7aeda-0f86-4fed-a65c-d23b8c13007b";
const publicVersion="85085097-6be5-4b83-879b-da18f76e1039",publicDeployment="741c6ebd-bb77-4e0f-b3da-b6835e56f5af";
const origin="https://znect-ci-bridge.znect699.workers.dev",publicOrigin="https://znect-ci-bridge-public-candidate.znect699.workers.dev";
const marker="native-owner-multipart-trial-20261210-01",grantName="ZNECT_RELAY_SEALED_GRANT",grantRequest="sealed-owner-multipart-20261210-01",expires="2026-12-10T10:00:00.000Z";
const consumedRequest="sealed-owner-read-20261210-01",consumedExpiry="2026-12-10T08:15:00.000Z";
const recipientFingerprint="cb689e65bfd1ac842b7b3fa0abad4322110c04e307213f3bcfdbe8a8229677d7";
const keep=[...secretNames,"EVENT_STORE","MCP_RATE_LIMITER",grantName],uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,sha40=/^[a-f0-9]{40}$/;
const need=(x,c)=>{if(!x)throw Error(c);};
const canon=v=>Array.isArray(v)?"["+v.map(canon).join(",")+"]":v!==null&&typeof v==="object"?"{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canon(v[k])).join(",")+"}":JSON.stringify(v);
const hash=x=>createHash("sha256").update(x).digest("hex");
const safe=e=>/^[a-z0-9_]{1,100}$/.test(e?.message??"")?e.message:"operation_failed";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const git=args=>execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LC_ALL:"C",GIT_TERMINAL_PROMPT:"0"}}).trim();
function validate(q){
 need(q&&Object.keys(q).sort().join(",")==="operation,prepared_sha,recipient_spki,request_id"&&q.operation==="native_owner_sealed_trial"&&q.request_id===marker&&sha40.test(q.prepared_sha)&&typeof q.recipient_spki==="string"&&q.recipient_spki.length<2048&&hash(Buffer.from(q.recipient_spki,"base64"))===recipientFingerprint,"grant_denied");return q;
}
function guard(){
 const q=validate(JSON.parse(readFileSync(requestPath,"utf8"))),head=git(["rev-parse","HEAD"]),age=Date.now()/1000-Number(git(["log","-1","--format=%ct"]));
 need(Date.now()+120000<Date.parse(expires)&&age>=-30&&age<=1200&&process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_ACTOR==="Znect-god"&&process.env.GITHUB_SHA===head&&git(["rev-parse","HEAD^"])===q.prepared_sha&&git(["diff","--name-only","HEAD^","HEAD"])===requestPath&&git(["status","--porcelain","--untracked-files=no"])===""&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"context_denied");
 need(git(["diff","--name-only",source,head,"--","plugins/znect-ci-bridge"])==="","source_changed");return q;
}
function bindingRows(v){
 const a=v.bindings??v.resources?.bindings,b=Array.isArray(a)?a:a&&typeof a==="object"?Object.entries(a).map(([name,value])=>({...value,name})):null;
 need(Array.isArray(b)&&b.every(x=>typeof x.name==="string"&&typeof x.type==="string")&&new Set(b.map(x=>x.name)).size===b.length,"binding_shape");
 return b.map(x=>x.type==="secret_text"?{name:x.name,type:x.type}:x).sort((a,b)=>a.name.localeCompare(b.name));
}
function runtime(v){
 need(/^2026-11-11(?:T00:00:00(?:\.000)?Z)?$/.test(v.compatibility_date??"")&&canon(v.compatibility_flags)===canon(["nodejs_compat"])&&(v.migration_tag==null||v.migration_tag==="v1")&&(!v.migrations||!Object.keys(v.migrations).length)&&!v.assets&&!v.containers?.length,"runtime_drift");
 if(v.exports)for(const [n,e] of Object.entries(v.exports))need(e&&(e.state==null||e.state==="created")&&(e.type==="durable-object"?n==="BuildEventStore"&&e.storage==="sqlite"&&!e.container:e.type==="worker"&&["default","ZnectNativeReadV2"].includes(n)),"export_drift");
}
function payload(v,code,grant,priorGrant){
 runtime(v);need(v.id===old&&v.annotations?.["workers/tag"]===oldSource&&v.migration_tag==="v1"&&bindingRows(v).map(x=>x.name).sort().join(",")===[...keep].sort().join(",")&&hash(code)===moduleHash&&code.length===moduleBytes,"baseline_identity");
 need(bindingRows(v).some(b=>b.name===grantName&&b.type==="plain_text"&&b.text===priorGrant)&&Date.now()>=Date.parse(consumedExpiry),"existing_grant_changed");
 const result={compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],main_module:"index.js",bindings:[...keep.filter(name=>name!==grantName).map(name=>({name,type:"inherit",old_name:name,version_id:old})),{name:grantName,type:"plain_text",text:grant}],annotations:{"workers/tag":source,"workers/message":marker},modules:[{name:"index.js",content_type:"application/javascript+module",content_base64:code.toString("base64")}]};
 for(const k of ["limits","placement","cache_options","usage_model","tail_consumers"])if(v[k]!=null)result[k]=v[k];return result;
}
function confirm(a,b,id,grant,code){
 runtime(b);need(uuid.test(id)&&b.id===id&&id!==old&&b.annotations?.["workers/tag"]===source&&b.annotations?.["workers/message"]===marker,"candidate_identity");
 const rows=bindingRows(b),extra=rows.filter(x=>x.name===grantName);
 need(extra.length===1&&extra[0].type==="plain_text"&&extra[0].text===grant&&canon(rows.filter(x=>x.name!==grantName))===canon(bindingRows(a).filter(x=>x.name!==grantName)),"candidate_binding_drift");
 for(const k of ["limits","placement","cache_options","usage_model","tail_consumers"])need(canon(a[k]??null)===canon(b[k]??null),"runtime_settings_changed");
 need(b.main_module==="index.js"&&b.modules?.length===1&&b.modules[0].name==="index.js"&&b.modules[0].content_type==="application/javascript+module"&&Buffer.from(b.modules[0].content_base64??"","base64").equals(code),"module_changed");
}
const rows=id=>[{version_id:id,percentage:100}];
const same=(a,b)=>Array.isArray(a)&&a.length===b.length&&new Set(a.map(x=>x.version_id)).size===a.length&&a.every(x=>b.some(y=>y.version_id===x.version_id&&y.percentage===x.percentage));
export async function allocationTrial({get,next,checkBase,checkCandidate,probe,publicCheck,observe,guard,pause}){
 const result={activated:false,preview_verified:false,rollback_verified:false,manual_inspection_required:false,writes:0};
 let owned=initial,expected=rows(old),uncertain=false;
 const read=async()=>{const d=(await get("/deployments?per_page=1")).deployments?.[0];need(uuid.test(d?.id??"")&&Array.isArray(d.versions),"allocation_invalid");return d;};
 const own=async()=>{const d=await read();need(d.id===owned&&same(d.versions,expected),"allocation_changed");};
 const move=async a=>{await own();const prior={id:owned,rows:expected};uncertain=true;const x=await get("/deployments",{strategy:"percentage",versions:a});need(uuid.test(x?.id??"")&&x.id!==prior.id,"deployment_receipt_unknown");owned=x.id;expected=a;uncertain=false;result.writes++;for(let i=0;i<5;i++){const d=await read();if(d.id===owned&&same(d.versions,expected))return;need(d.id===prior.id&&same(d.versions,prior.rows),"allocation_changed");if(i<4)await pause();}throw Error("allocation_not_converged");};
 try{
  guard();await own();await checkBase();await checkCandidate(false);await publicCheck();await probe(null);guard();
  await move([...rows(old),{version_id:next,percentage:0}]);await checkCandidate(true);await own();const start=Date.now();await probe(next);need(await observe(start,Date.now()),"preview_attribution_unverified");result.preview_verified=true;
  guard();await checkBase();await checkCandidate(true);await publicCheck();await own();await move(rows(next));await pause();await checkCandidate(true);await probe(null);await publicCheck();await own();
  result.activated=true;result.active_deployment=owned;return result;
 }catch(e){result.failure=safe(e);if(uncertain)result.manual_inspection_required=true;else if(result.writes){try{await own();await checkBase();await publicCheck();await move(rows(old));await pause();await probe(null);await publicCheck();await own();result.rollback_verified=true;result.restored_deployment=owned;}catch(e){result.rollback_failure=safe(e);result.manual_inspection_required=true;}}return result;}
}
async function selfTest(){
 const next="11111111-1111-4111-8111-111111111111";
 async function run(mode){let state={id:initial,versions:rows(old)},writes=0;const get=async(_p,body)=>{if(!body)return {deployments:[state]};state={id:["22222222-2222-4222-8222-222222222222","33333333-3333-4333-8333-333333333333","44444444-4444-4444-8444-444444444444"][writes++],versions:body.versions};return {id:state.id};};const r=await allocationTrial({get,next,checkBase:async()=>{},checkCandidate:async()=>{},probe:async override=>{if(mode==="preview"&&override)throw Error("preview_failed");if(mode==="active"&&state.versions.length===1&&state.versions[0].version_id===next)throw Error("active_failed");},publicCheck:async()=>{},observe:async()=>mode!=="attribution",guard:()=>{},pause:async()=>{}});return {r,state,writes};}
 const ok=await run("ok");assert.equal(ok.r.activated,true);assert.equal(ok.writes,2);
 for(const mode of ["preview","active","attribution"]){const f=await run(mode);assert.equal(f.r.activated,false);assert.equal(f.r.rollback_verified,true);assert.deepEqual(f.state.versions,rows(old));}
 assert.throws(()=>validate({operation:"native_owner_sealed_trial",request_id:marker,prepared_sha:"a".repeat(40),recipient_spki:"forged"}));
 console.log("SEALED_OWNER_TRIAL_FIXTURES PASS");
}
async function json(url,headers,body,cap=18*1024*1024){
 const r=await fetch(url,{method:body?"POST":"GET",headers:{...headers,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(body?60000:20000)});
 if(!r.ok){await r.body?.cancel();throw Error("http_"+r.status);}
 let n=0;const chunks=[];for await(const b of r.body){n+=b.length;need(n<=cap,"response_limit");chunks.push(b);}return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
async function main(){
 if(process.argv[2]==="--self-test")return selfTest();need(process.argv.length===2,"argument_denied");const q=guard();
 const dir=join(process.env.RUNNER_TEMP,"cibridge-reviewed-sealed-artifact");need(readdirSync(dir).sort().join(",")==="index.js,manifest.json","artifact_inventory");
 const code=readFileSync(join(dir,"index.js")),manifest=JSON.parse(readFileSync(join(dir,"manifest.json"),"utf8"));
 need(code.length===moduleBytes&&hash(code)===moduleHash&&manifest.source_sha===source&&manifest.engineering_run===engineering&&manifest.module_sha256===moduleHash&&manifest.module_bytes===moduleBytes&&manifest.deployment_authorized===false&&manifest.cloud_writes===0,"artifact_identity");
 const gh=process.env.ZNECT_GITHUB_CI_READ_TOKEN,ghHeaders={Accept:"application/vnd.github+json","User-Agent":"Znect-Owner-Sealed-Trial",Authorization:"Bearer "+gh};
 need(await verifyChecks(source,githubReader(gh))===engineering,"engineering_run_changed");
 const ar=await json("https://api.github.com/repos/"+repo+"/actions/runs/"+artifactRun,ghHeaders),arts=await json("https://api.github.com/repos/"+repo+"/actions/runs/"+artifactRun+"/artifacts?per_page=100",ghHeaders);
 need(ar.head_sha===artifactSource&&ar.head_repository?.full_name===repo&&ar.status==="completed"&&ar.conclusion==="success"&&arts.artifacts.filter(a=>a.id===artifactId&&a.name===artifactName&&a.expired===false&&a.digest===zipDigest).length===1,"artifact_provenance");
 const credentials={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},get=cloud(credentials);
 const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{64}$/.test(web??"")&&/^[a-f0-9]{64}$/.test(mcp??"")&&web!==mcp,"keys_unavailable");
 const policy=derive(process.env.ZNECT_CIBRIDGE_POLICY_CANDIDATE),route=policy.routes.find(r=>r.id==="central-main"),pin=route?.recipe_bindings?.[0];
 need(route?.recipe_bindings?.length===1&&route.mode==="strict"&&policy.destination.repository==="Znect-god/znect-build"&&policy.destination.branch==="ci-reports","policy_scope");
 const workflow="64e8a11e-f128-408b-8f11-ac6fd15133dc",w=await json("https://circleci.com/api/v2/workflow/"+workflow,{Accept:"application/json","Circle-Token":process.env.CIRCLECI_ACCEPTANCE_TOKEN},undefined,262144),runId=resolveRun(w);
 const grant=canon({schema_version:2,request_id:grantRequest,route_id:route.id,run_id:runId,product_id:pin.product.id,recipe_sha:pin.recipe_sha,source_sha:pin.source_sha,destination_repository:policy.destination.repository,destination_branch:policy.destination.branch,bridge_origin:origin,expires_at:expires,recipient_spki:q.recipient_spki,recipient_sha256:recipientFingerprint});
 const g=parseSealedGrant(grant);
 const priorGrant=canon({...g,schema_version:1,request_id:consumedRequest,expires_at:consumedExpiry});
 need(Date.now()>=Date.parse(consumedExpiry),"previous_grant_not_expired");
 // Independent exact provider recipe check. The protected Web read below must
 // corroborate the run/project and complete workflow/job inventory.
 const ciHeaders={Accept:"application/json","Circle-Token":process.env.CIRCLECI_ACCEPTANCE_TOKEN};
 const pipeline=await json("https://circleci.com/api/v2/pipeline/"+runId,ciHeaders,undefined,262144);
 const values=await json("https://circleci.com/api/v2/pipeline/"+runId+"/values",ciHeaders,undefined,262144);
 const request={version:1,request_id:grantRequest,route_id:route.id,run_id:runId,product_id:pin.product.id,recipe_sha:pin.recipe_sha,source_sha:pin.source_sha,recipe_branch:route.branches[0],target:pin.target,source_repository:pin.product.repository,source_ref:pin.product.source_ref,...(pin.product.source_path===undefined?{}:{source_path:pin.product.source_path}),not_before:"2026-12-09T10:24:05.279Z",expires_at:expires};
 const ctx={request,route,destination:policy.destination};
 let independentDigest=null;
 const evidence=async c=>{
  const read=(p,args={})=>c.call(p+"?"+new URLSearchParams({project_id:route.project_id,connection_id:route.connection_id,...args}),web);
  const observed=await read("/api/v1/runs/"+runId);
  need(observed.project?.id===route.project_id&&observed.connection?.id===route.connection_id&&observed.run?.id===runId&&observed.run.createdAt===request.not_before&&observed.run.status==="failed","independent_run_scope");
  const full=verifyConfiguredRevision({run:observed.run,pipeline,values,route,projectSlug:pipeline.project_slug,request});
  need(full===pin.recipe_sha,"independent_recipe");
  const result=await collectSealedReport(g,ctx,{...observed.run,commitSha:full},(p,args)=>p==="/api/v1/runs/"+runId&&Object.keys(args??{}).length===0?Promise.resolve(observed):read(p,args),()=>Date.now()<Date.parse(expires),[web,mcp],{evidenceOnly:true});
  const proof=result.evidence;
  need(proof.value.jobs.length===1&&proof.value.jobs[0].actions.length===4&&proof.value.jobs[0].actions.every(a=>a.streams.length===2),"independent_inventory");
  if(independentDigest===null)independentDigest=proof.sha256;else need(independentDigest===proof.sha256,"independent_evidence_changed");
  return proof.sha256;
 };
 const policyDigest=hash(canon(policy)),base="https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers/workers/"+worker+"/versions",headers={Authorization:"Bearer "+credentials.token,Accept:"application/json"};
 const beta=async(id,include=false)=>{const x=await json(base+"/"+id+(include?"?include=modules":""),headers);need(x.success===true&&x.result?.id===id,"beta_identity");return x.result;};
 const stripGrant=v=>{const raw=v.resources.bindings,list=Array.isArray(raw)?raw:Object.entries(raw).map(([name,b])=>({...b,name}));need(list.filter(x=>x.name===grantName).length===1,"grant_binding_count");return {...v,resources:{...v.resources,bindings:list.filter(x=>x.name!==grantName)}};};
 const oldMeta=await get("/versions/"+old),fp=fingerprint(stripGrant(oldMeta)),a=await beta(old);
 need(bindingRows(a).some(b=>b.name===grantName&&b.type==="plain_text"&&b.text===priorGrant),"existing_grant_changed");
 const checkBase=async()=>{const v=await get("/versions/"+old),[s,h]=await Promise.all([get("/schedules"),get("/subdomain")]);need(v.id===old&&v.annotations?.["workers/tag"]===oldSource&&fingerprint(stripGrant(v))===fp&&s.schedules?.length===1&&s.schedules[0].cron==="* * * * *"&&h.enabled===true&&h.previews_enabled===true,"baseline_drift");};
 const publicCheck=async()=>{const p=await inspectHosted(credentials);need(p.deployment_id===publicDeployment&&p.active_version_id===publicVersion,"public_allocation_changed");const h=await client(publicOrigin,web,mcp).call("/health");need(h.status==="ok"&&h.configured_source_sha==="41eaae218266f994867aa947437d132e7a9634ee","public_identity_changed");};
 const probe=async override=>{const c=client(origin,web,mcp,override??undefined),identity=(x,mode)=>need(x?.service==="znect-ci-bridge"&&x.product_version==="2.0.0"&&x.active_mode===mode&&x.client_authentication==="verified_for_this_request"&&x.permissions==="read-only","runtime_identity_changed");identity(await c.call("/api/v1/bridge",web),"standard");identity(await c.rpc("get_bridge_info",{}),"mcp");const result=await json(origin+"/internal/relay-policy-status",{Authorization:"Bearer "+web,Accept:"application/json","x-znect-expected-policy-sha256":policyDigest,...(override?{"Cloudflare-Workers-Version-Overrides":worker+'="'+override+'"'}:{})},undefined,4096);need(result.policy_matches===true,"policy_digest_mismatch");const x=c.select(await c.call("/api/v1/projects",web)),y=c.select(await c.rpc("list_projects",{}));need(x.project_id===route.project_id&&x.connection_id===route.connection_id&&canon(x)===canon(y),"scope_changed");await evidence(c);};
 await checkBase();await publicCheck();await probe(null);
 const d=(await get("/deployments?per_page=1")).deployments?.[0];need(d?.id===initial&&same(d.versions,rows(old))&&(await get("/versions?per_page=1")).items?.[0]?.id===old,"allocation_drift");
 guard();const body=payload(a,code,grant,priorGrant),created=await json(base+"?deploy=false",headers,body);need(created.success===true&&uuid.test(created.result?.id??"")&&created.result.id!==old,"upload_unconfirmed");const next=created.result.id;
 console.log("SEALED_OWNER_INACTIVE_UPLOAD "+JSON.stringify({version:next,source,traffic_changed:false}));
 await sleep(3000);confirm(a,await beta(next,true),next,grant,code);
 const checkCandidate=async(staged)=>{const v=await get("/versions/"+next),b=await beta(next);need(v.id===next&&v.annotations?.["workers/tag"]===source&&v.annotations?.["workers/message"]===marker&&b.id===next&&canon(bindingRows(b).filter(x=>x.name!==grantName))===canon(bindingRows(a).filter(x=>x.name!==grantName))&&bindingRows(b).some(x=>x.name===grantName&&x.type==="plain_text"&&x.text===grant),"candidate_binding_changed");const stripped=stripGrant(v),rt=v.resources.script_runtime;need(!staged||rt.migration_tag==="v1","candidate_metadata_changed");need(fingerprint({...stripped,resources:{...stripped.resources,script_runtime:{...rt,migration_tag:"v1"}}})===fp,"candidate_resource_changed");};
 const observe=async(from,to)=>{for(let i=0;i<12;i++){await sleep(10000);const filter=(key,value)=>({key,value,type:"string",operation:"eq"}),body={queryId:"owner-sealed-preview",timeframe:{from,to:to+1000},dry:true,limit:50,view:"events",parameters:{filters:[filter("$workers.scriptName",worker),filter("$workers.scriptVersion.id",next),filter("$workers.eventType","fetch")],filterCombination:"and"}};const x=await json("https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers/observability/telemetry/query",headers,body,2*1024*1024);need(x.success===true,"telemetry_rejected");const paths=new Set();for(const e of x.result?.events?.events??[]){const v=e["$workers"];if(v?.scriptName!==worker||v.scriptVersion?.id!==next||v.eventType!=="fetch"||v.truncated===true||v.preview||e.timestamp<from||e.timestamp>to+1000||(v.event?.response?.status??e["$metadata"]?.statusCode)!==200)continue;const p=v.event?.request?.path??new URL(v.event?.request?.url??"https://invalid.invalid/").pathname;if(["/api/v1/bridge","/mcp","/internal/relay-policy-status"].includes(p))paths.add(p);}console.log("SEALED_PREVIEW_ATTRIBUTION "+JSON.stringify({attempt:i+1,matched_route_count:paths.size}));if(paths.size===3)return true;}return false;};
 const result=await allocationTrial({get,next,checkBase,checkCandidate,probe,publicCheck,observe,guard,pause:()=>sleep(7000)});
 console.log("SEALED_OWNER_TRIAL "+JSON.stringify({...result,source,version:next,request_id:grantRequest,recipient_sha256:recipientFingerprint,expires_at:expires,public_unchanged:result.activated||result.rollback_verified,evidence_sha256:result.activated?independentDigest:null,report_delivered:false}));if(!result.activated)process.exitCode=2;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("SEALED_OWNER_TRIAL_FAILED "+safe(e));process.exitCode=2;});
