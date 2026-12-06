// Read-only bounded maintenance preflight; no account enumeration, secrets, or writes.
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {fingerprint as originalFingerprint,deployment} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
import {fingerprint as publicFingerprint,validatePublicUploadedVersion} from "../../plugins/znect-ci-bridge/deploy/public/build.mjs";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,sha=/^[a-f0-9]{40}$/;
const plans=[
 {kind:"original",worker:"znect-ci-bridge",activeSource:"ae2f6f0a9cbbef3b6bfecf8254539b43756d84aa",activeVersion:"459327a0-7e85-4be2-9d71-3a3726cbb199",activeDeployment:"017b9076-5f46-462d-858f-8aa472dbcf2e",fingerprint:originalFingerprint},
 {kind:"public",worker:"znect-ci-bridge-public-candidate",activeSource:"32b18c7ac1b18e43fbdd69fde8b4be2838c90745",activeVersion:"605e3e1d-34f4-439f-ab51-e6ed877499a5",activeDeployment:"3123e14c-520a-450b-8f89-61a3ebd7b92d",fingerprint:publicFingerprint}
];
const need=(ok,code)=>{if(!ok)throw Error(code);};
const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
function bindings(raw){
 const rows=Array.isArray(raw)?raw:raw&&typeof raw==="object"?Object.entries(raw).map(([name,value])=>({...value,name})):null;
 need(rows&&rows.every(x=>typeof x.name==="string"&&typeof x.type==="string"),"bindings_invalid");
 return rows;
}
const names=rows=>rows.map(x=>[x.name,x.type]).sort((a,b)=>a[0].localeCompare(b[0]));
async function get(plan,kind,path){
 need(plans.includes(plan)&&["scripts","workers"].includes(kind)&&/^\/(?:deployments\?per_page=1|versions\?per_page=1|versions\/[a-f0-9-]{36}(?:\?include=modules)?|subdomain|schedules)$/.test(path),"path_denied");
 if(kind==="workers")need(/^\/versions\/[a-f0-9-]{36}(?:\?include=modules)?$/.test(path),"path_denied");
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
 need(/^[a-f0-9]{32}$/i.test(account||"")&&typeof token==="string"&&token.length>0,"credentials_missing");
 let r;try{r=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/"+kind+"/"+plan.worker+path,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});}catch{throw Error("cloud_network_failure");}
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("cloud_http_"+r.status);}
 let count=0;const chunks=[];for await(const part of r.body){count+=part.length;need(count<=(path.endsWith("?include=modules")?32:2)*1024*1024,"cloud_response_limit");chunks.push(part);}
 const x=JSON.parse(Buffer.concat(chunks).toString("utf8"));need(x.success===true&&x.result&&typeof x.result==="object","cloud_response_invalid");return x.result;
}
async function inspect(p){
 const read=path=>get(p,"scripts",path),old=deployment(await read("/deployments?per_page=1"));
 need(old.version===p.activeVersion&&old.deployment===p.activeDeployment,"unexpected_active_version");
 const latest=(await read("/versions?per_page=1")).items?.[0]?.id;need(uuid.test(latest||""),"latest_invalid");
 const [active,prior,schedules,subdomain]=await Promise.all([read("/versions/"+old.version),read("/versions/"+latest),read("/schedules"),read("/subdomain")]);
 need(active.id===old.version&&active.annotations?.["workers/tag"]===p.activeSource&&prior.id===latest&&sha.test(prior.annotations?.["workers/tag"]||""),"source_identity_mismatch");
 const fingerprint=p.fingerprint(active);
 need(subdomain.enabled===true&&subdomain.previews_enabled===(p.kind==="original"),"routing_changed");
 need(Array.isArray(schedules.schedules)&&(p.kind==="original"?schedules.schedules.length===1&&schedules.schedules[0].cron==="* * * * *":schedules.schedules.length===0),"cron_changed");
 if(p.kind==="public")validatePublicUploadedVersion(active,{sha:p.activeSource},fingerprint,old.version);
 let exactApi={available:false,reason:"not_checked"};
 try{
  const v=await get(p,"workers","/versions/"+old.version);
  need(v.id===old.version&&v.annotations?.["workers/tag"]===p.activeSource,"exact_api_identity_mismatch");
  const rows=bindings(v.bindings??v.env),legacy=bindings(active.resources?.bindings);
  need(JSON.stringify(names(rows))===JSON.stringify(names(legacy)),"exact_api_binding_mismatch");
  const exportRows=Object.entries(v.exports??{}).map(([name,x])=>({name,type:x.type,storage:x.storage??null,state:x.state??null}));
  need(exportRows.length<=12&&exportRows.every(x=>["default","BuildEventStore","SetupConfigurationStore","PublicSessionStore","PublicQuotaStore"].includes(x.name)&&["worker","durable-object","durable_object"].includes(x.type)),"exact_api_exports_unreviewed");
  exactApi={available:true,bindings_match:true,export_rows:exportRows,compatibility_date:v.compatibility_date??null,compatibility_flags:v.compatibility_flags??null,migration_tag:v.migration_tag??null,limits:v.limits?{cpu_ms:v.limits.cpu_ms??null,subrequests:v.limits.subrequests??null}:null,usage_model:v.usage_model??null,placement_mode:v.placement?.mode??null,metadata_keys:Object.keys(v).filter(k=>!["env","bindings","author_email","author_id","modules","urls","assets"].includes(k)).sort(),secret_values_read:false};
 }catch(e){exactApi={available:false,reason:/^cloud_http_[0-9]{3}$|^exact_api_[a-z_]+$/.test(e?.message||"")?e.message:"exact_api_unavailable"};}
 const after=deployment(await read("/deployments?per_page=1"));need(after.deployment===old.deployment&&after.version===old.version&&(await read("/versions?per_page=1")).items?.[0]?.id===latest,"baseline_changed");
 return {worker:p.kind,active_deployment:old.deployment,active_version:old.version,active_source:p.activeSource,latest_version:latest,latest_source:prior.annotations["workers/tag"],binding_fingerprint:fingerprint,prior_metadata_matches:p.fingerprint(prior)===fingerprint,latest_is_active:latest===old.version,exact_api:exactApi,read_only:true,secret_values_verified:false};
}
try{
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1","context_denied");
 const q=JSON.parse(readFileSync(".github/cibridge-1-maintenance-check.json","utf8"));
 need(JSON.stringify(q)===JSON.stringify({"operation":"inspect-1.0-outage-maintenance-baseline","request_id":"cibridge-1-outage-preflight-20261204","public_source":"4b195f55957cc9f656465434eb3f9d419c8323c3","original_source":"101b1cb14fbacd2c07e56f21ab60e818534d1fd6","validation_run":47368377221}),"request_mismatch");
 const git=args=>execFileSync("git",args,{env:{PATH:process.env.PATH,HOME:process.env.HOME,GIT_TERMINAL_PROMPT:"0"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();
 const head=git(["rev-parse","HEAD"]);
 need(head===process.env.GITHUB_SHA&&git(["ls-remote","https://github.com/Znect-god/znect-all-plugins.git","refs/heads/ci-bridge-2.0"])===head+"\trefs/heads/ci-bridge-2.0"&&git(["diff","--name-only","HEAD^","HEAD"])===".github/cibridge-1-maintenance-check.json","request_stale");
 for(const p of plans){const v=await inspect(p);need(v.exact_api.available&&v.exact_api.bindings_match,"exact_api_unavailable");console.log(JSON.stringify({maintenance_baseline:v}));}
 console.log(JSON.stringify({maintenance_preflight:true,read_only:true,activated:false}));
}catch(e){console.error("MAINTENANCE INSPECT FAILED: "+(/^[a-z0-9_]{1,120}$/.test(e?.message||"")?e.message:"inspection_failed"));process.exitCode=1;}
