// Historical read-only E8 route attribution. Never emit raw events, URLs, identifiers or headers.
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
import {scope} from "./staging-metrics-audit.mjs";
const origin="https://"+scope.worker+".znect699.workers.dev";
const window=Object.freeze({from:Date.parse(scope.from),to:Date.parse(scope.to)});
const versions=Object.freeze({"de7d4767-3dd0-4351-957e-356fc1ee45ea":"baseline","888f58f1-de3c-4464-a51e-f8dabf3e78d0":"trial"});
const fixed=new Map([["/health","health"],["/public/session","session"],["/api/v1/projects","projects"],["/api/v1/runs","runs"],["/mcp","mcp"],["/artifact-transfer/ticket","ticket"],["/artifact-transfer/redeem","native_redeem"],["/api/v1/bridge","bridge"]]);
const uuid="[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
const jobPath=new RegExp("^/api/v1/jobs/"+uuid+"(?:/(artifacts|artifact-download))?$","i");
const runPath=new RegExp("^/api/v1/runs/"+uuid+"$","i");
const finite=n=>typeof n==="number"&&Number.isFinite(n)&&n>=0;
const unavailable=reason=>({available:false,reason,groups:[]});
function route(req,meta){
 let p=req?.path;
 const raw=req?.url??meta?.url;
 if(typeof raw==="string"){
  try{const u=new URL(raw);if(u.origin!==origin)return null;if(typeof p==="string"&&p!==u.pathname)return null;p=u.pathname;}catch{return null;}
 }
 if(typeof p!=="string"||p.length>256||!p.startsWith("/")||p.includes("?")||p.includes("#"))return null;
 const match=jobPath.exec(p);
 return fixed.get(p)??(match?match[1]??"job":runPath.test(p)?"run_detail":"other");
}
export function summarize(data){
 const rows=data?.events?.events;if(!Array.isArray(rows)||rows.length>100)return unavailable("invalid_shape");
 const groups=new Map(),seen=new Set();let ignored=0,duplicates=0,missing=0;
 for(const e of rows){
  const w=e?.["$workers"],meta=e?.["$metadata"];
  if(!Number.isSafeInteger(e?.timestamp)||e.timestamp<window.from||e.timestamp>window.to||w?.scriptName!==scope.worker||w.eventType!=="fetch"||w.truncated===true){ignored++;continue;}
  const version=Object.hasOwn(versions,w.scriptVersion?.id)?versions[w.scriptVersion.id]:null;if(!version){ignored++;continue;}
  const requestId=w.requestId;
  if(typeof requestId!=="string"||!requestId||requestId.length>256){missing++;continue;}
  const name=route(w.event?.request,meta);
  const method=w.event?.request?.method,status=w.event?.response?.status??meta?.statusCode,cpu=w.cpuTimeMs,wall=w.wallTimeMs;
  if(!name||!["GET","POST","DELETE","HEAD","OPTIONS"].includes(method)||!Number.isInteger(status)||status<100||status>599||!finite(cpu)||!finite(wall)){missing++;continue;}
  const identity=version+"|"+requestId;
  if(seen.has(identity)){duplicates++;continue;}seen.add(identity);
  const key=[version,name,method,status].join("|"),g=groups.get(key)??{version,route:name,method,status,count:0,cpu_ms_max:0,cpu_ms_sum:0,wall_ms_max:0};
  g.count++;g.cpu_ms_max=Math.max(g.cpu_ms_max,cpu);g.cpu_ms_sum+=cpu;g.wall_ms_max=Math.max(g.wall_ms_max,wall);groups.set(key,g);
 }
 const result=[...groups.values()].sort((a,b)=>b.cpu_ms_max-a.cpu_ms_max||a.route.localeCompare(b.route));
 return {available:result.length>0,reason:result.length?null:"no_attributable_events",rows_observed:rows.length,matched:seen.size,ignored,duplicates,missing,limit_reached:rows.length===100,groups:result};
}
export async function collect({account,token},fetcher=fetch){
 if(!/^[a-f0-9]{32}$/i.test(account||"")||typeof token!=="string"||!token.trim())return unavailable("credential_unavailable");
 const filter=(key,value)=>({key,value,type:"string",operation:"eq"});
 const body={queryId:"cibridge-e8-historical-route-audit",timeframe:window,dry:true,limit:100,view:"events",parameters:{filters:[filter("$workers.scriptName",scope.worker),filter("$workers.eventType","fetch")],filterCombination:"and"}};
 try{
  const r=await fetcher("https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/observability/telemetry/query",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(body),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(!r.ok){await r.body?.cancel();return unavailable("http_"+r.status);}
  const chunks=[];let n=0;for await(const chunk of r.body){n+=chunk.byteLength;if(n>2000000)return unavailable("response_limit");chunks.push(chunk);}
  const d=JSON.parse(Buffer.concat(chunks).toString("utf8"));if(d.success!==true)return unavailable("provider_rejected");
  return summarize(d.result);
 }catch{return unavailable("transport_or_parse_failure");}
}
async function selfTest(){
 const id="888f58f1-de3c-4464-a51e-f8dabf3e78d0";
 const e=(o={})=>({timestamp:window.from+1,"$workers":{scriptName:scope.worker,eventType:"fetch",scriptVersion:{id},requestId:"sensitive-id",cpuTimeMs:42,wallTimeMs:130,event:{request:{url:origin+"/artifact-transfer/redeem?token=secret",method:"POST",headers:{authorization:"secret"}},response:{status:200}},...o}});
 const fixture=(...events)=>({events:{events}});
 const good=summarize(fixture(e()));assert.equal(good.groups[0].route,"native_redeem");assert.equal(good.groups[0].cpu_ms_max,42);
 assert.equal(good.groups[0].version,"trial");assert(!JSON.stringify(good).includes("secret")&&!JSON.stringify(good).includes("sensitive-id"));
 assert.equal(summarize(fixture(e(),e())).duplicates,1);
 assert.equal(summarize(fixture(e({cpuTimeMs:null}))).missing,1);
 assert.equal(summarize(fixture(e({requestId:null}))).missing,1);
 assert.equal(summarize(fixture(e({scriptVersion:{id:"foreign"}}))).ignored,1);
 assert.equal(summarize(fixture(e({scriptVersion:{id:"__proto__"}}))).ignored,1);
 assert.equal(summarize(fixture({...e(),timestamp:window.to+1})).ignored,1);
 assert.equal(summarize(fixture(e({truncated:true}))).ignored,1);
 assert.equal(summarize(fixture(e({event:{request:{url:"https://evil.example/x",method:"GET"},response:{status:200}}}))).missing,1);
 assert.equal(summarize(fixture(e({event:{request:{url:origin+"/api/v1/jobs/12345678-1234-1234-1234-123456789abc/artifact-download?secret=x",method:"GET"},response:{status:206}}}))).groups[0].route,"artifact-download");
 assert.equal(summarize(fixture(e({event:{request:{url:origin+"/private-secret",method:"GET"},response:{status:200}}}))).groups[0].route,"other");
 assert.equal(summarize(fixture()).available,false);
 assert.equal(summarize(fixture(...Array(101).fill(e()))).reason,"invalid_shape");
 const creds={account:"a".repeat(32),token:"fixture"};
 const response=await collect(creds,async(url,o)=>{assert(url.endsWith("/workers/observability/telemetry/query"));assert.equal(o.redirect,"error");return Response.json({success:true,result:fixture(e())});});assert(response.available);
 assert.equal((await collect(creds,async()=>new Response("secret",{status:403}))).reason,"http_403");
 assert.equal((await collect(creds,async()=>{throw Error("secret");})).reason,"transport_or_parse_failure");
 console.log("E8 route audit fixtures PASS");
}
async function main(){
 if(process.argv[2]==="--self-test"){await selfTest();return;}
 if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REPOSITORY!=="Znect-god/znect-all-plugins"||process.env.GITHUB_REF!=="refs/heads/ci-bridge-2.0"||process.env.GITHUB_EVENT_NAME!=="push"||process.env.GITHUB_RUN_ATTEMPT!=="1")throw Error("context_denied");
 const result=await collect({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN});
 console.log(JSON.stringify({e8_route_audit:{...result,attribution:"observed_event_sample_not_complete_population",mutated:false}}));
 if(!result.available)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error("E8 route audit rejected");process.exitCode=1;});
