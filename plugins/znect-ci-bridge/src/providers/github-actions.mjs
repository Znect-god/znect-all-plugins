// Read-only GitHub Actions metadata boundary. No ambient credentials, writes,
// storage URLs, archive extraction, or implicit fallback to CircleCI.
// A caller must supply a trusted repository mapping and a separate credential.
import {NetworkBudget} from "../network-budget";
const ORIGIN="https://api.github.com";
const MAX_JSON=2*1024*1024;
const API_VERSION="2022-11-28";
const numeric=n=>typeof n==="number"&&Number.isSafeInteger(n)&&n>0;
const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const slug=v=>typeof v==="string"&&v.length<=200&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(v)&&v.split("/").every(x=>x!=="."&&x!=="..");
const label=v=>typeof v==="string"&&v.length>0&&v.length<=256&&!/[\u0000-\u001f\u007f]/.test(v)?v:undefined;
const time=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():undefined;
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
 const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let bytes=0,text="";
 const abort=()=>{try{void reader.cancel().catch(()=>{});}catch{}};
 signal.addEventListener("abort",abort,{once:true});
 try{
  for(;;){budget.assertTime();if(signal.aborted)throw new GithubActionsReadError("cancelled");
   const item=await reader.read();if(signal.aborted)throw new GithubActionsReadError("cancelled");
   if(item.done)break;
   bytes+=item.value.byteLength;if(bytes>cap)throw new GithubActionsReadError("response_limit");
   budget.consumeBytes(item.value.byteLength);text+=decoder.decode(item.value,{stream:true});
  }
  text+=decoder.decode();return JSON.parse(text);
 }catch(e){abort();if(e instanceof GithubActionsReadError)throw e;throw invalid();}
 finally{signal.removeEventListener("abort",abort);try{reader.releaseLock();}catch{}}
}
export class GithubActionsMetadataReader{
 #token;#repository;#repositoryId;#projectId;#connectionId;#budget;#fetcher;#signal;#root;#verified;#blocked;
 constructor(config,options={}){
  if(!config||!slug(config.repository)||!numeric(config.repositoryId)||typeof config.projectId!=="string"||!/^[a-z0-9][a-z0-9-]{1,62}$/.test(config.projectId)||typeof config.connectionId!=="string"||!/^[a-z0-9][a-z0-9-]{1,62}$/.test(config.connectionId))throw new GithubActionsReadError("invalid_configuration");
  // Prefix is only a format gate, not evidence that permissions are least privilege.
  if(typeof config.token!=="string"||config.token.length>512||! /^(?:github_pat_|ghs_)[A-Za-z0-9_]{8,500}$/.test(config.token))throw new GithubActionsReadError("github_credential_required");
  this.#token=config.token;this.#repository=config.repository.toLowerCase();this.#repositoryId=config.repositoryId;this.#projectId=config.projectId;this.#connectionId=config.connectionId;
  this.#budget=options.budget??new NetworkBudget({requests:20,bytes:8*1024*1024,ms:60_000});this.#fetcher=options.fetcher??fetch;this.#signal=options.signal;
  this.#root="/repos/"+config.repository.split("/").map(encodeURIComponent).join("/");
 }
 #scope(scope){if(scope?.projectId!==this.#projectId||scope?.connectionId!==this.#connectionId)throw new GithubActionsReadError("scope_mismatch");}
 #page(perPage,page){if(!Number.isSafeInteger(perPage)||perPage<1||perPage>30||!Number.isSafeInteger(page)||page<1||page>10)throw new GithubActionsReadError("invalid_pagination");}
 async #json(path){
  if(this.#blocked)throw this.#blocked;
  let signal=this.#budget.begin(this.#signal),response;
  try{response=await this.#fetcher(ORIGIN+this.#root+path,{method:"GET",headers:{Accept:"application/vnd.github+json",Authorization:"Bearer "+this.#token,"X-GitHub-Api-Version":API_VERSION},redirect:"manual",cache:"no-store",credentials:"omit",signal});}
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
 capabilities(){return {provider:"github-actions",metadata:"scoped-attempt-v1",runList:true,attemptJobs:true,runArtifactMetadata:true,jobLogs:false,stepLogs:false,testReports:false,artifactContent:false,binaryDownload:false,writeOperations:false};}
}
