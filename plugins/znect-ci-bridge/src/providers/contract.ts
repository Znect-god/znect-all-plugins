/**
 * Provider-neutral, read-only CI model.
 *
 * This is the adapter boundary for CircleCI. Znect Build is a CircleCI project and recipe repository, not a separate CI provider.
 * It deliberately contains no provider credentials or write methods.
 */
export type CiProviderId = "circleci"|"github-actions";

/** Parse an explicitly zoned provider instant without JavaScript's calendar
 * rollover or local-time inference. Sub-millisecond precision is truncated
 * to the existing millisecond contract, not invented as additional evidence. */
export function observedInstantMillis(value:unknown):number|null {
  if(typeof value!=="string"||value.length>64)return null;
  const match=/^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[Zz]|[+-](\d{2}):(\d{2}))$/.exec(value);
  if(!match||match[0]!==value)return null;
  const [year,month,day,hour,minute,second]=match.slice(1,7).map(Number);
  const leap=year%4===0&&(year%100!==0||year%400===0);
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  if(month<1||month>12||day<1||day>days[month-1]||hour>23||minute>59||second>59||
    (match[7]!==undefined&&(Number(match[7])>23||Number(match[8])>59)))return null;
  const millis=Date.parse(value);
  // Keep the UTC projection within the same four-digit-year wire format.
  return Number.isFinite(millis)&&new Date(millis).toISOString().length===24?millis:null;
}
/** Common normalized identity and run/job page contract; provider-specific log and artifact semantics stay explicit. */
export interface CiObservedPage<T>{items:T[];observedTotal:number;page:number;perPage:number;hasMore:boolean}
export interface CiScopedRunReader {readonly provider:CiProviderId;getRun(scope:CiProjectScope,runId:string):Promise<CiRun>;}

export interface CiProjectScope {
  /** Stable Bridge registry ID, never a provider-native slug. */
  projectId: string;
  /** Provider connection ID from the project registry. */
  connectionId: string;
}

export interface CiRun {
  id: string;
  projectId: string;
  status: string;
  /** Explicit, allowlisted provider lifecycle phase; absent if not reported. */
  providerPhase?: "queued" | "started" | "ended";
  branch?: string;
  commitSha?: string;
  commitMessage?: string;
  createdAt?: string;
  startedAt?: string;
  completedAt?: string;
  url?: string;
  componentId?: string;
  workflowId?: string;
}

export interface CiWorkflow {
  id: string;
  runId: string;
  name?: string;
  status?: string;
}

export interface CiJobAction {
  name?: string;
  status?: string;
  outcome?: string;
  exitCode?: number;
  stepNumber?: number;
  isInsignificant?: boolean;
}

export interface CiJobStep {
  name?: string;
  execution: number;
  actions: CiJobAction[];
}

export interface CiJob {
  id: string;
  projectId: string;
  runId?: string;
  workflowId?: string;
  name?: string;
  status: string;
  startedAt?: string;
  completedAt?: string;
  steps?: CiJobStep[];
  /** A known empty execution or contradiction with declared parallelism.
   * Absence does not independently certify original provider step inventory. */
  stepsInventoryIncomplete?: true;
}

export interface CiLogOutput {
  text: string;
  truncated: boolean;
}

export interface CiTestReport {
  format: "jsonl" | "junit" | "json" | "unknown";
  content: string;
  truncated: boolean;
}

export interface CiArtifact {
  id: string;
  /** Present for providers whose artifact API is job-scoped. */
  jobId?: string;
  /** Present for providers whose artifact API is run-scoped. */
  runId?: string;
  path: string;
  size?: number;
  /** Zero-based CircleCI parallel execution that produced the artifact, when supplied. */
  execution?: number;
  contentType?: string;
}

/** Opaque stream; never serialize in JSON/MCP or expose an upstream URL. */
export interface CiArtifactStream {
  path:string;
  execution?:number;
  size:number;
  validator?:string;
  range?:{start:number;total:number};
  body:ReadableStream<Uint8Array>;
}
export interface CiArtifactContent {
  path: string;
  content: string;
  truncated: boolean;
  execution?: number;
  /** Raw observed bytes, not the re-encoded display string length. */
  sourceBytesRead?: number;
}

/**
 * Provider adapters expose only bounded reads. Implementations must verify
 * resource ownership against scope before returning logs, tests or artifacts.
 */
export interface ReadOnlyCiProviderAdapter extends CiScopedRunReader {
  readonly provider: "circleci";
  listRuns(scope: CiProjectScope, limit: number): Promise<CiRun[]>;
  getRun(scope: CiProjectScope, runId: string): Promise<CiRun>;
  listWorkflows(scope: CiProjectScope, runId: string): Promise<CiWorkflow[]>;
  listJobs(scope: CiProjectScope, runId: string, workflowId: string): Promise<CiJob[]>;
  getJob(scope: CiProjectScope, jobId: string): Promise<CiJob>;
  getJobLogs(scope: CiProjectScope, jobId: string, options: {
    step: number;
    execution?: number;
    stream: "stdout" | "stderr";
    maxBytes: number;
  }): Promise<CiLogOutput>;
  getTestReport(scope: CiProjectScope, jobId: string, maxBytes: number): Promise<CiTestReport>;
  listArtifacts(scope: CiProjectScope, jobId: string): Promise<CiArtifact[]>;
  /** Existing bounded artifact observation with explicit terminal pagination evidence; not the full catalog. */
  listObservedArtifacts?(scope:CiProjectScope,jobId:string):Promise<{items:CiArtifact[];paginationVerified:boolean}>;
  getArtifact(scope: CiProjectScope, jobId: string, path: string, maxBytes: number, execution?: number): Promise<CiArtifactContent>;
  /** Internal transfer primitive; exposing it requires transport admission and authorization. */
  openArtifactStream?(scope:CiProjectScope,jobId:string,path:string,execution:number|undefined,signal:AbortSignal,resume?:{offset:number;validator:string}):Promise<CiArtifactStream>;
  /** Run-level artifact metadata, when the provider does not associate artifacts with jobs. */
  listRunArtifacts?(scope: CiProjectScope, runId: string): Promise<CiArtifact[]>;
}
