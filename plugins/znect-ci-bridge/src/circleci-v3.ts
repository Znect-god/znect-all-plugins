import { CircleCiRateLimitError, STREAM_LOG_MAX_BYTES, type NetworkBudget } from "./network-budget";
import {createHash} from "node:crypto";
import { isCircleCiProjectSlug, sameCircleCiProjectSlug } from "./registry";
import { allowedArtifactUrl, discardResponseBody, fetchAllowedArtifact, fetchWithSafeErrors, readBoundedJson, readBoundedText, readBoundedTextWithCount, StructuredEvidenceReadError, consumeBoundedBytes, retryAfterSeconds, boundedArtifactStream, validBinaryArtifactPath, ARTIFACT_TRANSFER_MAX_BYTES, ARTIFACT_TRANSFER_MAX_MS, ArtifactResumeError, type ArtifactResume } from "./security";

const CIRCLECI_V3_API = "https://circleci.com/api/v3";
const FETCH_TIMEOUT_MS = 15_000;
const MAX_JSON_BYTES = 1_000_000;
const MAX_TEXT_BYTES = 1_000_000;
const MAX_ARTIFACTS = 100;
export const MAX_ARTIFACT_INVENTORY=1000;
const MAX_ARTIFACT_PAGES=8;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface V3Resource<T = Record<string, unknown>> {
  id: string;
  attributes?: T;
  references?: Record<string, unknown>;
}

export interface V3Collection<T = Record<string, unknown>> {
  data: Array<V3Resource<T>>;
  page?: { next?: string | null; prev?: string | null };
}

export interface V3SingleResource<T = Record<string, unknown>> {
  data: V3Resource<T>;
}

export function isCircleCiUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

function assertUuid(value: string, label: string): void {
  if (!isCircleCiUuid(value)) throw new Error(`Invalid CircleCI ${label}.`);
}

/** Reject duplicate resource identities across pages instead of returning ambiguous collections. */
function assertUniqueResourceIds(
  resources: V3Resource[],
  label: string,
  seenIds: Set<string>
): void {
  for (const resource of resources) {
    if (seenIds.has(resource.id)) {
      throw new Error(`CircleCI API v3 repeated a ${label} ID in a paginated collection.`);
    }
    seenIds.add(resource.id);
  }
}

function validateApiPath(path: string): URL {
  const rawPath = path.split("?", 1)[0];
  if (
    !rawPath.startsWith("/api/v3/") ||
    rawPath.startsWith("//") ||
    rawPath.includes("//") ||
    rawPath.includes("\\") ||
    /%2f|%5c/i.test(rawPath) ||
    rawPath.split("/").some((part) => part === "." || part === "..")
  ) {
    throw new Error("Invalid internal CircleCI API v3 path.");
  }
  const url = new URL(path, CIRCLECI_V3_API);
  if (
    url.origin !== "https://circleci.com" ||
    !url.pathname.startsWith("/api/v3/") ||
    url.username !== "" ||
    url.password !== ""
  ) {
    throw new Error("Invalid internal CircleCI API v3 path.");
  }
  return url;
}

export class CircleCiV3HttpError extends Error {
 constructor(readonly status:number,message:string){super(message);this.name="CircleCiV3HttpError";}
}

/** Fixed-origin, GET-only CircleCI API v3 request with bounded JSON parsing. */
export async function circleV3Get<T>(token: string, path: string, budget?: NetworkBudget): Promise<T> {
  const url = validateApiPath(path);
  const response = await fetchWithSafeErrors(url.toString(), {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json"
    },
    redirect: "manual",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  }, "CircleCI API", budget);

  if (!response.ok) {
    // Stop issuing further requests in this operation after a 429. No blind retries.
    if (response.status === 429) {
      const error = new CircleCiRateLimitError(retryAfterSeconds(response.headers.get("retry-after")));
      budget?.markRateLimit(error);
      await discardResponseBody(response);
      throw error;
    }
    await discardResponseBody(response);
    const safeMessage = response.status === 401
      ? "CircleCI API v3 authentication failed (HTTP 401). Check whether CIRCLECI_TOKEN is a valid, unexpired Personal API Token."
      : response.status === 403
        ? "CircleCI API v3 authorization failed (HTTP 403). The authenticated account or token does not have access to this project."
        : response.status === 404
        ? "The requested CircleCI API v3 resource was not found or is not accessible."
        : `CircleCI API v3 returned HTTP ${response.status}.`;
    throw new CircleCiV3HttpError(response.status,safeMessage);
  }

  return readBoundedJson<T>(response, MAX_JSON_BYTES, budget);
}

/** Fixed-origin, GET-only text endpoint for job stdout/stderr. */
async function openCircleCiTextResponse(token:string,path:string,signal:AbortSignal,budget?:NetworkBudget):Promise<Response> {
  const url = validateApiPath(path);
  const response = await fetchWithSafeErrors(url.toString(), {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "text/plain"
    },
    redirect: "manual",
    signal
  }, "CircleCI API", budget);

  if (response.status === 204) return response;
  if (!response.ok) {
    // Stop issuing further requests in this operation after a 429. No blind retries.
    if (response.status === 429) {
      const error = new CircleCiRateLimitError(retryAfterSeconds(response.headers.get("retry-after")));
      budget?.markRateLimit(error);
      await discardResponseBody(response);
      throw error;
    }
    await discardResponseBody(response);
    const safeMessage = response.status === 401
      ? "CircleCI API v3 authentication failed (HTTP 401). Check whether CIRCLECI_TOKEN is a valid, unexpired Personal API Token."
      : response.status === 403
        ? "CircleCI API v3 authorization failed (HTTP 403). The authenticated account or token does not have access to this project."
        : response.status === 404
        ? "The requested CircleCI job output was not found or is not accessible."
        : `CircleCI API v3 returned HTTP ${response.status}.`;
    throw new CircleCiV3HttpError(response.status,safeMessage);
  }

  return response;
}
export async function circleV3GetText(
  token:string,path:string,maxBytes=MAX_TEXT_BYTES,budget?:NetworkBudget,requireValidUtf8=false
):Promise<{text:string;truncated:boolean}> {
  if(!Number.isSafeInteger(maxBytes)||maxBytes<0)throw Error("maxBytes must be a non-negative safe integer.");
  const response=await openCircleCiTextResponse(token,path,AbortSignal.timeout(FETCH_TIMEOUT_MS),budget);
  if(response.status===204)return {text:"",truncated:false};
  return readBoundedText(response, maxBytes, budget, requireValidUtf8);
}

/** A v2 project record has the canonical slug and VCS metadata absent from
 * some v3 catalog responses. The lookup is fixed-origin, GET-only, bounded,
 * and never accepts a different repository identity. */
const sameProjectSlug=sameCircleCiProjectSlug;
export async function getCircleCiV2Project(token:string,projectSlug:string,budget?:NetworkBudget):Promise<V3Resource<Record<string,unknown>>>{
 if(!isCircleCiProjectSlug(projectSlug))throw Error("Invalid CircleCI GitHub project slug.");
 const response=await fetchWithSafeErrors("https://circleci.com/api/v2/project/"+projectSlug.split("/").map(encodeURIComponent).join("/"),{
  method:"GET",headers:{"Circle-Token":token,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(FETCH_TIMEOUT_MS)
 },"CircleCI API",budget);
 if(!response.ok){
  const status=response.status,retry=retryAfterSeconds(response.headers.get("retry-after"));
  await discardResponseBody(response);
  if(status===429){const error=new CircleCiRateLimitError(retry);budget?.markRateLimit(error);throw error;}
  throw new CircleCiV3HttpError(status,"CircleCI API v2 project lookup failed.");
 }
 const row=await readBoundedJson<Record<string,unknown>>(response,MAX_JSON_BYTES,budget);
 if(!row||typeof row!=="object"||Array.isArray(row)||typeof row.id!=="string"||!isCircleCiUuid(row.id)||typeof row.slug!=="string"||!isCircleCiProjectSlug(row.slug))throw Error("Invalid CircleCI API v2 project identity.");
 // GitHub is case-insensitive and gh/github are documented aliases. Never
 // normalize opaque CircleCI identifiers, which are case-sensitive.
 if(!sameProjectSlug(projectSlug,row.slug))throw Error("CircleCI project identity did not match the configured slug.");
 return {id:row.id,attributes:{slug:row.slug,name:row.name,organization_id:row.organization_id,vcs_info:row.vcs_info}};
}

export async function resolveCircleCiProject(
  token: string,
  projectSlug: string,
  budget?: NetworkBudget
): Promise<V3Resource<Record<string, unknown>>> {
  if (!isCircleCiProjectSlug(projectSlug)) {
    throw new Error("Invalid CircleCI GitHub project slug.");
  }
  const query = new URLSearchParams({ "filter[slug]": projectSlug });
  const result = await circleV3Get<V3Collection<Record<string, unknown>>>(
    token,
    `/api/v3/projects?${query.toString()}`, budget
  );
  if (Array.isArray(result.data) && result.data.length === 0) {
    // Older GitHub integrations can be absent from the v3 slug index even
    // though their project UUID is visible through v3 org-scoped listing.
    return getCircleCiV2Project(token,projectSlug,budget);
  }
  if (!Array.isArray(result.data) || result.data.length !== 1) {
    throw new Error("CircleCI project slug did not resolve to exactly one project.");
  }
  const project = result.data[0];
  assertUuid(project.id, "project ID");
  const slug = project.attributes?.slug;
  // The API resolves the project by the exact filter[slug] query. Some
  // valid project responses omit attributes.slug, so only compare it when
  // CircleCI actually supplies the field.
  if (typeof slug === "string" && !sameProjectSlug(slug, projectSlug)) {
    throw new Error(`CircleCI project identity did not match the configured slug (received: ${slug}).`);
  }
  return project;
}

/**
 * Verify run ownership using only the documented project-scoped runs collection.
 * The scan is bounded to 20 pages (400 runs); older runs fail closed rather than
 * being fetched by an unscoped UUID alone.
 */
export async function getCircleCiRunForProject(
  token: string,
  runId: string,
  projectId: string,
  budget?: NetworkBudget
): Promise<V3Resource> {
  assertUuid(projectId, "project ID");
  assertUuid(runId, "run ID");
  let cursor: string | null = null;
  const seenCursors = new Set<string>();
  const seenRunIds = new Set<string>();
  const maxPages = 20;

  for (let pageIndex = 0; pageIndex < maxPages; pageIndex++) {
    const query = new URLSearchParams({
      "filter[project_id]": projectId,
      "page[limit]": "20"
    });
    if (cursor) query.set("page[cursor]", cursor);
    const page = await circleV3Get<V3Collection>(
      token,
      "/api/v3/runs?" + query.toString(), budget
    );
    if (!Array.isArray(page.data)) {
      throw new Error("CircleCI API v3 returned an invalid project-scoped runs collection.");
    }
    for (const run of page.data) {
      assertUuid(run.id, "run ID");
      assertCircleCiRunOwnership(run, projectId);
    }
    assertUniqueResourceIds(page.data, "run", seenRunIds);
    if (page.data.some((run) => run.id === runId)) {
      const detail = await getCircleCiRun(token, runId, budget);
      assertCircleCiRunOwnership(detail, projectId);
      return detail;
    }
    const next = readNextCursor(page, "project-scoped runs");
    if (next === null) {
      throw new Error("CircleCI run does not belong to the selected project.");
    }
    if (seenCursors.has(next)) {
      throw new Error("CircleCI API v3 repeated a pagination cursor during run ownership verification.");
    }
    seenCursors.add(next);
    cursor = next;
  }
  throw new Error("CircleCI run ownership could not be verified within the 400-run safety window.");
}
/** Verify a run's explicit project relationship, not just the collection filter. */
export function assertCircleCiRunOwnership(run: V3Resource, projectId: string): void {
  assertUuid(projectId, "project ID");
  const references = run.references as Record<string, unknown> | undefined;
  const projectReference = references?.project as Record<string, unknown> | undefined;
  if (projectReference?.id !== projectId) {
    throw new Error("CircleCI run does not belong to the selected project.");
  }
}

/** Verify a workflow's explicit run relationship; API filters alone are not an ownership proof. */
export function assertCircleCiWorkflowOwnership(workflow: V3Resource, runId: string): void {
  assertUuid(runId, "run ID");
  const references = workflow.references as Record<string, unknown> | undefined;
  const runReference = references?.run as Record<string, unknown> | undefined;
  if (runReference?.id !== runId) {
    throw new Error("CircleCI workflow does not belong to the selected run.");
  }
}

/** Verify the project and workflow references before any job data is returned. */
export function assertCircleCiJobOwnership(
  job: V3Resource,
  projectId: string,
  workflowId?: string
): void {
  assertUuid(projectId, "project ID");
  const references = job.references as Record<string, unknown> | undefined;
  const projectReference = references?.project as Record<string, unknown> | undefined;
  const actualWorkflow = references?.workflow as Record<string, unknown> | undefined;
  if (projectReference?.id !== projectId) {
    throw new Error("CircleCI job does not belong to the selected project.");
  }
  if (typeof actualWorkflow?.id !== "string" || !isCircleCiUuid(actualWorkflow.id)) {
    throw new Error("CircleCI job does not include a valid workflow ownership reference.");
  }
  if (workflowId && actualWorkflow.id !== workflowId) {
    throw new Error("CircleCI job does not belong to the selected run workflow.");
  }
}

export async function getCircleCiRun(
  token: string,
  runId: string,
  budget?: NetworkBudget
): Promise<V3Resource> {
  assertUuid(runId, "run ID");
  const result = await circleV3Get<V3SingleResource>(token, `/api/v3/runs/${runId}`, budget);
  if (!result || !result.data || result.data.id !== runId) {
    throw new Error("CircleCI API v3 returned an invalid or mismatched run resource.");
  }
  return result.data;
}

/** A bounded recent-run fallback, only after an authenticated slug has
 * resolved to the selected UUID. V2 pipeline candidates are independently
 * checked against v3 run ownership before returning any run. */
async function listLegacyRunWindow(token:string,projectId:string,projectSlug:string,limit:number,observed:V3Resource[],budget?:NetworkBudget):Promise<V3Resource[]>{
 if(!isCircleCiProjectSlug(projectSlug))throw Error("Invalid CircleCI GitHub project slug.");
 const known=new Map(observed.map(r=>[r.id,r])),seen=new Set<string>(),cursors=new Set<string>(),runs:V3Resource[]=[];
 let cursor:string|undefined;
 for(let page=0;page<3;page++){
  const url=new URL("https://circleci.com/api/v2/project/"+projectSlug.split("/").map(encodeURIComponent).join("/")+"/pipeline");
  if(cursor)url.searchParams.set("page-token",cursor);
  const response=await fetchWithSafeErrors(url.toString(),{method:"GET",headers:{"Circle-Token":token,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(FETCH_TIMEOUT_MS)},"CircleCI API",budget);
  if(!response.ok){
   const status=response.status,retry=retryAfterSeconds(response.headers.get("retry-after"));await discardResponseBody(response);
   if(status===429){const error=new CircleCiRateLimitError(retry);budget?.markRateLimit(error);throw error;}
   throw new CircleCiV3HttpError(status,"CircleCI API v2 pipeline list failed.");
  }
  const data=await readBoundedJson<{items?:unknown;next_page_token?:unknown}>(response,MAX_JSON_BYTES,budget);
  if(!data||!Array.isArray(data.items)||data.items.length>100)throw Error("Invalid CircleCI legacy run collection.");
  for(const item of data.items){
   if(!item||typeof item!=="object"||typeof item.id!=="string"||!isCircleCiUuid(item.id)||typeof item.project_slug!=="string"||!sameProjectSlug(projectSlug,item.project_slug)||seen.has(item.id))throw Error("Invalid CircleCI legacy run identity.");
   seen.add(item.id);
  }
  for(const item of data.items){
   if(runs.length>=limit)break;
   const run=known.get(item.id)??await getCircleCiRun(token,item.id,budget);
   assertCircleCiRunOwnership(run,projectId);runs.push(run);
  }
  if(runs.length>=limit)return runs;
  if(data.next_page_token===null)return runs;
  if(typeof data.next_page_token!=="string"||!data.next_page_token||data.next_page_token.length>4096||cursors.has(data.next_page_token))throw Error("CircleCI legacy runs pagination could not be verified.");
  cursor=data.next_page_token;cursors.add(cursor);
 }
 throw Error("CircleCI legacy runs exceeded the bounded verification window.");
}
export async function listCircleCiRuns(
  token: string,
  projectId: string,
  limit: number,
  budget?: NetworkBudget,
  projectSlug?:string
): Promise<V3Resource[]> {
  assertUuid(projectId, "project ID");
  if (!Number.isInteger(limit) || limit < 1 || limit > 30) {
    throw new Error("Run limit must be an integer between 1 and 30.");
  }

  const runs: V3Resource[] = [];
  let cursor: string | null = null;
  const seenCursors = new Set<string>();
  const seenRunIds = new Set<string>();

  // v3 caps a run page at 20. A maximum of two pages is enough for this tool's
  // 30-item contract; cursor values remain opaque and are never interpreted.
  for (let pageIndex = 0; pageIndex < 2 && runs.length < limit; pageIndex++) {
    const query = new URLSearchParams({
      "filter[project_id]": projectId,
      "page[limit]": String(Math.min(20, limit - runs.length))
    });
    if (cursor) query.set("page[cursor]", cursor);
    const page = await circleV3Get<V3Collection>(
      token,
      `/api/v3/runs?${query.toString()}`, budget
    );
    if (!Array.isArray(page.data)) throw new Error("CircleCI API v3 returned an invalid runs collection.");
    const missingCursor=!page.page||typeof page.page!=="object"||!Object.prototype.hasOwnProperty.call(page.page,"next");
    // Invalid explicit cursors and repeated cursors remain hard failures.
    const next=missingCursor?null:readNextCursor(page,"runs");
    if (next !== null && seenCursors.has(next)) {
      throw new Error("CircleCI API v3 repeated a pagination cursor.");
    }
    const requestedPageSize = Math.min(20, limit - runs.length);
    if (page.data.length > requestedPageSize) {
      throw new Error("CircleCI API v3 returned more runs than the requested page limit.");
    }
    for (const run of page.data) {
      assertUuid(run.id, "run ID");
      assertCircleCiRunOwnership(run, projectId);
    }
    assertUniqueResourceIds(page.data, "run", seenRunIds);
    runs.push(...page.data);
    if(missingCursor){
      // A full bounded window needs no further cursor. Do not equate an
      // underfilled or empty page with a complete collection.
      if(runs.length>=limit)return runs.slice(0,limit);
      if(projectSlug)return listLegacyRunWindow(token,projectId,projectSlug,limit,runs,budget);
      throw new Error("CircleCI API v3 returned invalid runs pagination metadata.");
    }
    if (next === null) break;
    seenCursors.add(next);
    cursor = next;
    if (pageIndex === 1 && runs.length < limit) {
      throw new Error("CircleCI API v3 runs collection exceeded the two-page safety window before the requested limit was reached.");
    }
  }
  return runs.slice(0, limit);
}

function readNextCursor(page: {page?:{next?:string|null;prev?:string|null}}, label: string): string | null {
  if (!page.page || typeof page.page !== "object" || !Object.prototype.hasOwnProperty.call(page.page, "next")) {
    throw new Error(`CircleCI API v3 returned invalid ${label} pagination metadata.`);
  }
  const next = page.page.next;
  if (next === null) return null;
  if (typeof next !== "string" || next.length === 0) {
    throw new Error(`CircleCI API v3 returned an invalid ${label} pagination cursor.`);
  }
  return next;
}

const COLLECTION_PAGE_SIZE = 20;
const MAX_COLLECTION_PAGES = 10;

// Candidates are UUIDs only. They are not evidence of ownership or completeness.
class WorkflowCursorMissing extends Error {
  constructor(readonly observedIds:readonly string[]) {super("CircleCI API v3 returned invalid workflow pagination metadata.");}
}

/** Fetch a bounded collection completely, following only opaque API cursors. */
async function listCircleCiCollection(
  pathForCursor: (cursor: string | null) => string,
  resourceLabel: "workflow",
  token: string,
  maxPages = MAX_COLLECTION_PAGES,
  budget?: NetworkBudget
): Promise<V3Resource[]> {
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > MAX_COLLECTION_PAGES) {
    throw new Error(`Collection page limit must be between 1 and ${MAX_COLLECTION_PAGES}.`);
  }
  const resources: V3Resource[] = [];
  const seenCursors = new Set<string>();
  const seenWorkflowIds = new Set<string>();
  let cursor: string | null = null;

  for (let pageIndex = 0; pageIndex < maxPages; pageIndex++) {
    const page: V3Collection = await circleV3Get<V3Collection>(
      token,
      pathForCursor(cursor), budget
    );
    if (!Array.isArray(page.data)) {
      throw new Error(`CircleCI API v3 returned an invalid ${resourceLabel}s collection.`);
    }
    if (page.data.length > COLLECTION_PAGE_SIZE) {
      throw new Error(`CircleCI API v3 returned more ${resourceLabel}s than the requested page limit.`);
    }
    let next:string|null;
    try {next=readNextCursor(page,resourceLabel);}catch(error){
      if(error instanceof Error&&error.message==="CircleCI API v3 returned invalid workflow pagination metadata."){
        // Validate candidates before preserving them on this distinct failure path.
        for (const resource of page.data) assertUuid(resource.id, `${resourceLabel} ID`);
        assertUniqueResourceIds(page.data, resourceLabel, seenWorkflowIds);
        throw new WorkflowCursorMissing([...seenWorkflowIds]);
      }
      throw error;
    }
    if (next !== null && seenCursors.has(next)) {
      throw new Error(`CircleCI API v3 repeated a pagination cursor while listing ${resourceLabel}s.`);
    }
    for (const resource of page.data) assertUuid(resource.id, `${resourceLabel} ID`);
    assertUniqueResourceIds(page.data, resourceLabel, seenWorkflowIds);
    resources.push(...page.data);

    if (next === null) return resources;
    if (seenCursors.has(next)) {
      throw new Error(`CircleCI API v3 repeated a pagination cursor while listing ${resourceLabel}s.`);
    }
    seenCursors.add(next);
    cursor = next;
  }

  throw new Error(`CircleCI API v3 ${resourceLabel}s collection exceeded the safety limit of ${maxPages * COLLECTION_PAGE_SIZE} items.`);
}

// The v3 collection must not be treated as complete if its pagination envelope
// is missing. Read the same run through the documented v2 endpoint instead.
// Both APIs use the same run/pipeline UUID; check every returned relationship.
export type PipelineErrorObservation = {
  status: "config_error_observed" | "pipeline_error_observed" | "no_errors_reported" |
    "metadata_missing" | "metadata_invalid" | "identity_mismatch" | "unavailable" | "rate_limited";
  error_count?: number;
};
// Only call after the v3 run has been verified against the selected project.
// This is an observation of error metadata, not proof that workflows never ran.
export async function observeLegacyPipelineErrors(
  token:string,runId:string,projectSlug:string,budget?:NetworkBudget
):Promise<PipelineErrorObservation>{
  assertUuid(runId,"run ID");
  if(!isCircleCiProjectSlug(projectSlug))throw Error("Invalid CircleCI GitHub project slug.");
  try{
    const response=await fetchWithSafeErrors("https://circleci.com/api/v2/pipeline/"+runId,{
      method:"GET",headers:{"Circle-Token":token,Accept:"application/json"},
      redirect:"manual",signal:AbortSignal.timeout(FETCH_TIMEOUT_MS)
    },"CircleCI API",budget);
    if(!response.ok){
      if(response.status===429){
        const error=new CircleCiRateLimitError(retryAfterSeconds(response.headers.get("retry-after")));
        budget?.markRateLimit(error);await discardResponseBody(response);
        return {status:"rate_limited"};
      }
      await discardResponseBody(response);
      return {status:"unavailable"};
    }
    const page=await readBoundedJson<unknown>(response,65536,budget);
    if(!page||typeof page!=="object"||Array.isArray(page))return {status:"metadata_invalid"};
    const record=page as Record<string,unknown>;
    if(record.id!==runId||typeof record.project_slug!=="string"||
      !sameProjectSlug(record.project_slug,projectSlug))return {status:"identity_mismatch"};
    if(!Object.prototype.hasOwnProperty.call(record,"errors"))return {status:"metadata_missing"};
    if(!Array.isArray(record.errors)||record.errors.length>100||
      record.errors.some(item=>!item||typeof item!=="object"||Array.isArray(item)||
        typeof item.type!=="string"||item.type.length===0||item.type.length>128))return {status:"metadata_invalid"};
    const count=record.errors.length;
    if(count===0)return {status:"no_errors_reported",error_count:0};
    return {status:record.errors.some(item=>["config","config-deprecated-syntax","config-fetch"].includes(item.type))?
      "config_error_observed":"pipeline_error_observed",error_count:count};
  }catch(error){
    if(error instanceof CircleCiRateLimitError)return {status:"rate_limited"};
    return {status:"unavailable"};
  }
}

export class LegacyWorkflowPaginationError extends Error {
  constructor(readonly reason: "invalid_items" | "missing_cursor" | "empty_cursor" | "invalid_cursor" | "cursor_limit" | "repeated_cursor",readonly observedIds:readonly string[]=[]) {
    super("CircleCI legacy workflow pagination invalid.");
    this.name = "LegacyWorkflowPaginationError";
  }
}

async function listLegacyWorkflows(token:string,runId:string,maxPages:number,budget?:NetworkBudget):Promise<V3Resource[]> {
  const result:V3Resource[]=[];
  const ids=new Set<string>(),cursors=new Set<string>();
  let cursor:string|null=null;
  for(let index=0;index<maxPages;index++){
    const url=new URL("https://circleci.com/api/v2/pipeline/"+runId+"/workflow");
    if(cursor!==null)url.searchParams.set("page-token",cursor);
    const response=await fetchWithSafeErrors(url.toString(),{
      method:"GET",headers:{"Circle-Token":token,Accept:"application/json"},
      redirect:"manual",signal:AbortSignal.timeout(FETCH_TIMEOUT_MS)
    },"CircleCI API",budget);
    if(!response.ok){
      if(response.status===429){
        const error=new CircleCiRateLimitError(retryAfterSeconds(response.headers.get("retry-after")));
        budget?.markRateLimit(error);await discardResponseBody(response);throw error;
      }
      await discardResponseBody(response);
      throw Error("CircleCI legacy workflow list unavailable.");
    }
    const page=await readBoundedJson<{items?:unknown;next_page_token?:unknown}>(response,MAX_JSON_BYTES,budget);
    if(!page||!Array.isArray(page.items))throw new LegacyWorkflowPaginationError("invalid_items");
    const missingCursor=!Object.prototype.hasOwnProperty.call(page,"next_page_token");
    if(!missingCursor&&page.next_page_token!==null){
      if(typeof page.next_page_token!=="string")throw new LegacyWorkflowPaginationError("invalid_cursor");
      if(page.next_page_token.length===0)throw new LegacyWorkflowPaginationError("empty_cursor");
      if(page.next_page_token.length>4096)throw new LegacyWorkflowPaginationError("cursor_limit");
    }
    if(result.length+page.items.length>maxPages*COLLECTION_PAGE_SIZE)
      throw Error("CircleCI legacy workflow list limit.");
    for(const item of page.items){
      if(!item||typeof item!=="object"||Array.isArray(item)||typeof item.id!=="string"||
        !isCircleCiUuid(item.id)||item.pipeline_id!==runId||ids.has(item.id))
        throw Error("CircleCI legacy workflow identity mismatch.");
      if(typeof item.name!=="string"||typeof item.status!=="string")
        throw Error("CircleCI legacy workflow list malformed.");
      ids.add(item.id);
      result.push({id:item.id,attributes:{name:item.name,status:item.status},references:{run:{id:runId}}});
    }
    if(missingCursor)throw new LegacyWorkflowPaginationError("missing_cursor",result.map(item=>item.id));
    if(page.next_page_token===null)return result;
    const next=page.next_page_token as string;
    if(cursors.has(next))throw new LegacyWorkflowPaginationError("repeated_cursor");
    cursors.add(next);cursor=next;
  }
  throw Error("CircleCI legacy workflow list limit.");
}

// Fixed read-only search exception: this endpoint is a query, not a CI action.
// Admit it only after the exact run/project was independently verified and both
// workflow list protocols omitted the cursor. Never infer EOF from omission.
interface WorkflowRecoveryScope { projectId:string; createdAt:string; providerPhase:"ended" }
async function recoverWorkflowInventory(token:string,runId:string,scope:WorkflowRecoveryScope,ids:readonly string[],budget?:NetworkBudget):Promise<V3Resource[]|undefined>{
  assertUuid(scope.projectId,"project ID");
  const time=Date.parse(scope.createdAt);
  if(scope.providerPhase!=="ended"||!Number.isFinite(time)||ids.length>5||new Set(ids).size!==ids.length)return undefined;
  for(const id of ids)assertUuid(id,"workflow ID");
  const response=await fetchWithSafeErrors("https://circleci.com/api/v3/runs/search",{
    method:"POST",headers:{Authorization:`Bearer ${token}`,Accept:"application/json","Content-Type":"application/json"},
    body:JSON.stringify({scope:{project_ids:[scope.projectId],from:new Date(time-60000).toISOString(),to:new Date(time+60000).toISOString()},include:["workflows"],page:{limit:20}}),
    redirect:"manual",signal:AbortSignal.timeout(FETCH_TIMEOUT_MS)
  },"CircleCI API",budget);
  if(!response.ok){
    if(response.status===429){const error=new CircleCiRateLimitError(retryAfterSeconds(response.headers.get("retry-after")));budget?.markRateLimit(error);await discardResponseBody(response);throw error;}
    await discardResponseBody(response);
    if(response.status===401||response.status===403)throw new CircleCiV3HttpError(response.status,"CircleCI workflow search access denied.");
    return undefined;
  }
  const page=await readBoundedJson<V3Collection>(response,MAX_JSON_BYTES,budget);
  if(!page||!Array.isArray(page.data)||page.data.length>20)return undefined;
  const seen=new Set<string>();
  for(const row of page.data){
    if(!row||typeof row.id!=="string"||!isCircleCiUuid(row.id)||seen.has(row.id))return undefined;
    assertCircleCiRunOwnership(row,scope.projectId);seen.add(row.id);
  }
  const run=page.data.find(row=>row.id===runId);
  if(!run||run.attributes?.phase!=="ended"||Date.parse(String(run.attributes.created_at??""))!==time)return undefined;
  const summary=run.attributes.workflows;
  if(!summary||typeof summary!=="object"||Array.isArray(summary))return undefined;
  const evidence=summary as Record<string,unknown>;
  // Use only explicit uncapped totals, never search page length or a missing cursor.
  if(evidence.is_truncated!==false||evidence.total_count!==ids.length)return undefined;
  // Exact candidates are independently re-read with explicit parent ownership.
  const result:V3Resource[]=[];
  for(const id of ids)result.push(await getCircleCiWorkflowForRun(token,id,runId,budget));
  return result;
}

export async function listCircleCiWorkflows(
  token: string,
  runId: string,
  maxPages = MAX_COLLECTION_PAGES,
  budget?: NetworkBudget,
  recoveryScope?: WorkflowRecoveryScope
): Promise<V3Resource[]> {
  assertUuid(runId, "run ID");
  try {
    return await listCircleCiCollection((cursor) => {
      const query = new URLSearchParams({
        "filter[run_id]": runId,
        "page[limit]": String(COLLECTION_PAGE_SIZE)
      });
      if (cursor) query.set("page[cursor]", cursor);
      return `/api/v3/workflows?${query.toString()}`;
    }, "workflow", token, maxPages, budget);
  } catch(error) {
    // Restart with an independent complete list; never combine partial pages.
    // Do not retry rate limits, invalid IDs, duplicates or conflicting ownership.
    if(!(error instanceof WorkflowCursorMissing))throw error;
    try{return await listLegacyWorkflows(token,runId,maxPages,budget);}catch(legacy){
      // Never merge independent incomplete lists. Preserve candidates only on the exact missing-cursor case.
      if(legacy instanceof LegacyWorkflowPaginationError&&legacy.reason==="missing_cursor"){
        const candidates=error.observedIds.length?error.observedIds:legacy.observedIds;
        // Do not combine incomplete lists or recover conflicting identities.
        if(recoveryScope&&legacy.observedIds.every(id=>candidates.includes(id))){
          const recovered=await recoverWorkflowInventory(token,runId,recoveryScope,candidates,budget);
          if(recovered!==undefined)return recovered;
        }
        throw new LegacyWorkflowPaginationError("missing_cursor",candidates);
      }
      throw legacy;
    }
  }
}

/** Read one workflow by UUID and verify its explicit parent run before use. */
export async function getCircleCiWorkflowForRun(token:string,workflowId:string,runId:string,budget?:NetworkBudget):Promise<V3Resource>{
  assertUuid(workflowId,"workflow ID");
  assertUuid(runId,"run ID");
  const response=await circleV3Get<V3SingleResource>(token,"/api/v3/workflows/"+workflowId,budget);
  if(!response?.data||response.data.id!==workflowId)throw Error("CircleCI workflow detail identity mismatch.");
  assertCircleCiWorkflowOwnership(response.data,runId);
  return response.data;
}

export async function listCircleCiJobs(
  token: string,
  workflowId: string,
  budget?: NetworkBudget
): Promise<V3Resource[]> {
  assertUuid(workflowId, "workflow ID");
  const query = new URLSearchParams({ "filter[workflow_id]": workflowId });
  const result = await circleV3Get<V3Collection>(
    token,
    `/api/v3/jobs?${query.toString()}`, budget
  );
  if (!Array.isArray(result.data)) {
    throw new Error("CircleCI API v3 returned an invalid jobs collection.");
  }
  if (result.data.length > 200) {
    throw new Error("CircleCI workflow returned more than 200 jobs; refusing an unbounded response.");
  }
  for (const job of result.data) assertUuid(job.id, "job ID");
  assertUniqueResourceIds(result.data, "job", new Set());
  // This existing endpoint uses the unpaginated jobs contract. An explicitly
  // supplied nonterminal or malformed envelope contradicts that contract;
  // never turn its first page into a complete inventory. Do not retry or
  // invent a pagination protocol for this endpoint.
  if (Object.hasOwn(result, "page") && readNextCursor(result, "jobs") !== null) {
    throw new Error("CircleCI API v3 jobs pagination indicates an incomplete collection.");
  }
  return result.data;
}

// Cross-check a previously verified v3 job against v2 job-number metadata.
// A matching item on a partial list is useful, but never proves list completeness.
// No caller-controlled path or credentials are accepted.
export async function verifyLegacySingleExecution(token:string,projectSlug:string,workflowId:string,jobId:string,budget?:NetworkBudget):Promise<boolean>{
  assertUuid(workflowId,"workflow ID");assertUuid(jobId,"job ID");
  if(!isCircleCiProjectSlug(projectSlug))return false;
  async function get(path:string){
    const response=await fetchWithSafeErrors("https://circleci.com/api/v2/"+path,{
      method:"GET",headers:{"Circle-Token":token,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(FETCH_TIMEOUT_MS)
    },"CircleCI API",budget);
    if(!response.ok){
      if(response.status===429){const error=new CircleCiRateLimitError(retryAfterSeconds(response.headers.get("retry-after")));budget?.markRateLimit(error);await discardResponseBody(response);throw error;}
      await discardResponseBody(response);throw Error("CircleCI legacy job verification unavailable.");
    }
    return readBoundedJson<Record<string,unknown>>(response,MAX_JSON_BYTES,budget);
  }
  const page=await get("workflow/"+workflowId+"/job");
  if(!Array.isArray(page.items)||page.items.length>200)return false;
  const matches=page.items.filter(item=>item&&typeof item==="object"&&item.id===jobId);
  if(matches.length!==1)return false;
  const item=matches[0];
  if(typeof item.project_slug!=="string"||!sameProjectSlug(item.project_slug,projectSlug)||typeof item.job_number!=="number"||!Number.isSafeInteger(item.job_number)||item.job_number<1)return false;
  const detail=await get("project/"+projectSlug.split("/").map(encodeURIComponent).join("/")+"/job/"+item.job_number);
  const project=detail.project as Record<string,unknown>|undefined;
  const workflow=detail.latest_workflow as Record<string,unknown>|undefined;
  if(detail.number!==item.job_number||typeof project?.slug!=="string"||!sameProjectSlug(project.slug,projectSlug)||workflow?.id!==workflowId||detail.parallelism!==1)return false;
  if(!Array.isArray(detail.parallel_runs)||detail.parallel_runs.length!==1||detail.parallel_runs[0]?.index!==0)return false;
  return true;
}

export async function getCircleCiJob(
  token: string,
  jobId: string,
  budget?: NetworkBudget
): Promise<V3Resource> {
  assertUuid(jobId, "job ID");
  const result = await circleV3Get<V3SingleResource>(token, `/api/v3/jobs/${jobId}`, budget);
  if (!result || !result.data || result.data.id !== jobId) {
    throw new Error("CircleCI API v3 returned an invalid or mismatched job resource.");
  }
  return result.data;
}

function circleCiJobStepPath(jobId:string,stepNum:number,stream:"stdout"|"stderr",execution:number):string {
  assertUuid(jobId, "job ID");
  if (!Number.isInteger(stepNum) || stepNum < 0) throw new Error("Step number must be a non-negative integer.");
  if (!Number.isInteger(execution) || execution < 0) throw new Error("Execution must be a non-negative integer.");
  if (stream !== "stdout" && stream !== "stderr") throw new Error("Unsupported job output stream.");
  const query = new URLSearchParams({
    "filter[step_num]": String(stepNum),
    "filter[execution]": String(execution)
  });
  return `/api/v3/jobs/${jobId}/${stream}?${query.toString()}`;
}
export async function getCircleCiJobStepOutput(
  token: string,
  jobId: string,
  stepNum: number,
  stream: "stdout" | "stderr",
  execution = 0,
  maxBytes = MAX_TEXT_BYTES,
  budget?: NetworkBudget
): Promise<{ text: string; truncated: boolean }> {
  return circleV3GetText(token,circleCiJobStepPath(jobId,stepNum,stream,execution),maxBytes,budget);
}

// Internal transport for the future opt-in streaming projection. Shares the
// existing fixed GET path and typed status handling; no endpoint is added.
export async function consumeCircleCiJobStepOutput(token:string,jobId:string,stepNum:number,stream:"stdout"|"stderr",execution:number,budget:NetworkBudget,consume:(chunk:Uint8Array)=>void,maxBytes=STREAM_LOG_MAX_BYTES):Promise<{bytesRead:number;truncated:boolean}> {
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>STREAM_LOG_MAX_BYTES)throw Error("Invalid stream byte limit.");
  const path=circleCiJobStepPath(jobId,stepNum,stream,execution);
  const signal=budget.bodySignal();
  const response=await openCircleCiTextResponse(token,path,signal,budget);
  return consumeBoundedBytes(response,maxBytes,budget,consume,signal);
}


export interface CircleCiArtifact {
  id?: string;
  attributes?: {
    path?: string;
    url?: string;
    node_index?: number;
    execution?: number;
    size?: number;
  };
}

/** Read the structured test results as bounded JSON Lines. */
export async function getCircleCiJobTests(
  token: string,
  jobId: string,
  maxBytes = MAX_TEXT_BYTES,
  budget?: NetworkBudget
): Promise<{ text: string; truncated: boolean }> {
  assertUuid(jobId, "job ID");
  return circleV3GetText(token, `/api/v3/jobs/${jobId}/tests`, maxBytes, budget, true);
}

// V2 compatibility is only permitted for a v3-verified job and project.
// A 404 is not proof of an empty collection; independently read the v2 list.
type ArtifactScope={projectId:string;projectSlug:string;workflowId:string};
/** Exact provider-side UUID -> job number corroboration, reused by artifact
 * fallback and explicit identity reads. Never infer from pipeline number. */
async function legacyJobNumber(jobId:string,scope:ArtifactScope,get:(path:string)=>Promise<Record<string,unknown>>):Promise<number>{
  assertUuid(jobId,"job ID");
  const slug=scope.projectSlug.split("/").map(encodeURIComponent).join("/");
  const exact=await get("jobs/"+jobId);
  const number=exact.job_number;
  if(exact.id!==jobId||exact.project_id!==scope.projectId||typeof number!=="number"||!Number.isSafeInteger(number)||number<1)throw Error("CircleCI legacy artifact job identity mismatch.");
  const detail=await get("project/"+slug+"/job/"+number);
  const project=detail.project as Record<string,unknown>|undefined,workflow=detail.latest_workflow as Record<string,unknown>|undefined;
  if(detail.number!==number||typeof project?.slug!=="string"||!sameCircleCiProjectSlug(project.slug,scope.projectSlug)||workflow?.id!==scope.workflowId)throw Error("CircleCI legacy artifact job scope mismatch.");
  return number;
}

/** Read-only, fixed v2 endpoints with the same scope and network budget as the
 * existing artifact recovery. Caller verifies v3 run/workflow/job ownership. */
export async function getVerifiedCircleCiJobNumber(token:string,jobId:string,scope:ArtifactScope,budget?:NetworkBudget):Promise<number>{
  assertUuid(jobId,"job ID");assertUuid(scope.projectId,"project ID");assertUuid(scope.workflowId,"workflow ID");
  if(!isCircleCiProjectSlug(scope.projectSlug))throw Error("Invalid CircleCI project slug.");
  const get=async(path:string):Promise<Record<string,unknown>>=>{
    const r=await fetchWithSafeErrors("https://circleci.com/api/v2/"+path,{method:"GET",headers:{"Circle-Token":token,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(FETCH_TIMEOUT_MS)},"CircleCI API",budget);
    if(!r.ok){
      const status=r.status,retry=retryAfterSeconds(r.headers.get("retry-after"));await discardResponseBody(r);
      if(status===429){const e=new CircleCiRateLimitError(retry);budget?.markRateLimit(e);throw e;}
      throw new CircleCiV3HttpError(status,"CircleCI job identity lookup unavailable.");
    }
    const result=await readBoundedJson<unknown>(r,MAX_JSON_BYTES,budget);
    if(!result||typeof result!=="object"||Array.isArray(result))throw Error("Invalid CircleCI job identity response.");
    return result as Record<string,unknown>;
  };
  return legacyJobNumber(jobId,scope,get);
}

async function listLegacyJobArtifacts(token:string,jobId:string,scope:ArtifactScope,budget?:NetworkBudget,extended=false):Promise<CircleCiArtifact[]>{
  assertUuid(scope.projectId,"project ID");assertUuid(scope.workflowId,"workflow ID");
  if(!isCircleCiProjectSlug(scope.projectSlug))throw Error("Invalid CircleCI project slug.");
  const slug=scope.projectSlug.split("/").map(encodeURIComponent).join("/");
  async function get(path:string,cursor?:string):Promise<Record<string,unknown>>{
    const url=new URL("https://circleci.com/api/v2/"+path);
    if(cursor)url.searchParams.set("page-token",cursor);
    const r=await fetchWithSafeErrors(url.toString(),{method:"GET",headers:{"Circle-Token":token,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(FETCH_TIMEOUT_MS)},"CircleCI API",budget);
    if(!r.ok){
      const status=r.status,retry=retryAfterSeconds(r.headers.get("retry-after"));await discardResponseBody(r);
      if(status===429){const e=new CircleCiRateLimitError(retry);budget?.markRateLimit(e);throw e;}
      throw new CircleCiV3HttpError(status,"CircleCI legacy artifact lookup unavailable.");
    }
    const result=await readBoundedJson<unknown>(r,MAX_JSON_BYTES,budget);
    if(!result||typeof result!=="object"||Array.isArray(result))throw Error("Invalid CircleCI legacy artifact response.");
    return result as Record<string,unknown>;
  }
  const number=await legacyJobNumber(jobId,scope,get);
  const rows:CircleCiArtifact[]=[],seen=new Set<string>(),cursors=new Set<string>();let cursor:string|undefined;
  for(let page=0;page<(extended?MAX_ARTIFACT_PAGES:4);page++){
    const result=await get("project/"+slug+"/"+number+"/artifacts",cursor);
    if(!Array.isArray(result.items)||rows.length+result.items.length>(extended?MAX_ARTIFACT_INVENTORY:MAX_ARTIFACTS)||!Object.hasOwn(result,"next_page_token"))throw Error("Invalid CircleCI legacy artifact pagination.");
    for(const item of result.items){
      if(!item||typeof item!=="object"||Array.isArray(item)||typeof item.path!=="string"||!item.path||item.path.length>512||typeof item.url!=="string"||!allowedArtifactUrl(item.url)||!Number.isSafeInteger(item.node_index)||item.node_index<0||item.node_index>10000)throw Error("Invalid CircleCI legacy artifact record.");
      const id=item.node_index+":"+item.path;
      if(seen.has(id))throw Error("Duplicate CircleCI legacy artifact identity.");
      seen.add(id);rows.push({id,attributes:{path:item.path,url:item.url,node_index:item.node_index,execution:item.node_index}});
    }
    const next=result.next_page_token;
    if(next===null)return rows;
    if(typeof next!=="string"||!next||next.length>4096||cursors.has(next)||result.items.length===0)throw Error("Invalid CircleCI legacy artifact cursor.");
    cursors.add(next);cursor=next;
  }
  throw Error("CircleCI legacy artifact pagination limit.");
}

/** Existing bounded artifact page with an explicit observation completeness flag.
 * Presigned URLs remain internal; no continuation or new fallback is requested. */
export async function listCircleCiObservedArtifactPage(
  token: string,
  jobId: string,
  budget?: NetworkBudget,
  scope?:ArtifactScope
): Promise<CircleCiArtifactInventory> {
  assertUuid(jobId, "job ID");
  let result:V3Collection<CircleCiArtifact["attributes"]>;
  try{result=await circleV3Get<V3Collection<CircleCiArtifact["attributes"]>>(token,`/api/v3/jobs/${jobId}/artifacts`,budget);}
  catch(error){
    if(!(error instanceof CircleCiV3HttpError)||error.status!==404||!scope)throw error;
    // The existing successful v2 fallback already exhausts verified pagination.
    return {items:await listLegacyJobArtifacts(token,jobId,scope,budget),paginationVerified:true};
  }
  if (!Array.isArray(result.data)) {
    throw new Error("CircleCI API v3 returned an invalid artifacts collection.");
  }
  if (result.data.length > MAX_ARTIFACTS) {
    throw new Error("CircleCI job returned more than 100 artifacts; refusing an unbounded response.");
  }
  const paginationVerified=Boolean(result.page&&typeof result.page==="object"&&!Array.isArray(result.page)&&
    Object.hasOwn(result.page,"next")&&result.page.next===null);
  return {items:result.data,paginationVerified};
}

/** Legacy one-page API preserves the exact return values and read cost. */
export async function listCircleCiJobArtifacts(token:string,jobId:string,budget?:NetworkBudget,scope?:ArtifactScope):Promise<CircleCiArtifact[]> {
  return (await listCircleCiObservedArtifactPage(token,jobId,budget,scope)).items;
}

// Opt-in inventory. The original <=100-item API remains unchanged.
// Missing v3 pagination metadata alone is never completeness proof.
// A scoped observation may be corroborated by the complete independently verified v2 list.
// Catalog readers opt into corroboration of small/empty inventories too; legacy
// exact binary/text selection retains its existing <=100-row read behavior.
// Every fetch shares the existing network budget and 1MB per-response cap.
export interface CircleCiArtifactInventory {
  items:CircleCiArtifact[];
  paginationVerified:boolean;
}
// Compare the entire exact path/execution set, not just row counts or the selected path.
// Keep v3 resource IDs and sizes; use its already allowlisted URL only when the exact
// identity is also present in the independently scoped, terminal v2 enumeration.
function matchingArtifactIdentities(observed:CircleCiArtifact[],verified:CircleCiArtifact[]):boolean{
  if(observed.length!==verified.length)return false;
  const keys=(rows:CircleCiArtifact[])=>{
    const result=new Set<string>();
    for(const row of rows){
      const a=row.attributes;
      if(typeof a?.path!=="string"||!Number.isSafeInteger(a.execution)||a.execution===undefined||a.execution<0||a.execution>10000||
        typeof a.url!=="string"||!allowedArtifactUrl(a.url))return null;
      const key=JSON.stringify([a.path,a.execution]);
      if(result.has(key))return null;
      result.add(key);
    }
    return result;
  };
  const a=keys(observed),b=keys(verified);
  return a!==null&&b!==null&&a.size===b.size&&[...a].every(k=>b.has(k));
}

export async function listCircleCiArtifactInventory(token:string,jobId:string,budget?:NetworkBudget,scope?:ArtifactScope,corroborateSmall=false):Promise<CircleCiArtifactInventory>{
  assertUuid(jobId,"job ID");
  const items:CircleCiArtifact[]=[],ids=new Set<string>(),cursors=new Set<string>();
  let cursor:string|null=null;
  for(let page=0;page<MAX_ARTIFACT_PAGES;page++){
    const path="/api/v3/jobs/"+jobId+"/artifacts"+(cursor===null?"":"?"+new URLSearchParams({"page[cursor]":cursor}).toString());
    let data:V3Collection<CircleCiArtifact["attributes"]>;
    try{data=await circleV3Get<V3Collection<CircleCiArtifact["attributes"]>>(token,path,budget);}
    catch(e){
      if(page===0&&e instanceof CircleCiV3HttpError&&e.status===404&&scope)return {items:await listLegacyJobArtifacts(token,jobId,scope,budget,true),paginationVerified:true};
      throw e;
    }
    if(!Array.isArray(data?.data)||items.length+data.data.length>MAX_ARTIFACT_INVENTORY)throw Error("Artifact inventory exceeds the bounded collection limit.");
    for(const row of data.data){
      const a=row?.attributes;
      if((row?.id!==undefined&&(typeof row.id!=="string"||!row.id||row.id.length>512))||typeof a?.path!=="string"||!a.path||a.path.length>512||
        (a.execution!==undefined&&(!Number.isSafeInteger(a.execution)||a.execution<0||a.execution>10000))||
        (a.size!==undefined&&(!Number.isSafeInteger(a.size)||a.size<0)))throw Error("Invalid or duplicate artifact inventory identity.");
      // Older v3 resources can omit id. Derive a stable metadata identity, never an authorization token.
      const id=row.id??("observed:"+createHash("sha256").update(JSON.stringify([a.path,a.execution??null])).digest("hex"));
      if(ids.has(id))throw Error("Invalid or duplicate artifact inventory identity.");
      ids.add(id);items.push({...row,id});
    }
    if(!Object.hasOwn(data,"page")){
      if(page!==0)throw Error("Artifact inventory pagination metadata disappeared.");
      // Missing metadata is never end-of-pagination proof. Complete catalog
      // readers request independent enumeration even for a single or empty list.
      // Legacy direct selection retains the previous large-only behavior.
      // Never query v2 after auth/throttle/provider errors or replace mismatching metadata.
      if(scope&&(corroborateSmall||items.length>MAX_ARTIFACTS)){
        const verified=await listLegacyJobArtifacts(token,jobId,scope,budget,true);
        return {items,paginationVerified:matchingArtifactIdentities(items,verified)};
      }
      return {items,paginationVerified:false};
    }
    const next=readNextCursor(data,"artifact");
    if(next===null)return {items,paginationVerified:true};
    if(next.length>4096||cursors.has(next)||data.data.length===0)throw Error("Invalid artifact inventory continuation.");
    cursors.add(next);cursor=next;
  }
  throw Error("Artifact inventory pagination limit.");
}

async function selectCircleCiJobArtifact(token:string,jobId:string,artifactPath:string,execution?:number,budget?:NetworkBudget,scope?:ArtifactScope){
  if (execution !== undefined && (!Number.isInteger(execution) || execution < 0)) {
    throw new Error("Artifact execution must be a non-negative integer.");
  }
  if (typeof artifactPath !== "string" || artifactPath.length < 1 || artifactPath.length > 512 ||
      artifactPath.startsWith("/") || artifactPath.split("/").some((part) => part === "." || part === "..")) {
    throw new Error("Invalid CircleCI artifact path.");
  }
  const inventory=await listCircleCiArtifactInventory(token,jobId,budget,scope);
  if(!inventory.paginationVerified&&inventory.items.length>MAX_ARTIFACTS)throw Error("Artifact inventory completeness is not verified for exact selection.");
  const artifacts=inventory.items;
  const matches = artifacts.filter((artifact) =>
    artifact.attributes?.path === artifactPath &&
    (execution === undefined || artifact.attributes?.execution === execution)
  );
  if (matches.length !== 1) {
    throw new Error(matches.length === 0
      ? "The requested artifact path was not found for this job and execution."
      : "The requested artifact path is ambiguous; specify its parallel execution index.");
  }
  const selected = matches[0];
  const selectedExecution = selected.attributes?.execution;
  if (selectedExecution !== undefined &&
      (typeof selectedExecution !== "number" || !Number.isInteger(selectedExecution) || selectedExecution < 0)) {
    throw new Error("CircleCI API v3 returned an invalid artifact execution index.");
  }
  const rawUrl = selected.attributes?.url;
  if (typeof rawUrl !== "string") throw new Error("CircleCI artifact does not include a download URL.");
  const url = allowedArtifactUrl(rawUrl);
  if (!url) throw new Error("CircleCI artifact URL is not on an allowed HTTPS host.");
  return {selected,selectedExecution,url};
}

/** Fetch one artifact by its exact listed path; caller cannot supply a URL. */
export async function getCircleCiJobArtifact(
  token: string,
  jobId: string,
  artifactPath: string,
  maxBytes = MAX_TEXT_BYTES,
  execution?: number,
  budget?: NetworkBudget,
  scope?:ArtifactScope,
  includeSourceByteCount = false
): Promise<{ path: string; text: string; truncated: boolean; execution?: number; sourceBytesRead?: number }> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new Error("maxBytes must be a non-negative safe integer.");
  }
  const {selected,selectedExecution,url}=await selectCircleCiJobArtifact(token,jobId,artifactPath,execution,budget,scope);
  const response = await fetchAllowedArtifact(url, 3, budget,{token,jobId});
  if (!response.ok) {
    await discardResponseBody(response);
    throw new Error(`CircleCI artifact download failed (HTTP ${response.status}).`);
  }
  // Only test-report XML is interpreted as structured UTF-8 evidence;
  // generic text artifacts retain their existing lossy display behavior.
  const isTestReport = /(?:junit|test-results).*\.xml$/i.test(artifactPath);
  const { text, truncated, sourceBytesRead } = await readBoundedTextWithCount(response, maxBytes, budget, isTestReport);
  const listedSize = selected.attributes?.size;
  if (isTestReport && typeof listedSize === "number" &&
      (truncated ? sourceBytesRead > listedSize : sourceBytesRead !== listedSize)) {
    throw new StructuredEvidenceReadError("size", sourceBytesRead);
  }
  return {
    path: artifactPath,
    ...(typeof selectedExecution === "number" ? { execution: selectedExecution } : {}),
    text, truncated,
    ...(includeSourceByteCount ? { sourceBytesRead } : {})
  };
}


/** Internal binary path. The adapter verifies job/project ownership first.
 * No arbitrary URL, no partial success, no decompression or content processing.
 * Metadata uses the normal network budget; transfer uses its own 4-hop
 * request bound, exact length and hard deadline, independent of text limits.
 */
export async function openCircleCiJobArtifactStream(token:string,jobId:string,artifactPath:string,execution:number|undefined,budget:NetworkBudget,scope:ArtifactScope,signal:AbortSignal,resume?:ArtifactResume){
  if(!validBinaryArtifactPath(artifactPath)||
    (execution!==undefined&&(!Number.isSafeInteger(execution)||execution<0||execution>10000)))throw Error("Invalid binary artifact identity.");
  const stop=AbortSignal.any([signal,AbortSignal.timeout(ARTIFACT_TRANSFER_MAX_MS)]);
  if(stop.aborted)throw Error("Artifact transfer cancelled.");
  const {selected,selectedExecution,url}=await selectCircleCiJobArtifact(token,jobId,artifactPath,execution,budget,scope);
  const size=selected.attributes?.size;
  if(size!==undefined&&(!Number.isSafeInteger(size)||size<0||size>ARTIFACT_TRANSFER_MAX_BYTES))throw Error("Artifact exceeds the transfer limit or has invalid size.");
  if(stop.aborted)throw Error("Artifact transfer cancelled.");

  if(resume&&size!==undefined&&resume.offset>=size)throw new ArtifactResumeError();
  let resourceIdentity="";
  const response=await fetchAllowedArtifact(url,3,undefined,{token,jobId},stop,{offset:resume?.offset,onFinalUrl:final=>{
    // Only documented S3 signature/authentication fields may rotate without
    // invalidating identity. Unknown query fields (including versionId) can
    // select another representation; preserve exact order and multiplicity.
    const s3=/^(?:s3|.+\.s3)(?:[.-][a-z0-9-]+){0,2}\.amazonaws\.com$/.test(final.hostname);
    const auth=new Set(["x-amz-algorithm","x-amz-credential","x-amz-date","x-amz-expires","x-amz-signedheaders","x-amz-signature","x-amz-security-token","awsaccesskeyid","signature","expires"]);
    const identityQuery=[...final.searchParams].filter(([key])=>!(s3&&auth.has(key.toLowerCase())));
    resourceIdentity=JSON.stringify([scope.projectId,scope.projectSlug,scope.workflowId,jobId,artifactPath,selectedExecution??null,
      final.origin,final.pathname,identityQuery]);
  }});
  const transfer=await boundedArtifactStream(response,size,stop,{resourceIdentity,resume});
  return {path:artifactPath,execution:selectedExecution,...transfer};
}
