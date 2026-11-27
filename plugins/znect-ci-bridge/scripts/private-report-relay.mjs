import {parsePilot,relayRoute,DIAGNOSTIC_PROTOCOL,isPreflightDiagnosticStatus} from "./private-pilot-scheduler.mjs";
// Opt-in, one-run, metadata-only relay. No CLI entrypoint or automatic scheduling.
// Runtime must invoke this from a trusted process, never from project build code.
const OWNER_REPO = "Znect-god/znect-build";
const BRANCH = "ci-reports";
const API = "https://api.github.com";
const BRIDGE = "https://znect-ci-bridge.znect699.workers.dev";
const PROJECT = "znect-build", CONNECTION = "circleci-main";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA = /^[a-f0-9]{40}$/;
const REQUEST = /^[a-z0-9][a-z0-9-]{7,79}$/;
const STATES = new Set(["success","succeeded","failed","failure","running","created","pending","queued","canceled","cancelled","on_hold","not_run","unknown"]);
const SOURCE_STATES = new Set(["available","partial","unavailable","empty","none_found","not_applicable"]);
const STAGES = new Map([
  ["Validate exact Forge APK build request","validate_request"],
  ["Fetch and verify exact Forge source commit","fetch_source"],
  ["Materialize verified Forge source","materialize_source"],
  ["Verify JDK and install pinned Android SDK","prepare_android_sdk"],
  ["Run Forge debug unit tests and Android lint","test_and_lint"],
  ["Assemble debug APK","assemble_apk"],
  ["Verify pinned trusted preflight code and isolated fixtures","verify_source_fixture"],
  ["Verify exact private Pro source without executing it","fetch_source"],
  ["Resolve candidate lockfile and install from it","resolve_node_dependencies"],
  ["TypeScript validation","typecheck"],
  ["Full regression and build","test_and_build"],
  ["Wrangler dry-run only","worker_dry_run"]
]);
// Workers supports manual redirects, not the Fetch standard's "error" mode.
// Never follow Location or forward an authorization header to another origin.
async function fetchNoRedirect(fetchImpl,url,init) {
  const response=await fetchImpl(url,init);
  if(response.status>=300&&response.status<400){
    try{await response.body?.cancel();}catch{}
    throw Error("Relay redirect refused.");
  }
  return response;
}
const record = x => x !== null && typeof x === "object" && !Array.isArray(x);
const count = x => Number.isSafeInteger(x) && x >= 0 && x <= 1000000 ? x : null;
const state = x => STATES.has(x) ? x : "unknown";
const sourceState = x => SOURCE_STATES.has(x) ? x : "unavailable";
const id = x => typeof x === "string" && UUID.test(x);
function validateRequest(r) {
  if (!record(r) || !relayRoute(r) ||
      typeof r.request_id !== "string" || !REQUEST.test(r.request_id) || !id(r.run_id) ||
      typeof r.recipe_sha !== "string" || !SHA.test(r.recipe_sha) ||
      typeof r.source_sha !== "string" || !SHA.test(r.source_sha) || (r.workflow_id!==undefined&&!id(r.workflow_id)) || (r.diagnostic_attempt!==undefined&&(!r.workflow_id||!Number.isInteger(r.diagnostic_attempt)||r.diagnostic_attempt<2||r.diagnostic_attempt>9)) || (r.single_execution_job_id!==undefined&&(!id(r.single_execution_job_id)||!r.workflow_id||!r.diagnostic_attempt||r.required_diagnostic_protocol!==DIAGNOSTIC_PROTOCOL))) throw new Error("Invalid Forge relay request.");
}
function testCounts(t) {
  if (!record(t) || t.count_scope !== "observed_records") return null;
  const counts = Object.fromEntries(["total","passed","failed","skipped","unknown"].map(k=>[k,count(t[k])]));
  return {...counts,count_scope:"observed_records",status:sourceState(t.status),incomplete:t.incomplete !== false};
}
// Never forward arbitrary log lines. Extract bounded, typed compiler/build signatures.
// Only relative project paths under app/src and fixed failure/task labels are emitted.
function errorSignatures(logs) {
  const findings=[],seen=new Set();
  let inspected=0,limited=false;
  const add=f=>{const k=JSON.stringify(f);if(seen.has(k))return;if(findings.length>=12){limited=true;return;}seen.add(k);findings.push(f);};
  if(!Array.isArray(logs))return {findings,inspected:false,limited:false};
  const tasks=new Set([":app:testDebugUnitTest",":app:lintDebug",":app:assembleDebug",":app:compileDebugKotlin",":app:compileDebugJavaWithJavac",":app:processDebugResources",":app:mergeDebugResources",":app:checkDebugAarMetadata"]);
  const kinds=[
    [/Central execution gate is closed/i,"source_execution_gate_closed"],
    [/Missing read-only ZNECT_BUILD_SOURCE_READ_TOKEN/i,"source_read_credential_missing"],
    [/Fetched source SHA does not match|Pinned source SHA verification failed/i,"source_revision_mismatch"],
    [/remote: Repository not found|fatal: repository .* not found/i,"source_repository_inaccessible"],
    [/Authentication failed|could not read Username|HTTP 401|HTTP 403/i,"source_authentication_failed"],
    [/unresolved reference/i,"unresolved_reference"],
    [/cannot find symbol/i,"cannot_find_symbol"],
    [/type mismatch|incompatible types/i,"type_mismatch"],
    [/overload resolution ambiguity/i,"ambiguous_overload"],
    [/expecting |syntax error|';' expected/i,"syntax_error"],
    [/duplicate class|redeclaration/i,"duplicate_declaration"],
    [/manifest merger failed/i,"manifest_merge_failed"],
    [/resource linking failed|aapt2.*error/i,"resource_link_failed"],
    [/could not resolve|could not find/i,"dependency_resolution_failed"],
    [/outofmemoryerror|java heap space/i,"out_of_memory"],
    [/failed tests|tests failed/i,"tests_failed"],
    [/lint found errors|lint found fatal/i,"lint_failed"]
  ];
  // Fixed, source-stage-only Git signatures. Never forward the matching line,
  // arbitrary paths, URLs, revisions, command arguments, or credentials.
  const fixedSourceCodes=new Map([
    ["CENTRAL_EXECUTION_GATE_CLOSED","source_execution_gate_closed"],
    ["SOURCE_TOKEN_MISSING","source_read_credential_missing"],
    ["SOURCE_TOKEN_FORMAT_INVALID","source_read_credential_invalid"],
    ["REPOSITORY_HTTP_404","source_repository_inaccessible"],
    ["REPOSITORY_HTTP_401","source_authentication_failed"],
    ["REPOSITORY_HTTP_403","source_authentication_failed"],
    ["SOURCE_REF_IDENTITY_MISMATCH","source_revision_mismatch"],
    ["COMMIT_IDENTITY_MISMATCH","source_revision_mismatch"],
    ["GIT_SHA_MISMATCH","source_revision_mismatch"],
    ["GIT_REPOSITORY_NOT_FOUND","source_repository_inaccessible"],
    ["GIT_AUTH_REJECTED","source_authentication_failed"],
    ["GIT_OBJECT_UNAVAILABLE","source_git_object_unavailable"],
    ["GIT_TRANSPORT_OR_TOOL_ERROR","source_git_transport_failed"],
    ["WRONG_BRANCH","source_recipe_branch_mismatch"],
    ["REQUEST_IDENTITY_MISMATCH","source_request_identity_mismatch"],
    ["REPOSITORY_IDENTITY_MISMATCH","source_repository_identity_mismatch"],
    ["GIT_INIT_FAILED","source_git_local_failure"]
  ]);
  const gitKinds=[
    [/invalid username or (?:password|token)|bad credentials|password authentication.*(?:removed|not supported)|terminal prompts disabled|permission denied \(publickey\)|HTTP(?:\/[\d.]+)?\s+(?:401|403)\b|requested URL returned error:\s*(?:401|403)\b|write access to repository not granted/i,"source_authentication_failed"],
    [/not our ref|unadvertised object|couldn.t find remote ref|could not find remote ref|no such ref|remote ref does not exist|invalid reference|bad object|unknown revision|reference is not a tree|not a valid object name/i,"source_git_object_unavailable"],
    [/requested URL returned error:\s*404\b|repository .* not found/i,"source_repository_inaccessible"],
    [/could not resolve (?:host|proxy)|name or service not known|temporary failure in name resolution/i,"source_git_dns_failed"],
    [/SSL certificate problem|certificate verify failed|TLS|SSL connect error|gnutls_handshake/i,"source_git_tls_failed"],
    [/connection timed out|operation timed out|failed to connect|connection refused|connection reset|network is unreachable|could not connect|requested URL returned error:\s*5\d\d\b/i,"source_git_transport_failed"],
    [/RPC failed|early EOF|unexpected disconnect|fetch-pack:|index-pack failed|invalid index-pack output|remote end hung up unexpectedly/i,"source_git_transfer_failed"],
    [/dubious ownership|not a git repository|cannot (?:lock|update) ref|unable to create .*lock|no space left on device|read-only file system|permission denied/i,"source_git_local_failure"],
    [/URL rejected|URL using bad\/illegal format|malformed input to a URL|bad URL|illegal URL|unsupported protocol|port number was not a decimal number/i,"source_git_url_invalid"],
    [/proxy authentication required|CONNECT tunnel failed|proxy CONNECT aborted|received HTTP code .* from proxy/i,"source_git_proxy_failed"],
    [/HTTP\/2 stream|HTTP\/2 framing|HTTP\/3|HTTP\/2 protocol|HTTP\/2 error|HTTP\/2 stream .* not closed cleanly/i,"source_git_http_protocol_failed"],
    [/server certificate verification failed|error setting certificate|problem with the SSL CA cert|CAfile:|CApath:|certificate has expired|certificate is not yet valid/i,"source_git_tls_failed"],
    [/redirect.*(?:loop|maximum|too many)|maximum.*redirects/i,"source_git_redirect_failed"],
    [/could not read from remote repository/i,"source_git_remote_read_failed"],
    [/fatal:.*unable to access/i,"source_git_remote_access_failed"],
    [/\bfatal:/i,"source_git_fatal_unclassified"]
  ];
  for(const entry of logs.slice(0,3)){
    for(const stream of ["stdout","stderr"]){
      const raw=entry?.[stream];
      if(typeof raw!=="string"||raw.length===0||raw==="Unable to retrieve this output stream.")continue;
      inspected++;
      if(raw.length>12000)limited=true;
      const lines=raw.slice(0,12000).split(/\r?\n/);
      for(const line of lines){
        if(line.length>1500){limited=true;continue;}
        if(STAGES.get(entry?.action_name)==="fetch_source"){
          const fixed=fixedSourceCodes.get(line.trim());
          if(fixed){add({kind:fixed});continue;}
          // Parse only a numeric HTTP error code from an exact provider phrase.
          // Do not capture URLs, arbitrary suffixes, credentials, or raw log text.
          const codeMatch=/(?:requested URL returned error:\s*|HTTP code\s+)([45]\d\d)\b/i.exec(line);
          const httpStatus=codeMatch?Number(codeMatch[1]):null;
          if(httpStatus!==null&&![401,403,404].includes(httpStatus)&&httpStatus<500)
            add({kind:"source_git_http_error",http_status:httpStatus});
          const gitKind=gitKinds.find(([re])=>re.test(line))?.[1];
          if(gitKind){add({kind:gitKind});continue;}
        }
        const task=/Execution failed for task '(:app:[A-Za-z0-9]+)'/.exec(line)?.[1];
        if(tasks.has(task))add({kind:"gradle_task_failed",task});
        const kind=kinds.find(([re])=>re.test(line))?.[1];
        if(!kind)continue;
        // Match only a project-relative source path; drop absolute paths and all free-form text.
        const loc=/(?:^|[\/\\\s])((?:app\/src\/)[A-Za-z0-9_./-]{1,160}\.(?:kt|java|xml)):(\d{1,6})(?::(\d{1,5}))?/.exec(line);
        if(loc&&!loc[1].split("/").some(x=>x===".."||x==="."||x==="")){
          const file=loc[1],lineNumber=Number(loc[2]),column=loc[3]?Number(loc[3]):null;
          if(lineNumber>0){add({kind,file,line:lineNumber,column});continue;}
        }
        add({kind});
      }
    }
  }
  if(logs.length>3)limited=true;
  return {findings,inspected:inspected>0,limited};
}
export function buildPrivateReport(request, data) {
  validateRequest(request);
  if (!record(data) || data.project?.id !== PROJECT || data.connection?.id !== CONNECTION ||
      data.data_trust !== "untrusted_ci_output" || data.run?.id !== request.run_id ||
      data.run?.projectId !== PROJECT || data.run?.commitSha !== request.recipe_sha ||
      (request.project_id!=="znect-forge"&&data.run?.branch!==request.recipe_branch) ||
      data.response_truncated === true || !Array.isArray(data.workflows) || data.workflows.length > 5) {
    throw new Error("CI report identity, recipe SHA or completeness envelope mismatch.");
  }
  if(request.workflow_id&&(data.diagnostics_scope!=="targeted_workflow"||data.targeted_workflow_id!==request.workflow_id||
     data.workflows.length!==1||data.workflows[0]?.workflow?.id!==request.workflow_id))
    throw Error("Workflow identity mismatch.");
  // The single-execution interpretation hint is job-specific, not a workflow-wide override.
  if(data.single_execution_job_id!==request.single_execution_job_id)
    throw Error("CI report identity, recipe SHA or completeness envelope mismatch.");
  if(request.required_diagnostic_protocol!==undefined&&(!request.diagnostic_attempt||request.required_diagnostic_protocol!==DIAGNOSTIC_PROTOCOL||data.diagnostic_protocol!==DIAGNOSTIC_PROTOCOL))
    throw Error("CI report identity, recipe SHA or completeness envelope mismatch.");
  const runStatus = state(data.run.status);
  if (!["success","succeeded","failed","failure","canceled","cancelled","not_run"].includes(runStatus)||
      data.run.providerPhase!=="ended") {
    throw new Error("Run has no confirmed terminal status.");
  }
  const workflows = [];
  const seenWorkflows = new Set(), seenJobs = new Set();
  let partial = !!request.workflow_id || data.diagnostics_summary?.incomplete !== false;
  for (const w of data.workflows) {
    if (!record(w) || !id(w.workflow?.id) || w.workflow.runId !== request.run_id ||
        seenWorkflows.has(w.workflow.id) || !Array.isArray(w.failed_jobs) || w.failed_jobs.length > 3) {
      throw new Error("Workflow identity mismatch.");
    }
    seenWorkflows.add(w.workflow.id);
    if (w.jobs_truncated === true || w.jobs_status === "unavailable" || count(w.failed_jobs_observed) === null || w.failed_jobs_observed !== w.failed_jobs.length) partial = true;
    const jobs = [];
    for (const j of w.failed_jobs) {
      const jobId = j?.job?.id ?? j?.job_id;
      if (!id(jobId) || seenJobs.has(jobId) || (j.job && (j.job.projectId !== PROJECT ||
          j.job.runId !== request.run_id || j.job.workflowId !== w.workflow.id))) throw new Error("Job identity mismatch.");
      seenJobs.add(jobId);
      if (!j.job || j.diagnostics_status==="unavailable") partial = true;
      const steps = [];
      if (Array.isArray(j.failed_steps)) {
        if (j.failed_steps.length > 40) partial = true;
        for (const step of j.failed_steps.slice(0,40)) {
          // CircleCI groups actions by parallel execution; the action, not its group, names the step.
          if (!Array.isArray(step?.actions)) {partial=true;continue;}
          if (step.actions.length > 20) partial=true;
          for (const action of step.actions.slice(0,20)) {
            steps.push({stage:STAGES.get(action?.name) ?? "other",execution:count(step.execution),step:count(action?.stepNumber),
              exit_code:Number.isInteger(action?.exitCode)&&action.exitCode>=-255&&action.exitCode<=255?action.exitCode:null});
          }
        }
      }
      if(steps.length>40)partial=true;
      const signatures=errorSignatures(j.failed_step_logs);
      if(signatures.limited||(request.project_id!=="znect-forge"&&!signatures.inspected))partial=true;
      const detailStatus=["available","job_detail_identity","job_project_ownership","job_workflow_ownership","job_step_shape","job_execution_shape","job_execution_index","job_execution_steps","job_execution_limit","job_execution_array_entries","job_execution_object_keys","job_execution_outer_type","job_provider_not_found","job_provider_auth","job_provider_rate_limit","job_provider_budget","job_detail_unavailable"].includes(j.job_detail_status)?j.job_detail_status:"unknown";
      // Only a fixed sequence of field/type labels may leave the Worker.
      const executionSchema=detailStatus==="job_execution_index"&&typeof j.job_execution_schema==="string"&&
        j.job_execution_schema.length<=640&&/^index=(absent|null|array|object|string|integer|number|boolean|other);execution=(absent|null|array|object|string|integer|number|boolean|other);num=(absent|null|array|object|string|integer|number|boolean|other);number=(absent|null|array|object|string|integer|number|boolean|other);node_index=(absent|null|array|object|string|integer|number|boolean|other);execution_index=(absent|null|array|object|string|integer|number|boolean|other);parallel_execution_index=(absent|null|array|object|string|integer|number|boolean|other);parallel_run_index=(absent|null|array|object|string|integer|number|boolean|other);parallel_index=(absent|null|array|object|string|integer|number|boolean|other);run_index=(absent|null|array|object|string|integer|number|boolean|other);parallel_run=(absent|null|array|object|string|integer|number|boolean|other);position=(absent|null|array|object|string|integer|number|boolean|other);id=(absent|null|array|object|string|integer|number|boolean|other);steps=(absent|null|array|object|string|integer|number|boolean|other);actions=(absent|null|array|object|string|integer|number|boolean|other);parallelism=(absent|null|array|object|string|integer|number|boolean|other);job_parallelism=(absent|null|array|object|string|integer|number|boolean|other)$/.test(j.job_execution_schema)?j.job_execution_schema:null;
      jobs.push({id:jobId,status:state(j.job?.status),job_detail_status:detailStatus,
        ...(executionSchema?{job_execution_schema:executionSchema}:{}),tests:testCounts(j.test_summary),
        failed_steps:steps.slice(0,40),error_signatures:signatures.findings,error_signatures_inspected:signatures.inspected,
        error_signatures_limited:signatures.limited,logs_status:sourceState(j.failed_step_logs_status),
        test_results_status:sourceState(j.test_results_status),artifacts_status:sourceState(j.report_artifacts_status)});
    }
    workflows.push({id:w.workflow.id,status:state(w.workflow.status),jobs_observed:count(w.jobs_inspected),
      failed_jobs_observed:count(w.failed_jobs_observed),failed_jobs:jobs});
  }
  if(request.project_id!=="znect-forge"&&["failed","failure"].includes(runStatus)&&seenJobs.size===0)partial=true;
  // Project source SHA is REQUESTED, never claim it was observed in the run.
  return {schema_version:1,service:"znect-ci-bridge",data_trust:"untrusted_ci_output",
    request_id:request.request_id,project_id:request.project_id,build_target:request.build_target,
    ...(request.project_id!=="znect-forge"?{recipe_branch:request.recipe_branch}:{}),
    provider_project_id:PROJECT,connection_id:CONNECTION,run_id:request.run_id,
    recipe_sha:request.recipe_sha,requested_source_sha:request.source_sha,source_sha_verified:false,
    status:runStatus,provider_phase:"ended",workflows,diagnostics_partial:partial,raw_logs_included:false,
    ...(request.workflow_id?{diagnostics_scope:"targeted_workflow",targeted_workflow_id:request.workflow_id}:{}),
    ...(request.diagnostic_attempt?{diagnostic_attempt:request.diagnostic_attempt}:{}),
    ...(request.single_execution_job_id?{single_execution_job_id:request.single_execution_job_id}:{}),
    ...(data.diagnostic_protocol===DIAGNOSTIC_PROTOCOL?{diagnostic_protocol:DIAGNOSTIC_PROTOCOL}:{}),
    provenance_verified:false,read_only_circleci:true};
}
function encodeBase64(text) {
  const bytes=new TextEncoder().encode(text);
  let binary="";
  for(let i=0;i<bytes.length;i+=4096)binary+=String.fromCharCode(...bytes.subarray(i,i+4096));
  return btoa(binary);
}
async function boundedJson(response, maxBytes) {
  if (!response.body) throw new Error("Relay response has no body.");
  const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
  let size=0, text="";
  try {
    while (true) {
      const {done,value}=await reader.read();
      if (done) break;
      size+=value.byteLength;
      if (size>maxBytes) throw new Error("Relay response exceeds limit.");
      text+=decoder.decode(value,{stream:true});
    }
    text+=decoder.decode();
    return JSON.parse(text);
  } finally { try {await reader.cancel();} catch {} }
}
// A 200 at a deterministic path is not proof of the intended immutable record.
async function readExistingRecord(response,path,maxBytes) {
  try{
    const file=await boundedJson(response,2*maxBytes+8192);
    if(!record(file)||file.type!=="file"||file.path!==path||file.encoding!=="base64"||
      typeof file.sha!=="string"||!SHA.test(file.sha)||!Number.isSafeInteger(file.size)||
      file.size<1||file.size>maxBytes||typeof file.content!=="string")throw Error("invalid file");
    const encoded=file.content.replace(/[\r\n]/g,"");
    if(encoded.length!==4*Math.ceil(file.size/3)||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))
      throw Error("invalid encoding");
    const binary=atob(encoded);
    if(binary.length!==file.size)throw Error("invalid length");
    const data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(binary,c=>c.charCodeAt(0))));
    if(!record(data))throw Error("invalid record");
    return data;
  }catch{throw Error("Existing immutable relay record is invalid or mismatched.");}
}
function sameReportIdentity(data,request){
  return data.schema_version===1&&data.service==="znect-ci-bridge"&&data.data_trust==="untrusted_ci_output"&&
    data.request_id===request.request_id&&data.project_id===request.project_id&&data.build_target===request.build_target&&
    data.provider_project_id===PROJECT&&data.connection_id===CONNECTION&&data.run_id===request.run_id&&
    data.recipe_sha===request.recipe_sha&&data.requested_source_sha===request.source_sha&&
    (request.project_id==="znect-forge"||data.recipe_branch===request.recipe_branch)&&
    data.diagnostic_attempt===request.diagnostic_attempt&&data.targeted_workflow_id===request.workflow_id&&
    data.single_execution_job_id===request.single_execution_job_id&&
    data.source_sha_verified===false&&data.provenance_verified===false&&data.raw_logs_included===false&&data.read_only_circleci===true&&
    ["success","succeeded","failed","failure","canceled","cancelled","not_run"].includes(data.status)&&
    (data.provider_phase==="ended"||(request.project_id==="znect-forge"&&data.provider_phase===undefined))&&Array.isArray(data.workflows)&&
    (request.workflow_id===undefined?data.diagnostics_scope===undefined:data.diagnostics_scope==="targeted_workflow")&&
    (request.required_diagnostic_protocol===undefined||data.diagnostic_protocol===request.required_diagnostic_protocol);
}
function sameReceiptIdentity(data,pilot,status,runId,preflight,diagnosticStatus){
  return data.schema_version===1&&data.kind==="relay_control_status"&&data.request_id===pilot.request_id&&
    data.recipe_sha===pilot.recipe_sha&&data.status===status&&data.build_result===false&&data.provenance_verified===false&&
    (pilot.project_id==="znect-forge"||(data.project_id===pilot.project_id&&data.recipe_branch===pilot.recipe_branch&&data.build_target===pilot.build_target&&data.requested_source_sha===pilot.source_sha&&data.diagnostic_attempt===pilot.diagnostic_attempt))&&
    (data.build_target===undefined?!preflight:data.build_target===pilot.build_target)&&
    (data.requested_source_sha===undefined?!preflight:data.requested_source_sha===pilot.source_sha)&&
    (data.diagnostic_attempt===undefined||data.diagnostic_attempt===pilot.diagnostic_attempt)&&
    (data.single_execution_job_id===undefined?!pilot.single_execution_job_id:data.single_execution_job_id===pilot.single_execution_job_id)&&
    data.run_id===runId&&(runId===undefined?data.provider_phase===undefined:data.provider_phase==="ended")&&
    (diagnosticStatus?data.provider_outcome==="not_run":data.provider_outcome===undefined)&&
    (!preflight||(data.source_sha_verified===false&&data.job_success_verified===false));
}
export async function relayPrivateReport({enabled,request,webToken,githubToken,fetchImpl=fetch}) {
  if (enabled !== true) return {published:false,reason:"disabled"};
  validateRequest(request);
  if (typeof webToken!=="string" || !webToken || typeof githubToken!=="string" || !githubToken ||
      webToken===githubToken || /[\r\n]/.test(webToken+githubToken)) throw new Error("Independent relay credentials required.");
  const call=async(url,token,method="GET",body)=>{
    try {
      return await fetchNoRedirect(fetchImpl,url,{method,headers:{Authorization:"Bearer "+token,Accept:"application/json",
        ...(url.startsWith(API+"/")?{"User-Agent":"Znect-CI-Bridge","X-GitHub-Api-Version":"2022-11-28"}:{}),
        ...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),
        redirect:"manual",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(20000)});
    } catch(error) {
      if(error instanceof Error&&["Relay redirect refused.","Legacy run identity mismatch.","Legacy run identity mismatch: conflicting revision.","Legacy run identity mismatch: v3 revision format."].includes(error.message))throw error;
      throw new Error("Relay network request failed.");
    }
  };
  const gh=API+"/repos/"+OWNER_REPO;
  const metadata=await call(gh,githubToken);
  if(!metadata.ok) throw new Error("Cannot verify private GitHub destination.");
  const repo=await boundedJson(metadata,65536);
  if(repo.full_name!==OWNER_REPO || repo.private!==true || repo.visibility!=="private" || repo.archived!==false) {
    throw new Error("Relay destination is not the expected active private repository.");
  }
  const branch=await call(gh+"/branches/"+BRANCH,githubToken);
  if(!branch.ok) throw new Error("Dedicated report branch is not available.");
  const b=await boundedJson(branch,65536);
  if(b.name!==BRANCH) throw new Error("Report branch mismatch.");
  // Deterministic path known to ChatGPT from request_id alone, even before the run ID exists.
  const path="ci-reports/"+relayRoute(request)+"/"+request.request_id+(request.diagnostic_attempt?".diagnostic-"+request.diagnostic_attempt:"")+".json";
  const existing=await call(gh+"/contents/"+path+"?ref="+BRANCH,githubToken);
  if(existing.status===200){
    const data=await readExistingRecord(existing,path,65536);
    if(!sameReportIdentity(data,request))throw Error("Existing immutable relay record is invalid or mismatched.");
    return {published:false,reason:"already_exists",path,branch:BRANCH};
  }
  if(existing.status!==404){try{await existing.body?.cancel();}catch{}throw new Error("Cannot establish report path availability.");}
  try{await existing.body?.cancel();}catch{}
  const upstream=await call(BRIDGE+"/api/v1/diagnostics/"+request.run_id+"?project_id="+PROJECT+"&connection_id="+CONNECTION,webToken);
  if(!upstream.ok) {
    const status=upstream.status;
    let code=status===429?"diagnostics_rate_limited":status===413?"diagnostics_response_too_large":
      status===404?"diagnostics_http_404":status>=400&&status<500?"diagnostics_http_4xx":
      status>=500?"diagnostics_http_5xx":"diagnostics_http_other";
    if(status===502){
      try{
        const data=await boundedJson(upstream,4096);
        if(["diagnostics_run_ownership","diagnostics_run_ownership_limit","diagnostics_run_detail_identity","diagnostics_workflow_ownership","diagnostics_legacy_workflows_malformed","diagnostics_legacy_workflows_identity","diagnostics_legacy_workflows_limit","diagnostics_legacy_workflows_pagination","diagnostics_legacy_workflows_unavailable","diagnostics_resource_not_found","diagnostics_provider_authentication","diagnostics_provider_authorization","diagnostics_run_pagination","diagnostics_workflows_pagination","diagnostics_processing_pagination","diagnostics_network_budget","diagnostics_run_failed","diagnostics_workflows_failed","diagnostics_processing_failed"].includes(data?.code))code=data.code;
      }catch{/* preserve fixed HTTP classification */}
    }else{try{await upstream.body?.cancel();}catch{}}
    throw new Error("CircleCI diagnostics: "+code+".");
  }
  const report=buildPrivateReport(request,await boundedJson(upstream,524288));
  const serialized=JSON.stringify(report,null,2)+"\n";
  if(new TextEncoder().encode(serialized).length>65536) throw new Error("Private report exceeds limit.");
  // Create-only; no sha supplied, so an existing report cannot be overwritten.
  const result=await call(gh+"/contents/"+path,githubToken,"PUT",{
    branch:BRANCH,message:"ci: store bounded private CI result [skip ci]",
    content:encodeBase64(serialized)
  });
  if(result.status!==201){try{await result.body?.cancel();}catch{}throw new Error("Report creation not confirmed; inspect existing path before retrying.");}
  const created=await boundedJson(result,65536);
  if(created.content?.path!==path || !SHA.test(created.commit?.sha??""))throw new Error("Unexpected GitHub creation response; verify path before retrying.");
  return {published:true,path,branch:BRANCH,commit_sha:created.commit.sha};
}

// Private control-plane receipt, not build evidence. One immutable file per allowed
// status and authorized request; never forward configuration, errors or raw logs.
export async function publishRelayStatus({enabled,config,now,status,githubToken,runId,fetchImpl=fetch}) {
  if(enabled!==true || typeof githubToken!=="string" || !githubToken || /[\r\n]/.test(githubToken))return {published:false,reason:"disabled"};
  const pilot=parsePilot(config,now);
  if(!pilot)return {published:false,reason:"outside_window"};
  const preflightStates=new Set(["preflight_ended_succeeded","preflight_ended_failed","preflight_ended_not_run","preflight_ended_canceled","preflight_ended_errored","preflight_ended_unauthorized","preflight_ended_unknown"]);
  const diagnosticStatus=isPreflightDiagnosticStatus(status);
  if(diagnosticStatus)preflightStates.add(status);
  const preflight=pilot.build_target==="source-preflight";
  if(preflightStates.has(status)&&(!preflight||!id(runId)))return {published:false,reason:"status_not_allowed"};
  if(!preflightStates.has(status)&&runId!==undefined)return {published:false,reason:"status_not_allowed"};
  const allowed=new Set([...preflightStates,"awaiting_exact_run","missing_recipe_revision","recipe_revision_mismatch","ambiguous_run","awaiting_terminal","published","already_exists","not_published","credentials_missing_or_conflicting","run_list_unavailable","invalid_run_list","run_list_too_large","github_access_failed","github_destination_refused","github_branch_unavailable","github_path_check_failed","github_existing_record_mismatch","diagnostics_unavailable","diagnostics_identity_mismatch","github_write_unconfirmed","github_write_ambiguous","relay_failed","relay_redirect_refused","relay_network_failed","relay_body_missing","relay_body_limit","run_not_terminal","workflow_identity_mismatch","job_identity_mismatch","github_branch_mismatch","report_size_limit","relay_destination_refused","invalid_relay_request","poll_unexpected_failure","legacy_run_identity_mismatch","legacy_run_lookup_limit","legacy_run_network_failed","legacy_run_rate_limited","legacy_run_denied","legacy_run_not_found","legacy_run_unavailable","legacy_run_malformed","legacy_identity_id","legacy_identity_project","legacy_identity_vcs","legacy_identity_branch","legacy_identity_revision","legacy_identity_missing_values","legacy_identity_values_id","legacy_identity_values_repository","legacy_identity_values_branch","legacy_identity_values_revision","legacy_identity_conflicting_revision","legacy_identity_v3_revision_format","diagnostics_run_ownership","diagnostics_run_ownership_limit","diagnostics_run_detail_identity","diagnostics_workflow_ownership","diagnostics_legacy_workflows_malformed","diagnostics_legacy_workflows_identity","diagnostics_legacy_workflows_limit","diagnostics_legacy_workflows_pagination","diagnostics_legacy_workflows_unavailable","diagnostics_resource_not_found","diagnostics_provider_authentication","diagnostics_provider_authorization","diagnostics_run_pagination","diagnostics_workflows_pagination","diagnostics_processing_pagination","diagnostics_network_budget","diagnostics_run_failed","diagnostics_workflows_failed","diagnostics_processing_failed","diagnostics_rate_limited","diagnostics_response_too_large","diagnostics_http_404","diagnostics_http_4xx","diagnostics_http_5xx","diagnostics_http_other"]);
  if(!allowed.has(status)&&!["relay_network_failed","relay_body_missing","relay_body_limit","run_not_terminal","workflow_identity_mismatch","job_identity_mismatch","github_branch_mismatch","report_size_limit","relay_destination_refused","invalid_relay_request","poll_unexpected_failure"].includes(status))return {published:false,reason:"status_not_allowed"};
  const gh=API+"/repos/"+OWNER_REPO;
  const call=(path,method="GET",body)=>fetchNoRedirect(fetchImpl,gh+path,{method,headers:{Authorization:"Bearer "+githubToken,Accept:"application/json","User-Agent":"Znect-CI-Bridge","X-GitHub-Api-Version":"2022-11-28",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"manual",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(10000)});
  const meta=await call("");
  if(!meta.ok)throw Error("Status destination unavailable.");
  const dest=await boundedJson(meta,65536);
  if(dest.full_name!==OWNER_REPO||dest.private!==true||dest.visibility!=="private"||dest.archived!==false)throw Error("Status destination refused.");
  const path="ci-reports/relay-status/"+(pilot.project_id==="znect-forge"?"":relayRoute(pilot)+"/")+pilot.request_id+(pilot.diagnostic_attempt?"/diagnostic-"+pilot.diagnostic_attempt:"")+"/"+status+".json";
  const old=await call("/contents/"+path+"?ref="+BRANCH);
  if(old.status===200){
    const data=await readExistingRecord(old,path,4096);
    if(!sameReceiptIdentity(data,pilot,status,runId,preflight,diagnosticStatus))throw Error("Existing immutable relay record is invalid or mismatched.");
    return {published:false,reason:"already_exists"};
  }
  try{await old.body?.cancel();}catch{}
  if(old.status!==404)throw Error("Status path unavailable.");
  const branch=await call("/branches/"+BRANCH);
  if(!branch.ok||(await boundedJson(branch,65536)).name!==BRANCH)throw Error("Status branch unavailable.");
  const receipt={schema_version:1,kind:"relay_control_status",request_id:pilot.request_id,...(pilot.project_id==="znect-forge"?{}:{project_id:pilot.project_id,recipe_branch:pilot.recipe_branch}),recipe_sha:pilot.recipe_sha,build_target:pilot.build_target,requested_source_sha:pilot.source_sha,...(pilot.diagnostic_attempt?{diagnostic_attempt:pilot.diagnostic_attempt}:{}),...(pilot.single_execution_job_id?{single_execution_job_id:pilot.single_execution_job_id}:{}),status,observed_at:new Date(now).toISOString(),build_result:false,provenance_verified:false,...(preflight?{source_sha_verified:false,job_success_verified:false,...(preflightStates.has(status)?{run_id:runId,provider_phase:"ended"}:{}),...(diagnosticStatus?{provider_outcome:"not_run"}:{})}:{})};
  const response=await call("/contents/"+path,"PUT",{branch:BRANCH,message:"ci: record private relay control status [skip ci]",content:encodeBase64(JSON.stringify(receipt)+"\n")});
  if(response.status!==201){try{await response.body?.cancel();}catch{}throw Error("Status write unconfirmed.");}
  const created=await boundedJson(response,65536);
  if(created.content?.path!==path||!SHA.test(created.commit?.sha??""))throw Error("Status write ambiguous.");
  return {published:true,path};
}

// Single operator-authorized request inbox. Read-only GitHub access here.
// A missing inbox preserves the old environment pilot; malformed or inaccessible
// inbox never falls back. The scheduler must still validate exact run identity.
export async function readRelayRequest({enabled,githubToken,fallback,fetchImpl=fetch}) {
  if(enabled!==true)return undefined;
  if(typeof githubToken!=="string"||!githubToken||/[\r\n]/.test(githubToken))throw Error("Independent relay credentials required.");
  const gh=API+"/repos/"+OWNER_REPO;
  const call=path=>fetchNoRedirect(fetchImpl,gh+path,{method:"GET",headers:{Authorization:"Bearer "+githubToken,Accept:"application/json","User-Agent":"Znect-CI-Bridge","X-GitHub-Api-Version":"2022-11-28"},redirect:"manual",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(10000)});
  const safeStatus=(status)=>[401,403,404,429].includes(status)?String(status):status>=500?"5xx":"other";
  let meta;
  try {meta=await call("");}catch(error){if(error instanceof Error&&error.message==="Relay redirect refused.")throw error;throw Error("Inbox metadata network failed.");}
  if(!meta.ok){const code=safeStatus(meta.status);try{await meta.body?.cancel();}catch{}throw Error("Inbox metadata HTTP "+code+".");}
  let dest;
  try {dest=await boundedJson(meta,65536);}catch{throw Error("Inbox metadata malformed.");}
  if(dest.full_name!==OWNER_REPO||dest.private!==true||dest.visibility!=="private"||dest.archived!==false)throw Error("Relay destination is not the expected active private repository.");
  const path="ci-reports/relay-request.json";
  let response;
  try{response=await call("/contents/"+path+"?ref="+BRANCH);}catch(error){if(error instanceof Error&&error.message==="Relay redirect refused.")throw error;throw Error("Inbox file network failed.");}
  if(response.status===404){try{await response.body?.cancel();}catch{}return fallback;}
  if(!response.ok){const code=safeStatus(response.status);try{await response.body?.cancel();}catch{}throw Error("Inbox file HTTP "+code+".");}
  let file;
  try{file=await boundedJson(response,16384);}catch{throw Error("Inbox file malformed.");}
  if(file.type!=="file"||file.path!==path||file.encoding!=="base64"||!SHA.test(file.sha??"")||
    !Number.isSafeInteger(file.size)||file.size<1||file.size>2048||typeof file.content!=="string"||file.content.length>4096)throw Error("Invalid private request inbox.");
  try{
    const decoded=atob(file.content.replace(/[\r\n]/g,""));
    if(decoded.length!==file.size)throw Error("size mismatch");
    return new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(decoded,c=>c.charCodeAt(0)));
  }catch{throw Error("Inbox file decoding failed.");}
}
