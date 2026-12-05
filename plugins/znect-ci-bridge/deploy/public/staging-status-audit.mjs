// Bounded aggregate fallback when historical invocation events are unavailable.
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
import {scope} from "./staging-metrics-audit.mjs";
const endpoint="https://api.cloudflare.com/client/v4/graphql";
const versions=new Map([["de7d4767-3dd0-4351-957e-356fc1ee45ea","baseline"],["888f58f1-de3c-4464-a51e-f8dabf3e78d0","trial"]]);
const statuses=new Set(["success","ok","scriptThrewException","exceededCpu","exceededMemory","internalError","canceled","cancelled","responseStreamDisconnected","responseStreamError","unknown","exceededSubrequests","clientDisconnected"]);
const finite=x=>typeof x==="number"&&Number.isFinite(x)&&x>=0;
const unavailable=reason=>({available:false,reason,groups:[]});
export function queryFor(kind,account){
 if(!["status","version_status"].includes(kind)||!/^[a-f0-9]{32}$/i.test(account||""))throw Error("scope_denied");
 return {query:"query E8Status($accountTag: string, $start: string, $end: string, $scriptName: string) { viewer { accounts(filter: {accountTag: $accountTag}) { workersInvocationsAdaptive(limit: 100, filter: {scriptName: $scriptName, datetime_geq: $start, datetime_leq: $end}) { dimensions { scriptName status "+(kind==="version_status"?"scriptVersion":"")+" } sum { requests errors subrequests } quantiles { cpuTimeP50 cpuTimeP99 } } } } }",variables:{accountTag:account,start:scope.from,end:scope.to,scriptName:scope.worker}};
}
export function summarize(kind,data){
 if(!["status","version_status"].includes(kind))throw Error("scope_denied");
 if(data?.errors!=null&&(!Array.isArray(data.errors)||data.errors.length))return unavailable("graphql_rejected");
 const a=data?.data?.viewer?.accounts;
 if(!Array.isArray(a)||a.length!==1)return unavailable("account_shape");
 const rows=a[0]?.workersInvocationsAdaptive;
 if(!Array.isArray(rows)||rows.length===0||rows.length>100)return unavailable("no_bounded_groups");
 const groups=[],seen=new Set();let unknown=0,total=0;
 for(const row of rows){
  const d=row?.dimensions,s=row?.sum,q=row?.quantiles;
  if(d?.scriptName!==scope.worker||typeof d.status!=="string"||!Number.isSafeInteger(s?.requests)||s.requests<=0||!Number.isSafeInteger(s.errors)||s.errors<0||s.errors>s.requests||!Number.isSafeInteger(s.subrequests)||s.subrequests<0||!finite(q?.cpuTimeP50)||!finite(q?.cpuTimeP99)||q.cpuTimeP99<q.cpuTimeP50)return unavailable("invalid_group");
  const status=statuses.has(d.status)?d.status:"other";
  const version=kind==="version_status"?versions.get(d.scriptVersion)??"other":null;
  if(status==="other"||version==="other")unknown++;
  const key=String(version)+"|"+status;
  if(seen.has(key))return unavailable("duplicate_or_unknown_group");seen.add(key);total+=s.requests;
  if(!Number.isSafeInteger(total))return unavailable("invalid_total");
  groups.push({version,status,requests:s.requests,errors:s.errors,subrequests:s.subrequests,cpu_p50_us:q.cpuTimeP50,cpu_p99_us:q.cpuTimeP99});
 }
 return {available:true,reason:null,requests:total,groups,unknown_groups:unknown,limit_reached:rows.length===100};
}
export async function collect(kind,{account,token},fetcher=fetch){
 const body=queryFor(kind,account);
 if(typeof token!=="string"||!token.trim())return unavailable("credential_unavailable");
 try{
  const r=await fetcher(endpoint,{method:"POST",headers:{authorization:"Bearer "+token,accept:"application/json","content-type":"application/json"},body:JSON.stringify(body),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(!r.ok){await r.body?.cancel();return unavailable("http_"+r.status);}
  let n=0;const chunks=[];for await(const c of r.body){n+=c.byteLength;if(n>131072)return unavailable("response_limit");chunks.push(c);}
  return summarize(kind,JSON.parse(Buffer.concat(chunks).toString("utf8")));
 }catch{return unavailable("transport_or_parse_failure");}
}
async function selfTest(){
 const account="a".repeat(32),row={dimensions:{scriptName:scope.worker,status:"success",scriptVersion:"888f58f1-de3c-4464-a51e-f8dabf3e78d0"},sum:{requests:3,errors:0,subrequests:7},quantiles:{cpuTimeP50:200,cpuTimeP99:900}};
 const fixture=(...rows)=>({data:{viewer:{accounts:[{workersInvocationsAdaptive:rows}]}}});
 assert.equal(queryFor("status",account).variables.scriptName,scope.worker);
 assert(queryFor("version_status",account).query.includes("scriptVersion"));
 assert.throws(()=>queryFor("arbitrary",account));
 assert.throws(()=>queryFor("status","bad"));
 assert.equal(summarize("status",fixture(row)).requests,3);
 assert.equal(summarize("version_status",fixture(row)).groups[0].version,"trial");
 assert.equal(summarize("status",fixture(row,row)).reason,"duplicate_or_unknown_group");
 assert.equal(summarize("status",fixture({...row,sum:{...row.sum,errors:4}})).reason,"invalid_group");
 assert.equal(summarize("status",fixture({...row,dimensions:{...row.dimensions,scriptName:"foreign"}})).reason,"invalid_group");
 assert.equal(summarize("status",fixture()).available,false);
 const unknown=summarize("version_status",fixture({...row,dimensions:{...row.dimensions,scriptVersion:"secret",status:"secret"}}));assert.equal(unknown.unknown_groups,1);assert(!JSON.stringify(unknown).includes("secret"));
 assert.equal(summarize("status",{errors:[{message:"secret"}]}).reason,"graphql_rejected");
 const creds={account,token:"fixture"};
 assert.equal((await collect("status",creds,async(url,o)=>{assert.equal(url,endpoint);assert.equal(o.redirect,"error");return Response.json(fixture(row));})).available,true);
 assert.equal((await collect("status",creds,async()=>new Response("secret",{status:403}))).reason,"http_403");
 assert.equal((await collect("status",creds,async()=>new Response("x".repeat(131073)))).reason,"response_limit");
 console.log("E8 status audit fixtures PASS");
}
async function main(){
 if(process.argv[2]==="--self-test"){await selfTest();return;}
 if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REPOSITORY!=="Znect-god/znect-all-plugins"||process.env.GITHUB_REF!=="refs/heads/ci-bridge-2.0"||process.env.GITHUB_EVENT_NAME!=="push"||process.env.GITHUB_RUN_ATTEMPT!=="1")throw Error("context_denied");
 const credentials={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN};
 const status=await collect("status",credentials),version_status=await collect("version_status",credentials);
 console.log(JSON.stringify({e8_status_audit:{status,version_status,attribution:"historical_aggregate_not_route_or_individual_request",mutated:false}}));
 if(!status.available)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error("E8 status audit rejected");process.exitCode=1;});
