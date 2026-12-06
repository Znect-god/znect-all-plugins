// E8 read-only current staging observability inspection. No raw metadata or log events emitted.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {fingerprint,refresh} from "./staging-update.mjs";
import {SOURCE,BASE,TRIAL,binaryFingerprint} from "./staging-binary-preview.mjs";
import {stagingConfig} from "./oauth-staging-create.mjs";
export const GRANT=Object.freeze({operation:"staging_observability_inspect",request_id:"p2-shared-repair-staging-preflight-20261206-01"});
const WORKER="znect-ci-bridge-public-e6-oauth-staging";
const ORIGIN="https://"+WORKER+".znect699.workers.dev";
const ACTIVE=BASE.version;
const DEPLOYMENT=BASE.deployment;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const sha=/^[a-f0-9]{40}$/;
const need=(v,code)=>{if(!v)throw Error(code);};
const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const bool=v=>typeof v==="boolean"?v:null;
const rate=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=1?v:null;
const section=v=>object(v)?v:{};
export function parseGrant(q){need(object(q)&&Object.keys(q).sort().join(",")==="operation,request_id"&&Object.entries(GRANT).every(([k,v])=>q[k]===v),"grant_denied");return q;}
export function summarize(r){
 need(object(r),"settings_shape");
 const o=section(r.observability),l=section(o.logs),t=section(o.traces),a=section(o.agents);
 return {observability_enabled:bool(o.enabled),head_sampling_rate:rate(o.head_sampling_rate),
 logs_enabled:bool(l.enabled),invocation_logs:bool(l.invocation_logs),logs_persist:bool(l.persist),
 logs_sampling_rate:rate(l.head_sampling_rate),redact_query_string:bool(l.redact_query_string),
 traces_enabled:bool(t.enabled),traces_persist:bool(t.persist),agents_enabled:bool(a.enabled),
 logpush:bool(r.logpush),has_tail_consumers:Array.isArray(r.tail_consumers)?r.tail_consumers.length>0:null,
 has_log_destinations:Array.isArray(l.destinations)?l.destinations.length>0:null,
 has_trace_destinations:Array.isArray(t.destinations)?t.destinations.length>0:null};
}
async function json(response,max=1048576){
 if(!response.ok){await response.body?.cancel().catch(()=>{});throw Error("http_"+response.status);}
 need(response.body,"response_missing");const reader=response.body.getReader(),chunks=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max){await reader.cancel();throw Error("response_limit");}chunks.push(value);}}
 finally{reader.releaseLock();}
 try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("response_json");}
}
function verifyAllocation(r){const d=r?.deployments?.[0];need(d?.id===DEPLOYMENT&&d.versions?.length===1&&d.versions[0].version_id===ACTIVE&&d.versions[0].percentage===100,"allocation_changed");}
export async function inspect({account,token},fetcher=fetch){
 need(/^[a-f0-9]{32}$/i.test(account||"")&&typeof token==="string"&&token.trim(),"credential_unavailable");
 const base="https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/scripts/"+WORKER;
 async function get(path){
  need(["/deployments?per_page=1","/settings","/versions?per_page=1"].includes(path)||/^\/versions\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(path),"scope_denied");
  const x=await json(await fetcher(base+path,{method:"GET",headers:{authorization:"Bearer "+token,accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)}));
  need(x?.success===true&&object(x.result),"provider_rejected");return x.result;
 }
 verifyAllocation(await get("/deployments?per_page=1"));
 const settings=summarize(await get("/settings"));
 const list=await get("/versions?per_page=1"),latest=list.items?.[0]?.id;
 need(uuid.test(latest||""),"latest_identity");
 const active=await get("/versions/"+ACTIVE),candidate=latest===ACTIVE?active:await get("/versions/"+latest);
 need(active.id===ACTIVE&&candidate.id===latest,"latest_identity");
 const latestSource=candidate.annotations?.["workers/tag"];
 need(sha.test(latestSource||""),"latest_source_unknown");
 const activeFingerprint=fingerprint(active,SOURCE);
 let latestCompatible=false;try{latestCompatible=fingerprint(candidate,latestSource)===activeFingerprint;}catch{}
 let exactTrial=false;
 if(latest===TRIAL.version&&latestSource===SOURCE&&candidate.annotations?.["workers/message"]===TRIAL.message){
  try{exactTrial=binaryFingerprint(candidate,true)===binaryFingerprint(active,false);}catch{}
 }
 const versions={latest_trial_verified:exactTrial,latest_version:latest,latest_source:latestSource,latest_is_active:latest===ACTIVE,metadata_matches_active:latestCompatible,active_metadata_verified:true,latest_upload_matches:latest!==ACTIVE&&latestSource===refresh.source&&candidate.annotations?.["workers/message"]===refresh.grant.request_id&&latestCompatible};
 const health=await json(await fetcher(ORIGIN+"/health",{method:"GET",headers:{accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)}),65536);
 need(health?.status==="ok"&&health.product_version==="2.0.0"&&health.configured_source_sha===SOURCE&&health.legacy_backend==="not_configured","health_mismatch");
 verifyAllocation(await get("/deployments?per_page=1"));
 need((await get("/versions?per_page=1")).items?.[0]?.id===latest,"latest_changed");
 return {complete:true,versions,source_sha:SOURCE,active_version:ACTIVE,allocation_unchanged:true,settings,mutated:false,scope:"current_combined_script_version_settings_not_attributed_to_active_or_historical_version"};
}
export async function selfTest(){
 const creds={account:"a".repeat(32),token:"fixture-secret"},allocation={deployments:[{id:DEPLOYMENT,versions:[{version_id:ACTIVE,percentage:100}]}]};
 const settings={observability:{enabled:false,head_sampling_rate:0.1,logs:{enabled:false,invocation_logs:false,persist:false,redact_query_string:true,destinations:["private-destination"]}},logpush:false,tail_consumers:[]};
 const health={status:"ok",product_version:"2.0.0",configured_source_sha:SOURCE,legacy_backend:"not_configured"};
 const newest="12345678-1234-4321-8765-123456789abc",newSource=refresh.source;
 function ver(id,source){const c=stagingConfig("/fixture/src/public-worker.ts");return {id,annotations:{"workers/tag":source},resources:{bindings:[...Object.entries(c.vars).map(([name,text])=>({name,type:"plain_text",text:name==="ZNECT_PUBLIC_SOURCE_SHA"?source:text})),{name:"PUBLIC_SESSION_KEY",type:"secret_text"},...c.durable_objects.bindings.map((b,i)=>({...b,type:"durable_object_namespace",namespace_id:String(i+1).repeat(32)})),...c.ratelimits.map(b=>({...b,type:"ratelimit"}))],script_runtime:{migration_tag:"public-v2",compatibility_flags:c.compatibility_flags,compatibility_date:c.compatibility_date}}};}
 function mock({changed=false,secondChanged=false,badHealth=false,settingsStatus=200,raw=null,different=false,latestDrift=false,resourceDrift=false,unknown=false,wrongMessage=false,trial=false,trialFlagMissing=false}={}){
  let reads=0,lists=0;const calls=[];return {calls,fetcher:async(url,o)=>{calls.push(url);assert.equal(o.method,"GET");assert.equal(o.redirect,"error");
   if(url===ORIGIN+"/health"){assert.equal(o.headers.authorization,undefined);return Response.json(badHealth?{}:health);}
   assert(url.startsWith("https://api.cloudflare.com/client/v4/accounts/"+creds.account+"/workers/scripts/"+WORKER+"/"));
   assert.equal(o.headers.authorization,"Bearer "+creds.token);
   if(url.endsWith("/settings"))return raw!==null?new Response(raw):Response.json({success:true,result:settings},{status:settingsStatus});
   if(url.endsWith("/versions?per_page=1")){lists++;return Response.json({success:true,result:{items:[{id:trial?TRIAL.version:different&&!(latestDrift&&lists===2)?newest:ACTIVE}]}});}
   if(url.endsWith("/versions/"+ACTIVE))return Response.json({success:true,result:ver(ACTIVE,SOURCE)});
   if(url.endsWith("/versions/"+TRIAL.version)){const v=ver(TRIAL.version,SOURCE);v.annotations["workers/message"]=TRIAL.message;if(!trialFlagMissing)v.resources.bindings.push({name:"PUBLIC_ARTIFACT_DOWNLOADS",type:"plain_text",text:"true"});return Response.json({success:true,result:v});}
   if(url.endsWith("/versions/"+newest)){const v=ver(newest,newSource);v.annotations["workers/message"]=wrongMessage?"other":refresh.grant.request_id;if(resourceDrift)v.resources.bindings.find(b=>b.name==="PUBLIC_SESSION_STORE").namespace_id="9".repeat(32);if(unknown)delete v.annotations["workers/tag"];return Response.json({success:true,result:v});}
   assert(url.endsWith("/deployments?per_page=1"));reads++;return Response.json({success:true,result:(changed||secondChanged&&reads===2)?{deployments:[]}:allocation});
  }};
 }
 assert.deepEqual(parseGrant(GRANT),GRANT);assert.throws(()=>parseGrant({...GRANT,extra:true}));assert.throws(()=>parseGrant({...GRANT,request_id:"old"}));
 let m=mock(),r=await inspect(creds,m.fetcher);assert.equal(m.calls.length,7);assert.equal(r.versions.latest_is_active,true);assert.equal(r.versions.metadata_matches_active,true);assert.equal(r.settings.observability_enabled,false);assert.equal(r.settings.redact_query_string,true);assert.equal(r.settings.has_log_destinations,true);assert(!JSON.stringify(r).includes("private-destination")&&!JSON.stringify(r).includes(creds.token));
 assert.equal(summarize({}).observability_enabled,null);assert.equal(summarize({observability:{enabled:"false",head_sampling_rate:2}}).head_sampling_rate,null);
 m=mock({changed:true});await assert.rejects(inspect(creds,m.fetcher),/allocation_changed/);assert.equal(m.calls.length,1);
 m=mock({secondChanged:true});await assert.rejects(inspect(creds,m.fetcher),/allocation_changed/);
 m=mock({badHealth:true});await assert.rejects(inspect(creds,m.fetcher),/health_mismatch/);
 m=mock({settingsStatus:403});await assert.rejects(inspect(creds,m.fetcher),/http_403/);
 m=mock({raw:"x".repeat(1048577)});await assert.rejects(inspect(creds,m.fetcher),/response_limit/);
 m=mock({raw:"not json"});await assert.rejects(inspect(creds,m.fetcher),/response_json/);
 await assert.rejects(inspect({account:"bad",token:creds.token},()=>{throw Error("must not fetch");}),/credential_unavailable/);
 m=mock({different:true});r=await inspect(creds,m.fetcher);assert.equal(r.versions.latest_version,newest);assert.equal(r.versions.latest_is_active,false);assert.equal(r.versions.metadata_matches_active,true);assert.equal(r.versions.latest_upload_matches,true);
 m=mock({different:true,wrongMessage:true});r=await inspect(creds,m.fetcher);assert.equal(r.versions.latest_upload_matches,false);
 m=mock({different:true,resourceDrift:true});r=await inspect(creds,m.fetcher);assert.equal(r.versions.metadata_matches_active,false);
 m=mock({different:true,latestDrift:true});await assert.rejects(inspect(creds,m.fetcher),/latest_changed/);
 m=mock({different:true,unknown:true});await assert.rejects(inspect(creds,m.fetcher),/latest_source_unknown/);
 m=mock({trial:true});r=await inspect(creds,m.fetcher);assert.equal(r.versions.latest_trial_verified,true);assert.equal(r.versions.latest_is_active,false);assert.equal(r.mutated,false);
 m=mock({trial:true,trialFlagMissing:true});r=await inspect(creds,m.fetcher);assert.equal(r.versions.latest_trial_verified,false);
 console.log("P2 read-only staging version reconciliation fixtures PASS");
}
async function main(){
 if(process.argv[2]==="--self-test"){await selfTest();return;}
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1","context_denied");
 parseGrant(JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8")));
 console.log(JSON.stringify({e8_observability_settings:await inspect({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN})}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{const code=/^(?:http_[1-5][0-9]{2}|grant_denied|context_denied|settings_shape|response_missing|response_limit|response_json|allocation_changed|credential_unavailable|scope_denied|provider_rejected|health_mismatch|latest_identity|latest_source_unknown|latest_changed)$/.test(e?.message||"")?e.message:"inspection_failed";console.error(JSON.stringify({e8_observability_settings:{complete:false,reason:code,mutated:false}}));process.exitCode=1;});
