// Maintainer-only exact zero-traffic binary resume diagnosis on the existing
// isolated Worker. Upload and trial are separately admitted; never allocate
// positive candidate traffic.
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {dirname,resolve,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {fingerprint} from "./staging-update.mjs";
import {stagingOrigin,stagingConfig} from "./oauth-staging-create.mjs";
import {stagingWorker} from "./oauth-staging-preflight.mjs";
import {verifyChecks,githubReader} from "./build.mjs";
import {runBinaryPreview} from "../../../../.github/scripts/cibridge-web-staging.mjs";
export const SOURCE="fe0227b463dbe2673d34e06ebffdab6713d38869";
export const BASE=Object.freeze({version:"589c2229-1ce3-4e44-a151-b7b7c77a7a64",deployment:"504a19ca-ffdb-4bad-a030-584073b0fe04"});
const BASE_MESSAGE="e9-staging-corroboration-upload-20261206-01";
export const TRIAL=Object.freeze({version:"564214cb-6052-4e38-8fe5-c3d3ae70c160",message:"e9-corroboration-apk-zero-traffic-20261206-01",moduleSha256:"27b4b250ade7b1cbe8b2ae7044296971074173797a4c857592aca4028cda40a2"});
export const GRANT=Object.freeze({operation:"staging_binary_preview",request_id:"e9-corroboration-rest-census-batch-20261206-04",source_sha:SOURCE,baseline_version:BASE.version,baseline_deployment:BASE.deployment,trial_version:TRIAL.version});
// Last trial finished 16:20:51Z; full 31-minute lease lifetime plus margin.
export const NOT_BEFORE=Date.parse("2026-12-06T16:53:00Z");
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const need=(v,code)=>{if(!v)throw Error(code);};
const code=e=>/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"operation_failed";
const sha=v=>createHash("sha256").update(v).digest("hex");
const flag="PUBLIC_ARTIFACT_DOWNLOADS";
export function parseGrant(q){need(q&&Object.keys(q).sort().join(",")===Object.keys(GRANT).sort().join(",")&&Object.entries(GRANT).every(([k,v])=>q[k]===v),"grant_denied");return q;}
function bindings(v){const b=v.resources?.bindings;return Array.isArray(b)?b:Object.entries(b||{}).map(([name,value])=>({...value,name}));}
export function binaryFingerprint(v,enabled){
 const bs=bindings(v),found=bs.filter(b=>b.name===flag);
 need(enabled?found.length===1&&found[0].type==="plain_text"&&found[0].text==="true":found.length===0,"binary_flag_mismatch");
 const stripped={...v,resources:{...v.resources,bindings:bs.filter(b=>b.name!==flag)}};
 return fingerprint(stripped,SOURCE);
}
export function moduleBytes(v,id){
 need(v?.id===id&&v.annotations?.["workers/tag"]===SOURCE&&v.modules?.length===1&&v.modules[0].name==="index.js","module_identity_mismatch");
 const b=v.modules[0].content_base64;need(typeof b==="string"&&b.length>0&&b.length<=14*1024*1024&&/^[A-Za-z0-9+/]+={0,2}$/.test(b),"module_encoding_invalid");
 const buf=Buffer.from(b,"base64");need(buf.length>0&&buf.length<=10*1024*1024&&buf.toString("base64").replace(/=+$/,"")===b.replace(/=+$/,""),"module_encoding_invalid");return buf;
}
const LEGACY_PROFILE=Object.freeze({source:SOURCE,base:BASE,baseMessage:BASE_MESSAGE,trial:TRIAL,grant:GRANT});
const oldOnly=(profile=LEGACY_PROFILE)=>({strategy:"percentage",versions:[{version_id:profile.base.version,percentage:100}]});
const stageBody=(id,profile=LEGACY_PROFILE)=>({strategy:"percentage",versions:[{version_id:profile.base.version,percentage:100},{version_id:id,percentage:0}]});
export function allocation(v,id,next,profile=LEGACY_PROFILE){
 const d=v.deployments?.[0],rows=d?.versions;
 need(d?.id===id&&Array.isArray(rows)&&rows.length===(next?2:1)&&rows.filter(x=>x.version_id===profile.base.version&&x.percentage===100).length===1&&(!next||rows.filter(x=>x.version_id===next&&x.percentage===0).length===1),"allocation_changed");
}
export function cloud(credentials,fetcher=fetch,profile=LEGACY_PROFILE){
 const {base:BASE,trial:TRIAL}=profile;
 need(/^[a-f0-9]{32}$/i.test(credentials.account||"")&&typeof credentials.token==="string"&&credentials.token.length>0,"credentials_missing");
 const prefix="https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers",base=prefix+"/scripts/"+stagingWorker;
 return async(path,body)=>{
  const mod=/^\/module\/([a-f0-9-]{36})$/i.exec(path);
  const target=mod?prefix+"/workers/"+stagingWorker+"/versions/"+mod[1]+"?include=modules":base+path;
  const allowedRead=["/deployments?per_page=1","/versions?per_page=1","/versions/"+BASE.version,"/versions/"+TRIAL.version,"/subdomain","/schedules"];
  need(mod?(!body&&[BASE.version,TRIAL.version].includes(mod[1])):body?path==="/deployments":allowedRead.includes(path),"path_denied");
  if(body)need(JSON.stringify(body)===JSON.stringify(oldOnly(profile))||JSON.stringify(body)===JSON.stringify(stageBody(TRIAL.version,profile)),"allocation_denied");
  let r;try{r=await fetcher(target,{method:body?"POST":"GET",headers:{authorization:"Bearer "+credentials.token,accept:"application/json",...(body&&path==="/deployments"?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(60000)});}catch{throw Error("cloud_outcome_unknown");}
  if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("cloud_http_"+r.status);}
  const parts=[];let n=0;for await(const p of r.body){n+=p.length;need(n<=(mod?20*1024*1024:2*1024*1024),"cloud_response_limit");parts.push(p);}
  let d;try{d=JSON.parse(Buffer.concat(parts).toString("utf8"));}catch{throw Error("cloud_response_invalid");}
  need(d?.success===true&&d.result&&typeof d.result==="object","cloud_response_invalid");
  return d.result;
 };
}
// Independently validate the bounded receipt, not just its self-reported PASS.
export function validateBatchReceipt(r,profile=LEGACY_PROFILE){
 const fail=()=>{throw Error("binary_acceptance_failed");};
 const n=(x,lo,hi)=>Number.isSafeInteger(x)&&x>=lo&&x<=hi;
 const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
 const a=r?.evidence?.apk_trial,c=r?.evidence?.size_census,z=c?.size_census;
 if(r?.receipt_version!==2||r?.request_id!==profile.grant.request_id||r?.source_sha!==profile.source||r?.transport!=="web-rest+mcp-protocol"||r?.direct_chat_http!==false||r?.complete!==true||r?.cleanup!=="confirmed"||r.failure!==undefined||
  !["health","anonymous_denied","session","scope","wrong_mode","foreign_scope","runs","mcp_catalog","mcp_wrong_mode","apk_binary_preview","existing_artifact_size_census","repeat_authenticated_read"].every(k=>r.checks?.[k]===true))fail();
 if(a?.scope!=="isolated_zero_traffic_rest_resume_only"||a.native_tested_this_run!==false||a.native_bytes!==undefined||a.provider_oracle_match!==true||a.job_sha256!=="975b9b989a3f9219d60995566cedd27b9e930547f9023e937ca6ad6e29a37ffb"||a.workflow_sha256!=="12e938b3ad37cc07827762afe85743539e8b0e236788fb4647f058461005a0d3"||a.path_sha256!=="6ee56501276bd5958a3f217282e6f19be9610c0c8c9cc5ffdad039f0b47b7099"||a.execution!==0||a.rest_prefix_bytes!==1048593||
  a.rest_resumed_bytes!==48962243-1048593||a.rest_sha256!=="2a4a2e16bdf4d0494b0b459991677efb58a48f20b2258afe0496e240a92b1c7d"||a.rest_resume_http!==206||a.changed_validator_http!==409||a.ordinary_route_disabled_http!==404||a.wrong_mode_http!==401||a.foreign_scope_http!==404||a.client_requests!==6||a.raw_bytes_persisted!==false||a.actual_browser_disk_tested!==false)fail();
 if(c?.scope!=="exact_existing_job_size_census"||c.job_sha256!=="87e3323846f0d33ac06d4214f8f9e1684d15685fe7a8af5ecf7586e7b839e5f7"||c.discovery!=="exact_prior_provider_status"||c.exact_job_found!==true||c.run_details_read!==0||c.complete_observed_view!==true||
  c.provider_pagination_verified!==true||c.provider_catalog_complete!==false||c.coverage!=="provider_pagination_end_observed"||c.web_mcp_pages_identical!==null||c.wrong_snapshot_http!==null||c.provider_oracle!==undefined||c.download_authority!==false||c.bytes_downloaded!==0||!hex(c.snapshot)||
  !n(c.source_observed_rows,101,1000)||!n(c.observed_rows,0,320)||c.safe_observed_total!==c.observed_rows||!n(c.excluded_rows,0,1000)||c.source_observed_rows!==c.observed_rows+c.excluded_rows||!n(c.pages,1,8)||c.pages!==Math.max(1,Math.ceil(c.observed_rows/40))||!n(c.descriptors_observed,0,c.observed_rows))fail();
 if(z?.scope!=="observed_known_sizes_only"||z.rows!==c.observed_rows||z.multi_gb_transfer_tested!==false||z.artifact_bytes_downloaded!==0||z.download_authority!==false||!n(z.known_size_rows,0,z.rows)||!n(z.unknown_size_rows,0,z.rows)||z.known_size_rows+z.unknown_size_rows!==z.rows||
  !n(z.known_multi_gb_rows,0,z.known_size_rows)||!n(z.above_transfer_cap_rows,0,z.known_multi_gb_rows)||!n(z.eligible_multi_gb_rows,0,Math.min(c.descriptors_observed,z.known_multi_gb_rows-z.above_transfer_cap_rows))||
  (z.known_size_rows===0?z.max_known_size_bytes!==null:!n(z.max_known_size_bytes,0,Number.MAX_SAFE_INTEGER))||
  (z.known_multi_gb_rows>0)!==(z.max_known_size_bytes>=2000000000)||(z.above_transfer_cap_rows>0)!==(z.max_known_size_bytes>3000000000)||
  !Array.isArray(z.candidates)||z.candidates.length!==Math.min(4,z.eligible_multi_gb_rows))fail();
 const seen=new Set();let previous=Infinity;
 for(const x of z.candidates){
  if(!x||Object.keys(x).sort().join(",")!=="execution,path_sha256,size_bytes"||!hex(x.path_sha256)||!n(x.execution,0,10000)||!n(x.size_bytes,2000000000,3000000000)||x.size_bytes>z.max_known_size_bytes||x.size_bytes>previous)fail();
  const key=x.path_sha256+":"+x.execution;if(seen.has(key))fail();seen.add(key);previous=x.size_bytes;
 }
 return true;
}

export async function previewBinary({get,current,verify,probe,accept,pause=async()=>{},profile=LEGACY_PROFILE,expectedModuleSha=profile.trial.moduleSha256,now=()=>performance.now()}){
 const {source:SOURCE,base:BASE,baseMessage:BASE_MESSAGE,trial:TRIAL}=profile;
 const fpFor=profile===LEGACY_PROFILE?binaryFingerprint:(v,enabled)=>p2Fingerprint(v,enabled,profile.source);
 const moduleFor=(v,id)=>profile===LEGACY_PROFILE?moduleBytes(v,id):p2ModuleBytes(v,id,id===BASE.version?BASE_MESSAGE:TRIAL.message,profile.source);
 const started=now();
 const out={source_sha:SOURCE,baseline_version:BASE.version,baseline_deployment:BASE.deployment,uploaded_version:null,reused_version:null,module_sha256:null,stage_deployment:null,restored_deployment:null,restored_verified:false,preview_passed:false,activated:false,production_changed:false,ordinary_traffic_percent:100,preview_traffic_percent:0,evidence:null,failure:null,restore_failure:null};
 const alloc=(id,next)=>get("/deployments?per_page=1").then(v=>allocation(v,id,next,profile));
 const readResources=async()=>{
  const [v,l,h,c]=await Promise.all([get("/versions/"+BASE.version),get("/versions?per_page=1"),get("/subdomain"),get("/schedules")]);
  need(v.id===BASE.version&&v.annotations?.["workers/message"]===BASE_MESSAGE&&l.items?.[0]?.id===TRIAL.version&&h.enabled===true&&h.previews_enabled===false&&Array.isArray(c.schedules)&&c.schedules.length===0,"baseline_changed");
  const fp=fpFor(v,false);
  const n=await get("/versions/"+TRIAL.version);need(n.id===TRIAL.version&&n.annotations?.["workers/message"]===TRIAL.message&&fpFor(n,true)===fp,"trial_resources_changed");
  return {v,fp};
 };
 let stage=null;
 try{
  current();await verify();await alloc(BASE.deployment);const before=await readResources();await probe(null,404);
  const baselineModule=moduleFor(await get("/module/"+BASE.version),BASE.version),trialModule=moduleFor(await get("/module/"+TRIAL.version),TRIAL.version);
  need(profile===LEGACY_PROFILE||(baselineModule.length===profile.trial.moduleBytes&&trialModule.length===profile.trial.moduleBytes),"trial_module_changed");
  const baselineDigest=sha(baselineModule),trialDigest=sha(trialModule);
  need(/^[a-f0-9]{64}$/.test(expectedModuleSha)&&baselineDigest===expectedModuleSha&&trialDigest===baselineDigest,"trial_module_changed");
  out.module_sha256=baselineDigest;out.reused_version=TRIAL.version;
  current();await alloc(BASE.deployment);need((await readResources()).fp===before.fp,"baseline_resources_changed");await probe(null,404);
  current();const elapsed=now()-started;need(Number.isFinite(elapsed)&&elapsed>=0&&elapsed<=120000,"preview_preflight_budget");const d=await get("/deployments",stageBody(TRIAL.version,profile));need(uuid.test(d.id||"")&&d.id!==BASE.deployment,"stage_identity_invalid");stage=d.id;out.stage_deployment=stage;
  await alloc(stage,TRIAL.version);await pause();await probe(null,404);await probe(TRIAL.version,405);
  out.evidence=await accept(TRIAL.version);
  validateBatchReceipt(out.evidence,profile);
  await alloc(stage,TRIAL.version);need((await readResources()).fp===before.fp,"trial_resources_changed");out.preview_passed=true;
 }catch(e){out.failure=code(e);}
 finally{
  if(stage){
   try{
    await alloc(stage,TRIAL.version); // Never overwrite another operator.
    const d=await get("/deployments",oldOnly(profile));need(uuid.test(d.id||""),"restore_identity_invalid");out.restored_deployment=d.id;
    await alloc(d.id);await pause();await probe(null,404);out.restored_verified=true;
   }catch(e){out.restore_failure=code(e);}
  }
 }
 out.manual_inspection_required=!!out.failure&&!stage||!!stage&&!out.restored_verified;
 return out;
}
const root=resolve(dirname(fileURLToPath(import.meta.url)),"../.."),top=resolve(root,"../..");
function git(args){return execFileSync("git",args,{cwd:top,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();}
export function requireElapsed(now=Date.now()){need(Number.isSafeInteger(now)&&now>=NOT_BEFORE,"rate_limit_observation_window");}
// E8 review-only evidence is admitted by exact Git blob identity, not a
// wildcard documentation or legal-material exception.
export const REVIEW_DOCS=Object.freeze({
 "plugins/znect-ci-bridge/THIRD_PARTY_NOTICES.md":"feaa92de9a2551eb4aac9a1ebaf764ecbec886e6",
 "plugins/znect-ci-bridge/documentation/RELEASE_AUDIT.md":"d59d499aaf4e131df1e4c545f2cb76dc5be6ec40"
});
// Exact peer read-only operator blob; never import or execute it in this trial.
export const PEER_OPERATOR_BLOBS=Object.freeze({".github/scripts/cibridge-cache-diagnostics.mjs":"5752072d3d67cf95ef33f5f4dc2649302597be28"});
// Reviewed shipping-client cleanup fix; separate package validation required.
// This trial exercises the existing hosted module, not a newly installed client.
export const REVIEWED_CLIENT_BLOBS=Object.freeze({
 "plugins/znect-ci-bridge/scripts/observed-log-client.mjs":"f222403c033e351a66a422fcf80079e783d8db0f",
 "plugins/znect-ci-bridge/test/observed-log-client.node.mjs":"976a845f7fe2e5859357c118337a3689128cc697"
});
export function verifySourceDelta(paths,blob){
 const allow=new Set([".github/znect-cloudflare-request.json",".github/workflows/znect-cloudflare-control.yml",".github/workflows/znect-ci-bridge.yml",".github/scripts/cibridge-web-read.mjs",".github/scripts/cibridge-web-staging.mjs",...["deploy/public/staging-update.mjs","deploy/public/staging-activate.mjs","deploy/public/staging-binary-preview.mjs","test/staging-update.node.mjs","test/staging-activate.node.mjs","test/staging-binary-preview.node.mjs","test/cloudflare-control.node.mjs","scripts/workerd-public-smoke.mjs","documentation/EXPANSION_2_0.md","documentation/ASSISTANT_SESSION_HANDOFF.md","documentation/RELEASE_ACCEPTANCE_MATRIX.md","documentation/LARGE_LOG_INSPECTION.md","documentation/MCP_REMOTE_ACCEPTANCE.md","documentation/IMPLEMENTATION_ROADMAP.md","documentation/E9_RESEARCH_AND_ACCELERATION.md"].map(x=>"plugins/znect-ci-bridge/"+x)]);
 need(Array.isArray(paths)&&paths.every(p=>allow.has(p)||Object.hasOwn(REVIEW_DOCS,p)||Object.hasOwn(PEER_OPERATOR_BLOBS,p)||Object.hasOwn(REVIEWED_CLIENT_BLOBS,p)),"source_changed");
 for(const [path,expected] of Object.entries(REVIEW_DOCS))need(blob(path)===expected,"review_doc_changed");
 for(const [path,expected] of Object.entries(PEER_OPERATOR_BLOBS))need(blob(path)===expected,"peer_operator_changed");
 for(const [path,expected] of Object.entries(REVIEWED_CLIENT_BLOBS))need(blob(path)===expected,"reviewed_client_changed");
}
function current(){
 requireElapsed();const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head&&git(["ls-remote","https://github.com/Znect-god/znect-all-plugins.git","refs/heads/ci-bridge-2.0"])===head+"\trefs/heads/ci-bridge-2.0","stale_request");
 parseGrant(JSON.parse(readFileSync(join(top,".github/znect-cloudflare-request.json"),"utf8")));
 need(git(["status","--porcelain","--untracked-files=no"])==="","tracked_source_changed");
 need(git(["diff","--name-only",head+"^",head])===".github/znect-cloudflare-request.json","request_only_required");
 git(["merge-base","--is-ancestor",SOURCE,head]);
 verifySourceDelta(git(["diff","--name-only",SOURCE,head]).split("\n"),path=>git(["rev-parse",head+":"+path]));
}
async function probe(version,expected,source=SOURCE){
 const headers={Accept:"application/json",...(version?{"Cloudflare-Workers-Version-Overrides":stagingWorker+'="'+version+'"'}:{})};
 for(let attempt=0;attempt<5;attempt++){
  const h=await fetch(stagingOrigin+"/health",{headers,redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(15000)});
  const x=await h.json();need(h.ok&&x.status==="ok"&&x.product_version==="2.0.0"&&x.configured_source_sha===source&&x.legacy_backend==="not_configured","health_mismatch");
  const r=await fetch(stagingOrigin+"/artifact-transfer/ticket",{headers,redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(15000)});
  const status=r.status;await r.body?.cancel();
  if(status===expected)return;
  if(attempt<4&&status===404&&expected===405){await new Promise(r=>setTimeout(r,2000));continue;}
  throw Error("binary_route_mismatch");
 }
 throw Error("preview_not_propagated");
}

 // P2 upload-only admission. No allocation writes or provider reads, no replay
 // of the historical trial. A separate exact grant follows verified receipt.
export const P2_UPLOAD=Object.freeze({
 source:"673f29ede295bf2968da62858fdf4a50fd4b523d",version:"da7c1f8c-28af-423d-b57f-17f361eab011",deployment:"0f27cad8-10a6-450b-8575-b5a03800166a",message:"p2-shared-repair-staging-upload-20261206-01",moduleSha256:"c3f8ac726304d69b7b994fbbaecb025daa4554ff1dfe822be5a6457e68fe3ce6",moduleBytes:3047827
});
export const P2_UPLOAD_GRANT=Object.freeze({operation:"staging_binary_inactive_upload",request_id:"p2-shared-repair-binary-upload-20261206-01",source_sha:P2_UPLOAD.source,baseline_version:P2_UPLOAD.version,baseline_deployment:P2_UPLOAD.deployment,module_sha256:P2_UPLOAD.moduleSha256});
// Exact active module read back by CI47715950454. This is a new upload-only grant.
export const DEADLINE_UPLOAD=Object.freeze({
 source:"ca177a7364f77eb0977f0ebf5e22650b4ee77c87",version:"13921e5f-e599-4653-9515-2fb10afef702",deployment:"1d9cf32d-f3c2-4807-a834-911a04e07e42",message:"p2-buffered-deadline-staging-upload-20261207-01",moduleSha256:"2bb4da16a0b71d6cafb34f7c1a5606c00444c98ace837d198fb950840e872601",moduleBytes:3048822
});
export const DEADLINE_UPLOAD_GRANT=Object.freeze({operation:"staging_binary_inactive_upload",request_id:"p2-deadline-binary-upload-20261207-01",source_sha:DEADLINE_UPLOAD.source,baseline_version:DEADLINE_UPLOAD.version,baseline_deployment:DEADLINE_UPLOAD.deployment,module_sha256:DEADLINE_UPLOAD.moduleSha256});
function uploadGrant(profile){need(profile===P2_UPLOAD||profile===DEADLINE_UPLOAD,"grant_denied");return profile===DEADLINE_UPLOAD?DEADLINE_UPLOAD_GRANT:P2_UPLOAD_GRANT;}
export const DEADLINE_UPLOAD_PINS=Object.freeze({
 ".github/scripts/cibridge-web-staging.mjs": "2e896424fa9a0f36874b7d59ea9ce735ac301af9",
 "plugins/znect-ci-bridge/deploy/public/staging-activate.mjs": "d98c8863b9ff36fd2eac650616e25ef7f2ccc4cb",
 "plugins/znect-ci-bridge/deploy/public/staging-observability-inspect.mjs": "bdd45f5b3ff3bbdaef1491952113c9256b4efb5e",
 "plugins/znect-ci-bridge/deploy/public/staging-update.mjs": "91a33ccb8fdbd9138df2c63736e3c9a457f14e3d",
 "plugins/znect-ci-bridge/documentation/ASSISTANT_SESSION_HANDOFF.md": "2902b34d13bf66c57b893b02fd1d7afba1bf2b15",
 "plugins/znect-ci-bridge/documentation/IMPLEMENTATION_ROADMAP.md": "a369a4d389f5767d941dd54652f4a7ddf11ed817",
 "plugins/znect-ci-bridge/documentation/RELEASE_ACCEPTANCE_MATRIX.md": "fcae028432f63964b6d4882e29ed83e15284414b",
 "plugins/znect-ci-bridge/test/staging-activate.node.mjs": "2fbb56b2cc3ad8ee0b4bfb13ad526184dd75590f",
 "plugins/znect-ci-bridge/test/staging-update.node.mjs": "356d4db4686717e2955172053b26c1aaec4f16ec"
});
export function verifyDeadlineUploadDelta(paths,blob){
 const names=[...Object.keys(DEADLINE_UPLOAD_PINS),".github/znect-cloudflare-request.json",".github/workflows/znect-cloudflare-control.yml","plugins/znect-ci-bridge/deploy/public/staging-binary-preview.mjs","plugins/znect-ci-bridge/test/staging-binary-preview.node.mjs"];
 need(Array.isArray(paths)&&paths.length===names.length&&new Set(paths).size===names.length&&paths.every(p=>names.includes(p)),"source_changed");
 for(const [p,hash] of Object.entries(DEADLINE_UPLOAD_PINS))need(blob(p)===hash,"reviewed_delta_changed");
}
export const P2_UPLOAD_PINS=Object.freeze({
 ".github/scripts/cibridge-web-read.mjs": "3d06b68758f0770640f42358563a773e448ddd19",
 ".github/scripts/cibridge-web-staging.mjs": "0246ed2523f9dfd1f1ac69a9896e611b03879e9b",
 "plugins/znect-ci-bridge/deploy/public/staging-activate.mjs": "8489f85ce23905df0ece700e528228a221868c33",
 "plugins/znect-ci-bridge/deploy/public/staging-observability-inspect.mjs": "f873a26cfd5b9427384fa78e04e04a8240c85253",
 "plugins/znect-ci-bridge/deploy/public/staging-update.mjs": "94f4ca1ce99ef28287289627fd72e14538e49880",
 "plugins/znect-ci-bridge/documentation/ASSISTANT_SESSION_HANDOFF.md": "c65244c99cc059bd1ea154cf08bc59823a097770",
 "plugins/znect-ci-bridge/documentation/IMPLEMENTATION_ROADMAP.md": "f679d78642919ba3031acce927657cf01dfb06f5",
 "plugins/znect-ci-bridge/documentation/RELEASE_ACCEPTANCE_MATRIX.md": "13dea87135591591e3dab4fd06b409d28f2690e0",
 "plugins/znect-ci-bridge/test/staging-activate.node.mjs": "f796cb0fd2a2af8d6ef0872ef0fb9e6bed58376a",
 "plugins/znect-ci-bridge/test/staging-update.node.mjs": "b1fbfe3f0409462be01c1608a67ca6971d006cbf"
});
export function parseP2UploadGrant(q,profile=P2_UPLOAD){const grant=uploadGrant(profile);need(q&&Object.keys(q).sort().join(",")===Object.keys(grant).sort().join(",")&&Object.entries(grant).every(([k,v])=>q[k]===v),"grant_denied");return q;}
export function verifyP2UploadDelta(paths,blob){
 const names=[...Object.keys(P2_UPLOAD_PINS),".github/znect-cloudflare-request.json","plugins/znect-ci-bridge/deploy/public/staging-binary-preview.mjs","plugins/znect-ci-bridge/test/staging-binary-preview.node.mjs"];
 need(Array.isArray(paths)&&paths.length===names.length&&new Set(paths).size===names.length&&paths.every(p=>names.includes(p)),"source_changed");
 for(const [p,hash] of Object.entries(P2_UPLOAD_PINS))need(blob(p)===hash,"reviewed_delta_changed");
}
export function p2Fingerprint(v,enabled,source=P2_UPLOAD.source){
 const bs=bindings(v),found=bs.filter(b=>b.name===flag);
 need(enabled?found.length===1&&found[0].type==="plain_text"&&found[0].text==="true":found.length===0,"binary_flag_mismatch");
 return fingerprint({...v,resources:{...v.resources,bindings:bs.filter(b=>b.name!==flag)}},source);
}
export function p2ModuleBytes(v,id,message,source=P2_UPLOAD.source){
 need(v?.id===id&&v.annotations?.["workers/tag"]===source&&v.annotations?.["workers/message"]===message&&Array.isArray(v.modules)&&v.modules.length===1&&v.modules[0].name==="index.js","module_identity_mismatch");
 const b=v.modules[0].content_base64;need(typeof b==="string"&&b.length>0&&b.length<=14*1024*1024&&/^[A-Za-z0-9+/]+={0,2}$/.test(b),"module_encoding_invalid");
 const buf=Buffer.from(b,"base64");need(buf.length>0&&buf.length<=10*1024*1024&&buf.toString("base64").replace(/=+$/,"")===b.replace(/=+$/,""),"module_encoding_invalid");return buf;
}
export function p2TrialMetadata(v,profile=P2_UPLOAD){
 const grant=uploadGrant(profile);
 need(v.id===profile.version&&v.annotations?.["workers/message"]===profile.message,"baseline_provenance_changed");p2Fingerprint(v,false,profile.source);
 const cfg=stagingConfig("/fixture/src/public-worker.ts");
 return {main_module:"index.js",compatibility_date:cfg.compatibility_date,compatibility_flags:cfg.compatibility_flags,observability:{enabled:false},logpush:false,
 bindings:[...bindings(v).map(b=>({name:b.name,type:"inherit",old_name:b.name,version_id:"latest"})),{name:flag,type:"plain_text",text:"true"}],
 bindings_inherit:"strict",annotations:{"workers/tag":profile.source,"workers/message":grant.request_id}};
}
export function p2UploadCloud(credentials,fetcher=fetch,profile=P2_UPLOAD){
 uploadGrant(profile);
 need(/^[a-f0-9]{32}$/i.test(credentials.account||"")&&typeof credentials.token==="string"&&credentials.token.length>0,"credentials_missing");
 const prefix="https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers",base=prefix+"/scripts/"+stagingWorker;
 let attempted=false,uploaded=null;
 return async(path,body)=>{
  const mod=/^\/module\/([a-f0-9-]{36})$/i.exec(path),ids=[profile.version,...(uploaded?[uploaded]:[])];
  const allowed=["/deployments?per_page=1","/versions?per_page=1","/subdomain","/schedules",...ids.map(id=>"/versions/"+id)];
  need(body?path==="/versions"&&!attempted&&body instanceof FormData:mod?ids.includes(mod[1]):allowed.includes(path),"path_denied");
  if(body)attempted=true;
  const target=mod?prefix+"/workers/"+stagingWorker+"/versions/"+mod[1]+"?include=modules":base+path;
  let r;try{r=await fetcher(target,{method:body?"POST":"GET",headers:{authorization:"Bearer "+credentials.token,accept:"application/json"},...(body?{body}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(60000)});}catch{throw Error("cloud_outcome_unknown");}
  if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("cloud_http_"+r.status);}
  const chunks=[];let n=0;for await(const c of r.body){n+=c.length;need(n<=(mod?20*1024*1024:2*1024*1024),"cloud_response_limit");chunks.push(c);}
  let d;try{d=JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("cloud_response_invalid");}
  need(d?.success===true&&d.result&&typeof d.result==="object","cloud_response_invalid");
  if(body){need(uuid.test(d.result.id||"")&&d.result.id!==profile.version,"upload_identity_invalid");uploaded=d.result.id;}
  return d.result;
 };
}
export async function uploadP2Inactive({get,current,verify,probe,pause=async()=>{},profile=P2_UPLOAD,expectedSha=profile.moduleSha256,expectedBytes=profile.moduleBytes}){
 const grant=uploadGrant(profile);
 const out={source_sha:profile.source,baseline_version:profile.version,baseline_deployment:profile.deployment,uploaded_version:null,module_sha256:null,module_bytes:null,resources_verified:false,allocation_unchanged:false,activated:false,production_changed:false,complete:false,failure:null,manual_inspection_required:false};
 let attempted=false;
 async function inspect(next){
  const [d,l,v,h,c]=await Promise.all([get("/deployments?per_page=1"),get("/versions?per_page=1"),get("/versions/"+profile.version),get("/subdomain"),get("/schedules")]);
  const active=d.deployments?.[0];
  need(active?.id===profile.deployment&&active.versions?.length===1&&active.versions[0].version_id===profile.version&&active.versions[0].percentage===100,"allocation_changed");
  need(l.items?.[0]?.id===(next||profile.version)&&v.id===profile.version&&v.annotations?.["workers/message"]===profile.message&&h.enabled===true&&h.previews_enabled===false&&Array.isArray(c.schedules)&&c.schedules.length===0,"baseline_changed");
  const fp=p2Fingerprint(v,false,profile.source);
  if(next){const n=await get("/versions/"+next);need(n.id===next&&n.annotations?.["workers/message"]===grant.request_id&&p2Fingerprint(n,true,profile.source)===fp,"trial_resources_changed");}
  return {v,fp};
 }
 try{
  current();await verify();const before=await inspect();await probe();
  const buf=p2ModuleBytes(await get("/module/"+profile.version),profile.version,profile.message,profile.source),digest=sha(buf);
  need(digest===expectedSha&&buf.length===expectedBytes,"baseline_module_changed");out.module_sha256=digest;out.module_bytes=buf.length;
  current();need((await inspect()).fp===before.fp,"baseline_resources_changed");await probe();
  const form=new FormData();form.append("metadata",new Blob([JSON.stringify(p2TrialMetadata(before.v,profile))],{type:"application/json"}),"metadata.json");form.append("index.js",new Blob([buf],{type:"application/javascript+module"}),"index.js");
  current();attempted=true;const n=await get("/versions",form);need(uuid.test(n.id||"")&&n.id!==profile.version,"upload_identity_invalid");out.uploaded_version=n.id;
  for(let attempt=0;;attempt++){
   current();try{
    const v=await get("/versions/"+n.id);need(v.id===n.id&&v.annotations?.["workers/message"]===grant.request_id&&p2Fingerprint(v,true,profile.source)===before.fp,"trial_resources_changed");
    const trial=p2ModuleBytes(await get("/module/"+n.id),n.id,grant.request_id,profile.source);need(trial.length===buf.length&&sha(trial)===digest,"trial_module_changed");
    break;
   }catch(e){if(e?.message!=="cloud_http_404"||attempt>=4)throw e;await pause();}
  }
  current();need((await inspect(n.id)).fp===before.fp,"baseline_resources_changed");await probe();out.resources_verified=true;out.allocation_unchanged=true;out.complete=true;
 }catch(e){out.failure=code(e);out.manual_inspection_required=attempted;}
 return out;
}
function currentDeadlineUpload(){
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head&&git(["ls-remote","https://github.com/Znect-god/znect-all-plugins.git","refs/heads/ci-bridge-2.0"])===head+"\trefs/heads/ci-bridge-2.0","stale_request");
 parseP2UploadGrant(JSON.parse(readFileSync(join(top,".github/znect-cloudflare-request.json"),"utf8")),DEADLINE_UPLOAD);
 need(git(["status","--porcelain","--untracked-files=no"])==="","tracked_source_changed");
 need(git(["diff","--name-only",head+"^",head])===".github/znect-cloudflare-request.json","request_only_required");
 git(["merge-base","--is-ancestor",DEADLINE_UPLOAD.source,head]);
 verifyDeadlineUploadDelta(git(["diff","--name-only",DEADLINE_UPLOAD.source,head]).split("\n"),path=>git(["rev-parse",head+":"+path]));
}
async function probeDeadlineUpload(){
 const headers={Accept:"application/json"};
 const r=await fetch(stagingOrigin+"/health",{headers,redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(15000)});
 const h=await r.json();need(r.ok&&h.status==="ok"&&h.product_version==="2.0.0"&&h.configured_source_sha===DEADLINE_UPLOAD.source&&h.legacy_backend==="not_configured","health_mismatch");
 const t=await fetch(stagingOrigin+"/artifact-transfer/ticket",{headers,redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(15000)});
 const status=t.status;await t.body?.cancel();need(status===404,"binary_route_mismatch");
}

export const P2_TRIAL=Object.freeze({version:"88219a29-cfd8-4569-84b3-609c82cd64ce",message:P2_UPLOAD_GRANT.request_id,moduleSha256:P2_UPLOAD.moduleSha256,moduleBytes:P2_UPLOAD.moduleBytes});
export const P2_TRIAL_GRANT=Object.freeze({operation:"staging_binary_preview",request_id:"p2-shared-repair-rest-census-20261206-01",source_sha:P2_UPLOAD.source,baseline_version:P2_UPLOAD.version,baseline_deployment:P2_UPLOAD.deployment,trial_version:P2_TRIAL.version,module_sha256:P2_TRIAL.moduleSha256});
export const P2_PROFILE=Object.freeze({source:P2_UPLOAD.source,base:Object.freeze({version:P2_UPLOAD.version,deployment:P2_UPLOAD.deployment}),baseMessage:P2_UPLOAD.message,trial:P2_TRIAL,grant:P2_TRIAL_GRANT});
export const DEADLINE_TRIAL=Object.freeze({version:"8d804737-4842-4383-be2c-602327d5ccbf",message:DEADLINE_UPLOAD_GRANT.request_id,moduleSha256:DEADLINE_UPLOAD.moduleSha256,moduleBytes:DEADLINE_UPLOAD.moduleBytes});
export const DEADLINE_TRIAL_GRANT=Object.freeze({operation:"staging_binary_preview",request_id:"p2-deadline-binary-rest-census-20261207-02",source_sha:DEADLINE_UPLOAD.source,baseline_version:DEADLINE_UPLOAD.version,baseline_deployment:DEADLINE_UPLOAD.deployment,trial_version:DEADLINE_TRIAL.version,module_sha256:DEADLINE_TRIAL.moduleSha256});
export const DEADLINE_PROFILE=Object.freeze({source:DEADLINE_UPLOAD.source,base:Object.freeze({version:DEADLINE_UPLOAD.version,deployment:DEADLINE_UPLOAD.deployment}),baseMessage:DEADLINE_UPLOAD.message,trial:DEADLINE_TRIAL,grant:DEADLINE_TRIAL_GRANT});
export const DEADLINE_TRIAL_PINS=Object.freeze({...DEADLINE_UPLOAD_PINS,".github/scripts/cibridge-web-staging.mjs":"45e7471df377f6a71ba27e50b8a5a023fbc3e5ef",".github/workflows/znect-cloudflare-control.yml":"2dc7e998c8916c8215e72188d5d76928770ef1a8"});
export const DEADLINE_NOT_BEFORE=Date.parse("2026-12-06T20:42:00Z");
export function requireDeadlineElapsed(now=Date.now()){need(Number.isSafeInteger(now)&&now>=DEADLINE_NOT_BEFORE,"rate_limit_observation_window");}
export function parseDeadlineTrialGrant(q){const g=DEADLINE_TRIAL_GRANT;need(q&&Object.keys(q).sort().join(",")===Object.keys(g).sort().join(",")&&Object.entries(g).every(([k,v])=>q[k]===v),"grant_denied");return q;}
// Workflow is restored byte-for-byte to the runtime source. It is an invariant, not a changed path.
export function verifyDeadlineTrialDelta(paths,blob){
 const names=[...Object.keys(DEADLINE_TRIAL_PINS).filter(p=>p!==".github/workflows/znect-cloudflare-control.yml"),".github/znect-cloudflare-request.json","plugins/znect-ci-bridge/deploy/public/staging-binary-preview.mjs","plugins/znect-ci-bridge/test/staging-binary-preview.node.mjs"];
 need(Array.isArray(paths)&&paths.length===names.length&&new Set(paths).size===names.length&&paths.every(p=>names.includes(p)),"source_changed");
 for(const [p,hash] of Object.entries(DEADLINE_TRIAL_PINS))need(blob(p)===hash,"reviewed_delta_changed");
}
export const P2_TRIAL_PINS=Object.freeze({...P2_UPLOAD_PINS,".github/scripts/cibridge-web-staging.mjs":"87b44693d3e8ebbbb502408aac08e4000b1adf26"});
export function parseP2TrialGrant(q){need(q&&Object.keys(q).sort().join(",")===Object.keys(P2_TRIAL_GRANT).sort().join(",")&&Object.entries(P2_TRIAL_GRANT).every(([k,v])=>q[k]===v),"grant_denied");return q;}
export function verifyP2TrialDelta(paths,blob){
 const names=[...Object.keys(P2_TRIAL_PINS),".github/znect-cloudflare-request.json","plugins/znect-ci-bridge/deploy/public/staging-binary-preview.mjs","plugins/znect-ci-bridge/test/staging-binary-preview.node.mjs"];
 need(Array.isArray(paths)&&paths.length===names.length&&new Set(paths).size===names.length&&paths.every(p=>names.includes(p)),"source_changed");
 for(const [p,hash] of Object.entries(P2_TRIAL_PINS))need(blob(p)===hash,"reviewed_delta_changed");
}
function currentDeadlineTrial(){
 requireDeadlineElapsed();
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head&&git(["ls-remote","https://github.com/Znect-god/znect-all-plugins.git","refs/heads/ci-bridge-2.0"])===head+"\trefs/heads/ci-bridge-2.0","stale_request");
 parseDeadlineTrialGrant(JSON.parse(readFileSync(join(top,".github/znect-cloudflare-request.json"),"utf8")));
 need(git(["status","--porcelain","--untracked-files=no"])==="","tracked_source_changed");
 need(git(["diff","--name-only",head+"^",head])===".github/znect-cloudflare-request.json","request_only_required");
 git(["merge-base","--is-ancestor",DEADLINE_UPLOAD.source,head]);
 verifyDeadlineTrialDelta(git(["diff","--name-only",DEADLINE_UPLOAD.source,head]).split("\n"),path=>git(["rev-parse",head+":"+path]));
}
async function main(){
 currentDeadlineTrial();const pat=process.env.CIRCLECI_ACCEPTANCE_TOKEN;need(/^[!-~]{8,512}$/.test(pat||""),"acceptance_token_missing");
 const get=cloud({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},fetch,DEADLINE_PROFILE),reader=githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||"");
 const r=await previewBinary({get,current:currentDeadlineTrial,verify:()=>verifyChecks(DEADLINE_PROFILE.source,reader),probe:(v,e)=>probe(v,e,DEADLINE_PROFILE.source),accept:v=>runBinaryPreview(v,pat,{restOnly:true,batchCensus:true,deadlineBinary:true}),profile:DEADLINE_PROFILE,pause:()=>new Promise(r=>setTimeout(r,4000))});
 console.log(JSON.stringify({P2_DEADLINE_BINARY_BATCH_RECEIPT:r}));if(!r.preview_passed||!r.restored_verified)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("P2_DEADLINE_BINARY_BATCH_FAILED "+code(e));process.exitCode=1;});
