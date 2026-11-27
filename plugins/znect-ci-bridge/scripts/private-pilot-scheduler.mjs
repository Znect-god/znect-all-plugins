// Optional, expiring single-pilot selector. No network or writes unless enabled.
const SHA=/^[a-f0-9]{40}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REQUEST=/^[a-z0-9][a-z0-9-]{7,79}$/;
const BRANCH="work/forge-0.7.0-apk-artifact";
const MAX_WINDOW=24*60*60*1000;
export const DIAGNOSTIC_PROTOCOL="execution-shape-v7";
const TERMINAL=new Set(["success","succeeded","failed","failure","canceled","cancelled","not_run"]);
const rec=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
// Explicit routes: a registered build project is not automatically authorized.
// Additional central targets require a reviewed route; never accept arbitrary project IDs.
export function relayRoute(r) {
  if(!rec(r)||typeof r.request_id!=="string"||!REQUEST.test(r.request_id))return null;
  if(r.project_id==="znect-forge"&&r.build_target==="android-debug")return "forge";
  const slug=r.project_id==="znect-clockwork"?"clockwork":r.project_id==="znect-pro"?"pro":null;
  if(!slug||!r.request_id.startsWith(slug+"-"))return null;
  if(r.build_target==="source-readonly") {
    return new RegExp("^"+slug+"-source-readonly-[0-9]{8}$").test(r.request_id)&&
      r.recipe_branch==="diagnostics/"+r.request_id?slug:null;
  }
  const target=slug==="clockwork"?"android-debug":"worker-dry-run";
  return r.build_target===target&&r.recipe_branch==="requests/"+slug+"/"+r.request_id?slug:null;
}
export function parsePilot(raw,now) {
  if(typeof raw!=="string"||raw.length>2048||!Number.isFinite(now))throw Error("Invalid pilot configuration.");
  let r;try{r=JSON.parse(raw);}catch{throw Error("Invalid pilot configuration.");}
  const keys=["request_id","project_id","build_target","recipe_sha","source_sha","recipe_branch","not_before","expires_at"];
  if(!rec(r)||keys.some(k=>!Object.prototype.hasOwnProperty.call(r,k))||
     Object.keys(r).some(k=>!keys.includes(k)&&k!=="workflow_id"&&k!=="diagnostic_attempt"&&k!=="required_diagnostic_protocol"&&k!=="single_execution_job_id")||
     (Object.prototype.hasOwnProperty.call(r,"single_execution_job_id")&&(!r.workflow_id||!r.diagnostic_attempt||r.required_diagnostic_protocol!==DIAGNOSTIC_PROTOCOL||typeof r.single_execution_job_id!=="string"||!UUID.test(r.single_execution_job_id)))||
     (Object.prototype.hasOwnProperty.call(r,"required_diagnostic_protocol")&&(!r.diagnostic_attempt||r.required_diagnostic_protocol!==DIAGNOSTIC_PROTOCOL))||
     (Object.prototype.hasOwnProperty.call(r,"diagnostic_attempt")&&(!r.workflow_id||!Number.isInteger(r.diagnostic_attempt)||r.diagnostic_attempt<2||r.diagnostic_attempt>9))||
     (Object.prototype.hasOwnProperty.call(r,"workflow_id")&&(typeof r.workflow_id!=="string"||!UUID.test(r.workflow_id)))||
     typeof r.request_id!=="string"||!REQUEST.test(r.request_id)||
     (r.project_id==="znect-forge"?
       (!["android-debug","source-preflight"].includes(r.build_target)||
        (r.build_target==="source-preflight"?
         (!/^forge-source-preflight-[0-9]{8}$/.test(r.request_id)||r.recipe_branch!=="diagnostics/"+r.request_id||Object.keys(r).length!==keys.length):
         (r.recipe_branch!==BRANCH&&(!/^forge-[a-z0-9][a-z0-9-]{2,73}$/.test(r.request_id)||r.recipe_branch!=="requests/forge/"+r.request_id)&&
          !(/^forge-acceptance-[0-9]{8}$/.test(r.request_id)&&r.recipe_branch==="work/forge-0.7.0-once-"+r.request_id.slice(-8))))):
       !relayRoute(r))||
     typeof r.recipe_sha!=="string"||!SHA.test(r.recipe_sha)||typeof r.source_sha!=="string"||!SHA.test(r.source_sha))throw Error("Invalid pilot configuration.");
  if(typeof r.not_before!=="string"||typeof r.expires_at!=="string")throw Error("Invalid pilot window.");
  const start=Date.parse(r.not_before),end=Date.parse(r.expires_at);
  if(!Number.isFinite(start)||!Number.isFinite(end)||new Date(start).toISOString()!==r.not_before||
    new Date(end).toISOString()!==r.expires_at||end<=start||end-start>MAX_WINDOW)throw Error("Invalid pilot window.");
  if(now<start||now>=end)return null;
  return r;
}
export async function pollPilot({enabled,config,now,readRuns,publish,readPreflightDiagnostic}) {
  if(enabled!==true)return {status:"disabled"};
  const pilot=parsePilot(config,now);
  if(!pilot)return {status:"outside_window"};
  const data=await readRuns();
  if(!rec(data)||data.project?.id!=="znect-build"||data.project?.provider!=="circleci"||
     data.response_truncated===true||!Array.isArray(data.runs)||data.runs.length>30)throw Error("Invalid scoped run list.");
  const start=Date.parse(pilot.not_before),end=Date.parse(pilot.expires_at);
  // Missing revision is not a match; never infer identity from a title or timestamp.
  const matches=data.runs.filter(run=>rec(run)&&run.projectId==="znect-build"&&run.commitSha===pilot.recipe_sha&&
    run.branch===pilot.recipe_branch&&typeof run.createdAt==="string"&&Number.isFinite(Date.parse(run.createdAt))&&
    Date.parse(run.createdAt)>=start&&Date.parse(run.createdAt)<end&&Date.parse(run.createdAt)<=now);
  if(matches.length===0){
    const candidates=data.runs.filter(run=>rec(run)&&run.projectId==="znect-build"&&run.branch===pilot.recipe_branch&&
      typeof run.createdAt==="string"&&Number.isFinite(Date.parse(run.createdAt))&&Date.parse(run.createdAt)>=start&&
      Date.parse(run.createdAt)<end&&Date.parse(run.createdAt)<=now);
    // Only diagnose missing identity; never authorize by branch/time alone.
    return {status:candidates.some(run=>typeof run.commitSha!=="string"||!SHA.test(run.commitSha))?
      "missing_recipe_revision":candidates.length?"recipe_revision_mismatch":"awaiting_exact_run"};
  }
  if(matches.length!==1||typeof matches[0].id!=="string"||!UUID.test(matches[0].id))return {status:"ambiguous_run"};
  if(pilot.build_target==="source-preflight"){
    // CircleCI outcomes are current results, not lifecycle completion.
    // Never treat a queued/started/unknown phase as a completed preflight.
    if(matches[0].providerPhase!=="ended")return {status:"awaiting_terminal"};
    const state=matches[0].status;
    const status=state==="success"||state==="succeeded"?"preflight_ended_succeeded":
      state==="failed"||state==="failure"?"preflight_ended_failed":
      state==="not_run"?"preflight_ended_not_run":
      state==="canceled"||state==="cancelled"?"preflight_ended_canceled":
      state==="errored"?"preflight_ended_errored":
      state==="unauthorized"?"preflight_ended_unauthorized":"preflight_ended_unknown";
    let diagnostic_status;
    if(state==="not_run"&&typeof readPreflightDiagnostic==="function"){
      try{diagnostic_status=await readPreflightDiagnostic(matches[0]);}
      catch(error){diagnostic_status=classifyPreflightFailure(error);}
      if(!isPreflightDiagnosticStatus(diagnostic_status))diagnostic_status="preflight_not_run_diagnostic_unavailable";
    }
    return {status,run_id:matches[0].id,...(diagnostic_status?{diagnostic_status}:{})};
  }
  // An outcome alone is not lifecycle evidence, including legacy or missing phases.
  if(!TERMINAL.has(matches[0].status)||matches[0].providerPhase!=="ended")return {status:"awaiting_terminal"};
  const request={request_id:pilot.request_id,project_id:pilot.project_id,build_target:pilot.build_target,
    recipe_sha:pilot.recipe_sha,source_sha:pilot.source_sha,run_id:matches[0].id,...(pilot.project_id!=="znect-forge"?{recipe_branch:pilot.recipe_branch}:{}),...(pilot.workflow_id?{workflow_id:pilot.workflow_id}:{}),...(pilot.diagnostic_attempt?{diagnostic_attempt:pilot.diagnostic_attempt}:{}),...(pilot.required_diagnostic_protocol?{required_diagnostic_protocol:pilot.required_diagnostic_protocol}:{}),...(pilot.single_execution_job_id?{single_execution_job_id:pilot.single_execution_job_id}:{})};
  const result=await publish(request);
  return {status:result.published===true?"published":result.reason==="already_exists"?"already_exists":"not_published"};
}

// The legacy pipeline-run lookup is read-only. Never infer revision from the
// requested SHA, branch name, GitHub HEAD, commit message or timestamp.
const missing=value=>value===undefined||value===null||value==="";
// Only a full provider-observed SHA authorizes the requested run. An abbreviated
// v3 SHA is corroboration, never a source of the missing characters.
const fullRevision=value=>typeof value==="string"&&/^[a-f0-9]{40}$/i.test(value)?value.toLowerCase():null;
function corroborateRevision(value,revision) {
  if(missing(value))return;
  if(typeof value!=="string"||! /^[a-f0-9]{7,40}$/i.test(value))
    throw Error("Legacy run identity mismatch: v3 revision format.");
  if(!revision.startsWith(value.toLowerCase()))
    throw Error("Legacy run identity mismatch: conflicting revision.");
}
function legacyIdentity(run,pipeline){
  if(!rec(run)||!UUID.test(run.id??"")||run.projectId!=="znect-build"||!rec(pipeline)||
    pipeline.id!==run.id)throw Error("Legacy run identity mismatch: id.");
  const slug=typeof pipeline.project_slug==="string"?pipeline.project_slug.toLowerCase():"";
  // GitHub owner/repo names are case-insensitive; no relaxation for any other repository.
  const named=["gh/znect-god/znect-build","github/znect-god/znect-build"].includes(slug);
  // GitHub App project slugs are opaque. Require separate documented repository
  // identity from the same pipeline's values before accepting them.
  const opaque=/^circleci\/[a-z0-9_-]{1,100}\/[a-z0-9_-]{1,100}$/.test(slug);
  if(!named&&!opaque)throw Error("Legacy run identity mismatch: project.");
  if(!missing(pipeline.vcs)&&!rec(pipeline.vcs))throw Error("Legacy run identity mismatch: vcs.");
  const vcs=rec(pipeline.vcs)?pipeline.vcs:{};
  if(!missing(vcs.branch)&&vcs.branch!==run.branch)throw Error("Legacy run identity mismatch: branch.");
  if(!missing(vcs.revision)&&!fullRevision(vcs.revision))throw Error("Legacy run identity mismatch: revision.");
  return {opaque,vcs};
}
export function verifyLegacyRunRevision(run,pipeline,values){
  const {opaque,vcs}=legacyIdentity(run,pipeline);
  let revision=fullRevision(vcs.revision);
  if(opaque||missing(vcs.branch)||missing(revision)){
    if(!rec(values))throw Error("Legacy run identity mismatch: missing values.");
    if(values["pipeline.id"]!==run.id)throw Error("Legacy run identity mismatch: values id.");
    if(typeof values["pipeline.git.repo_owner"]!=="string"||values["pipeline.git.repo_owner"].toLowerCase()!=="znect-god"||
      typeof values["pipeline.git.repo_name"]!=="string"||values["pipeline.git.repo_name"].toLowerCase()!=="znect-build")
      throw Error("Legacy run identity mismatch: values repository.");
    if(values["pipeline.git.branch"]!==run.branch)throw Error("Legacy run identity mismatch: values branch.");
    const observed=fullRevision(values["pipeline.git.revision"]);
    if(!observed||(revision!==null&&revision!==observed))
      throw Error("Legacy run identity mismatch: values revision.");
    revision=observed;
  }
  if(!revision)throw Error("Legacy run identity mismatch: revision.");
  corroborateRevision(run.commitSha,revision);
  return revision;
}
// Observe only a fixed classification for an already selected ended/not_run preflight.
// A complete empty page is evidence of no workflows; missing pagination is not.
const PREFLIGHT_FAILURES=new Map([
  ["Legacy run lookup network failed.","network_failed"],
  ["Legacy run lookup rate limited.","rate_limited"],
  ["Legacy run lookup denied.","access_denied"],
  ["Legacy run lookup not found.","not_found"],
  ["Legacy run lookup unavailable.","upstream_unavailable"],
  ["Legacy run lookup malformed.","malformed"],
  ["Invalid preflight error metadata.","malformed"],
  ["Invalid preflight workflow page.","pagination_unverified"],
  ["Invalid preflight workflow identity.","identity_mismatch"],
  ["Invalid preflight diagnostic scope.","identity_mismatch"],
  ["Preflight diagnostic revision mismatch.","identity_mismatch"],
  ...["id","project","vcs","branch","revision","missing values","values id","values repository","values branch","values revision","conflicting revision","v3 revision format"].map(k=>["Legacy run identity mismatch: "+k+".","identity_mismatch"])
]);
const PREFLIGHT_DIAGNOSTICS=new Set([
  "preflight_not_run_config_error_observed","preflight_not_run_pipeline_error_observed",
  "preflight_not_run_no_workflows","preflight_not_run_workflows_observed",
  "preflight_not_run_diagnostic_unavailable",
  ...Array.from(new Set(PREFLIGHT_FAILURES.values()),v=>"preflight_not_run_diagnostic_"+v)
]);
export function isPreflightDiagnosticStatus(value){return PREFLIGHT_DIAGNOSTICS.has(value);}
function classifyPreflightFailure(error){
  const category=error instanceof Error?PREFLIGHT_FAILURES.get(error.message):undefined;
  return "preflight_not_run_diagnostic_"+(category??"unavailable");
}
export async function observePreflightNotRun({run,readPipeline,readValues,readWorkflows}){
  if(!rec(run)||run.providerPhase!=="ended"||run.status!=="not_run"||
    !SHA.test(run.commitSha??"")||typeof run.id!=="string"||!UUID.test(run.id)||
    typeof run.branch!=="string"||!/^diagnostics\/forge-source-preflight-[0-9]{8}$/.test(run.branch))
    throw Error("Invalid preflight diagnostic scope.");
  const pipeline=await readPipeline(run.id);
  const {opaque,vcs}=legacyIdentity(run,pipeline);
  const needsValues=opaque||missing(vcs.branch)||missing(vcs.revision);
  const values=needsValues?await readValues(run.id):undefined;
  if(verifyLegacyRunRevision(run,pipeline,values)!==run.commitSha)throw Error("Preflight diagnostic revision mismatch.");
  if(!Array.isArray(pipeline.errors)||pipeline.errors.length>100||
     pipeline.errors.some(e=>!rec(e)||typeof e.type!=="string"))throw Error("Invalid preflight error metadata.");
  if(pipeline.errors.some(e=>["config","config-deprecated-syntax","config-fetch"].includes(e.type)))return "preflight_not_run_config_error_observed";
  if(pipeline.errors.length)return "preflight_not_run_pipeline_error_observed";
  const page=await readWorkflows(run.id);
  if(!rec(page)||!Array.isArray(page.items)||page.items.length>100||
     !Object.prototype.hasOwnProperty.call(page,"next_page_token")||
     !(page.next_page_token===null||(typeof page.next_page_token==="string"&&page.next_page_token.length>0&&page.next_page_token.length<=2048)))
    throw Error("Invalid preflight workflow page.");
  const seen=new Set();
  for(const w of page.items){
    if(!rec(w)||w.pipeline_id!==run.id||typeof w.id!=="string"||!UUID.test(w.id)||seen.has(w.id))
      throw Error("Invalid preflight workflow identity.");
    seen.add(w.id);
  }
  if(seen.size)return "preflight_not_run_workflows_observed";
  return page.next_page_token===null?"preflight_not_run_no_workflows":"preflight_not_run_diagnostic_pagination_unverified";
}
export async function enrichPilotRuns({config,now,data,readLegacy,readValues,verified}) {
  const pilot=parsePilot(config,now);
  if(!pilot||!rec(data)||data.project?.id!=="znect-build"||data.project?.provider!=="circleci"||
    data.response_truncated===true||!Array.isArray(data.runs)||data.runs.length>30)return data;
  const candidates=data.runs.filter(r=>rec(r)&&r.projectId==="znect-build"&&r.branch===pilot.recipe_branch&&
    !SHA.test(r.commitSha??"")&&typeof r.createdAt==="string"&&Date.parse(r.createdAt)>=Date.parse(pilot.not_before)&&
    Date.parse(r.createdAt)<Date.parse(pilot.expires_at)&&Date.parse(r.createdAt)<=now);
  if(candidates.length>3)throw Error("Legacy run lookup limit.");
  const replacements=new Map();
  for(const run of candidates){
    if(typeof run.id!=="string"||!UUID.test(run.id)||replacements.has(run.id))throw Error("Legacy run identity mismatch.");
    const pipeline=await readLegacy(run.id);
    const {opaque,vcs}=legacyIdentity(run,pipeline);
    const needsValues=opaque||missing(vcs.branch)||missing(vcs.revision);
    const values=needsValues&&typeof readValues==="function"?await readValues(run.id):undefined;
    const revision=verifyLegacyRunRevision(run,pipeline,values);
    const resolved={...run,commitSha:revision};
    replacements.set(run.id,resolved);
    verified.set(run.id,{revision,branch:run.branch});
  }
  return {...data,runs:data.runs.map(r=>replacements.get(r.id)??r)};
}
export function bindDiagnosticRevision(data,runId,verified){
  const evidence=verified.get(runId);
  if(!evidence)return data;
  if(!rec(data)||data.project?.id!=="znect-build"||data.connection?.id!=="circleci-main"||
    data.run?.id!==runId||data.run?.projectId!=="znect-build"||data.response_truncated===true||
    (data.run.branch!==undefined&&data.run.branch!==evidence.branch))
    throw Error("Legacy run identity mismatch.");
  corroborateRevision(data.run.commitSha,evidence.revision);
  return {...data,run:{...data.run,commitSha:evidence.revision,branch:evidence.branch}};
}
