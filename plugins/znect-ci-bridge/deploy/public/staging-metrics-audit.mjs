// E8 read-only historical Cloudflare metrics, no provider build or deployment.
// Scope: exact isolated staging Worker and historical APK trial window.
// Source: https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/
// Memory: invocation-time isolate measurement, never per-request peak memory.
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
export const scope=Object.freeze({
 worker:"znect-ci-bridge-public-e6-oauth-staging",
 from:"2026-12-05T09:54:59Z",to:"2026-12-05T09:55:36Z"
});
const endpoint="https://api.cloudflare.com/client/v4/graphql";
const metrics=Object.freeze({cpu:["cpuTimeP50","cpuTimeP99"],memory:["memoryUsageBytesP50","memoryUsageBytesP99"]});
const num=x=>typeof x==="number"&&Number.isFinite(x)&&x>=0;
const unavailable=reason=>({available:false,reason,requests:null,p50:null,p99:null});
export function queryFor(kind,account){
 if(!Object.hasOwn(metrics,kind)||!/^[a-f0-9]{32}$/i.test(account||""))throw Error("scope_denied");
 return {query:"query E8Metrics($accountTag: string, $start: string, $end: string, $scriptName: string) { viewer { accounts(filter: {accountTag: $accountTag}) { workersInvocationsAdaptive(limit: 1, filter: {scriptName: $scriptName, datetime_geq: $start, datetime_leq: $end}) { sum { requests } quantiles { "+metrics[kind].join(" ")+" } } } } }",variables:{accountTag:account,start:scope.from,end:scope.to,scriptName:scope.worker}};
}
export function summarize(kind,data){
 if(!Object.hasOwn(metrics,kind))throw Error("scope_denied");
 if(data?.errors!=null&&(!Array.isArray(data.errors)||data.errors.length))return unavailable("graphql_rejected");
 const accounts=data?.data?.viewer?.accounts;
 if(!Array.isArray(accounts)||accounts.length!==1)return unavailable("account_shape");
 const rows=accounts[0]?.workersInvocationsAdaptive;
 if(!Array.isArray(rows)||rows.length!==1)return unavailable("no_single_aggregate");
 const row=rows[0],requests=row?.sum?.requests;
 if(!Number.isSafeInteger(requests)||requests<=0)return unavailable("no_observed_requests");
 const [p50,p99]=metrics[kind].map(k=>row?.quantiles?.[k]);
 if(!num(p50)||!num(p99)||p99<p50)return unavailable("quantiles_unavailable");
 return {available:true,reason:null,requests,p50,p99};
}
export async function collect(kind,{account,token},fetcher=fetch){
 const body=queryFor(kind,account);
 if(typeof token!=="string"||!token.trim())return unavailable("credential_unavailable");
 try{
  const response=await fetcher(endpoint,{method:"POST",headers:{authorization:"Bearer "+token,accept:"application/json","content-type":"application/json"},body:JSON.stringify(body),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(!response.ok){await response.body?.cancel();return unavailable("http_"+response.status);}
  let n=0;const chunks=[];
  for await(const chunk of response.body){n+=chunk.byteLength;if(n>65536)return unavailable("response_limit");chunks.push(chunk);}
  return summarize(kind,JSON.parse(Buffer.concat(chunks).toString("utf8")));
 }catch{return unavailable("transport_or_parse_failure");}
}
export async function selfTest(){
 const fixture=(requests,quantiles)=>({data:{viewer:{accounts:[{workersInvocationsAdaptive:[{sum:{requests},quantiles}]}]}}});
 const account="a".repeat(32),cpu={cpuTimeP50:10,cpuTimeP99:20},mem={memoryUsageBytesP50:1024,memoryUsageBytesP99:4096};
 assert.equal(queryFor("cpu",account).variables.scriptName,scope.worker);
 assert.throws(()=>queryFor("arbitrary",account));
 assert.throws(()=>queryFor("cpu","bad"));
 assert.deepEqual(summarize("cpu",fixture(4,cpu)),{available:true,reason:null,requests:4,p50:10,p99:20});
 assert.equal(summarize("memory",fixture(4,mem)).p99,4096);
 assert.equal(summarize("cpu",fixture(0,cpu)).available,false);
 assert.equal(summarize("cpu",fixture(4,{cpuTimeP50:null,cpuTimeP99:20})).available,false);
 assert.equal(summarize("cpu",fixture(4,{cpuTimeP50:30,cpuTimeP99:20})).available,false);
 assert.equal(summarize("cpu",{...fixture(4,cpu),errors:[{message:"secret"}]}).reason,"graphql_rejected");
 assert.equal(summarize("cpu",{data:{viewer:{accounts:[]}}}).available,false);
 assert.equal((await collect("cpu",{account,token:"test"},async(url,opts)=>{assert.equal(url,endpoint);assert.equal(opts.redirect,"error");return new Response(JSON.stringify(fixture(4,cpu)));})).available,true);
 assert.equal((await collect("memory",{account,token:"test"},async()=>new Response("secret",{status:403}))).reason,"http_403");
 assert.equal((await collect("memory",{account,token:"test"},async()=>new Response("x".repeat(65537)))).reason,"response_limit");
 assert.equal((await collect("memory",{account,token:"test"},async()=>{throw Error("secret");})).reason,"transport_or_parse_failure");
 console.log("E8 metrics audit self-test: 14/14");
}
async function main(){
 if(process.argv[2]==="--self-test"){await selfTest();return;}
 if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REPOSITORY!=="Znect-god/znect-all-plugins"||process.env.GITHUB_REF!=="refs/heads/ci-bridge-2.0"||process.env.GITHUB_EVENT_NAME!=="push"||process.env.GITHUB_RUN_ATTEMPT!=="1")throw Error("context_denied");
 const credentials={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN};
 const cpu=await collect("cpu",credentials),memory=await collect("memory",credentials);
 console.log(JSON.stringify({e8_metrics:{scope,cpu,memory,attribution:"worker_window_aggregate_not_exact_request_or_version",memory_semantics:"invocation_time_isolate_not_peak",mutated:false}}));
 if(!cpu.available||!memory.available)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error("E8 metrics audit rejected");process.exitCode=1;});
