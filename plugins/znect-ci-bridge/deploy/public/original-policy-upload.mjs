// One narrowly scoped version-only policy change. No deploy or provider mutation.
// The private JSON is supplied by the existing protected GitHub environment.
// No raw policy, credential, CLI output or provider response is logged.
import {execFileSync} from "node:child_process";
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from "node:fs";
import {dirname,join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath,pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import {parseRelayPolicy} from "../../scripts/configured-relay.mjs";
import {cloud,deployment,fingerprint,requireBaseline,requireUnchangedResources} from "./legacy-update.mjs";
import {verifyChecks,githubReader} from "./build.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",requestPath=".github/znect-cloudflare-request.json";
export const archiveDigest="cb97cd5c26b73efd450197908699ad06051c00bd36da3374cd17b3df432f5019";
export const candidateDigest="eeaa89b87079678f9597110a320637a3e99717c7407e2aa480010371551f4abc";
export const grant=Object.freeze({operation:"original_policy_upload",request_id:"original-2-0-policy-upload-20261203",source_sha:"b6990ee0bca46826a2a1dc6eaa1d076055cb562e",baseline_deployment:"6ca95d01-134d-4cc7-ae93-c93453e33c60",baseline_version:"7002604c-3354-435b-b4a7-7700ef69b5c1",uploaded_version:"3bbd88c3-5a65-4339-a6f5-4810a6d6e1d4",policy_sha256:candidateDigest});
const oldSource="f4c5af29b3acff735896c6674560b8fecb4126d1",uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const need=(ok,code)=>{if(!ok)throw Error(code);};
const canonical=v=>Array.isArray(v)?"["+v.map(canonical).join(",")+"]":v!==null&&typeof v==="object"?"{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}":JSON.stringify(v);
const digest=v=>createHash("sha256").update(canonical(v)).digest("hex");
export function policyUploadGrant(value){
 need(value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===Object.keys(grant).length&&Object.keys(grant).every(k=>Object.hasOwn(value,k)&&value[k]===grant[k]),"policy_grant_denied");return value;
}
export const policyPreview=Object.freeze({"operation":"original_policy_preview","request_id":"original-2-0-policy-preview-20261203","source_sha":"b6990ee0bca46826a2a1dc6eaa1d076055cb562e","baseline_deployment":"6ca95d01-134d-4cc7-ae93-c93453e33c60","baseline_version":"7002604c-3354-435b-b4a7-7700ef69b5c1","uploaded_version":"3feb6a8f-5d74-4367-b288-700925c59b04","policy_sha256":"eeaa89b87079678f9597110a320637a3e99717c7407e2aa480010371551f4abc"});
export function policyPreviewGrant(value){
 need(value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===Object.keys(policyPreview).length&&Object.keys(policyPreview).every(k=>Object.hasOwn(value,k)&&value[k]===policyPreview[k]),"policy_preview_grant_denied");return value;
}
export function validatePolicy(raw,{candidate=candidateDigest,archive=archiveDigest}={}){
 need(typeof raw==="string"&&Buffer.byteLength(raw)>0&&Buffer.byteLength(raw)<=65536,"policy_payload_missing_or_oversize");
 let policy;try{policy=parseRelayPolicy(raw);}catch{throw Error("policy_payload_invalid");}
 need(digest(policy)===candidate,"policy_candidate_digest_mismatch");
 need(policy.routes.length===5&&policy.routes.every(r=>r.product&&!r.api_bindings&&!r.recipe_bindings&&!(r.branches||[]).includes("main")&&!r.branch_prefixes.some(p=>"main".startsWith(p))),"policy_scope_mismatch");
 const old=JSON.parse(JSON.stringify(policy));for(const r of old.routes)delete r.product;
 need(digest(old)===archive,"policy_archive_digest_mismatch");
 return canonical(policy);
}

export const refreshDigest="d17b3bbcf86cfbc22ae11d996f0d0c73ef42bd49504705e2d81d1033abbc682a";
export const refreshGrant=Object.freeze({operation:"original_policy_refresh",request_id:"original-2-0-policy-refresh-20261203",source_sha:grant.source_sha,baseline_deployment:"68e34662-691a-404d-9ef2-d0d1b71015d9",baseline_version:grant.baseline_version,uploaded_version:"3feb6a8f-5d74-4367-b288-700925c59b04",policy_sha256:refreshDigest});
export function policyRefreshGrant(value){
 need(value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===Object.keys(refreshGrant).length&&Object.keys(refreshGrant).every(k=>Object.hasOwn(value,k)&&value[k]===refreshGrant[k]),"policy_refresh_grant_denied");return value;
}
// The existing approved five-route policy is the only input. No arbitrary route or
// private file transfer, no new secret. Pin the resulting canonical policy independently.
export function deriveAcceptancePolicy(raw){
 const policy=JSON.parse(validatePolicy(raw));
 const bridge=policy.routes.find(r=>r.id==="ci-bridge-worker");
 need(bridge?.product?.id==="znect-ci-bridge"&&bridge.product.repository===repo&&bridge.product.source_ref===branch&&bridge.product.source_path==="plugins/znect-ci-bridge","policy_bridge_identity_mismatch");
 const target="cibridge-isolated-acceptance";
 const next={...policy,routes:[...policy.routes,{id:"central-main",project_id:bridge.project_id,connection_id:bridge.connection_id,recipe_repository:bridge.recipe_repository,targets:[target],branch_prefixes:[],branches:["main"],mode:"observed",recipe_bindings:[{recipe_sha:"45d1481e12eae44833cf749a39a0b5438a10d6a9",source_sha:"91e3df0d362b1db2961da82ac793aedcee384c48",target,product:bridge.product}]}]};
 let parsed;try{parsed=parseRelayPolicy(canonical(next));}catch{throw Error("policy_refresh_invalid");}
 need(digest(parsed)===refreshDigest,"policy_refresh_digest_mismatch");return canonical(parsed);
}
export const refreshPreview=Object.freeze({operation:"original_policy_refresh_preview",request_id:"original-2-0-policy-refresh-preview-20261203",source_sha:refreshGrant.source_sha,baseline_deployment:refreshGrant.baseline_deployment,baseline_version:refreshGrant.baseline_version,uploaded_version:"9670efde-ecad-452f-8b06-6023130a9201",policy_sha256:refreshDigest});
export function refreshPreviewGrant(value){
 need(value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===Object.keys(refreshPreview).length&&Object.keys(refreshPreview).every(k=>Object.hasOwn(value,k)&&value[k]===refreshPreview[k]),"policy_refresh_preview_grant_denied");return value;
}
function requireSelected(selected){need(selected===grant||selected===refreshGrant,"policy_grant_denied");}
export function policyArgs(config,selected=grant){
 requireSelected(selected);
 return ["versions","secret","put","ZNECT_RELAY_POLICY","--name","znect-ci-bridge","--config",config,"--tag",selected.source_sha,"--message",selected.request_id];
}
async function inspect(get,latestId,expectedMessage,selected=grant){
 requireSelected(selected);
 const baseline={deployment:selected.baseline_deployment,version:selected.baseline_version};
 requireBaseline(deployment(await get("/deployments?per_page=1")),baseline);
 const [latest,s,h,old,next]=await Promise.all([get("/versions?per_page=1"),get("/schedules"),get("/subdomain"),get("/versions/"+selected.baseline_version),get("/versions/"+latestId)]);
 need(latest.items?.[0]?.id===latestId,"latest_version_changed");
 need(s.schedules?.length===1&&s.schedules[0].cron==="* * * * *"&&h.enabled===true&&h.previews_enabled===true,"routing_changed");
 need(old.id===selected.baseline_version&&next.id===latestId&&old.annotations?.["workers/tag"]===oldSource&&next.annotations?.["workers/tag"]===selected.source_sha,"source_tag_mismatch");
 if(expectedMessage)need(next.annotations?.["workers/message"]===expectedMessage,"policy_version_message_mismatch");
 const fp=fingerprint(old);requireUnchangedResources(next,fp);
 requireBaseline(deployment(await get("/deployments?per_page=1")),baseline);
 need((await get("/versions?per_page=1")).items?.[0]?.id===latestId,"latest_version_changed");
 const etag=next.resources?.script?.etag;
 need(typeof etag==="string"&&/^[a-f0-9]{64}$/i.test(etag),"script_content_identity_unavailable");
 if(selected===refreshGrant){
  // The previously previewed policy clone and the original reviewed runtime
  // must have identical code and resource fingerprints, including after upload.
  const [prior,base]=await Promise.all([get("/versions/"+refreshGrant.uploaded_version),get("/versions/"+grant.uploaded_version)]);
  need(prior.id===refreshGrant.uploaded_version&&base.id===grant.uploaded_version&&prior.annotations?.["workers/tag"]===grant.source_sha&&base.annotations?.["workers/tag"]===grant.source_sha&&prior.annotations?.["workers/message"]===grant.request_id,"policy_refresh_lineage_mismatch");
  requireUnchangedResources(prior,fp);requireUnchangedResources(base,fp);
  need(prior.resources?.script?.etag===etag&&base.resources?.script?.etag===etag,"policy_refresh_code_changed");
 }
 return fp+":"+etag.toLowerCase();
}
export async function uploadPolicyVersion(raw,policyRaw,{get,current,verify,prepare,write}){
 policyUploadGrant(raw);
 const policy=validatePolicy(policyRaw);
 return executePolicyClone(policy,{get,current,verify,prepare,write});
}
// This internal operation has no independent CLI entrypoint; only the validated
// wrapper above can reach it from the protected job. Exported for isolated tests.
export async function executePolicyClone(policy,{get,current,verify,prepare,write},selected=grant){
 requireSelected(selected);
 current();await verify();const fp=await inspect(get,selected.uploaded_version,undefined,selected);
 await prepare();current();await verify();
 need(await inspect(get,selected.uploaded_version,undefined,selected)===fp,"resource_metadata_changed");
 current();
 // Exactly one call. CLI transport/response errors have unknown outcome; never retry.
 const receiptId=await write(policy);
 const id=(await get("/versions?per_page=1")).items?.[0]?.id;
 need(uuid.test(id||"")&&id===receiptId&&id!==selected.uploaded_version&&id!==selected.baseline_version,"new_policy_version_missing_or_unconfirmed");
 need(await inspect(get,id,selected.request_id,selected)===fp,"resource_metadata_changed");
 current();
 return {source_sha:selected.source_sha,base_version:selected.uploaded_version,uploaded_version_id:id,previous_version:selected.baseline_version,deployment_id:selected.baseline_deployment,policy_input_sha256:selected.policy_sha256,binding_metadata_preserved:true,script_content_hash_preserved:true,policy_runtime_verified:false,secret_values_verified:false,activated:false};
}
const root=join(dirname(fileURLToPath(import.meta.url)),"../.."),top=join(root,"../..");
function git(args){return execFileSync("git",args,{cwd:top,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();}
function current(){
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_SHA===head&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"request_stale");
 need(git(["status","--porcelain","--untracked-files=no"])==="","tracked_source_changed");return head;
}
const oldChecks=["TypeScript, tests, audit and Worker dry-run","Independent standard package","Independent mcp package","Unified verified source candidate (not release)"];
const history=[
 {id:47078888418,sha:grant.source_sha,branch:"ci-bridge-dev",path:".github/workflows/znect-ci-bridge.yml",jobs:oldChecks},
 {id:47080612589,sha:"d38134fe9d3f1d16e7ac240b72bfc4b8bce619cb",branch:"ci-bridge-dev",path:".github/workflows/znect-cloudflare-control.yml",jobs:null},
 {id:47093942085,sha:"01c8ac34d9b175b29dc16e16ba663c08d066b170",branch, path:".github/workflows/znect-cloudflare-control.yml",jobs:null}
];
const policyReceipt={id:47097410923,sha:"d8738f97f23351bba90177d9e670b552ab81941b",branch,path:".github/workflows/znect-cloudflare-control.yml",jobs:null};
const refreshReceipts=[
 {id:47099648304,sha:"d696fefea6bb4224e9c2fefabc3f54ddda12fdb5",branch,path:".github/workflows/znect-cloudflare-control.yml",jobs:null},
 {id:47111069124,sha:"86ee8458a0fc9e67beef4201ddbce5e6fbfdb8cd",branch,path:".github/workflows/znect-cloudflare-control.yml",jobs:null}
];
const refreshUploadReceipt={id:47183579138,sha:"5af06d07b3c0a6192346946184aff90a459ca870",branch,path:".github/workflows/znect-cloudflare-control.yml",jobs:null};
export async function verifyHistory(get,includePolicy=false,includeRefresh=false,includeRefreshUpload=false){
 for(const pin of includeRefreshUpload?[...history,policyReceipt,...refreshReceipts,refreshUploadReceipt]:includeRefresh?[...history,policyReceipt,...refreshReceipts]:includePolicy?[...history,policyReceipt]:history){
  const r=await get("runs/"+pin.id);
  need(r.id===pin.id&&r.head_sha===pin.sha&&r.head_branch===pin.branch&&r.event==="push"&&r.head_repository?.full_name===repo&&r.path===pin.path&&r.status==="completed"&&r.conclusion==="success","historical_ci_identity_mismatch");
  const jobs=await get("runs/"+pin.id+"/jobs?filter=latest&per_page=100");
  need(Array.isArray(jobs.jobs)&&jobs.jobs.length===(pin.jobs?.length??1)&&jobs.jobs.every(j=>j.status==="completed"&&j.conclusion==="success")&&(!pin.jobs||pin.jobs.every(name=>jobs.jobs.filter(j=>j.name===name).length===1)),"historical_ci_jobs_invalid");
 }
}
export function historyReader(token){
 need(typeof token==="string"&&token.length>0&&!/[\r\n]/.test(token),"ci_read_token_missing");
 return async path=>{
  need([...history,policyReceipt,...refreshReceipts,refreshUploadReceipt].some(p=>path==="runs/"+p.id||path==="runs/"+p.id+"/jobs?filter=latest&per_page=100"),"history_path_denied");
  const r=await fetch("https://api.github.com/repos/"+repo+"/actions/"+path,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","User-Agent":"Znect-Policy-Controller"},redirect:"error",signal:AbortSignal.timeout(20000)});
  need(r.ok,"history_read_failed");return r.json();
 };
}
export function parseVersionReceipt(output){
 const rows=typeof output==="string"?[...output.matchAll(/Success! Created version ([a-f0-9-]{36}) with secret ZNECT_RELAY_POLICY\./gi)]:[];
 need(rows.length===1&&uuid.test(rows[0][1]),"version_receipt_unconfirmed");return rows[0][1].toLowerCase();
}
function cli(selected=grant){
 requireSelected(selected);
 const home=mkdtempSync(join(tmpdir(),"znect-policy-")),config=join(home,"wrangler.toml"),bin=join(root,"node_modules/.bin/wrangler");
 writeFileSync(config,'name = "znect-ci-bridge"\n',{flag:"wx",mode:0o600});
 const env={PATH:process.env.PATH,HOME:home,CI:"true",WRANGLER_SEND_METRICS:"false",WRANGLER_LOG_PATH:join(home,"wrangler.log"),LANG:"C.UTF-8"};
 const run=(args,options={})=>execFileSync(bin,args,{cwd:home,env,stdio:["pipe","pipe","pipe"],encoding:"utf8",timeout:60000,maxBuffer:1000000,...options});
 return {prepare:()=>{try{need(run(["--version"]).trim()==="4.160.0","wrangler_version_mismatch");const h=run(["versions","secret","put","--help"]);need(h.includes("--tag")&&h.includes("--message")&&h.includes("--name"),"version_secret_command_unavailable");}catch{throw Error("wrangler_preflight_failed");}},write:policy=>{try{return parseVersionReceipt(run(policyArgs(config,selected),{input:policy,env:{...env,CLOUDFLARE_ACCOUNT_ID:process.env.CLOUDFLARE_ACCOUNT_ID,CLOUDFLARE_API_TOKEN:process.env.CLOUDFLARE_API_TOKEN},timeout:120000}));}catch{throw Error("policy_upload_outcome_unknown_inspect_before_retry");}},cleanup:()=>rmSync(home,{recursive:true,force:true})};
}
async function main(){
 const head=current(),parent=git(["rev-parse","HEAD^"]),raw=JSON.parse(readFileSync(join(top,requestPath),"utf8"));
 const refresh=raw.operation==="original_policy_refresh",selected=refresh?refreshGrant:grant,q=refresh?policyRefreshGrant(raw):policyUploadGrant(raw);
 need(git(["diff","--name-only",parent,head])===requestPath,"request_only_diff_required");
 git(["merge-base","--is-ancestor",grant.source_sha,parent]);
 // Input validation precedes any provider operation. The original source itself
 // was already uploaded/previewed; this operation must not rebuild it.
 const policy=refresh?deriveAcceptancePolicy(process.env.ZNECT_CIBRIDGE_POLICY_CANDIDATE):validatePolicy(process.env.ZNECT_CIBRIDGE_POLICY_CANDIDATE);
 const token=process.env.ZNECT_GITHUB_CI_READ_TOKEN,reader=githubReader(token),historical=historyReader(token);
 const cf=cloud({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN});
 const tool=cli(selected);
 try{
  const deps={get:path=>cf(path),current,verify:async()=>{await verifyChecks(parent,reader);await verifyHistory(historical,refresh,refresh);},prepare:tool.prepare,write:tool.write};
  const result=refresh?await executePolicyClone(policy,deps,selected):await uploadPolicyVersion(q,process.env.ZNECT_CIBRIDGE_POLICY_CANDIDATE,deps);
  console.log(JSON.stringify(refresh?{original_policy_refresh:result}:{original_policy_upload:result}));
 }finally{tool.cleanup();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("POLICY UPLOAD FAILED: "+(e instanceof Error&&/^[a-z0-9_]{1,120}$/.test(e.message)?e.message:"operation_failed_inspect_before_retry"));process.exitCode=1;});
