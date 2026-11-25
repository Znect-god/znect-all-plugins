// Explicit operator-run, GET-only probe. No deployment, webhook POST or CircleCI mutation.
// Never logs raw responses, credentials, logs, arbitrary URLs or provider error bodies.
import { pathToFileURL } from "node:url";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ID=/^[a-z0-9][a-z0-9-]{1,62}$/;
function fail(message){throw new Error(message);}
function approvedOrigin(raw){
  let url;try{url=new URL(raw);}catch{fail("Set STANDARD_ORIGIN to the explicitly approved server origin.");}
  if(url.username||url.password||url.pathname!=="/"||url.search||url.hash)fail("Origin must not contain credentials, a path, query or fragment.");
  const local=["127.0.0.1","localhost","[::1]"].includes(url.hostname);
  if(url.protocol!=="https:"&&!(local&&url.protocol==="http:"))fail("Only HTTPS or local loopback HTTP is allowed.");
  return url.origin;
}
async function readJson(response){
  if(!response.body)fail("Missing JSON response.");
  const reader=response.body.getReader();const chunks=[];let length=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>600000){await reader.cancel();fail("Response exceeds probe byte budget.");}chunks.push(value);}}finally{reader.releaseLock();}
  try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{fail("Invalid JSON response.");}
}
export async function probeStandard(options,fetcher=fetch){
  const origin=approvedOrigin(options.origin);
  const {token,projectId,connectionId,expectedSha,runId,jobId,step,execution,artifactPath,artifactExecution}=options;
  if(typeof token!=="string"||!token.trim())fail("Set WEB_ACCESS_TOKEN in protected process environment.");
  if(!ID.test(projectId??"")||!ID.test(connectionId??""))fail("Set explicit project and connection IDs.");
  if(expectedSha!==undefined&&!/^[a-f0-9]{40}$/i.test(expectedSha))fail("Expected SHA must contain 40 hex characters.");
  if(runId!==undefined&&!UUID.test(runId))fail("Invalid explicit diagnostic run UUID.");
  if(jobId!==undefined&&(!runId||!UUID.test(jobId)))fail("Job probe requires an explicit run and job UUID.");
  const index=(value,max)=>typeof value==="number"&&Number.isSafeInteger(value)&&value>=0&&value<=max;
  if(step!==undefined&&(!jobId||!index(step,100000)))fail("Invalid log step selection.");
  if(execution!==undefined&&(step===undefined||!index(execution,10000)))fail("Invalid log execution selection.");
  if(artifactPath!==undefined&&(!jobId||typeof artifactPath!=="string"||artifactPath.length>512||! /\.(?:xml|json|jsonl|txt|log)$/i.test(artifactPath)||artifactPath.split("/").some(p=>!p||p==="."||p==="..")||/[\\\u0000-\u001f\u007f]/.test(artifactPath)||/(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(artifactPath)))fail("Invalid diagnostic text artifact selection.");
  if(artifactExecution!==undefined&&(artifactPath===undefined||!index(artifactExecution,10000)))fail("Invalid artifact execution selection.");
  const scope=new URLSearchParams({project_id:projectId,connection_id:connectionId});
  async function get(path,auth=true,expected=200){
    let response;
    try{response=await fetcher(origin+path,{method:"GET",headers:{Accept:"application/json",...(auth?{Authorization:"Bearer "+token}:{})},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});}
    catch{fail("Network or TLS failure on read-only probe.");}
    if(response.status!==expected){try{await response.body?.cancel();}catch{}fail("Probe returned HTTP "+response.status+"; expected "+expected+".");}
    if(expected!==200){try{await response.body?.cancel();}catch{}return null;}
    return readJson(response);
  }
  const health=await get("/health",false);
  if(health.service!=="znect-ci-bridge"||health.edition!=="standard"||health.mode!=="read-only")fail("Not the current Standard runtime; refusing to send a token.");
  await get("/mcp",false,404);
  await get("/api/v1/runtime",false,401);
  const runtime=await get("/api/v1/runtime");
  if(runtime.edition!=="standard"||runtime.mcp_enabled!==false||runtime.registry_status!=="configured"||
      runtime.configuration?.circleci_token_present!==true||runtime.configuration?.api_rate_limiter_binding_present!==true)fail("Runtime is not configured for Standard reads.");
  if(expectedSha!==undefined&&runtime.configured_source_sha!==expectedSha.toLowerCase())fail("Configured source SHA mismatch; check deployment metadata separately.");
  const projects=await get("/api/v1/projects");
  const project=projects.projects?.find(p=>p.id===projectId);
  if(!project?.connections?.some(c=>c.id===connectionId&&c.provider==="circleci"))fail("Selected project/connection is not registered.");
  const status=await get("/api/v1/status?"+scope);
  if(status.project?.id!==projectId||status.connection?.id!==connectionId||status.connected!==true||status.provider_availability!=="available"||status.permissions!=="read-only")fail("Live CircleCI read probe failed.");
  const runs=await get("/api/v1/runs?limit=3&"+scope);
  if(!Array.isArray(runs.runs)||runs.runs.some(run=>!UUID.test(run?.id??"")||run.projectId!==projectId)||runs.response_truncated===true)fail("Runs response missing or truncated.");
  let diagnostics=null,job=null;
  if(runId){
    const details=await get("/api/v1/runs/"+runId+"?"+scope);
    const report=await get("/api/v1/diagnostics/"+runId+"?"+scope);
    for(const data of [details,report])if(data.project?.id!==projectId||data.connection?.id!==connectionId||data.run?.id!==runId||data.run?.projectId!==projectId)fail("Diagnostic run identity mismatch.");
    if(jobId){
      if(!details.workflows?.some(w=>Array.isArray(w.jobs)&&w.jobs.some(j=>j.id===jobId&&j.projectId===projectId)))fail("Selected job was not observed within the specified run.");
      const base="/api/v1/jobs/"+jobId;
      const jobRead=async(suffix,params={})=>{
        const q=new URLSearchParams(scope);for(const [key,value] of Object.entries(params))q.set(key,String(value));
        const result=await get(base+suffix+"?"+q);
        if(result.job_id!==jobId||result.project_id!==projectId||result.connection_id!==connectionId||result.read_only!==true||result.data_trust!=="untrusted_ci_output")fail("Job probe identity mismatch.");
        return result;
      };
      const info=await jobRead("");
      if(info.job?.id!==jobId||info.job?.projectId!==projectId)fail("Job details identity mismatch.");
      const tests=await jobRead("/tests",{max_chars:3000});
      const artifacts=await jobRead("/artifacts");
      if(!Array.isArray(artifacts.artifacts)||typeof tests.results!=="string")fail("Missing job probe response fields.");
      job={job_id:jobId,details_verified:true,tests_read:true,tests_truncated:tests.truncated===true||tests.response_truncated===true,artifacts_listed:artifacts.artifacts.length,artifact_list_partial:artifacts.response_truncated===true,log_read:false,artifact_read:false};
      if(step!==undefined){
        if(!info.job.steps?.some(s=>s.execution===(execution??0)&&s.actions?.some(a=>a.stepNumber===step)))fail("Log step was not observed in job details.");
        const log=await jobRead("/logs",{step_num:step,execution:execution??0,stream:"stderr",max_chars:3000});
        if(log.step_num!==step||log.execution!==(execution??0)||log.stream!=="stderr"||typeof log.output!=="string")fail("Log identity mismatch.");
        job.log_read=true;job.log_truncated=log.truncated===true||log.response_truncated===true;
      }
      if(artifactPath!==undefined){
        const matches=artifacts.artifacts.filter(a=>a.path===artifactPath&&(artifactExecution===undefined||a.execution===artifactExecution));
        if(matches.length!==1)fail("Artifact selection is missing or ambiguous in the observed list.");
        const params={artifact_path:artifactPath,max_chars:3000,...(matches[0].execution!==undefined?{execution:matches[0].execution}:{})};
        const artifact=await jobRead("/artifact",params);
        if(artifact.artifact_path!==artifactPath||(params.execution!==undefined&&artifact.execution!==params.execution)||typeof artifact.content!=="string")fail("Artifact identity mismatch.");
        job.artifact_read=true;job.artifact_truncated=artifact.truncated===true||artifact.response_truncated===true;
      }
    }
    diagnostics={run_id:runId,workflow_count:Array.isArray(details.workflows)?details.workflows.length:null,
      incomplete:report.response_truncated===true||report.diagnostics_summary?.incomplete!==false};
  }
  return {edition:"standard",checked_at:new Date().toISOString(),project_id:projectId,connection_id:connectionId,
    configured_source_sha:runtime.configured_source_sha??null,configured_sha_matches:expectedSha!==undefined?true:null,
    deployment_proven:false,provider_read_probe:"passed",runs_returned:runs.runs.length,
    webhook_configured:runtime.configuration.webhook_secret_present===true&&runtime.configuration.event_store_binding_present===true,
    webhook_delivery_verified:false,diagnostics,job};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const optionalNumber=key=>process.env[key]===undefined?undefined:Number(process.env[key]);
  probeStandard({origin:process.env.STANDARD_ORIGIN,token:process.env.WEB_ACCESS_TOKEN,projectId:process.env.BRIDGE_PROJECT_ID,
    connectionId:process.env.BRIDGE_CONNECTION_ID,expectedSha:process.env.EXPECTED_SOURCE_SHA,runId:process.env.BRIDGE_RUN_ID,jobId:process.env.BRIDGE_JOB_ID,step:optionalNumber("BRIDGE_STEP_NUM"),execution:optionalNumber("BRIDGE_EXECUTION"),artifactPath:process.env.BRIDGE_ARTIFACT_PATH,artifactExecution:optionalNumber("BRIDGE_ARTIFACT_EXECUTION")})
    .then(result=>console.log(JSON.stringify(result,null,2))).catch(error=>{console.error("FAIL: "+(error instanceof Error?error.message:"Probe failed."));process.exitCode=1;});
}
