// E9.5 direct authorized REST collector. Node 22+, no dependency or new server route.
// A trusted sink stages privately; only commit publishes a fully verified observed view.
// The existing provider snapshot is an integrity/consistency check, not a signature.
import {createHash} from "node:crypto";
import {closeSync,fsyncSync,linkSync,mkdtempSync,openSync,rmSync,writeFileSync} from "node:fs";
import {dirname,join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";
import {parseUniqueJson} from "./report-json.mjs";

const MiB=1024*1024,SOURCE_CAP=25*MiB,UNIT_CAP=32*MiB;
const ID=/^[a-z0-9][a-z0-9-]{1,62}$/;
const HEX=/^[a-f0-9]{64}$/;
const NORMALIZATION="streamed_terminal_controls_removed_crlf_to_lf_credentials_redacted_partial_final_line_omitted";
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
// These uncompressed binary exports bind the same byte count in their own
// receipt and HTTP Content-Length when supplied. Chunked delivery may omit it.
const contentLengthMatches=(r,bytes)=>{const s=r.headers.get("content-length");return s===null||/^(?:0|[1-9]\d*)$/.test(s)&&Number(s)===bytes;};
// The v2 presenter removes C0/C1 terminal controls, except LF and tab.
const rawLogControls=s=>/[\x00-\x08\x0b-\x1f\x7f-\x9f]/.test(s);
export class ObservedLogError extends Error{
 constructor(code,retryAfter=null){super(code);this.name="ObservedLogError";this.code=code;this.retryAfter=retryAfter;}
}
const deny=(code,retryAfter=null)=>{throw new ObservedLogError(code,retryAfter);};
// URL parsing lowercases the hostname; exact token checks on the canonical
// URL alone miss a mixed-case credential accidentally embedded in that host.
function guardCredentialTarget(origin,url,token){
 if((typeof origin==="string"&&origin.includes(token))||new URL(url).hostname.includes(token.toLowerCase())||url.includes(token)||decodeURIComponent(url).includes(token))deny("credential_in_target");
}
function target(origin,scope){
 let u;try{u=new URL(origin);}catch{deny("invalid_origin");}
 if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash)deny("invalid_origin");
 if(!record(scope)||typeof scope.projectId!=="string"||typeof scope.connectionId!=="string"||!ID.test(scope.projectId)||!ID.test(scope.connectionId))deny("invalid_scope");
 const {provider,projectId,connectionId,jobId}=scope;
 let path,scopeKey,runId;
 const q=new URLSearchParams({project_id:projectId,connection_id:connectionId,view:"range",log_version:"2"});
 if(provider==="circleci"){
  if(typeof jobId!=="string"||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(jobId)||!int(scope.step,0,100000)||!int(scope.execution,0,10000)||!["stdout","stderr"].includes(scope.stream))deny("invalid_scope");
  path="/api/v1/jobs/"+jobId+"/logs";
  q.set("step_num",String(scope.step));q.set("execution",String(scope.execution));q.set("stream",scope.stream);
  scopeKey=JSON.stringify([projectId,connectionId,jobId,scope.step,scope.execution,scope.stream]);
 }else if(provider==="github-actions"){
  if(typeof jobId!=="string"||!/^gha-job:[1-9]\d*:[1-9]\d*:[1-9]\d*$/.test(jobId)||!jobId.split(":").slice(1).every(x=>int(Number(x),1,Number.MAX_SAFE_INTEGER))||!int(scope.repositoryId,1,Number.MAX_SAFE_INTEGER))deny("invalid_scope");
  const [,run,attempt]=jobId.split(":");runId="gha-run:"+run+":"+attempt;
  path="/api/v1/github-actions/jobs/"+jobId+"/logs";
  scopeKey=JSON.stringify(["github-actions",projectId,connectionId,scope.repositoryId,jobId,"job_combined_log"]);
 }else deny("invalid_scope");
 return {origin:u.origin,path,q,scopeKey,runId};
}
function live(signal){if(signal.aborted)deny("cancelled_or_deadline");}
function deadlineGuard(signal,deadlineAt){
 if(deadlineAt!==undefined&&(!Number.isFinite(deadlineAt)||deadlineAt<0))deny("invalid_client_options");
 return ()=>{live(signal);if(deadlineAt!==undefined&&performance.now()>=deadlineAt)deny("cancelled_or_deadline");};
}
function wait(operation,signal,onLate=()=>{}){
 return new Promise((ok,no)=>{
  let done=false;
  const abort=()=>{if(done)return;done=true;signal.removeEventListener("abort",abort);no(new ObservedLogError("cancelled_or_deadline"));};
  signal.addEventListener("abort",abort,{once:true});if(signal.aborted)abort();
  Promise.resolve(operation).then(x=>{if(done){try{onLate(x);}catch{}return;}done=true;signal.removeEventListener("abort",abort);ok(x);},e=>{if(done)return;done=true;signal.removeEventListener("abort",abort);no(e);});
 });
}
const discard=r=>{try{void r.body?.cancel().catch(()=>{});}catch{}};
function parseCredentialSafeJson(raw,token){
 // The raw wire may spell a credential using JSON Unicode escapes. Reject
 // decoded values AND member names before returning any parsed metadata.
 if(raw.includes(token))deny("credential_echo");
 try{return parseUniqueJson(raw,(key,value)=>{if(key.includes(token)||typeof value==="string"&&value.includes(token))deny("credential_echo");return value;});}
 catch(e){if(e instanceof ObservedLogError)throw e;deny("invalid_response_json");}
}
async function readJson(r,cap,signal,token,check=()=>live(signal),maxUnits=cap){
 if(!/^application\/json(?:\s*;|$)/i.test(r.headers.get("content-type")??"")||!r.body){discard(r);deny("invalid_response_type");}
 const reader=r.body.getReader(),buffer=new Uint8Array(cap);let used=0,ended=false;
 try{
  for(;;){check();const x=await wait(reader.read(),signal);check();if(x.done){ended=true;break;}
   if(!(x.value instanceof Uint8Array)||x.value.byteLength>cap-used)deny("response_limit");
   buffer.set(x.value,used);used+=x.value.byteLength;
  }
  check();let raw;
  try{raw=new TextDecoder("utf-8",{fatal:true}).decode(buffer.subarray(0,used));}catch{deny("invalid_response_json");}
  if(raw.length>maxUnits)deny("response_limit");
  const value=parseCredentialSafeJson(raw,token);check();
  return {value,bytes:used};
 }finally{if(!ended)try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}
}
// Read bounded metadata from an existing authenticated Web API route. The
// caller supplies the same exact HTTPS origin; no provider URL is followed.
export async function readAuthorizedBridgeJson({origin,path,params,token,signal,fetcher=globalThis.fetch,cap=524288,deadlineAt}){
 if(typeof token!=="string"||token.length<16||token.length>512||/[\s\x00-\x1f\x7f]/.test(token))deny("invalid_web_credential");
 let u;try{u=new URL(origin);}catch{deny("invalid_origin");}
 if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash||!int(cap,1,524288)||!signal||typeof fetcher!=="function")deny("invalid_origin");
 const route=typeof path==="string"?/^\/api\/v1\/(runs|jobs)\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})(?:\/(tests|artifacts))?$/.exec(path):null;
 if(!route||route[1]==="runs"&&route[3]!==undefined||!(params instanceof URLSearchParams))deny("invalid_scope");
 const baseKeys=["project_id","connection_id"],op=route[3],allowed=new Set([...baseKeys,...(op==="tests"?["max_chars"]:op==="artifacts"?["catalog_version","catalog_limit","catalog_offset","catalog_snapshot"]:[])]);
 if(baseKeys.some(k=>params.getAll(k).length!==1||!ID.test(params.get(k)??""))||[...params.keys()].some(k=>!allowed.has(k)||params.getAll(k).length!==1))deny("invalid_scope");
 const boundedParam=(k,min,max)=>!params.has(k)||/^(?:0|[1-9]\d*)$/.test(params.get(k))&&int(Number(params.get(k)),min,max);
 if(op==="tests"&&!boundedParam("max_chars",1,40000))deny("invalid_scope");
 if(op==="artifacts"&&[...params.keys()].some(k=>k.startsWith("catalog_"))){
  if(params.get("catalog_version")!=="2"||!boundedParam("catalog_limit",1,40)||!boundedParam("catalog_offset",0,1000)||params.has("catalog_snapshot")&&!HEX.test(params.get("catalog_snapshot"))||Number(params.get("catalog_offset")??0)>0&&!params.has("catalog_snapshot"))deny("invalid_scope");
 }
 const url=u.origin+path+"?"+params.toString();
 guardCredentialTarget(origin,url,token);
 const check=deadlineGuard(signal,deadlineAt);check();let r;
 try{r=await wait(fetcher(url,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal}),signal,discard);}catch(e){if(e instanceof ObservedLogError)throw e;deny("network_or_tls_failure");}
 try{check();}catch(e){discard(r);throw e;}
 if(r.redirected||(r.url&&r.url!==url)){discard(r);deny("unexpected_response_origin");}
 if(r.status!==200){const retry=r.headers.get("retry-after");discard(r);if(r.status===409)deny("snapshot_changed");if(r.status===429)deny("rate_limited",retry!==null&&/^\d{1,5}$/.test(retry)?Number(retry):null);if(r.status===401||r.status===403)deny("access_denied");deny("bridge_response_unavailable");}
 return (await readJson(r,cap,signal,token,check)).value;
}
function pageShape(v,scope,t,offset,maxChars,prior){
 if(!record(v)||v.project_id!==scope.projectId||v.connection_id!==scope.connectionId||v.read_only!==true||v.data_trust!=="untrusted_ci_output")deny("scope_mismatch");
 let r=v;
 if(scope.provider==="github-actions"){
  r=v.result;if(v.provider!=="github-actions"||!record(r)||r.run_id!==t.runId||r.log_scope!=="job_combined_log"||r.step_logs_verified!==false)deny("scope_mismatch");
 }else if(v.step_num!==scope.step||v.execution!==scope.execution||v.stream!==scope.stream)deny("scope_mismatch");
 if(r.job_id!==scope.jobId)deny("scope_mismatch");
 if(r.log_view_version!==2||r.view!=="range"||r.coordinate_space!=="normalized_redacted_utf16"||r.normalization!==NORMALIZATION||r.stateless_refetch!==true||r.provider_full_log_verified!==false||
  !HEX.test(r.snapshot??"")||typeof r.source_truncated!=="boolean"||r.coverage!==(r.source_truncated?"bounded_provider_prefix":"provider_response_eof")||
  r.source_byte_cap!==SOURCE_CAP||!int(r.source_bytes_read,0,SOURCE_CAP)||!int(r.observed_utf16_units,0,UNIT_CAP)||!int(r.observed_lines,0,UNIT_CAP+1)||r.max_line_units!==65536||r.effective_max_chars!==maxChars)deny("invalid_view");
 // The envelope can explicitly report exhausted provider collection even when
 // the projected coordinates and digest claim EOF. Do not publish that as
 // an EOF receipt (which the compatibility run report also consumes).
 // A declared bounded prefix remains available only through caller opt-in.
 if(v.network_budget?.limit_reached===true&&!r.source_truncated)deny("invalid_view");
 if(prior&&(r.snapshot!==prior.snapshot||r.observed_utf16_units!==prior.total||r.observed_lines!==prior.lines||r.source_truncated!==prior.prefix))deny("snapshot_changed");
 if(typeof r.output!=="string"||!r.output.isWellFormed()||r.output.length>maxChars||r.offset!==offset||r.end_offset!==offset+r.output.length||r.end_offset>r.observed_utf16_units)deny("invalid_coordinates");
 const end=r.end_offset===r.observed_utf16_units;
 if(r.observed_end_reached!==end||r.next_offset!==(end?null:r.end_offset)||r.truncated!==(r.source_truncated||offset>0||!end)||(!end&&r.output.length===0))deny("invalid_continuation");
 return r;
}
// No automatic retry: 409/429 and all partial failures discard the private staging.
// Per-page provider reads are stateless refetches: reserve the whole cap BEFORE issuing each page.
export async function collectObservedLog({origin,scope,token,sink,fetcher=globalThis.fetch,signal,maxChars=30000,maxPages=16,maxSourceBytes=128*MiB,deadlineMs=120000,allowPrefix=false}){
 let committed=false;
 try{
 if(typeof token!=="string"||token.length<16||token.length>512||/[\s\x00-\x1f\x7f]/.test(token))deny("invalid_web_credential");
 if(!int(maxChars,256,30000)||!int(maxPages,1,128)||!int(maxSourceBytes,SOURCE_CAP,1024*MiB)||!int(deadlineMs,1,300000)||typeof allowPrefix!=="boolean"||typeof fetcher!=="function"||!sink||!["write","commit","abort"].every(k=>typeof sink[k]==="function"))deny("invalid_client_options");
 if(typeof origin==="string"&&origin.includes(token))deny("credential_in_target");
 if(!record(scope))deny("invalid_scope");scope=Object.freeze({...scope});
 const t=target(origin,scope);
 const deadline=performance.now()+deadlineMs;
 const stop=AbortSignal.any([AbortSignal.timeout(deadlineMs),...(signal?[signal]:[])]);
 const check=()=>{live(stop);if(performance.now()>=deadline)deny("cancelled_or_deadline");};
 const digest=createHash("sha256").update("cibridge-log-v2\0"+JSON.stringify(t.scopeKey)+"\0");
 let offset=0,pages=0,sourceBytes=0,responseBytes=0,prior=null,tail="",lineBreaks=0,last="";
  for(;;){
   check();if(pages>=maxPages||maxSourceBytes-sourceBytes<SOURCE_CAP)deny("client_budget_exhausted");
   const q=new URLSearchParams(t.q);q.set("max_chars",String(maxChars));q.set("offset",String(offset));if(prior)q.set("snapshot",prior.snapshot);
   const url=t.origin+t.path+"?"+q.toString();
   guardCredentialTarget(origin,url,token);
   let r;
   try{r=await wait(fetcher(url,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:stop}),stop,discard);}catch(e){if(e instanceof ObservedLogError)throw e;deny("network_or_tls_failure");}
   try{check();}catch(e){discard(r);throw e;}pages++;
   if(r.redirected||(r.url&&r.url!==url)){discard(r);deny("unexpected_response_origin");}
   if(r.status!==200){const retry=r.headers.get("retry-after");discard(r);if(r.status===409)deny("snapshot_changed");if(r.status===429)deny("rate_limited",retry!==null&&/^\d{1,5}$/.test(retry)?Number(retry):null);if(r.status===401||r.status===403)deny("access_denied");deny("bridge_response_unavailable");}
   // CircleCI bounds its serialized JSON in UTF-16 units, unlike GitHub
   // Actions' explicit 120,000-byte envelope. UTF-8 needs at most three
   // bytes per UTF-16 unit; retain the exact decoded CircleCI bound.
   const circle=scope.provider==="circleci";
   const {value,bytes}=await readJson(r,circle?3*85000:120000,stop,token,check,circle?85000:120000);responseBytes+=bytes;
   const page=pageShape(value,scope,t,offset,maxChars,prior);sourceBytes+=page.source_bytes_read;
   if(!prior){prior={snapshot:page.snapshot,total:page.observed_utf16_units,lines:page.observed_lines,prefix:page.source_truncated};if(prior.prefix&&!allowPrefix)deny("bounded_prefix_requires_opt_in");}
   const cross=tail+page.output;if(cross.includes(token))deny("credential_echo");tail=cross.slice(-(token.length-1));
   // Every subsequent range returns at most maxChars UTF-16 units. If even
   // this optimistic lower bound exceeds the remaining page allowance, no
   // sequence of valid pages can commit. Do not spend provider reads on it.
   const minimumRemainingPages=Math.ceil((page.observed_utf16_units-page.end_offset)/maxChars);
   if(minimumRemainingPages>maxPages-pages)deny("client_budget_exhausted");
   if(rawLogControls(page.output))deny("invalid_view");
   for(let i=0;i<page.output.length;i++)if(page.output.charCodeAt(i)===10)lineBreaks++;
   if(page.output.length)last=page.output.slice(-1);
   digest.update(page.output);check();sink.write(page.output);offset=page.end_offset;
   if(page.observed_end_reached){
    const actual=digest.update("\0"+(prior.prefix?"1":"0")).digest("hex"),actualLines=offset===0?0:lineBreaks+(last==="\n"?0:1);
    if(actual!==prior.snapshot||actualLines!==prior.lines)deny("snapshot_integrity_failed");
    check();
    const receipt=Object.freeze({format:"cibridge-observed-log-v2",pages,source_bytes_read_sum:sourceBytes,response_bytes:responseBytes,observed_utf16_units:offset,observed_lines:prior.lines,snapshot:actual,coverage:prior.prefix?"bounded_provider_prefix":"provider_response_eof",provider_full_log_verified:false,complete_observed_view:true,data_trust:"untrusted_ci_output"});
    // Synchronous atomic publish is the commit point; do not race a write with cancellation.
    sink.commit(receipt);committed=true;return receipt;
   }
  }
 }catch(e){if(e instanceof ObservedLogError)throw e;deny("client_collection_failed");}
 finally{if(!committed){try{sink?.abort?.();}catch{}}}
}
// Read one exact-run export over the authenticated Web transport. A declared
// byte count and SHA-256 are checked before JSON parsing; no range/owner fallback.
export async function readAuthorizedRunExport({origin,scope,token,signal,fetcher=globalThis.fetch,deadlineAt}){
 if(typeof token!=="string"||token.length<16||token.length>512||/[\s\x00-\x1f\x7f]/.test(token))deny("invalid_web_credential");
 let u;try{u=new URL(origin);}catch{deny("invalid_origin");}
 if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash||!signal||typeof fetcher!=="function")deny("invalid_origin");
 const keys=["provider","projectId","connectionId","runId"];
 if(!record(scope)||Object.keys(scope).length!==keys.length||!keys.every(k=>Object.hasOwn(scope,k)))deny("invalid_scope");
 scope=Object.freeze({...scope});
 if(scope.provider!=="circleci"||typeof scope.projectId!=="string"||!ID.test(scope.projectId)||typeof scope.connectionId!=="string"||!ID.test(scope.connectionId)||typeof scope.runId!=="string"||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(scope.runId))deny("invalid_scope");
 const url=u.origin+"/api/v1/runs/"+scope.runId+"/report-export?"+new URLSearchParams({project_id:scope.projectId,connection_id:scope.connectionId});
 guardCredentialTarget(origin,url,token);
 const check=deadlineGuard(signal,deadlineAt);let r;check();
 try{r=await wait(fetcher(url,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/octet-stream"},redirect:"error",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal}),signal,discard);}catch(e){if(e instanceof ObservedLogError)throw e;deny("network_or_tls_failure");}
 try{check();}catch(e){discard(r);throw e;}
 if(r.redirected||(r.url&&r.url!==url)){discard(r);deny("unexpected_response_origin");}
 if(r.status!==200){const retry=r.headers.get("retry-after");discard(r);if(r.status===429)deny("rate_limited",retry!==null&&/^\d{1,8}$/.test(retry)?Number(retry):null);if(r.status===401||r.status===403)deny("access_denied");if(r.status===404)deny("full_report_export_unavailable");if(r.status===409)deny("report_state_conflict");if(r.status===413)deny("report_capacity_exceeded");if(r.status===502)deny("report_collection_unavailable");deny("bridge_response_unavailable");}
 const header=k=>r.headers.get("x-znect-report-"+k),bytesRaw=header("bytes"),bytes=Number(bytesRaw),expected=header("sha256");
 if(!/^application\/octet-stream(?:\s*;|$)/i.test(r.headers.get("content-type")??"")||!r.body||header("format")!=="observed-run-export-v1"||header("project")!==scope.projectId||header("connection")!==scope.connectionId||header("run")!==scope.runId||!HEX.test(expected??"")||!bytesRaw||!/^[1-9]\d*$/.test(bytesRaw)||!int(bytes,1,64*MiB)||!contentLengthMatches(r,bytes)||r.headers.has("content-range")||(r.headers.get("content-encoding")&&!/^identity$/i.test(r.headers.get("content-encoding")))){discard(r);deny("report_response_identity");}
 const buffer=new Uint8Array(bytes),digest=createHash("sha256"),reader=r.body.getReader();let used=0,ended=false;
 try{
  for(;;){check();const x=await wait(reader.read(),signal);check();if(x.done){ended=true;break;}if(!(x.value instanceof Uint8Array)||x.value.byteLength>bytes-used)deny("response_limit");buffer.set(x.value,used);used+=x.value.byteLength;digest.update(x.value);}
  check();if(used!==bytes||digest.digest("hex")!==expected)deny("report_integrity_failed");
  let raw;try{raw=new TextDecoder("utf-8",{fatal:true}).decode(buffer);}catch{deny("invalid_response_json");}
  const value=parseCredentialSafeJson(raw,token);check();return {value,bytes,sha256:expected};
 }finally{if(!ended)try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}
}
// One-pass normalized log export. Existing Web authorization, exact run and
// workflow membership, bounded response, no provider redirect or prefix fallback.
export async function collectWholeObservedLog({origin,scope,runId,workflowId,token,sink,fetcher=globalThis.fetch,signal,deadlineMs=120000}){
 let committed=false,reader,ended=false;
 try{
  if(typeof token!=="string"||token.length<16||token.length>512||/[\s\x00-\x1f\x7f]/.test(token))deny("invalid_web_credential");
  if(!record(scope)||scope.provider!=="circleci"||!int(deadlineMs,1,300000)||typeof fetcher!=="function"||!sink||!["write","commit","abort"].every(k=>typeof sink[k]==="function"))deny("invalid_client_options");
  const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
  if(typeof runId!=="string"||!uuid.test(runId)||typeof workflowId!=="string"||!uuid.test(workflowId))deny("invalid_scope");
  scope=Object.freeze({...scope});const t=target(origin,scope),q=new URLSearchParams(t.q);
  q.delete("view");q.delete("log_version");q.set("run_id",runId);q.set("workflow_id",workflowId);
  const url=t.origin+t.path.replace(/\/logs$/,"/log-export")+"?"+q.toString();
  guardCredentialTarget(origin,url,token);
  const stop=AbortSignal.any([AbortSignal.timeout(deadlineMs),...(signal?[signal]:[])]),deadline=performance.now()+deadlineMs;
  const check=()=>{live(stop);if(performance.now()>=deadline)deny("cancelled_or_deadline");};
  let r;check();
  try{r=await wait(fetcher(url,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/octet-stream"},redirect:"error",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:stop}),stop,discard);}catch(e){if(e instanceof ObservedLogError)throw e;deny("network_or_tls_failure");}
  try{check();}catch(e){discard(r);throw e;}
  if(r.redirected||(r.url&&r.url!==url)){discard(r);deny("unexpected_response_origin");}
  if(r.status!==200){const retry=r.headers.get("retry-after");discard(r);if(r.status===429)deny("rate_limited",retry!==null&&/^\d{1,5}$/.test(retry)?Number(retry):null);if(r.status===401||r.status===403)deny("access_denied");if(r.status===404)deny("full_log_export_unavailable");if(r.status===413)deny("log_incomplete");deny("bridge_response_unavailable");}
  const header=k=>r.headers.get("x-znect-log-"+k),expect={format:"observed-log-export-v1",project:scope.projectId,connection:scope.connectionId,run:runId,workflow:workflowId,job:scope.jobId,step:String(scope.step),execution:String(scope.execution),stream:scope.stream,coverage:"provider_response_eof"};
  if(!/^application\/octet-stream(?:\s*;|$)/i.test(r.headers.get("content-type")??"")||!r.body||Object.entries(expect).some(([k,v])=>header(k)!==v)||!HEX.test(header("snapshot")??"")){discard(r);deny("scope_mismatch");}
  const number=(k,max)=>{const s=header(k);if(s===null||!/^(?:0|[1-9]\d*)$/.test(s)||!int(Number(s),0,max)){discard(r);deny("invalid_view");}return Number(s);};
  const bytes=number("bytes",SOURCE_CAP),units=number("units",UNIT_CAP),lines=number("lines",UNIT_CAP+1),sourceBytes=number("source-bytes",SOURCE_CAP);
  if(!contentLengthMatches(r,bytes)||r.headers.get("content-range")!==null||r.headers.get("content-encoding")&&!/^identity$/i.test(r.headers.get("content-encoding"))){discard(r);deny("invalid_view");}
  const digest=createHash("sha256").update("cibridge-log-v2\0"+JSON.stringify(t.scopeKey)+"\0"),decoder=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true});
  let received=0,observed=0,tail="",lineBreaks=0,last="";
  const accept=s=>{
   if(!s)return;
   if(!s.isWellFormed()||(tail+s).includes(token))deny("credential_echo");
   if(rawLogControls(s))deny("invalid_view");
   tail=(tail+s).slice(-(token.length-1));observed+=s.length;if(observed>units)deny("invalid_coordinates");
   for(let i=0;i<s.length;i++)if(s.charCodeAt(i)===10)lineBreaks++;
   last=s.slice(-1);digest.update(s);check();sink.write(s);
  };
  reader=r.body.getReader();
  for(;;){check();const part=await wait(reader.read(),stop);if(part.done){ended=true;break;}
   if(!(part.value instanceof Uint8Array)||part.value.byteLength>bytes-received)deny("response_limit");received+=part.value.byteLength;accept(decoder.decode(part.value,{stream:true}));
  }
  accept(decoder.decode());check();
  const actual=digest.update("\0"+"0").digest("hex"),actualLines=observed===0?0:lineBreaks+(last==="\n"?0:1);
  if(received!==bytes||observed!==units||actualLines!==lines||actual!==header("snapshot"))deny("snapshot_integrity_failed");
  const receipt=Object.freeze({format:"cibridge-observed-log-v2",pages:1,source_bytes_read_sum:sourceBytes,response_bytes:received,observed_utf16_units:observed,observed_lines:lines,snapshot:actual,coverage:"provider_response_eof",provider_full_log_verified:false,complete_observed_view:true,data_trust:"untrusted_ci_output"});
  check();sink.commit(receipt);committed=true;return receipt;
 }catch(e){if(e instanceof ObservedLogError)throw e;deny("client_collection_failed");}
 finally{if(reader){if(!ended)try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}if(!committed){try{sink?.abort?.();}catch{}}}
}
// Node-only private same-filesystem staging, atomic no-clobber publication using link.
export function privateFileSink(output){
 const target=resolve(output),dir=mkdtempSync(join(dirname(target),".cibridge-observed-"));
 const temp=join(dir,"view.txt");let fd,closed=false,published=false;
 try{fd=openSync(temp,"wx",0o600);}catch(e){rmSync(dir,{recursive:true,force:true});throw e;}
 const close=()=>{if(!closed){closeSync(fd);closed=true;}};
 const cleanup=()=>{try{rmSync(dir,{recursive:true,force:true});}catch{}};
 return {
  write(text){if(closed||published)deny("sink_closed");writeFileSync(fd,text,{encoding:"utf8"});},
  commit(){if(closed||published)deny("sink_closed");fsyncSync(fd);close();linkSync(temp,target);published=true;cleanup();},
  abort(){try{close();}finally{cleanup();}}
 };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 let sink;
 try{
  if(process.argv.length!==4)deny("usage_config_json_and_new_output_path");
  const config=JSON.parse(readFileSync(process.argv[2],"utf8"));
  if(!record(config)||Object.keys(config).some(k=>!["origin","scope","maxChars","maxPages","maxSourceBytes","deadlineMs","allowPrefix"].includes(k)))deny("invalid_config");
  sink=privateFileSink(process.argv[3]);
  const receipt=await collectObservedLog({...config,token:process.env.ZNECT_WEB_TOKEN,sink});
  console.log(JSON.stringify(receipt));
 }catch(e){sink?.abort();console.error(JSON.stringify({error:e instanceof ObservedLogError?e.code:"client_collection_failed",retry_after:e instanceof ObservedLogError?e.retryAfter:null}));process.exitCode=1;}
}
