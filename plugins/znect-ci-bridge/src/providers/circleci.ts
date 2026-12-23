import { CircleCiRateLimitError, NetworkBudget } from "../network-budget";
import {
  assertCircleCiJobOwnership,
  assertCircleCiWorkflowOwnership,
  getCircleCiJob,
  getCircleCiJobArtifact,
  openCircleCiJobArtifactStream,
  getCircleCiJobStepOutput,
  consumeCircleCiJobStepOutput,
  getCircleCiJobTests,
  getCircleCiRunForProject,
  getCircleCiWorkflowForRun,
  verifyLegacySingleExecution,
  getVerifiedCircleCiJobNumber,
  listCircleCiObservedArtifactPage,
  listCircleCiArtifactInventory,
  listCircleCiJobs,
  listCircleCiRuns,
  listCircleCiWorkflows,
  isCircleCiUuid,
  resolveCircleCiProject,
  type CircleCiArtifact,
  type V3Resource
} from "../circleci-v3";
import { observedInstantMillis } from "./contract";
import type {
  CiArtifact,
  CiArtifactContent,
  CiArtifactStream,
  CiJob,
  CiJobStep,
  CiLogOutput,
  CiProjectScope,
  CiRun,
  CiTestReport,
  CiWorkflow,
  ReadOnlyCiProviderAdapter
} from "./contract";

function attributes(resource: V3Resource): Record<string, unknown> {
  return resource.attributes ?? {};
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function statusOf(resource: V3Resource): string {
  const attrs = attributes(resource);
  return text(attrs.outcome) ?? text(attrs.current_outcome) ?? text(attrs.status) ?? text(attrs.phase) ?? "unknown";
}

/** CircleCI Run outcomes can change on reruns; current_outcome is authoritative. */
function runStatusOf(resource: V3Resource): string {
  const attrs = attributes(resource);
  const status = text(attrs.current_outcome) ?? text(attrs.phase) ?? text(attrs.status) ?? "unknown";
  // Expose provider-neutral run states to API consumers; CircleCI calls a successful
  // run "succeeded", while the bridge contract uses "success".
  return status === "succeeded" ? "success" : status;
}

function iso(value: unknown): string | undefined {
  const millis = observedInstantMillis(value);
  return millis === null ? undefined : new Date(millis).toISOString();
}

function workflowReference(resource: V3Resource): string | undefined {
  const workflow = resource.references?.workflow;
  if (workflow === null || typeof workflow !== "object" || Array.isArray(workflow)) return undefined;
  return text((workflow as Record<string, unknown>).id);
}

function mapRun(resource: V3Resource, projectId: string): CiRun {
  const attrs = attributes(resource);
  const event = resource.references?.event;
  const eventAttributes = event !== null && typeof event === "object" && !Array.isArray(event)
    ? (event as Record<string, unknown>).attributes
    : undefined;
  const vcs = eventAttributes !== null && typeof eventAttributes === "object" && !Array.isArray(eventAttributes)
    ? (eventAttributes as Record<string, unknown>).vcs
    : undefined;
  const vcsRecord = vcs !== null && typeof vcs === "object" && !Array.isArray(vcs)
    ? vcs as Record<string, unknown>
    : {};
  const commit = vcsRecord.commit !== null && typeof vcsRecord.commit === "object" && !Array.isArray(vcsRecord.commit)
    ? vcsRecord.commit as Record<string, unknown>
    : {};
  const branch = text(vcsRecord.branch);
  // The API v3 Run schema exposes the revision only at references.event.attributes.vcs.revision.
  // Do not consume an undocumented top-level alias as trusted provenance.
  const commitSha = text(vcsRecord.revision);
  const commitMessage = text(commit.subject) ?? text(commit.body);
  const createdAt = iso(attrs.created_at);
  return {
    id: resource.id,
    projectId,
    status: runStatusOf(resource),
    ...(attrs.phase==="queued"||attrs.phase==="started"||attrs.phase==="ended"?{providerPhase:attrs.phase}:{}),
    ...(branch ? { branch } : {}),
    ...(commitSha ? { commitSha } : {}),
    ...(commitMessage ? { commitMessage } : {}),
    ...(createdAt ? { createdAt } : {})
  };
}

function mapWorkflow(resource: V3Resource, runId: string): CiWorkflow {
  const attrs = attributes(resource);
  const status = statusOf(resource);
  return {
    id: resource.id,
    runId,
    ...(text(attrs.name) ? { name: text(attrs.name) } : {}),
    ...(status !== "unknown" ? { status } : {})
  };
}

const EXECUTION_SCHEMA_FIELDS = ["index","execution","num","number","node_index","execution_index","parallel_execution_index","parallel_run_index","parallel_index","run_index","parallel_run","position","id","steps","actions","parallelism"] as const;
class ExecutionIndexShapeError extends Error {
  readonly schema: string;
  constructor(row:Record<string,unknown>,attrs:Record<string,unknown>){
    super("CircleCI API v3 malformed job execution: index.");
    const kind=(obj:Record<string,unknown>,key:string):string=>{
      if(!Object.prototype.hasOwnProperty.call(obj,key))return "absent";
      const value=obj[key];
      if(value===null)return "null";
      if(Array.isArray(value))return "array";
      if(typeof value==="number")return Number.isSafeInteger(value)?"integer":"number";
      if(typeof value==="object"||typeof value==="string"||typeof value==="boolean")return typeof value;
      return "other";
    };
    this.schema=EXECUTION_SCHEMA_FIELDS.map(key=>key+"="+kind(row,key)).join(";")+";job_parallelism="+kind(attrs,"parallelism");
  }
}
export function executionIndexSchema(error:unknown):string|undefined {
  return error instanceof ExecutionIndexShapeError?error.schema:undefined;
}

function mapJobSteps(attrs: Record<string, unknown>, verifiedSingleExecution = false): {steps:CiJobStep[];incomplete:boolean} {
  const raw = attrs.parallel_executions;
  if (raw === undefined || raw === null) return {steps:[],incomplete:false};
  // Canonical shape: array of step arrays. Also accept explicit execution
  // objects or a numeric-keyed execution map only when the identity is unambiguous.
  // A singleton wrapper may omit its index only when single execution has
  // been independently established for this exact job, or explicitly reported.
  const executions: Array<{index:number;steps:unknown[]}> = [];
  const seenExecutions = new Set<number>();
  const malformed = (kind:string):never => {
    throw new Error("CircleCI API v3 malformed job execution: "+kind+".");
  };
  const add = (index:unknown,steps:unknown):void => {
    if(typeof index!=="number"||!Number.isSafeInteger(index)||index<0||index>1023||seenExecutions.has(index))
      malformed("index");
    if(!Array.isArray(steps)) malformed("steps");
    if(executions.length>=128||(steps as unknown[]).length>500) malformed("limit");
    seenExecutions.add(index as number);
    executions.push({index:index as number,steps:steps as unknown[]});
  };
  if(Array.isArray(raw)){
    if(raw.length>128) malformed("limit");
    if(raw.every(Array.isArray)){
      for(let i=0;i<raw.length;i++)add(i,raw[i]);
    }else if(raw.every(item=>item!==null&&typeof item==="object"&&!Array.isArray(item))){
      for(const item of raw){
        const row=item as Record<string,unknown>;
        // CircleCI CLI's JobV3Execution uses json:"index"; resource-usage
        // execution records use json:"execution". Do not accept conflicting IDs.
        const hasIndex=Object.prototype.hasOwnProperty.call(row,"index");
        const hasExecution=Object.prototype.hasOwnProperty.call(row,"execution");
        const singleExecution=(attrs.parallelism===1||(verifiedSingleExecution&&attrs.parallelism===undefined));
        const noIndexFields=EXECUTION_SCHEMA_FIELDS.filter(key=>!["steps","actions","parallelism"].includes(key)).every(key=>!Object.prototype.hasOwnProperty.call(row,key));
        const inferredZero=raw.length===1&&singleExecution&&noIndexFields&&
          (!Object.prototype.hasOwnProperty.call(row,"parallelism")||row.parallelism===1);
        const index=hasIndex?row.index:hasExecution?row.execution:inferredZero?0:undefined;
        if((hasIndex&&hasExecution&&row.index!==row.execution)||typeof index!=="number"||
          !Number.isSafeInteger(index)||index<0||index>1023||seenExecutions.has(index))
          throw new ExecutionIndexShapeError(row,attrs);
        add(index,row.steps);
      }
    }else malformed("array entries");
  }else if(typeof raw==="object"){
    const entries=Object.entries(raw);
    if(entries.length>128)malformed("limit");
    if(!entries.every(([key])=>/^(0|[1-9][0-9]{0,3})$/.test(key)))malformed("object keys");
    for(const [key,steps] of entries)add(Number(key),steps);
  }else malformed("outer type");
  const result: CiJobStep[] = [];
  for (const {index:executionIndex,steps:execution} of executions) {
    const seenSteps = new Set<number>();
    const actions: CiJobStep["actions"] = [];
    let executionName: string | undefined;
    for (const step of execution) {
      if (step === null || typeof step !== "object" || Array.isArray(step)) {
        throw new Error("CircleCI API v3 returned malformed job step data.");
      }
      const stepRecord = step as Record<string, unknown>;
      if (
        typeof stepRecord.name !== "string" ||
        typeof stepRecord.num !== "number" ||
        !Number.isInteger(stepRecord.num) ||
        stepRecord.num < 0 ||
        !Number.isSafeInteger(stepRecord.num) ||
        seenSteps.has(stepRecord.num) ||
        typeof stepRecord.phase !== "string" ||
        typeof stepRecord.type !== "string" ||
        (stepRecord.is_insignificant !== undefined && typeof stepRecord.is_insignificant !== "boolean") ||
        (stepRecord.outcome !== undefined && stepRecord.outcome !== null && typeof stepRecord.outcome !== "string") ||
        (stepRecord.exit_code !== undefined && stepRecord.exit_code !== null &&
          (typeof stepRecord.exit_code !== "number" || !Number.isInteger(stepRecord.exit_code)))
      ) {
        throw new Error("CircleCI API v3 returned malformed job step data.");
      }
      seenSteps.add(stepRecord.num as number);
      const name = text(stepRecord.name);
      executionName ??= name;
      const outcome = text(stepRecord.outcome);
      const phase = text(stepRecord.phase);
      actions.push({
        ...(name ? { name } : {}),
        ...(outcome ?? phase ? { status: outcome ?? phase } : {}),
        ...(outcome ? { outcome } : {}),
        ...(typeof stepRecord.exit_code === "number" ? { exitCode: stepRecord.exit_code } : {}),
        stepNumber: stepRecord.num,
        ...(typeof stepRecord.is_insignificant === "boolean"
          ? { isInsignificant: stepRecord.is_insignificant } : {})
      });
    }
    if (actions.length > 0) {
      result.push({ execution: executionIndex, ...(executionName ? { name: executionName } : {}), actions });
    }
  }
  // An explicitly empty execution is not known to have no failed steps.
  // Nor does a subset or conflicting index prove coverage when the provider
  // discloses a positive parallelism count. Keep the populated observations.
  const parallelism=attrs.parallelism;
  const declared=typeof parallelism==="number"&&Number.isSafeInteger(parallelism)&&parallelism>0;
  // An absent/null count is an unknown legacy observation; a non-null
  // malformed declaration cannot be treated as if it was never supplied.
  const invalidDeclaration=parallelism!==undefined&&parallelism!==null&&!declared;
  const incomplete=result.length!==executions.length||invalidDeclaration||
    (declared&&(executions.length!==parallelism||executions.some(e=>e.index>=parallelism)));
  return {steps:result,incomplete};
}

function mapJob(resource: V3Resource, projectId: string, workflowId?: string, runId?: string, verifiedSingleExecution=false): CiJob {
  const attrs = attributes(resource);
  const {steps,incomplete}=mapJobSteps(attrs,verifiedSingleExecution);
  const startedAt = iso(attrs.started_at);
  const completedAt = iso(attrs.ended_at);
  return {
    id: resource.id,
    projectId,
    ...(runId ? { runId } : {}),
    ...(workflowId ? { workflowId } : {}),
    status: statusOf(resource),
    ...(text(attrs.name) ? { name: text(attrs.name) } : {}),
    ...(startedAt ? { startedAt } : {}),
    ...(completedAt ? { completedAt } : {}),
    ...(steps.length ? { steps } : {}),
    ...(incomplete ? { stepsInventoryIncomplete: true } : {})
  };
}

function cachedPromise<T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>): Promise<T> {
  const existing = cache.get(key);
  if (existing) return existing;
  const pending = load();
  cache.set(key, pending);
  // A transient API/auth/network failure must not poison this adapter instance.
  // Concurrent callers still share the in-flight request; only rejected work is evicted.
  void pending.catch(() => {
    if (cache.get(key) === pending) cache.delete(key);
  });
  return pending;
}

function mapArtifact(artifact: CircleCiArtifact, jobId: string): CiArtifact | undefined {
  const path = text(artifact.attributes?.path);
  if (!path) return undefined;
  const execution = artifact.attributes?.execution;
  if (execution !== undefined && (!Number.isInteger(execution) || (execution as number) < 0)) {
    throw new Error("CircleCI API v3 returned an invalid artifact execution index.");
  }
  const size = artifact.attributes?.size;
  if (size !== undefined && (typeof size !== "number" || !Number.isSafeInteger(size) || size < 0)) {
    throw new Error("CircleCI API v3 returned an invalid artifact size.");
  }
  return {
    id: text(artifact.id) ?? path,
    jobId,
    path,
    ...(typeof size === "number" ? { size } : {}),
    ...(typeof execution === "number" ? { execution } : {})
  };
}

/**
 * CircleCI implementation of the shared read-only provider contract.
 * Every operation checks that the caller's Bridge connection matches this
 * adapter and validates resource ownership before reading sensitive job data.
 */
export class CircleCiReadOnlyAdapter implements ReadOnlyCiProviderAdapter {
  readonly provider = "circleci" as const;
  private projectPromise?: ReturnType<typeof resolveCircleCiProject>;
  private readonly runCache = new Map<string, Promise<CiRun>>();
  private readonly workflowCache = new Map<string, Promise<CiWorkflow[]>>();
  private readonly jobCache = new Map<string, Promise<CiJob>>();
  private readonly workflowJobsCache = new Map<string, Promise<CiJob[]>>();

  constructor(
    private readonly token: string,
    private readonly projectSlug: string,
    private readonly projectId: string,
    private readonly connectionId: string,
    private readonly budget = new NetworkBudget(),
    private readonly targetedWorkflowId?: string,
    private readonly singleExecutionJobId?: string,
    private readonly recoverLegacyExecution = false
  ) {}

  private assertScope(scope: CiProjectScope): void {
    if (scope.projectId !== this.projectId || scope.connectionId !== this.connectionId) {
      throw new Error("CI provider scope does not match the configured CircleCI project connection.");
    }
  }

  private async project(scope: CiProjectScope) {
    this.assertScope(scope);
    const pending = this.projectPromise ??= resolveCircleCiProject(this.token, this.projectSlug, this.budget);
    // Project resolution is shared while in flight, but a rejected lookup can be retried.
    void pending.catch(() => {
      if (this.projectPromise === pending) this.projectPromise = undefined;
    });
    return pending;
  }

  async listRuns(scope: CiProjectScope, limit: number): Promise<CiRun[]> {
    const project = await this.project(scope);
    const runs = await listCircleCiRuns(this.token, project.id, limit, this.budget, this.projectSlug);
    return runs.map((run) => mapRun(run, scope.projectId));
  }

  async getRun(scope: CiProjectScope, runId: string): Promise<CiRun> {
    this.assertScope(scope);
    return cachedPromise(this.runCache, runId, async () => {
      const project = await this.project(scope);
      const run = await getCircleCiRunForProject(this.token, runId, project.id, this.budget);
      return mapRun(run, scope.projectId);
    });
  }

  async listWorkflows(scope: CiProjectScope, runId: string): Promise<CiWorkflow[]> {
    const run=await this.getRun(scope, runId);
    return cachedPromise(this.workflowCache, runId, async () => {
      const recoveryScope=run.providerPhase==="ended"&&run.createdAt
        ? {projectId:(await this.project(scope)).id,createdAt:run.createdAt,providerPhase:"ended" as const}:undefined;
      const workflows = this.targetedWorkflowId
        ? [await getCircleCiWorkflowForRun(this.token,this.targetedWorkflowId,runId,this.budget)]
        : await listCircleCiWorkflows(this.token, runId, 2, this.budget,recoveryScope);
      for (const workflow of workflows) assertCircleCiWorkflowOwnership(workflow, runId);
      return workflows.map((workflow) => mapWorkflow(workflow, runId));
    });
  }

  // Browser recovery only: individually verify the candidate's run ownership,
  // then verify every returned job's project/workflow. Never populate the strict
  // complete-list cache or promote an incomplete collection into a complete one.
  async inspectObservedWorkflow(scope:CiProjectScope,runId:string,workflowId:string){
    await this.getRun(scope,runId);
    const resource=await getCircleCiWorkflowForRun(this.token,workflowId,runId,this.budget);
    const workflow=mapWorkflow(resource,runId);
    try{
      const project=await this.project(scope);
      const jobs=await listCircleCiJobs(this.token,workflowId,this.budget);
      for(const job of jobs)assertCircleCiJobOwnership(job,project.id,workflowId);
      return {workflow,jobs:jobs.slice(0,40).map(job=>mapJob(job,scope.projectId,workflowId,runId)),jobs_observed:jobs.length,jobs_total:null,jobs_truncated:null,jobs_status:"partial" as const};
    }catch(error){
      // A provider throttle is not missing job data. Preserve Retry-After at the API boundary.
      if(error instanceof CircleCiRateLimitError)throw error;
      return {workflow,jobs:[],jobs_observed:0,jobs_total:null,jobs_truncated:null,jobs_status:"unavailable" as const};
    }
  }

  async listJobs(scope: CiProjectScope, runId: string, workflowId: string): Promise<CiJob[]> {
    const workflows = await this.listWorkflows(scope, runId);
    if (!workflows.some((workflow) => workflow.id === workflowId)) {
      throw new Error("CircleCI workflow does not belong to the selected run and project.");
    }
    return cachedPromise(this.workflowJobsCache, workflowId, async () => {
      const project = await this.project(scope);
      const jobs = await listCircleCiJobs(this.token, workflowId, this.budget);
      for (const job of jobs) assertCircleCiJobOwnership(job, project.id, workflowId);
      return jobs.map((job) => mapJob(job, scope.projectId, workflowId, runId));
    });
  }

  /** Explicit metadata-only read. All four provider identities are checked
   * before the v2 cross-check; ordinary detail/log reads incur no extra calls. */
  async getVerifiedJobIdentity(scope:CiProjectScope,runId:string,workflowId:string,jobId:string){
    this.assertScope(scope);
    if(![runId,workflowId,jobId].every(isCircleCiUuid))throw Error("Invalid CircleCI identity.");
    const project=await this.project(scope);
    const run=await getCircleCiRunForProject(this.token,runId,project.id,this.budget);
    const workflow=await getCircleCiWorkflowForRun(this.token,workflowId,runId,this.budget);
    const observedAt=new Date().toISOString().replace(/\.\d{3}Z$/,"Z");
    const job=await getCircleCiJob(this.token,jobId,this.budget);
    assertCircleCiJobOwnership(job,project.id,workflowId);
    const number=await getVerifiedCircleCiJobNumber(this.token,jobId,{projectId:project.id,projectSlug:this.projectSlug,workflowId},this.budget);
    const observed=mapRun(run,scope.projectId),attrs=attributes(job);
    return {schema_version:1,provider:"circleci",pipeline_id:run.id,workflow_id:workflow.id,job_id:job.id,
      build_number:number,number_source:"v2_uuid_and_project_job",branch:observed.branch??null,
      revision:observed.commitSha??null,subject:observed.commitMessage??null,workflow_name:text(attributes(workflow).name)??null,
      job_name:text(attrs.name)??null,job_status:statusOf(job),job_phase:text(attrs.phase)??null,
      run_phase:observed.providerPhase??null,observed_at:observedAt};
  }

  async getJob(scope: CiProjectScope, jobId: string): Promise<CiJob> {
    this.assertScope(scope);
    return cachedPromise(this.jobCache, jobId, async () => {
      const project = await this.project(scope);
      const job = await getCircleCiJob(this.token, jobId, this.budget);
      assertCircleCiJobOwnership(job, project.id);
      const workflowId = workflowReference(job);
      if (workflowId && !isCircleCiUuid(workflowId)) {
        throw new Error("CircleCI job contains an invalid workflow ownership reference.");
      }
      const verifiedSingleExecution=jobId===this.singleExecutionJobId&&!!this.targetedWorkflowId&&workflowId===this.targetedWorkflowId;
      try{return mapJob(job,scope.projectId,workflowId,undefined,verifiedSingleExecution);}
      catch(error){
        // Authorized diagnostic reads may recover an omitted singleton index only
        // with independent exact v2 proof. Explicit or contradictory indices are never reinterpreted.
        const attrs=attributes(job),rows=attrs.parallel_executions;
        if(!this.recoverLegacyExecution||!(error instanceof ExecutionIndexShapeError)||!workflowId||attrs.parallelism!==undefined||!Array.isArray(rows)||rows.length!==1)throw error;
        const row=rows[0];
        if(!row||typeof row!=="object"||Array.isArray(row)||!Array.isArray(row.steps)||
          EXECUTION_SCHEMA_FIELDS.filter(key=>!["steps","actions","parallelism"].includes(key)).some(key=>Object.prototype.hasOwnProperty.call(row,key))||
          (Object.prototype.hasOwnProperty.call(row,"parallelism")&&row.parallelism!==1))throw error;
        let verified=false;
        try{verified=await verifyLegacySingleExecution(this.token,this.projectSlug,workflowId,jobId,this.budget);}
        catch(failure){if(failure instanceof CircleCiRateLimitError)throw failure;throw error;}
        if(!verified)throw error;
        return mapJob(job,scope.projectId,workflowId,undefined,true);
      }
    });
  }

  async getJobLogs(scope: CiProjectScope, jobId: string, options: {
    step: number;
    execution?: number;
    stream: "stdout" | "stderr";
    maxBytes: number;
  }): Promise<CiLogOutput> {
    await this.getJob(scope, jobId);
    return getCircleCiJobStepOutput(
      this.token, jobId, options.step, options.stream, options.execution ?? 0, options.maxBytes, this.budget
    );
  }

  // Internal only. The caller must provide a bounded, safe projection; never
  // connect this raw byte consumer directly to a public response.
  async consumeJobLog(scope:CiProjectScope,jobId:string,options:{step:number;execution?:number;stream:"stdout"|"stderr"},consume:(chunk:Uint8Array)=>void):Promise<{bytesRead:number;truncated:boolean}> {
    await this.getJob(scope,jobId);
    return consumeCircleCiJobStepOutput(this.token,jobId,options.step,options.stream,options.execution??0,this.budget,consume);
  }

  async getTestReport(scope: CiProjectScope, jobId: string, maxBytes: number): Promise<CiTestReport> {
    await this.getJob(scope, jobId);
    const result = await getCircleCiJobTests(this.token, jobId, maxBytes, this.budget);
    return { format: "jsonl", content: result.text, truncated: result.truncated };
  }

  async listArtifacts(scope: CiProjectScope, jobId: string): Promise<CiArtifact[]> {
    return (await this.listObservedArtifacts(scope,jobId)).items;
  }

  async listObservedArtifacts(scope:CiProjectScope,jobId:string){
    const job=await this.getJob(scope,jobId),project=await this.project(scope);
    const observation=await listCircleCiObservedArtifactPage(this.token,jobId,this.budget,job.workflowId?{projectId:project.id,projectSlug:this.projectSlug,workflowId:job.workflowId}:undefined);
    const items=observation.items.map(a=>mapArtifact(a,jobId)).filter((a):a is CiArtifact=>a!==undefined);
    const distinct=new Set(items.map(a=>JSON.stringify([a.path,a.execution??null]))).size===items.length;
    return {items,paginationVerified:observation.paginationVerified&&items.length===observation.items.length&&distinct};
  }

  async listArtifactInventory(scope:CiProjectScope,jobId:string){
    const job=await this.getJob(scope,jobId),project=await this.project(scope);
    const inventory=await listCircleCiArtifactInventory(this.token,jobId,this.budget,job.workflowId?{projectId:project.id,projectSlug:this.projectSlug,workflowId:job.workflowId}:undefined,true);
    const items=inventory.items.map(a=>mapArtifact(a,jobId));
    if(items.some(a=>a===undefined))throw Error("Invalid artifact inventory metadata.");
    return {items:items as CiArtifact[],paginationVerified:inventory.paginationVerified};
  }

  async openArtifactStream(scope:CiProjectScope,jobId:string,path:string,execution:number|undefined,signal:AbortSignal,resume?:{offset:number;validator:string}):Promise<CiArtifactStream>{
    if(signal.aborted)throw Error("Artifact transfer cancelled.");
    const job=await this.getJob(scope,jobId);
    const project=await this.project(scope);
    if(!job.workflowId)throw Error("Artifact workflow ownership not verified.");
    return openCircleCiJobArtifactStream(this.token,jobId,path,execution,this.budget,{projectId:project.id,projectSlug:this.projectSlug,workflowId:job.workflowId},signal,resume);
  }

  async getArtifact(
    scope: CiProjectScope,
    jobId: string,
    path: string,
    maxBytes: number,
    execution?: number
  ): Promise<CiArtifactContent> {
    const job=await this.getJob(scope, jobId);
    const project=await this.project(scope);
    const result = await getCircleCiJobArtifact(this.token, jobId, path, maxBytes, execution, this.budget,job.workflowId?{projectId:project.id,projectSlug:this.projectSlug,workflowId:job.workflowId}:undefined,true);
    return {
      path: result.path,
      content: result.text,
      truncated: result.truncated,
      ...(typeof result.execution === "number" ? { execution: result.execution } : {}),
      ...(typeof result.sourceBytesRead === "number" ? { sourceBytesRead: result.sourceBytesRead } : {})
    };
  }
}

export function createCircleCiReadOnlyAdapter(
  token: string,
  projectSlug: string,
  projectId: string,
  connectionId: string,
  budget?: NetworkBudget,
  targetedWorkflowId?: string,
  singleExecutionJobId?: string,
  recoverLegacyExecution = false
): CircleCiReadOnlyAdapter {
  return new CircleCiReadOnlyAdapter(token, projectSlug, projectId, connectionId, budget,targetedWorkflowId,singleExecutionJobId,recoverLegacyExecution);
}
