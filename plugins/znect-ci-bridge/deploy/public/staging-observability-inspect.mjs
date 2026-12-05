// E8 read-only current staging observability inspection. No raw metadata or log events emitted.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
export const GRANT=Object.freeze({operation:"staging_observability_inspect",request_id:"e8-observability-combined-settings-20261205"});
const WORKER="znect-ci-bridge-public-e6-oauth-staging";
const ORIGIN="https://"+WORKER+".znect699.workers.dev";
const SOURCE="b14efbe0be81ef5883b0a50a089ad774ca724e5f";
const ACTIVE="de7d4767-3dd0-4351-957e-356fc1ee45ea";
const DEPLOYMENT="5b4c7e98-c2fc-4f6b-bc31-caf178394ad7";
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
  need(["/deployments?per_page=1","/settings"].includes(path),"scope_denied");
  const x=await json(await fetcher(base+path,{method:"GET",headers:{authorization:"Bearer "+token,accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)}));
  need(x?.success===true&&object(x.result),"provider_rejected");return x.result;
 }
 verifyAllocation(await get("/deployments?per_page=1"));
 const settings=summarize(await get("/settings"));
 const health=await json(await fetcher(ORIGIN+"/health",{method:"GET",headers:{accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)}),65536);
 need(health?.status==="ok"&&health.product_version==="2.0.0"&&health.configured_source_sha===SOURCE&&health.legacy_backend==="not_configured","health_mismatch");
 verifyAllocation(await get("/deployments?per_page=1"));
 return {complete:true,source_sha:SOURCE,active_version:ACTIVE,allocation_unchanged:true,settings,mutated:false,scope:"current_combined_script_version_settings_not_attributed_to_active_or_historical_version"};
}
export async function selfTest(){
 const creds={account:"a".repeat(32),token:"fixture-secret"},allocation={deployments:[{id:DEPLOYMENT,versions:[{version_id:ACTIVE,percentage:100}]}]};
 const settings={observability:{enabled:false,head_sampling_rate:0.1,logs:{enabled:false,invocation_logs:false,persist:false,redact_query_string:true,destinations:["private-destination"]}},logpush:false,tail_consumers:[]};
 const health={status:"ok",product_version:"2.0.0",configured_source_sha:SOURCE,legacy_backend:"not_configured"};
 function mock({changed=false,secondChanged=false,badHealth=false,settingsStatus=200,raw=null}={}){
  let reads=0;const calls=[];return {calls,fetcher:async(url,o)=>{calls.push(url);assert.equal(o.method,"GET");assert.equal(o.redirect,"error");
   if(url===ORIGIN+"/health"){assert.equal(o.headers.authorization,undefined);return Response.json(badHealth?{}:health);}
   assert(url.startsWith("https://api.cloudflare.com/client/v4/accounts/"+creds.account+"/workers/scripts/"+WORKER+"/"));
   assert.equal(o.headers.authorization,"Bearer "+creds.token);
   if(url.endsWith("/settings"))return raw!==null?new Response(raw):Response.json({success:true,result:settings},{status:settingsStatus});
   assert(url.endsWith("/deployments?per_page=1"));reads++;return Response.json({success:true,result:(changed||secondChanged&&reads===2)?{deployments:[]}:allocation});
  }};
 }
 assert.deepEqual(parseGrant(GRANT),GRANT);assert.throws(()=>parseGrant({...GRANT,extra:true}));assert.throws(()=>parseGrant({...GRANT,request_id:"old"}));
 let m=mock(),r=await inspect(creds,m.fetcher);assert.equal(m.calls.length,4);assert.equal(r.settings.observability_enabled,false);assert.equal(r.settings.redact_query_string,true);assert.equal(r.settings.has_log_destinations,true);assert(!JSON.stringify(r).includes("private-destination")&&!JSON.stringify(r).includes(creds.token));
 assert.equal(summarize({}).observability_enabled,null);assert.equal(summarize({observability:{enabled:"false",head_sampling_rate:2}}).head_sampling_rate,null);
 m=mock({changed:true});await assert.rejects(inspect(creds,m.fetcher),/allocation_changed/);assert.equal(m.calls.length,1);
 m=mock({secondChanged:true});await assert.rejects(inspect(creds,m.fetcher),/allocation_changed/);
 m=mock({badHealth:true});await assert.rejects(inspect(creds,m.fetcher),/health_mismatch/);
 m=mock({settingsStatus:403});await assert.rejects(inspect(creds,m.fetcher),/http_403/);
 m=mock({raw:"x".repeat(1048577)});await assert.rejects(inspect(creds,m.fetcher),/response_limit/);
 m=mock({raw:"not json"});await assert.rejects(inspect(creds,m.fetcher),/response_json/);
 await assert.rejects(inspect({account:"bad",token:creds.token},()=>{throw Error("must not fetch");}),/credential_unavailable/);
 console.log("E8 observability settings fixtures PASS");
}
async function main(){
 if(process.argv[2]==="--self-test"){await selfTest();return;}
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1","context_denied");
 parseGrant(JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8")));
 console.log(JSON.stringify({e8_observability_settings:await inspect({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN})}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{const code=/^(?:http_[1-5][0-9]{2}|grant_denied|context_denied|settings_shape|response_missing|response_limit|response_json|allocation_changed|credential_unavailable|scope_denied|provider_rejected|health_mismatch)$/.test(e?.message||"")?e.message:"inspection_failed";console.error(JSON.stringify({e8_observability_settings:{complete:false,reason:code,mutated:false}}));process.exitCode=1;});
