// E8 read-only GraphQL schema metadata, no account data or request paths.
// https://developers.cloudflare.com/analytics/graphql-api/features/discovery/introspection/
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
export const GRANT=Object.freeze({operation:"staging_metrics_schema",request_id:"e8-metrics-schema-20261205"});
const endpoint="https://api.cloudflare.com/client/v4/graphql";
const names=Object.freeze({dimensions:"AccountWorkersInvocationsAdaptiveDimensions",filters:"AccountWorkersInvocationsAdaptiveFilter_InputObject",quantiles:"AccountWorkersInvocationsAdaptiveQuantiles"});
// Fixed query: only public type/field names, no viewer, account identifiers,
// analytics records, customer URLs or dynamic GraphQL operations.
export const query="query E8MetricsSchema { dimensions: __type(name: \""+names.dimensions+"\") { name kind fields { name } } filters: __type(name: \""+names.filters+"\") { name kind inputFields { name } } quantiles: __type(name: \""+names.quantiles+"\") { name kind fields { name } } }";
const need=(v,code)=>{if(!v)throw Error(code);};
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
export function parseGrant(q){need(object(q)&&Object.keys(q).sort().join(",")==="operation,request_id"&&Object.entries(GRANT).every(([k,v])=>q[k]===v),"grant_denied");return q;}
function fields(data,key,input=false){
 const v=data?.[key],list=v?.[input?"inputFields":"fields"];
 need(v?.name===names[key]&&v.kind===(input?"INPUT_OBJECT":"OBJECT")&&Array.isArray(list)&&list.length>0&&list.length<=1024,"schema_shape");
 const result=new Set();
 for(const x of list){need(typeof x?.name==="string"&&/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(x.name)&&!result.has(x.name),"schema_shape");result.add(x.name);}
 return result;
}
const routeNames=Object.freeze(["path","requestPath","clientRequestPath","httpRequestPath","urlPath","route","routeName","httpRoute","requestRoute","requestUrl","clientRequestURI","url"]);
export function summarize(d){
 need(object(d)&&(!Object.hasOwn(d,"errors")||Array.isArray(d.errors)&&d.errors.length===0)&&object(d.data),"graphql_rejected");
 const dims=fields(d.data,"dimensions"),filters=fields(d.data,"filters",true),q=fields(d.data,"quantiles");
 const matched=routeNames.filter(n=>dims.has(n)||filters.has(n));
 // Flag unexpected possible routing dimensions without publishing arbitrary names.
 const routeLike=x=>/(path|route|uri|url)/i.test(x);
 const unexpected=[...new Set([...dims,...filters])].filter(x=>routeLike(x)&&!routeNames.includes(x)&&!routeNames.some(n=>x.startsWith(n+"_")));
 const supported=matched.filter(n=>dims.has(n)&&filters.has(n));
 return {complete:true,dimension_count:dims.size,filter_count:filters.size,quantile_count:q.size,
  route_dimension_candidates:matched.filter(n=>dims.has(n)),route_filter_candidates:matched.filter(n=>filters.has(n)),
  route_dimension_and_filter_candidates:supported,unclassified_route_like_count:unexpected.length,
  script_name_dimension:dims.has("scriptName"),script_version_dimension:dims.has("scriptVersion"),
  http_status_dimension:dims.has("httpResponseStatus"),event_type_dimension:dims.has("eventType"),
  cpu_p50:q.has("cpuTimeP50"),cpu_p99:q.has("cpuTimeP99"),memory_p50:q.has("memoryUsageBytesP50"),memory_p99:q.has("memoryUsageBytesP99"),
  route_attribution_capability:supported.length>0?"candidate_requires_scoped_data_validation":matched.length||unexpected.length?"inconclusive":"no_route_like_field_in_inspected_types",
  schema_only:true,account_data_read:false,mutated:false};
}
export async function inspect(token,fetcher=fetch){
 need(typeof token==="string"&&token.trim(),"credential_unavailable");
 const r=await fetcher(endpoint,{method:"POST",headers:{authorization:"Bearer "+token,accept:"application/json","content-type":"application/json"},body:JSON.stringify({query}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("http_"+r.status);}
 need(r.body,"response_missing");const reader=r.body.getReader(),chunks=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>262144){await reader.cancel();throw Error("response_limit");}chunks.push(value);}}
 finally{reader.releaseLock();}
 let d;try{d=JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("response_json");}
 return summarize(d);
}
export async function selfTest(){
 const fixture=(dimensions=["scriptName","scriptVersion","eventType","httpResponseStatus"],filters=["scriptName","scriptVersion"],quantiles=["cpuTimeP50","cpuTimeP99","memoryUsageBytesP50","memoryUsageBytesP99"])=>({data:Object.fromEntries([["dimensions",dimensions],["filters",filters],["quantiles",quantiles]].map(([k,arr])=>[k,{name:names[k],kind:k==="filters"?"INPUT_OBJECT":"OBJECT",[k==="filters"?"inputFields":"fields"]:arr.map(name=>({name}))}]))});
 assert.deepEqual(parseGrant(GRANT),GRANT);assert.throws(()=>parseGrant({...GRANT,extra:1}),/grant_denied/);
 const n=summarize(fixture());assert.equal(n.route_attribution_capability,"no_route_like_field_in_inspected_types");assert.equal(n.memory_p99,true);
 assert.equal(summarize(fixture(["requestPath"],["requestPath"])).route_attribution_capability,"candidate_requires_scoped_data_validation");
 assert.equal(summarize(fixture(["requestPath"],["scriptName"])).route_attribution_capability,"inconclusive");
 const x=summarize(fixture(["unexpectedRouteField"],["scriptName"]));assert.equal(x.unclassified_route_like_count,1);assert(!JSON.stringify(x).includes("unexpectedRouteField"));
 assert.throws(()=>summarize({...fixture(),errors:[{message:"DO_NOT_PRINT"}]}),/graphql_rejected/);
 assert.throws(()=>summarize({data:{...fixture().data,filters:null}}),/schema_shape/);
 assert.throws(()=>summarize(fixture(["scriptName","scriptName"])),/schema_shape/);
 const actual=await inspect("fixture-secret",async(url,o)=>{assert.equal(url,endpoint);assert.equal(o.method,"POST");assert.equal(o.redirect,"error");assert.deepEqual(JSON.parse(o.body),{query});assert(!/viewer|accounts|mutation/.test(query));return Response.json(fixture());});assert.equal(actual.complete,true);
 await assert.rejects(()=>inspect("",async()=>{throw Error("unexpected network");}),/credential_unavailable/);
 await assert.rejects(()=>inspect("fixture",async()=>new Response("DO_NOT_PRINT",{status:403})),/http_403/);
 await assert.rejects(()=>inspect("fixture",async()=>new Response("x".repeat(262145))),/response_limit/);
 console.log("E8 metrics schema self-test: 12/12");
}
async function main(){
 if(process.argv[2]==="--self-test"){await selfTest();return;}
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1","context_denied");
 parseGrant(JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8")));
 const r=await inspect(process.env.CLOUDFLARE_API_TOKEN);console.log(JSON.stringify({e8_metrics_schema:r}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{const code=/^(?:grant_denied|context_denied|credential_unavailable|http_[0-9]{3}|response_missing|response_limit|response_json|graphql_rejected|schema_shape)$/.test(e?.message||"")?e.message:"schema_inspection_failed";console.error(JSON.stringify({e8_metrics_schema:{complete:false,reason:code,mutated:false}}));process.exitCode=1;});
