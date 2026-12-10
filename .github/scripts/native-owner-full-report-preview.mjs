// Guarded owner-only activation of the exact previously tested and live-trialed
// candidate; restore old allocation on mismatch. No force, migration, grant,
// provider dispatch, credential export or private publication.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {cloud,client,versionOrigin} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
import {verifyChecks,githubReader,inspectHosted} from "../../plugins/znect-ci-bridge/deploy/public/build.mjs";
import {derive} from "../../plugins/znect-ci-bridge/scripts/native-owner-policy-preflight.mjs";
import {sealedPolicyDigest} from "../../plugins/znect-ci-bridge/scripts/sealed-relay.mjs";
import {verifyConfiguredRevision} from "../../plugins/znect-ci-bridge/scripts/configured-relay.mjs";
import {readAuthorizedRunExport} from "../../plugins/znect-ci-bridge/scripts/observed-log-client.mjs";
import {verifyExportedRunReport} from "../../plugins/znect-ci-bridge/scripts/observed-run-report.mjs";
import {canonicalEvidence} from "../../plugins/znect-ci-bridge/scripts/sealed-report-evidence.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",path=".github/znect-cloudflare-request.json",marker="native-owner-ai-r29-quota-activate-20261210-01";
const old="40ba1633-2327-4233-bedd-57210023f36f",deployment="f6c5f7e3-bbd5-4256-83ac-65931b33b1b8",next="4ba07f07-b6a2-4496-912a-10d70649c584",oldSource="86de9bc7bbe881a2ef358cfa99069c21873c05e9",source="1639385177bab7f007c345d800d55148b468f387";
const worker="znect-ci-bridge",origin="https://znect-ci-bridge.znect699.workers.dev",preview=origin;
const runId="281b629b-005d-4fbb-a632-39f4911adb12",recipe="704b50b2dc04cab94d23b4411fbb018999ed307b",projectId="znect-build",connectionId="circleci-main";
const workflow="932bfb8e-6e98-4b78-8612-d25bd976f080",job="025bd1ae-69e6-4aac-9155-8b4e0126d185",proSource="99ef5bfc45b6c97bd3031c321035a60667bf559a",currentPro="99ef5bfc45b6c97bd3031c321035a60667bf559a";
const expectedModule="64d1cae9343d9c4c594faeb2aea0680483bc7c80fad33336f87fc6b5717e1ebd";
const need=(v,code)=>{if(!v)throw Error(code);};
const git=args=>execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LC_ALL:"C",GIT_TERMINAL_PROMPT:"0"}}).trim();
const hash=v=>createHash("sha256").update(v).digest("hex");
function guard(){
 const q=JSON.parse(readFileSync(path,"utf8")),head=git(["rev-parse","HEAD"]),age=Date.now()/1000-Number(git(["log","-1","--format=%ct"]));
 need(Object.keys(q).sort().join(",")==="operation,request_id"&&q.operation==="native_owner_full_report_activate"&&q.request_id===marker&&process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_ACTOR==="Znect-god"&&process.env.GITHUB_SHA===head&&age>=-30&&age<=1800&&git(["diff","--name-only","HEAD^","HEAD"])===path&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"context_denied");
 const changed=git(["diff","--name-only",source,head,"--","plugins/znect-ci-bridge/src","plugins/znect-ci-bridge/scripts","plugins/znect-ci-bridge/deploy","plugins/znect-ci-bridge/package.json","plugins/znect-ci-bridge/package-lock.json"]);need(changed==="plugins/znect-ci-bridge/scripts/stage-edition.mjs"&&git(["rev-parse",head+":plugins/znect-ci-bridge/scripts/stage-edition.mjs"])==="b3f79f91731e489cdac4428cee227c4c6bcede1b","runtime_source_changed");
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
const rows=[{version_id:old,percentage:100}],staged=[{version_id:next,percentage:100}];
const uuid=/^[a-f0-9-]{36}$/i;
const same=(a,b)=>Array.isArray(a)&&a.length===b.length&&new Set(a.map(x=>x.version_id)).size===a.length&&a.every(x=>b.some(y=>x.version_id===y.version_id&&x.percentage===y.percentage));
async function activateOwner({get,verifyOld,checkBaseline,probe,guard,pause,receipt}){
 let owned=deployment,allocation=rows,uncertain=false;
 const read=async()=>{const d=(await get("/deployments?per_page=1")).deployments?.[0];need(uuid.test(d?.id??"")&&Array.isArray(d.versions),"allocation_invalid");return d;};
 const requireState=async()=>{const d=await read();need(d.id===owned&&same(d.versions,allocation),"allocation_changed");};
 const move=async(target)=>{
  await requireState();const prior={id:owned,rows:allocation};uncertain=true;
  const r=await get("/deployments",{strategy:"percentage",versions:target,code_update_strategy:{mode:"immediate"}});
  need(uuid.test(r?.id??"")&&r.id!==prior.id,"deployment_receipt_unknown");
  receipt.cloud_writes++;owned=r.id;allocation=target;uncertain=false;
  for(let i=0;i<5;i++){const d=await read();if(d.id===owned&&same(d.versions,allocation))return;need(d.id===prior.id&&same(d.versions,prior.rows),"allocation_changed");if(i<4)await pause();}
  throw Error("allocation_not_converged");
 };
 try{
  guard();await requireState();await verifyOld();await checkBaseline();await requireState();
  guard();await move(staged);receipt.stage_deployment=owned;await requireState();
  await probe();await requireState();guard();need(receipt.report_verified===true,"report_not_verified");receipt.attribution_method="single_version_allocation_exact_module_and_pro_report";receipt.active_report_verified=true;receipt.activated=true;receipt.active_deployment=owned;receipt.active_version=next;
 }catch(e){receipt.failure=/^[a-z0-9_]{1,100}$/.test(e?.message??"")?e.message:"operation_failed";receipt.complete=false;}
 finally{
  if(uncertain)receipt.manual_inspection_required=true;
  else if(receipt.cloud_writes>0&&!receipt.activated){try{
    await requireState();await verifyOld();await requireState();await move(rows);await pause();await requireState();await checkBaseline();
    receipt.rollback_verified=true;receipt.restored_deployment=owned;
   }catch(e){receipt.rollback_failure=/^[a-z0-9_]{1,100}$/.test(e?.message??"")?e.message:"rollback_failed";receipt.manual_inspection_required=true;}
  }
 }
 receipt.complete=receipt.activated===true&&receipt.active_report_verified===true&&receipt.report_verified===true&&!receipt.failure&&!receipt.manual_inspection_required;
}
async function selfTest(){
 const cases=["ok","probe_failure","unknown_write","external_change","baseline_failure"];
 for(const mode of cases){
  let state={id:deployment,versions:rows},writes=0,probes=0;const receipt={cloud_writes:0};
  await activateOwner({receipt,get:async(p,b)=>{if(!b)return {deployments:[state]};assert.deepEqual(b.code_update_strategy,{mode:"immediate"});assert.equal(Object.hasOwn(b,"force"),false);assert.equal(b.versions.length,1);writes++;if(mode==="unknown_write")throw Error("write_unknown");state={id:writes===1?"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",versions:b.versions};return {id:state.id};},verifyOld:async()=>{},checkBaseline:async()=>{if(mode==="baseline_failure")throw Error("baseline_failed");},guard:()=>{},pause:async()=>{},probe:async()=>{probes++;if(mode==="probe_failure")throw Error("probe_failed");if(mode==="external_change")state={id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",versions:rows};receipt.report_verified=true;}});
  if(mode==="ok"){assert.equal(receipt.complete,true);assert.equal(writes,1);assert.equal(receipt.activated,true);assert.deepEqual(state.versions,staged);}
  else if(mode==="probe_failure"){assert.equal(receipt.complete,false);assert.equal(writes,2);assert.equal(receipt.rollback_verified,true);}
  else if(mode==="unknown_write"||mode==="external_change"){assert.equal(receipt.complete,false);assert.equal(writes,1);assert.equal(receipt.manual_inspection_required,true);}
  else{assert.equal(writes,0);assert.equal(probes,0);assert.equal(receipt.complete,false);}
 }
 console.log("NATIVE_FULL_REPORT_ACTIVATION_FIXTURES 5/5 PASS");
}
async function main(){
 if(process.argv[2]==="--self-test")return selfTest();
 need(process.argv.length===2,"argument_denied");guard();
 const receipt={source,version:next,active_version:old,product:"znect-pro",product_source:proSource,current_candidate:currentPro,current_candidate_verified:false,recipe,workflow,job,cloud_writes:0,provider_dispatches:0,activated:false,new_provider_run:false,report_verified:false,private_publication:false,raw_report_exported:false};
 let stage="metadata";
 try{
  const github=githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||"");
  need(await verifyChecks(source,github)===48615768220,"engineering_run_changed");
  const prior=await github("runs/48617703735/jobs?filter=latest&per_page=100");
  const exact=prior.jobs?.filter(j=>j.id===149407089033&&j.name==="native_workflow_pagination_upload"&&j.conclusion==="success"&&j.status==="completed")??[];
  need(exact.length===1&&exact[0].head_sha==="55f97ed9eeb5ad79d752919adb206cfba6065e4b"&&exact[0].steps?.some(s=>s.name==="Upload inactive owner module only; preserve bindings and production allocation"&&s.conclusion==="success"),"prior_upload_unverified");
  receipt.prior_upload_verified=true;
  const trial=await github("runs/48618071900/jobs?filter=latest&per_page=100");
  const trialJob=trial.jobs?.filter(j=>j.id===149408433385&&j.name==="native_owner_session_preflight"&&j.conclusion==="success"&&j.status==="completed")??[];
  need(trialJob.length===1&&trialJob[0].head_sha==="a0f3a838ad57a46c65971751911eed2f37225444"&&trialJob[0].steps?.some(s=>s.name==="Verify exact owner quota candidate with immediate DO update and mandatory restore"&&s.conclusion==="success"),"prior_hosted_trial_unverified");
  receipt.prior_trial_verified=true;
  const credentials={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},readCloud=cloud(credentials);
  const get=async(path,body)=>{
   if(!body)return readCloud(path);
   need(path==="/deployments"&&body.strategy==="percentage"&&Object.keys(body).sort().join(",")==="code_update_strategy,strategy,versions"&&body.code_update_strategy?.mode==="immediate"&&Object.keys(body.code_update_strategy).length===1&&(same(body.versions,rows)||same(body.versions,staged)),"write_denied");
   const r=await fetch("https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers/scripts/"+worker+"/deployments",{method:"POST",headers:{Authorization:"Bearer "+credentials.token,Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify(body),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
   if(!r.ok){receipt.deployment_http=r.status;let n=0;const chunks=[];try{for await(const chunk of r.body??[]){n+=chunk.length;if(n>8192)throw Error("bounded_error");chunks.push(chunk);}const v=JSON.parse(Buffer.concat(chunks).toString("utf8"));receipt.deployment_error_codes=(v.errors??[]).filter(e=>Number.isSafeInteger(e?.code)).map(e=>e.code).slice(0,5);}catch{}throw Error("deployment_http_"+r.status);}
   const result=await bounded(r,262144);need(result.success===true&&result.result?.id,"deployment_receipt_unknown");return result.result;
  };
  const beta=async(id,modules=false)=>{
   need([old,next].includes(id)&&(!modules||id===next),"version_denied");
   const r=await fetch("https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers/workers/"+worker+"/versions/"+id+(modules?"?include=modules":""),{method:"GET",headers:{Authorization:"Bearer "+credentials.token,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
   const v=await bounded(r,18*1024*1024);need(v.success===true&&v.result?.id===id,"version_identity");return v.result;
  };
  const active=async()=>{const d=(await get("/deployments?per_page=1")).deployments?.[0];need(d?.id===deployment&&d.versions?.length===1&&d.versions[0].version_id===old&&d.versions[0].percentage===100,"owner_allocation_changed");};
  await active();
  const [a,b,l,h]=await Promise.all([beta(old),beta(next,true),get("/versions?per_page=1"),get("/subdomain")]);
  need(a.annotations?.["workers/tag"]===oldSource&&b.annotations?.["workers/tag"]===source&&b.annotations?.["workers/message"]==="native-owner-ai-r29-quota-upload-20261210-01"&&l.items?.[0]?.id===next&&h.enabled===true&&h.previews_enabled===true,"metadata_identity");
  need(bindingProof(a,true)===bindingProof(b,true)&&canonicalEvidence(a.compatibility_flags)===canonicalEvidence(b.compatibility_flags)&&a.compatibility_date===b.compatibility_date&&(!b.migrations||Object.keys(b.migrations).length===0),"binding_drift");
  need(b.modules?.length===1&&b.modules[0].name==="index.js"&&hash(Buffer.from(b.modules[0].content_base64,"base64"))===expectedModule,"module_integrity");
  receipt.metadata_verified=true;
  const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN,provider=process.env.CIRCLECI_ACCEPTANCE_TOKEN;
  need(/^[a-f0-9]{64}$/.test(web??"")&&/^[a-f0-9]{64}$/.test(mcp??"")&&web!==mcp&&!!provider,"credentials_unavailable");
  const policy=derive(process.env.ZNECT_CIBRIDGE_POLICY_CANDIDATE),route=policy.routes.find(r=>r.id==="central-main"),pin=route?.recipe_bindings?.[0];
  need(route?.project_id===projectId&&route.connection_id===connectionId&&route.recipe_bindings.length===1&&pin.recipe_sha==="12367e251c03fedf19dfc64c7e14241cdc587425"&&pin.product.id==="znect-build","policy_scope");
  stage="baseline";
  const oldClient=client(origin,web,mcp);
  const publicCheck=async()=>{const p=await inspectHosted(credentials);need(p.active_version_id==="85085097-6be5-4b83-879b-da18f76e1039"&&p.deployment_id==="741c6ebd-bb77-4e0f-b3da-b6835e56f5af","public_allocation_changed");};
  const checkBaseline=async()=>{let consecutive=0;for(let i=0;i<8;i++){const info=await oldClient.call("/api/v1/bridge",web);need(info.product_version==="2.0.0"&&info.client_authentication==="verified_for_this_request"&&!info.artifact_download,"baseline_identity");consecutive=info.full_run_export?.format==="observed-run-export-v1"&&info.full_run_export.one_lease_per_report===true?consecutive+1:0;if(consecutive===3)break;await new Promise(r=>setTimeout(r,5000));}need(consecutive===3,"baseline_capability");await publicCheck();};
  const verifyOld=async()=>{const v=await beta(old);need(v.annotations?.["workers/tag"]===oldSource&&bindingProof(v,true)===bindingProof(a,true),"old_metadata_drift");};
  stage="owner_activation";
  await activateOwner({get,verifyOld,checkBaseline,guard,pause:()=>new Promise(r=>setTimeout(r,5000)),receipt,probe:async()=>{
  stage="preview";
  const c=client(preview,web,mcp);
  // Wait for three consecutive candidate capability observations on the
  // single-version allocation; no provider report retry.
  let consecutive=0;receipt.capability_probes=0;receipt.capability_candidate_hits=0;
  for(let i=0;i<8;i++){
   await new Promise(r=>setTimeout(r,5000));
   const info=await c.call("/api/v1/bridge",web);
   need(info.product_version==="2.0.0"&&info.client_authentication==="verified_for_this_request"&&!info.artifact_download,"preview_identity");
   const yes=info.full_run_export?.format==="observed-run-export-v1"&&info.full_run_export.one_lease_per_report===true;
   receipt.capability_probes++;if(yes){receipt.capability_candidate_hits++;consecutive++;}else consecutive=0;
   if(consecutive===3)break;
  }
  need(consecutive===3,"preview_propagation_unconfirmed");
  const mc=await c.rpc("get_bridge_info",{});need(mc.product_version==="2.0.0"&&mc.active_mode==="mcp"&&!mc.full_run_export,"mcp_capability");
  const compare=await bounded(await fetch(preview+"/internal/relay-policy-status",{method:"GET",headers:{Authorization:"Bearer "+web,Accept:"application/json","x-znect-expected-policy-sha256":sealedPolicyDigest(policy)},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)}));
  need(compare.policy_matches===true,"policy_digest_mismatch");
  const qs=new URLSearchParams({project_id:projectId,connection_id:connectionId}),reportPath="/api/v1/runs/"+runId+"/report-export?"+qs;
  await c.call(reportPath,mcp,undefined,[401]);await c.call(reportPath,null,undefined,[401]);
  receipt.active_capability_verified=true;
  stage="provider_identity";
  const providerRead=async p=>bounded(await fetch("https://circleci.com/api/v2/"+p,{method:"GET",headers:{"Circle-Token":provider,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)}),262144);
  const w=await providerRead("workflow/"+workflow);need(w.id===workflow&&uuid.test(w.pipeline_id??"")&&w.name==="pro-product-one-shot"&&w.status==="success","workflow_identity");
  const j=await providerRead("workflow/"+workflow+"/job");
  // The v2 response independently corroborates the exact job; the v3
  // report inventory must independently prove enumeration and completion.
  // An omitted v2 cursor is not treated as proof of end-of-pagination.
  receipt.v2_job_shape={items:Array.isArray(j.items),count:Array.isArray(j.items)?j.items.length:null,cursor:j.next_page_token===null?"end":j.next_page_token===undefined?"omitted":"present",id_match:j.items?.[0]?.id===job,name_match:j.items?.[0]?.name==="pro-product-acceptance",status_success:j.items?.[0]?.status==="success"};
  need(Array.isArray(j.items)&&j.items.length===1,"v2_job_count");
  need(j.next_page_token===null||j.next_page_token===undefined,"v2_job_cursor_present");
  need(j.items[0].id===job,"v2_job_id");
  need(j.items[0].name==="pro-product-acceptance","v2_job_name");
  need(j.items[0].status==="success","v2_job_status");
  need(w.pipeline_id===runId,"run_id_mismatch");const runPath="/api/v1/runs/"+runId;
  const detail=await c.call(runPath+"?"+qs,web),pipeline=await providerRead("pipeline/"+runId),values=await providerRead("pipeline/"+runId+"/values");
  need(detail.project?.id===projectId&&detail.connection?.id===connectionId&&detail.run?.id===runId&&detail.run.branch==="main"&&detail.run.providerPhase==="ended"&&["success","succeeded"].includes(detail.run.status)&&Array.isArray(detail.workflows)&&detail.workflows.length===1&&detail.workflows[0].workflow?.id===workflow&&detail.workflows[0].jobs?.length===1&&detail.workflows[0].jobs[0].id===job,"bridge_inventory");
  need(verifyConfiguredRevision({run:detail.run,pipeline,values,route:{project_id:projectId,recipe_repository:"Znect-god/znect-build"},projectSlug:w.project_slug??pipeline.project_slug})===recipe,"recipe_identity");
  receipt.independent_revision_verified=true;receipt.run_id=runId;
  stage="report";
  const scope={provider:"circleci",projectId,connectionId,runId};
  const wire=await readAuthorizedRunExport({origin,scope,token:web,signal:AbortSignal.timeout(150000),fetcher:async(url,options)=>{
   need(url===origin+runPath+"/report-export?"+qs&&options.method==="GET"&&options.redirect==="error","report_path_denied");
   const r=await fetch(url,options);receipt.report_http=r.status;
   if(!r.ok){let n=0;const chunks=[];try{for await(const b of r.body??[]){n+=b.length;if(n>4096)throw Error("bounded_error");chunks.push(b);}const code=JSON.parse(Buffer.concat(chunks).toString("utf8"))?.error;receipt.report_error=["report_admission_unavailable","report_collection_incomplete","report_capacity_exceeded","report_read_failed","report_run_not_terminal","scope_not_found","report_export_not_enabled","report_quota_exhausted","circleci_rate_limited"].includes(code)?code:"unclassified";}catch{receipt.report_error="unclassified";}return new Response(null,{status:r.status,headers:r.headers});}
   return r;
  }});
  const report=verifyExportedRunReport(wire.value,{origin,projectId,connectionId,runId,token:web});
  need(report.jobs.length===1&&report.jobs[0].id===job&&report.jobs[0].workflowId===workflow&&["success","succeeded"].includes(report.run_status),"report_identity");
  const logs=report.jobs.flatMap(j=>j.actions.flatMap(a=>a.streams));
  need(report.coverage.jobs_read===1&&report.coverage.actions_observed===5&&logs.length===10&&logs.length===report.coverage.streams_read&&report.jobs[0].artifacts.inventory_verified===true&&report.jobs[0].artifacts.observed_count===1&&report.jobs[0].tests.truncated===false,"coverage_mismatch");
  guard();
  Object.assign(receipt,{report_verified:true,wire_bytes:wire.bytes,wire_sha256:wire.sha256,jobs:1,actions:report.coverage.actions_observed,streams:logs.length,log_bytes:logs.reduce((n,x)=>n+Buffer.byteLength(x.text),0),artifact_entries:report.jobs[0].artifacts.observed_count,provider_requests:report.provider_requests,provider_full_log_verified:false,artifact_contents_verified:false});
  await publicCheck();stage="restore";
  }});
  if(!receipt.complete)receipt.failure_stage=stage;
 }catch(e){receipt.failure_stage=stage;receipt.failure=/^[a-z0-9_]{1,100}$/.test(e?.message??"")?e.message:"operation_failed";receipt.complete=false;}
 console.log("NATIVE_FULL_REPORT_ACTIVATION "+JSON.stringify(receipt));if(!receipt.complete)process.exitCode=1;
}
main().catch(e=>{console.error("NATIVE_FULL_REPORT_PREVIEW_FAILED "+(/^[a-z0-9_]{1,100}$/.test(e?.message??"")?e.message:"context_denied"));process.exitCode=1;});
