// Non-mutating operator preflight for an authorized future live Cron trial.
import {readFileSync} from "node:fs";
import {fileURLToPath,pathToFileURL} from "node:url";
import {cloud,deployment,fingerprint,requireBaseline,client} from "./legacy-update.mjs";
import {refreshPreview,refreshGrant,grant as originalUpload} from "./original-policy-upload.mjs";
const need=(v,c)=>{if(!v)throw Error(c);};
export const oldLease=Object.freeze({deployment:"0d68b29d-4ef2-4617-acd8-de2d37f0f2bf",version:refreshPreview.baseline_version});
// Separate current read-only lease: historical trial/recovery pins remain untouched.
export const preflightLease=Object.freeze({deployment:"776cacbe-ac0d-4264-8d15-faffc1795c45",version:oldLease.version});
export const preflightGrant=Object.freeze({operation:"cron_trial_preflight",request_id:"original-cron-restored-preflight-20261203"});
const name="znect-ci-bridge",origin="https://znect-ci-bridge.znect699.workers.dev";
export function parseCronPreflight(q){
 need(q&&typeof q==="object"&&!Array.isArray(q)&&Object.keys(q).length===2&&q.operation===preflightGrant.operation&&q.request_id===preflightGrant.request_id,"cron_preflight_denied");return q;
}
export async function inspectTrialMetadata(get,lease=oldLease){
 requireBaseline(deployment(await get("/deployments?per_page=1")),lease);
 const [v,s,h,o,n,b,p]=await Promise.all([get("/versions?per_page=1"),get("/schedules"),get("/subdomain"),get("/versions/"+oldLease.version),get("/versions/"+refreshPreview.uploaded_version),get("/versions/"+originalUpload.uploaded_version),get("/versions/"+refreshGrant.uploaded_version)]);
 const fp=fingerprint(o),etag=b.resources?.script?.etag;
 need(v.items?.[0]?.id===refreshPreview.uploaded_version&&o.id===oldLease.version&&o.annotations?.["workers/tag"]==="f4c5af29b3acff735896c6674560b8fecb4126d1","cron_baseline_changed");
 for(const [x,id,message] of [[n,refreshPreview.uploaded_version,refreshGrant.request_id],[b,originalUpload.uploaded_version,undefined],[p,refreshGrant.uploaded_version,originalUpload.request_id]]){
  need(x.id===id&&x.annotations?.["workers/tag"]===refreshPreview.source_sha&&(!message||x.annotations?.["workers/message"]===message)&&fingerprint(x)===fp&&/^[a-f0-9]{64}$/i.test(etag||"")&&x.resources?.script?.etag===etag,"cron_candidate_changed");
 }
 need(s.schedules?.length===1&&s.schedules[0].cron==="* * * * *"&&h.enabled===true&&h.previews_enabled===true,"cron_routing_changed");
 requireBaseline(deployment(await get("/deployments?per_page=1")),lease);
 return {baseline_confirmed:true,candidate_confirmed:true,cron_unchanged:true};
}
export function eventEvidence(result,{from,to,version,published=false}){
 const rows=result?.events?.events;need(Array.isArray(rows)&&rows.length<=50,"cron_telemetry_shape");
 const matched=rows.filter(e=>{
  const w=e?.["$workers"],m=e?.["$metadata"];
  return e?.timestamp>=from&&e.timestamp<=to&&w?.scriptName===name&&w.scriptVersion?.id===version&&["cron","scheduled"].includes(w.eventType)&&!w.preview&&w.truncated!==true&&(!published||m?.message==="configured-private-relay: published"||e.source==="configured-private-relay: published");
 });
 return {matched_events:matched.length,version_confirmed:matched.length>0,scheduled_publication_observed:published&&matched.length>0,...(published&&matched.length?{first_publication_at:new Date(Math.min(...matched.map(e=>e.timestamp))).toISOString()}:{})};
}
export async function queryCron(credentials,{from,to,version,published=false},fetcher=fetch){
 need(/^[a-f0-9]{32}$/i.test(credentials.account||"")&&typeof credentials.token==="string"&&credentials.token.length>0,"cron_credentials_missing");
 need(Number.isSafeInteger(from)&&Number.isSafeInteger(to)&&to>from&&to-from<=900000&&[oldLease.version,refreshPreview.uploaded_version].includes(version),"cron_query_scope");
 const filter=(key,value)=>({key,value,type:"string",operation:"eq"});
 const body={queryId:"cibridge-cron-acceptance",timeframe:{from,to},dry:true,limit:50,view:"events",parameters:{filters:[filter("$workers.scriptName",name),filter("$workers.scriptVersion.id",version),{kind:"group",filterCombination:"or",filters:[filter("$workers.eventType","cron"),filter("$workers.eventType","scheduled")]}],filterCombination:"and"}};
 const r=await fetcher("https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers/observability/telemetry/query",{method:"POST",headers:{Authorization:"Bearer "+credentials.token,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(body),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
 if(!r.ok){await r.body?.cancel();throw Error("cron_telemetry_http_"+r.status);}
 let n=0;const chunks=[];for await(const chunk of r.body){n+=chunk.length;need(n<=1000000,"cron_telemetry_limit");chunks.push(chunk);}
 const d=JSON.parse(Buffer.concat(chunks).toString("utf8"));need(d.success===true,"cron_telemetry_rejected");
 return eventEvidence(d.result,{from,to,version,published});
}
async function main(){
 parseCronPreflight(JSON.parse(readFileSync(fileURLToPath(new URL("../../../../.github/znect-cloudflare-request.json",import.meta.url)),"utf8")));
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push","cron_context_denied");
 const credentials={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},get=cloud(credentials);
 const metadata=await inspectTrialMetadata(path=>get(path),preflightLease);
 const now=Date.now(),telemetry=await queryCron(credentials,{from:now-600000,to:now,version:preflightLease.version});
 await inspectTrialMetadata(path=>get(path),preflightLease);
 console.log(JSON.stringify({cron_trial_preflight:{...metadata,...telemetry,lease_rechecked:true,mutated:false}}));
 need(telemetry.version_confirmed,"cron_telemetry_no_versioned_event");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("CRON PREFLIGHT FAILED: "+(/^cron_[a-z0-9_]+$/.test(e?.message||"")?e.message:"preflight_rejected"));process.exitCode=1;});
