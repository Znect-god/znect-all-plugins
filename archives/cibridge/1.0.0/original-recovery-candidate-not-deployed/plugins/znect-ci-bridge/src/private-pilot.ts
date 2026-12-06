// Optional operator-authorized scheduled report relay. No public write route.
import {runConfiguredRelayScheduled} from "./configured-relay";
import {hasConfigParts,readConfigText} from "./registry";
import { DIAGNOSTIC_PROTOCOL, pollPilot, enrichPilotRuns, bindDiagnosticRevision, observePreflightNotRun, type PilotRequest } from "../scripts/private-pilot-scheduler.mjs";
import { relayPrivateReport, publishRelayStatus, readRelayRequest } from "../scripts/private-report-relay.mjs";
import { handleReadOnlyRequest, type ReadApiEnv } from "./read-api";
import { readBoundedJson, discardResponseBody } from "./security";

export interface PrivatePilotEnv extends ReadApiEnv {
  ZNECT_PRIVATE_RELAY_ENABLED?: string;
  /** Explicit opt-in for the maintainer's historical pilot only. */
  ZNECT_LEGACY_RELAY_ENABLED?: string;
  ZNECT_RELAY_POLICY?: string;
  ZNECT_PRIVATE_RELAY_PILOT?: string;
  ZNECT_PRIVATE_RELAY_GITHUB_TOKEN?: string;
}
const ORIGIN = "https://znect-ci-bridge.znect699.workers.dev";
const SCOPE = "project_id=znect-build&connection_id=circleci-main";
const DEST = "/repos/Znect-god/znect-build";
export async function runPrivatePilot(env: PrivatePilotEnv, now = Date.now(), config = env.ZNECT_PRIVATE_RELAY_PILOT): Promise<{status:string;run_id?:string;diagnostic_status?:string}> {
  if (env.ZNECT_PRIVATE_RELAY_ENABLED !== "true") return {status:"disabled"};
  const webToken = env.WEB_ACCESS_TOKEN, gitToken = env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN;
  if (!env.CIRCLECI_TOKEN || !webToken || !gitToken || webToken === gitToken ||
      gitToken === env.CIRCLECI_TOKEN || gitToken === env.MCP_ACCESS_TOKEN ||
      gitToken === env.CIRCLECI_WEBHOOK_SECRET) throw Error("Independent private relay credentials required.");
  // Internal reader never calls a public loopback URL. The publisher secret is
  // passed only as a redaction value, not as a CircleCI credential.
  const readEnv: ReadApiEnv = { CIRCLECI_TOKEN:env.CIRCLECI_TOKEN, WEB_ACCESS_TOKEN:webToken,
    MCP_ACCESS_TOKEN:env.MCP_ACCESS_TOKEN, CIRCLECI_WEBHOOK_SECRET:env.CIRCLECI_WEBHOOK_SECRET,
    ZNECT_PROJECT_REGISTRY:readConfigText(env,"ZNECT_PROJECT_REGISTRY"), ZNECT_BUILD_GITHUB_TOKEN:gitToken };
  const verified = new Map<string,{revision:string;branch:string}>();
  const readLegacy=async (id:string,kind: "pipeline" | "values" | "workflows" = "pipeline"):Promise<unknown>=>{
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))throw Error("Legacy run identity mismatch.");
    let response:Response;
    try{response=await fetch("https://circleci.com/api/v2/pipeline/"+id+(kind==="values"?"/values":kind==="workflows"?"/workflow":""),{method:"GET",headers:{"Circle-Token":env.CIRCLECI_TOKEN!,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(10000)});}
    catch{throw Error("Legacy run lookup network failed.");}
    if(!response.ok){const status=response.status;await discardResponseBody(response);
      if(status===429)throw Error("Legacy run lookup rate limited.");
      if(status===401||status===403)throw Error("Legacy run lookup denied.");
      if(status===404)throw Error("Legacy run lookup not found.");
      throw Error("Legacy run lookup unavailable.");
    }
    try{return await readBoundedJson<unknown>(response,65536);}catch{throw Error("Legacy run lookup malformed.");}
  };
  const internal = (path:string) => handleReadOnlyRequest(new Request(ORIGIN + path, {method:"GET"}), readEnv);
  const scopedFetch = (request:PilotRequest):typeof fetch => async (input, init) => {
    if (typeof input !== "string") throw Error("Unexpected private relay destination.");
    const url = new URL(input);
    if (url.origin === ORIGIN && init?.method === "GET" &&
        /^\/api\/v1\/diagnostics\/[0-9a-f-]{36}$/i.test(url.pathname) && url.search === "?" + SCOPE) {
      const runId=url.pathname.split("/").at(-1)!;
      if(runId!==request.run_id)throw Error("Unexpected private relay destination.");
      const response=await handleReadOnlyRequest(new Request(ORIGIN+url.pathname+url.search,{method:"GET"}),readEnv,
        request.workflow_id?{runId,workflowId:request.workflow_id,singleExecutionJobId:request.single_execution_job_id,diagnosticProtocol:DIAGNOSTIC_PROTOCOL}:undefined);
      if(!response.ok||!verified.has(runId))return response;
      const data=await readBoundedJson<unknown>(response,524288);
      const bound=bindDiagnosticRevision(data,runId,verified);
      return Response.json(bound);
    }
    if (url.origin === "https://api.github.com" && !url.username && !url.password &&
        (url.pathname === DEST || url.pathname.startsWith(DEST + "/")) &&
        ["GET","PUT"].includes(init?.method ?? "")) return fetch(input, init);
    throw Error("Unexpected private relay destination.");
  };
  return pollPilot({enabled:true,config,now,
    readRuns:async () => {
      const response = await internal("/api/v1/runs?limit=30&" + SCOPE);
      if (!response.ok) throw Error("Scoped run list unavailable.");
      let data:unknown;
      try{data=await readBoundedJson<unknown>(response,400000);}
      catch(error){
        if(error instanceof Error&&error.message==="CircleCI API response exceeded the configured size limit.")throw Error("Scoped run list exceeds limit.");
        throw Error("Invalid scoped run list.");
      }
      return enrichPilotRuns({config,now,data,readLegacy,readValues:id=>readLegacy(id,"values"),verified});
    },
    readPreflightDiagnostic:run=>observePreflightNotRun({run,readPipeline:readLegacy,readValues:id=>readLegacy(id,"values"),readWorkflows:id=>readLegacy(id,"workflows")}),
    publish:request => relayPrivateReport({enabled:true,request,webToken,githubToken:gitToken,fetchImpl:scopedFetch(request)})
  });
}

// Log only fixed control-plane codes; never emit upstream messages, config or secrets.
export async function runPrivatePilotScheduled(env: PrivatePilotEnv): Promise<void> {
  // Configured mode is exclusive: malformed policy never falls back to the legacy pilot.
  if(env.ZNECT_RELAY_POLICY!==undefined||hasConfigParts(env,"ZNECT_RELAY_POLICY"))return runConfiguredRelayScheduled(env);
  // New installations must never contact the maintainer's fixed legacy repository.
  if(env.ZNECT_PRIVATE_RELAY_ENABLED!=="true")return;
  if(env.ZNECT_LEGACY_RELAY_ENABLED!=="true"){
    console.error("configured-private-relay: policy_missing");
    throw Error("Configured relay policy required.");
  }
  const now=Date.now();
  let config=env.ZNECT_PRIVATE_RELAY_PILOT;
  let phase: "inbox" | "poll" = "inbox";
  const receipt=async (status:string,runId?:string) => {
    // Do not transmit any credential reused for another service.
    const token=env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN;
    if(!token||[env.WEB_ACCESS_TOKEN,env.CIRCLECI_TOKEN,env.MCP_ACCESS_TOKEN,env.CIRCLECI_WEBHOOK_SECRET].includes(token))return;
    try {await publishRelayStatus({enabled:env.ZNECT_PRIVATE_RELAY_ENABLED==="true",config,now,status,runId,githubToken:token});}
    catch(error) {console.error("znect-private-relay:",error instanceof Error&&error.message==="Existing immutable relay record is invalid or mismatched."?"github_existing_record_mismatch":"control_receipt_unavailable");}
  };
  try {
    if(env.ZNECT_PRIVATE_RELAY_ENABLED==="true"){
      const token=env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN;
      if(!token||[env.WEB_ACCESS_TOKEN,env.CIRCLECI_TOKEN,env.MCP_ACCESS_TOKEN,env.CIRCLECI_WEBHOOK_SECRET].includes(token))throw Error("Independent private relay credentials required.");
      // Do not log a stale environment request if the inbox could not be read.
      config=undefined;
      config=await readRelayRequest({enabled:true,githubToken:token,fallback:env.ZNECT_PRIVATE_RELAY_PILOT});
    }
    phase="poll";
    const result = await runPrivatePilot(env,now,config);
    const allowed = new Set(["disabled","outside_window","awaiting_exact_run","missing_recipe_revision","recipe_revision_mismatch","ambiguous_run","awaiting_terminal","published","already_exists","not_published","preflight_ended_succeeded","preflight_ended_failed","preflight_ended_not_run","preflight_ended_canceled","preflight_ended_errored","preflight_ended_unauthorized","preflight_ended_unknown"]);
    const status=allowed.has(result.status) ? result.status : "unknown_status";
    console.log("znect-private-relay:",status);
    await receipt(status,result.run_id);
    // Separate immutable control receipt; never replaces the terminal receipt.
    if(result.diagnostic_status)await receipt(result.diagnostic_status,result.run_id);
  } catch (error) {
    const codes = new Map([
      ["Independent private relay credentials required.","credentials_missing_or_conflicting"],
      ["Independent relay credentials required.","credentials_missing_or_conflicting"],
      ["Inbox metadata network failed.","inbox_metadata_network_failed"],
      ["Inbox file network failed.","inbox_file_network_failed"],
      ["Inbox metadata malformed.","inbox_metadata_malformed"],
      ["Inbox file malformed.","inbox_file_malformed"],
      ["Inbox file decoding failed.","inbox_file_decoding_failed"],
      ["Invalid private request inbox.","inbox_file_invalid"],
      ["Private request inbox unavailable.","inbox_file_unavailable"],
      ["Legacy run identity mismatch.","legacy_run_identity_mismatch"],
      ["Legacy run identity mismatch: id.","legacy_identity_id"],
      ["Legacy run identity mismatch: project.","legacy_identity_project"],
      ["Legacy run identity mismatch: vcs.","legacy_identity_vcs"],
      ["Legacy run identity mismatch: branch.","legacy_identity_branch"],
      ["Legacy run identity mismatch: revision.","legacy_identity_revision"],
      ["Legacy run identity mismatch: missing values.","legacy_identity_missing_values"],
      ["Legacy run identity mismatch: values id.","legacy_identity_values_id"],
      ["Legacy run identity mismatch: values repository.","legacy_identity_values_repository"],
      ["Legacy run identity mismatch: values branch.","legacy_identity_values_branch"],
      ["Legacy run identity mismatch: values revision.","legacy_identity_values_revision"],
      ["Legacy run identity mismatch: conflicting revision.","legacy_identity_conflicting_revision"],
      ["Legacy run identity mismatch: v3 revision format.","legacy_identity_v3_revision_format"],
      ["Legacy run lookup limit.","legacy_run_lookup_limit"],
      ["Legacy run lookup network failed.","legacy_run_network_failed"],
      ["Legacy run lookup rate limited.","legacy_run_rate_limited"],
      ["Legacy run lookup denied.","legacy_run_denied"],
      ["Legacy run lookup not found.","legacy_run_not_found"],
      ["Legacy run lookup unavailable.","legacy_run_unavailable"],
      ["Legacy run lookup malformed.","legacy_run_malformed"],
      ["Relay redirect refused.","relay_redirect_refused"],
      ["Relay network request failed.","relay_network_failed"],
      ["Relay response has no body.","relay_body_missing"],
      ["Relay response exceeds limit.","relay_body_limit"],
      ["Run has no confirmed terminal status.","run_not_terminal"],
      ["Workflow identity mismatch.","workflow_identity_mismatch"],
      ["Job identity mismatch.","job_identity_mismatch"],
      ["Report branch mismatch.","github_branch_mismatch"],
      ["Private report exceeds limit.","report_size_limit"],
      ["Unexpected private relay destination.","relay_destination_refused"],
      ["Invalid Forge relay request.","invalid_relay_request"],
      ["Invalid pilot configuration.","invalid_pilot_config"],
      ["Invalid pilot window.","invalid_pilot_window"],
      ["Scoped run list unavailable.","run_list_unavailable"],
      ["Invalid scoped run list.","invalid_run_list"],
      ["Scoped run list exceeds limit.","run_list_too_large"],
      ["Cannot verify private GitHub destination.","github_access_failed"],
      ["Relay destination is not the expected active private repository.","github_destination_refused"],
      ["Dedicated report branch is not available.","github_branch_unavailable"],
      ["Cannot establish report path availability.","github_path_check_failed"],
      ["Existing immutable relay record is invalid or mismatched.","github_existing_record_mismatch"],
      ["CircleCI diagnostics unavailable.","diagnostics_unavailable"],
      ["CircleCI diagnostics: diagnostics_run_ownership.","diagnostics_run_ownership"],
      ["CircleCI diagnostics: diagnostics_run_ownership_limit.","diagnostics_run_ownership_limit"],
      ["CircleCI diagnostics: diagnostics_run_detail_identity.","diagnostics_run_detail_identity"],
      ["CircleCI diagnostics: diagnostics_workflow_ownership.","diagnostics_workflow_ownership"],
      ["CircleCI diagnostics: diagnostics_legacy_workflows_unavailable.","diagnostics_legacy_workflows_unavailable"],
      ["CircleCI diagnostics: diagnostics_legacy_workflows_pagination.","diagnostics_legacy_workflows_pagination"],
      ["CircleCI diagnostics: diagnostics_legacy_workflows_limit.","diagnostics_legacy_workflows_limit"],
      ["CircleCI diagnostics: diagnostics_legacy_workflows_identity.","diagnostics_legacy_workflows_identity"],
      ["CircleCI diagnostics: diagnostics_legacy_workflows_malformed.","diagnostics_legacy_workflows_malformed"],
      ["CircleCI diagnostics: diagnostics_resource_not_found.","diagnostics_resource_not_found"],
      ["CircleCI diagnostics: diagnostics_provider_authentication.","diagnostics_provider_authentication"],
      ["CircleCI diagnostics: diagnostics_provider_authorization.","diagnostics_provider_authorization"],
      ["CircleCI diagnostics: diagnostics_run_pagination.","diagnostics_run_pagination"],
      ["CircleCI diagnostics: diagnostics_workflows_pagination.","diagnostics_workflows_pagination"],
      ["CircleCI diagnostics: diagnostics_processing_pagination.","diagnostics_processing_pagination"],
      ["CircleCI diagnostics: diagnostics_network_budget.","diagnostics_network_budget"],
      ["CircleCI diagnostics: diagnostics_run_failed.","diagnostics_run_failed"],
      ["CircleCI diagnostics: diagnostics_workflows_failed.","diagnostics_workflows_failed"],
      ["CircleCI diagnostics: diagnostics_processing_failed.","diagnostics_processing_failed"],
      ["CircleCI diagnostics: diagnostics_rate_limited.","diagnostics_rate_limited"],
      ["CircleCI diagnostics: diagnostics_response_too_large.","diagnostics_response_too_large"],
      ["CircleCI diagnostics: diagnostics_http_404.","diagnostics_http_404"],
      ["CircleCI diagnostics: diagnostics_http_4xx.","diagnostics_http_4xx"],
      ["CircleCI diagnostics: diagnostics_http_5xx.","diagnostics_http_5xx"],
      ["CircleCI diagnostics: diagnostics_http_other.","diagnostics_http_other"],
      ["CI report identity, recipe SHA or completeness envelope mismatch.","diagnostics_identity_mismatch"],
      ["Report creation not confirmed; inspect existing path before retrying.","github_write_unconfirmed"],
      ["Unexpected GitHub creation response; verify path before retrying.","github_write_ambiguous"]
    ]);
    for(const part of ["metadata","file"]){
      for(const http of ["401","403","404","429","5xx","other"]){
        codes.set("Inbox "+part+" HTTP "+http+".","inbox_"+part+"_http_"+http);
      }
    }
    const status=error instanceof Error ? codes.get(error.message) ?? phase+"_unexpected_failure" : phase+"_unexpected_failure";
    console.error("znect-private-relay:",status);
    await receipt(status);
    // Preserve failed invocation status, without propagating untrusted details.
    throw new Error("Private scheduled relay failed.");
  }
}
