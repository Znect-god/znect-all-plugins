// Scheduled export uses only trusted policy + existing provider registry. The inbox cannot supply destinations or credentials.
import {parseRelayPolicy,runConfiguredRelay,verifyConfiguredRevision,ConfiguredDiagnosticUnavailable,type ConfiguredRoute,type ConfiguredRun,type ConfiguredRequest,type ConfiguredRelayStage} from "../scripts/configured-relay.mjs";
import {handleReadOnlyRequest,createScopedRelayReadContext,type ReadApiEnv} from "./read-api";
import {findProject,loadProjectRegistry,readConfigText,selectProjectConnection} from "./registry";
import {readBoundedJson,discardResponseBody,redactKnownSecrets} from "./security";
import {createStreamLogProjection} from "./large-log";
import {Buffer} from "node:buffer";
import {NetworkBudget} from "./network-budget";

export interface ConfiguredRelayEnv extends ReadApiEnv {
  ZNECT_PRIVATE_RELAY_ENABLED?:string;
  ZNECT_PRIVATE_RELAY_GITHUB_TOKEN?:string;
  ZNECT_RELAY_POLICY?:string;
  // Separate operator-only, exact request recipient grant. Never from the inbox.
  ZNECT_RELAY_SEALED_GRANT?:string;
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
  let failureStage:ConfiguredRelayStage|"registry"="credentials";
  try{
    const token=env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN;
    if(!token||!env.CIRCLECI_TOKEN||[env.WEB_ACCESS_TOKEN,env.CIRCLECI_TOKEN,env.MCP_ACCESS_TOKEN,env.CIRCLECI_WEBHOOK_SECRET].includes(token))
      throw Error("Configured relay credential invalid.");
    failureStage="registry";
    const registryRaw=readConfigText(env,"ZNECT_PROJECT_REGISTRY");
    const registry=loadProjectRegistry(registryRaw);
    const getConnection=(route:ConfiguredRoute)=>routeConnection(registry,route);
    // One provider budget per scheduled request: 40 external CI reads total,
    // reserving up to seven GitHub reads/writes for inbox and selected sink.
    let providerBudget=new NetworkBudget();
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
      let bytes=0,pending="";const blocks:string[]=[];
      const key=JSON.stringify([route.project_id,route.connection_id,j.job_id,step,execution,stream]);
      const projection=createStreamLogProjection({version:2,view:"range",maxChars:256,offset:0},key,readEnv,part=>{
        // Match the existing second redaction gate; never export a changed snapshot.
        if(redactKnownSecrets(part,readEnv)!==part)throw Error("sealed_content_rejected");
        bytes+=Buffer.byteLength(part);
        if(bytes>25*1024*1024)throw Error("sealed_report_size_limit");
        pending+=part;if(pending.length>=65536){blocks.push(pending);pending="";}
      });
      const result=await c.adapter.consumeJobLog(c.scope,j.job_id,{step,execution,stream},chunk=>projection.accept(chunk));
      const meta=projection.finish(result.truncated);
      if(result.truncated||meta.source_truncated||providerBudget.snapshot().limit_reached)throw Error("sealed_log_incomplete");
      blocks.push(pending);
      return {...meta,observed_end_reached:true,job_id:j.job_id,project_id:route.project_id,connection_id:route.connection_id,step_num:step,execution,stream,read_only:true,data_trust:"untrusted_ci_output",text:blocks.join(""),network_budget:providerBudget.snapshot()};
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
    const result=await runConfiguredRelay({onStage:stage=>{failureStage=stage;},enabled:true,policyRaw:readConfigText(env,"ZNECT_RELAY_POLICY"),now,githubToken:token,
      validateRoute:route=>{getConnection(route);},
      readRuns:route=>internal("/api/v1/runs?limit=30",route,400000),
      resolveRevision,
      sealedGrantRaw:env.ZNECT_RELAY_SEALED_GRANT,
      prepareLargeReport:()=>{if(sealedContext||providerBudget.snapshot().requests_used!==0)throw Error("sealed_multipart_budget");providerBudget=new NetworkBudget({requests:40,bytes:32*1024*1024,ms:120000});},
      providerRequests:()=>providerBudget.snapshot().requests_used,
      readWholeLog,
      knownSecrets:[env.CIRCLECI_TOKEN,env.WEB_ACCESS_TOKEN,env.MCP_ACCESS_TOKEN,env.CIRCLECI_WEBHOOK_SECRET].filter((x):x is string=>typeof x==="string"&&x.length>0),
      readFullReport:(route,path,params)=>internal(path+(Object.keys(params).length?"?"+new URLSearchParams(params).toString():""),route,524288,true),
      readDiagnostic:(route,run)=>internal("/api/v1/diagnostics/"+run.id+(route.mode==="observed"?"?mode=observed":""),route,524288)});
    const allowed=new Set(["disabled","no_request","outside_window","already_exists","published","ambiguous_run","missing_revision","revision_mismatch","awaiting_run","awaiting_terminal"]);
    console.log("configured-private-relay:",allowed.has(result.status)?result.status:"unknown_status");
  }catch(error){
    // Do not leak credentials, raw provider errors, private request content or paths.
    console.error("configured-private-relay: failed");
    // Only a fixed local phase label, never the caught exception or request data.
    console.error("configured-private-relay: failure_stage="+failureStage);
    // Fixed local enum only; do not print arbitrary exception strings.
    const code=error instanceof Error?error.message:"";
    const safeCodes=new Set(["sealed_report_budget","sealed_report_incomplete","sealed_run_identity","sealed_inventory_incomplete","sealed_job_identity","sealed_step_inventory","sealed_log_incomplete","sealed_log_coordinates","sealed_log_integrity","sealed_tests_incomplete","sealed_catalog_incomplete","sealed_catalog_changed","sealed_catalog_row","sealed_catalog_integrity","sealed_content_rejected","sealed_report_size_limit","sealed_multipart_budget","sealed_multipart_size_limit","sealed_multipart_tree","sealed_multipart_tree_drift","sealed_multipart_lease","sealed_multipart_publication_unconfirmed","sealed_read_http_401","sealed_read_http_403","sealed_read_http_404","sealed_read_http_409","sealed_read_http_413","sealed_read_http_429","sealed_read_http_502","sealed_read_http_503"]);
    if(safeCodes.has(code))console.error("configured-private-relay: failure_code="+code);
    throw Error("Configured private relay failed.");
  }
}
