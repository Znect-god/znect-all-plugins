// Public candidate only: 0% traffic preview, verified restoration, no promotion.
// Shared Durable Object state is not rolled back; acceptance creates only random test keys
// and verifies cleanup. Never use a preview to claim live storage migration acceptance.
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {parseRequest} from "./github-control.mjs";
import {inspectHosted,requireUploadBaseline,fingerprint,validatePublicUploadedVersion,verifyChecks,githubReader} from "./build.mjs";
import {hostedAuthAcceptance} from "../../scripts/hosted-auth-acceptance.mjs";
import {createStorageAcceptance} from "../../scripts/public-storage-acceptance.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",worker="znect-ci-bridge-public-candidate";
const origin="https://"+worker+".znect699.workers.dev",requestPath=".github/znect-cloudflare-request.json";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const need=(ok,code)=>{if(!ok)throw Error(code);};
const code=e=>e instanceof Error&&/^[a-z0-9_]{1,120}$/.test(e.message)?e.message:"operation_failed";
function requireAllocation(list,id,old,next){
 const d=list?.deployments?.[0],v=d?.versions;
 need(d?.id===id&&Array.isArray(v)&&v.length===(next?2:1)&&v.filter(x=>x.version_id===old&&x.percentage===100).length===1&&(!next||v.filter(x=>x.version_id===next&&x.percentage===0).length===1),"allocation_unconfirmed");
}
function grant(raw){
 const q=parseRequest(raw);need(["public_preview","public_storage"].includes(q.operation),"preview_grant_required");return q;
}
export function publicCloud(credentials,fetcher=fetch){
 need(/^[a-f0-9]{32}$/i.test(credentials.account||"")&&typeof credentials.token==="string"&&credentials.token.trim(),"cloud_credentials_missing");
 const base="https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers/scripts/"+worker;
 return async(path,body)=>{
  need(/^\/(?:deployments(?:\?per_page=1)?|versions(?:\?per_page=1|\/[a-f0-9-]{36})?|schedules|subdomain)$/.test(path)&&(!body||path==="/deployments"),"cloud_path_denied");
  if(body){const v=body.versions;need(body.strategy==="percentage"&&Object.keys(body).sort().join(",")==="strategy,versions"&&Array.isArray(v)&&[1,2].includes(v.length)&&v.every(x=>Object.keys(x).sort().join(",")==="percentage,version_id"&&uuid.test(x.version_id))&&v[0].percentage===100&&(v.length===1||v[1].percentage===0&&v[1].version_id!==v[0].version_id),"invalid_allocation");}
  let r;try{r=await fetcher(base+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+credentials.token,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});}catch{throw Error("cloud_outcome_unknown");}
  if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("cloud_http_"+r.status);}
  const data=await r.json();need(data?.success===true&&data.result&&typeof data.result==="object","cloud_response_invalid");return data.result;
 };
}
export async function previewPublicVersion(raw,{get,verify,current,before,preview,after,pause=async()=>{},validateMetadata}){
 const q=grant(raw),old=q.baseline_version,next=q.uploaded_version;
 const oldOnly=()=>({strategy:"percentage",versions:[{version_id:old,percentage:100}]});
 const stageBody=()=>({strategy:"percentage",versions:[{version_id:old,percentage:100},{version_id:next,percentage:0}]});
 const allocation=(id,v)=>get("/deployments?per_page=1").then(list=>requireAllocation(list,id,old,v));
 const resources=async()=>{
  const [versions,s,h,o,n]=await Promise.all([get("/versions?per_page=1"),get("/schedules"),get("/subdomain"),get("/versions/"+old),get("/versions/"+next)]);
  need(versions.items?.[0]?.id===next&&o.id===old&&n.id===next,"uploaded_version_changed");
  need(s.schedules?.length===0&&h.enabled===true&&h.previews_enabled===false,"routing_changed");
  return validateMetadata(o,n,q);
 };
 current();await verify();await allocation(q.baseline_deployment);const fp=await resources();await before(q);
 current();await verify();await allocation(q.baseline_deployment);need(await resources()===fp,"metadata_changed");
 let stage=null,restored=null,passed=false,restoredVerified=false,failure=null,restoreFailure=null,evidence=null;
 try{
  const d=await get("/deployments",stageBody());need(uuid.test(d.id||""),"stage_response_invalid");stage=d.id;
  await allocation(stage,next);await pause();
  evidence=await preview(q);need(evidence?.live_complete===true&&evidence.source_sha===q.source_sha,"public_acceptance_failed");
  await allocation(stage,next);need(await resources()===fp,"metadata_changed");passed=true;
 }catch(e){failure=code(e);}
 finally{
  if(stage){
   try{
    await allocation(stage,next); // Never overwrite another operator's deployment.
    const d=await get("/deployments",oldOnly());need(uuid.test(d.id||""),"restore_response_invalid");restored=d.id;
    await allocation(restored);need(await resources()===fp,"metadata_changed");await pause();await after(q);restoredVerified=true;
   }catch(e){restoreFailure=code(e);}
  }
 }
 return {source_sha:q.source_sha,uploaded_version:next,previous_version:old,stage_deployment:stage,restored_deployment:restored,preview_passed:passed,restored_verified:restoredVerified,activated:false,storage_migration_verified:false,acceptance:evidence,failure,restore_failure:restoreFailure,manual_inspection_required:!stage||!restoredVerified};
}
const root=join(dirname(fileURLToPath(import.meta.url)),"../.."),top=join(root,"../..");
function git(args){return execFileSync("git",args,{cwd:top,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();}
function current(){
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_SHA===head&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"request_stale");
 need(git(["status","--porcelain","--untracked-files=no"])==="","tracked_source_changed");return head;
}
function validateMetadata(old,next,q){
 const fp=fingerprint(old);
 need(old.annotations?.["workers/tag"]===q.baseline_source&&next.annotations?.["workers/tag"]===q.source_sha,"source_tag_mismatch");
 validatePublicUploadedVersion(next,{sha:q.source_sha},fp,q.uploaded_version);return fp;
}
async function checkBaseline(q){
 const r=await fetch(origin+"/health",{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
 need(r.ok,"baseline_health_failed");const h=await r.json();
 need(h.service==="znect-ci-bridge-public"&&h.status==="ok"&&h.mode==="isolated-sessions"&&h.configured_source_sha===q.baseline_source&&h.product_version==="1.0.0"&&h.legacy_backend==="available","baseline_runtime_changed");
}
async function main(){
 const head=current(),q=grant(JSON.parse(readFileSync(join(top,requestPath),"utf8")));
 git(["merge-base","--is-ancestor",q.source_sha,head]);
 const storage=q.operation==="public_storage",parent=git(["rev-parse","HEAD^"]);
 need(git(["diff","--name-only",parent,head])===requestPath,"request_only_diff_required");
 const changed=git(["diff","--name-only",q.source_sha,head]).split("\n");
 const base="plugins/znect-ci-bridge/";
 const allowed=new Set([requestPath,".github/workflows/znect-cloudflare-control.yml",".github/workflows/znect-ci-bridge.yml",...["deploy/public/github-control.mjs","deploy/public/public-preview.mjs","scripts/public-storage-acceptance.mjs","test/public-storage-acceptance.node.mjs","test/cloudflare-control.node.mjs"].map(x=>base+x)]);
 need(storage?changed.every(x=>allowed.has(x)):changed.length===1&&changed[0]===requestPath,"uploaded_runtime_changed");
 const creds={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},get=publicCloud(creds),reader=githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||"");
 const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN,pat=process.env.CIRCLECI_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{64}$/.test(web||"")&&/^[a-f0-9]{64}$/.test(mcp||"")&&web!==mcp&&/^[!-~]{8,512}$/.test(pat||""),"acceptance_keys_missing");
 requireUploadBaseline(await inspectHosted(creds),{kind:"upload",sha:q.source_sha,deployment:q.baseline_deployment,version:q.baseline_version});
 const verify=async()=>{await verifyChecks(q.source_sha,reader);if(storage)await verifyChecks(parent,reader);};
 const probe=storage?createStorageAcceptance(q,pat):null;
 let result=null,cleanup=null;
 try{
  result=await previewPublicVersion(q,{get,current,verify,validateMetadata,before:storage?async()=>{await checkBaseline(q);await probe.before();}:checkBaseline,after:storage?async()=>{await checkBaseline(q);await probe.after();}:checkBaseline,preview:storage?()=>probe.preview():()=>hostedAuthAcceptance({expectedSha:q.source_sha,expectedVersion:"2.0.0",overrideVersion:q.uploaded_version,pat,legacyWeb:web,legacyMcp:mcp}),pause:()=>new Promise(r=>setTimeout(r,7000))});
 }finally{
  if(probe){cleanup=await probe.cleanup();console.log(JSON.stringify({storage_cleanup:cleanup}));}
 }
 if(storage){
  const compatible=result.preview_passed&&result.restored_verified&&cleanup?.confirmed===true;
  console.log(JSON.stringify({public_storage:{...result,storage_compatibility_verified:compatible,cleanup}}));if(!compatible)process.exitCode=1;
 }else{console.log(JSON.stringify({public_preview:result}));if(!result.preview_passed||!result.restored_verified)process.exitCode=1;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("PUBLIC PREVIEW FAILED: "+code(e));process.exitCode=1;});
