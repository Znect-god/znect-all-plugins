// Scheduled export uses only trusted policy + existing provider registry. The inbox cannot supply destinations or credentials.
import {parseRelayPolicy,runConfiguredRelay,verifyConfiguredRevision,ConfiguredDiagnosticUnavailable,type ConfiguredRoute,type ConfiguredRun,type ConfiguredRequest,type ConfiguredRelayStage} from "../scripts/configured-relay.mjs";
import {handleReadOnlyRequest,createScopedRelayReadContext,type ReadApiEnv} from "./read-api";
import {findProject,loadProjectRegistry,readConfigText,selectProjectConnection} from "./registry";
import {readBoundedJson,discardResponseBody,redactKnownSecrets} from "./security";
import {createRelayWholeLogProjection} from "./large-log";
import {NetworkBudget} from "./network-budget";
import {createOwnerRelayControlClient} from "../scripts/owner-relay-control-storage.mjs";
import {createOwnerRelayMailbox} from "../scripts/owner-relay-mailbox.mjs";
import {selectOwnerEnrollmentTerminal} from "../scripts/owner-relay-terminal-selection.mjs";
import {runOwnerEnrollmentPass,type OwnerRelaySelection,type OwnerEnrollmentRelayOptions,type OwnerRelayMailbox} from "../scripts/owner-relay-enrollment-scheduler.mjs";
import {runOwnerEnrolledArtifactPass,shouldRunOwnerEnrolledArtifactTick,openOwnerEnrolledArtifactProvider} from "../scripts/owner-enrolled-artifact-scheduler.mjs";

export interface ConfiguredRelayEnv extends ReadApiEnv {
  ZNECT_PRIVATE_RELAY_ENABLED?:string;
  ZNECT_PRIVATE_RELAY_GITHUB_TOKEN?:string;
  ZNECT_RELAY_POLICY?:string;
  // Separate operator-only, exact request recipient grant. Never from the inbox.
  ZNECT_RELAY_SEALED_GRANT?:string;
  // Optional host-only one-shot scope; combined with an exact sealed grant.
  ZNECT_RELAY_ONE_SHOT_SCOPE?:string;
  // Opt-in owner control settings, never request JSON or caller credentials.
  ZNECT_RELAY_ENROLLMENT_ENABLED?:string;
  ZNECT_RELAY_ENROLLMENT?:string;
  ZNECT_RELAY_ENROLLMENT_EXPECTED_PREVIOUS?:string;
  ZNECT_RELAY_ENROLLMENT_AUTO_SELECT?:string;
  // Separately authorized exact artifact, disabled without both explicit flags.
  ZNECT_RELAY_ENROLLED_ARTIFACT_ENABLED?:string;
  ZNECT_RELAY_ENROLLED_ARTIFACT?:string;
  EVENT_STORE?:DurableObjectNamespace;
}
function routeConnection(registry:ReturnType<typeof loadProjectRegistry>,route:ConfiguredRoute){
      const project=findProject(registry,route.project_id);
      if(!project||!project.repositories.some(x=>x.fullName.toLowerCase()===route.recipe_repository.toLowerCase()))throw Error("Configured relay route not registered.");
      const c=selectProjectConnection(project,"circleci",route.connection_id);
      if(!c.projectSlug)throw Error("Configured relay route not registered.");
      if(/^(?:gh|github)\//i.test(c.projectSlug)&&c.projectSlug.toLowerCase().replace(/^github\//,"gh/")!=="gh/"+route.recipe_repository.toLowerCase())
        throw Error("Configured relay route not registered.");
      return c;
}

/** Operator-only bounded summary. No network, identifiers, configuration values or source claim. */
export function summarizeConfiguredRelay(env:ConfiguredRelayEnv){
 const empty={schema_version:1,policy_state:"absent",route_count:0,bound_route_count:0,registered_route_count:0,shared_main_route_count:0,source_attribution:"unverified",relay_enabled:env.ZNECT_PRIVATE_RELAY_ENABLED==="true"};
 try{
  const raw=readConfigText(env,"ZNECT_RELAY_POLICY");
  if(raw===undefined)return empty;
  const policy=parseRelayPolicy(raw);
  const registry=loadProjectRegistry(readConfigText(env,"ZNECT_PROJECT_REGISTRY"));
  let registered=0;
  for(const route of policy.routes){try{routeConnection(registry,route);registered++;}catch{/* only count; never emit errors */}}
  return {...empty,policy_state:"valid",route_count:policy.routes.length,bound_route_count:policy.routes.filter(r=>r.product!==undefined||r.recipe_bindings!==undefined||r.api_bindings!==undefined).length,registered_route_count:registered,shared_main_route_count:policy.routes.filter(r=>r.branches?.includes("main")||r.branch_prefixes.some(p=>"main".startsWith(p))).length};
 }catch{return {...empty,policy_state:"invalid"};}
}
/** Compare a trusted expected canonical policy digest without returning the actual digest or policy. */
export async function compareConfiguredRelayPolicy(env:ConfiguredRelayEnv,expected:string):Promise<boolean>{
 if(!/^[a-f0-9]{64}$/.test(expected)||expected.length!==64)return false;
 try{
  const raw=readConfigText(env,"ZNECT_RELAY_POLICY");
  if(raw===undefined)return false;
  const policy=parseRelayPolicy(raw);
  const canonical=(value:unknown):string=>{
   if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
   if(value!==null&&typeof value==="object"){
    const obj=value as Record<string,unknown>;
    return "{"+Object.keys(obj).sort().map(k=>JSON.stringify(k)+":"+canonical(obj[k])).join(",")+"}";
   }
   return JSON.stringify(value);
  };
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonical(policy))));
  let different=0;
  for(let i=0;i<digest.length;i++)different|=digest[i]^Number.parseInt(expected.slice(i*2,i*2+2),16);
  return different===0;
 }catch{return false;}
}
export async function runConfiguredRelayScheduled(env:ConfiguredRelayEnv,now=Date.now()):Promise<void>{
  if(env.ZNECT_PRIVATE_RELAY_ENABLED!=="true")return;
  let failureStage:ConfiguredRelayStage|"registry"|"enrollment"|"artifact"="credentials";
  try{
    const token=env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN;
    if(!token||!env.CIRCLECI_TOKEN||[env.WEB_ACCESS_TOKEN,env.CIRCLECI_TOKEN,env.MCP_ACCESS_TOKEN,env.CIRCLECI_WEBHOOK_SECRET].includes(token))
      throw Error("Configured relay credential invalid.");
    failureStage="registry";
    const registryRaw=readConfigText(env,"ZNECT_PROJECT_REGISTRY");
    const registry=loadProjectRegistry(registryRaw);
    const getConnection=(route:ConfiguredRoute)=>routeConnection(registry,route);
    // One shared provider budget per scheduled request: at most 40 CI reads.
    // The multipart relay separately enforces a combined 48-request ceiling,
    // including private destination revalidation and publication.
    // Explicitly opted-in enrolled ticks alternate with existing configured
    // relay ticks; one operation/one budget per invocation, no double dispatch
    // or change to existing Web/MCP/legacy behaviour when disabled.
    const enrolledTick=env.ZNECT_RELAY_ENROLLMENT_ENABLED==="true"&&Math.floor(now/60000)%2===0;
    let providerBudget=new NetworkBudget(enrolledTick?{requests:40,bytes:32*1024*1024,ms:120000}:undefined);
    const readEnv:ReadApiEnv={CIRCLECI_TOKEN:env.CIRCLECI_TOKEN,WEB_ACCESS_TOKEN:env.WEB_ACCESS_TOKEN,MCP_ACCESS_TOKEN:env.MCP_ACCESS_TOKEN,
      CIRCLECI_WEBHOOK_SECRET:env.CIRCLECI_WEBHOOK_SECRET,ZNECT_PROJECT_REGISTRY:registryRaw,ZNECT_BUILD_GITHUB_TOKEN:token};
    // The origin is a local Request parsing placeholder; no external loopback call.
    let sealedContext:ReturnType<typeof createScopedRelayReadContext>|undefined;
    const internal=async(path:string,route:ConfiguredRoute,max:number,fullReport=false)=>{
      getConnection(route);
      const query=new URLSearchParams({project_id:route.project_id,connection_id:route.connection_id});
      const diagnostic=path.startsWith("/api/v1/diagnostics/");
      const context=fullReport?(sealedContext??=createScopedRelayReadContext(readEnv,route.project_id,route.connection_id,providerBudget)):undefined;
      let response:Response;
      try{response=await handleReadOnlyRequest(new Request("https://internal.invalid"+path+(path.includes("?")?"&":"?")+query,{method:"GET"}),readEnv,undefined,providerBudget,false,diagnostic,context);}
      catch(error){if(diagnostic)throw new ConfiguredDiagnosticUnavailable("network_failed");throw error;}
      if(!response.ok){
        if(!diagnostic){const status=response.status;await discardResponseBody(response);if(fullReport)throw Error("sealed_read_http_"+status);throw Error("Configured relay run list unavailable.");}
        let code=response.status===429?"rate_limited":response.status===401||response.status===403?"access_denied":response.status===404?"resource_unavailable":response.status===413?"response_limit":"provider_unavailable";
        if(response.status===502){
          try{const data=await readBoundedJson<{code?:unknown}>(response,4096);if(typeof data?.code==="string")code=data.code;}
          catch{/* retain fixed classification */}
        }else await discardResponseBody(response);
        throw new ConfiguredDiagnosticUnavailable(code);
      }
      // A malformed success response remains a hard failure, never an unavailable report.
      return readBoundedJson<unknown>(response,max);
    };
    // Only the admitted v2 host grant can invoke this callback. It is not
    // exposed by HTTP, MCP or the public session layer.
    const readWholeLog=async(route:ConfiguredRoute,j:{job_id:string;workflow_id:string},step:number,execution:number,stream:"stdout"|"stderr")=>{
      const c=sealedContext;
      if(!c||c.scope.projectId!==route.project_id||c.scope.connectionId!==route.connection_id||c.budget!==providerBudget)throw Error("sealed_job_identity");
      const job=await c.adapter.getJob(c.scope,j.job_id);
      if(job.id!==j.job_id||job.projectId!==route.project_id||job.workflowId!==j.workflow_id||!job.steps?.some(e=>e.execution===execution&&e.actions.some(a=>a.stepNumber===step)))throw Error("sealed_job_identity");
      const key=JSON.stringify([route.project_id,route.connection_id,j.job_id,step,execution,stream]);
      const projection=createRelayWholeLogProjection(key,readEnv);
      const result=await c.adapter.consumeJobLog(c.scope,j.job_id,{step,execution,stream},chunk=>projection.accept(chunk));
      const meta=projection.finish(result.truncated);
      if(providerBudget.snapshot().limit_reached)throw Error("sealed_log_incomplete");
      return {...meta,job_id:j.job_id,project_id:route.project_id,connection_id:route.connection_id,step_num:step,execution,stream,read_only:true,data_trust:"untrusted_ci_output",network_budget:providerBudget.snapshot()};
    };
    const legacy=async(id:string,values=false):Promise<unknown>=>{
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))throw Error("Configured relay provider identity mismatch.");
      const response=await fetch("https://circleci.com/api/v2/pipeline/"+id+(values?"/values":""),{method:"GET",headers:{"Circle-Token":env.CIRCLECI_TOKEN,Accept:"application/json"},redirect:"manual",signal:providerBudget.begin(AbortSignal.timeout(10000))});
      if(!response.ok){await discardResponseBody(response);throw Error("Configured relay revision lookup unavailable.");}
      return readBoundedJson<unknown>(response,65536,providerBudget);
    };
    const resolveRevision=async(run:ConfiguredRun,route:ConfiguredRoute,request:ConfiguredRequest)=>{
      const projectSlug=getConnection(route).projectSlug!;
      const pipeline=await legacy(run.id);
      // Opaque slugs and absent VCS fields need full independent repository/branch identity.
      const vcs=(pipeline as {vcs?:{branch?:string;revision?:string}}|null)?.vcs;
      const needsValues=!/^(?:gh|github)\//i.test(projectSlug)||!vcs?.branch||!vcs?.revision;
      const values=needsValues?await legacy(run.id,true):undefined;
      return verifyConfiguredRevision({run,pipeline,values,route,projectSlug,request});
    };
    failureStage="policy";
    const policyRaw=readConfigText(env,"ZNECT_RELAY_POLICY");
    const relay:OwnerEnrollmentRelayOptions={
      onStage:stage=>{failureStage=stage;},githubToken:token,
      validateRoute:route=>{getConnection(route);},
      readRuns:route=>internal("/api/v1/runs?limit=30",route,400000),
      resolveRevision,
      prepareLargeReport:()=>{
        if(enrolledTick){if(sealedContext&&sealedContext.budget!==providerBudget)throw Error("sealed_multipart_budget");return;} // same enlarged but bounded budget from first receipt/list read, never reset
        if(sealedContext)throw Error("sealed_multipart_budget");
        if(providerBudget.snapshot().requests_used!==0)throw Error("sealed_multipart_budget");
        providerBudget=new NetworkBudget({requests:40,bytes:32*1024*1024,ms:120000});
      },
      restrictProviderRequests:max=>providerBudget.restrictRequests(max),
      providerRequests:()=>providerBudget.snapshot().requests_used,
      readWholeLog,
      knownSecrets:[env.CIRCLECI_TOKEN,env.WEB_ACCESS_TOKEN,env.MCP_ACCESS_TOKEN,env.CIRCLECI_WEBHOOK_SECRET].filter((x):x is string=>typeof x==="string"&&x.length>0),
      readFullReport:(route,path,params)=>internal(path+(Object.keys(params).length?"?"+new URLSearchParams(params).toString():""),route,524288,true),
      readDiagnostic:(route,run)=>internal("/api/v1/diagnostics/"+run.id+(route.mode==="observed"?"?mode=observed":""),route,524288)};
    let result:{status:string};
    if(enrolledTick){
      failureStage="enrollment";
      const hostEnrollmentRaw=env.ZNECT_RELAY_ENROLLMENT,namespace=env.EVENT_STORE;
      if(typeof hostEnrollmentRaw!=="string"||!namespace||typeof policyRaw!=="string")throw Error("owner_enrollment_setup_required");
      const expected=env.ZNECT_RELAY_ENROLLMENT_EXPECTED_PREVIOUS;
      const expectedPrevious=expected==="initial"?null:typeof expected==="string"&&/^[a-f0-9]{64}$/.test(expected)?expected:undefined;
      const elapsedStart=performance.now();
      const clock=()=>Math.floor(now+performance.now()-elapsedStart);
      const control=createOwnerRelayControlClient({namespace,hostEnrollmentRaw});
      // Independently obtain the exact selected provider receipt using the
      // very same hard budget as later streaming reads; the mailbox never
      // supplies provider metadata or a source/recipe assertion.
      const readProviderReceipt=async(selection:OwnerRelaySelection,route:ConfiguredRoute,guard?:()=>Promise<void>)=>{
        const connection=getConnection(route);
        // Preflight needs only the actual selected run and full independent
        // recipe revision, not a second complete job/workflow report. Reuse
        // this exact scoped read adapter/cache in the following collection.
        const c=sealedContext??=createScopedRelayReadContext(readEnv,route.project_id,route.connection_id,providerBudget);
        if(c.scope.projectId!==route.project_id||c.scope.connectionId!==route.connection_id||c.connection.projectSlug!==connection.projectSlug||c.budget!==providerBudget||c.adapter.provider!=="circleci")throw Error("owner_enrollment_provider_identity");
        if(guard)await guard();
        const run=await c.adapter.getRun(c.scope,selection.run_id);
        if(guard)await guard();
        if(run.id!==selection.run_id||run.projectId!==route.project_id||providerBudget.snapshot().limit_reached)throw Error("owner_enrollment_provider_identity");
        const project_slug=connection.projectSlug!,pipeline=await legacy(run.id);
        if(guard)await guard();
        const vcs=(pipeline as {vcs?:{branch?:string;revision?:string}}|null)?.vcs;
        const needsValues=!/^(?:gh|github)\//i.test(project_slug)||!vcs?.branch||!vcs?.revision;
        const values=needsValues?await legacy(run.id,true):undefined;
        if(guard)await guard();
        return {project:{id:c.project.id,provider:c.adapter.provider},connection:{id:c.connection.id,provider:"circleci"},project_slug,run,pipeline,...(values===undefined?{}:{values})};
      };
      // A rare explicitly enabled artifact tick has its own one-shot budget
      // and reservation. No real artifact operation can be followed by a
      // second report operation. A local no-op before reservation leaves the
      // previously configured report path available on this same tick.
      const hostArtifactRaw=env.ZNECT_RELAY_ENROLLED_ARTIFACT;
      let artifactAttempt:{status:string;consumed:boolean}|undefined;
      if(shouldRunOwnerEnrolledArtifactTick({enrolledTick,enabled:env.ZNECT_RELAY_ENROLLED_ARTIFACT_ENABLED,hostArtifactRaw,now})){
        failureStage="artifact";
        const artifactPolicy=parseRelayPolicy(policyRaw);
        artifactAttempt=await runOwnerEnrolledArtifactPass({hostEnrollmentRaw,policyRaw,hostArtifactRaw,clock,control,githubToken:token,
          providerRequests:relay.providerRequests,restrictProviderRequests:relay.restrictProviderRequests,
          openArtifact:async(selection,signal,guard)=>{
            const route=artifactPolicy.routes.find(r=>r.id===selection.route_id);
            if(!route||route.project_id!==selection.project_id||route.connection_id!==selection.connection_id)throw Error("owner_artifact_provider_scope");
            const connection=getConnection(route),c=sealedContext??=createScopedRelayReadContext(readEnv,route.project_id,route.connection_id,providerBudget);
            if(c.budget!==providerBudget||c.connection.projectSlug!==connection.projectSlug)throw Error("owner_artifact_provider_scope");
            return openOwnerEnrolledArtifactProvider({selection,route,context:c,clock,signal,guard,pathAllowed:value=>redactKnownSecrets(value,readEnv)===value,readProviderReceipt});
          }});
      }
      if(artifactAttempt?.consumed)result=artifactAttempt;
      else {
      failureStage="enrollment";
      // The optional automatic mode is explicit and bounded to one currently
      // enrolled recipe binding per enrolled tick; manual selection is read
      // only from the same exact approved private mailbox otherwise.
      const mailbox:OwnerRelayMailbox=createOwnerRelayMailbox({hostEnrollmentRaw,policyRaw,clock,githubToken:token,providerRequests:relay.providerRequests,
        selectTerminal:env.ZNECT_RELAY_ENROLLMENT_AUTO_SELECT==="true"?async context=>{
          // Mailbox privacy checks are asynchronous; re-check current host
          // custody immediately before the bounded automatic provider list.
          const current=await control.status() as {status?:string;enrollment_sha256?:string;custody?:{lease_id?:string;expires_at?:string}|null};
          if(current?.status!=="active"||current.enrollment_sha256!==context.enrollment_sha256||!current.custody||typeof current.custody.lease_id!=="string"||!/^[a-f0-9]{64}$/.test(current.custody.lease_id)||typeof current.custody.expires_at!=="string"||!Number.isFinite(Date.parse(current.custody.expires_at))||new Date(Date.parse(current.custody.expires_at)).toISOString()!==current.custody.expires_at||clock()>=Date.parse(current.custody.expires_at))throw Error("owner_enrollment_inactive");
          providerBudget.restrictRequests(Math.min(40,48-mailbox.githubRequestsUsed()));
          return selectOwnerEnrollmentTerminal({...context,now:clock(),readRuns:relay.readRuns,lookup:control.lookup});
        }:undefined});
      result=await runOwnerEnrollmentPass({hostEnrollmentRaw,policyRaw,expectedPrevious,clock,control,mailbox,readProviderReceipt,relay,deferAfterProof:true});
      }
    }else{
      // Do not pass enrollment-only budget/callbacks to the historical relay.
      result=await runConfiguredRelay({onStage:relay.onStage,enabled:true,policyRaw,now,githubToken:token,validateRoute:relay.validateRoute,readRuns:relay.readRuns,resolveRevision:relay.resolveRevision,readDiagnostic:relay.readDiagnostic,sealedGrantRaw:env.ZNECT_RELAY_SEALED_GRANT,oneShotScopeRaw:env.ZNECT_RELAY_ONE_SHOT_SCOPE,prepareLargeReport:relay.prepareLargeReport,providerRequests:relay.providerRequests,readWholeLog:relay.readWholeLog,knownSecrets:relay.knownSecrets,readFullReport:relay.readFullReport});
    }
    const allowed=new Set(["disabled","no_request","outside_window","already_exists","published","ambiguous_run","missing_revision","revision_mismatch","awaiting_run","awaiting_terminal","owner_enrollment_setup_required","owner_enrollment_inactive","awaiting_recipient_proof","recipient_proved","awaiting_selection","already_published","reconcile_required","artifact_published","artifact_reconcile_required"]);
    console.log("configured-private-relay:",allowed.has(result.status)?result.status:"unknown_status");
  }catch(error){
    // Do not leak credentials, raw provider errors, private request content or paths.
    console.error("configured-private-relay: failed");
    // Only a fixed local phase label, never the caught exception or request data.
    console.error("configured-private-relay: failure_stage="+failureStage);
    // Fixed local enum only; do not print arbitrary exception strings.
    const code=error instanceof Error?error.message:"";
    const safeCodes=new Set(["sealed_one_shot_scope_rejected","sealed_session_rejected","sealed_session_scope_rejected","sealed_session_request_collision","sealed_session_run_time_mismatch","sealed_report_budget","sealed_report_incomplete","sealed_run_identity","sealed_inventory_incomplete","sealed_job_identity","sealed_step_inventory","sealed_log_incomplete","sealed_log_coordinates","sealed_log_integrity","sealed_tests_incomplete","sealed_catalog_incomplete","sealed_catalog_changed","sealed_catalog_row","sealed_catalog_integrity","sealed_content_rejected","sealed_report_size_limit","sealed_multipart_budget","sealed_multipart_size_limit","sealed_multipart_tree","sealed_multipart_tree_drift","sealed_multipart_lease","sealed_multipart_publication_unconfirmed","sealed_report_creation_ambiguous","sealed_report_creation_unconfirmed","sealed_read_http_401","sealed_read_http_403","sealed_read_http_404","sealed_read_http_409","sealed_read_http_413","sealed_read_http_429","sealed_read_http_502","sealed_read_http_503"]);
    if(safeCodes.has(code))console.error("configured-private-relay: failure_code="+code);
    throw Error("Configured private relay failed.");
  }
}
