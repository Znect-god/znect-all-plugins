import {diagnoseGithubRun,compareGithubRuns} from "./github-actions-diagnostics";
import { readDiagnosticZip,allowedGithubDiagnosticTextPath } from "./github-actions-zip.mjs";
import { GithubActionsMetadataReader, GithubActionsReadError, parseGithubActionsRunId, parseGithubActionsJobId } from "./providers/github-actions.mjs";
import { resolveGithubActionsConnection } from "./github-actions-config.mjs";
import { LARGE_LOG_MAX_BYTES, LargeLogError, parseLargeLogOptions, inspectLargeLog, createStreamLogProjection, createRelayWholeLogProjection } from "./large-log";
import { CircleCiRateLimitError, NetworkBudget, createStreamLogBudget, STREAM_LOG_MAX_BYTES } from "./network-budget";
import {ArtifactCatalogError,parseArtifactCatalogOptions,projectArtifactCatalog} from "./artifact-catalog";
// Internal, transport-neutral diagnostics. Call only after authenticating the caller.
// Never expose this function directly as a network listener.
import { describeProjectStatus, findProject, loadProjectRegistry, MAX_PROJECT_CATALOG_CHARS, readConfigText, selectProjectConnection, registeredCircleCiSlug } from "./registry";
import { createCircleCiReadOnlyAdapter, executionIndexSchema } from "./providers/circleci";
import { CircleCiV3HttpError, isCircleCiUuid, LegacyWorkflowPaginationError, observeLegacyPipelineErrors } from "./circleci-v3";
import { correlateEventsWithRuns } from "./correlation";
import { inspectCiBridgeProvenance } from "./provenance";
import { collectJobReportArtifacts, MAX_REPORT_ARTIFACTS_PER_JOB, MAX_REPORT_BYTES_PER_JOB } from "./diagnostic-artifacts";
import { buildDiagnosticsSummary, failedStepLogsStatus, reportArtifactsStatus, testResultsStatus } from "./diagnostic-completeness";
import { normalizeJobTestResults } from "./normalize-test-results";
import { analyzeDiagnosticExcerpts, compactDiagnosticAnalysis, compactDiagnosticDelivery, compactCheckpointScope, COMPACT_CHECKPOINT_PATTERN, type DiagnosticLogExcerpt } from "./intelligent-diagnostics";
import { compareDiagnosticSnapshots, snapshotFromDiagnostic, jobMetric, observedTestCounts, summarizeRunHistory, type ComparisonMetrics } from "./diagnostic-comparison";
import { limitText, redactKnownSecrets, redactJsonData, stringifyBoundedJson, validBinaryArtifactPath, ARTIFACT_TRANSFER_MAX_BYTES, parseArtifactResume, ArtifactResumeError, type ArtifactResume, ArtifactTransferError, artifactDownloadResponse, releaseArtifactLease, type ArtifactTransferAdmission, type ArtifactTransferLease, type SecretEnv } from "./security";

export interface ReadApiEnv extends SecretEnv {
  CIRCLECI_TOKEN: string;
  ZNECT_PROJECT_REGISTRY?: string;
  DIRECT_CATALOG_COMPLETE?: boolean;
  ZNECT_GITHUB_ACTIONS_ENABLED?: string;
  ZNECT_GITHUB_ACTIONS_BINARY_DOWNLOADS?: string;
  ARTIFACT_QUOTA_KEY?: string;
  ZNECT_PRIVATE_RELAY_GITHUB_TOKEN?: string;
  readEvents?: (projectId: string, after: number, limit: number) => Promise<Response>;
  artifactAdmission?:ArtifactTransferAdmission;
  logExportAdmission?:ArtifactTransferAdmission;
  onMaterializedOAuthLog?:(provider:"circleci"|"github-actions")=>void;
  onBoundedOAuthLog?:(provider:"circleci"|"github-actions",phase:"begin"|"success"|"error")=>void;
}
function getProjectRegistry(env: ReadApiEnv) {
  return loadProjectRegistry(readConfigText(env,"ZNECT_PROJECT_REGISTRY"));
}

// Scope selection errors are local client errors, never provider outages.
class ReadScopeError extends Error {
  constructor(readonly status:400|404,readonly code:"scope_not_found"|"connection_required"|"invalid_connection_id"){
    super(code);
  }
}
function getCircleCiConnection(env: ReadApiEnv, projectId: string, connectionId?: string) {
  const project = findProject(getProjectRegistry(env), projectId);
  if (!project) throw new ReadScopeError(404,"scope_not_found");
  if (connectionId==="") throw new ReadScopeError(400,"invalid_connection_id");
  const matches=project.connections.filter(c=>c.provider==="circleci");
  if (!matches.length || (connectionId!==undefined&&!matches.some(c=>c.id===connectionId)))
    throw new ReadScopeError(404,"scope_not_found");
  if (connectionId===undefined&&matches.length>1) throw new ReadScopeError(400,"connection_required");
  const connection = selectProjectConnection(project, "circleci", connectionId);
  return { project, connection };
}

function getCircleCiAdapter(env: ReadApiEnv, projectId: string, connectionId?: string, targetedWorkflowId?: string, singleExecutionJobId?: string, recoverLegacyExecution=false, sharedBudget?: NetworkBudget) {
  const { project, connection } = getCircleCiConnection(env, projectId, connectionId);
  const budget = sharedBudget ?? new NetworkBudget();
  return {
    project,
    connection,
    scope: { projectId: project.id, connectionId: connection.id },
    budget,
    adapter: createCircleCiReadOnlyAdapter(env.CIRCLECI_TOKEN, connection.projectSlug!, project.id, connection.id, budget,targetedWorkflowId,singleExecutionJobId,recoverLegacyExecution)
  };
}

/** A single trusted scheduled collection owns this adapter and its identity caches.
 * No global cache, caller-selected adapter, or transfer between provider scopes. */
export function createScopedRelayReadContext(env:ReadApiEnv,projectId:string,connectionId:string,budget:NetworkBudget){
  return getCircleCiAdapter(env,projectId,connectionId,undefined,undefined,true,budget);
}
type ScopedRelayReadContext=ReturnType<typeof createScopedRelayReadContext>;
function scopedRelayAdapter(context:ScopedRelayReadContext|undefined,request:Request,env:ReadApiEnv,projectId:string,connectionId:string|undefined,budget:NetworkBudget|undefined){
  if(!context)return undefined;
  const {project,connection}=getCircleCiConnection(env,projectId,connectionId);
  if(new URL(request.url).origin!=="https://internal.invalid"||request.method!=="GET"||!connectionId||context.scope.projectId!==project.id||context.scope.connectionId!==connection.id||
     context.connection.projectSlug!==connection.projectSlug||context.budget!==budget)
    throw new ReadScopeError(404,"scope_not_found");
  return context;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer"
    }
  });
}

// A typed HTTP error from a fixed CircleCI endpoint is the only evidence
// accepted for attributing an outage. Other transport/schema failures remain unknown.
function providerOutage(error:unknown): {provider_error:"circleci_upstream_error";upstream_http:number;retryable:true}|null {
  if(!(error instanceof CircleCiV3HttpError)||!Number.isInteger(error.status)||error.status<500||error.status>599)return null;
  return {provider_error:"circleci_upstream_error",upstream_http:error.status,retryable:true};
}
function providerUnavailable(error:unknown, fallback:string):Response {
  const outage=providerOutage(error);
  const response=json({error:outage?"CircleCI API is temporarily unavailable.":fallback,...outage},502);
  if(outage)response.headers.set("x-znect-upstream-http",String(outage.upstream_http));
  return response;
}

function boundedJson(serialized: string, maxChars: number): Response {
  if (serialized.length > maxChars) {
    return json({ error: "The requested result exceeds the API response size limit." }, 413);
  }
  return new Response(serialized, {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer"
    }
  });
}

const MAX_EVENT_PAGE_BYTES = 60_000;
// Mirror the event-store retention and clock-skew policy at the read boundary.
const EVENT_PAGE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const EVENT_PAGE_MAX_FUTURE_MS = 5 * 60 * 1000;
const EVENT_PAGE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVENT_PAGE_FIELDS = new Set([
  "cursor", "id", "type", "happened_at", "project_slug", "pipeline_id", "pipeline_number",
  "branch", "revision", "commit_subject", "workflow_id", "workflow_name",
  "workflow_status", "workflow_url", "job_id", "job_name", "job_status", "job_number"
]);
const EVENT_PAGE_STRING_LIMITS: Record<string, number> = {
  project_slug: 256, pipeline_id: 64, branch: 256, revision: 128, commit_subject: 512,
  workflow_id: 64, workflow_name: 256, workflow_status: 64, workflow_url: 2048,
  job_id: 64, job_name: 256, job_status: 64
};

async function readEventPage(
  response: Response,
  limit: number,
  after: number,
  acceptedProjectSlugs: ReadonlySet<string>
): Promise<Record<string, unknown>> {
  if (!response.ok) throw new Error("Event storage is unavailable.");
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null && Number(declaredLength) > MAX_EVENT_PAGE_BYTES) {
    try { await response.body?.cancel(); } catch { /* response is rejected */ }
    throw new Error("Event storage returned an oversized response.");
  }
  if (!response.body) throw new Error("Event storage returned an empty response.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > MAX_EVENT_PAGE_BYTES - total) {
        try { await reader.cancel(); } catch { /* response is rejected */ }
        throw new Error("Event storage returned an oversized response.");
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let parsed: unknown;
  try { parsed = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Error("Event storage returned invalid JSON."); }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Event storage returned an invalid event page.");
  }
  const page = parsed as Record<string, unknown>;
  if (Object.keys(page).some((key) => key !== "events" && key !== "next_cursor")) {
    throw new Error("Event storage returned an invalid event page.");
  }
  if (!Array.isArray(page.events) || page.events.length > limit ||
      !Number.isSafeInteger(page.next_cursor) || (page.next_cursor as number) < 0 ||
      (page.events.length === 0 && page.next_cursor !== after)) {
    throw new Error("Event storage returned an invalid event page.");
  }

  const now = Date.now();
  const cursors = new Set<number>();
  const parsedCursors: number[] = [];
  for (const item of page.events) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      throw new Error("Event storage returned an invalid event page.");
    }
    const event = item as Record<string, unknown>;
    const registeredSlug=registeredCircleCiSlug(event.project_slug,acceptedProjectSlugs);
    if (Object.keys(event).some((key) => !EVENT_PAGE_FIELDS.has(key)) ||
        !Number.isSafeInteger(event.cursor) || (event.cursor as number) < 1 ||
        (event.cursor as number) > (page.next_cursor as number) ||
        typeof event.id !== "string" || !EVENT_PAGE_ID_RE.test(event.id) ||
        (event.type !== "workflow-completed" && event.type !== "job-completed") ||
        typeof event.project_slug !== "string" || event.project_slug.length > 256 ||
        registeredSlug===undefined ||
        typeof event.happened_at !== "string" || !Number.isFinite(Date.parse(event.happened_at)) ||
        new Date(event.happened_at).toISOString() !== event.happened_at ||
        Date.parse(event.happened_at) < now - EVENT_PAGE_MAX_AGE_MS ||
        Date.parse(event.happened_at) > now + EVENT_PAGE_MAX_FUTURE_MS) {
      throw new Error("Event storage returned an invalid event page.");
    }
    for (const [key, max] of Object.entries(EVENT_PAGE_STRING_LIMITS)) {
      const field = event[key];
      if (field !== undefined && (typeof field !== "string" || field.length === 0 ||
          field.length > max || /[\u0000-\u001f\u007f]/.test(field))) {
        throw new Error("Event storage returned an invalid event page.");
      }
    }
    if (event.workflow_url !== undefined) {
      let workflowUrl: URL;
      try { workflowUrl = new URL(String(event.workflow_url)); }
      catch { throw new Error("Event storage returned an invalid event page."); }
      if (String(event.workflow_url).includes("?") || String(event.workflow_url).includes("#") ||
          workflowUrl.protocol !== "https:" || workflowUrl.hostname !== "app.circleci.com" ||
          (workflowUrl.port !== "" && workflowUrl.port !== "443") ||
          workflowUrl.username || workflowUrl.password || workflowUrl.toString() !== event.workflow_url) {
        throw new Error("Event storage returned an invalid event page.");
      }
    }
    for (const key of ["pipeline_number", "job_number"]) {
      const field = event[key];
      if (field !== undefined && (typeof field !== "number" || !Number.isSafeInteger(field) || field < 0)) {
        throw new Error("Event storage returned an invalid event page.");
      }
    }
    const cursor = event.cursor as number;
    if (after > 0 && cursor <= after) {
      throw new Error("Event storage returned an event at or before the requested cursor.");
    }
    if (cursors.has(cursor)) throw new Error("Event storage returned duplicate cursors.");
    cursors.add(cursor);
    parsedCursors.push(cursor);
    // Read projection only: retain SQLite row, event ID and cursor unchanged.
    event.project_slug=registeredSlug;
  }

  if (parsedCursors.length > 0) {
    const expectedCursor = Math.max(...parsedCursors);
    if (page.next_cursor !== expectedCursor) throw new Error("Event storage cursor does not match its page.");
    for (let index = 1; index < parsedCursors.length; index++) {
      const previous = parsedCursors[index - 1];
      const current = parsedCursors[index];
      if (after === 0 ? current >= previous : current <= previous) {
        throw new Error("Event storage returned cursors in an invalid order.");
      }
    }
  }
  return page;
}

function redactedBoundedJson(value: unknown, env: ReadApiEnv, maxChars: number): string {
  return stringifyBoundedJson(redactJsonData(value,env) as Record<string,unknown>,maxChars);
}

function rateLimitResponse(error: CircleCiRateLimitError): Response {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy":"no-referrer" });
  if (error.retryAfterSeconds !== null) headers.set("retry-after", String(error.retryAfterSeconds));
  return new Response(JSON.stringify({ error: error.message, code: "circleci_rate_limited", retry_after_seconds: error.retryAfterSeconds }), { status: 429, headers });
}
// Keep public error codes stable. Only the internal configured report path
// receives a finer fixed classification; never accept arbitrary provider text.
function configuredRelayPaginationCode(error:unknown):string|undefined {
  if(!(error instanceof LegacyWorkflowPaginationError))return undefined;
  switch(error.reason){
    case "invalid_items":return "diagnostics_legacy_workflows_invalid_items";
    case "missing_cursor":return "diagnostics_legacy_workflows_missing_cursor";
    case "empty_cursor":return "diagnostics_legacy_workflows_empty_cursor";
    case "invalid_cursor":return "diagnostics_legacy_workflows_invalid_cursor";
    case "cursor_limit":return "diagnostics_legacy_workflows_cursor_limit";
    case "repeated_cursor":return "diagnostics_legacy_workflows_repeated_cursor";
    default:return undefined;
  }
}
// Fixed codes only; upstream errors and credentials never enter the relay receipt.
function classifyDiagnosticFailure(stage:"run"|"workflows"|"processing",message:string):string {
  const exact:Record<string,string> = {"CircleCI run does not belong to the selected project.":"diagnostics_run_ownership","CircleCI run ownership could not be verified within the 400-run safety window.":"diagnostics_run_ownership_limit","CircleCI API v3 returned an invalid or mismatched run resource.":"diagnostics_run_detail_identity","CircleCI workflow does not belong to the selected run.":"diagnostics_workflow_ownership","CircleCI legacy workflow list unavailable.":"diagnostics_legacy_workflows_unavailable","CircleCI legacy workflow pagination invalid.":"diagnostics_legacy_workflows_pagination","CircleCI legacy workflow list limit.":"diagnostics_legacy_workflows_limit","CircleCI legacy workflow identity mismatch.":"diagnostics_legacy_workflows_identity","CircleCI legacy workflow list malformed.":"diagnostics_legacy_workflows_malformed","The requested CircleCI API v3 resource was not found or is not accessible.":"diagnostics_resource_not_found"};
  if(Object.prototype.hasOwnProperty.call(exact,message))return exact[message];
  if(/^CircleCI API v3 authentication failed \(HTTP 401\)/.test(message))return "diagnostics_provider_authentication";
  if(/^CircleCI API v3 authorization failed \(HTTP 403\)/.test(message))return "diagnostics_provider_authorization";
  if(/^CircleCI API v3 .*(pagination|cursor|page limit|safety window)/.test(message))return "diagnostics_"+stage+"_pagination";
  if(/^CircleCI operation network budget reached/.test(message))return "diagnostics_network_budget";
  return "diagnostics_"+stage+"_failed";
}
// Preserve only fixed failure classes; never publish raw exception text.
function classifyJobDetailFailure(error:unknown):string {
  if(error instanceof CircleCiRateLimitError)return "job_provider_rate_limit";
  const message=error instanceof Error?error.message:"";
  switch(message){
    case "CircleCI API v3 returned an invalid or mismatched job resource.":return "job_detail_identity";
    case "CircleCI job does not belong to the selected project.":return "job_project_ownership";
    case "CircleCI job does not include a valid workflow ownership reference.":
    case "CircleCI job contains an invalid workflow ownership reference.":
    case "CircleCI job does not belong to the selected run workflow.":return "job_workflow_ownership";
    case "CircleCI job outcome changed after list observation.":return "job_outcome_changed";
    case "CircleCI API v3 returned malformed job step data.":return "job_step_shape";
    case "CircleCI API v3 returned malformed job parallel-execution data.":return "job_execution_shape";
    case "CircleCI API v3 malformed job execution: index.":return "job_execution_index";
    case "CircleCI API v3 malformed job execution: steps.":return "job_execution_steps";
    case "CircleCI API v3 malformed job execution: limit.":return "job_execution_limit";
    case "CircleCI API v3 malformed job execution: array entries.":return "job_execution_array_entries";
    case "CircleCI API v3 malformed job execution: object keys.":return "job_execution_object_keys";
    case "CircleCI API v3 malformed job execution: outer type.":return "job_execution_outer_type";
    case "The requested CircleCI API v3 resource was not found or is not accessible.":return "job_provider_not_found";
    // Fixed internal messages only; do not infer provider HTTP status from text.
    case "CircleCI job returned more than 100 artifacts; refusing an unbounded response.":return "job_artifact_legacy_limit";
    case "Artifact inventory exceeds the bounded collection limit.":return "job_artifact_inventory_limit";
    case "CircleCI API v3 returned an invalid artifacts collection.":
    case "Invalid artifact inventory metadata.":
    case "Invalid or duplicate artifact inventory identity.":
    case "Invalid CircleCI legacy artifact response.":
    case "Invalid CircleCI legacy artifact record.":
    case "Duplicate CircleCI legacy artifact identity.":return "job_artifact_metadata";
    case "Invalid CircleCI legacy artifact pagination.":
    case "Invalid CircleCI legacy artifact cursor.":
    case "CircleCI legacy artifact pagination limit.":
    case "Artifact inventory pagination metadata disappeared.":
    case "Invalid artifact inventory continuation.":
    case "Artifact inventory pagination limit.":return "job_artifact_pagination";
    case "CircleCI legacy artifact job identity mismatch.":
    case "CircleCI legacy artifact job scope mismatch.":return "job_artifact_ownership";
  }
  if(/^CircleCI API v3 (authentication|authorization) failed/.test(message))return "job_provider_auth";
  if(/^CircleCI operation network budget reached/.test(message))return "job_provider_budget";
  return "job_detail_unavailable";
}
// Explicit provider namespace until the shared identity contract is migrated.
// This is called ONLY after the existing Web authentication/rate limiter.
async function githubActionsRead(request:Request,env:ReadApiEnv):Promise<Response>{
  const url=new URL(request.url);
  if(env.ZNECT_GITHUB_ACTIONS_ENABLED!=="true"||!env.ZNECT_GITHUB_ACTIONS_CREDENTIALS)return json({error:"github_actions_not_enabled"},404);
  const route=/^\/api\/v1\/github-actions\/(runs|runs\/(gha-run:[1-9][0-9]*:[1-9][0-9]*)(?:\/(jobs|artifacts))?)$/.exec(url.pathname);
  const logRoute=/^\/api\/v1\/github-actions\/jobs\/(gha-job:[1-9][0-9]*:[1-9][0-9]*:[1-9][0-9]*)\/logs$/.exec(url.pathname);
  const reportRoute=/^\/api\/v1\/github-actions\/artifacts\/gha-artifact:([1-9][0-9]*):([1-9][0-9]*)\/test-summary$/.exec(url.pathname);
  const binaryRoute=/^\/api\/v1\/github-actions\/artifacts\/gha-artifact:([1-9][0-9]*):([1-9][0-9]*)\/download$/.exec(url.pathname);
  const descriptorRoute=/^\/api\/v1\/github-actions\/artifacts\/gha-artifact:([1-9][0-9]*):([1-9][0-9]*)\/descriptor$/.exec(url.pathname);
  const diagnosticRoute=/^\/api\/v1\/github-actions\/runs\/(gha-run:[1-9][0-9]*:[1-9][0-9]*)\/diagnostics$/.exec(url.pathname);
  const comparisonRoute=url.pathname==="/api/v1/github-actions/comparison";
  const textRoute=/^\/api\/v1\/github-actions\/artifacts\/gha-artifact:([1-9][0-9]*):([1-9][0-9]*)\/text$/.exec(url.pathname);
  if(!route&&!logRoute&&!reportRoute&&!binaryRoute&&!descriptorRoute&&!diagnosticRoute&&!comparisonRoute&&!textRoute)return json({error:"github_actions_route_not_found"},404);
  if(descriptorRoute&&(env.ZNECT_GITHUB_ACTIONS_BINARY_DOWNLOADS!=="true"||!env.artifactAdmission))return json({error:"artifact_download_not_enabled"},404);
  if(descriptorRoute&&descriptorRoute.slice(1).some(x=>!Number.isSafeInteger(Number(x))||Number(x)<1||String(Number(x))!==x))return json({error:"invalid_github_actions_artifact_id"},400);
  if(binaryRoute&&(env.ZNECT_GITHUB_ACTIONS_BINARY_DOWNLOADS!=="true"||!env.artifactAdmission))return json({error:"artifact_download_not_enabled"},404);
  if(binaryRoute&&binaryRoute.slice(1).some(x=>!Number.isSafeInteger(Number(x))||Number(x)<1||String(Number(x))!==x))return json({error:"invalid_github_actions_artifact_id"},400);
  if(binaryRoute&&(request.headers.has("range")||request.headers.has("if-range")))return json({error:"artifact_restart_required",restart_required:true},409);
  if(reportRoute&&reportRoute.slice(1).some(x=>!Number.isSafeInteger(Number(x))||Number(x)<1||String(Number(x))!==x))return json({error:"invalid_github_actions_artifact_id"},400);
  const textPath=url.searchParams.get("artifact_path")??"";
  if(textRoute&&(!allowedGithubDiagnosticTextPath(textPath)||textRoute.slice(1).some(x=>!Number.isSafeInteger(Number(x))||Number(x)<1||String(Number(x))!==x)))return json({error:"invalid_github_actions_text_artifact"},400);
  const list=!!route&&(!route[2]||!!route[3]);
  const fields=textRoute?["project_id","connection_id","artifact_path"]:comparisonRoute?["project_id","connection_id","baseline_run_id","current_run_id"]:logRoute?["project_id","connection_id","view","log_version","max_chars","offset","start_line","snapshot","search"]:list?["project_id","connection_id","limit","page"]:["project_id","connection_id"];
  if([...url.searchParams.keys()].some(k=>!fields.includes(k))||fields.some(k=>url.searchParams.getAll(k).length>1))return json({error:"invalid_github_actions_query"},400);
  const projectId=url.searchParams.get("project_id"),connectionId=url.searchParams.get("connection_id");
  const limitRaw=url.searchParams.get("limit")??"10",pageRaw=url.searchParams.get("page")??"1";
  const limit=Number(limitRaw),page=Number(pageRaw);
  if(!projectId||!connectionId||!/^[a-z0-9][a-z0-9-]{1,62}$/.test(projectId)||!/^[a-z0-9][a-z0-9-]{1,62}$/.test(connectionId)||
    !/^[1-9][0-9]*$/.test(limitRaw)||!Number.isSafeInteger(limit)||limit>30||!/^[1-9][0-9]*$/.test(pageRaw)||!Number.isSafeInteger(page)||page>10)return json({error:"invalid_github_actions_query"},400);
  if(route?.[2]||diagnosticRoute)try{parseGithubActionsRunId(route?.[2]??diagnosticRoute![1]);}catch{return json({error:"invalid_github_actions_run_id"},400);}
  const baselineId=url.searchParams.get("baseline_run_id")??"",currentId=url.searchParams.get("current_run_id")??"";
  if(comparisonRoute)try{parseGithubActionsRunId(baselineId);parseGithubActionsRunId(currentId);if(baselineId===currentId)throw Error("same run");}catch{return json({error:"invalid_github_actions_comparison"},400);}
  let logView:ReturnType<typeof parseLargeLogOptions>=null;
  if(logRoute){
    try{parseGithubActionsJobId(logRoute[1]);}catch{return json({error:"invalid_github_actions_job_id"},400);}
    const chars=url.searchParams.get("max_chars")??"12000";
    if(!/^\d+$/.test(chars)||Number(chars)<256||Number(chars)>30000)return json({error:"invalid_github_actions_log_limit"},400);
    try{logView=parseLargeLogOptions(url.searchParams,Number(chars));}
    catch(error){if(error instanceof LargeLogError)return json({error:error.message},error.status);throw error;}
    if(logView?.version!==2)return json({error:"github_actions_stream_view_v2_required"},400);
  }
  let config;
  try{config=resolveGithubActionsConnection(getProjectRegistry(env),env.ZNECT_GITHUB_ACTIONS_CREDENTIALS,projectId,connectionId,
    [env.CIRCLECI_TOKEN,env.WEB_ACCESS_TOKEN,env.MCP_ACCESS_TOKEN,env.ZNECT_SETUP_ADMIN_TOKEN,env.CIRCLECI_WEBHOOK_SECRET,env.ZNECT_BUILD_GITHUB_TOKEN,env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN,env.MCP_INTROSPECTION_CLIENT_SECRET,env.MCP_REQUEST_ACCESS_TOKEN,env.ARTIFACT_QUOTA_KEY]);}
  catch{return json({error:"github_actions_connection_unavailable"},404);}
  if(binaryRoute){
    let lease:ArtifactTransferLease|undefined,transfer:Awaited<ReturnType<GithubActionsMetadataReader["openArtifactStream"]>>|undefined,handedOff=false;
    try{
      lease=await env.artifactAdmission!(request.signal);
      const reader=new GithubActionsMetadataReader(config,{budget:new NetworkBudget(),signal:lease.signal});
      const run=Number(binaryRoute[1]),artifact=Number(binaryRoute[2]);
      transfer=await reader.openArtifactStream({projectId,connectionId},run,artifact,lease);
      if(transfer.artifactId!=="gha-artifact:"+run+":"+artifact||transfer.runNativeId!==String(run)||transfer.attempt!==null||transfer.jobId!==null||transfer.range||transfer.validator)throw Error("Artifact identity mismatch.");
      if(lease.signal.aborted||!await lease.check())throw new ArtifactTransferError(401);
      const response=artifactDownloadResponse(transfer,lease,"github-actions-"+run+"-"+artifact+".zip");
      handedOff=true;return response;
    }catch(error){
      if(error instanceof ArtifactTransferError){
        const response=json({error:error.status===429?"artifact_quota_exhausted":error.status===401?"artifact_authorization_expired":"artifact_admission_unavailable"},error.status);
        if(error.status===429&&error.retryAfterSeconds!==undefined)response.headers.set("retry-after",String(error.retryAfterSeconds));return response;
      }
      if(error instanceof GithubActionsReadError&&error.code==="rate_limited"){
        const response=json({error:"github_actions_rate_limited",retryable:true},429);
        if(error.retryAfterSeconds!==null&&Number.isSafeInteger(error.retryAfterSeconds)&&error.retryAfterSeconds>=0)response.headers.set("retry-after",String(error.retryAfterSeconds));return response;
      }
      return json({error:"artifact_download_unavailable"},502);
    }finally{if(!handedOff){if(transfer)void transfer.body.cancel().catch(()=>{});if(lease)await releaseArtifactLease(lease);}}
  }
  const budget=logRoute?createStreamLogBudget():new NetworkBudget();
  try{
    const reader=new GithubActionsMetadataReader(config,{budget,signal:request.signal}),scope={projectId,connectionId};
    let result:unknown;
    if(diagnosticRoute){result=await diagnoseGithubRun(config,scope,diagnosticRoute[1],env,budget,request.signal);}
    else if(comparisonRoute){result=await compareGithubRuns(config,scope,baselineId,currentId,env,budget,request.signal);}
    else if(descriptorRoute){
      result=await reader.describeArtifact(scope,Number(descriptorRoute[1]),Number(descriptorRoute[2]));
    }else if(textRoute){
      const receipt=await reader.readDiagnosticArtifact(scope,Number(textRoute[1]),Number(textRoute[2]));
      let zip:ReturnType<typeof readDiagnosticZip>;try{zip=readDiagnosticZip(receipt.bytes,textPath);}catch{return json({error:"github_actions_diagnostic_zip_unsupported"},422);}
      if(zip.reports.length!==1)return json({error:"github_actions_text_artifact_unavailable"},404);
      const projection=createStreamLogProjection({version:2,view:"tail",maxChars:12000},JSON.stringify(["github-actions-text",config.repositoryId,projectId,connectionId,receipt.artifactId,textPath]),env);
      projection.accept(new TextEncoder().encode(zip.reports[0].content));
      result={artifact_id:receipt.artifactId,artifact_path:textPath,attempt:null,job_id:null,archive_sha256_verified:true,artifact_scope:"run_only_attempt_unverified",...projection.finish(false)};
    }else if(reportRoute){
      const receipt=await reader.readDiagnosticArtifact(scope,Number(reportRoute[1]),Number(reportRoute[2]));
      let zip:ReturnType<typeof readDiagnosticZip>;
      try{zip=readDiagnosticZip(receipt.bytes);}catch{return json({error:"github_actions_diagnostic_zip_unsupported"},422);}
      // Report contents and paths remain internal. Never infer absence of tests
      // or attach run-level JUnit records to a particular job/attempt.
      const {reports,...inventory}=zip;
      const summary=normalizeJobTestResults({junitArtifacts:reports,junitIncomplete:!zip.reportSelectionComplete||reports.length===0});
      result={artifact_id:receipt.artifactId,run_native_id:receipt.runNativeId,attempt:null,job_id:null,artifact_scope:"run_only_attempt_unverified",archive_sha256_verified:receipt.sha256Verified,archive_bytes:receipt.size,inventory,summary,run_test_coverage_verified:false};
    }else if(logRoute&&logView){
      const jobId=logRoute[1],projection=createStreamLogProjection(logView,JSON.stringify(["github-actions",projectId,connectionId,config.repositoryId,jobId,"job_combined_log"]),env);
      let projectionError:LargeLogError|undefined;
      const receipt=await reader.consumeJobLog(scope,jobId,chunk=>{try{projection.accept(chunk);}catch(error){if(error instanceof LargeLogError)projectionError=error;throw error;}}).catch(error=>{throw projectionError??error;});
      result={job_id:receipt.jobId,run_id:receipt.runId,log_scope:receipt.scope,step_logs_verified:false,source_bytes_read:receipt.bytesRead,...projection.finish(receipt.truncated)};
    }else if(route){
      result=!route[2]?await reader.listRuns(scope,limit,page):route[3]==="jobs"?await reader.listJobs(scope,route[2],limit,page):route[3]==="artifacts"?await reader.listRunArtifacts(scope,route[2],limit,page):await reader.getRun(scope,route[2]);
    }else return json({error:"invalid_github_actions_query"},400);
    // Redact the complete scoped response. No URL/token/credential binding in
    // response, and do not silently truncate or mutate identity coordinates.
    const envelope={provider:"github-actions",project_id:projectId,connection_id:connectionId,read_only:true,data_trust:"untrusted_ci_output",capabilities:reader.capabilities(),result,network_budget:budget.snapshot()};
    const serialized=JSON.stringify(redactJsonData(envelope,env));
    // Fail closed on any remaining secret collision instead of changing an
    // identity, normalized log snapshot or verified provider label.
    if(serialized!==JSON.stringify(envelope))return json({error:"github_actions_privacy_validation_failed"},422);
    if(new TextEncoder().encode(serialized).byteLength>120000)return json({error:"github_actions_response_limit"},413);
    const response=boundedJson(serialized,120000);
    if(logRoute&&logView?.version===2&&response.status===200)env.onMaterializedOAuthLog?.("github-actions");
    return response;
  }catch(error){
    if(error instanceof LargeLogError)return json({error:error.message},error.status);
    if(error instanceof GithubActionsReadError&&error.code==="rate_limited"){
      const response=json({error:"github_actions_rate_limited",retryable:true},429);
      if(error.retryAfterSeconds!==null&&Number.isSafeInteger(error.retryAfterSeconds)&&error.retryAfterSeconds>=0)response.headers.set("retry-after",String(error.retryAfterSeconds));
      return response;
    }
    return json({error:"github_actions_read_unavailable"},502);
  }
}

export async function handleReadOnlyRequest(request: Request, env: ReadApiEnv, internalTarget?: {runId:string;workflowId:string;singleExecutionJobId?:string;diagnosticProtocol?:string}, sharedBudget?:NetworkBudget, comparisonProjection=false, relaySuccessfulTests=false, relayContext?:ScopedRelayReadContext): Promise<Response> {
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: { allow: "GET" } });
  const url = new URL(request.url);
  if(url.pathname.startsWith("/api/v1/github-actions/"))return internalTarget||comparisonProjection?json({error:"API route not found."},404):githubActionsRead(request,env);
  let diagnosticStage: "run" | "workflows" | "processing" | undefined;
  let jobOperation=false;
  try {
    const exportLog=/^\/api\/v1\/jobs\/([^/]+)\/log-export$/.exec(url.pathname);
    if(exportLog){
      // A host-wide capability, not a recipe grant. Only an authenticated Web
      // caller with the existing large-transfer quota lease may enter.
      if(internalTarget||comparisonProjection||relayContext||!env.logExportAdmission)return json({error:"log_export_not_enabled"},404);
      const fields=["project_id","connection_id","run_id","workflow_id","step_num","execution","stream"];
      const p=url.searchParams,projectId=p.get("project_id"),connectionId=p.get("connection_id"),runId=p.get("run_id"),workflowId=p.get("workflow_id"),stream=p.get("stream");
      const step=Number(p.get("step_num")),execution=Number(p.get("execution")),jobId=exportLog[1];
      if(!projectId||!connectionId||!runId||!workflowId||!isCircleCiUuid(runId)||!isCircleCiUuid(workflowId)||!isCircleCiUuid(jobId)||
        fields.some(k=>p.getAll(k).length!==1)||[...p.keys()].some(k=>!fields.includes(k))||
        !/^\d+$/.test(p.get("step_num")!)||!Number.isSafeInteger(step)||step>100000||
        !/^\d+$/.test(p.get("execution")!)||!Number.isSafeInteger(execution)||execution>10000||
        (stream!=="stdout"&&stream!=="stderr")||request.headers.has("range")||
        [projectId,connectionId,runId,workflowId,jobId].some(v=>redactKnownSecrets(v,env)!==v))
        return json({error:"invalid_log_export_identity"},400);
      let lease:ArtifactTransferLease|undefined,handedOff=false;
      try{
        const {adapter,scope,budget}=getCircleCiAdapter(env,projectId,connectionId,undefined,undefined,true,createStreamLogBudget());
        lease=await env.logExportAdmission(request.signal);
        const run=await adapter.getRun(scope,runId);
        if(run.id!==runId||run.projectId!==projectId||run.providerPhase!=="ended")return json({error:"log_export_run_unavailable"},409);
        const jobs=await adapter.listJobs(scope,runId,workflowId);
        if(!jobs.some(j=>j.id===jobId&&j.projectId===projectId&&j.workflowId===workflowId&&j.runId===runId))return json({error:"scope_not_found"},404);
        const job=await adapter.getJob(scope,jobId);
        if(job.id!==jobId||job.projectId!==projectId||job.workflowId!==workflowId||!job.steps?.some(e=>e.execution===execution&&e.actions.some(a=>a.stepNumber===step)))return json({error:"scope_not_found"},404);
        if(lease.signal.aborted||!await lease.check())throw new ArtifactTransferError(401);
        const projection=createRelayWholeLogProjection(JSON.stringify([projectId,connectionId,jobId,step,execution,stream]),env);
        const result=await adapter.consumeJobLog(scope,jobId,{step,execution,stream},chunk=>{
          if(lease!.signal.aborted)throw new ArtifactTransferError(401);
          projection.accept(chunk);
        });
        const meta=projection.finish(result.truncated);
        if(budget.snapshot().limit_reached||meta.coverage!=="provider_response_eof"||meta.source_truncated||meta.normalized_utf8_bytes>STREAM_LOG_MAX_BYTES)return json({error:"log_export_incomplete"},413);
        // Share the existing durable concurrency/byte allowance; no unmetered
        // alternative large-data path or new quota namespace.
        await lease.reserve(meta.normalized_utf8_bytes);
        if(lease.signal.aborted||!await lease.check())throw new ArtifactTransferError(401);
        let text=meta.text,offset=0;
        const encoder=new TextEncoder();
        const body=new ReadableStream<Uint8Array>({
          pull(controller){
            if(offset===text.length){text="";controller.close();return;}
            let end=Math.min(text.length,offset+32768);
            if(end<text.length&&text.charCodeAt(end)>=0xdc00&&text.charCodeAt(end)<=0xdfff)end--;
            const bytes=encoder.encode(text.slice(offset,end));offset=end;controller.enqueue(bytes);
          },cancel(){text="";}
        },{highWaterMark:0});
        const response=artifactDownloadResponse({size:meta.normalized_utf8_bytes,body},lease,"ci-log.txt");
        const h=response.headers;
        h.set("x-znect-log-format","observed-log-export-v1");h.set("x-znect-log-project",projectId);h.set("x-znect-log-connection",connectionId);
        h.set("x-znect-log-run",runId);h.set("x-znect-log-workflow",workflowId);h.set("x-znect-log-job",jobId);
        h.set("x-znect-log-step",String(step));h.set("x-znect-log-execution",String(execution));h.set("x-znect-log-stream",stream);
        h.set("x-znect-log-snapshot",meta.snapshot);h.set("x-znect-log-units",String(meta.observed_utf16_units));
        h.set("x-znect-log-lines",String(meta.observed_lines));h.set("x-znect-log-bytes",String(meta.normalized_utf8_bytes));
        h.set("x-znect-log-source-bytes",String(result.bytesRead));h.set("x-znect-log-coverage","provider_response_eof");
        handedOff=true;return response;
      }catch(error){
        if(error instanceof ReadScopeError)return json({error:error.code},error.status);
        if(error instanceof CircleCiRateLimitError)return rateLimitResponse(error);
        if(error instanceof ArtifactTransferError){
          const response=json({error:error.status===429?"log_export_quota_exhausted":error.status===401?"log_export_authorization_expired":"log_export_admission_unavailable"},error.status);
          if(error.status===429&&error.retryAfterSeconds!==undefined)response.headers.set("retry-after",String(error.retryAfterSeconds));
          return response;
        }
        if(error instanceof LargeLogError||error instanceof Error&&["sealed_log_incomplete","sealed_report_size_limit","sealed_content_rejected"].includes(error.message))return json({error:"log_export_incomplete"},413);
        return json({error:"log_export_unavailable"},502);
      }finally{if(!handedOff&&lease)await releaseArtifactLease(lease);}
    }
    const download=/^\/api\/v1\/jobs\/([^/]+)\/artifact-download$/.exec(url.pathname);
    if(download){
      // Never use the text/MCP path as a binary transport or allow internal
      // diagnostic callers to bypass explicitly configured admission.
      if(internalTarget||!env.artifactAdmission)return json({error:"artifact_download_not_enabled"},404);
      const fields=["project_id","connection_id","artifact_path","execution"];
      const projectId=url.searchParams.get("project_id"),connectionId=url.searchParams.get("connection_id"),path=url.searchParams.get("artifact_path");
      const executionRaw=url.searchParams.get("execution"),execution=executionRaw===null?undefined:Number(executionRaw);
      if(!isCircleCiUuid(download[1])||!projectId||!connectionId||!path||!validBinaryArtifactPath(path)||
        redactKnownSecrets(path,env)!==path||fields.some(k=>url.searchParams.getAll(k).length>1)||
        [...url.searchParams.keys()].some(k=>!fields.includes(k))||
        (executionRaw!==null&&(!/^\d+$/.test(executionRaw)||!Number.isSafeInteger(execution)||execution!>10000)))
        return json({error:"invalid_artifact_identity"},400);
      let resume:ArtifactResume|undefined;
      try{resume=parseArtifactResume(request.headers);}catch{return json({error:"invalid_artifact_range_restart_required"},400);}
      let lease:ArtifactTransferLease|undefined,transfer:Awaited<ReturnType<ReturnType<typeof getCircleCiAdapter>["adapter"]["openArtifactStream"]>>|undefined,handedOff=false;
      try{
        const {adapter,scope}=getCircleCiAdapter(env,projectId,connectionId,undefined,undefined,true);
        lease=await env.artifactAdmission(request.signal);
        transfer=await adapter.openArtifactStream(scope,download[1],path,execution,lease.signal,resume);
        if(transfer.path!==path||(execution!==undefined&&transfer.execution!==execution))throw Error("Artifact identity mismatch.");
        await lease.reserve(transfer.size);
        if(lease.signal.aborted||!await lease.check())throw new ArtifactTransferError(401);
        const response=artifactDownloadResponse(transfer,lease,path.split("/").pop()!);
        handedOff=true;return response;
      }catch(error){
        if(error instanceof ReadScopeError)return json({error:error.code},error.status);
        if(error instanceof CircleCiRateLimitError)return rateLimitResponse(error);
        if(error instanceof ArtifactResumeError)return json({error:"artifact_restart_required",restart_required:true},409);
        if(error instanceof ArtifactTransferError){
          const response=json({error:error.status===429?"artifact_quota_exhausted":error.status===401?"artifact_authorization_expired":"artifact_admission_unavailable"},error.status);
          if(error.status===429&&error.retryAfterSeconds!==undefined)response.headers.set("retry-after",String(error.retryAfterSeconds));
          return response;
        }
        return json({error:"artifact_download_unavailable"},502);
      }finally{
        if(!handedOff){if(transfer)void transfer.body.cancel().catch(()=>{});if(lease)await releaseArtifactLease(lease);}
      }
    }
    if (url.pathname === "/api/v1/projects") {
      const projects = getProjectRegistry(env).projects.map(describeProjectStatus);
      return boundedJson(JSON.stringify({ projects,...(env.DIRECT_CATALOG_COMPLETE===undefined?{}:{authentication:"circleci_direct",catalog_complete:env.DIRECT_CATALOG_COMPLETE}) }), MAX_PROJECT_CATALOG_CHARS);
    }

    if (url.pathname === "/api/v1/comparison") {
      // The outer Web/MCP transport already authenticated this caller. Reuse
      // the same scoped adapter and one shared provider budget across both reads.
      const fields = ["project_id", "connection_id", "baseline_run_id", "current_run_id"];
      if (internalTarget || fields.some(k => url.searchParams.getAll(k).length !== 1) ||
          [...url.searchParams.keys()].some(k => !fields.includes(k)))
        return json({error:"Exactly one project, connection and two run IDs are required."},400);
      const projectId = url.searchParams.get("project_id")!;
      const connectionId = url.searchParams.get("connection_id")!;
      const baselineId = url.searchParams.get("baseline_run_id")!.toLowerCase();
      const currentId = url.searchParams.get("current_run_id")!.toLowerCase();
      if (!projectId || !connectionId || !isCircleCiUuid(baselineId) ||
          !isCircleCiUuid(currentId) || baselineId === currentId)
        return json({error:"Two distinct valid run UUIDs in one project and connection are required."},400);
      const {project,connection} = getCircleCiConnection(env,projectId,connectionId);
      const budget = sharedBudget ?? new NetworkBudget();
      const snapshots = [];
      for (const runId of [currentId,baselineId]) {
        const target = new URL("/api/v1/diagnostics/"+encodeURIComponent(runId),url.origin);
        target.search = new URLSearchParams({project_id:project.id,connection_id:connection.id,
          mode:"observed",analysis:"rules-v1"}).toString();
        const response = await handleReadOnlyRequest(new Request(target),env,undefined,budget.forkHalf(),true);
        if (!response.ok) return response;
        snapshots.push(snapshotFromDiagnostic(await response.json(),{
          projectId:project.id,connectionId:connection.id,provider:"circleci",runId
        }));
      }
      const comparison = compareDiagnosticSnapshots(snapshots[1],snapshots[0]);
      return boundedJson(redactedBoundedJson({...comparison,read_only:true,data_trust:"untrusted_ci_output",
        network_budget:budget.snapshot()},env,120_000),120_000);
    }

    if (url.pathname === "/api/v1/history") {
      const fields=["project_id","connection_id","current_run_id","limit"];
      if(internalTarget||fields.some(k=>url.searchParams.getAll(k).length>1)||
        [...url.searchParams.keys()].some(k=>!fields.includes(k)))return json({error:"Invalid history query."},400);
      const projectId=url.searchParams.get("project_id"),connectionId=url.searchParams.get("connection_id");
      const currentId=url.searchParams.get("current_run_id")?.toLowerCase();
      const raw=url.searchParams.get("limit")??"10",limit=Number(raw);
      if(!projectId||!connectionId||!/^\d+$/.test(raw)||!Number.isInteger(limit)||limit<1||limit>30||
        (currentId!==undefined&&!isCircleCiUuid(currentId)))return json({error:"Explicit project, connection and limit 1–30 required; current_run_id must be a UUID."},400);
      const {project,connection,adapter,scope,budget}=getCircleCiAdapter(env,projectId,connectionId,undefined,undefined,false,sharedBudget);
      const runs=await adapter.listRuns(scope,limit);
      // Compare only branch names that survive redaction; two hidden values
      // must not be interpreted as a known shared branch.
      const historyRuns=runs.map(r=>r.branch?{...r,branch:redactKnownSecrets(r.branch,env)}:r);
      return boundedJson(redactedBoundedJson({...summarizeRunHistory(historyRuns,currentId,limit,project.id),
        project_id:project.id,connection_id:connection.id,provider:adapter.provider,read_only:true,
        data_trust:"untrusted_ci_output",network_budget:budget.snapshot()},env,60_000),60_000);
    }

    if (url.pathname === "/api/v1/events") {
      if (!env.readEvents) return json({ error: "Event storage is not configured." }, 503);
      const afterRaw = url.searchParams.get("after") ?? "0";
      const limitRaw = url.searchParams.get("limit") ?? "20";
      const after = Number(afterRaw);
      const limit = Number(limitRaw);
      if (!Number.isSafeInteger(after) || after < 0 || !Number.isInteger(limit) || limit < 1 || limit > 50) {
        return json({ error: "after must be a non-negative integer and limit must be 1–50." }, 400);
      }
      const projectId = url.searchParams.get("project_id");
      if (!projectId) return json({ error: "project_id query parameter is required." }, 400);
      const project = findProject(getProjectRegistry(env), projectId);
      if (!project) return json({ error: "Unknown Znect project." }, 404);
      try {
        const response = await env.readEvents(project.id, after, limit);
        const result = await readEventPage(response, limit, after, new Set(project.connections.filter((connection) => connection.provider === "circleci").map((connection) => connection.projectSlug!)));
        return boundedJson(redactedBoundedJson(result, env, 60_000), 60_000);
      } catch {
        return json({ error: "Event storage is temporarily unavailable or returned invalid data." }, 503);
      }
    }
    if (url.pathname === "/api/v1/event-correlations") {
      const projectId = url.searchParams.get("project_id");
      if (!projectId) return json({ error: "project_id query parameter is required." }, 400);
      const after = Number(url.searchParams.get("after") ?? "0");
      const eventLimit = Number(url.searchParams.get("event_limit") ?? "20");
      const runLimit = Number(url.searchParams.get("run_limit") ?? "20");
      if (!Number.isSafeInteger(after) || after < 0 || !Number.isInteger(eventLimit) || eventLimit < 1 || eventLimit > 50 || !Number.isInteger(runLimit) || runLimit < 1 || runLimit > 30) {
        return json({ error: "after must be non-negative; event_limit must be 1–50 and run_limit must be 1–30." }, 400);
      }
      if (!env.readEvents) return json({ error: "Event storage is not configured." }, 503);
      const project = findProject(getProjectRegistry(env), projectId);
      if (!project) return json({ error: "Unknown Znect project." }, 404);
      let page: Record<string, unknown>;
      try {
        const response = await env.readEvents(project.id, after, eventLimit);
        page = await readEventPage(response, eventLimit, after, new Set(project.connections.filter((connection) => connection.provider === "circleci").map((connection) => connection.projectSlug!)));
      } catch {
        return json({ error: "CircleCI event storage is temporarily unavailable or returned invalid data." }, 503);
      }
      let connection: ReturnType<typeof getCircleCiAdapter>["connection"];
      let runs: Awaited<ReturnType<ReturnType<typeof getCircleCiAdapter>["adapter"]["listRuns"]>>;
      try {
        const selected = getCircleCiAdapter(env, projectId, url.searchParams.get("connection_id") ?? undefined);
        connection = selected.connection;
        runs = await selected.adapter.listRuns(selected.scope, runLimit);
      } catch (error) {
        if (error instanceof ReadScopeError) return json({error:error.code},error.status);
        if (error instanceof CircleCiRateLimitError) return rateLimitResponse(error);
        return providerUnavailable(error,"CircleCI run data is temporarily unavailable or the selected connection is invalid.");
      }
      const events = Array.isArray(page.events) ? page.events as Record<string, unknown>[] : [];
      const payload = {
        project: { id: project.id, name: project.name },
        connection: { id: connection.id, provider: "circleci", project_slug: connection.projectSlug },
        correlations: correlateEventsWithRuns(events.filter(event => event.project_slug === connection.projectSlug), runs),
        next_cursor: page.next_cursor,
        matching: {
          strategy: "exact commit SHA + compatible branch + distance to the execution interval when available, otherwise the CircleCI API v3 run created_at timestamp (24-hour window)",
          max_candidates_per_event: 3,
          note: "Correlations are heuristic candidates; webhook pipeline IDs are not assumed to be API v3 run IDs."
        }
      };
      return boundedJson(redactedBoundedJson(payload, env, 100_000), 100_000);
    }

    if (url.pathname === "/api/v1/status") {
      const projectId = url.searchParams.get("project_id");
      if (!projectId) return json({ error: "project_id query parameter is required." }, 400);
      const { project, connection, scope, adapter } = getCircleCiAdapter(env, projectId, url.searchParams.get("connection_id") ?? undefined);
      try {
        const recentRuns = await adapter.listRuns(scope, 1);
        return json({
          service: "znect-ci-bridge",
          connected: true,
          provider: adapter.provider,
          project: { id: project.id, name: project.name, status: "registered" },
          connection: { id: connection.id, status: "configured" },
          provider_availability: "available",
          permissions: "read-only",
          read_probe: { recent_runs_available: recentRuns.length }
        });
      } catch (error) {
        if (error instanceof CircleCiRateLimitError) return rateLimitResponse(error);
        return json({
          service: "znect-ci-bridge",
          connected: false,
          provider: adapter.provider,
          project: { id: project.id, name: project.name, status: "registered" },
          connection: { id: connection.id, status: "configured" },
          provider_availability: "unavailable",
          error: providerOutage(error)?"CircleCI API is temporarily unavailable.":"Provider read probe failed; check provider credentials and connectivity.",
          ...providerOutage(error)
        });
      }
    }
    if (url.pathname === "/api/v1/report") {
      const projectId = url.searchParams.get("project_id");
      if (!projectId) return json({ error: "project_id query parameter is required." }, 400);
      const runLimit = Number(url.searchParams.get("run_limit") ?? "10");
      const eventLimit = Number(url.searchParams.get("event_limit") ?? "20");
      const after = Number(url.searchParams.get("after") ?? "0");
      if (!Number.isInteger(runLimit) || runLimit < 1 || runLimit > 10 ||
          !Number.isInteger(eventLimit) || eventLimit < 1 || eventLimit > 20 ||
          !Number.isSafeInteger(after) || after < 0) {
        return json({ error: "run_limit must be 1–10, event_limit must be 1–20 and after must be a non-negative integer." }, 400);
      }

      const { project, connection, scope, adapter } = getCircleCiAdapter(
        env, projectId, url.searchParams.get("connection_id") ?? undefined
      );
      const generatedAt = new Date().toISOString();
      let runs: Awaited<ReturnType<typeof adapter.listRuns>>;
      try {
        runs = await adapter.listRuns(scope, runLimit);
      } catch (error) {
        if (error instanceof CircleCiRateLimitError) return rateLimitResponse(error);
        return providerUnavailable(error,"CircleCI report could not retrieve recent runs for the selected project connection.");
      }

      let events: Record<string, unknown>[] = [];
      let nextCursor = after;
      let eventsAvailable = false;
      let eventsScanned = 0;
      let eventsError: string | undefined;
      if (env.readEvents) {
        try {
          const response = await env.readEvents(project.id, after, eventLimit);
          const page = await readEventPage(
            response, eventLimit, after,
            new Set(project.connections.filter((item) => item.provider === "circleci").map((item) => item.projectSlug!))
          );
          const scanned = page.events as Record<string, unknown>[];
          eventsScanned = scanned.length;
          events = scanned.filter(event => event.project_slug === connection.projectSlug);
          nextCursor = page.next_cursor as number;
          eventsAvailable = true;
        } catch {
          eventsError = "CircleCI webhook event history is temporarily unavailable.";
        }
      } else {
        eventsError = "CircleCI webhook event storage is not configured.";
      }

      const failedRuns = runs.filter((run) => run.status === "failed" || run.status === "failure");
      const payload = {
        service: "znect-ci-bridge",
        report_version: 1,
        data_trust: "untrusted_ci_output",
        generated_at: generatedAt,
        provider: "circleci",
        permissions: "read-only",
        assistant_handoff: {
          mode: "user_reviewed_json_attachment",
          automatic_api_access: false,
          mcp_required: false,
          bearer_token_included: false,
          test_summary_count_scope: "observed_records"
        },
        project: { id: project.id, name: project.name, status: "registered" },
        connection: { id: connection.id, status: "configured", provider: "circleci" },
        provider_status: "available",
        runs: {
          items: runs,
          returned: runs.length,
          requested: runLimit,
          failed_count: failedRuns.length,
          diagnostics: failedRuns.slice(0, 3).map((run) => ({
            run_id: run.id,
            status: run.status,
            endpoint: `/api/v1/diagnostics/${encodeURIComponent(run.id)}?project_id=${encodeURIComponent(project.id)}&connection_id=${encodeURIComponent(connection.id)}`
          }))
        },
        events: {
          available: eventsAvailable,
          items: events,
          returned: events.length,
          scanned: eventsScanned,
          cursor_scope: "project_event_store",
          next_cursor: nextCursor,
          requested: eventLimit,
          ...(eventsError ? { error: eventsError } : {})
        },
        correlations: eventsAvailable ? correlateEventsWithRuns(events, runs) : [],
        completeness: {
          runs_limited: runs.length === runLimit,
          events_available: eventsAvailable,
          events_limited: eventsAvailable && eventsScanned === eventLimit,
          diagnostics_included: false,
          diagnostics_note: "Fetch the listed diagnostics endpoints for failed runs; each response is separately bounded and redacted."
        },
        limits: { max_runs: 10, max_events: 20, max_failed_run_diagnostic_links: 3 },
        read_only: true
      };
      return boundedJson(redactedBoundedJson(payload, env, 100_000), 100_000);
    }
    if (url.pathname === "/api/v1/runs") {
      const rawLimit = url.searchParams.get("limit");
      const limit = rawLimit === null ? 10 : Number(rawLimit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 30) return json({ error: "limit must be an integer between 1 and 30." }, 400);
      const projectId = url.searchParams.get("project_id");
      if (!projectId) return json({ error: "project_id query parameter is required." }, 400);
      const { project, scope, adapter } = getCircleCiAdapter(env, projectId, url.searchParams.get("connection_id") ?? undefined,undefined,undefined,false,sharedBudget);
      const runs = await adapter.listRuns(scope, limit);
      return boundedJson(redactedBoundedJson({ project: { id: project.id, name: project.name, provider: adapter.provider }, runs }, env, 100_000), 100_000);
    }
    const segments = url.pathname.split("/");
    if ((segments.length === 5 || segments.length === 6) && segments[1] === "api" && segments[2] === "v1" && segments[3] === "jobs") {
      const jobId = segments[4];
      const operation = segments[5] ?? "details";
      // Explicit metadata-only identity observation on the existing authenticated
      // read route. Reject duplicates, arbitrary fields and noninteractive contexts.
      if(url.searchParams.has("identity_version")){
        const p=url.searchParams,fields=["identity_version","project_id","connection_id","run_id","workflow_id"];
        const projectId=p.get("project_id"),connectionId=p.get("connection_id"),runId=p.get("run_id"),workflowId=p.get("workflow_id");
        if(operation!=="details"||internalTarget||comparisonProjection||relayContext||
           p.get("identity_version")!=="1"||!projectId||!connectionId||!runId||!workflowId||
           ![jobId,runId,workflowId].every(isCircleCiUuid)||
           fields.some(k=>p.getAll(k).length!==1)||[...p.keys()].some(k=>!fields.includes(k))||
           request.headers.has("range"))return json({error:"invalid_job_identity_request"},400);
        jobOperation=true;
        const {scope,adapter,budget}=getCircleCiAdapter(env,projectId,connectionId,undefined,undefined,false,sharedBudget);
        const identity=await adapter.getVerifiedJobIdentity(scope,runId,workflowId,jobId);
        const payload={project_id:scope.projectId,connection_id:scope.connectionId,read_only:true,
          data_trust:"untrusted_ci_output",job_id:jobId,identity,network_budget:budget.snapshot()};
        const serialized=JSON.stringify(payload);
        if(serialized!==JSON.stringify(redactJsonData(payload,env)))return json({error:"job_identity_safe_projection_failed"},413);
        return boundedJson(serialized,16000);
      }
      const downloadInfo=url.searchParams.get("download_info");
      let catalog:ReturnType<typeof parseArtifactCatalogOptions>;
      try{catalog=parseArtifactCatalogOptions(url.searchParams,operation);}catch(e){if(e instanceof ArtifactCatalogError)return json({error:e.code},e.status);throw e;}
      if(downloadInfo!==null&&(operation!=="artifacts"||downloadInfo!=="descriptor-v1"||url.searchParams.getAll("download_info").length!==1||
         url.searchParams.getAll("project_id").length!==1||url.searchParams.getAll("connection_id").length!==1||!url.searchParams.get("connection_id")||
         [...url.searchParams.keys()].some(k=>!["project_id","connection_id","download_info",...(catalog?["catalog_version","catalog_offset","catalog_limit","catalog_snapshot"]:[])].includes(k))))
        return json({error:"Artifact descriptor requires one explicit project and connection."},400);
      if (!["details","logs","tests","artifacts","artifact"].includes(operation)) return json({error:"Unknown job operation."},404);
      if (!isCircleCiUuid(jobId)) return json({error:"A valid CI job UUID is required."},400);
      const projectId = url.searchParams.get("project_id");
      if (!projectId) return json({error:"project_id query parameter is required."},400);
      const maxChars = Number(url.searchParams.get("max_chars") ?? "30000");
      if (!Number.isSafeInteger(maxChars) || maxChars < 1 || maxChars > 40000) return json({error:"max_chars must be 1–40000."},400);
      const executionRaw = url.searchParams.get("execution");
      const execution = executionRaw === null ? undefined : Number(executionRaw);
      if (execution !== undefined && (!/^\d+$/.test(executionRaw!) || !Number.isSafeInteger(execution) || execution > 10000)) return json({error:"Invalid parallel execution index."},400);
      const stepRaw = url.searchParams.get("step_num");
      const step = stepRaw === null ? -1 : Number(stepRaw);
      const stream = url.searchParams.get("stream") ?? "stdout";
      if (operation === "logs" && (stepRaw === null || !/^\d+$/.test(stepRaw) || !Number.isSafeInteger(step) || step > 100000 || !["stdout","stderr"].includes(stream))) return json({error:"A valid step_num and stdout/stderr stream are required."},400);
      let logView:ReturnType<typeof parseLargeLogOptions>=null;
      if(operation==="logs"){
        try{logView=parseLargeLogOptions(url.searchParams,maxChars);}
        catch(error){if(error instanceof LargeLogError)return json({error:error.message},error.status);throw error;}
      }else if(["view","offset","start_line","snapshot","search","log_version"].some(k=>url.searchParams.has(k)))return json({error:"Log view parameters require logs operation."},400);
      const path = url.searchParams.get("artifact_path");
      // Text-only diagnostics. Never accept a caller-supplied URL or arbitrary binary/credential file.
      if (operation === "artifact" && (!path || path.length > 512 || !/\.(?:xml|json|jsonl|txt|log)$/i.test(path) ||
          path.split("/").some(part => !part || part === "." || part === "..") || /[\\\u0000-\u001f\u007f]/.test(path) ||
          /(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(path))) {
        return json({error:"Only an exact listed diagnostic text artifact path is accepted."},400);
      }
      jobOperation=true;
      const {scope, adapter, budget} = scopedRelayAdapter(relayContext,request,env,projectId,url.searchParams.get("connection_id")??undefined,sharedBudget)??getCircleCiAdapter(env, projectId, url.searchParams.get("connection_id") ?? undefined,undefined,undefined,true,sharedBudget??(logView?.version===2?createStreamLogBudget():undefined));
      const base = {job_id:jobId, project_id:scope.projectId, connection_id:scope.connectionId, data_trust:"untrusted_ci_output", read_only:true};
      let payload: Record<string,unknown>;
      if (operation === "details") {
        payload = {...base, job:await adapter.getJob(scope,jobId)};
      } else if (operation === "logs" && logView?.version===2) {
        try {
          const projection=createStreamLogProjection(logView,JSON.stringify([scope.projectId,scope.connectionId,jobId,step,execution??0,stream]),env);
          let projectionError:LargeLogError|undefined;
          const result=await adapter.consumeJobLog(scope,jobId,{step,execution:execution??0,stream:stream as "stdout"|"stderr"},chunk=>{
            try{projection.accept(chunk);}catch(error){if(error instanceof LargeLogError)projectionError=error;throw error;}
          }).catch(error=>{throw projectionError??error;});
          const data=projection.finish(result.truncated);
          payload={...base,step_num:step,execution:execution??0,stream,...data,source_bytes_read:result.bytesRead};
        }catch(error){if(error instanceof LargeLogError)return json({error:error.message},error.status);throw error;}
      } else if (operation === "logs") {
        const result = await adapter.getJobLogs(scope,jobId,{step,execution:execution ?? 0,stream:stream as "stdout"|"stderr",maxBytes:logView?LARGE_LOG_MAX_BYTES:maxChars*4});
        if(logView){
          try{
            const projection=await inspectLargeLog(result.text,result.truncated,logView,JSON.stringify([scope.projectId,scope.connectionId,jobId,step,execution??0,stream]),text=>redactKnownSecrets(text,env));
            payload={...base,step_num:step,execution:execution??0,stream,...projection};
          }catch(error){if(error instanceof LargeLogError)return json({error:error.message},error.status);throw error;}
        }else{
          const limited = limitText(redactKnownSecrets(result.text,env),maxChars,result.truncated);
          payload = {...base,step_num:step,execution:execution ?? 0,stream,output:limited.text,truncated:limited.truncated};
        }
      } else if (operation === "tests") {
        const result = await adapter.getTestReport(scope,jobId,maxChars*4);
        const limited = limitText(redactKnownSecrets(result.content,env),maxChars,result.truncated);
        payload = {...base,format:result.format,results:limited.text,truncated:limited.truncated};
      } else if (operation === "artifacts"&&catalog) {
        try{payload={...base,...projectArtifactCatalog(await adapter.listArtifactInventory(scope,jobId),scope,jobId,catalog,env,downloadInfo==="descriptor-v1")};}
        catch(e){if(e instanceof ArtifactCatalogError)return json({error:e.code},e.status);throw e;}
      } else if (operation === "artifacts") {
        const artifacts = await adapter.listArtifacts(scope,jobId);
        payload = {...base,artifacts:artifacts.map(({id,path,size,execution})=>({id,path,size,execution}))};
        if(downloadInfo==="descriptor-v1"){
          // The descriptor is an optional metadata projection, NOT a ticket,
          // permission grant, proof of remote Web configuration, or download.
          // An unspecified execution matches every artifact at the same path.
          const candidates=artifacts.filter(a=>validBinaryArtifactPath(a.path)&&redactKnownSecrets(a.path,env)===a.path&&
            (a.size===undefined||Number.isSafeInteger(a.size)&&a.size>=0&&a.size<=ARTIFACT_TRANSFER_MAX_BYTES)&&
            (a.execution===undefined||Number.isSafeInteger(a.execution)&&a.execution>=0&&a.execution<=10000)&&
            artifacts.filter(b=>b.path===a.path&&(a.execution===undefined||b.execution===a.execution)).length===1
          ).map(({path,size,execution})=>({artifact_path:path,execution:execution??null,size_bytes:size??null}));
          payload.artifact_transfer={format:"descriptor-v1",method:"GET",route_template:"/api/v1/jobs/{job_id}/artifact-download",
            query_fields:["project_id","connection_id","artifact_path","execution"],max_bytes:ARTIFACT_TRANSFER_MAX_BYTES,
            requires_separately_verified_web_access:true,verify_web_capability_at:"/api/v1/bridge",
            availability:"not_checked",catalog_completeness:"not_verified",range_support:"conditional",
            raw_binary_in_mcp:false,candidates};
        }
      } else {
        const result = await adapter.getArtifact(scope,jobId,path!,maxChars*4,execution);
        if (result.path !== path || (execution !== undefined && execution !== result.execution)) throw new Error("Artifact identity mismatch.");
        const limited = limitText(redactKnownSecrets(result.content,env),maxChars,result.truncated);
        payload = {...base,artifact_path:result.path,execution:result.execution,content:limited.text,truncated:limited.truncated};
      }
      const responseData={...payload,network_budget:budget.snapshot()};
      if(catalog){
        const serialized=JSON.stringify(responseData,null,2);
        if(JSON.stringify(redactJsonData(responseData,env),null,2)!==serialized)return json({error:"artifact_catalog_safe_projection_failed"},413);
        return boundedJson(serialized,85000);
      }
      if(logView?.version===2){
        // A second redaction or generic size truncation after coordinate and
        // snapshot calculation could silently change the projected text.
        // Fail closed rather than return a corrupt continuation contract.
        const checked=redactJsonData(responseData,env);
        const serialized=JSON.stringify(checked,null,2);
        if(serialized!==JSON.stringify(responseData,null,2))return json({error:"Streaming projection cannot preserve safe coordinates."},413);
        const response=boundedJson(serialized,85000);
        if(operation==="logs"&&response.status===200)env.onMaterializedOAuthLog?.("circleci");
        return response;
      }
      return boundedJson(redactedBoundedJson(responseData,env,85000),85000);
    }
    if (segments.length === 5 && segments[1] === "api" && segments[2] === "v1" && segments[3] === "diagnostics") {
      diagnosticStage = "run";
      const runId = segments[4];
      if (!isCircleCiUuid(runId)) return json({ error: "A valid CI run UUID is required." }, 400);
      const projectId = url.searchParams.get("project_id");
      if (!projectId) return json({ error: "project_id query parameter is required." }, 400);
      if(internalTarget && (internalTarget.runId!==runId||projectId!=="znect-build"||
        url.searchParams.get("connection_id")!=="circleci-main"||!isCircleCiUuid(internalTarget.workflowId)||
        (internalTarget.singleExecutionJobId!==undefined&&!isCircleCiUuid(internalTarget.singleExecutionJobId))))
        return json({error:"Invalid internal diagnostic target."},400);
      // Explicit interactive mode may recover independently verified observations.
      // Internal relay diagnostics never accept this opt-in and retain strict semantics.
      const modes=url.searchParams.getAll("mode");
      if(modes.length>1||(modes.length===1&&(modes[0]!=="observed"||internalTarget!==undefined)))
        return json({error:"Invalid diagnostic mode."},400);
      const interactive=modes[0]==="observed";
      const analysisModes=url.searchParams.getAll("analysis");
      if(analysisModes.length>1||(analysisModes.length===1&&(analysisModes[0]!=="rules-v1"||internalTarget!==undefined)))
        return json({error:"Invalid diagnostic analysis mode."},400);
      const analysisEnabled=analysisModes[0]==="rules-v1";
      const formats=url.searchParams.getAll("report_format");
      if(formats.length>1||(formats.length===1&&(formats[0]!=="compact-v1"||!analysisEnabled||internalTarget!==undefined||comparisonProjection)))
        return json({error:"Invalid diagnostic report format; compact-v1 requires analysis=rules-v1."},400);
      const compactReport=formats[0]==="compact-v1";
      const checkpoints=url.searchParams.getAll("checkpoint");
      if(checkpoints.length>1||(checkpoints.length===1&&(!compactReport||!COMPACT_CHECKPOINT_PATTERN.test(checkpoints[0]))))
        return json({error:"Invalid compact diagnostic checkpoint."},400);
      const previousCheckpoint=checkpoints[0];
      const analysisExcerpts: DiagnosticLogExcerpt[]=[];
      // A missing singleton index is not evidence of parallelism. Permit the existing
      // independent v2 verification in strict reports as well as observed reports.
      // This does not opt into partial workflow inventories or change the report scope.
      const { project, connection, scope, adapter, budget } = getCircleCiAdapter(env, projectId, url.searchParams.get("connection_id") ?? undefined,internalTarget?.workflowId,internalTarget?.singleExecutionJobId,true,sharedBudget);
      const checkpointScope=compactReport?compactCheckpointScope(project.id,connection.id,adapter.provider,connection.projectSlug!,runId,interactive):"";
      if(previousCheckpoint!==undefined&&previousCheckpoint.split(".")[1]!==checkpointScope)
        return json({error:"Compact diagnostic checkpoint scope mismatch."},409);
      const run = await adapter.getRun(scope, runId);
      // Internal scheduled relay only. Reuse the bounded comparison sampler;
      // never expose extra raw successful-job test records or add a public route.
      const relaySample=relaySuccessfulTests&&!comparisonProjection&&!internalTarget&&run.providerPhase==="ended"&&["success","succeeded"].includes(run.status);
      diagnosticStage = "workflows";
      let workflows:Awaited<ReturnType<typeof adapter.listWorkflows>>;
      let observed:Awaited<ReturnType<typeof adapter.inspectObservedWorkflow>>[]|undefined;
      try{workflows=await adapter.listWorkflows(scope,run.id);}
      catch(error){
        if(!interactive||!(error instanceof LegacyWorkflowPaginationError)||error.reason!=="missing_cursor")throw error;
        observed=[];
        for(const id of error.observedIds.slice(0,5)){
          if(budget.snapshot().limit_reached)break;
          try{observed.push(await adapter.inspectObservedWorkflow(scope,run.id,id));}
          catch(failure){if(failure instanceof CircleCiRateLimitError)throw failure;}
        }
        workflows=observed.map(entry=>entry.workflow);
      }
      diagnosticStage = "processing";
      const workflowReports: Array<Record<string, unknown>> = [];
      let failedJobsInspected = 0;
      let failedJobAttempts = 0;
      let workflowsInspected = 0;
      let failedJobLimitReached = false;
      let logActionsInspected = 0;
      let logActionLimitReached = false;
      let jobLimitReached = false;
      let reportDataIncomplete = internalTarget !== undefined || observed !== undefined;
      let reportArtifactLimitReached = false;
      const comparisonJobs:ComparisonMetrics["jobs"]=[];
      const comparisonNames=new Set<string>();
      let comparisonUniqueNames=true;
      let comparisonTestReads=0;
      let comparisonInventoryConflict=false;
      let unclassifiedJobsObserved=0;
      let unclassifiedActionsObserved=0;
      const failureOutcomes=new Set(["failed","failure"]);
      const nonFailureOutcomes=new Set(["success","succeeded","passed","running","started","created","queued","pending",
        "canceled","cancelled","on_hold","not_run","skipped"]);

      for (const workflow of workflows.slice(0, 5)) {
        if(comparisonProjection){const n=workflow.name;if(!n||comparisonNames.has(n))comparisonUniqueNames=false;else comparisonNames.add(n);}
        let jobs;
        const recovered=observed?.find(entry=>entry.workflow.id===workflow.id);
        try {
          if(recovered){
            if(recovered.jobs_status!=="partial")throw Error("Observed workflow jobs unavailable.");
            jobs=recovered.jobs;
          }else jobs=await adapter.listJobs(scope,run.id,workflow.id);
        }
        catch {
          reportDataIncomplete = true;
          workflowReports.push({ workflow, jobs_total: null, jobs_inspected: 0, failed_jobs_total: null,
            failed_jobs_observed: 0, failed_jobs: [], jobs_status: "unavailable" });
          continue;
        }
        workflowsInspected++;
        const inspectedJobs = jobs.slice(0, 40);
        const jobsTruncated = jobs.length > inspectedJobs.length;
        if (jobsTruncated) { jobLimitReached = true; }
        if(comparisonProjection||relaySample)for(const job of inspectedJobs)comparisonJobs.push(jobMetric(workflow,job));
        const failedJobs = inspectedJobs.filter((job) => failureOutcomes.has(job.status));
        // Missing outcomes can fall back to a generic provider phase such as
        // "completed". This is an observed job, but not proof it did not fail.
        const unclassifiedJobs=inspectedJobs.filter(job=>!failureOutcomes.has(job.status)&&!nonFailureOutcomes.has(job.status)).length;
        unclassifiedJobsObserved+=unclassifiedJobs;
        if(unclassifiedJobs>0)reportDataIncomplete=true;
        const reports: Array<Record<string, unknown>> = [];
        for (const job of failedJobs) {
          if (failedJobAttempts >= 3) { failedJobLimitReached = true; break; }
          failedJobAttempts++;
          let details;
          try {
            details = await adapter.getJob(scope, job.id);
            if (details.workflowId !== workflow.id || details.projectId !== project.id || details.id !== job.id ||
                (details.runId !== undefined && details.runId !== run.id)) {
              if(comparisonProjection)comparisonInventoryConflict=true;
              throw new Error("CI job does not belong to the selected run workflow.");
            }
            // The list selected a failed job. A later explicit nonfailure
            // outcome means its observations changed; do not attach logs or
            // tests to the former failure. Generic phases remain observable
            // but are not enough to certify the later failed outcome.
            if (nonFailureOutcomes.has(details.status)) {
              if(comparisonProjection||relaySample)comparisonInventoryConflict=true;
              throw new Error("CircleCI job outcome changed after list observation.");
            }
            // The detail API supplies a workflow reference, not a run reference.
            // Bind only after the adapter verified the job and the scoped workflow.
            details = { ...details, runId: run.id };
          } catch(error) {
            reportDataIncomplete = true;
            // The list already verified this summary's project/workflow/run relationship.
            // Never return unverified detail fields or request logs after a detail failure.
            reports.push({ job: {id:job.id,projectId:project.id,workflowId:workflow.id,runId:run.id,status:job.status},
              diagnostics_status: "unavailable", job_detail_status: classifyJobDetailFailure(error),
              ...(executionIndexSchema(error)?{job_execution_schema:executionIndexSchema(error)}:{}) });
            continue;
          }
          failedJobsInspected++;
          const jobStatusUnverified = details.status !== "failed" && details.status !== "failure";
          if (jobStatusUnverified) {
            reportDataIncomplete = true;
            if(comparisonProjection||relaySample)comparisonInventoryConflict=true;
          }
          const isSignificantFailedAction = (action: {status?: string; outcome?: string; isInsignificant?: boolean}) =>
            action.isInsignificant !== true &&
            (["failed", "failure"].includes(action.status ?? "") || ["failed", "failure"].includes(action.outcome ?? ""));
          const failedSteps = (details.steps ?? []).flatMap((step) => {
            const actions = step.actions.filter(isSignificantFailedAction);
            return actions.length ? [{ name: step.name, execution: step.execution, actions }] : [];
          });
          // A significant action whose only status is a generic phase may
          // have failed. Keep known failed-action logs without claiming that
          // the observed subset exhausts the possible failed actions.
          const unclassifiedSignificantActions=(details.steps??[]).reduce((n,step)=>n+step.actions.filter(action=>
            action.isInsignificant!==true&&!isSignificantFailedAction(action)&&
            !nonFailureOutcomes.has(action.status??"")&&!nonFailureOutcomes.has(action.outcome??"")
          ).length,0);
          unclassifiedActionsObserved+=unclassifiedSignificantActions;
          const failedStepLogs: Array<Record<string, unknown>> = [];
          // Empty or contradictory parallel execution observations are not
          // exhaustive step evidence, even when another execution has actions.
          // Preserve the known logs without inferring the missing ones.
          let failedStepLogsIncomplete = details.stepsInventoryIncomplete===true||
            unclassifiedSignificantActions>0||!(details.steps ?? []).some((step) => step.actions.length > 0);
          if (failedStepLogsIncomplete) reportDataIncomplete = true;
          for (const step of details.steps ?? []) {
            for (const action of step.actions) {
              if (!isSignificantFailedAction(action)) continue;
              if (logActionsInspected >= 3) {
                logActionLimitReached = true;
                failedStepLogsIncomplete = true;
                break;
              }
              if (typeof action.stepNumber !== "number" || !Number.isInteger(action.stepNumber) || action.stepNumber < 0) {
                reportDataIncomplete = true;
                failedStepLogsIncomplete = true;
                continue;
              }
              logActionsInspected++;
              const output: Record<string, string> = {};
              const streamStatus: Record<"stdout" | "stderr", "available" | "partial" | "unavailable"> = {
                stdout: "unavailable", stderr: "unavailable"
              };
              for (const stream of ["stdout", "stderr"] as const) {
                try {
                  const result = await adapter.getJobLogs(scope, job.id, {
                    step: action.stepNumber, execution: step.execution, stream, maxBytes: 12_000 * 4
                  });
                  const limitedOutput = limitText(redactKnownSecrets(result.text, env), 12_000, result.truncated);
                  output[stream] = limitedOutput.text;
                  streamStatus[stream] = limitedOutput.truncated ? "partial" : "available";
                  if (analysisEnabled) {
                    const marker="\n[TRUNCATED: output budget reached]";
                    const text=limitedOutput.truncated && limitedOutput.text.endsWith(marker)
                      ? limitedOutput.text.slice(0,-marker.length) : limitedOutput.text;
                    analysisExcerpts.push({runId:run.id,jobId:job.id,stepNumber:action.stepNumber,
                      execution:step.execution,stream,text,truncated:limitedOutput.truncated});
                  }
                  if (limitedOutput.truncated) {
                    reportDataIncomplete = true;
                    failedStepLogsIncomplete = true;
                  }
                } catch {
                  output[stream] = "Unable to retrieve this output stream.";
                  reportDataIncomplete = true;
                  failedStepLogsIncomplete = true;
                }
              }
              failedStepLogs.push({ step_num: action.stepNumber, execution: step.execution, action_name: action.name, ...output,
                stdout_status: streamStatus.stdout, stderr_status: streamStatus.stderr });
            }
            if (logActionLimitReached) break;
          }
          let testResults: string | undefined;
          let testResultsContent = "";
          let testResultsError: string | undefined;
          let testResultsState: "available" | "partial" | "unavailable" | "empty" | "none_found" = "unavailable";
          try {
            const report = await adapter.getTestReport(scope, job.id, 200_000);
            testResultsContent = report.content;
            testResults = report.content + (report.truncated ? "\n[TRUNCATED]" : "");
            testResultsState = testResultsStatus({ content: report.content, truncated: report.truncated });
            if (report.truncated) { reportDataIncomplete = true; }
          } catch {
            testResultsError = "Unable to retrieve structured test results.";
            testResultsState = testResultsStatus({ error: testResultsError });
            reportDataIncomplete = true;
          }
          let reportArtifacts: Array<{ path?: string; size?: number; execution?: number; content?: string; error?: string }> = [];
          let artifactCollectionIncomplete = false;
          if(!comparisonProjection)try {
            const collected = await collectJobReportArtifacts(adapter, scope, job.id);
            reportArtifacts = collected.artifacts;
            artifactCollectionIncomplete = collected.incomplete;
            if (collected.incomplete) { reportDataIncomplete = true; }
            if (collected.limitReached) reportArtifactLimitReached = true;
          } catch {
            reportArtifacts.push({ error: "Unable to list job artifacts." });
            artifactCollectionIncomplete = true;
            reportDataIncomplete = true;
          }
          const artifactsState = reportArtifactsStatus({ artifacts: reportArtifacts, incomplete: artifactCollectionIncomplete });
          const testSummary = normalizeJobTestResults({
            jsonl: testResultsContent,
            jsonlTruncated: testResultsState === "partial",
            jsonlUnavailable: testResultsError !== undefined,
            junitIncomplete: artifactCollectionIncomplete,
            junitArtifacts: reportArtifacts
          });
          if (testSummary.incomplete) reportDataIncomplete = true;
          if(comparisonProjection&&!jobStatusUnverified){
            const metric=comparisonJobs.find(m=>m.workflow_id===workflow.id&&m.job_id===job.id);
            if(metric)metric.tests=observedTestCounts(normalizeJobTestResults({jsonl:testResultsContent,
              jsonlTruncated:testResultsState==="partial",jsonlUnavailable:testResultsError!==undefined}));
          }
          reports.push({
            job: details,
            job_detail_status: "available",
            ...(jobStatusUnverified?{job_status_relation:"unverified"}:{}),
            failed_steps: failedSteps,
            unclassified_significant_actions_observed:unclassifiedSignificantActions,
            failed_step_logs: failedStepLogs,
            failed_step_logs_status: failedStepLogsStatus({
              failedActionsCount: failedSteps.reduce((count, step) => count + step.actions.length, 0),
              logsCount: failedStepLogs.length,
              successfulLogsCount: failedStepLogs.filter((entry) =>
                entry.stdout_status === "available" || entry.stdout_status === "partial" ||
                entry.stderr_status === "available" || entry.stderr_status === "partial"
              ).length,
              incomplete: failedStepLogsIncomplete
            }),
            test_results: testResults,
            test_results_error: testResultsError,
            test_results_status: testResultsState,
            test_summary: testSummary,
            report_artifacts: reportArtifacts,
            report_artifacts_status: artifactsState
          });
        }
        workflowReports.push({
          workflow,
          jobs_total: recovered?null:jobs.length,
          jobs_inspected: inspectedJobs.length,
          jobs_truncated: recovered?null:jobsTruncated,
          ...(recovered?{jobs_status:"partial",jobs_observed:recovered.jobs_observed}:{}),
          failed_jobs_total: recovered||jobsTruncated||unclassifiedJobs>0 ? null : failedJobs.length,
          failed_jobs_observed: failedJobs.length,
          unclassified_jobs_observed: unclassifiedJobs,
          failed_jobs: reports
        });
      }
      if(comparisonProjection||relaySample){
        // Reuse already collected failed-job JSONL; sample at most three other jobs
        // per run, after diagnostics. Each phase has its own cap inside the
        // shared aggregate budget; no retries or artifact expansion.
        const seenSampleJobs=new Set<string>();
        const duplicateJobIds=new Set(comparisonJobs.map(m=>m.job_id)).size!==comparisonJobs.length;
        if(duplicateJobIds)comparisonInventoryConflict=true;
        for(const metric of comparisonJobs){
          if(duplicateJobIds||seenSampleJobs.has(metric.job_id))continue;
          seenSampleJobs.add(metric.job_id);
          const state=budget.snapshot();
          if(comparisonTestReads>=3||state.limit_reached||state.requests_used>=state.max_requests-3)break;
          if(metric.tests||!["success","succeeded","passed"].includes(metric.status))continue;
          comparisonTestReads++;
          try{
            // The test endpoint verifies project ownership but does not bind the
            // job to the selected workflow. Recheck the detail before sampling.
            // A contradictory identity cannot establish a comparable inventory.
            const detail=await adapter.getJob(scope,metric.job_id);
            if(detail.id!==metric.job_id||detail.projectId!==project.id||
              detail.workflowId!==metric.workflow_id||(detail.runId!==undefined&&detail.runId!==run.id)||
              !["success","succeeded","passed"].includes(detail.status)){
              // The selected list row was successful, but a later unknown or
              // changed outcome cannot establish a successful test sample.
              comparisonInventoryConflict=true;
              continue;
            }
            const report=await adapter.getTestReport(scope,metric.job_id,200_000);
            if(report.format==="jsonl")metric.tests=observedTestCounts(normalizeJobTestResults({jsonl:report.content,jsonlTruncated:report.truncated}));
          }catch(error){if(error instanceof CircleCiRateLimitError)return rateLimitResponse(error);}
        }
      }
      // A partial collection cannot establish presence, absence or uniqueness of provenance.
      const provenance = comparisonProjection?{status:"unavailable",reason:"comparison_projection_excludes_provenance"}:observed!==undefined
        ? {status:"unavailable",reason:"workflow_collection_incomplete"}
        : await inspectCiBridgeProvenance(adapter, scope, run, workflows);
      const networkBudget = budget.snapshot();
      // Optional diagnostic reads can degrade to partial results, but a provider throttle
      // must remain visible to the caller even when a nested collector handled the error.
      if(networkBudget.upstream_rate_limited)return rateLimitResponse(new CircleCiRateLimitError(networkBudget.retry_after_seconds));
      const payload = {
        project: { id: project.id, name: project.name, provider: adapter.provider },
        run,
        provenance,
        connection: { id: connection.id, provider: "circleci" },
        network_budget: networkBudget,
        data_trust: "untrusted_ci_output",
        ...(relaySample?{successful_test_observations:{
          source:"circleci_jsonl_only",count_scope:"observed_records",coverage:"sampled_jobs_only",
          reads_attempted:comparisonTestReads,
          records:comparisonInventoryConflict?[]:comparisonJobs.filter(m=>m.tests!==null&&["success","succeeded","passed"].includes(m.status)).map(m=>({workflow_id:m.workflow_id,job_id:m.job_id,counts:m.tests})),
          inventory_incomplete:comparisonInventoryConflict||unclassifiedJobsObserved>0||observed!==undefined||workflows.length>5||workflowsInspected!==workflows.length||jobLimitReached
        }}:{}),
        ...(internalTarget ? {diagnostics_scope:"targeted_workflow",targeted_workflow_id:internalTarget.workflowId,
          ...(internalTarget.diagnosticProtocol?{diagnostic_protocol:internalTarget.diagnosticProtocol}:{}),
          ...(internalTarget.singleExecutionJobId?{single_execution_job_id:internalTarget.singleExecutionJobId}:{})} : {}),
        ...(interactive?{diagnostics_mode:"observed",read_only:true}:{}),
        ...(observed!==undefined?{workflows_status:observed.length?"partial":"unavailable",
          workflows_error:{code:"diagnostics_legacy_workflows_pagination",reason:"missing_cursor"}}:{}),
        workflows: workflowReports,
        diagnostics_summary: {...buildDiagnosticsSummary({
          workflowsTotal: workflows.length,
          workflowsInspected,
          failedJobsInspected,
          failedJobLimitReached,
          jobsTruncated: jobLimitReached,
          reportDataIncomplete: reportDataIncomplete || networkBudget.limit_reached,
          reportArtifactLimitReached,
          logActionsInspected,
          logActionLimitReached
        }),unclassified_jobs_observed:unclassifiedJobsObserved,unclassified_significant_actions_observed:unclassifiedActionsObserved,...(observed!==undefined?{workflows_total:null,workflows_observed:observed.length,workflows_truncated:null,jobs_truncated:null,incomplete:true}: {})},
        limits: { max_workflows: 5, max_jobs_per_workflow: 40, max_failed_jobs_per_run: 3, max_failed_actions_with_logs_per_run: 3, max_report_artifacts_per_job: MAX_REPORT_ARTIFACTS_PER_JOB, max_report_bytes_per_job: MAX_REPORT_BYTES_PER_JOB }
      };
      if (!analysisEnabled) return boundedJson(redactedBoundedJson(payload, env, 120_000), 120_000);
      const enriched = {...payload, intelligent_diagnostics: {
        status: "available",
        ...analyzeDiagnosticExcerpts(analysisExcerpts,payload.diagnostics_summary.incomplete ||
          ((comparisonProjection||compactReport)&&run.providerPhase!=="ended") ||
          (failedJobsInspected>0 && analysisExcerpts.length===0)),
        scope: "observed_failed_step_log_excerpts_only"
      }};
      if(compactReport){
        // No raw provider text, workflow names, artifact paths or logs in this envelope.
        const projection={service:"znect-ci-bridge",diagnostic_report_version:1,report_format:"compact-v1",
          data_trust:"untrusted_ci_output",read_only:true,project:{id:project.id,provider:adapter.provider},
          connection:{id:connection.id,provider:adapter.provider},
          run:{id:run.id,projectId:run.projectId,status:run.status},
          diagnostics_summary:payload.diagnostics_summary,network_budget:networkBudget,limits:payload.limits,
          intelligent_diagnostics:{status:"available",scope:enriched.intelligent_diagnostics.scope,
            ...compactDiagnosticAnalysis(enriched.intelligent_diagnostics)},
          completeness:{raw_details_omitted:true,full_report_requires_new_read:true,
            immutable_log_snapshot:false,checkpoint_supported:true,
            incomplete:enriched.intelligent_diagnostics.coverage.incomplete}};
        // Validate the entire fresh report before hashing or omitting any section.
        if(JSON.stringify(redactJsonData(projection,env))!==JSON.stringify(projection))
          return json({error:"Compact diagnostic projection failed privacy validation."},422);
        const {diagnostics_summary,intelligent_diagnostics,...envelope}=projection;
        const delivered={...envelope,...compactDiagnosticDelivery(checkpointScope,diagnostics_summary,intelligent_diagnostics,previousCheckpoint)};
        const original=JSON.stringify(delivered);
        const serialized=JSON.stringify(redactJsonData(delivered,env));
        if(serialized!==original)return json({error:"Compact diagnostic projection failed privacy validation."},422);
        if(new TextEncoder().encode(serialized).length>60000)
          return json({error:"Compact diagnostic report exceeds its 60000 byte limit."},413);
        return boundedJson(serialized,60000);
      }
      if(comparisonProjection){
        const metrics:ComparisonMetrics={jobs:comparisonJobs,workflow_names_unique:comparisonUniqueNames,
          inventory_incomplete:comparisonInventoryConflict||unclassifiedJobsObserved>0||observed!==undefined||workflows.length>5||workflowsInspected!==workflows.length||jobLimitReached,
          test_source:"circleci_jsonl_only"};
        // Internal projection avoids transporting raw logs or truncating evidence
        // solely because the original full diagnostic report is large.
        const projection={project:payload.project,connection:payload.connection,
          run:{id:run.id,projectId:run.projectId,status:run.status,branch:run.branch,createdAt:run.createdAt},
          intelligent_diagnostics:enriched.intelligent_diagnostics,comparison_metrics:metrics,phase_budget:networkBudget};
        const serialized=JSON.stringify(redactJsonData(projection,env));
        if(serialized.length<=120_000)return boundedJson(serialized,120_000);
        return boundedJson(redactedBoundedJson({...projection,comparison_metrics:undefined,intelligent_diagnostics:{status:"unavailable",reason:"response_size_limit"}},env,120_000),120_000);
      }
      // Do not silently shorten evidence identifiers or point at lines removed by the response budget.
      const serialized=JSON.stringify(redactJsonData(enriched,env),null,2);
      if(serialized.length<=120_000)return boundedJson(serialized,120_000);
      return boundedJson(redactedBoundedJson({...payload,intelligent_diagnostics:{
        analysis_version:1,status:"unavailable",reason:"response_size_limit"
      }},env,120_000),120_000);
    }
    if (segments.length === 5 && segments[1] === "api" && segments[2] === "v1" && segments[3] === "runs") {
      const runId = segments[4];
      if (!isCircleCiUuid(runId)) return json({ error: "A valid CI run UUID is required." }, 400);
      const projectId = url.searchParams.get("project_id");
      if (!projectId) return json({ error: "project_id query parameter is required." }, 400);
      const { project, connection, scope, adapter, budget } = scopedRelayAdapter(relayContext,request,env,projectId,url.searchParams.get("connection_id")??undefined,sharedBudget)??getCircleCiAdapter(env, projectId, url.searchParams.get("connection_id") ?? undefined,undefined,undefined,false,sharedBudget);
      const run = await adapter.getRun(scope, runId);
      // The verified run is still useful when neither provider pagination envelope
      // establishes a complete workflow list. Only independently reverified
      // observed workflows may be shown; strict /diagnostics and relay remain unchanged.
      let workflows: Awaited<ReturnType<typeof adapter.listWorkflows>>;
      try { workflows = await adapter.listWorkflows(scope, run.id); }
      catch (error) {
        if (!(error instanceof LegacyWorkflowPaginationError)) throw error;
        const pipelineErrors = run.providerPhase==="ended"&&run.status==="not_run"
          ? await observeLegacyPipelineErrors(env.CIRCLECI_TOKEN,run.id,connection.projectSlug!,budget)
          : undefined;
        // Missing pagination is not a complete list. Independently inspect up to
        // ten observed candidates, sharing this request's original budget.
        const observed:Awaited<ReturnType<typeof adapter.inspectObservedWorkflow>>[]=[];
        if(error.reason==="missing_cursor"){
          for(const id of error.observedIds.slice(0,10)){
            if(budget.snapshot().limit_reached)break;
            try{observed.push(await adapter.inspectObservedWorkflow(scope,run.id,id));}
            catch(failure){
              if(failure instanceof CircleCiRateLimitError)throw failure;
              // Invalid/missing ownership: never return this candidate.
            }
          }
        }
        const networkBudget=budget.snapshot();
        if(networkBudget.upstream_rate_limited)return rateLimitResponse(new CircleCiRateLimitError(networkBudget.retry_after_seconds));
        return boundedJson(redactedBoundedJson({
          project: { id: project.id, name: project.name, provider: adapter.provider },
          run, connection: { id: connection.id, provider: "circleci" },
          workflows: observed, workflows_status: observed.length?"partial":"unavailable",
          workflows_error: { code: "diagnostics_legacy_workflows_pagination", reason: error.reason },
          ...(pipelineErrors?{pipeline_errors:pipelineErrors}:{}),
          network_budget: networkBudget,
          diagnostics_summary: { workflows_total: null, workflows_observed: observed.length, workflows_inspected: observed.filter(item=>item.jobs_status==="partial").length,
            workflows_truncated: null, jobs_truncated: null, jobs_unavailable: !observed.length||observed.some(item=>item.jobs_status==="unavailable"), incomplete: true },
          limits: { max_workflows: 10, max_jobs_per_workflow: 40 }
        }, env, 120_000), 120_000);
      }
      const inspected = workflows.slice(0, 10);
      const workflowReports = await Promise.all(inspected.map(async (workflow) => {
        try {
          const jobs = await adapter.listJobs(scope, run.id, workflow.id);
          return { workflow, jobs: jobs.slice(0, 40), jobs_total: jobs.length,
            jobs_truncated: jobs.length > 40, jobs_status: "available" };
        } catch {
          return { workflow, jobs: [], jobs_total: null, jobs_truncated: null, jobs_status: "unavailable" };
        }
      }));
      const jobsTruncated = workflowReports.some((report) => report.jobs_truncated === true);
      const jobsUnavailable = workflowReports.some((report) => report.jobs_status === "unavailable");
      const networkBudget = budget.snapshot();
      if(networkBudget.upstream_rate_limited)return rateLimitResponse(new CircleCiRateLimitError(networkBudget.retry_after_seconds));
      return boundedJson(redactedBoundedJson({
        project: { id: project.id, name: project.name, provider: adapter.provider },
        run,
        connection: { id: connection.id, provider: "circleci" },
        workflows: workflowReports,
        network_budget: networkBudget,
        diagnostics_summary: {
          workflows_total: workflows.length,
          workflows_inspected: workflowReports.filter(report => report.jobs_status === "available").length,
          workflows_truncated: workflows.length > inspected.length,
          jobs_truncated: jobsTruncated,
          jobs_unavailable: jobsUnavailable,
          incomplete: workflows.length > inspected.length || jobsTruncated || jobsUnavailable || networkBudget.limit_reached
        },
        limits: { max_workflows: 10, max_jobs_per_workflow: 40 }
      }, env, 120_000), 120_000);
    }
    return json({ error: "API route not found." }, 404);
  } catch (error) {
    if (error instanceof ReadScopeError) return json({error:error.code},error.status);
    if (error instanceof CircleCiRateLimitError) return rateLimitResponse(error);
    const message = error instanceof Error ? error.message : "CI provider request failed.";
    // Only the typed provider error establishes upstream HTTP provenance.
    const outage = providerOutage(error);
    const response = json({ error: outage ? "CircleCI API is temporarily unavailable." : limitText(redactKnownSecrets(message, env), 500).text,
      ...outage,
      ...(diagnosticStage ? {code: (relaySuccessfulTests&&!comparisonProjection&&!internalTarget?configuredRelayPaginationCode(error):undefined)??classifyDiagnosticFailure(diagnosticStage,message)} : {}),
      ...(jobOperation?{code:classifyJobDetailFailure(error),...(executionIndexSchema(error)?{job_execution_schema:executionIndexSchema(error)}:{})}:{}) }, 502);
    // Fixed internal service marker, never copied from a provider response.
    if(outage)response.headers.set("x-znect-upstream-http",String(outage.upstream_http));
    return response;
  }
}
