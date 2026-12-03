// Narrow recovery for an already inspected 100% old / 0% candidate deployment.
// No promotion, upload, secret write, arbitrary version, or general force mode.
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {cloud,client} from "./legacy-update.mjs";
import {inspectOriginalPolicyState,request as inspectRequest,stage} from "./original-policy-inspect.mjs";
import {policyPreview} from "./original-policy-upload.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",origin="https://znect-ci-bridge.znect699.workers.dev";
export const request=Object.freeze({operation:"original_policy_restore",request_id:"original-2-0-policy-restore-20261203",stage_deployment:stage,baseline_version:policyPreview.baseline_version,uploaded_version:policyPreview.uploaded_version});
const need=(ok,code)=>{if(!ok)throw Error(code);};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function restoreGrant(raw){
 need(raw&&typeof raw==="object"&&!Array.isArray(raw)&&Object.keys(raw).length===Object.keys(request).length&&Object.keys(request).every(k=>Object.hasOwn(raw,k)&&raw[k]===request[k]),"restore_grant_denied");return raw;
}
export function expectedSecretRejection(status,body){
 // Wrangler 4.160.0 explicitly handles 10220 and this provider message suffix.
 // Require exactly the single known changed binding, never another credential.
 return status===400&&body?.success===false&&Array.isArray(body.errors)&&body.errors.length===1&&body.errors[0]?.code===10220&&typeof body.errors[0].message==="string"&&body.errors[0].message.length<=2048&&/(?:^|\s)The following secrets have changed:\s*ZNECT_RELAY_POLICY\.?\s*$/.test(body.errors[0].message);
}
export function createRestoreClient(credentials,fetcher=fetch){
 need(/^[a-f0-9]{32}$/i.test(credentials.account||"")&&typeof credentials.token==="string"&&credentials.token.trim(),"cloud_credentials_missing");
 const endpoint="https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers/scripts/znect-ci-bridge/deployments";
 return async(force=false)=>{
  need(typeof force==="boolean","restore_mode_invalid");
  let r;
  try{r=await fetcher(endpoint+(force?"?force=true":""),{method:"POST",headers:{Authorization:"Bearer "+credentials.token,Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify({strategy:"percentage",versions:[{version_id:request.baseline_version,percentage:100}]}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});}
  catch{throw Error("restore_outcome_unknown");}
  let data;
  try{const chunks=[];let n=0;for await(const chunk of r.body){n+=chunk.length;need(n<=65536,"restore_response_oversize");chunks.push(chunk);}data=JSON.parse(Buffer.concat(chunks).toString("utf8"));}
  catch{throw Error("restore_response_unknown");}
  if(r.ok&&data?.success===true&&uuid.test(data.result?.id||""))return {id:data.result.id,expected_secret_change:false};
  const known=expectedSecretRejection(r.status,data);
  if(!force&&known)return {id:null,expected_secret_change:true};
  // Only numeric HTTP status is reported. Never print raw error body or secret names.
  throw Error("restore_http_"+r.status);
 };
}
export async function recoverOriginal(raw,{inspect,current,probe,post,pause=async()=>{}}){
 restoreGrant(raw);
 const metadata=s=>s.latest_is_reviewed_clone===true&&s.bindings_and_code_match===true&&s.routing_preserved===true&&s.old_percentage===100&&s.candidate_percentage===0&&s.unknown_version_count===0;
 const owned=s=>metadata(s)&&s.state==="owned_zero_stage"&&s.deployment_id===stage;
 current();const first=await inspect();need(metadata(first),"recovery_metadata_changed");
 const before=await probe();
 if(first.state==="old_only"){
  current();const second=await inspect();need(metadata(second)&&second.state==="old_only"&&second.deployment_id===first.deployment_id,"recovery_lease_changed");
  return {restored_verified:true,restored_deployment:second.deployment_id,already_restored:true,force_used:false,activated:false,old_web_mcp_verified:true};
 }
 need(owned(first),"recovery_lease_changed");
 current();need(owned(await inspect()),"recovery_lease_changed");
 let r=await post(false),forced=false;
 if(r.expected_secret_change===true){
  need(r.id===null,"restore_receipt_invalid");
  // An explicit provider rejection is not an ambiguous transport failure.
  // Reconcile the exact owned deployment again before the only permitted override.
  current();need(owned(await inspect()),"recovery_lease_changed");
  r=await post(true);forced=true;
 }
 need(uuid.test(r?.id||"")&&r.expected_secret_change===false,"restore_receipt_invalid");
 const final=await inspect();
 need(metadata(final)&&final.state==="old_only"&&final.deployment_id===r.id,"restore_not_confirmed");
 await pause();const after=await probe();need(JSON.stringify(before)===JSON.stringify(after),"restored_auth_scope_changed");
 const last=await inspect();need(metadata(last)&&last.state==="old_only"&&last.deployment_id===r.id,"restore_not_confirmed");
 return {restored_verified:true,restored_deployment:r.id,already_restored:false,force_used:forced,expected_policy_change_only:forced,activated:false,old_web_mcp_verified:true};
}
async function main(){
 const top=join(dirname(fileURLToPath(import.meta.url)),"../../../..");
 const git=args=>execFileSync("git",args,{cwd:top,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();
 const current=()=>{
  const head=git(["rev-parse","HEAD"]);
  need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_SHA===head&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"request_stale");
  need(git(["status","--porcelain","--untracked-files=no"])==="","tracked_source_changed");
 };
 current();const raw=restoreGrant(JSON.parse(readFileSync(join(top,".github/znect-cloudflare-request.json"),"utf8")));
 const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{64}$/.test(web||"")&&/^[a-f0-9]{64}$/.test(mcp||"")&&web!==mcp,"acceptance_keys_missing");
 const credentials={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},get=cloud(credentials);
 const probe=async()=>{
  const c=client(origin,web,mcp),h=await c.call("/health",null);
  need(h.service==="znect-ci-bridge"&&h.status==="ok","old_health_failed");
  await c.call("/internal/relay-policy-status",web,undefined,[404]);
  const w=c.select(await c.call("/api/v1/projects",web)),m=c.select(await c.rpc("list_projects",{}));
  need(w.project_id===m.project_id&&w.connection_id===m.connection_id,"old_auth_scope_mismatch");return w;
 };
 const result=await recoverOriginal(raw,{inspect:()=>inspectOriginalPolicyState(inspectRequest,path=>get(path)),current,probe,post:createRestoreClient(credentials),pause:()=>new Promise(r=>setTimeout(r,7000))});
 console.log(JSON.stringify({original_policy_restore:result}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("POLICY RESTORE FAILED: "+(e instanceof Error&&/^[a-z0-9_]{1,120}$/.test(e.message)?e.message:"operation_failed_inspect_before_retry"));process.exitCode=1;});
