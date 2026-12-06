// Operator-approved, read-only two-project live acceptance. No raw CI output or secrets printed.
import { pathToFileURL } from "node:url";
const ID=/^[a-z0-9][a-z0-9-]{1,62}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=code=>{throw Error(code);};
export async function probeTwoProjects({origin,token,scopes,expectedSha},fetcher=fetch){
  let url;try{url=new URL(origin);}catch{fail("invalid_origin");}
  if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash)fail("invalid_origin");
  if(typeof token!=="string"||!token.trim())fail("missing_token");
  if(!/^[a-f0-9]{40}$/.test(expectedSha||""))fail("invalid_expected_sha");
  if(!Array.isArray(scopes)||scopes.length!==2||scopes.some(s=>!s||!ID.test(s.project_id||"")||!ID.test(s.connection_id||"")||Object.keys(s).some(k=>!["project_id","connection_id"].includes(k)))||scopes[0].project_id===scopes[1].project_id)fail("invalid_scopes");
  async function get(path,auth=true,expected=200){
    let r;try{r=await fetcher(url.origin+path,{method:"GET",redirect:"error",cache:"no-store",headers:{Accept:"application/json",...(auth?{Authorization:"Bearer "+token}:{})},signal:AbortSignal.timeout(20000)});}catch{fail("network_or_tls_failure");}
    if(r.status!==expected){await r.body?.cancel();fail("unexpected_http_"+r.status);}
    if(expected===401||expected===404){await r.body?.cancel();return null;}
    if(!r.body)fail("missing_response");
    const reader=r.body.getReader(),chunks=[];let size=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>600000){await reader.cancel();fail("response_limit");}chunks.push(value);}}finally{reader.releaseLock();}
    try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{fail("invalid_json");}
  }
  const health=await get("/health",false);
  if(health?.service!=="znect-ci-bridge"||health?.edition!=="standard"||health?.mode!=="read-only"||health?.status!=="ok")fail("wrong_runtime");
  await get("/mcp",false,404);await get("/api/v1/projects",false,401);
  const runtime=await get("/api/v1/runtime");
  if(runtime?.edition!=="standard"||runtime.mcp_enabled!==false||runtime.registry_status!=="configured"||runtime.configured_source_sha!==expectedSha||runtime.configuration?.circleci_token_present!==true||runtime.configuration?.api_rate_limiter_binding_present!==true||runtime.configuration?.event_store_binding_present!==true)fail("runtime_configuration_mismatch");
  const registry=await get("/api/v1/projects");
  const rows=[];
  for(const scope of scopes){
    if(!registry.projects?.find(p=>p.id===scope.project_id)?.connections?.some(c=>c.id===scope.connection_id&&c.provider==="circleci"))fail("scope_not_registered");
    const q=new URLSearchParams(scope);
    const status=await get("/api/v1/status?"+q);
    if(status.project?.id!==scope.project_id||status.connection?.id!==scope.connection_id||status.connected!==true||status.provider_availability!=="available"||status.permissions!=="read-only")fail("provider_read_failed");
    const runs=await get("/api/v1/runs?limit=3&"+q);
    if(!Array.isArray(runs.runs)||runs.response_truncated===true||runs.runs.some(r=>!UUID.test(r?.id||"")||r.projectId!==scope.project_id))fail("run_scope_mismatch");
    if(!runs.runs.length)fail("no_existing_run");
    const run=runs.runs.find(r=>["failed","failure"].includes(r.status))||runs.runs[0];
    const report=await get("/api/v1/diagnostics/"+run.id+"?mode=observed&"+q);
    if(report.project?.id!==scope.project_id||report.connection?.id!==scope.connection_id||report.run?.id!==run.id||report.run?.projectId!==scope.project_id||report.diagnostics_mode!=="observed"||report.read_only!==true)fail("diagnostics_scope_mismatch");
    const complete=report.diagnostics_summary?.incomplete===false&&report.response_truncated!==true;
    const workflowReports=Array.isArray(report.workflows)?report.workflows:[];
    const logs=workflowReports.flatMap(w=>Array.isArray(w.failed_jobs)?w.failed_jobs:[]).flatMap(j=>Array.isArray(j.failed_step_logs)?j.failed_step_logs:[]);
    const readable=logs.some(l=>[l.stdout,l.stderr].some(v=>typeof v==="string"&&v.length>0&&v!=="Unable to retrieve this output stream."));
    rows.push({scope,run_id:run.id,diagnostics_complete:complete,failed_step_log_observed:readable});
  }
  if(rows[0].run_id===rows[1].run_id)fail("duplicate_run_identity");
  for(let i=0;i<2;i++){
    const q=new URLSearchParams(rows[1-i].scope);
    const denied=await get("/api/v1/diagnostics/"+rows[i].run_id+"?mode=observed&"+q,true,502);
    if(denied?.code!=="diagnostics_run_ownership")fail("cross_scope_denial_not_proven");
  }
  return {edition:"standard",configured_source_sha:expectedSha,configured_sha_matches:true,deployment_proven:false,provider_reads:"passed",cross_scope_run_denial:"passed",projects:rows.map(r=>({...r.scope,diagnostics_complete:r.diagnostics_complete,failed_step_log_observed:r.failed_step_log_observed})),full_log_acceptance:rows.every(r=>r.failed_step_log_observed),webhook_delivery_verified:false,physical_android_verified:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const scopes=JSON.parse(process.env.BRIDGE_SCOPES||"[]");
    console.log(JSON.stringify(await probeTwoProjects({origin:process.env.STANDARD_ORIGIN,token:process.env.WEB_ACCESS_TOKEN,scopes,expectedSha:process.env.EXPECTED_SOURCE_SHA}),null,2));
  }catch(e){const code=e instanceof Error?e.message:"probe_failed";console.error("FAIL: "+(/^(?:[a-z_]+|unexpected_http_[0-9]{3})$/.test(code)?code:"probe_failed"));process.exitCode=1;}
}
