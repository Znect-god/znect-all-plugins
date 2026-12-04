// Read-only bounded maintenance preflight; no account enumeration, secrets, or writes.
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {fingerprint as originalFingerprint,deployment} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
import {fingerprint as publicFingerprint,validatePublicUploadedVersion} from "../../plugins/znect-ci-bridge/deploy/public/build.mjs";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,sha=/^[a-f0-9]{40}$/;
const plans=[
 {kind:"original",worker:"znect-ci-bridge",activeSource:"f4c5af29b3acff735896c6674560b8fecb4126d1",activeVersion:"7002604c-3354-435b-b4a7-7700ef69b5c1",fingerprint:originalFingerprint},
 {kind:"public",worker:"znect-ci-bridge-public-candidate",activeSource:"16e293eab69e6522392627084ba4090f30ac4dc9",activeVersion:"dbcf1693-628f-4ffd-b8ec-33242fccc2d8",fingerprint:publicFingerprint}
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
 need(old.version===p.activeVersion,"unexpected_active_version");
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
const observedUpload=Object.freeze({id:"459327a0-7e85-4be2-9d71-3a3726cbb199",source:"ae2f6f0a9cbbef3b6bfecf8254539b43756d84aa",deployment:"b8802d0e-4142-4830-95e8-e1fd5908a6e1"});
async function diagnoseOriginalUpload(){
 const p=plans[0],read=path=>get(p,"scripts",path),old=deployment(await read("/deployments?per_page=1"));
 need(old.deployment===observedUpload.deployment&&old.version===p.activeVersion,"unexpected_active_version");
 need((await read("/versions?per_page=1")).items?.[0]?.id===observedUpload.id,"unexpected_latest_version");
 const [active,candidate,exact,s,h]=await Promise.all([read("/versions/"+old.version),read("/versions/"+observedUpload.id),get(p,"workers","/versions/"+observedUpload.id+"?include=modules"),read("/schedules"),read("/subdomain")]);
 need(active.id===old.version&&active.annotations?.["workers/tag"]===p.activeSource&&candidate.id===observedUpload.id&&candidate.annotations?.["workers/tag"]===observedUpload.source&&exact.id===observedUpload.id&&exact.annotations?.["workers/tag"]===observedUpload.source,"source_identity_mismatch");
 const oldFp=p.fingerprint(active),a=active.resources?.script_runtime,c=candidate.resources?.script_runtime;
 const runtime=v=>({compatibility_date:v?.compatibility_date??null,compatibility_flags:v?.compatibility_flags??null,migration_tag:v?.migration_tag??null,usage_model:v?.usage_model??null});
 let bindingsMatch=false,otherRuntimeMatches=false;
 try{const adjusted={...candidate,resources:{...candidate.resources,script_runtime:{...c,migration_tag:a.migration_tag}}};bindingsMatch=p.fingerprint(adjusted)===oldFp;otherRuntimeMatches=true;}catch{}
 const rows=bindings(candidate.resources?.bindings),exactRows=bindings(exact.bindings??exact.env);
 const module=Array.isArray(exact.modules)&&exact.modules.length===1&&exact.modules[0].name==="index.js"&&typeof exact.modules[0].content_base64==="string"?exact.modules[0]:null;
 const after=deployment(await read("/deployments?per_page=1"));need(after.deployment===old.deployment&&after.version===old.version&&(await read("/versions?per_page=1")).items?.[0]?.id===observedUpload.id,"baseline_changed");
 console.log(JSON.stringify({maintenance_upload_diagnosis:{worker:"original",version:observedUpload.id,source:observedUpload.source,active_deployment:old.deployment,active_version:old.version,old_runtime:runtime(a),candidate_runtime:runtime(c),exact_runtime:runtime(exact),binding_names_match:JSON.stringify(names(rows))===JSON.stringify(names(exactRows)),binding_fingerprint_match_if_migration_ignored:bindingsMatch,other_runtime_matches:otherRuntimeMatches,migration_metadata_matches:c?.migration_tag===a?.migration_tag,old_fp:oldFp,exact_exports:Object.entries(exact.exports??{}).map(([name,v])=>({name,type:v.type,storage:v.storage??null,state:v.state??null})),main_module:exact.main_module??null,module_bytes:module?Buffer.from(module.content_base64,"base64").length:null,module_sha256:module?createHash("sha256").update(Buffer.from(module.content_base64,"base64")).digest("hex"):null,cron_unchanged:s.schedules?.length===1&&s.schedules[0].cron==="* * * * *",routing_unchanged:h.enabled===true&&h.previews_enabled===true,activated:false,read_only:true,secret_values_read:false}}));
}
try{
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1","context_denied");
 const q=JSON.parse(readFileSync(".github/cibridge-1-maintenance-check.json","utf8"));
 if(q.operation==="inspect-1.0-upload-result"){need(q.observed_version===observedUpload.id&&q.upload_run===47302558927,"request_mismatch");await diagnoseOriginalUpload();console.log(JSON.stringify({maintenance_baseline:await inspect(plans[1])}));}
 else for(const p of plans)console.log(JSON.stringify({maintenance_baseline:await inspect(p)}));
 console.log(JSON.stringify({maintenance_preflight:true,read_only:true,activated:false}));
}catch(e){console.error("MAINTENANCE INSPECT FAILED: "+(/^[a-z0-9_]{1,120}$/.test(e?.message||"")?e.message:"inspection_failed"));process.exitCode=1;}
