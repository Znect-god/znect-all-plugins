// E9.5 direct authorized binary client, full transfer only (Node 22+).
// Uses the existing Web REST routes; no provider credentials, redirects or new grants.
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {privateFileSink} from "./observed-log-client.mjs";
import {parseUniqueJson} from "./report-json.mjs";

const MAX=3000000000, MiB=1024*1024;
const ID=/^[a-z0-9][a-z0-9-]{1,62}$/, HEX=/^[a-f0-9]{64}$/;
const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
export class ArtifactClientError extends Error{
 constructor(code,retryAfter=null){super(code);this.name="ArtifactClientError";this.code=code;this.retryAfter=retryAfter;}
}
const deny=(code,retryAfter=null)=>{throw new ArtifactClientError(code,retryAfter);};
function target(origin,scope){
 let u;try{u=new URL(origin);}catch{deny("invalid_origin");}
 if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash)deny("invalid_origin");
 if(!record(scope)||typeof scope.projectId!=="string"||typeof scope.connectionId!=="string"||!ID.test(scope.projectId)||!ID.test(scope.connectionId))deny("invalid_scope");
 const q=new URLSearchParams({project_id:scope.projectId,connection_id:scope.connectionId});
 const suffix="?"+q.toString();
 if(scope.provider==="circleci"){
  const {jobId,artifactPath,execution}=scope;
  if(typeof jobId!=="string"||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(jobId)||typeof artifactPath!=="string"||!artifactPath||artifactPath.length>512||!artifactPath.isWellFormed()||artifactPath.split("/").some(p=>!p||p==="."||p==="..")||/[\\\x00-\x1f\x7f]/.test(artifactPath)||/(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(artifactPath)||!(execution===null||int(execution,0,10000)))deny("invalid_scope");
  const base="/api/v1/jobs/"+jobId;
  q.set("artifact_path",artifactPath);if(execution!==null)q.set("execution",String(execution));
  return {origin:u.origin,descriptor:base+"/artifacts"+suffix+"&download_info=descriptor-v1",download:base+"/artifact-download?"+q.toString()};
 }
 if(scope.provider==="github-actions"&&int(scope.runId,1,Number.MAX_SAFE_INTEGER)&&int(scope.artifactId,1,Number.MAX_SAFE_INTEGER)){
  const id="gha-artifact:"+scope.runId+":"+scope.artifactId,base="/api/v1/github-actions/artifacts/"+id;
  return {origin:u.origin,descriptor:base+"/descriptor"+suffix,download:base+"/download"+suffix,id};
 }
 deny("invalid_scope");
}
const discard=r=>{try{void r.body?.cancel().catch(()=>{});}catch{}};
function wait(p,signal,late=()=>{}){
 return new Promise((ok,no)=>{
  let done=false;
  const abort=()=>{if(done)return;done=true;signal.removeEventListener("abort",abort);no(new ArtifactClientError("cancelled_or_deadline"));};
  signal.addEventListener("abort",abort,{once:true});if(signal.aborted)abort();
  Promise.resolve(p).then(x=>{if(done){try{late(x);}catch{}return;}done=true;signal.removeEventListener("abort",abort);ok(x);},e=>{if(done)return;done=true;signal.removeEventListener("abort",abort);no(e);});
 });
}
async function readMetadata(response,signal,token){
 if(!/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type")??"")||!response.body){discard(response);deny("invalid_metadata");}
 const reader=response.body.getReader(),buffer=new Uint8Array(120000);let used=0,ended=false;
 try{
  for(;;){const r=await wait(reader.read(),signal);if(r.done){ended=true;break;}if(!(r.value instanceof Uint8Array)||r.value.byteLength>buffer.length-used)deny("metadata_limit");buffer.set(r.value,used);used+=r.value.byteLength;}
  let raw;try{raw=new TextDecoder("utf-8",{fatal:true}).decode(buffer.subarray(0,used));}catch{deny("invalid_metadata");}
  if(raw.includes(token))deny("credential_echo");
  // Descriptor identity and capability fields must never use JSON.parse's
  // last-value-wins policy. Check decoded member names and values too: an
  // escaped synthetic credential is the same string, not a different value.
  try{return parseUniqueJson(raw,(key,value)=>{
   if(key.includes(token)||typeof value==="string"&&value.includes(token))deny("credential_echo");
   return value;
  });}catch(e){if(e instanceof ArtifactClientError)throw e;deny("invalid_metadata");}
 }finally{if(!ended)try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}
}
const scopeMatches=(v,s)=>record(v)&&v.read_only===true&&v.data_trust==="untrusted_ci_output"&&v.project_id===s.projectId&&v.connection_id===s.connectionId;
const catalogCap=cap=>{
 const p=cap?.diagnostic_protocol,c=p?.artifact_catalog_v2;
 if(!Array.isArray(p?.artifact_catalog_versions)||!p.artifact_catalog_versions.includes(2))return false;
 if(c?.max_observed_rows!==1000||c.max_page_rows!==40||c.stateless_refetch!==true||c.snapshot_required_for_continuation!==true)deny("invalid_catalog_capability");
 return true;
};
function descriptorPage(v,scope,route){
 const d=v?.artifact_transfer;
 if(!scopeMatches(v,scope)||v.job_id!==scope.jobId||v.response_truncated===true||d?.format!=="descriptor-v1"||d.method!=="GET"||d.route_template!==route||d.availability!=="not_checked"||d.catalog_completeness!=="not_verified"||d.requires_separately_verified_web_access!==true||d.raw_binary_in_mcp!==false||!Array.isArray(d.candidates)||!Array.isArray(v.artifacts))deny("invalid_descriptor");
 return d;
}
function exactDescriptor(rows,candidates,scope,pin){
 const matches=candidates.filter(x=>x?.artifact_path===scope.artifactPath&&(scope.execution===null||x.execution===scope.execution));
 const inventory=rows.filter(x=>x?.path===scope.artifactPath&&(scope.execution===null||x.execution===scope.execution));
 if(matches.length!==1||matches[0].execution!==scope.execution||inventory.length!==1||(inventory[0].execution??null)!==scope.execution)deny("artifact_identity_mismatch");
 const size=matches[0].size_bytes;
 if(size!==null&&!int(size,0,MAX)||(inventory[0].size??null)!==size)deny("invalid_descriptor");
 if(pin&&(inventory[0].id!==pin.artifact_id||size!==pin.size_bytes))deny("artifact_catalog_pin_mismatch");
 return size;
}
async function pagedDescriptor(metadata,path,scope,route,pin){
 let prior=null,offset=0;
 const rows=[],candidates=[],ids=new Set(),limit=40;
 for(let page=0;page<25;page++){
  const query=new URLSearchParams({catalog_version:"2",catalog_limit:String(limit),catalog_offset:String(offset)});
  if(prior)query.set("catalog_snapshot",prior.snapshot);
  const v=await metadata(path+"&"+query.toString()),d=descriptorPage(v,scope,route),c=v.artifact_catalog;
  if(!record(c)||c.format!=="artifact-catalog-v2"||!HEX.test(c.snapshot??"")||c.offset!==offset||c.page_limit!==limit||
   !int(c.observed_total,0,1000)||!int(c.source_observed_rows,0,1000)||!int(c.excluded_rows,0,1000)||
   c.source_observed_rows!==c.observed_total+c.excluded_rows||offset>c.observed_total||(offset===c.observed_total&&offset!==0)||
   v.artifacts.length!==Math.min(limit,c.observed_total-offset)||d.candidates.length>v.artifacts.length||
   c.end_offset!==offset+v.artifacts.length||c.next_offset!==(c.end_offset<c.observed_total?c.end_offset:null)||
   c.stateless_refetch!==true||c.selection_authority!==false||c.provider_catalog_complete!==false||
   typeof c.provider_pagination_verified!=="boolean"||
   c.coverage!==(c.provider_pagination_verified?"provider_pagination_end_observed":"provider_response_observed"))deny("invalid_catalog_page");
  if(prior&&(c.snapshot!==prior.snapshot||c.observed_total!==prior.observed_total||c.source_observed_rows!==prior.source_observed_rows||c.excluded_rows!==prior.excluded_rows||c.coverage!==prior.coverage))deny("restart_required");
  if(!c.provider_pagination_verified)deny("artifact_catalog_unverified");
  // Descriptor mode is part of the server snapshot domain. The independent
  // report pin is metadata-only (false); verify both domains after collection.
  if(pin&&c.excluded_rows!==0)deny("artifact_catalog_pin_mismatch");
  prior=c;
  for(const item of v.artifacts){
   if(!record(item)||typeof item.id!=="string"||!item.id||ids.has(item.id)||typeof item.path!=="string"||!item.path||
    (item.execution!==undefined&&!int(item.execution,0,10000))||(item.size!==undefined&&!int(item.size,0,Number.MAX_SAFE_INTEGER)))deny("invalid_catalog_page");
   ids.add(item.id);rows.push(item);
  }
  for(const candidate of d.candidates){
   const match=v.artifacts.filter(x=>x.path===candidate?.artifact_path&&(candidate.execution===null||x.execution===candidate.execution));
   if(match.length!==1||(match[0].execution??null)!==candidate.execution||(match[0].size??null)!==candidate.size_bytes)deny("invalid_descriptor");
   candidates.push(candidate);
  }
  if(c.next_offset===null){
   // Validate the catalog projection for ordinary downloads too. A stable
   // snapshot across pages is not proof that it binds the observed inventory.
   const integrityError=pin?"artifact_catalog_pin_mismatch":"artifact_catalog_integrity";
   if(rows.some(a=>Object.keys(a).some(k=>!["id","path","size","execution"].includes(k))))deny(integrityError);
   const sorted=[...rows].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:(a.execution??-1)-(b.execution??-1)||(a.id<b.id?-1:a.id>b.id?1:0));
   if(sorted.some((a,i)=>a!==rows[i]))deny(integrityError);
   const safe=rows.map(a=>({id:a.id,path:a.path,...(a.size===undefined?{}:{size:a.size}),...(a.execution===undefined?{}:{execution:a.execution})})),counts=new Map(),exactCounts=new Map();
   const coordinate=a=>JSON.stringify([a.path,a.execution??null]);
   for(const a of safe){counts.set(a.path,(counts.get(a.path)??0)+1);const k=coordinate(a);exactCounts.set(k,(exactCounts.get(k)??0)+1);}
   const visiblyEligible=a=>(a.size===undefined||a.size<=MAX)&&(a.execution===undefined?counts.get(a.path)===1:exactCounts.get(coordinate(a))===1);
   const descriptor=a=>[a.path,a.execution??null,a.size??null];
   const actual=candidates.map(a=>[a.artifact_path,a.execution,a.size_bytes]),present=new Set(actual.map(a=>JSON.stringify(a)));
   // Excluded provider rows may make an otherwise unique visible row
   // ineligible. We cannot infer hidden counts; verify exactly the visible
   // eligibility flags supplied by the descriptors and the producer digest.
   // With no exclusions, the entire descriptor projection is derivable.
   const expected=safe.filter(a=>visiblyEligible(a)&&(prior.excluded_rows===0||present.has(JSON.stringify(descriptor(a))))).map(descriptor);
   if(JSON.stringify(actual)!==JSON.stringify(expected))deny(integrityError);
   const projection=safe.map(a=>[a,present.has(JSON.stringify(descriptor(a)))]);
   const digest=descriptors=>createHash("sha256").update(JSON.stringify(["artifact-catalog-v2",scope.projectId,scope.connectionId,scope.jobId,true,prior.source_observed_rows,descriptors,projection])).digest("hex");
   if(digest(true)!==prior.snapshot||pin&&digest(false)!==pin.snapshot)deny(integrityError);
   return exactDescriptor(rows,candidates,scope,pin);
  }
  offset=c.next_offset;
 }
 deny("catalog_page_limit");
}
export async function collectArtifact({origin,scope,token,sink,fetcher=globalThis.fetch,signal,maxBytes=100*MiB,deadlineMs=120000,expectedSha256,allowUnverifiedDigest=false,expectedCircleCiCatalog}){
 let committed=false,response,reader,ended=false;
 try{
  if(typeof token!=="string"||token.length<16||token.length>512||/[\s\x00-\x1f\x7f]/.test(token))deny("invalid_web_credential");
  if(!int(maxBytes,0,MAX)||!int(deadlineMs,1,300000)||typeof allowUnverifiedDigest!=="boolean"||expectedSha256!==undefined&&(typeof expectedSha256!=="string"||!HEX.test(expectedSha256))||typeof fetcher!=="function"||!sink||!["write","commit","abort"].every(k=>typeof sink[k]==="function"))deny("invalid_client_options");
  if(typeof origin==="string"&&origin.includes(token))deny("credential_in_target");
 if(!record(scope))deny("invalid_scope");scope=Object.freeze({...scope});const t=target(origin,scope);
 const pin=record(expectedCircleCiCatalog)?Object.freeze({...expectedCircleCiCatalog}):expectedCircleCiCatalog;
 if(pin!==undefined&&(!record(pin)||Object.keys(pin).sort().join(",")!=="artifact_id,size_bytes,snapshot"||scope.provider!=="circleci"||typeof pin.artifact_id!=="string"||!pin.artifact_id||pin.artifact_id.length>1024||!HEX.test(pin.snapshot??"")||!int(pin.size_bytes,0,MAX)||!expectedSha256||allowUnverifiedDigest))deny("invalid_catalog_pin");
  for(const path of [t.descriptor,t.download]){const url=t.origin+path;if(url.includes(token)||decodeURIComponent(url).includes(token))deny("credential_in_target");}
  const stop=AbortSignal.any([AbortSignal.timeout(deadlineMs),...(signal?[signal]:[])]),deadline=performance.now()+deadlineMs;
  const check=()=>{if(stop.aborted||performance.now()>=deadline)deny("cancelled_or_deadline");};
  async function get(path,accept){
   check();const url=t.origin+path;let r;
   if(url.includes(token)||decodeURIComponent(url).includes(token))deny("credential_in_target");
   try{r=await wait(fetcher(url,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:accept},redirect:"error",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:stop}),stop,discard);}catch(e){if(e instanceof ArtifactClientError)throw e;deny("network_or_tls_failure");}
   try{check();if(r.redirected||(r.url&&r.url!==url))deny("unexpected_response_origin");if(r.status===200)return r;
    if(r.status===429){const retry=r.headers.get("retry-after");deny("rate_limited",retry!==null&&/^\d{1,5}$/.test(retry)?Number(retry):null);}
    if(r.status===401||r.status===403)deny("access_denied");if(r.status===409||r.status===206)deny("restart_required");deny("artifact_unavailable");
   }catch(e){discard(r);throw e;}
  }
  async function metadata(path){return readMetadata(await get(path,"application/json"),stop,token);}
  let size,digest=expectedSha256,digestSource=digest?"caller_trusted_sha256":null;
  if(scope.provider==="circleci"){
   const cap=await metadata("/api/v1/bridge"),a=cap?.artifact_download;
   if(cap?.service!=="znect-ci-bridge"||cap.product_version!=="2.0.0"||cap.active_mode!=="standard"||cap.client_authentication!=="verified_for_this_request"||cap.permissions!=="read-only"||a?.format!=="opaque-binary-v1"||a.method!=="GET"||a.route!=="/api/v1/jobs/{job_id}/artifact-download"||!int(a.max_bytes,0,MAX)||a.credentials_in_url!==false)deny("artifact_capability_unavailable");
   maxBytes=Math.min(maxBytes,a.max_bytes);
   if(catalogCap(cap))size=await pagedDescriptor(metadata,t.descriptor,scope,a.route,pin);
   else{if(pin)deny("artifact_catalog_unverified");const v=await metadata(t.descriptor),d=descriptorPage(v,scope,a.route);size=exactDescriptor(v.artifacts,d.candidates,scope);}
   if(!digest&&!allowUnverifiedDigest)deny("trusted_digest_required");
  }else{
   const v=await metadata(t.descriptor),d=v?.result;
   if(!scopeMatches(v,scope)||v.provider!=="github-actions"||d?.artifact_id!==t.id||d.format!=="github-zip-sha256-v1"||d.attempt!==null||d.job_id!==null||d.range_supported!==false||!int(d.size,22,MAX)||typeof d.sha256!=="string"||!HEX.test(d.sha256))deny("invalid_descriptor");
   size=d.size;if(digest&&digest!==d.sha256)deny("descriptor_digest_mismatch");digest=d.sha256;digestSource="authorized_provider_descriptor";
  }
  if(size!==null&&size>maxBytes)deny("artifact_size_limit");
  response=await get(t.download,"application/octet-stream");
  const totalHeader=response.headers.get("x-znect-artifact-size"),length=response.headers.get("content-length"),encoding=response.headers.get("content-encoding");
  if(response.headers.get("content-type")!=="application/octet-stream"||response.headers.has("content-range")||(encoding&&encoding.toLowerCase()!=="identity")||!totalHeader||!/^(?:0|[1-9]\d{0,9})$/.test(totalHeader))deny("invalid_binary_response");
  const total=Number(totalHeader);if(!int(total,0,maxBytes))deny("artifact_size_limit");
  if(size!==null&&total!==size||length!==null&&length!==String(total)||!response.body&&total!==0)deny("artifact_size_mismatch");
  const hash=createHash("sha256");let bytes=0;
  if(response.body){reader=response.body.getReader();for(;;){check();let r;try{r=await wait(reader.read(),stop);}catch(e){if(e instanceof ArtifactClientError)throw e;deny("artifact_stream_interrupted");}if(r.done){ended=true;break;}if(!(r.value instanceof Uint8Array)||r.value.byteLength>total-bytes)deny("artifact_size_mismatch");hash.update(r.value);sink.write(r.value);bytes+=r.value.byteLength;}}
  if(bytes!==total)deny("artifact_size_mismatch");
  const actual=hash.digest("hex");if(digest&&actual!==digest)deny("artifact_digest_mismatch");
  check();const receipt=Object.freeze({format:"cibridge-artifact-client-v1",provider:scope.provider,bytes,sha256:actual,digest_verified:Boolean(digest),digest_source:digestSource,artifact_scope:scope.provider==="github-actions"?"run_only_attempt_unverified":"job_path_execution",data_trust:"untrusted_ci_output",resumed:false,...(pin?{catalog_snapshot:pin.snapshot,artifact_id:pin.artifact_id}:{})});
  sink.commit(receipt);committed=true;return receipt;
 }catch(e){if(e instanceof ArtifactClientError)throw e;deny("artifact_collection_failed");}
 finally{if(reader){if(!ended)try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}else if(response&&!committed)discard(response);if(!committed)try{sink?.abort?.();}catch{}}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 let sink;
 try{
  if(process.argv.length!==4)deny("usage_config_json_and_new_output_path");
  const config=JSON.parse(readFileSync(process.argv[2],"utf8"));
  if(!record(config)||Object.keys(config).some(k=>!["origin","scope","maxBytes","deadlineMs","expectedSha256","allowUnverifiedDigest","expectedCircleCiCatalog"].includes(k)))deny("invalid_config");
  sink=privateFileSink(process.argv[3]);console.log(JSON.stringify(await collectArtifact({...config,token:process.env.ZNECT_WEB_TOKEN,sink})));
 }catch(e){sink?.abort();console.error(JSON.stringify({error:e instanceof ArtifactClientError?e.code:"artifact_collection_failed",retry_after:e instanceof ArtifactClientError?e.retryAfter:null}));process.exitCode=1;}
}
