// Authenticated Web only. A single report consumes a single large-transfer
// lease; the caller must already have authenticated and installed admission.
// No publishing, recipient grants, provider URLs or private relay dependencies.
import {createHash} from "node:crypto";
import {collectObservedRun} from "../scripts/observed-run-report.mjs";
import {jsonFragments} from "../scripts/report-json.mjs";
import {createScopedRelayReadContext,handleReadOnlyRequest,type ReadApiEnv} from "./read-api";
import {createRelayWholeLogProjection} from "./large-log";
import {NetworkBudget,CircleCiRateLimitError} from "./network-budget";
import {isCircleCiUuid} from "./circleci-v3";
import {redactKnownSecrets,readBoundedJson,discardResponseBody,ArtifactTransferError,artifactDownloadResponse,releaseArtifactLease,type ArtifactTransferLease} from "./security";

const MiB=1024*1024,MAX_JSON=64*MiB,MAX_PROVIDER=32*MiB,MAX_REQUESTS=40,MAX_MS=120000;
const terminal=new Set(["success","succeeded","failed","failure","canceled","cancelled","not_run"]);
const id=/^[a-z0-9][a-z0-9-]{1,62}$/;
const pathPattern=/^\/api\/v1\/runs\/([^/]+)\/report-export$/;
export const isFullRunExport=(request:Request)=>pathPattern.test(new URL(request.url).pathname);
export const fullRunExportInfo=()=>({format:"observed-run-export-v1",provider:"circleci",max_normalized_bytes:25*MiB,max_serialized_bytes:MAX_JSON,max_provider_requests:MAX_REQUESTS,one_lease_per_report:true,requires_web:true});
const fail=(error:string,status:number,retry?:string)=>Response.json({error},{status,headers:{"cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer",...(retry&&/^\d{1,8}$/.test(retry)?{"retry-after":retry}:{})}});
class ReportReadError extends Error{constructor(readonly status:number,readonly retry?:string){super("report_read_failed");}}
export async function fullRunExport(request:Request,env:ReadApiEnv):Promise<Response>{
 const url=new URL(request.url),runId=pathPattern.exec(url.pathname)?.[1];
 if(request.method!=="GET"||!env.logExportAdmission)return fail("report_export_not_enabled",404);
 const p=url.searchParams,projectId=p.get("project_id"),connectionId=p.get("connection_id");
 if(url.protocol!=="https:"||!runId||!isCircleCiUuid(runId)||!projectId||!connectionId||!id.test(projectId)||!id.test(connectionId)||
  p.getAll("project_id").length!==1||p.getAll("connection_id").length!==1||[...p.keys()].some(k=>k!=="project_id"&&k!=="connection_id")||request.headers.has("range")||
  [projectId,connectionId,runId,url.origin].some(v=>redactKnownSecrets(v,env)!==v))return fail("invalid_report_identity",400);
 let lease:ArtifactTransferLease|undefined,handedOff=false,budget:NetworkBudget|undefined;
 try{
  // Resolve only the authenticated connection registry. Scope errors are
  // handled by the same read API, never by caller-supplied provider URLs.
  const reportBudget=new NetworkBudget({requests:MAX_REQUESTS,bytes:MAX_PROVIDER,ms:MAX_MS});budget=reportBudget;
  let c:ReturnType<typeof createScopedRelayReadContext>;
  try{c=createScopedRelayReadContext(env,projectId,connectionId,reportBudget);}catch{return fail("scope_not_found",404);}
  lease=await env.logExportAdmission(request.signal);
  // Elapsed processing and authorization-refresh intervals must not inherit
  // wall-clock rollback. The first lease check remains unconditional.
  const started=performance.now(),active=()=>!request.signal.aborted&&!lease!.signal.aborted&&performance.now()-started<MAX_MS&&!reportBudget.snapshot().limit_reached;
  let lastAuthorization:number|undefined;
  const authorize=async(force=false)=>{
   if(request.signal.aborted||lease!.signal.aborted)throw new ArtifactTransferError(401);
   if(!active())throw Error("sealed_report_budget");
   if(force||lastAuthorization===undefined||performance.now()-lastAuthorization>=5000){if(!await lease!.check())throw new ArtifactTransferError(401);lastAuthorization=performance.now();}
   if(request.signal.aborted||lease!.signal.aborted)throw new ArtifactTransferError(401);
   if(!active())throw Error("sealed_report_budget");
  };
  const read=async(path:string,params:Record<string,string>={})=>{
   await authorize();
   const q=new URLSearchParams({project_id:projectId,connection_id:connectionId});
   for(const [k,v] of Object.entries(params)){if(q.has(k))throw Error("sealed_job_identity");q.set(k,v);}
   const response=await handleReadOnlyRequest(new Request("https://internal.invalid"+path+"?"+q.toString(),{signal:lease!.signal}),env,undefined,reportBudget,false,false,c);
   if(!response.ok){const status=response.status,retry=response.headers.get("retry-after")??undefined;await discardResponseBody(response);throw new ReportReadError(status,retry);}
   return readBoundedJson<unknown>(response,524288);
  };
  await authorize();
  const selected=await c.adapter.getRun(c.scope,runId);
  if(selected.id!==runId||selected.projectId!==projectId||selected.providerPhase!=="ended"||!terminal.has(selected.status))return fail("report_run_not_terminal",409);
  if([selected.branch,selected.commitSha].some(v=>typeof v==="string"&&redactKnownSecrets(v,env)!==v))return fail("report_identity_redacted",409);
  const readWholeLog=async(j:{job_id:string;workflow_id:string},step:number,execution:number,stream:"stdout"|"stderr")=>{
   await authorize();
   // Shared cache is local to this exact report. The initial inventory in
   // collectObservedRun verifies workflow and run membership before log reads.
   const job=await c.adapter.getJob(c.scope,j.job_id);
   if(job.id!==j.job_id||job.projectId!==projectId||job.workflowId!==j.workflow_id||!job.steps?.some(e=>e.execution===execution&&e.actions.some(a=>a.stepNumber===step)))throw Error("sealed_job_identity");
   const projection=createRelayWholeLogProjection(JSON.stringify([projectId,connectionId,j.job_id,step,execution,stream]),env);
   const result=await c.adapter.consumeJobLog(c.scope,j.job_id,{step,execution,stream},chunk=>{if(request.signal.aborted||lease!.signal.aborted)throw new ArtifactTransferError(401);if(!active())throw Error("sealed_report_budget");projection.accept(chunk);});
   const meta=projection.finish(result.truncated);
   if(!active())throw Error("sealed_log_incomplete");
   return {...meta,job_id:j.job_id,project_id:projectId,connection_id:connectionId,step_num:step,execution,stream,read_only:true,data_trust:"untrusted_ci_output",network_budget:reportBudget.snapshot()};
  };
  const report=await collectObservedRun({scope:{schema_version:1,bridge_origin:url.origin,provider:"circleci",project_id:projectId,connection_id:connectionId,run_id:runId},selected,read,active,knownSecrets:[env.CIRCLECI_TOKEN,env.WEB_ACCESS_TOKEN,env.MCP_ACCESS_TOKEN,env.CIRCLECI_WEBHOOK_SECRET,...(env.redactionOnlySecrets??[])].filter((x):x is string=>typeof x==="string"&&x.length>0),readWholeLog,large:true,limits:{jobs:40,actions:100,requests:MAX_REQUESTS}});
  await authorize();
  const payload={...report,report_transport:"authorized_web_report_v1",observed_revision:selected.commitSha??null,observed_branch:selected.branch??null,independent_revision_verified:false,provider_requests:reportBudget.snapshot().requests_used,provider_source_bytes:reportBudget.snapshot().buffered_bytes};
  const enc=new TextEncoder(),hash=createHash("sha256");let bytes=0;
  // Measure and hash without materializing another 64 MiB JSON string.
  for(const s of jsonFragments(payload)){if(!active())throw Error("sealed_report_budget");const part=enc.encode(s);bytes+=part.byteLength;if(bytes>MAX_JSON)throw Error("sealed_report_size_limit");hash.update(part);}
  const digest=hash.digest("hex");
  await authorize(true);await lease.reserve(bytes);await authorize(true);
  const fragments=jsonFragments(payload);
  const body=new ReadableStream<Uint8Array>({
   pull(controller){const value=fragments.next();if(value.done){controller.close();return;}controller.enqueue(enc.encode(value.value));},
   cancel(){fragments.return?.(undefined);}
  },{highWaterMark:0});
  const response=artifactDownloadResponse({body,size:bytes},lease,"ci-report.json");
  response.headers.set("x-znect-report-format","observed-run-export-v1");
  response.headers.set("x-znect-report-project",projectId);
  response.headers.set("x-znect-report-connection",connectionId);
  response.headers.set("x-znect-report-run",runId);
  response.headers.set("x-znect-report-sha256",digest);
  response.headers.set("x-znect-report-bytes",String(bytes));
  handedOff=true;return response;
 }catch(error){
  if(error instanceof ArtifactTransferError)return fail(error.status===401?"report_authorization_expired":error.status===429?"report_quota_exhausted":"report_admission_unavailable",error.status,error.retryAfterSeconds===undefined?undefined:String(error.retryAfterSeconds));
  if(error instanceof CircleCiRateLimitError)return fail("circleci_rate_limited",429,error.retryAfterSeconds===null?undefined:String(error.retryAfterSeconds));
  const used=budget?.snapshot();
  if(used?.upstream_rate_limited)return fail("circleci_rate_limited",429,used.retry_after_seconds===null?undefined:String(used.retry_after_seconds));
  if(used?.limit_reached)return fail("report_capacity_exceeded",413);
  if(error instanceof ReportReadError)return fail("report_read_failed",[400,401,403,404,409,413,429,502,503].includes(error.status)?error.status:502,error.retry);
  if(error instanceof Error&&/^sealed_(?:report_budget|report_size_limit|multipart_size_limit)$/.test(error.message))return fail("report_capacity_exceeded",413);
  // Never publish partial data or echo raw provider errors.
  return fail("report_collection_incomplete",502);
 }finally{if(!handedOff&&lease)await releaseArtifactLease(lease);}
}
