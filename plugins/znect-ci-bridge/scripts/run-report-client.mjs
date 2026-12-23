// Exact-run report for any authorized CircleCI Web connection. No owner grant,
// private publisher, credentials storage or additional permissions.
import {collectObservedRun,verifyExportedRunReport} from "./observed-run-report.mjs";
import {collectObservedLog,collectWholeObservedLog,readAuthorizedBridgeJson,readAuthorizedRunExport,privateFileSink,ObservedLogError} from "./observed-log-client.mjs";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
const MiB=1024*1024,ID=/^[a-z0-9][a-z0-9-]{1,62}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const rec=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const deny=code=>{throw new ObservedLogError(code);};
const allowedScope=["provider","projectId","connectionId","runId"];
const terminal=new Set(["success","succeeded","failed","failure","canceled","cancelled","not_run"]);
export async function collectCircleCiRunReport({origin,scope,token,fetcher=globalThis.fetch,signal,deadlineMs=300000,maxRequests=128,maxPages=16,maxSourceBytes=128*MiB,transport="report"}){
 if(!rec(scope)||Object.keys(scope).length!==allowedScope.length||!allowedScope.every(k=>Object.hasOwn(scope,k))||scope.provider!=="circleci"||typeof scope.projectId!=="string"||!ID.test(scope.projectId)||typeof scope.connectionId!=="string"||!ID.test(scope.connectionId)||typeof scope.runId!=="string"||!UUID.test(scope.runId))deny("invalid_scope");
 if(!int(deadlineMs,1,300000)||!int(maxRequests,1,256)||!int(maxPages,1,128)||!int(maxSourceBytes,25*MiB,1024*MiB)||typeof fetcher!=="function"||!["report","whole","range"].includes(transport))deny("invalid_client_options");
 scope=Object.freeze({...scope});
 const stop=AbortSignal.any([AbortSignal.timeout(deadlineMs),...(signal?[signal]:[])]);
 const end=performance.now()+deadlineMs,active=()=>!stop.aborted&&performance.now()<end;
 let requests=0,sourceBytes=0,logBytes=0;
 const budgetFetch=(url,options)=>{
  if(!active())deny("cancelled_or_deadline");
  if(++requests>maxRequests)deny("report_request_budget");
  return fetcher(url,{...options,signal:AbortSignal.any([stop,options.signal])});
 };
 if(transport==="report"){
  const receipt=await readAuthorizedRunExport({origin,scope,token,signal:stop,fetcher:budgetFetch,deadlineAt:end});
  if(!active())deny("cancelled_or_deadline");
  let report;
  try{report=verifyExportedRunReport(receipt.value,{origin:new URL(origin).origin,projectId:scope.projectId,connectionId:scope.connectionId,runId:scope.runId,token,maxSourceBytes});}
  catch(e){deny(e?.message==="credential_echo"?"credential_echo":"report_content_integrity");}
  if(!active())deny("cancelled_or_deadline");
  return {...report,transport_requests:requests,transport_source_bytes_read:report.provider_source_bytes};
 }
 const read=async(path,params={})=>{
  const q=new URLSearchParams({project_id:scope.projectId,connection_id:scope.connectionId});
  for(const [k,v] of Object.entries(params)){if(q.has(k))deny("scope_mismatch");q.set(k,v);}
  return readAuthorizedBridgeJson({origin,path,params:q,token,signal:stop,fetcher:budgetFetch,deadlineAt:end});
 };
 const runPath="/api/v1/runs/"+scope.runId,first=await read(runPath);
 const selected=first?.run;
 if(first?.project?.id!==scope.projectId||first.project.provider!=="circleci"||first.connection?.id!==scope.connectionId||first.connection.provider!=="circleci"||selected?.id!==scope.runId||selected.projectId!==scope.projectId||selected.providerPhase!=="ended"||!terminal.has(selected.status))deny("run_identity_or_not_terminal");
 // Reuse the initial read exactly once; the shared collector still validates
 // all workflow/job identities, complete observed inventories and each digest.
 let firstPending=true;
 const scopedRead=async(path,params)=>{
  if(firstPending){firstPending=false;if(path!==runPath)deny("scope_mismatch");return first;}
  return read(path,params);
 };
 const readWholeLog=async(j,step,execution,stream)=>{
  let parts=[],receipt=null;
  const sink={write(s){logBytes+=Buffer.byteLength(s);if(logBytes>25*MiB)deny("report_size_limit");parts.push(s);},commit(r){receipt=r;},abort(){parts=[];}};
  if(maxSourceBytes-sourceBytes<25*MiB)deny("report_source_budget");
  const args={origin,scope:{provider:"circleci",projectId:scope.projectId,connectionId:scope.connectionId,jobId:j.job_id,step,execution,stream},token,sink,fetcher:budgetFetch,signal:stop,deadlineMs:Math.max(1,Math.floor(end-performance.now()))};
  if(transport==="whole")await collectWholeObservedLog({...args,runId:scope.runId,workflowId:j.workflow_id});
  else await collectObservedLog({...args,maxPages,maxSourceBytes:maxSourceBytes-sourceBytes,allowPrefix:false});
  if(!receipt||receipt.coverage!=="provider_response_eof"||receipt.complete_observed_view!==true||!int(receipt.pages,1,128)||transport==="whole"&&receipt.pages!==1)deny("log_incomplete");
  sourceBytes+=receipt.source_bytes_read_sum;
  const text=parts.join("");parts=[];
  return {job_id:j.job_id,project_id:scope.projectId,connection_id:scope.connectionId,step_num:step,execution,stream,read_only:true,data_trust:"untrusted_ci_output",log_view_version:2,coordinate_space:"normalized_redacted_utf16",coverage:receipt.coverage,source_truncated:false,provider_full_log_verified:false,snapshot:receipt.snapshot,observed_utf16_units:receipt.observed_utf16_units,observed_end_reached:true,pages_observed:receipt.pages,text};
 };
 const report=await collectObservedRun({scope:{schema_version:1,bridge_origin:new URL(origin).origin,provider:"circleci",project_id:scope.projectId,connection_id:scope.connectionId,run_id:scope.runId},selected,read:scopedRead,active,knownSecrets:[token],readWholeLog,large:true,limits:{jobs:40,actions:100,requests:maxRequests}});
 if(!active())deny("cancelled_or_deadline");
 return {...report,report_transport:transport==="whole"?"authorized_web_one_pass_v1":"authorized_web_range_v2",observed_revision:selected.commitSha??null,observed_branch:selected.branch??null,independent_revision_verified:false,transport_requests:requests,transport_source_bytes_read:sourceBytes};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 let sink;
 try{
  if(process.argv.length!==4)deny("usage_config_json_and_new_output_path");
  const config=JSON.parse(readFileSync(process.argv[2],"utf8"));
  if(!rec(config)||Object.keys(config).some(k=>!["origin","scope","deadlineMs","maxRequests","maxPages","maxSourceBytes","transport"].includes(k)))deny("invalid_config");
  sink=privateFileSink(process.argv[3]);
  const report=await collectCircleCiRunReport({...config,token:process.env.ZNECT_WEB_TOKEN});
  const data=JSON.stringify(report);
  if(Buffer.byteLength(data)>64*MiB)deny("report_serialization_limit");
  sink.write(data);sink.commit();
  console.log(JSON.stringify({status:report.status,coverage:report.coverage,transport_requests:report.transport_requests,provider_full_log_verified:false,artifact_contents_verified:false}));
 }catch(e){sink?.abort();const code=e instanceof ObservedLogError?e.code:typeof e?.message==="string"&&/^sealed_[a-z_]+$/.test(e.message)?e.message:"report_collection_failed";console.error(JSON.stringify({error:code,retry_after:e instanceof ObservedLogError?e.retryAfter:null}));process.exitCode=1;}
}
