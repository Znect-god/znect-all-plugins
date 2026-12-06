// Activate ONLY the previously verified inactive E6 staging version; rollback on failed health.
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {resolve,dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {P2_REFRESH,DEADLINE_REFRESH,P2_REVIEWED_DELTA,fingerprint} from "./staging-update.mjs";
import {stagingOrigin} from "./oauth-staging-create.mjs";
const {baseline,source,baselineSource:stagingSource,grant:uploadGrant}=P2_REFRESH;
import {stagingWorker} from "./oauth-staging-preflight.mjs";
import {verifyChecks,githubReader} from "./build.mjs";
export const next="da7c1f8c-28af-423d-b57f-17f361eab011";
export const grant={operation:"staging_activate",request_id:"p2-shared-repair-staging-activate-20261206-01",source_sha:source,version_id:next};
const LEGACY_ACTIVATION=Object.freeze({refresh:P2_REFRESH,next,grant});
export const DEADLINE_ACTIVATION=Object.freeze({
 refresh:DEADLINE_REFRESH,
 next:"13921e5f-e599-4653-9515-2fb10afef702",
 grant:Object.freeze({operation:"staging_activate",request_id:"p2-buffered-deadline-staging-activate-20261207-01",source_sha:DEADLINE_REFRESH.source,version_id:"13921e5f-e599-4653-9515-2fb10afef702"})
});
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const need=(x,c)=>{if(!x)throw Error(c);};
export function parseGrant(q,profile=LEGACY_ACTIVATION){const {grant}=profile;need(q&&Object.keys(q).sort().join(",")==="operation,request_id,source_sha,version_id"&&Object.keys(grant).every(k=>q[k]===grant[k]),"grant_denied");return q;}
export function cloud(credentials,fetcher=fetch,profile=LEGACY_ACTIVATION){
 const {next,refresh:{baseline}}=profile;
 need(/^[a-f0-9]{32}$/i.test(credentials.account||"")&&typeof credentials.token==="string"&&credentials.token.length>0,"credentials_missing");
 const prefix="https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers/scripts/"+stagingWorker;
 return async(path,body)=>{
  need(/^\/(?:deployments(?:\?per_page=1)?|versions(?:\?per_page=1|\/[a-f0-9-]{36})|subdomain|schedules)$/.test(path)&&(!body||path==="/deployments"),"path_denied");
  if(path.startsWith("/versions/")&&!path.includes("?"))need([baseline.version,next].some(id=>path==="/versions/"+id),"path_denied");
  if(body)need(Object.keys(body).sort().join(",")==="strategy,versions"&&body.strategy==="percentage"&&body.versions?.length===1&&Object.keys(body.versions[0]).sort().join(",")==="percentage,version_id"&&body.versions[0].percentage===100&&[next,baseline.version].includes(body.versions[0].version_id),"allocation_denied");
  let r;try{r=await fetcher(prefix+path,{method:body?"POST":"GET",headers:{authorization:"Bearer "+credentials.token,accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(60000)});}catch{throw Error("cloud_outcome_unknown");}
  let d;try{d=await r.json();}catch{d=null;}
  need(r.ok&&d?.success===true&&d.result&&typeof d.result==="object","cloud_http_"+r.status);return d.result;
 };
}
async function allocation(get,id,version){
 const d=(await get("/deployments?per_page=1")).deployments?.[0];
 need(uuid.test(d?.id||"")&&d.id===id&&d.versions?.length===1&&d.versions[0].version_id===version&&d.versions[0].percentage===100,"allocation_changed");
}
async function resources(get,profile){
 const {next,refresh:{baseline,source,baselineSource:stagingSource,grant:uploadGrant,baselineMessage}}=profile;
 const [old,v,l,h,c]=await Promise.all([get("/versions/"+baseline.version),get("/versions/"+next),get("/versions?per_page=1"),get("/subdomain"),get("/schedules")]);
 need(old.id===baseline.version&&old.annotations?.["workers/message"]===baselineMessage&&v.id===next&&v.annotations?.["workers/message"]===uploadGrant.request_id&&l.items?.[0]?.id===next,"version_changed");
 need(h.enabled===true&&h.previews_enabled===false&&Array.isArray(c.schedules)&&c.schedules.length===0,"routing_changed");
 const fp=fingerprint(old,stagingSource);need(fingerprint(v,source)===fp,"resource_drift");return fp;
}
const body=id=>({strategy:"percentage",versions:[{version_id:id,percentage:100}]});
export async function activate({get,verify,guard,probe,profile=LEGACY_ACTIVATION}){
 const {next,refresh:{baseline,source,baselineSource:stagingSource}}=profile;
 guard();await verify();await allocation(get,baseline.deployment,baseline.version);const fp=await resources(get,profile);await probe(stagingSource);
 guard();await verify();need(await resources(get,profile)===fp,"resource_drift");await allocation(get,baseline.deployment,baseline.version);guard();
 let deployed=null;
 try{
  const d=await get("/deployments",body(next));need(uuid.test(d.id||"")&&d.id!==baseline.deployment,"deployment_identity");deployed=d.id;
  await allocation(get,deployed,next);await probe(source);need(await resources(get,profile)===fp,"resource_drift");await allocation(get,deployed,next);
  return {source_sha:source,version_id:next,deployment_id:deployed,resources_verified:true,health_verified:true,activated:true,production_changed:false,rollback_available:true};
 }catch(e){
  if(!deployed)throw Error("activation_outcome_reconcile");
  try{
   // Restore only if our exact deployment is still active; never overwrite another operator.
   await allocation(get,deployed,next);guard();
   const d=await get("/deployments",body(baseline.version));need(uuid.test(d.id||""),"rollback_identity");
   await allocation(get,d.id,baseline.version);await probe(stagingSource);need(await resources(get,profile)===fp,"resource_drift");
   console.log(JSON.stringify({e6_staging_rollback:{confirmed:true,deployment_id:d.id,version_id:baseline.version}}));
  }catch{throw Error("rollback_unconfirmed_reconcile");}
  throw Error("activation_failed_rollback_confirmed");
 }
}
const root=resolve(dirname(fileURLToPath(import.meta.url)),"../.."),top=resolve(root,"../..");
function git(args){return execFileSync("git",args,{cwd:top,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();}
export const ACTIVATION_PINS=Object.freeze({...P2_REVIEWED_DELTA,
 "plugins/znect-ci-bridge/deploy/public/staging-update.mjs":"94f4ca1ce99ef28287289627fd72e14538e49880",
 "plugins/znect-ci-bridge/test/staging-update.node.mjs":"b1fbfe3f0409462be01c1608a67ca6971d006cbf"
});
export function verifyActivationDelta(paths,blob){
 const allowed=new Set([...Object.keys(ACTIVATION_PINS),".github/znect-cloudflare-request.json","plugins/znect-ci-bridge/deploy/public/staging-activate.mjs","plugins/znect-ci-bridge/test/staging-activate.node.mjs"]);
 need(Array.isArray(paths)&&paths.length===allowed.size&&new Set(paths).size===paths.length&&paths.every(p=>allowed.has(p)),"source_changed");
 for(const [p,expected] of Object.entries(ACTIVATION_PINS))need(blob(p)===expected,"reviewed_delta_changed");
}

export const DEADLINE_ACTIVATION_PINS=Object.freeze({
 "plugins/znect-ci-bridge/deploy/public/staging-update.mjs":"91a33ccb8fdbd9138df2c63736e3c9a457f14e3d",
 "plugins/znect-ci-bridge/test/staging-update.node.mjs":"356d4db4686717e2955172053b26c1aaec4f16ec"
});
export function verifyDeadlineActivationDelta(paths,blob){
 const allowed=new Set([...Object.keys(DEADLINE_ACTIVATION_PINS),".github/znect-cloudflare-request.json","plugins/znect-ci-bridge/deploy/public/staging-activate.mjs","plugins/znect-ci-bridge/test/staging-activate.node.mjs"]);
 need(Array.isArray(paths)&&paths.length===allowed.size&&new Set(paths).size===paths.length&&paths.every(p=>allowed.has(p)),"source_changed");
 for(const [p,expected] of Object.entries(DEADLINE_ACTIVATION_PINS))need(blob(p)===expected,"reviewed_delta_changed");
}
function guard(){
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head&&git(["ls-remote","https://github.com/Znect-god/znect-all-plugins.git","refs/heads/ci-bridge-2.0"])===head+"\trefs/heads/ci-bridge-2.0","stale_request");
 parseGrant(JSON.parse(readFileSync(join(top,".github/znect-cloudflare-request.json"),"utf8")),DEADLINE_ACTIVATION);
 git(["merge-base","--is-ancestor",DEADLINE_REFRESH.source,head]);
 need(git(["diff","--name-only",head+"^",head])===".github/znect-cloudflare-request.json","request_only_required");
 verifyDeadlineActivationDelta(git(["diff","--name-only",DEADLINE_REFRESH.source,head]).split("\n"),p=>git(["rev-parse",head+":"+p]));
 need(git(["status","--porcelain","--untracked-files=no"])==="","tracked_source_changed");
}
async function probe(sha){
 for(let attempt=0;attempt<5;attempt++){
  try{
   const h=await fetch(stagingOrigin+"/health",{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
   const v=await h.json();need(h.ok&&v.status==="ok"&&v.product_version==="2.0.0"&&v.configured_source_sha===sha&&v.legacy_backend==="not_configured","health_mismatch");
   const denied=await fetch(stagingOrigin+"/api/v1/projects",{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});await denied.body?.cancel();need(denied.status===401,"anonymous_denial_failed");
   const binary=await fetch(stagingOrigin+"/artifact-transfer/ticket",{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});await binary.body?.cancel();need(binary.status===404,"ordinary_binary_route_enabled");return;
  }catch{if(attempt<4)await new Promise(r=>setTimeout(r,2000));}
 }
 throw Error("health_probe_failed");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{guard();const get=cloud({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},fetch,DEADLINE_ACTIVATION);const reader=githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||"");
 const r=await activate({get,verify:()=>verifyChecks(DEADLINE_REFRESH.source,reader),guard,probe,profile:DEADLINE_ACTIVATION});console.log(JSON.stringify({e6_staging_activated:r}));
 }catch(e){console.error("E6_ACTIVATION_FAILED "+(/^[a-z0-9_]{1,80}$/.test(e?.message)?e.message:"inspect_before_retry"));process.exitCode=1;}
}
