// One public-candidate build entrypoint. No live upload, secrets or production mutations.
import {execFileSync} from "node:child_process";
import {readFileSync,mkdtempSync,rmSync,realpathSync,existsSync} from "node:fs";
import {dirname,join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath,pathToFileURL} from "node:url";
import {setTimeout as delay} from "node:timers/promises";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-dev";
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
export async function inspectHosted({account,token},fetcher=fetch){
 const unavailable=reason=>({status:"unavailable",reason,upload_approved:false,activation_approved:false});
 if(!/^[a-f0-9]{32}$/i.test(account||"")||typeof token!=="string"||!token.trim())return unavailable("build_metadata_credentials_unavailable");
 const base="https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/scripts/"+worker;
 async function get(path){
  let r;try{r=await fetcher(base+path,{method:"GET",redirect:"error",cache:"no-store",headers:{Authorization:"Bearer "+token,Accept:"application/json"},signal:AbortSignal.timeout(15000)});}catch{throw Error("cloudflare_network_unavailable");}
  if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("cloudflare_http_"+r.status);}
  const data=await r.json();if(data?.success!==true||!data.result||typeof data.result!=="object")throw Error("cloudflare_response_invalid");
  return data.result;
 }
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
  const allow=new Set(["PUBLIC_SESSION_STORE","PUBLIC_QUOTA_STORE","PUBLIC_ADMISSION_LIMITER","PUBLIC_READ_LIMITER","PUBLIC_SESSION_KEY","ZNECT_PUBLIC_SOURCE_SHA"]);
  const knownBindings=bindings.every(b=>allow.has(b?.name))&&find("ZNECT_PUBLIC_SOURCE_SHA").length<=1;
  const runtimeMatches=typeof runtime?.compatibility_date==="string"&&/^2026-11-11(?:T00:00:00(?:\.000)?Z)?$/.test(runtime.compatibility_date)&&Array.isArray(runtime.compatibility_flags)&&runtime.compatibility_flags.length===1&&runtime.compatibility_flags[0]==="nodejs_compat";
  const migrationMatches=runtime?.migration_tag==="public-v2";
  const checks={durable_objects:!!distinctObjects,rate_limits:limiterMatches,session_secret_present:secretPresent,known_bindings_only:knownBindings,compatibility:runtimeMatches,migration:migrationMatches,cron_disabled:schedules.schedules.length===0,workers_dev_disabled:!subdomain.enabled,preview_urls_disabled:!subdomain.previews_enabled};
  return {status:Object.values(checks).every(Boolean)?"metadata_matches_candidate":"metadata_differs",deployment_id:active.id,active_version_id:versionId,checks,route_and_access_policy_verified:false,secret_value_verified:false,upload_approved:false,activation_approved:false};
 }catch(e){const code=e instanceof Error?e.message:"";return unavailable(/^cloudflare_(?:network_unavailable|response_invalid|http_[0-9]{3})$/.test(code)?code:"cloudflare_metadata_unavailable");}
}
export function configForSource(template){
 const config=template.replace('main = "../../src/public-worker.ts"','main = "src/public-worker.ts"').replace('\ncwd = "../.."','');
 if(config===template||!config.includes('name = "znect-ci-bridge-public-candidate"')||!config.includes('workers_dev = false')||!config.includes('preview_urls = false')||/\[\[?(?:triggers|routes)\]?\]/.test(config))throw Error("Unsafe public configuration");
 return config;
}
const git=(cwd,args)=>execFileSync("git",args,{cwd,encoding:"utf8",timeout:60000}).trim();
const get=async path=>{
 const r=await fetch(api+path,{headers:{Accept:"application/vnd.github+json","User-Agent":"Znect-Public-Candidate"},redirect:"error",signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error("GitHub CI verification unavailable: HTTP "+r.status);
 return r.json();
};
const run=(cmd,args,cwd)=>execFileSync(cmd,args,{cwd,stdio:"inherit",timeout:600000});
async function main(){
 const args=process.argv.slice(2),local=args.length===1&&args[0]==="--local-check";
 if(args.length&&!local)throw Error("Only --local-check is supported; uploads are disabled");
 const here=realpathSync(dirname(fileURLToPath(import.meta.url))),root=realpathSync(join(here,"../.."));
 const top=git(root,["rev-parse","--show-toplevel"]);
 if(realpathSync(join(top,"plugins/znect-ci-bridge"))!==root)throw Error("Unexpected repository layout");
 const sha=git(root,["rev-parse","HEAD"]);
 if(!validSha(sha))throw Error("Invalid checkout SHA");
 const tip=()=>{const line=git(root,["ls-remote",remote,"refs/heads/"+branch]);const m=/^([a-f0-9]{40})\trefs\/heads\/ci-bridge-dev$/.exec(line);if(!m)throw Error("Cannot verify remote branch");return m[1];};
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
 }finally{rmSync(temp,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("FAIL: "+e.message);process.exitCode=1;});
