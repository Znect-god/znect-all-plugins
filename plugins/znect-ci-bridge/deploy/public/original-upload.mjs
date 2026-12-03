// One scoped, non-activating version upload for the existing original Worker.
// No deployments POST, secret retrieval, policy mutation, or automatic retry.
import {execFileSync} from "node:child_process";
import {readFileSync,writeFileSync,rmSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {config,cloud,deployment,fingerprint,requireBaseline,requireUnchangedResources} from "./legacy-update.mjs";
import {verifyChecks,githubReader} from "./build.mjs";
import {parseRequest} from "./github-control.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-dev",requestPath=".github/znect-cloudflare-request.json";
export const originalBaseline=Object.freeze({deployment:"8740a8e8-1f2a-4c1d-9df0-ae7343e8179e",version:"7002604c-3354-435b-b4a7-7700ef69b5c1"});
export const previousCandidate=Object.freeze({version:"d432a201-867b-4742-9531-fa6810d9b6e3",source:"b8e21a242ee0159f3fd9702b6fc98f4a752d201b"});
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,sha=/^[a-f0-9]{40}$/;
const need=(ok,code)=>{if(!ok)throw Error(code);};
export function originalGrant(raw){
 const q=parseRequest(raw);
 need(q.operation==="original_upload"&&q.baseline_deployment===originalBaseline.deployment&&q.baseline_version===originalBaseline.version&&sha.test(q.source_sha),"original_grant_mismatch");
 return q;
}
export function originalUploadArgs(path,source,dry){
 need(sha.test(source),"source_invalid");
 return ["versions","upload","--config",path,"--keep-vars","--strict","--tag",source,...(dry?["--dry-run"]:[])];
}
async function routing(get){
 const [s,h]=await Promise.all([get("/schedules"),get("/subdomain")]);
 need(s.schedules?.length===1&&s.schedules[0].cron==="* * * * *"&&h.enabled===true&&h.previews_enabled===true,"routing_or_cron_changed");
}
const latest=async get=>{const id=(await get("/versions?per_page=1")).items?.[0]?.id;need(uuid.test(id||""),"latest_version_invalid");return id;};
const active=async get=>deployment(await get("/deployments?per_page=1"));
export async function inspectOriginalUploadBaseline(get){
 requireBaseline(await active(get),originalBaseline);
 need(await latest(get)===previousCandidate.version,"pending_upload");
 await routing(get);
 const v=await get("/versions/"+originalBaseline.version);
 need(v.id===originalBaseline.version,"version_mismatch");
 need(Object.entries(v.annotations||{}).some(([k,x])=>k==="workers/tag"&&x==="f4c5af29b3acff735896c6674560b8fecb4126d1"),"baseline_tag_mismatch");
 const fp=fingerprint(v);
 const prior=await get("/versions/"+previousCandidate.version);
 need(prior.id===previousCandidate.version&&prior.annotations?.["workers/tag"]===previousCandidate.source,"previous_candidate_mismatch");
 requireUnchangedResources(prior,fp);
 requireBaseline(await active(get),originalBaseline);
 need(await latest(get)===previousCandidate.version,"pending_upload");
 return fp;
}
export async function uploadOriginalVersion(raw,{get,verify,current,run}){
 const q=originalGrant(raw);
 current();await verify(q.source_sha);
 const fp=await inspectOriginalUploadBaseline(get);
 await run(q.source_sha,true);
 current();await verify(q.source_sha);
 need(await inspectOriginalUploadBaseline(get)===fp,"baseline_resources_changed");
 current();
 // A failed call may still have uploaded a version. Never retry automatically.
 await run(q.source_sha,false);
 const id=await latest(get);
 need(id!==originalBaseline.version&&id!==previousCandidate.version,"new_version_missing");
 const v=await get("/versions/"+id);
 need(v.id===id&&Object.entries(v.annotations||{}).some(([k,x])=>k==="workers/tag"&&x===q.source_sha),"uploaded_source_unconfirmed");
 requireUnchangedResources(v,fp);await routing(get);
 requireBaseline(await active(get),originalBaseline);
 need(await latest(get)===id,"upload_changed");
 current();
 return {uploaded_version_id:id,previous_version:originalBaseline.version,deployment_id:originalBaseline.deployment,source_sha:q.source_sha,binding_metadata_preserved:true,secret_values_verified:false,activated:false,preview_verified:false};
}
const root=join(dirname(fileURLToPath(import.meta.url)),"../.."),top=join(root,"../..");
function git(args){
 const env={PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"};
 return execFileSync("git",args,{cwd:top,env,encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();
}
function current(){
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_SHA===head&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"request_stale");
 need(git(["status","--porcelain","--untracked-files=no"])==="","tracked_source_changed");
 return head;
}
function cli(source,dry,credentials={}){
 const path=join(root,".original-upload-"+process.pid+".toml");
 writeFileSync(path,config(),{flag:"wx",mode:0o600});
 try{
  const env={PATH:process.env.PATH,HOME:process.env.HOME,CI:"true",WRANGLER_SEND_METRICS:"false",LANG:"C.UTF-8",...(!dry?{CLOUDFLARE_ACCOUNT_ID:credentials.account,CLOUDFLARE_API_TOKEN:credentials.token}:{})};
  // Never emit raw CLI stderr/stdout, which may contain sensitive metadata.
  try{execFileSync(join(root,"node_modules/.bin/wrangler"),originalUploadArgs(path,source,dry),{cwd:root,env,stdio:["ignore","pipe","pipe"],timeout:600000,maxBuffer:4_000_000});}
  catch{throw Error(dry?"dry_run_failed":"upload_outcome_unknown_inspect_before_retry");}
 }finally{rmSync(path,{force:true});}
}
async function main(){
 if(process.argv.length===3&&process.argv[2]==="--dry-run-only"){const source=git(["rev-parse","HEAD"]);cli(source,true);console.log(JSON.stringify({original_upload_dry_run:true,activated:false}));return;}
 need(process.argv.length===2,"invalid_arguments");
 const head=current(),q=originalGrant(JSON.parse(readFileSync(join(top,requestPath),"utf8")));
 git(["merge-base","--is-ancestor",q.source_sha,head]);
 need(git(["diff","--name-only",q.source_sha,head])===requestPath,"request_only_diff_required");
 const credentials={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN};
 const reader=githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||"");
 // The legacy helper exposes POST for historical rollback; here wrap it as GET only.
 const read=cloud(credentials);
 const result=await uploadOriginalVersion(q,{get:path=>read(path),verify:source=>verifyChecks(source,reader),current,run:(source,dry)=>cli(source,dry,credentials)});
 console.log(JSON.stringify({original_upload:result}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("ORIGINAL UPLOAD FAILED: "+(e instanceof Error&&/^[a-z0-9_]{1,120}$/.test(e.message)?e.message:"operation_failed_inspect_before_retry"));process.exitCode=1;});
