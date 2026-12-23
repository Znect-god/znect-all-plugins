// Read-only GitHub Actions metadata boundary. No ambient credentials, writes,
// storage URLs, archive extraction, or implicit fallback to CircleCI.
// A caller must supply a trusted repository mapping and a separate credential.
import {NetworkBudget,STREAM_LOG_MAX_BYTES} from "../network-budget";
import {observedInstantMillis} from "./contract";
import {createHash} from "node:crypto";
import {parseUniqueJson} from "../../scripts/report-json.mjs";
import {isGithubActionsToken} from "../github-actions-config.mjs";
import {MAX_GITHUB_REPORT_ARCHIVE_BYTES} from "../github-actions-zip.mjs";
import {consumeBoundedBytes,retryAfterSeconds,boundedArtifactStream,ARTIFACT_TRANSFER_MAX_BYTES,ArtifactTransferError} from "../security";
const ORIGIN="https://api.github.com";
const MAX_JSON=2*1024*1024;
const API_VERSION="2022-11-28";
const numeric=n=>typeof n==="number"&&Number.isSafeInteger(n)&&n>0;
const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const slug=v=>typeof v==="string"&&v.length<=200&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(v)&&v.split("/").every(x=>x!=="."&&x!=="..");
const label=v=>typeof v==="string"&&v.length>0&&v.length<=256&&!/[\u0000-\u001f\u007f]/.test(v)?v:undefined;
const time=v=>{const ms=observedInstantMillis(v);return ms===null?undefined:new Date(ms).toISOString();};
const invalid=()=>new GithubActionsReadError("invalid_provider_response");
export class GithubActionsReadError extends Error{
 constructor(code,httpStatus=null,retryAfterSeconds=null){super("GitHub Actions read: "+code);this.name="GithubActionsReadError";this.code=code;this.httpStatus=httpStatus;this.retryAfterSeconds=retryAfterSeconds;}
}
export function githubActionsRunId(run,attempt){
 if(!numeric(run)||!numeric(attempt))throw new GithubActionsReadError("invalid_native_identity");
 return "gha-run:"+run+":"+attempt;
}
export function parseGithubActionsRunId(id){
 if(typeof id!=="string"||!/^gha-run:[1-9]\d*:[1-9]\d*$/.test(id))throw new GithubActionsReadError("invalid_native_identity");
 const [prefix,run,attempt]=id.split(":");const a=Number(run),b=Number(attempt);
 if(githubActionsRunId(a,b)!==id)throw new GithubActionsReadError("invalid_native_identity");
 return {runId:a,attempt:b};
}
export function allowedGithubActionsLogUrl(raw){
 // Restrict to provider-issued HTTPS result-storage hosts. No arbitrary Azure account.
 if(typeof raw!=="string"||raw.length>8192||/[\x00-\x20\x7f\\]/.test(raw)||!raw.startsWith("https://"))return null;
 let url;try{url=new URL(raw);}catch{return null;}
 if(url.protocol!=="https:"||url.username||url.password||url.port||url.hash||url.pathname==="/"||!url.search)return null;
 if(url.hostname!=="results-receiver.actions.githubusercontent.com"&&!/^productionresultssa[a-z0-9]*\.blob\.core\.windows\.net$/.test(url.hostname))return null;
 return url;
}
export function parseGithubActionsJobId(id){
 if(typeof id!=="string"||!/^gha-job:[1-9]\d*:[1-9]\d*:[1-9]\d*$/.test(id))throw new GithubActionsReadError("invalid_native_identity");
 const [,run,attempt,job]=id.split(":");const a=Number(run),b=Number(attempt),c=Number(job);
 if(!numeric(a)||!numeric(b)||!numeric(c)||jobIdentity(a,b,c)!==id)throw new GithubActionsReadError("invalid_native_identity");
 return {runId:a,attempt:b,jobId:c};
}
function jobIdentity(run,attempt,job){
 if(!numeric(job))throw invalid();
 return "gha-job:"+run+":"+attempt+":"+job;
}
function status(row){
 const phase=row.status;
 if(phase==="completed"){
  const conclusions={success:"success",failure:"failed",timed_out:"failed",cancelled:"canceled",action_required:"action_required",neutral:"neutral",skipped:"skipped",stale:"stale",startup_failure:"failed"};
  return {status:typeof row.conclusion==="string"&&Object.hasOwn(conclusions,row.conclusion)?conclusions[row.conclusion]:"unknown",providerPhase:"ended"};
 }
 if(["queued","waiting","pending","requested"].includes(phase))return {status:"queued",providerPhase:"queued"};
 if(phase==="in_progress")return {status:"running",providerPhase:"started"};
 return {status:"unknown"};
}
function pageShape(data,field,perPage,page){
 if(!record(data)||!Number.isSafeInteger(data.total_count)||data.total_count<0||!Array.isArray(data[field])||data[field].length>perPage)throw invalid();
 const offset=(page-1)*perPage,n=data[field].length,total=data.total_count;
 if(n!==Math.min(perPage,Math.max(0,total-offset)))throw invalid();
 return {rows:data[field],total,hasMore:offset+n<total};
}
function unique(rows){const ids=new Set();for(const row of rows){if(ids.has(row.id))throw invalid();ids.add(row.id);}return rows;}
async function discard(response){try{void response.body?.cancel().catch(()=>{});}catch{}}
async function boundedJson(response,budget,signal){
 if(!response.body||!/^(?:application\/json|application\/[^;]+\+json)(?:\s*;|$)/i.test(response.headers.get("content-type")||"")){await discard(response);throw invalid();}
 const rawLength=response.headers.get("content-length");
 const cap=Math.min(MAX_JSON,budget.bytesRemaining());
 if(rawLength!==null&&(!/^\d+$/.test(rawLength)||Number(rawLength)>cap)){await discard(response);throw new GithubActionsReadError("response_limit");}
 if(cap===0){await discard(response);throw new GithubActionsReadError("response_limit");}
 const decoder=new TextDecoder("utf-8",{fatal:true});let text="";
 try{
  const result=await consumeBoundedBytes(response,cap,budget,chunk=>{text+=decoder.decode(chunk,{stream:true});},signal);
  if(result.truncated)throw new GithubActionsReadError("response_limit");
  // Match CircleCI: a repeated decoded member must not silently overwrite
  // a conflicting observed provider outcome, phase or nested step result.
  text+=decoder.decode();return parseUniqueJson(text);
 }catch(e){if(e instanceof GithubActionsReadError)throw e;throw new GithubActionsReadError(signal.aborted?"cancelled":"invalid_provider_response");}
}
export class GithubActionsMetadataReader{
 get provider(){return "github-actions";}
 #token;#repository;#repositoryId;#projectId;#connectionId;#budget;#fetcher;#signal;#root;#verified;#blocked;
 constructor(config,options={}){
  if(!config||!slug(config.repository)||!numeric(config.repositoryId)||typeof config.projectId!=="string"||!/^[a-z0-9][a-z0-9-]{1,62}$/.test(config.projectId)||typeof config.connectionId!=="string"||!/^[a-z0-9][a-z0-9-]{1,62}$/.test(config.connectionId))throw new GithubActionsReadError("invalid_configuration");
  // Prefix is only a format gate, not evidence that permissions are least privilege.
  if(!isGithubActionsToken(config.token))throw new GithubActionsReadError("github_credential_required");
  this.#token=config.token;this.#repository=config.repository.toLowerCase();this.#repositoryId=config.repositoryId;this.#projectId=config.projectId;this.#connectionId=config.connectionId;
  this.#budget=options.budget??new NetworkBudget({requests:20,bytes:8*1024*1024,ms:60_000});// Workerd native fetch requires its Worker-global receiver. Do not store it as
  // an unbound class method (Node tolerates that, Workerd does not).
  this.#fetcher=options.fetcher??globalThis.fetch.bind(globalThis);this.#signal=options.signal;
  this.#root="/repos/"+config.repository.split("/").map(encodeURIComponent).join("/");
 }
 #scope(scope){if(scope?.projectId!==this.#projectId||scope?.connectionId!==this.#connectionId)throw new GithubActionsReadError("scope_mismatch");}
 #page(perPage,page){if(!Number.isSafeInteger(perPage)||perPage<1||perPage>30||!Number.isSafeInteger(page)||page<1||page>10)throw new GithubActionsReadError("invalid_pagination");}
 async #json(path){
  if(this.#blocked)throw this.#blocked;
  let signal=this.#budget.begin(this.#signal),response;
  try{response=await this.#fetcher(ORIGIN+this.#root+path,{method:"GET",headers:{Accept:"application/vnd.github+json",Authorization:"Bearer "+this.#token,"X-GitHub-Api-Version":API_VERSION,"User-Agent":"Znect-CI-Bridge/2.0","Cache-Control":"no-store"},redirect:"manual",cf:{cacheTtl:0,cacheEverything:false},credentials:"omit",signal});}
  catch{throw new GithubActionsReadError(signal.aborted?"cancelled":"network_unavailable");}
  if(signal.aborted){await discard(response);throw new GithubActionsReadError("cancelled");}
  if(response.status!==200){
   const code=response.status,rate=code===429||code===403&&(response.headers.has("retry-after")||response.headers.get("x-ratelimit-remaining")==="0");
   const raw=response.headers.get("retry-after"),retry=raw!==null&&/^\d+$/.test(raw)&&Number.isSafeInteger(Number(raw))?Number(raw):null;
   await discard(response);
   const failure=new GithubActionsReadError(rate?"rate_limited":code>=300&&code<400?"redirect_denied":code===401||code===403||code===404?"access_unavailable":"upstream_unavailable",code,rate?retry:null);
   if(rate||code===401||code===403||code===404||code>=300&&code<400)this.#blocked=failure;
   throw failure;
  }
  return boundedJson(response,this.#budget,signal);
 }
 async #downloadResponse(path,kind,transferSignal){
  if(this.#blocked)throw this.#blocked;
  const signal=this.#budget.begin(this.#signal);
  let response;
  try{response=await this.#fetcher(ORIGIN+this.#root+path,{method:"GET",headers:{Accept:"application/vnd.github+json",Authorization:"Bearer "+this.#token,"X-GitHub-Api-Version":API_VERSION,"User-Agent":"Znect-CI-Bridge/2.0","Cache-Control":"no-store"},redirect:"manual",cf:{cacheTtl:0,cacheEverything:false},credentials:"omit",signal});}
  catch{throw new GithubActionsReadError(signal.aborted?"cancelled":"network_unavailable");}
  if(signal.aborted){await discard(response);throw new GithubActionsReadError("cancelled");}
  if(response.status!==302){
   const code=response.status,rate=code===429||code===403&&(response.headers.has("retry-after")||response.headers.get("x-ratelimit-remaining")==="0");
   const failure=new GithubActionsReadError(rate?"rate_limited":kind+"_unavailable",code,rate?retryAfterSeconds(response.headers.get("retry-after")):null);
   await discard(response);this.#blocked=failure;throw failure;
  }
  const target=allowedGithubActionsLogUrl(response.headers.get("location"));await discard(response);
  if(!target)throw new GithubActionsReadError(kind+"_redirect_denied");
  const countedSignal=this.#budget.begin(this.#signal);
  if(countedSignal.aborted)throw new GithubActionsReadError("cancelled");
  // Count this request, but do not apply the metadata deadline to a leased body.
  const headerStop=transferSignal?new AbortController():null;
  const storageSignal=headerStop?AbortSignal.any([transferSignal,headerStop.signal]):countedSignal;
  const timer=headerStop?setTimeout(()=>headerStop.abort(),15000):undefined;
  // Never propagate provider authorization, cookies, headers or signed URL to a client.
  try{response=await this.#fetcher(target.toString(),{method:"GET",headers:{Accept:kind==="log"?"text/plain, application/octet-stream":"application/zip, application/octet-stream","Cache-Control":"no-store"},redirect:"manual",cf:{cacheTtl:0,cacheEverything:false},credentials:"omit",signal:storageSignal});}
  catch{throw new GithubActionsReadError(storageSignal.aborted?"cancelled":kind+"_storage_unavailable");}
  finally{if(timer!==undefined)clearTimeout(timer);}
  if(storageSignal.aborted){await discard(response);throw new GithubActionsReadError("cancelled");}
  const mime=kind==="log"?/^(?:text\/plain|application\/octet-stream)(?:\s*;|$)/i:/^(?:application\/zip|application\/x-zip-compressed|application\/octet-stream)(?:\s*;|$)/i;
  if(response.status!==200||!response.body||!mime.test(response.headers.get("content-type")||"")||response.headers.has("content-range")||(kind==="artifact"&&response.headers.has("content-encoding")&&response.headers.get("content-encoding").toLowerCase()!=="identity")){
   await discard(response);throw new GithubActionsReadError(kind+"_storage_response_denied");
  }
  return response;
 }
 async #repo(scope){
  this.#scope(scope);
  if(!this.#verified)this.#verified=this.#json("").then(row=>{
   if(!record(row)||row.id!==this.#repositoryId||!slug(row.full_name)||row.full_name.toLowerCase()!==this.#repository)throw new GithubActionsReadError("repository_identity_mismatch");
   return true;
  });
  return this.#verified;
 }
 #run(row){
  if(!record(row)||!numeric(row.id)||!numeric(row.run_attempt)||!numeric(row.workflow_id)||!record(row.repository)||row.repository.id!==this.#repositoryId||!slug(row.repository.full_name)||row.repository.full_name.toLowerCase()!==this.#repository)throw invalid();
  return {id:githubActionsRunId(row.id,row.run_attempt),projectId:this.#projectId,...status(row),branch:label(row.head_branch),commitSha:typeof row.head_sha==="string"&&/^[a-f0-9]{40}$/i.test(row.head_sha)?row.head_sha:undefined,createdAt:time(row.created_at),startedAt:time(row.run_started_at),native:{provider:"github-actions",repositoryId:this.#repositoryId,runId:row.id,attempt:row.run_attempt,workflowId:row.workflow_id},name:label(row.name)};
 }
 async listRuns(scope,perPage=20,page=1){
  this.#scope(scope);this.#page(perPage,page);await this.#repo(scope);
  const data=await this.#json("/actions/runs?per_page="+perPage+"&page="+page),sample=pageShape(data,"workflow_runs",perPage,page);
  const items=unique(sample.rows.map(row=>this.#run(row)));
  if(new Set(items.map(row=>row.native.runId)).size!==items.length)throw invalid();
  return {items,observedTotal:sample.total,page,perPage,hasMore:sample.hasMore,historyComplete:false};
 }
 async getRun(scope,id){
  this.#scope(scope);const native=parseGithubActionsRunId(id);await this.#repo(scope);
  const row=await this.#json("/actions/runs/"+native.runId+"/attempts/"+native.attempt);
  const run=this.#run(row);if(run.id!==id)throw invalid();return run;
 }
 #job(row,run){
  const n=run.native;
  if(!record(row)||!numeric(row.id)||row.run_id!==n.runId||row.run_attempt!==n.attempt||!Array.isArray(row.steps)||row.steps.length>500)throw invalid();
  const seen=new Set(),steps=[];
  for(const step of row.steps){
   if(!record(step)||!numeric(step.number)||seen.has(step.number)||!label(step.name))throw invalid();seen.add(step.number);
   steps.push({number:step.number,name:label(step.name),...status(step),startedAt:time(step.started_at),completedAt:time(step.completed_at)});
  }
  return {id:jobIdentity(n.runId,n.attempt,row.id),projectId:this.#projectId,runId:run.id,workflowId:String(n.workflowId),name:label(row.name),...status(row),startedAt:time(row.started_at),completedAt:time(row.completed_at),native:{...n,jobId:row.id},nativeSteps:steps};
 }
 async listJobs(scope,id,perPage=20,page=1){
  this.#scope(scope);this.#page(perPage,page);const run=await this.getRun(scope,id),n=run.native;
  const data=await this.#json("/actions/runs/"+n.runId+"/attempts/"+n.attempt+"/jobs?per_page="+perPage+"&page="+page),sample=pageShape(data,"jobs",perPage,page);
  return {run,items:unique(sample.rows.map(row=>this.#job(row,run))),observedTotal:sample.total,page,perPage,hasMore:sample.hasMore,inventoryComplete:false};
 }
 async consumeJobLog(scope,id,consume,maxBytes=STREAM_LOG_MAX_BYTES,requireFailedObservation=false){
  this.#scope(scope);
  if(typeof consume!=="function"||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>STREAM_LOG_MAX_BYTES)throw new GithubActionsReadError("invalid_log_limit");
  const n=parseGithubActionsJobId(id),run=await this.getRun(scope,githubActionsRunId(n.runId,n.attempt));
  const row=await this.#json("/actions/jobs/"+n.jobId),job=this.#job(row,run);
  if(job.id!==id||job.native.jobId!==n.jobId)throw invalid();
  // GitHub job-level plain-text logs are not CircleCI stdout/stderr coordinates.
  if(job.providerPhase!=="ended")throw new GithubActionsReadError("log_job_not_completed");
  // Failed-run diagnostics starts from a listed failure. Recheck that
  // observation against the exact job detail before attributing its logs.
  // An ordinary explicit job-log read still accepts any completed outcome.
  if(requireFailedObservation&&job.status!=="failed")throw new GithubActionsReadError("log_job_outcome_changed");
  const response=await this.#downloadResponse("/actions/jobs/"+n.jobId+"/logs","log");
  let result;
  try{result=await consumeBoundedBytes(response,maxBytes,this.#budget,consume,this.#signal);}
  catch{throw new GithubActionsReadError("log_stream_unavailable");}
  return {...result,jobId:id,runId:run.id,scope:"job_combined_log",stepLogsVerified:false};
 }
 async #artifact(scope,runNativeId,artifactId,maxSize){
  this.#scope(scope);
  if(!numeric(runNativeId)||!numeric(artifactId))throw new GithubActionsReadError("invalid_native_identity");
  await this.#repo(scope);
  const run=this.#run(await this.#json("/actions/runs/"+runNativeId));
  if(run.native.runId!==runNativeId)throw invalid();
  const a=await this.#json("/actions/artifacts/"+artifactId);
  if(!record(a)||a.id!==artifactId||!record(a.workflow_run)||a.workflow_run.id!==runNativeId||a.workflow_run.repository_id!==this.#repositoryId||a.expired!==false||!Number.isSafeInteger(a.size_in_bytes)||a.size_in_bytes<22||a.size_in_bytes>maxSize||typeof a.digest!=="string"||!/^sha256:[a-f0-9]{64}$/.test(a.digest))
   throw new GithubActionsReadError("artifact_identity_or_integrity_unavailable");
  return {size:a.size_in_bytes,digest:a.digest,id:"gha-artifact:"+runNativeId+":"+artifactId};
 }
 async describeArtifact(scope,runNativeId,artifactId){
  const a=await this.#artifact(scope,runNativeId,artifactId,ARTIFACT_TRANSFER_MAX_BYTES);
  return {artifact_id:a.id,format:"github-zip-sha256-v1",size:a.size,sha256:a.digest.slice(7),attempt:null,job_id:null,range_supported:false};
 }
 async openArtifactStream(scope,runNativeId,artifactId,lease){
  if(lease.signal.aborted)throw new ArtifactTransferError(401);
  const a=await this.#artifact(scope,runNativeId,artifactId,ARTIFACT_TRANSFER_MAX_BYTES);
  await lease.reserve(a.size);
  if(lease.signal.aborted||!await lease.check())throw new ArtifactTransferError(401);
  const response=await this.#downloadResponse("/actions/artifacts/"+artifactId+"/zip","artifact",lease.signal);
  if(lease.signal.aborted){await discard(response);throw new ArtifactTransferError(401);}
  const transfer=await boundedArtifactStream(response,a.size,lease.signal,{resourceIdentity:JSON.stringify(["github-actions",scope.projectId,scope.connectionId,this.#repositoryId,runNativeId,artifactId]),expectedSha256:a.digest.slice(7)});
  return {...transfer,artifactId:a.id,runNativeId:String(runNativeId),attempt:null,jobId:null};
 }
 async readDiagnosticArtifact(scope,runNativeId,artifactId){
  const metadata=await this.#artifact(scope,runNativeId,artifactId,MAX_GITHUB_REPORT_ARCHIVE_BYTES);
  const a={size_in_bytes:metadata.size,digest:metadata.digest};
  const response=await this.#downloadResponse("/actions/artifacts/"+artifactId+"/zip","artifact");
  const length=response.headers.get("content-length");
  if(length===null||!/^[1-9][0-9]*$/.test(length)||Number(length)!==a.size_in_bytes){await discard(response);throw new GithubActionsReadError("artifact_size_mismatch");}
  const out=new Uint8Array(a.size_in_bytes),hash=createHash("sha256");let offset=0;
  let receipt;
  try{receipt=await consumeBoundedBytes(response,a.size_in_bytes,this.#budget,chunk=>{out.set(chunk,offset);offset+=chunk.byteLength;hash.update(chunk);},this.#signal);}catch{throw new GithubActionsReadError("artifact_stream_unavailable");}
  if(receipt.truncated||receipt.bytesRead!==a.size_in_bytes||offset!==a.size_in_bytes||"sha256:"+hash.digest("hex")!==a.digest)throw new GithubActionsReadError("artifact_integrity_mismatch");
  return {bytes:out,artifactId:"gha-artifact:"+runNativeId+":"+artifactId,runNativeId:String(runNativeId),attempt:null,jobId:null,sha256Verified:true,size:out.length};
 }
 async listRunArtifacts(scope,id,perPage=20,page=1){
  this.#scope(scope);this.#page(perPage,page);const run=await this.getRun(scope,id),n=run.native;
  const data=await this.#json("/actions/runs/"+n.runId+"/artifacts?per_page="+perPage+"&page="+page),sample=pageShape(data,"artifacts",perPage,page);
  const items=sample.rows.map(row=>{
   if(!record(row)||!numeric(row.id)||!label(row.name)||!Number.isSafeInteger(row.size_in_bytes)||row.size_in_bytes<0||typeof row.expired!=="boolean")throw invalid();
   if(row.workflow_run!==undefined&&(!record(row.workflow_run)||row.workflow_run.id!==n.runId||row.workflow_run.repository_id!==n.repositoryId))throw invalid();
   return {id:"gha-artifact:"+n.runId+":"+row.id,runId:String(n.runId),name:label(row.name),size:row.size_in_bytes,expired:row.expired,expiresAt:time(row.expires_at),attempt:null,jobId:null,archiveFormat:"zip",downloadAvailable:false};
  });
  return {runNativeId:String(n.runId),artifactScope:"run_only_attempt_unverified",items:unique(items),observedTotal:sample.total,page,perPage,hasMore:sample.hasMore,inventoryComplete:false};
 }
 capabilities(){return {provider:"github-actions",metadata:"scoped-attempt-v1",runList:true,attemptJobs:true,runArtifactMetadata:true,jobLogs:true,stepLogs:false,testReports:false,artifactContent:false,diagnosticZipReports:true,diagnosticTextArtifacts:true,binaryDownload:false,writeOperations:false};}
}
