// Temporary zero-traffic preview only. Never promote the uploaded candidate.
// Every known stage is restored to the old 100% deployment, including probe failure.
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {cloud,deployment,fingerprint,requireBaseline,requireUnchangedResources,client,probe} from "./legacy-update.mjs";
import {originalBaseline} from "./original-upload.mjs";
import {verifyChecks,githubReader} from "./build.mjs";
import {parseRequest} from "./github-control.mjs";
import {policyPreviewGrant,policyPreview,grant as policyUpload,verifyHistory,historyReader,refreshGrant,refreshPreviewGrant,candidateDigest} from "./original-policy-upload.mjs";
import {readVerifiedReceipts,requireVerifiedHistory} from "./receipt-fixtures.mjs";
import {createRestoreClient} from "./original-policy-restore.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",requestPath=".github/znect-cloudflare-request.json";
const original="https://znect-ci-bridge.znect699.workers.dev";
// Only the confirmed restored lease is eligible for the new, distinct retry grant.
// Fresh lease confirmed by upload-only run 47079468374; old grant retired.
export const previewBaseline=Object.freeze({deployment:"9430531f-fbb5-452e-ae79-a2f76b267265",version:originalBaseline.version});
export const uploaded=Object.freeze({version:"3bbd88c3-5a65-4339-a6f5-4810a6d6e1d4",source:"b6990ee0bca46826a2a1dc6eaa1d076055cb562e"});
// SHA-256 of the reviewed archived policy, not an exported live secret.
const expectedPolicyDigest="cb97cd5c26b73efd450197908699ad06051c00bd36da3374cd17b3df432f5019";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const need=(ok,code)=>{if(!ok)throw Error(code);};
export function previewGrant(raw){
 const q=parseRequest(raw);
 need(q.operation==="original_preview"&&q.request_id==="original-2-0-0-preview-20261203"&&q.source_sha===uploaded.source&&q.uploaded_version===uploaded.version&&q.baseline_deployment===previewBaseline.deployment&&q.baseline_version===originalBaseline.version,"preview_grant_mismatch");
 return q;
}
export function validatePolicySummary(value){
 const keys=["bound_route_count","policy_state","registered_route_count","relay_enabled","route_count","schema_version","shared_main_route_count","source_attribution"];
 need(value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).sort().join(",")===keys.join(","),"policy_summary_shape");
 need(value.schema_version===1&&value.relay_enabled===true&&["valid","invalid","absent"].includes(value.policy_state)&&value.source_attribution==="unverified","policy_summary_invalid");
 for(const k of ["route_count","bound_route_count","registered_route_count","shared_main_route_count"])need(Number.isSafeInteger(value[k])&&value[k]>=0&&value[k]<=200,"policy_summary_count");
 need(value.bound_route_count<=value.route_count&&value.registered_route_count<=value.route_count&&value.shared_main_route_count<=value.route_count,"policy_summary_count");
 need(value.policy_state==="valid"?(value.route_count>0):(value.route_count===0),"policy_summary_count");
 // Invalid/unregistered routes are an operational blocker, not a reason to leak policy.
 return {...value,policy_ready:value.policy_state==="valid"&&value.route_count===value.registered_route_count,all_routes_product_bound:value.route_count>0&&value.route_count===value.bound_route_count};
}
export function validatePolicyComparison(value){
 need(value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).join(",")==="policy_matches"&&typeof value.policy_matches==="boolean","policy_comparison_shape");
 return value.policy_matches;
}
async function routing(get){
 const [s,h]=await Promise.all([get("/schedules"),get("/subdomain")]);
 need(s.schedules?.length===1&&s.schedules[0].cron==="* * * * *"&&h.enabled===true&&h.previews_enabled===true,"routing_or_cron_changed");
}
const latest=async get=>{const id=(await get("/versions?per_page=1")).items?.[0]?.id;need(uuid.test(id||""),"latest_version_invalid");return id;};
const active=async get=>deployment(await get("/deployments?per_page=1"));
function zeroStage(list,stage,target=uploaded.version){
 const d=list?.deployments?.[0];
 need(d?.id===stage&&d.versions?.length===2&&d.versions.some(x=>x.version_id===originalBaseline.version&&x.percentage===100)&&d.versions.some(x=>x.version_id===target&&x.percentage===0),"zero_stage_unconfirmed");
}
const code=e=>e instanceof Error&&/^[a-z0-9_]{1,120}$/.test(e.message)?e.message:"probe_failed";
export async function previewOriginalVersion(raw,{get,verify,current,before,preview,after,pause=async()=>{},restore}){
 const refresh=raw?.operation==="original_policy_refresh_preview",policyMode=refresh||raw?.operation==="original_policy_preview";
 const q=refresh?refreshPreviewGrant(raw):policyMode?policyPreviewGrant(raw):previewGrant(raw);
 need(!refresh||typeof restore==="function","scoped_restore_required");
 const target=q.uploaded_version,baseline={deployment:q.baseline_deployment,version:q.baseline_version};
 current();await verify();
 requireBaseline(await active(get),baseline);
 need(await latest(get)===target,"uploaded_version_changed");await routing(get);
 const old=await get("/versions/"+originalBaseline.version),next=await get("/versions/"+target);
 need(old.id===originalBaseline.version&&next.id===target&&old.annotations?.["workers/tag"]==="f4c5af29b3acff735896c6674560b8fecb4126d1"&&next.annotations?.["workers/tag"]===uploaded.source,"source_tag_mismatch");
 const fp=fingerprint(old);requireUnchangedResources(next,fp);
 const assertClone=async v=>{
  if(!policyMode)return;
  const base=await get("/versions/"+policyUpload.uploaded_version);
  requireUnchangedResources(base,fp);requireUnchangedResources(v,fp);
  need(base.id===policyUpload.uploaded_version&&base.annotations?.["workers/tag"]===q.source_sha&&v.id===target&&v.annotations?.["workers/tag"]===q.source_sha&&v.annotations?.["workers/message"]===(refresh?refreshGrant.request_id:policyUpload.request_id),"policy_clone_identity_mismatch");
  const a=base.resources?.script?.etag,b=v.resources?.script?.etag;
  need(typeof a==="string"&&/^[a-f0-9]{64}$/i.test(a)&&a===b,"policy_clone_code_changed");
  if(refresh){const prior=await get("/versions/"+refreshGrant.uploaded_version);requireUnchangedResources(prior,fp);need(prior.id===refreshGrant.uploaded_version&&prior.annotations?.["workers/tag"]===q.source_sha&&prior.annotations?.["workers/message"]===policyUpload.request_id&&prior.resources?.script?.etag===a,"policy_refresh_lineage_mismatch");}
 };
 await assertClone(next);
 const reference=await before();
 current();await verify();requireBaseline(await active(get),baseline);need(await latest(get)===target,"uploaded_version_changed");await routing(get);
 await assertClone(await get("/versions/"+target));requireUnchangedResources(await get("/versions/"+target),fp);
 // There is no 100% candidate deployment in this controller.
 // An ambiguous POST is not retried. Only a confirmed deployment ID permits restoration.
 let stage=null,restored=null,result=null,failure=null,restoreFailure=null,policyEvidence=null,readEvidence=null,comparisonEvidence=null,forceUsed=false;
 const evidence={policy:value=>{policyEvidence=validatePolicySummary(value);},reads:value=>{readEvidence={...value};},comparison:value=>{comparisonEvidence=validatePolicyComparison(value);}};
 try{
  const d=await get("/deployments",{strategy:"percentage",versions:[{version_id:originalBaseline.version,percentage:100},{version_id:target,percentage:0}]});
  need(uuid.test(d.id||""),"stage_response_invalid");stage=d.id;
  zeroStage(await get("/deployments?per_page=1"),stage,target);await pause();
  result=await preview(reference,evidence);
  need(comparisonEvidence===true,"archived_policy_mismatch");
  need(result?.policy?.policy_ready===true,"relay_policy_not_ready");
  if(policyMode){const count=refresh?6:5;need(result.policy.route_count===count&&result.policy.bound_route_count===count&&result.policy.registered_route_count===count&&result.policy.shared_main_route_count===(refresh?1:0),"product_binding_coverage_mismatch");}
  zeroStage(await get("/deployments?per_page=1"),stage,target);
  need(await latest(get)===target,"uploaded_version_changed");
  await assertClone(await get("/versions/"+target));requireUnchangedResources(await get("/versions/"+target),fp);await routing(get);
 }catch(e){failure=code(e);}
 finally{
  if(stage){
   try{
    const observed=(await get("/deployments?per_page=1")).deployments?.[0];
    need(observed?.id===stage,"deployment_changed_before_restore");
    zeroStage({deployments:[observed]},stage,target);
    let r;
    if(refresh){
     const confirmOwned=async()=>{zeroStage(await get("/deployments?per_page=1"),stage,target);need(await latest(get)===target,"uploaded_version_changed");await assertClone(await get("/versions/"+target));requireUnchangedResources(await get("/versions/"+originalBaseline.version),fp);await routing(get);zeroStage(await get("/deployments?per_page=1"),stage,target);};
     await confirmOwned();r=await restore(false);
     if(r?.expected_secret_change===true){
      need(r.id===null,"restore_receipt_invalid");await confirmOwned();
      r=await restore(true);forceUsed=true;
     }
     need(r?.expected_secret_change===false,"restore_receipt_invalid");
    }else r=await get("/deployments",{strategy:"percentage",versions:[{version_id:originalBaseline.version,percentage:100}]});
    need(uuid.test(r?.id||""),"restore_response_invalid");restored=r.id;
    requireBaseline(await active(get),{deployment:restored,version:originalBaseline.version});
    requireUnchangedResources(await get("/versions/"+originalBaseline.version),fp);await routing(get);await pause();await after(reference);
    if(refresh){requireBaseline(await active(get),{deployment:restored,version:originalBaseline.version});need(await latest(get)===target,"uploaded_version_changed");await assertClone(await get("/versions/"+target));}
   }catch(e){restoreFailure=code(e);}
  }
 }
 return {stage_deployment:stage,restored_deployment:restored,previous_version:originalBaseline.version,uploaded_version:target,activated:false,preview_passed:!failure&&!!result,restored_verified:!!restored&&!restoreFailure,policy:result?.policy??policyEvidence,read_evidence:result?.reads??readEvidence,...(policyMode?{candidate_policy_matches:comparisonEvidence,policy_input_sha256:q.policy_sha256,script_content_hash_preserved:true}:{archive_policy_matches:comparisonEvidence}),...(refresh?{force_used:forceUsed}:{}),failure,restore_failure:restoreFailure,manual_inspection_required:!stage||!!restoreFailure};
}
const root=join(dirname(fileURLToPath(import.meta.url)),"../.."),top=join(root,"../..");
function git(args){
 return execFileSync("git",args,{cwd:top,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();
}
function current(){
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_SHA===head&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"request_stale");
 need(git(["status","--porcelain","--untracked-files=no"])==="","tracked_source_changed");return head;
}
async function main(){
 const head=current(),parent=git(["rev-parse","HEAD^"]),raw=JSON.parse(readFileSync(join(top,requestPath),"utf8"));
 const refresh=raw.operation==="original_policy_refresh_preview",policyMode=refresh||raw.operation==="original_policy_preview",q=refresh?refreshPreviewGrant(raw):policyMode?policyPreviewGrant(raw):previewGrant(raw);
 const target=q.uploaded_version,digest=policyMode?q.policy_sha256:expectedPolicyDigest;
 need(git(["diff","--name-only",parent,head])===requestPath,"request_only_diff_required");
 git(["merge-base","--is-ancestor",uploaded.source,parent]);
 const base="plugins/znect-ci-bridge/";
 const runtimeDiff=git(["diff","--name-only",uploaded.source,parent,"--",base+"src",base+"package.json",base+"package-lock.json",base+"tsconfig.json",base+"wrangler.toml",...(!policyMode?[base+"scripts"]:[])]);
 need(refresh?runtimeDiff===base+"src/ai-tutor.ts":runtimeDiff==="","uploaded_runtime_changed");
 if(refresh)need(git(["diff","--name-only",uploaded.source,parent,"--",...["scripts/configured-relay.mjs","scripts/configured-relay.d.mts","scripts/relay-product-identity.mjs","scripts/private-report-relay.mjs","scripts/private-report-relay.d.mts"].map(x=>base+x)])==="","uploaded_relay_changed");
 const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{64}$/.test(web||"")&&/^[a-f0-9]{64}$/.test(mcp||"")&&web!==mcp,"acceptance_keys_missing");
 const credentials={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},read=githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||""),get=cloud(credentials);
 const path="/internal/relay-policy-status";
 const scope=async c=>{
  const h=await c.call("/health",null);need(h.service==="znect-ci-bridge"&&h.status==="ok"&&h.mode==="read-only","health_failed");
  const w=c.select(await c.call("/api/v1/projects",web)),m=c.select(await c.rpc("list_projects",{}));
  need(w.project_id===m.project_id&&w.connection_id===m.connection_id,"auth_scope_mismatch");return w;
 };
 if(refresh){
  // The executable has already passed detailed live reads. Recheck only the
  // changed policy, actual scoped auth and owned rollback, no old receipt replay.
  const before=async()=>{const c=client(original,web,mcp);await c.call(path,null,undefined,[404]);return scope(c);};
  const preview=async(reference,evidence)=>{
   const c=client(original,web,mcp,target);
   let matched=false;
   for(let i=0;i<8;i++){const x=await c.call(path,null,undefined,[401,404]);if(x.http===401){matched=true;break;}if(i<7)await new Promise(r=>setTimeout(r,5000));}
   need(matched,"preview_not_propagated");
   const summary=await c.call(path,web),policy=validatePolicySummary(summary);evidence.policy(summary);
   need(policy.policy_ready&&policy.route_count===6&&policy.bound_route_count===6&&policy.registered_route_count===6&&policy.shared_main_route_count===1,"product_binding_coverage_mismatch");
   await c.call(path,mcp,undefined,[401],digest);
   const comparison=await c.call(path,web,undefined,[200],digest);evidence.comparison(comparison);
   need(validatePolicyComparison(comparison),"archived_policy_mismatch");
   need(!validatePolicyComparison(await c.call(path,web,undefined,[200],"0".repeat(64))),"comparison_negative_control_failed");
   need(!validatePolicyComparison(await c.call(path,web,undefined,[200],candidateDigest)),"old_policy_still_present");
   const actual=await scope(c);need(JSON.stringify(actual)===JSON.stringify(reference),"auth_scope_mismatch");
   const reads={web_mcp_scope_parity:true,unchanged_scope:true,policy_digest_verified:true};evidence.reads(reads);return {policy,reads};
  };
  const after=async reference=>{const c=client(original,web,mcp);await c.call(path,null,undefined,[404]);need(JSON.stringify(await scope(c))===JSON.stringify(reference),"restored_auth_scope_changed");};
  const result=await previewOriginalVersion(q,{get,current,verify:async()=>{await verifyHistory(historyReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN),true,true,true);await verifyChecks(parent,read);},before,preview,after,restore:createRestoreClient(credentials),pause:()=>new Promise(r=>setTimeout(r,7000))});
  console.log(JSON.stringify({original_policy_refresh_preview:result}));if(!result.preview_passed||!result.restored_verified)process.exitCode=1;return;
 }
 const before=async()=>{
  const c=client(original,web,mcp);await c.call(path,web,undefined,[404]);
  const receipts=await readVerifiedReceipts(web,mcp,process.env.CIRCLECI_ACCEPTANCE_TOKEN);
  const historyRuns=requireVerifiedHistory(receipts);
  console.log(JSON.stringify({receipt_preflight:{success_run:receipts.success_run,failed_run:receipts.failed_run,successful_job:receipts.successful_job,failed_job:receipts.failed_job,verified_run_count:historyRuns.length}}));
  let counts=null;
  try{
   const reference=await probe(original,web,mcp,true,undefined,undefined,{expandFixtures:true,historyRuns,onEvidence:value=>{counts=value;}});
   console.log(JSON.stringify({history_preflight:{passed:true,counts:reference.report}}));
   return {...reference,historyRuns};
  }catch(e){console.log(JSON.stringify({history_preflight:{passed:false,counts,code:code(e)}}));throw e;}
 };
 const preview=async (reference,evidence)=>{
  const c=client(original,web,mcp,target);
  await c.call(path,null,undefined,[401]);await c.call(path,mcp,undefined,[401]);
  const summary=await c.call(path,web);
  const policy=validatePolicySummary(summary);evidence.policy(summary);
  need(policy.policy_ready===true&&policy.route_count===5&&policy.bound_route_count===(policyMode?5:0)&&policy.shared_main_route_count===0,"baseline_policy_shape_changed");
  await c.call(path,null,undefined,[401],digest);
  await c.call(path,mcp,undefined,[401],digest);
  const comparison=await c.call(path,web,undefined,[200],digest);
  evidence.comparison(comparison);
  need(validatePolicyComparison(comparison)===true,"archived_policy_mismatch");
  const negative=await c.call(path,web,undefined,[200],"0".repeat(64));
  need(validatePolicyComparison(negative)===false,"comparison_negative_control_failed");
  if(policyMode)need(validatePolicyComparison(await c.call(path,web,undefined,[200],expectedPolicyDigest))===false,"old_policy_still_present");
  const reads=(await probe(original,web,mcp,true,reference,target,{expandFixtures:true,historyRuns:reference.historyRuns,pinnedJobs:reference.jobFixtures,onEvidence:evidence.reads})).report;
  return {policy,reads};
 };
 const after=async reference=>{const c=client(original,web,mcp);await c.call(path,web,undefined,[404]);await probe(original,web,mcp,false,reference,undefined,{expandFixtures:true,historyRuns:reference.historyRuns});};
 const result=await previewOriginalVersion(q,{get,verify:async()=>{if(policyMode)await verifyHistory(historyReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN),true);else await verifyChecks(uploaded.source,read);await verifyChecks(parent,read);},current,before,preview,after,pause:()=>new Promise(r=>setTimeout(r,7000))});
 console.log(JSON.stringify(policyMode?{original_policy_preview:result}:{original_preview:result}));
 if(!result.preview_passed||!result.restored_verified)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("ORIGINAL PREVIEW FAILED: "+code(e));process.exitCode=1;});
