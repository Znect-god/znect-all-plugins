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
  const {token,projectId,connectionId,expectedSha,runId}=options;
  if(typeof token!=="string"||!token.trim())fail("Set WEB_ACCESS_TOKEN in protected process environment.");
  if(!ID.test(projectId??"")||!ID.test(connectionId??""))fail("Set explicit project and connection IDs.");
  if(expectedSha!==undefined&&!/^[a-f0-9]{40}$/i.test(expectedSha))fail("Expected SHA must contain 40 hex characters.");
  if(runId!==undefined&&!UUID.test(runId))fail("Invalid explicit diagnostic run UUID.");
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
  if(status.connected!==true||status.provider_availability!=="available"||status.permissions!=="read-only")fail("Live CircleCI read probe failed.");
  const runs=await get("/api/v1/runs?limit=3&"+scope);
  if(!Array.isArray(runs.runs)||runs.response_truncated===true)fail("Runs response missing or truncated.");
  let diagnostics=null;
  if(runId){
    const details=await get("/api/v1/runs/"+runId+"?"+scope);
    const report=await get("/api/v1/diagnostics/"+runId+"?"+scope);
    if(details.run?.id!==runId||report.run?.id!==runId)fail("Diagnostic run identity mismatch.");
    diagnostics={run_id:runId,workflow_count:Array.isArray(details.workflows)?details.workflows.length:null,
      incomplete:report.response_truncated===true||report.diagnostics_summary?.incomplete!==false};
  }
  return {edition:"standard",checked_at:new Date().toISOString(),project_id:projectId,connection_id:connectionId,
    configured_source_sha:runtime.configured_source_sha??null,configured_sha_matches:expectedSha!==undefined?true:null,
    deployment_proven:false,provider_read_probe:"passed",runs_returned:runs.runs.length,
    webhook_configured:runtime.configuration.webhook_secret_present===true&&runtime.configuration.event_store_binding_present===true,
    webhook_delivery_verified:false,diagnostics};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  probeStandard({origin:process.env.STANDARD_ORIGIN,token:process.env.WEB_ACCESS_TOKEN,projectId:process.env.BRIDGE_PROJECT_ID,
    connectionId:process.env.BRIDGE_CONNECTION_ID,expectedSha:process.env.EXPECTED_SOURCE_SHA,runId:process.env.BRIDGE_RUN_ID})
    .then(result=>console.log(JSON.stringify(result,null,2))).catch(error=>{console.error("FAIL: "+(error instanceof Error?error.message:"Probe failed."));process.exitCode=1;});
}
