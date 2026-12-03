// Read-only historical diagnostic of the third live trial. Fixed worker/time window;
// export only known route/status/version counts, never request URLs, headers or logs.
import {readFileSync} from "node:fs";
import {fileURLToPath,pathToFileURL} from "node:url";
import {cloud} from "./legacy-update.mjs";
import {refreshPreview} from "./original-policy-upload.mjs";
import {inspectTrialMetadata} from "./cron-trial-preflight.mjs";
const need=(v,c)=>{if(!v)throw Error(c);};
export const auditGrant=Object.freeze({operation:"cron_http_audit",request_id:"original-cron-http-audit-20261203"});
const name="znect-ci-bridge",origin="https://znect-ci-bridge.znect699.workers.dev";
export const window=Object.freeze({from:Date.parse("2026-12-03T20:19:34.000Z"),to:Date.parse("2026-12-03T20:19:42.000Z")});
export const restoredLease=Object.freeze({deployment:"776cacbe-ac0d-4264-8d15-faffc1795c45",version:refreshPreview.baseline_version});
const routes=new Set(["/health","/api/v1/projects","/mcp","/internal/relay-policy-status"]);
export function parseHttpAudit(q){
 need(q&&typeof q==="object"&&!Array.isArray(q)&&Object.keys(q).length===2&&q.operation===auditGrant.operation&&q.request_id===auditGrant.request_id,"cron_audit_grant_denied");return q;
}
export function summarizeHttpEvidence(result){
 const rows=result?.events?.events;need(Array.isArray(rows)&&rows.length<=50,"cron_audit_shape");
 const counts=new Map();let incomplete=0,ignored=0;
 for(const e of rows){
  const w=e?.["$workers"],m=e?.["$metadata"];
  if(!Number.isSafeInteger(e?.timestamp)||e.timestamp<window.from||e.timestamp>window.to||w?.scriptName!==name||w.eventType!=="fetch"||w.preview||w.truncated===true){ignored++;continue;}
  const version=w.scriptVersion?.id===restoredLease.version?"old":w.scriptVersion?.id===refreshPreview.uploaded_version?"candidate":"other";
  const request=w.event?.request,response=w.event?.response;
  let path=request?.path;
  if(typeof path!=="string"){try{const u=new URL(request?.url??m?.url??"");if(u.origin!==origin){ignored++;continue;}path=u.pathname;}catch{incomplete++;continue;}}
  if(!routes.has(path)){ignored++;continue;}
  const status=response?.status??m?.statusCode;
  if(!Number.isInteger(status)||status<100||status>599){incomplete++;continue;}
  const key=version+"|"+path+"|"+status;
  counts.set(key,(counts.get(key)??0)+1);
 }
 return {route_counts:[...counts].sort((a,b)=>a[0].localeCompare(b[0])).map(([k,count])=>{const [version,route,status]=k.split("|");return {version,route,status:Number(status),count};}),incomplete,ignored,limit_reached:rows.length===50,attribution:"aggregate_not_individual_probe"};
}
export async function auditHttp(credentials,fetcher=fetch){
 need(/^[a-f0-9]{32}$/i.test(credentials.account||"")&&typeof credentials.token==="string"&&credentials.token.length>0,"cron_audit_credentials");
 const filter=(key,value)=>({key,value,type:"string",operation:"eq"});
 const body={queryId:"cibridge-cron-http-audit",timeframe:window,dry:true,limit:50,view:"events",parameters:{filters:[filter("$workers.scriptName",name),filter("$workers.eventType","fetch")],filterCombination:"and"}};
 const r=await fetcher("https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers/observability/telemetry/query",{method:"POST",headers:{Authorization:"Bearer "+credentials.token,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(body),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
 if(!r.ok){await r.body?.cancel();throw Error("cron_audit_http_"+r.status);}
 const chunks=[];let n=0;for await(const chunk of r.body){n+=chunk.length;need(n<=1000000,"cron_audit_limit");chunks.push(chunk);}
 const d=JSON.parse(Buffer.concat(chunks).toString("utf8"));need(d.success===true,"cron_audit_rejected");
 return summarizeHttpEvidence(d.result);
}
async function main(){
 parseHttpAudit(JSON.parse(readFileSync(fileURLToPath(new URL("../../../../.github/znect-cloudflare-request.json",import.meta.url)),"utf8")));
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push","cron_audit_context");
 const creds={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},get=cloud(creds);
 await inspectTrialMetadata(p=>get(p),restoredLease);
 const evidence=await auditHttp(creds);
 await inspectTrialMetadata(p=>get(p),restoredLease);
 console.log(JSON.stringify({cron_http_audit:{...evidence,old_restored:true,mutated:false}}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("CRON HTTP AUDIT FAILED: "+(/^cron_audit_[a-z0-9_]+$/.test(e?.message||"")?e.message:"audit_rejected"));process.exitCode=1;});
