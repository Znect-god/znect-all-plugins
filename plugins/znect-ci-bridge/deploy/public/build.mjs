// One public-candidate build entrypoint. Default dry-run; explicit pinned upload only; no activation.
import {execFileSync} from "node:child_process";
import {readFileSync,mkdtempSync,rmSync,realpathSync,existsSync,writeFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath,pathToFileURL} from "node:url";
import {setTimeout as delay} from "node:timers/promises";
import {createHash} from "node:crypto";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0";
const remote="https://github.com/"+repo+".git",api="https://api.github.com/repos/"+repo+"/actions/";
const required=["TypeScript, tests, audit and Worker dry-run","Independent standard package","Independent mcp package","Unified verified source candidate (not release)"];
const validSha=s=>typeof s==="string"&&/^[a-f0-9]{40}$/.test(s);
export function verifyIdentity(env,checkout,tip){
 if(env.WORKERS_CI!=="1"||env.WORKERS_CI_BRANCH!==branch)throw Error("Wrong Cloudflare build branch");
 if(!validSha(checkout)||env.WORKERS_CI_COMMIT_SHA!==checkout||tip!==checkout)throw Error("Stale or mismatched Cloudflare checkout");
 return checkout;
}
class PendingChecks extends Error{}
const notPassed="Exact-revision engineering CI not passed; no upload";
export async function verifyChecks(sha,get){
 if(!validSha(sha))throw Error("Invalid SHA");
 const data=await get("workflows/znect-ci-bridge.yml/runs?event=push&head_sha="+sha+"&per_page=30");
 if(!Array.isArray(data.workflow_runs))throw Error("Invalid CI response");
 const exact=data.workflow_runs.filter(r=>r.head_sha===sha&&r.head_branch===branch&&r.event==="push"&&r.head_repository?.full_name===repo&&Number.isSafeInteger(r.id)).sort((a,b)=>b.id-a.id);
 if(!exact.length)throw new PendingChecks(notPassed);
 const r=exact[0];
 if(r.status!=="completed"){
  if(["queued","in_progress","requested","waiting","pending"].includes(r.status))throw new PendingChecks(notPassed);
  throw Error(notPassed);
 }
 if(r.conclusion!=="success")throw Error(notPassed);
 const jobs=await get("runs/"+r.id+"/jobs?filter=latest&per_page=100");
 if(!Array.isArray(jobs.jobs))throw Error("Invalid CI jobs");
 if(required.every(n=>jobs.jobs.filter(x=>x.name===n).length===1&&jobs.jobs.some(x=>x.name===n&&x.status==="completed"&&x.conclusion==="success")))return r.id;
 throw Error(notPassed);
}
export async function waitForChecks(sha,get,checkCurrent,sleep=()=>delay(15000),attempts=17){
 for(let attempt=0;attempt<attempts;attempt++){
  checkCurrent();
  try{return await verifyChecks(sha,get);}
  catch(e){if(!(e instanceof PendingChecks)||attempt===attempts-1)throw e;await sleep();}
 }
 throw Error(notPassed);
}
// Read-only inventory of exactly the public candidate; no account enumeration,
// no secrets or raw Cloudflare errors are returned to the build log.
const worker="znect-ci-bridge-public-candidate";
const legacyName="LEGACY_BRIDGE";
const legacyValid=b=>b?.name===legacyName&&b.type==="service"&&b.service==="znect-ci-bridge"&&(!b.environment||b.environment==="production")&&!b.entrypoint;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
// The version API leaves the binding schema unspecified. Accept only
// explicitly typed entries, either a list or a name-keyed object; never infer
// an active version's bindings from the latest uploaded version's settings.
function versionBindings(raw){
 const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
 if(Array.isArray(raw))return raw.every(b=>record(b)&&typeof b.name==="string"&&typeof b.type==="string")?raw:null;
 if(!record(raw))return null;
 const entries=Object.entries(raw);
 if(!entries.every(([name,b])=>name.length>0&&record(b)&&typeof b.type==="string"&&(b.name===undefined||b.name===name)))return null;
 return entries.map(([name,b])=>({...b,name}));
}
function singleDeployment(list){
 const active=Array.isArray(list?.deployments)?list.deployments[0]:null;
 if(!uuid.test(active?.id||"")||!Array.isArray(active.versions)||active.versions.length!==1||active.versions[0]?.percentage!==100||!uuid.test(active.versions[0]?.version_id||""))return null;
 return {id:active.id,version:active.versions[0].version_id};
}
function cloudReader({account,token},fetcher=fetch){
 if(!/^[a-f0-9]{32}$/i.test(account||"")||typeof token!=="string"||!token.trim())throw Error("build_metadata_credentials_unavailable");
 const base="https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/scripts/"+worker;
 return async function get(path){
  let r;try{r=await fetcher(base+path,{method:"GET",redirect:"error",cache:"no-store",headers:{Authorization:"Bearer "+token,Accept:"application/json"},signal:AbortSignal.timeout(15000)});}catch{throw Error("cloudflare_network_unavailable");}
  if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("cloudflare_http_"+r.status);}
  const data=await r.json();if(data?.success!==true||!data.result||typeof data.result!=="object")throw Error("cloudflare_response_invalid");
  return data.result;
 };
}
export async function inspectHosted(credentials,fetcher=fetch){
 const unavailable=reason=>({status:"unavailable",reason,upload_approved:false,activation_approved:false});
 let get;try{get=cloudReader(credentials,fetcher);}catch{return unavailable("build_metadata_credentials_unavailable");}
 try{
  const active=singleDeployment(await get("/deployments?per_page=1"));
  if(!active)return unavailable("single_active_version_not_confirmed");
  const versionId=active.version;
  const [version,subdomain,schedules]=await Promise.all([get("/versions/"+versionId),get("/subdomain"),get("/schedules")]);
  const bindings=versionBindings(version.resources?.bindings),runtime=version.resources?.script_runtime;
  if(version.id!==versionId||!bindings||!Array.isArray(schedules.schedules)||typeof subdomain.enabled!=="boolean"||typeof subdomain.previews_enabled!=="boolean")return unavailable("cloudflare_response_invalid");
  // Detect an intervening deployment; a mixed snapshot must never look verified.
  const current=singleDeployment(await get("/deployments?per_page=1"));
  if(!current||current.id!==active.id||current.version!==versionId)return unavailable("deployment_changed_during_inspection");
  const find=name=>bindings.filter(x=>x?.name===name);
  const one=(name,predicate)=>find(name).length===1&&predicate(find(name)[0]);
  const objects=[["PUBLIC_SESSION_STORE","PublicSessionStore"],["PUBLIC_QUOTA_STORE","PublicQuotaStore"]];
  const objectMatches=objects.every(([name,cls])=>one(name,b=>b.type==="durable_object_namespace"&&b.class_name===cls&&/^[a-f0-9]{32}$/i.test(b.namespace_id||"")&&(!b.script_name||b.script_name===worker)&&!b.environment&&!b.dispatch_namespace));
  const distinctObjects=objectMatches&&find(objects[0][0])[0].namespace_id!==find(objects[1][0])[0].namespace_id;
  const limiterMatches=[["PUBLIC_ADMISSION_LIMITER","2026112701"],["PUBLIC_READ_LIMITER","2026112702"]].every(([name,id])=>one(name,b=>b.type==="ratelimit"&&b.namespace_id===id&&b.simple?.limit===60&&b.simple?.period===60&&(!b.simple.mitigation_timeout)));
  const secretPresent=one("PUBLIC_SESSION_KEY",b=>b.type==="secret_text");
  const allow=new Set(["PUBLIC_SESSION_STORE","PUBLIC_QUOTA_STORE","PUBLIC_ADMISSION_LIMITER","PUBLIC_READ_LIMITER","PUBLIC_SESSION_KEY","ZNECT_PUBLIC_SOURCE_SHA",legacyName]);
  const legacy=find(legacyName);
  const knownBindings=bindings.every(b=>allow.has(b?.name))&&find("ZNECT_PUBLIC_SOURCE_SHA").length<=1&&legacy.length<=1&&legacy.every(legacyValid);
  const runtimeMatches=typeof runtime?.compatibility_date==="string"&&/^2026-11-11(?:T00:00:00(?:\.000)?Z)?$/.test(runtime.compatibility_date)&&Array.isArray(runtime.compatibility_flags)&&runtime.compatibility_flags.length===1&&runtime.compatibility_flags[0]==="nodejs_compat";
  const migrationMatches=runtime?.migration_tag==="public-v2";
  const checks={durable_objects:!!distinctObjects,rate_limits:limiterMatches,session_secret_present:secretPresent,known_bindings_only:knownBindings,compatibility:runtimeMatches,migration:migrationMatches,cron_disabled:schedules.schedules.length===0,workers_dev_disabled:!subdomain.enabled,preview_urls_disabled:!subdomain.previews_enabled};
  return {status:Object.values(checks).every(Boolean)?"metadata_matches_candidate":"metadata_differs",deployment_id:active.id,active_version_id:versionId,checks,route_and_access_policy_verified:false,secret_value_verified:false,upload_approved:false,activation_approved:false};
 }catch(e){const code=e instanceof Error?e.message:"";return unavailable(/^cloudflare_(?:network_unavailable|response_invalid|http_[0-9]{3})$/.test(code)?code:"cloudflare_metadata_unavailable");}
}
// A one-time upload grant pins the exact checked-out SHA and the operator's
// observed baseline. It cannot authorize a later push or a second upload.
export function parseBuildMode(args){
 if(!args.length)return {kind:"check"};
 if(args.length===1&&args[0]==="--local-check")return {kind:"local"};
 if(args.length===4&&args[0]==="--upload-only"&&validSha(args[1])&&uuid.test(args[2])&&uuid.test(args[3]))return {kind:"upload",sha:args[1],deployment:args[2],version:args[3]};
 if(args.length===3&&args[0]==="--upload-only-active"&&validSha(args[1])&&uuid.test(args[2]))return {kind:"upload",sha:args[1],deployment:null,version:args[2]};
 throw Error("Invalid build mode; no upload");
}
export function pinUploadDeployment(report,grant){
 if(grant.kind!=="upload")throw Error("Upload grant required");
 if(grant.deployment!==null)return grant;
 if(report.active_version_id!==grant.version||!uuid.test(report.deployment_id||""))throw Error("Expected active version not confirmed; no upload");
 const pinned={...grant,deployment:report.deployment_id};requireUploadBaseline(report,pinned);return pinned;
}
export function requireUploadBaseline(report,grant){
 const must=["durable_objects","rate_limits","session_secret_present","known_bindings_only","compatibility","migration","cron_disabled","preview_urls_disabled"];
 if(grant.kind!=="upload"||report.status!=="metadata_differs"||report.deployment_id!==grant.deployment||report.active_version_id!==grant.version||report.checks?.workers_dev_disabled!==false||!must.every(k=>report.checks?.[k]===true))throw Error("Hosted baseline differs; no upload");
}
export function fingerprint(version){
 const bindings=versionBindings(version.resources?.bindings);
 if(!bindings)throw Error("Version bindings unavailable");
 const legacy=bindings.filter(b=>b.name===legacyName);if(legacy.length>1||!legacy.every(legacyValid))throw Error("Unexpected legacy service");
 const relevant=bindings.filter(b=>b.name!=="ZNECT_PUBLIC_SOURCE_SHA"&&b.name!==legacyName).map(b=>{
  if(b.type==="durable_object_namespace")return [b.name,b.type,b.class_name,b.namespace_id,b.script_name||worker,b.environment||"",b.dispatch_namespace||""];
  if(b.type==="ratelimit")return [b.name,b.type,b.namespace_id,b.simple?.limit,b.simple?.period,b.simple?.mitigation_timeout??null];
  if(b.type==="secret_text")return [b.name,b.type]; // Never hash or print secret values.
  throw Error("Unexpected inherited binding");
 }).sort((a,b)=>a[0].localeCompare(b[0]));
 return createHash("sha256").update(JSON.stringify(relevant)).digest("hex");
}
function latestVersion(list){
 const id=Array.isArray(list?.items)?list.items[0]?.id:null;
 if(!uuid.test(id||""))throw Error("Latest uploaded version unavailable");
 return id;
}
// A separately reviewed inactive candidate can be superseded without deleting or
// activating it. The original active-only grant remains strict by default.
export function validatePriorPublicUpload(active,prior,grant){
 if(!grant.prior||!uuid.test(grant.prior.version||"")||grant.prior.version===grant.version||
    !validSha(grant.prior.source)||!validSha(grant.prior.baseline_source)||
    grant.prior.source===grant.sha||grant.prior.baseline_source===grant.sha||
    active.id!==grant.version||prior.id!==grant.prior.version||
    active.annotations?.["workers/tag"]!==grant.prior.baseline_source||
    prior.annotations?.["workers/tag"]!==grant.prior.source)
   throw Error("Prior inactive candidate not verified; no upload");
 const fp=fingerprint(active);
 validatePublicUploadedVersion(active,{sha:grant.prior.baseline_source},fp,grant.version);
 validatePublicUploadedVersion(prior,{sha:grant.prior.source},fp,grant.prior.version);
 return fp;
}
export async function prepareUpload(credentials,grant,fetcher=fetch){
 requireUploadBaseline(await inspectHosted(credentials,fetcher),grant);
 const get=cloudReader(credentials,fetcher);
 const expectedLatest=grant.prior?.version??grant.version;
 if(latestVersion(await get("/versions?per_page=1"))!==expectedLatest)throw Error("Latest upload is not reviewed baseline; no upload");
 const version=await get("/versions/"+grant.version);
 if(version.id!==grant.version)throw Error("Baseline version changed; no upload");
 const bindingFingerprint=grant.prior?validatePriorPublicUpload(version,await get("/versions/"+grant.prior.version),grant):fingerprint(version);
 const current=singleDeployment(await get("/deployments?per_page=1"));
 if(current?.id!==grant.deployment||current.version!==grant.version||latestVersion(await get("/versions?per_page=1"))!==expectedLatest)throw Error("Deployment changed; no upload");
 return bindingFingerprint;
}
export function validatePublicUploadedVersion(version,grant,bindingFingerprint,newId){
 const bindings=versionBindings(version.resources?.bindings);
 const marker=bindings?.filter(b=>b.name==="ZNECT_PUBLIC_SOURCE_SHA");
 const runtime=version.resources?.script_runtime;
 if(version.id!==newId||fingerprint(version)!==bindingFingerprint||bindings?.filter(legacyValid).length!==1||marker?.length!==1||marker[0].type!=="plain_text"||marker[0].text!==grant.sha||runtime?.migration_tag!=="public-v2"||!/^2026-11-11(?:T00:00:00(?:\.000)?Z)?$/.test(runtime?.compatibility_date||"")||runtime?.compatibility_flags?.length!==1||runtime.compatibility_flags[0]!=="nodejs_compat")throw Error("Uploaded version metadata not verified; do not activate");
 return true;
}
export async function confirmUpload(credentials,grant,bindingFingerprint,fetcher=fetch){
 requireUploadBaseline(await inspectHosted(credentials,fetcher),grant);
 const get=cloudReader(credentials,fetcher),newId=latestVersion(await get("/versions?per_page=1"));
 if(newId===grant.version||newId===grant.prior?.version)throw Error("New version not observed");
 const version=await get("/versions/"+newId);
 validatePublicUploadedVersion(version,grant,bindingFingerprint,newId);
 if(grant.prior){
  if(version.annotations?.["workers/tag"]!==grant.sha||validatePriorPublicUpload(await get("/versions/"+grant.version),await get("/versions/"+grant.prior.version),grant)!==bindingFingerprint)throw Error("Prior candidate or new tag changed; do not activate");
 }
 const current=singleDeployment(await get("/deployments?per_page=1"));
 if(current?.id!==grant.deployment||current.version!==grant.version||latestVersion(await get("/versions?per_page=1"))!==newId)throw Error("Version or deployment changed; do not activate");
 return {uploaded_version_id:newId,active_version_id:grant.version,deployment_id:grant.deployment,bindings_preserved:true,source_sha:grant.sha,activated:false,activation_approved:false};
}
// Keep the checked-in candidate defaults. Only the ephemeral upload config
// mirrors the already enabled live workers.dev policy. No trigger commands.
export function uploadConfig(template){
 configForSource(template);
 return template.replace("workers_dev = false","workers_dev = true").replace("[observability]", "[secrets]\nrequired = [\"PUBLIC_SESSION_KEY\"]\n\n[observability]")+"\n[[services]]\nbinding = \"LEGACY_BRIDGE\"\nservice = \"znect-ci-bridge\"\n";
}
export function uploadArgs(config,sha,dry=false){
 if(!validSha(sha))throw Error("Invalid SHA");
 return ["versions","upload","--config",config,"--keep-vars","--strict","--var","ZNECT_PUBLIC_SOURCE_SHA:"+sha,"--tag",sha,...(dry?["--dry-run"]:[])];
}
export function configForSource(template){
 const config=template.replace('main = "../../src/public-worker.ts"','main = "src/public-worker.ts"').replace('\ncwd = "../.."','');
 if(config===template||!config.includes('name = "znect-ci-bridge-public-candidate"')||!config.includes('workers_dev = false')||!config.includes('preview_urls = false')||/\[\[?(?:triggers|routes)\]?\]/.test(config))throw Error("Unsafe public configuration");
 return config;
}
const childEnv=()=>{const {ZNECT_GITHUB_CI_READ_TOKEN:omitted,...env}=process.env;return env;};
const git=(cwd,args)=>execFileSync("git",args,{cwd,env:childEnv(),encoding:"utf8",timeout:60000}).trim();
// Optional, repository-scoped read-only GitHub token. Never use a Cloudflare
// credential or a CircleCI token here. Never forward secrets to subprocesses.
export function githubReader(token="",fetcher=fetch){
 if(typeof token!=="string"||/[\r\n]/.test(token))throw Error("Invalid GitHub CI read credential");
 const headers={Accept:"application/vnd.github+json","User-Agent":"Znect-Public-Candidate"};
 if(token.trim())headers.Authorization="Bearer "+token.trim();
 return async path=>{
  if(!/^(?:workflows\/znect-ci-bridge\.yml\/runs\?event=push&head_sha=[a-f0-9]{40}&per_page=30|runs\/[0-9]+\/jobs\?filter=latest&per_page=100)$/.test(path))throw Error("Unexpected GitHub CI endpoint");
  let r;
  try{r=await fetcher(api+path,{method:"GET",headers,redirect:"error",signal:AbortSignal.timeout(20000)});}
  catch{throw Error("GitHub CI verification unavailable: network error");}
  if(!r.ok){
   const remaining=r.headers.get("x-ratelimit-remaining"),reset=r.headers.get("x-ratelimit-reset"),retry=r.headers.get("retry-after");
   await r.body?.cancel().catch(()=>{});
   const rate=(r.status===403||r.status===429)&&(remaining==="0"||r.status===429||retry!==null);
   const detail=rate?" rate_limited"+(reset&&/^[0-9]{1,12}$/.test(reset)?" reset_epoch="+reset:"")+(retry&&/^[0-9]{1,8}$/.test(retry)?" retry_after_seconds="+retry:""):r.status===403?" access_denied_or_secondary_limit":"";
   throw Error("GitHub CI verification unavailable: HTTP "+r.status+detail+"; credential="+(headers.Authorization?"configured":"anonymous"));
  }
  return r.json();
 };
}
const get=githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||"");
const run=(cmd,args,cwd)=>execFileSync(cmd,args,{cwd,env:childEnv(),stdio:"inherit",timeout:600000});
async function main(){
 const mode=parseBuildMode(process.argv.slice(2)),local=mode.kind==="local",upload=mode.kind==="upload";
 const here=realpathSync(dirname(fileURLToPath(import.meta.url))),root=realpathSync(join(here,"../.."));
 const top=git(root,["rev-parse","--show-toplevel"]);
 if(realpathSync(join(top,"plugins/znect-ci-bridge"))!==root)throw Error("Unexpected repository layout");
 const sha=git(root,["rev-parse","HEAD"]);
 if(!validSha(sha))throw Error("Invalid checkout SHA");
 if(upload&&mode.sha!==sha)throw Error("Upload grant does not match checkout SHA");
 const tip=()=>{const line=git(root,["ls-remote",remote,"refs/heads/"+branch]);const m=/^([a-f0-9]{40})\trefs\/heads\/ci-bridge-2\.0$/.exec(line);if(!m)throw Error("Cannot verify remote branch");return m[1];};
 if(!local){
  verifyIdentity(process.env,sha,tip());
  const id=await waitForChecks(sha,get,()=>verifyIdentity(process.env,sha,tip()));
  console.log("Verified public source "+sha+" CI "+id);
 }
 const cfg=readFileSync(join(here,"wrangler.toml"),"utf8");
 if(configForSource(cfg)!==readFileSync(join(root,"wrangler.public.toml"),"utf8"))throw Error("Public compatibility config differs from canonical root");
 if(!existsSync(join(root,"package-lock.json")))throw Error("Missing locked dependencies");
 const temp=mkdtempSync(join(tmpdir(),"znect-public-check-"));
 try{
  run("npm",["ci"],root);
  // Invoke the locked Wrangler directly. Its custom build runs the native test suite.
  run(join(root,"node_modules/.bin/wrangler"),["deploy","--config",join(here,"wrangler.toml"),"--dry-run","--outdir",temp,"--var","ZNECT_PUBLIC_SOURCE_SHA:"+sha],here);
  if(!existsSync(join(temp,"public-worker.js")))throw Error("Expected public entry bundle not generated");
  let hosted={status:"local_fixture_not_requested",upload_approved:false,activation_approved:false};
  if(!local){
   verifyIdentity(process.env,sha,tip());
   hosted=await inspectHosted({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN});
   verifyIdentity(process.env,sha,tip());
  }
  console.log(JSON.stringify({source_sha:sha,worker,dry_run:true,uploaded:false,activated:false,local_fixture:local,hosted}));
  // Exercise the locked versions-upload CLI in engineering CI without credentials.
  // Place the ephemeral config beside the canonical file so relative paths resolve.
  if(local||upload){
   const configPath=join(here,".upload-"+process.pid+".toml");
   try{
    writeFileSync(configPath,uploadConfig(cfg),{flag:"wx",mode:0o600});
    const cli=join(root,"node_modules/.bin/wrangler");
    run(cli,uploadArgs(configPath,sha,true),here);
    if(upload){
     const credentials={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN};
     verifyIdentity(process.env,sha,tip());
     await verifyChecks(sha,get);
     const grant=pinUploadDeployment(hosted,mode);
     const previous=await prepareUpload(credentials,grant);
     verifyIdentity(process.env,sha,tip());
     console.log("Uploading pinned version only; active traffic must remain unchanged");
     run(cli,uploadArgs(configPath,sha),here);
     // A failed post-check does not imply the upload failed. Never retry
     // automatically; the latest-version guard will reject repeated uploads.
     const result=await confirmUpload(credentials,grant,previous);
     console.log(JSON.stringify({worker,uploaded:true,...result}));
    }
   }finally{rmSync(configPath,{force:true});}
  }
 }finally{rmSync(temp,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("FAIL: "+e.message);process.exitCode=1;});
