// Authorized candidate-only control; no arbitrary commands, account or Worker selection.
import {execFileSync} from "node:child_process";
import {readFileSync,writeFileSync,rmSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {inspectHosted,prepareUpload,confirmUpload,requireUploadBaseline,uploadConfig,uploadArgs,verifyChecks,githubReader} from "./build.mjs";
import {policyUploadGrant,policyPreviewGrant,policyRefreshGrant,refreshPreviewGrant} from "./original-policy-upload.mjs";
import {inspectGrant} from "./original-policy-inspect.mjs";
import {restoreGrant} from "./original-policy-restore.mjs";
import {parseEligibilityGrant} from "./relay-eligibility.mjs";
import {parseCronPreflight} from "./cron-trial-preflight.mjs";
import {parseLiveTrial} from "./cron-live-trial.mjs";
import {parseHttpAudit} from "./cron-http-audit.mjs";
import {inspectOAuthStaging,stagingRequestId} from "./oauth-staging-preflight.mjs";
import {isStagingCreate,createOAuthStaging} from "./oauth-staging-create.mjs";
const repo="Znect-god/znect-all-plugins", branch="ci-bridge-2.0";
const requestPath=".github/znect-cloudflare-request.json";
const shaPattern=/^[a-f0-9]{40}$/;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function parseRequest(value){
 if(!value||typeof value!=="object"||Array.isArray(value)||!(/^[a-zA-Z0-9_-]{1,64}$/).test(value.request_id||""))throw Error("Invalid control request");
 const keys=Object.keys(value).sort().join(",");
 if(value.operation==="inspect"&&keys==="operation,request_id")return value;
 if(isStagingCreate(value))return value;
 if(value.operation==="oauth_staging_preflight"&&keys==="operation,request_id"&&value.request_id===stagingRequestId)return value;
 if(value.operation==="original_receipts"&&keys==="operation,request_id"&&value.request_id==="original-api-capability-after-cron-20261203")return value;
 if(value.operation==="original_preview"&&keys==="baseline_deployment,baseline_version,operation,request_id,source_sha,uploaded_version"&&value.request_id==="owner-key-inheritance-diagnostic-original-20261207-01"&&value.source_sha==="c968be5bf32eab363ff47732b3cb9f57821a31d3"&&value.baseline_version==="459327a0-7e85-4be2-9d71-3a3726cbb199"&&value.baseline_deployment==="01362bd3-c1dd-4439-978c-9007ccb1c712"&&value.uploaded_version==="85ad8198-3930-44bd-90c2-157bde607877")return value;
 if(value.operation==="original_preview"&&keys==="baseline_deployment,baseline_version,operation,request_id,source_sha,uploaded_version"&&value.request_id==="original-2-0-0-preview-20261203"&&shaPattern.test(value.source_sha||"")&&uuid.test(value.baseline_version||"")&&uuid.test(value.baseline_deployment||"")&&uuid.test(value.uploaded_version||""))return value;
 if(value.operation==="original_upload"&&keys==="baseline_deployment,baseline_version,operation,request_id,source_sha"&&value.request_id==="owner-key-inheritance-upload-original-20261207-01"&&value.source_sha==="c968be5bf32eab363ff47732b3cb9f57821a31d3"&&value.baseline_version==="459327a0-7e85-4be2-9d71-3a3726cbb199"&&value.baseline_deployment==="017b9076-5f46-462d-858f-8aa472dbcf2e")return value;
 if(value.operation==="original_upload"&&keys==="baseline_deployment,baseline_version,operation,request_id,source_sha"&&value.request_id==="original-2-0-0-upload-20261203"&&shaPattern.test(value.source_sha||"")&&uuid.test(value.baseline_version||"")&&uuid.test(value.baseline_deployment||""))return value;
 if(value.operation==="acceptance"&&keys==="operation,request_id,source_sha"&&shaPattern.test(value.source_sha||""))return value;
 // Exact supersession of the already verified inactive public candidate. The
 // active version remains 100%; old candidate is retained, no deletion/force.
 if(value.operation==="public_upload"&&keys==="baseline_deployment,baseline_source,baseline_version,operation,prior_source,prior_version,request_id,source_sha"&&value.request_id==="public-2-0-refresh-20261203-211100"&&shaPattern.test(value.source_sha||"")&&
 value.baseline_deployment==="28445f89-9d5e-4397-b0a3-0c9ec4a0c058"&&value.baseline_version==="dbcf1693-628f-4ffd-b8ec-33242fccc2d8"&&value.baseline_source==="16e293eab69e6522392627084ba4090f30ac4dc9"&&value.prior_version==="38ebb07e-45c8-4986-bea7-a657a89ab1af"&&value.prior_source==="31f1afcf86ffc82a334d3a0a7b8ac5e191a93c1b"&&value.source_sha!==value.prior_source&&value.source_sha!==value.baseline_source)return value;
 if(value.operation==="public_upload"&&keys==="baseline_deployment,baseline_version,operation,request_id,source_sha"&&/^public-2-0-upload-[0-9]{8}-[0-9]{6}$/.test(value.request_id)&&shaPattern.test(value.source_sha||"")&&uuid.test(value.baseline_deployment||"")&&uuid.test(value.baseline_version||""))return value;
 if(value.operation==="public_preview"&&keys==="baseline_deployment,baseline_source,baseline_version,operation,request_id,source_sha,uploaded_version"&&/^public-2-0-preview-[0-9]{8}-[0-9]{6}$/.test(value.request_id)&&shaPattern.test(value.source_sha||"")&&shaPattern.test(value.baseline_source||"")&&value.source_sha!==value.baseline_source&&uuid.test(value.baseline_deployment||"")&&uuid.test(value.baseline_version||"")&&uuid.test(value.uploaded_version||"")&&value.baseline_version!==value.uploaded_version)return value;
 if(value.operation==="public_storage"&&keys==="baseline_deployment,baseline_source,baseline_version,operation,request_id,source_sha,uploaded_version"){
  const approved={"operation":"public_storage","request_id":"public-2-0-storage-refresh-20261203","source_sha":"31f1afcf86ffc82a334d3a0a7b8ac5e191a93c1b","baseline_source":"16e293eab69e6522392627084ba4090f30ac4dc9","baseline_deployment":"70bc0d11-c97a-46da-acc8-9ef0caa10b38","baseline_version":"dbcf1693-628f-4ffd-b8ec-33242fccc2d8","uploaded_version":"38ebb07e-45c8-4986-bea7-a657a89ab1af"};
  if(Object.keys(approved).every(k=>value[k]===approved[k]))return value;
 }
 if(value.operation==="cron_http_audit")return parseHttpAudit(value);
 if(value.operation==="cron_live_trial")return parseLiveTrial(value);
 if(value.operation==="cron_trial_preflight")return parseCronPreflight(value);
 if(value.operation==="relay_eligibility")return parseEligibilityGrant(value);
 if(value.operation==="original_policy_upload")return policyUploadGrant(value);
 if(value.operation==="original_policy_refresh")return policyRefreshGrant(value);
 if(value.operation==="original_policy_refresh_preview")return refreshPreviewGrant(value);
 if(value.operation==="original_policy_preview")return policyPreviewGrant(value);
 if(value.operation==="original_policy_inspect")return inspectGrant(value);
 if(value.operation==="original_policy_restore")return restoreGrant(value);
 throw Error("Invalid control operation");
}
export function makeGrant(report,raw){
 const q=parseRequest(raw);
 if(q.operation!=="public_upload")throw Error("Explicit upload request required");
 const grant={kind:"upload",sha:q.source_sha,deployment:q.baseline_deployment,version:q.baseline_version,...(q.prior_version?{prior:{version:q.prior_version,source:q.prior_source,baseline_source:q.baseline_source}}:{})};
 requireUploadBaseline(report,grant);
 return grant;
}
const here=dirname(fileURLToPath(import.meta.url)),root=join(here,"../.."),top=join(root,"../..");
function git(args){
 const {CLOUDFLARE_API_TOKEN:a,CLOUDFLARE_ACCOUNT_ID:b,ZNECT_GITHUB_CI_READ_TOKEN:c,...env}=process.env;
 return execFileSync("git",args,{cwd:top,env,encoding:"utf8",timeout:30000}).trim();
}
function current(){
 const sha=git(["rev-parse","HEAD"]);
 if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REPOSITORY!==repo||process.env.GITHUB_REF!=="refs/heads/"+branch||process.env.GITHUB_EVENT_NAME!=="push"||process.env.GITHUB_SHA!==sha||git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])!==sha+"\trefs/heads/"+branch)throw Error("Stale or unauthorized request");
 return sha;
}
async function main(){
 const head=current();
 const request=parseRequest(JSON.parse(readFileSync(join(top,requestPath),"utf8")));
 if(["cron_http_audit","cron_live_trial","cron_trial_preflight","relay_eligibility","original_upload","original_preview","original_receipts","public_preview","public_storage","original_policy_upload","original_policy_refresh","original_policy_refresh_preview","original_policy_preview","original_policy_inspect","original_policy_restore"].includes(request.operation))throw Error("Use isolated original Worker controller");
 const credentials={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN};
 if(request.operation==="oauth_staging_preflight"){
  const observation=await inspectOAuthStaging(credentials);
  console.log(JSON.stringify({e6_oauth_staging_preflight:observation}));
  return;
 }
 if(request.operation==="oauth_staging_create"){
  if(process.env.GITHUB_RUN_ATTEMPT!=="1")throw Error("Staging retry denied");
  git(["merge-base","--is-ancestor",request.source_sha,head]);
  const permitted=new Set([requestPath,".github/workflows/znect-cloudflare-control.yml","plugins/znect-ci-bridge/deploy/public/github-control.mjs","plugins/znect-ci-bridge/deploy/public/oauth-staging-create.mjs","plugins/znect-ci-bridge/deploy/public/oauth-staging-preflight.mjs","plugins/znect-ci-bridge/test/cloudflare-control.node.mjs","plugins/znect-ci-bridge/documentation/MCP_REMOTE_ACCEPTANCE.md","plugins/znect-ci-bridge/documentation/EXPANSION_2_0.md","plugins/znect-ci-bridge/documentation/ASSISTANT_SESSION_HANDOFF.md"]);
  const changed=git(["diff","--name-only",request.source_sha,head]).split("\n");
  if(!changed.includes(requestPath)||changed.some(p=>!permitted.has(p)))throw Error("Staging source changed");
  const guard=()=>{if(current()!==head)throw Error("Staging request changed");};
  const get=githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||"");
  await createOAuthStaging({credentials,root,guard,verify:()=>verifyChecks(request.source_sha,get)});
  return;
 }
 const report=await inspectHosted(credentials);
 console.log(JSON.stringify({operation:request.operation,request_id:request.request_id,hosted:report}));
 if(report.status==="unavailable")throw Error("Cloudflare inspection unavailable: "+report.reason);
 if(request.operation==="inspect"||request.operation==="acceptance")return;
 if(process.env.GITHUB_RUN_ATTEMPT!=="1")throw Error("Upload retry denied; inspect before issuing a fresh grant");
 // A request-only commit may refer to a verified ancestor; no other source changes are allowed.
 git(["merge-base","--is-ancestor",request.source_sha,head]);
 if(git(["diff","--name-only",request.source_sha,head])!==requestPath)throw Error("Request must change only the control file after verified source");
 const get=githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||"");
 await verifyChecks(request.source_sha,get);
 const grant=makeGrant(report,request);
 const previous=await prepareUpload(credentials,grant);
 const config=join(here,".control-"+process.pid+".toml");
 try{
  writeFileSync(config,uploadConfig(readFileSync(join(here,"wrangler.toml"),"utf8")),{flag:"wx",mode:0o600});
  const cli=join(root,"node_modules/.bin/wrangler");
  const {ZNECT_GITHUB_CI_READ_TOKEN:omitted,...env}=process.env;
  const run=dry=>execFileSync(cli,uploadArgs(config,grant.sha,dry),{cwd:here,env,stdio:"inherit",timeout:600000});
  run(true);
  current();await verifyChecks(grant.sha,get);
  if(await prepareUpload(credentials,grant)!==previous)throw Error("Baseline changed");
  current();run(false);
  const uploaded=await confirmUpload(credentials,grant,previous);
  console.log(JSON.stringify({uploaded,previous_version:grant.version}));
  current();await verifyChecks(grant.sha,get);
  const confirmed=await confirmUpload(credentials,grant,previous);
  if(confirmed.uploaded_version_id!==uploaded.uploaded_version_id)throw Error("Uploaded version changed");
  current();
  // Upload and preview are deliberately separate grants. Never route traffic here.
  console.log(JSON.stringify({public_upload:{...confirmed,preview_verified:false,activated:false}}));
 }finally{rmSync(config,{force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("CONTROL FAILED: "+(e instanceof Error&&/^[a-zA-Z0-9 _:;-]{1,180}$/.test(e.message)?e.message:"operation failed; inspect before retry"));process.exitCode=1;});
