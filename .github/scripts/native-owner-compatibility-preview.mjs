// Verify the previously uploaded quota-compatible intermediate version at 0%.
// Never enable new privileges, dispatch provider jobs or replay sealed grants.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {cloud,client,versionOrigin} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
import {verifyChecks,githubReader,inspectHosted} from "../../plugins/znect-ci-bridge/deploy/public/build.mjs";
import {derive} from "../../plugins/znect-ci-bridge/scripts/native-owner-policy-preflight.mjs";
import {sealedPolicyDigest} from "../../plugins/znect-ci-bridge/scripts/sealed-relay.mjs";
import {verifyConfiguredRevision} from "../../plugins/znect-ci-bridge/scripts/configured-relay.mjs";
import {collectCircleCiRunReport} from "../../plugins/znect-ci-bridge/scripts/run-report-client.mjs";
import {deriveSealedEvidence,canonicalEvidence} from "../../plugins/znect-ci-bridge/scripts/sealed-report-evidence.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",path=".github/znect-cloudflare-request.json",marker="native-owner-quota-compat-preview-20261210-01";
const old="6132df59-c4b5-4e2b-8aef-253569e1039d",deployment="35febd20-641d-4e8a-86d6-190c1383da29",next="5110c811-df3f-4e7f-bb8b-6abc9b89c1c7",oldSource="2f99d447da96204eefb2bda9eb4903f9b1b2203f",source="67a2965885edb5604065209c2aeda8cfc8790c31";
const worker="znect-ci-bridge",origin="https://znect-ci-bridge.znect699.workers.dev",preview=origin;
const runId="93910297-a58e-4cbe-aebe-1bcc39b172a6",recipe="12367e251c03fedf19dfc64c7e14241cdc587425",projectId="znect-build",connectionId="circleci-main";
const expectedEvidence="f89740e69bbe20ee53e449201104514ad1f8aa68549eb064e42a4660ebeb88a9";
const compatibilitySource="688786ce45b621f93b647ca6561c1faaa91473e9",fullVersion="c5cb7f6f-1db7-47ed-8823-529684b089ac";
const expectedModule="2e7ce27bccd457ad28513b028603cd7be32c08f92ef1025a63f65481c32daa4c";
const need=(v,code)=>{if(!v)throw Error(code);};
const git=args=>execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LC_ALL:"C",GIT_TERMINAL_PROMPT:"0"}}).trim();
const hash=v=>createHash("sha256").update(v).digest("hex");
function guard(){
 const q=JSON.parse(readFileSync(path,"utf8")),head=git(["rev-parse","HEAD"]),age=Date.now()/1000-Number(git(["log","-1","--format=%ct"]));
 need(Object.keys(q).sort().join(",")==="operation,request_id"&&q.operation==="native_owner_quota_compat_preview"&&q.request_id===marker&&process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_ACTOR==="Znect-god"&&process.env.GITHUB_SHA===head&&age>=-30&&age<=1800&&git(["diff","--name-only","HEAD^","HEAD"])===path&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"context_denied");
 need(git(["diff","--name-only",source,head,"--","plugins/znect-ci-bridge/src","plugins/znect-ci-bridge/scripts","plugins/znect-ci-bridge/deploy","plugins/znect-ci-bridge/package.json","plugins/znect-ci-bridge/package-lock.json"])==="","runtime_source_changed");
}
const bounded=async(r,max=1048576)=>{if(!r.ok){const status=r.status;await r.body?.cancel();throw Error("http_"+status);}let n=0;const chunks=[];for await(const b of r.body){n+=b.length;need(n<=max,"response_limit");chunks.push(b);}return JSON.parse(Buffer.concat(chunks).toString("utf8"));};
function bindingProof(v,enabled){
 const raw=v.bindings??v.resources?.bindings,rows=Array.isArray(raw)?raw:raw&&typeof raw==="object"?Object.entries(raw).map(([name,value])=>({...value,name})):null;
 need(Array.isArray(rows)&&new Set(rows.map(x=>x.name)).size===rows.length,"binding_shape");
 const flag=rows.filter(x=>x.name==="ZNECT_OWNER_FULL_LOG_EXPORTS");
 need(enabled?flag.length===1&&flag[0].type==="plain_text"&&flag[0].text==="true":flag.length===0,"report_flag_changed");
 const safe=rows.filter(x=>x.name!=="ZNECT_OWNER_FULL_LOG_EXPORTS").map(x=>x.type==="secret_text"?{name:x.name,type:x.type}:x).sort((a,b)=>a.name.localeCompare(b.name));
 need(safe.length===11&&safe.some(x=>x.name==="ZNECT_RELAY_SEALED_GRANT"&&x.type==="plain_text"&&Date.parse(JSON.parse(x.text).expires_at)<=Date.now())&&!safe.some(x=>x.name==="ZNECT_OWNER_ARTIFACT_DOWNLOADS"),"unexpected_authority");
 return hash(canonicalEvidence(safe));
}
const rows=[{version_id:old,percentage:100}],staged=[...rows,{version_id:next,percentage:0}];
const uuid=/^[a-f0-9-]{36}$/i;
const same=(a,b)=>Array.isArray(a)&&a.length===b.length&&new Set(a.map(x=>x.version_id)).size===a.length&&a.every(x=>b.some(y=>x.version_id===y.version_id&&x.percentage===y.percentage));
async function withZeroTraffic({get,verifyOld,checkBaseline,probe,guard,pause,receipt}){
 let owned=deployment,allocation=rows,uncertain=false;
 const read=async()=>{const d=(await get("/deployments?per_page=1")).deployments?.[0];need(uuid.test(d?.id??"")&&Array.isArray(d.versions),"allocation_invalid");return d;};
 const requireState=async()=>{const d=await read();need(d.id===owned&&same(d.versions,allocation),"allocation_changed");};
 const move=async(target)=>{
  await requireState();const prior={id:owned,rows:allocation};uncertain=true;
  const r=await get("/deployments",{strategy:"percentage",versions:target});
  need(uuid.test(r?.id??"")&&r.id!==prior.id,"deployment_receipt_unknown");
  receipt.cloud_writes++;owned=r.id;allocation=target;uncertain=false;
  for(let i=0;i<5;i++){const d=await read();if(d.id===owned&&same(d.versions,allocation))return;need(d.id===prior.id&&same(d.versions,prior.rows),"allocation_changed");if(i<4)await pause();}
  throw Error("allocation_not_converged");
 };
 try{
  guard();await requireState();await verifyOld();await checkBaseline();await requireState();
  await move(staged);receipt.stage_deployment=owned;await requireState();
  await probe();await requireState();await checkBaseline();receipt.attribution_method="version_telemetry";receipt.preview_verified=true;
 }catch(e){receipt.failure=/^[a-z0-9_]{1,100}$/.test(e?.message??"")?e.message:"operation_failed";receipt.complete=false;}
 finally{
  if(uncertain)receipt.manual_inspection_required=true;
  else if(receipt.cloud_writes>0){try{
    await requireState();await verifyOld();await requireState();await move(rows);await pause();await requireState();await checkBaseline();
    receipt.rollback_verified=true;receipt.restored_deployment=owned;
   }catch(e){receipt.rollback_failure=/^[a-z0-9_]{1,100}$/.test(e?.message??"")?e.message:"rollback_failed";receipt.manual_inspection_required=true;}
  }
 }
 receipt.complete=receipt.preview_verified===true&&receipt.report_verified===true&&receipt.rollback_verified===true&&!receipt.failure&&!receipt.manual_inspection_required;
}
async function selfTest(){
 const cases=["ok","probe_failure","unknown_write","external_change","baseline_failure"];
 for(const mode of cases){
  let state={id:deployment,versions:rows},writes=0,probes=0;const receipt={cloud_writes:0};
  await withZeroTraffic({receipt,get:async(p,b)=>{if(!b)return {deployments:[state]};writes++;if(mode==="unknown_write")throw Error("write_unknown");state={id:writes===1?"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",versions:b.versions};return {id:state.id};},verifyOld:async()=>{},checkBaseline:async()=>{if(mode==="baseline_failure")throw Error("baseline_failed");},guard:()=>{},pause:async()=>{},probe:async()=>{probes++;if(mode==="probe_failure")throw Error("probe_failed");if(mode==="external_change")state={id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",versions:rows};receipt.report_verified=true;}});
  if(mode==="ok"){assert.equal(receipt.complete,true);assert.equal(writes,2);assert.equal(receipt.rollback_verified,true);assert.deepEqual(state.versions,rows);}
  else if(mode==="probe_failure"){assert.equal(receipt.complete,false);assert.equal(writes,2);assert.equal(receipt.rollback_verified,true);}
  else if(mode==="unknown_write"||mode==="external_change"){assert.equal(receipt.complete,false);assert.equal(writes,1);assert.equal(receipt.manual_inspection_required,true);}
  else{assert.equal(writes,0);assert.equal(probes,0);assert.equal(receipt.complete,false);}
 }
 console.log("NATIVE_COMPAT_STAGE_FIXTURES 5/5 PASS");
}

async function main(){
 if(process.argv[2]==="--self-test")return selfTest();
 need(process.argv.length===2,"argument_denied");guard();
 const receipt={source:compatibilitySource,version:next,active_version:old,cloud_writes:0,provider_dispatches:0,activated:false,new_provider_run:false,report_verified:false,private_publication:false,raw_report_exported:false};
 let stage="metadata";
 try{
  const github=githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||"");
  need(await verifyChecks(compatibilitySource,github)===48523330140&&await verifyChecks(source,github)===48549031361,"engineering_run_changed");
  need(git(["rev-parse",compatibilitySource+":plugins/znect-ci-bridge/src/events.ts"])===git(["rev-parse",source+":plugins/znect-ci-bridge/src/events.ts"]),"quota_handler_changed");
  const credentials={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},get=cloud(credentials);
  const beta=async(id,modules=false)=>{
   need([old,next,fullVersion].includes(id)&&(!modules||id===next),"version_denied");
   const r=await fetch("https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers/workers/"+worker+"/versions/"+id+(modules?"?include=modules":""),{method:"GET",headers:{Authorization:"Bearer "+credentials.token,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
   const v=await bounded(r,18*1024*1024);need(v.success===true&&v.result?.id===id,"version_identity");return v.result;
  };
  const [a,b,full,h,s]=await Promise.all([beta(old),beta(next,true),beta(fullVersion),get("/subdomain"),get("/schedules")]);
  need(a.annotations?.["workers/tag"]===oldSource&&b.annotations?.["workers/tag"]===compatibilitySource&&b.annotations?.["workers/message"]==="native-owner-session-candidate-upload-20261210-04"&&full.annotations?.["workers/tag"]===source&&h.enabled===true&&h.previews_enabled===true&&s.schedules?.length===1&&s.schedules[0].cron==="* * * * *","metadata_identity");
  need(bindingProof(a,false)===bindingProof(b,false)&&bindingProof(a,false)===bindingProof(full,true)&&canonicalEvidence(a.compatibility_flags)===canonicalEvidence(b.compatibility_flags)&&a.compatibility_date===b.compatibility_date&&(!b.migrations||Object.keys(b.migrations).length===0),"binding_drift");
  need(b.modules?.length===1&&b.modules[0].name==="index.js"&&hash(Buffer.from(b.modules[0].content_base64,"base64"))===expectedModule,"module_integrity");
  receipt.metadata_verified=true;
  const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN,provider=process.env.CIRCLECI_ACCEPTANCE_TOKEN;
  need(/^[a-f0-9]{64}$/.test(web??"")&&/^[a-f0-9]{64}$/.test(mcp??"")&&web!==mcp&&!!provider,"credentials_unavailable");
  const policy=derive(process.env.ZNECT_CIBRIDGE_POLICY_CANDIDATE),route=policy.routes.find(r=>r.id==="central-main"),pin=route?.recipe_bindings?.[0];
  need(route?.project_id===projectId&&route.connection_id===connectionId&&route.recipe_bindings.length===1&&pin.recipe_sha===recipe&&pin.product.id==="znect-build","policy_scope");
  const publicCheck=async()=>{const p=await inspectHosted(credentials);need(p.active_version_id==="85085097-6be5-4b83-879b-da18f76e1039"&&p.deployment_id==="741c6ebd-bb77-4e0f-b3da-b6835e56f5af","public_allocation_changed");};
  const qs=new URLSearchParams({project_id:projectId,connection_id:connectionId}),runPath="/api/v1/runs/"+runId;
  const probe=async(override)=>{
   const c=client(origin,web,mcp,override),info=await c.call("/api/v1/bridge",web),mc=await c.rpc("get_bridge_info",{});
   need(info.product_version==="2.0.0"&&info.active_mode==="standard"&&info.client_authentication==="verified_for_this_request"&&!info.full_run_export&&!info.artifact_download&&mc.product_version==="2.0.0"&&mc.active_mode==="mcp"&&!mc.full_run_export,"compatibility_capability");
   await c.call("/api/v1/projects",mcp,undefined,[401]);await c.call("/api/v1/projects",null,undefined,[401]);
   const w=c.select(await c.call("/api/v1/projects",web)),m=c.select(await c.rpc("list_projects",{}));
   need(w.project_id===projectId&&w.connection_id===connectionId&&canonicalEvidence(w)===canonicalEvidence(m),"scope_changed");
   const s=await bounded(await fetch(origin+"/internal/relay-policy-status",{method:"GET",headers:{Authorization:"Bearer "+web,Accept:"application/json","x-znect-expected-policy-sha256":sealedPolicyDigest(policy),...(override?{"Cloudflare-Workers-Version-Overrides":worker+"=\""+override+"\""}:{})},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)}));
   need(s.policy_matches===true,"policy_digest_mismatch");
   return c;
  };
  const oldClient=client(origin,web,mcp);
  const checkBaseline=async()=>{const info=await oldClient.call("/api/v1/bridge",web);need(info.product_version==="2.0.0"&&info.client_authentication==="verified_for_this_request"&&!info.full_run_export&&!info.artifact_download,"baseline_capability");await publicCheck();};
  const verifyOld=async()=>{const v=await beta(old);need(v.annotations?.["workers/tag"]===oldSource&&bindingProof(v,false)===bindingProof(a,false),"old_metadata_drift");};
  const observe=async(from,to)=>{
   const filter=(key,value)=>({key,value,type:"string",operation:"eq"}),body={queryId:"native-owner-quota-compat-preview",timeframe:{from,to:to+1000},dry:true,limit:50,view:"events",parameters:{filters:[filter("$workers.scriptName",worker),filter("$workers.scriptVersion.id",next),filter("$workers.eventType","fetch")],filterCombination:"and"}};
   for(let i=0;i<3;i++){
    await new Promise(r=>setTimeout(r,5000));
    const r=await fetch("https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers/observability/telemetry/query",{method:"POST",headers:{Authorization:"Bearer "+credentials.token,Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify(body),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
    const v=await bounded(r,2*1024*1024),events=v.result?.events?.events;need(v.success===true&&Array.isArray(events)&&events.length<=50,"telemetry_shape");
    const paths=new Set();for(const e of events){const w=e?.["$workers"];if(!Number.isSafeInteger(e?.timestamp)||e.timestamp<from||e.timestamp>to+1000||w?.scriptName!==worker||w.scriptVersion?.id!==next||w.eventType!=="fetch"||w.preview||w.truncated===true||(w.event?.response?.status??e?.["$metadata"]?.statusCode)!==200)continue;
     let p=w.event?.request?.path;try{if(typeof p!=="string"){const u=new URL(w.event?.request?.url??"");if(u.origin!==origin)continue;p=u.pathname;}}catch{continue;}if(["/api/v1/bridge","/mcp","/internal/relay-policy-status",runPath].includes(p))paths.add(p);
    }
    receipt.attributed_paths=paths.size;if(paths.size===4)return true;
   }
   return false;
  };
  await publicCheck();
  stage="zero_traffic_preview";
  await withZeroTraffic({get,verifyOld,checkBaseline,guard,pause:()=>new Promise(r=>setTimeout(r,5000)),receipt,probe:async()=>{
   await new Promise(r=>setTimeout(r,20000));const start=Date.now();
   stage="legacy_web_mcp";const c=await probe(next);
   const detail=await c.call(runPath+"?"+qs,web),m=await c.rpc("get_run_details",{project_id:projectId,connection_id:connectionId,run_id:runId});
   need(detail.run?.id===runId&&detail.run.projectId===projectId&&detail.run.providerPhase==="ended"&&detail.run.status==="failed"&&m.run?.id===runId&&m.run.projectId===projectId&&canonicalEvidence(detail.workflows)===canonicalEvidence(m.workflows),"run_parity");
   const readProvider=async suffix=>bounded(await fetch("https://circleci.com/api/v2/pipeline/"+runId+suffix,{method:"GET",headers:{"Circle-Token":provider,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)}),262144);
   const pipeline=await readProvider(""),values=await readProvider("/values");
   need(verifyConfiguredRevision({run:detail.run,pipeline,values,route,projectSlug:pipeline.project_slug})===recipe,"revision_identity");receipt.independent_revision_verified=true;
   stage="legacy_report";
   const report=await collectCircleCiRunReport({origin,scope:{provider:"circleci",projectId,connectionId,runId},token:web,transport:"range",deadlineMs:120000,maxRequests:40,maxPages:4,fetcher:(url,options)=>{
    const u=new URL(url);need(u.origin===origin&&options.method==="GET"&&options.redirect==="error"&&u.searchParams.get("project_id")===projectId&&u.searchParams.get("connection_id")===connectionId&&(u.pathname===runPath||/^\/api\/v1\/jobs\/[a-f0-9-]{36}(?:\/(?:logs|tests|artifacts))?$/.test(u.pathname)),"report_path_denied");
    const headers=new Headers(options.headers);headers.set("Cloudflare-Workers-Version-Overrides",worker+"=\""+next+"\"");return fetch(url,{...options,headers});
   }});
   const logs=report.jobs.flatMap(j=>j.actions.flatMap(a=>a.streams)),logBytes=logs.reduce((n,x)=>n+Buffer.byteLength(x.text),0);
   need(report.run_status==="failed"&&report.coverage.jobs_read===1&&report.coverage.actions_observed===4&&logs.length===8&&logBytes===21647,"historical_coverage_mismatch");
   const historyScope={schema_version:1,bridge_origin:origin,provider:"circleci",project_id:projectId,connection_id:connectionId,request_id:"sealed-owner-multipart-20261210-01",route_id:route.id,target:pin.target,product_id:pin.product.id,source_repository:pin.product.repository,source_ref:pin.product.source_ref,source_path:pin.product.source_path??null,source_sha:pin.source_sha,recipe_repository:route.recipe_repository,recipe_branch:"main",recipe_sha:recipe,run_id:runId,observed_jobs:report.report_scope.observed_jobs};
   const evidence=deriveSealedEvidence({...report,report_scope:historyScope});need(evidence.sha256===expectedEvidence,"historical_semantic_digest_mismatch");
   Object.assign(receipt,{report_verified:true,semantic_sha256:evidence.sha256,jobs:1,actions:4,streams:8,log_bytes:logBytes,provider_full_log_verified:false});
   stage="version_attribution";need(await observe(start,Date.now()),"preview_version_unconfirmed");
   await publicCheck();stage="restore";
  }});
  if(!receipt.complete)receipt.failure_stage=stage;
 }catch(e){receipt.failure_stage=stage;receipt.failure=/^[a-z0-9_]{1,100}$/.test(e?.message??"")?e.message:"operation_failed";receipt.complete=false;}
 console.log("NATIVE_COMPAT_PREVIEW "+JSON.stringify(receipt));if(!receipt.complete)process.exitCode=1;
}
main().catch(e=>{console.error("NATIVE_COMPAT_PREVIEW_FAILED "+(/^[a-z0-9_]{1,100}$/.test(e?.message??"")?e.message:"context_denied"));process.exitCode=1;});
