// Optional, host-configured private diagnostic export. No project names or destinations are compiled into this module.
import {createHash} from "node:crypto";
import {validProductBinding,validProductRequest,conflictingProductBindings,productReceipt,matchesProductReceipt,apiBindingFor,verifyApiRequestParameters} from "./relay-product-identity.mjs";
import {parseSealedGrant,selectSealedGrant,sessionReportRequestId,validateSealedSessionPolicy,collectSealedReport,sealReport,checkSealedEnvelope,sealedPolicyDigest,deriveOwnerRecipeEnrollmentSession} from "./sealed-relay.mjs";
import {publishMultipart,validateMultipartEnvelope} from "./sealed-relay-v2.mjs";
const ID=/^[a-z0-9][a-z0-9-]{1,62}$/;
const REQ=/^[a-z0-9][a-z0-9-]{7,79}$/;
const SHA=/^[a-f0-9]{40}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TERMINAL=new Set(["success","succeeded","failed","failure","canceled","cancelled","not_run"]);
const rec=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,required,optional=[])=>rec(x)&&required.every(k=>Object.hasOwn(x,k))&&Object.keys(x).every(k=>required.includes(k)||optional.includes(k));
const matches=(pattern,x)=>typeof x==="string"&&pattern.test(x);
const repo=x=>typeof x==="string"&&x.length<=200&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(x)&&x.split("/").every(s=>s!=="."&&s!=="..");
const branch=x=>typeof x==="string"&&x.length<=255&&/^[A-Za-z0-9._/-]+$/.test(x)&&!x.includes("..")&&!x.endsWith(".")&&x.split("/").every(s=>s&&!s.startsWith(".")&&!s.endsWith(".lock")&&!s.startsWith("-"));
const prefix=x=>typeof x==="string"&&x.endsWith("/")&&branch(x.slice(0,-1));
const fail=()=>{throw Error("Invalid configured relay policy or request.");};
const bytes=s=>new TextEncoder().encode(s);
function parse(raw,limit){if(typeof raw!=="string"||bytes(raw).length>limit)fail();try{return JSON.parse(raw);}catch{fail();}}
const validDestination=d=>exact(d,["repository","branch"])&&repo(d.repository)&&branch(d.branch)&&!["main","master"].includes(d.branch);
const destinationKey=d=>d.repository.toLowerCase()+":"+d.branch;
function branchOverlap(a,b){
 return (a.branches??[]).some(x=>(b.branches??[]).includes(x)||b.branch_prefixes.some(p=>x.startsWith(p)))||
   (b.branches??[]).some(x=>a.branch_prefixes.some(p=>x.startsWith(p)))||
   a.branch_prefixes.some(x=>b.branch_prefixes.some(y=>x.startsWith(y)||y.startsWith(x)));
}
export function parseRelayPolicy(raw){
 const p=parse(raw,65536);
 if(!exact(p,["version","destination","routes"],["report_destinations"])||p.version!==1||!validDestination(p.destination)||
    !Array.isArray(p.routes)||p.routes.length<1||p.routes.length>200)fail();
 const destinations=new Map(),destinationKeys=new Set([destinationKey(p.destination)]);
 if(p.report_destinations!==undefined){
  if(!Array.isArray(p.report_destinations)||p.report_destinations.length>200)fail();
  for(const entry of p.report_destinations){
   if(!exact(entry,["id","repository","branch"])||!matches(ID,entry.id)||destinations.has(entry.id)||
      !validDestination({repository:entry.repository,branch:entry.branch})||destinationKeys.has(destinationKey(entry)))fail();
   destinations.set(entry.id,entry);destinationKeys.add(destinationKey(entry));
  }
 }
 const seen=new Set();
 for(const x of p.routes){
  if(!exact(x,["id","project_id","connection_id","recipe_repository","targets","branch_prefixes"],["mode","branches","destination_id","product","recipe_bindings","api_bindings"])||!validProductBinding(x)||
     !matches(ID,x.id)||!matches(ID,x.project_id)||!matches(ID,x.connection_id)||!repo(x.recipe_repository)||seen.has(x.id)||
     !Array.isArray(x.targets)||x.targets.length<1||x.targets.length>20||x.targets.some(t=>!matches(ID,t))||new Set(x.targets).size!==x.targets.length||
     !Array.isArray(x.branch_prefixes)||x.branch_prefixes.length>20||x.branch_prefixes.some(t=>!prefix(t))||
     (x.branches!==undefined&&(!Array.isArray(x.branches)||x.branches.length>20||x.branches.some(t=>!branch(t))))||
     (x.branch_prefixes.length===0&&!(x.branches?.length))||
     (x.mode!==undefined&&!["strict","observed"].includes(x.mode))||
     (x.destination_id!==undefined&&(!matches(ID,x.destination_id)||!destinations.has(x.destination_id))))fail();
  seen.add(x.id);
 }
 // Targets are operator labels, not observed provider identities. Two routes on
 // the same CI connection may not export overlapping branches to different sinks.
 for(let i=0;i<p.routes.length;i++)for(let j=i+1;j<p.routes.length;j++){
  const a=p.routes[i],b=p.routes[j];
  if(a.project_id===b.project_id&&a.connection_id===b.connection_id&&branchOverlap(a,b)&&(a.destination_id!==b.destination_id||conflictingProductBindings(a,b)))fail();
 }
 return p;
}
export function parseRelayRequest(raw,policy,now){
 const q=parse(raw,4096);
 if(!Number.isFinite(now)||!exact(q,["version","request_id","route_id","target","recipe_sha","recipe_branch","not_before","expires_at"],["run_id","source_sha","product_id","source_repository","source_ref","source_path","build_request_id","sealed_session_id"])||
   q.version!==1||!matches(REQ,q.request_id)||!matches(ID,q.route_id)||!matches(ID,q.target)||!matches(SHA,q.recipe_sha)||!branch(q.recipe_branch)||
   (q.run_id!==undefined&&!matches(UUID,q.run_id))||(q.source_sha!==undefined&&!matches(SHA,q.source_sha))||(q.sealed_session_id!==undefined&&(!matches(REQ,q.sealed_session_id)||!matches(UUID,q.run_id))))fail();
 const route=policy.routes.find(x=>x.id===q.route_id);
 if(!route||!validProductRequest(route,q)||!route.targets.includes(q.target)||!(route.branch_prefixes.some(x=>q.recipe_branch.startsWith(x))||route.branches?.includes(q.recipe_branch)))fail();
 const start=Date.parse(q.not_before),end=Date.parse(q.expires_at);
 if(typeof q.not_before!=="string"||typeof q.expires_at!=="string"||!Number.isFinite(start)||!Number.isFinite(end)||
   new Date(start).toISOString()!==q.not_before||new Date(end).toISOString()!==q.expires_at||end<=start||end-start>86400000)fail();
 return now<start||now>=end?null:{request:q,route,start,end,destination:route.destination_id===undefined?policy.destination:policy.report_destinations.find(d=>d.id===route.destination_id)};
}
// Optional host-only, time-bounded authority for one additional sealed report.
// The stored policy remains authoritative for the registered provider, base route and
// destinations. No caller-supplied policy, publisher, or credential can be selected.
export function prepareOneShotRelayRequest(raw,policy,grant,oneShotScopeRaw,now){
 const ordinary=()=>({ctx:parseRelayRequest(raw,policy,now),policy,oneShot:false});
 if(oneShotScopeRaw===undefined)return ordinary();
 const deny=()=>{throw Error("sealed_one_shot_scope_rejected");};
 const scope=parse(oneShotScopeRaw,8192);
 const fields=["version","request_id","route_id","target","recipe_sha","recipe_branch","source_sha","product_id","source_repository","source_ref","not_before","expires_at","run_id"];
 if(!exact(scope,["version","kind","issued_at","publisher","project_id","connection_id","recipe_repository","inbox_repository","inbox_branch","destination_repository","destination_branch","bridge_origin","recipient_sha256","request"])||
    scope.version!==1||scope.kind!=="sealed_private_one_shot"||scope.publisher!=="configured_private_contents"||
    !exact(scope.request,fields,["source_path"])||scope.request.version!==1||!matches(REQ,scope.request.request_id))deny();
 const q=parse(raw,4096);
 if(q?.request_id!==scope.request.request_id)return ordinary();
 // This request must never fall back to compact diagnostics or a different grant.
 if(!exact(q,fields,["source_path"])||Object.keys(q).length!==Object.keys(scope.request).length||
    Object.keys(q).some(k=>!Object.hasOwn(scope.request,k)||q[k]!==scope.request[k]))deny();
 const issued=Date.parse(scope.issued_at),end=Date.parse(q.expires_at);
 if(typeof scope.issued_at!=="string"||!Number.isFinite(issued)||new Date(issued).toISOString()!==scope.issued_at||
    !Number.isFinite(now)||!Number.isFinite(end)||issued<Date.parse(q.not_before)||now<issued||now>=end||end-issued>15*60*1000)deny();
 if(grant?.schema_version!==2||["request_id","route_id","run_id","product_id","recipe_sha","source_sha","expires_at"].some(k=>grant[k]!==q[k])||
    grant.destination_repository!==scope.destination_repository||grant.destination_branch!==scope.destination_branch||
    grant.bridge_origin!==scope.bridge_origin||grant.recipient_sha256!==scope.recipient_sha256||!matches(/^[a-f0-9]{64}$/,scope.recipient_sha256))deny();
 const baseline=parseRelayPolicy(JSON.stringify(policy));
 const route=baseline.routes.find(r=>r.id===q.route_id);
 if(!route||route.mode!=="strict"||!Array.isArray(route.recipe_bindings)||!route.recipe_bindings.length||
    route.branch_prefixes.length!==0||route.branches?.length!==1||route.branches[0]!==q.recipe_branch||
    route.project_id!==scope.project_id||route.connection_id!==scope.connection_id||route.recipe_repository!==scope.recipe_repository||
    baseline.destination.repository!==scope.inbox_repository||baseline.destination.branch!==scope.inbox_branch)deny();
 const destination=route.destination_id===undefined?baseline.destination:baseline.report_destinations.find(d=>d.id===route.destination_id);
 if(!destination||destination.repository!==scope.destination_repository||destination.branch!==scope.destination_branch||
    route.api_bindings?.some(b=>b.recipe_sha===q.recipe_sha))deny();
 const pin={recipe_sha:q.recipe_sha,source_sha:q.source_sha,target:q.target,product:{id:q.product_id,repository:q.source_repository,source_ref:q.source_ref,...(Object.hasOwn(q,"source_path")?{source_path:q.source_path}:{})}};
 const prior=route.recipe_bindings.filter(b=>b.recipe_sha===pin.recipe_sha);
 if(prior.length>1||prior.length===1&&(prior[0].source_sha!==pin.source_sha||prior[0].target!==pin.target||
    Object.keys(prior[0].product).length!==Object.keys(pin.product).length||Object.keys(pin.product).some(k=>!Object.hasOwn(prior[0].product,k)||prior[0].product[k]!==pin.product[k])))deny();
 const selected=prior.length?route:{...route,targets:route.targets.includes(pin.target)?route.targets:[...route.targets,pin.target],recipe_bindings:[...route.recipe_bindings,pin]};
 const effective=parseRelayPolicy(JSON.stringify({...baseline,routes:baseline.routes.map(r=>r.id===route.id?selected:r)}));
 const ctx=parseRelayRequest(raw,effective,now);
 if(!ctx)deny();
 return {ctx,policy:effective,oneShot:true};
}

function scopeOK(d,r){return rec(d)&&d.project?.id===r.project_id&&d.project?.provider==="circleci"&&d.response_truncated!==true;}
function inWindow(run,ctx,now){const t=Date.parse(run?.createdAt);return Number.isFinite(t)&&t>=ctx.start&&t<ctx.end&&t<=now;}
function corroborates(value,full){return value===undefined||value===null||value===""||(typeof value==="string"&&/^[a-f0-9]{7,40}$/i.test(value)&&full.startsWith(value.toLowerCase()));}
export function verifyConfiguredRevision({run,pipeline,values,route,projectSlug,request}){
 if(!matches(UUID,run?.id)||run.projectId!==route.project_id||pipeline?.id!==run.id||
    typeof pipeline.project_slug!=="string"||typeof projectSlug!=="string")throw Error("Configured relay provider identity mismatch.");
 const named=/^(?:gh|github)\//i.test(projectSlug);
 const norm=x=>x.toLowerCase().replace(/^github\//,"gh/");
 if(named?norm(pipeline.project_slug)!==norm(projectSlug):pipeline.project_slug!==projectSlug)throw Error("Configured relay provider identity mismatch.");
 if(named&&norm(projectSlug)!=="gh/"+route.recipe_repository.toLowerCase())throw Error("Configured relay provider identity mismatch.");
 const vcs=pipeline.vcs??{};
 if(!rec(vcs)||(vcs.branch!==undefined&&vcs.branch!==run.branch)||(vcs.revision!==undefined&&!matches(/^[a-f0-9]{40}$/i,vcs.revision)))throw Error("Configured relay provider identity mismatch.");
 let full=typeof vcs.revision==="string"?vcs.revision.toLowerCase():undefined;
 if(!named||!full||vcs.branch===undefined){
  if(!rec(values)||values["pipeline.id"]!==run.id||
     typeof values["pipeline.git.repo_owner"]!=="string"||typeof values["pipeline.git.repo_name"]!=="string"||
     (values["pipeline.git.repo_owner"]+"/"+values["pipeline.git.repo_name"]).toLowerCase()!==route.recipe_repository.toLowerCase()||
     values["pipeline.git.branch"]!==run.branch||!matches(/^[a-f0-9]{40}$/i,values["pipeline.git.revision"]))throw Error("Configured relay provider identity mismatch.");
  const observed=values["pipeline.git.revision"].toLowerCase();
  if(full&&full!==observed)throw Error("Configured relay provider identity mismatch.");
  full=observed;
 }
 if(!full||!corroborates(run.commitSha,full))throw Error("Configured relay provider identity mismatch.");
 if(request&&apiBindingFor(route,request)){
  if(full!==request.recipe_sha||!verifyApiRequestParameters(route,request,pipeline))throw Error("Configured relay API parameters unverified.");
  return {revision:full,api_request_verified:true};
 }
 return full;
}
export async function selectConfiguredRun(ctx,now,data,resolveRevision){
 const {request:q,route:r}=ctx;
 if(!scopeOK(data,r)||!Array.isArray(data.runs)||data.runs.length>30)throw Error("Configured relay run list invalid.");
 // Shared-branch pins require independent provider revision resolution, not a catalog hint.
 if((r.recipe_bindings!==undefined||r.api_bindings!==undefined)&&typeof resolveRevision!=="function")return {status:"missing_revision"};
 const candidates=data.runs.filter(run=>rec(run)&&run.projectId===r.project_id&&run.branch===q.recipe_branch&&inWindow(run,ctx,now)&&(!q.run_id||q.run_id===run.id));
 if(candidates.length>3||new Set(candidates.map(x=>x.id)).size!==candidates.length||candidates.some(x=>!matches(UUID,x.id)))return {status:"ambiguous_run"};
 const exactRuns=[];
 for(const run of candidates){
  let revision=typeof run.commitSha==="string"&&/^[a-f0-9]{40}$/i.test(run.commitSha)?run.commitSha.toLowerCase():null;
  if(typeof resolveRevision==="function"){
   const observed=await resolveRevision(run,r,q);
   const api=apiBindingFor(r,q);
   const resolved=api&&exact(observed,["revision","api_request_verified"])&&observed.api_request_verified===true?observed.revision:!api?observed:null;
   if(!matches(SHA,resolved)||!corroborates(run.commitSha,resolved)||(revision&&revision!==resolved))throw Error("Configured relay provider identity mismatch.");
   revision=resolved;
  }else if(!revision)return {status:"missing_revision"};
  if(revision===q.recipe_sha)exactRuns.push({...run,commitSha:revision,...(apiBindingFor(r,q)?{api_request_verified:true}:{})});
 }
 if(exactRuns.length!==1)return {status:exactRuns.length?"ambiguous_run":candidates.length?"revision_mismatch":"awaiting_run"};
 const run=exactRuns[0];
 return run.providerPhase==="ended"&&TERMINAL.has(run.status)?{status:"ready",run}:{status:"awaiting_terminal"};
}
/** Offline preparation only. Inputs must come from the trusted operator and authenticated provider reads.
 * Re-checks their mutual consistency, not their authenticity; scheduler independently re-reads the run.
 * Does not authorize a build, publish an inbox, discover a product, or verify executed source code.
 */
export async function prepareRelayRequest(policyRaw,intentRaw,receiptRaw,now){
 const policy=parseRelayPolicy(policyRaw),intent=parse(intentRaw,4096),receipt=parse(receiptRaw,65536);
 if(!Number.isFinite(now)||!exact(intent,["request_id","route_id","target","recipe_sha","recipe_branch","run_id","expires_at"],["source_sha","product_id","source_repository","source_ref","source_path","build_request_id","sealed_session_id"])||
    !matches(UUID,intent.run_id)||!exact(receipt,["project","connection","project_slug","run","pipeline"],["values"]))fail();
 const route=policy.routes.find(x=>x.id===intent.route_id);
 if(!route||!scopeOK(receipt,route)||receipt.connection?.id!==route.connection_id||
    receipt.run?.id!==intent.run_id||receipt.run?.projectId!==route.project_id||receipt.run?.branch!==intent.recipe_branch||
    typeof receipt.run.createdAt!=="string")fail();
 const created=Date.parse(receipt.run.createdAt);
 if(!Number.isFinite(created)||created>now)fail();
 const request={version:1,...intent,not_before:new Date(created).toISOString()};
 const ctx=parseRelayRequest(JSON.stringify(request),policy,now);
 if(!ctx)throw Error("Configured relay request outside window.");
 const selected=await selectConfiguredRun(ctx,now,{project:receipt.project,runs:[receipt.run]},(run,r,request)=>verifyConfiguredRevision({run,pipeline:receipt.pipeline,values:receipt.values,route:r,projectSlug:receipt.project_slug,request}));
 if(selected.status!=="ready")throw Error("Configured relay receipt not ready.");
 return request;
}
// Trusted operator helper: derive product/ref/revisions from an already approved
// recipe pin, not caller labels. All provider records are independently read;
// the scheduled relay will corroborate them again. No writes or grants here.
export async function prepareSessionRelayRequest(policyRaw,sessionRaw,selectionRaw,receiptRaw,now){
 const policy=parseRelayPolicy(policyRaw),g=parseSealedGrant(sessionRaw),selection=parse(selectionRaw,4096),receipt=parse(receiptRaw,65536);
 if(!g||g.schema_version!==3||!Number.isFinite(now)||!exact(selection,["route_id","recipe_sha","run_id"])||!matches(ID,selection.route_id)||!matches(SHA,selection.recipe_sha)||!matches(UUID,selection.run_id))fail();
 validateSealedSessionPolicy(g,policy);
 if(!g.bindings.some(b=>b.route_id===selection.route_id&&b.recipe_sha===selection.recipe_sha)||now<Date.parse(g.not_before)||now>=Date.parse(g.expires_at))throw Error("sealed_session_scope_rejected");
 const route=policy.routes.find(r=>r.id===selection.route_id),pin=route.recipe_bindings.find(p=>p.recipe_sha===selection.recipe_sha),created=Date.parse(receipt.run?.createdAt);
 if(!Number.isFinite(created)||created>now||receipt.connection?.provider!=="circleci")fail();
 const intent={request_id:sessionReportRequestId(g.session_id,route.id,pin.recipe_sha,selection.run_id),route_id:route.id,target:pin.target,recipe_sha:pin.recipe_sha,recipe_branch:route.branches[0],source_sha:pin.source_sha,product_id:pin.product.id,source_repository:pin.product.repository,source_ref:pin.product.source_ref,...(pin.product.source_path===undefined?{}:{source_path:pin.product.source_path}),run_id:selection.run_id,sealed_session_id:g.session_id,expires_at:new Date(Math.min(Date.parse(g.expires_at),created+86400000)).toISOString()};
 const request=await prepareRelayRequest(policyRaw,JSON.stringify(intent),receiptRaw,now),ctx=parseRelayRequest(JSON.stringify(request),policy,now);
 if(!selectSealedGrant(g,ctx,policy,now))throw Error("sealed_session_scope_rejected");return request;
}
const FIXED_CODES=new Map([
 ["PRO_BUILD_ENVIRONMENT_REJECTED","environment_rejected"],
 ["PRO_CLAIM_REJECTED","claim_rejected"],
 ["PRO_RECIPE_NOT_APPROVED","recipe_not_approved"],
 ["PRO_PIN_MISMATCH","source_pin_mismatch"],
 ["ZNECT_DIAG_CREDENTIAL_PRESENT","credential_present"],
 ["ZNECT_DIAG_SSH_CONFIGURATION","ssh_configuration_rejected"],
 ["ZNECT_DIAG_SSH_FILE","ssh_file_rejected"],
 ["ZNECT_DIAG_SSH_AGENT","ssh_agent_rejected"],
 ["ZNECT_DIAG_ENVIRONMENT_CHECK_FAILED","environment_check_failed"],
 ["ZNECT_DIAG_RECIPE_MARKER_MISSING","recipe_marker_missing"],
 ["ZNECT_DIAG_RECIPE_REVISION_MISMATCH","recipe_revision_mismatch"],
 ["ZNECT_DIAG_PIPELINE_REVISION_MISMATCH","pipeline_revision_mismatch"],
 ["ZNECT_DIAG_PYTHON_MISSING","python_missing"],
 ["ZNECT_DIAG_NODE_MISSING","node_missing"],
 ["ZNECT_DIAG_NODE_VERSION_MISMATCH","node_version_mismatch"],
 ["ZNECT_DIAG_NPM_MISSING","npm_missing"],
 ["ZNECT_DIAG_NPM_VERSION_MISMATCH","npm_version_mismatch"],
 ["ZNECT_DIAG_GIT_MISSING","git_missing"],
 ["ZNECT_DIAG_BASH_MISSING","bash_missing"],
 ["ZNECT_DIAG_CHECKSUM_TOOL_MISSING","checksum_tool_missing"],
 ["ZNECT_DIAG_LOCKFILE_RESOLUTION_FAILED","lockfile_resolution_failed"],
 ["ZNECT_DIAG_DEPENDENCY_INSTALL_FAILED","dependency_install_failed"],
 ["ZNECT_DIAG_LOCKFILE_CHANGED","lockfile_changed"],
 ["ZNECT_DIAG_PROJECT_CHECK_FAILED","project_check_failed"],
 ["ZNECT_DIAG_PROJECT_TEST_FAILED","project_test_failed"],
 ["ZNECT_DIAG_WRANGLER_VERSION_MISMATCH","wrangler_version_mismatch"],
 ["ZNECT_DIAG_WORKER_DRY_RUN_FAILED","worker_dry_run_failed"],
 ["ZNECT_DIAG_BUNDLE_MISSING","bundle_missing"],
 ["CENTRAL_EXECUTION_GATE_CLOSED","execution_gate_closed"],["SOURCE_TOKEN_MISSING","credential_missing"],
 ["SOURCE_TOKEN_FORMAT_INVALID","credential_invalid"],["REPOSITORY_HTTP_404","repository_inaccessible"],
 ["REPOSITORY_HTTP_401","authentication_failed"],["REPOSITORY_HTTP_403","authorization_failed"],
 ["SOURCE_REF_IDENTITY_MISMATCH","revision_mismatch"],["COMMIT_IDENTITY_MISMATCH","revision_mismatch"],
 ["GIT_SHA_MISMATCH","revision_mismatch"],["GIT_AUTH_REJECTED","authentication_failed"],
 ["GIT_REPOSITORY_NOT_FOUND","repository_inaccessible"],["GIT_OBJECT_UNAVAILABLE","git_object_unavailable"],
 ["GIT_TRANSPORT_OR_TOOL_ERROR","git_transport_failed"],["WRONG_BRANCH","branch_mismatch"],
 ["REQUEST_IDENTITY_MISMATCH","request_identity_mismatch"],["GIT_INIT_FAILED","git_local_failure"]
]);
// Fixed diagnostics from the independently scoped job-summary read. These
// are transport/detail failures, not diagnoses inferred from build logs.
const JOB_DETAIL_CODES=new Set(["job_provider_rate_limit","job_detail_identity",
 "job_project_ownership","job_workflow_ownership","job_step_shape","job_execution_shape",
 "job_execution_index","job_execution_steps","job_execution_limit","job_execution_array_entries",
 "job_execution_object_keys","job_execution_outer_type","job_provider_not_found","job_provider_auth",
 "job_provider_budget","job_detail_unavailable","job_outcome_changed"]);
const PATTERNS=[
 [/\b(?:EAI_AGAIN|ENOTFOUND)\b|could not resolve host/i,"dns_failed"],
 [/\b(?:ECONNRESET|ETIMEDOUT|ECONNREFUSED)\b/i,"network_failed"],
 [/certificate verify failed|SSL certificate problem/i,"tls_failed"],
 [/fatal:.*repository.*not found/i,"repository_inaccessible"],
 [/authentication failed|permission denied \(publickey\)/i,"authentication_failed"],
 [/npm (?:ERR!|error) code ERESOLVE|could not resolve dependency/i,"dependency_resolution_failed"],
 [/\berror TS[0-9]{4,5}:/,"typescript_compile_error"],
 [/unresolved reference|cannot find symbol|type mismatch|syntax error/i,"compile_error"],
 [/outofmemoryerror|heap out of memory/i,"out_of_memory"],
 [/manifest merger failed|resource linking failed/i,"resource_error"],
 [/tests failed|failed tests/i,"tests_failed"],
 [/lint found errors/i,"lint_failed"]
];
const num=x=>Number.isSafeInteger(x)&&x>=0&&x<=1000000?x:null;
const status=x=>["success","succeeded","failed","failure","canceled","cancelled","not_run","running","queued","unknown"].includes(x)?x:"unknown";
const sourceStatus=x=>["available","partial","unavailable","empty","none_found","not_applicable"].includes(x)?x:"unavailable";
function logCodes(logs,steps){
 const codes=new Set();let inspected=false,limited=false,sourceIncomplete=!Array.isArray(logs)||logs.length===0;
 const rows=Array.isArray(logs)?logs.slice(0,3):[];
 const coordinate=(execution,step)=>num(execution)===null||num(step)===null?null:JSON.stringify([execution,step]);
 const coordinates=new Set(steps.map(s=>coordinate(s.execution,s.step)).filter(k=>k!==null));
 // Current diagnostics attach both coordinates. Preserve wholly historical
 // coordinate-free rows, but never mix their unbound evidence into a modern
 // inventory or derive error codes from unrelated/duplicate failed actions.
 const modern=rows.some(row=>rec(row)&&(Object.hasOwn(row,"step_num")||Object.hasOwn(row,"execution")));
 let usable=rows;
 if(modern){
  const counts=new Map();
  for(const row of rows){const key=coordinate(row?.execution,row?.step_num);counts.set(key,(counts.get(key)??0)+1);}
  usable=rows.filter(row=>{
   const key=coordinate(row?.execution,row?.step_num);
   return key!==null&&coordinates.has(key)&&counts.get(key)===1;
  });
  if(usable.length!==rows.length||usable.length!==steps.length||coordinates.size!==steps.length)sourceIncomplete=true;
 }else if(rows.length!==steps.length)sourceIncomplete=true;
 for(const entry of usable){
  const annotated=rec(entry)&&(Object.hasOwn(entry,"stdout_status")||Object.hasOwn(entry,"stderr_status"));
  for(const key of ["stdout","stderr"]){
   const raw=entry?.[key],source=entry?.[key+"_status"];
   // Modern rows describe both streams explicitly. A missing, unsupported or
   // unavailable stream cannot be treated as available just because the
   // aggregate envelope says so. Entirely unannotated legacy rows are kept.
   if(annotated){
    if(source!=="available"&&source!=="partial"||typeof raw!=="string"){sourceIncomplete=true;continue;}
    if(source==="partial")sourceIncomplete=true;
   }else if(typeof raw!=="string"||!raw||raw==="Unable to retrieve this output stream.")continue;
   inspected=true;if(source==="partial"||raw.length>12000)limited=true;
   const marker="\n[TRUNCATED: output budget reached]";
   const content=source==="partial"&&raw.endsWith(marker)?raw.slice(0,-marker.length):raw;
   const clipped=content.slice(0,12000),cut=source==="partial"||content.length>clipped.length;
   // Match the physical line normalization used by the streaming log view.
   // Bare CR can delimit complete provider output, not just clipped prefixes.
   const lines=clipped.split(/\r\n|\n|\r/);
   // A partial last physical line is not a complete diagnostic signature.
   if(cut&&!/[\r\n]$/.test(clipped))lines.pop();
   for(const line of lines){
    if(line.length>1500){limited=true;continue;}
    const code=FIXED_CODES.get(line.trim())??PATTERNS.find(([re])=>re.test(line))?.[1];
    if(code)codes.add(code);
   }
  }
 }
 if(Array.isArray(logs)&&logs.length>3)limited=true;
 return {codes:[...codes],inspected,limited,sourceIncomplete};
}
// Only the trusted runtime may signal transport unavailability. Never downgrade an
// identity/malformed-envelope failure into an apparently valid diagnostic report.
const DIAGNOSTIC_ERRORS=new Set(["rate_limited","access_denied","resource_unavailable","response_limit","provider_unavailable","network_failed","diagnostics_run_ownership","diagnostics_run_ownership_limit","diagnostics_run_detail_identity","diagnostics_workflow_ownership","diagnostics_legacy_workflows_malformed","diagnostics_legacy_workflows_identity","diagnostics_legacy_workflows_limit","diagnostics_legacy_workflows_pagination","diagnostics_legacy_workflows_invalid_items","diagnostics_legacy_workflows_missing_cursor","diagnostics_legacy_workflows_empty_cursor","diagnostics_legacy_workflows_invalid_cursor","diagnostics_legacy_workflows_cursor_limit","diagnostics_legacy_workflows_repeated_cursor","diagnostics_legacy_workflows_unavailable","diagnostics_resource_not_found","diagnostics_provider_authentication","diagnostics_provider_authorization","diagnostics_run_pagination","diagnostics_workflows_pagination","diagnostics_processing_pagination","diagnostics_network_budget","diagnostics_run_failed","diagnostics_workflows_failed","diagnostics_processing_failed"]);
export class ConfiguredDiagnosticUnavailable extends Error {
 constructor(code){super("Configured diagnostic unavailable.");this.code=DIAGNOSTIC_ERRORS.has(code)?code:"provider_unavailable";}
}
function reportIdentity(ctx,run){
 const {request:q,route:r}=ctx;
 if(!matches(UUID,run?.id)||run.projectId!==r.project_id||run.commitSha!==q.recipe_sha||run.branch!==q.recipe_branch||run.providerPhase!=="ended"||!TERMINAL.has(run.status)||q.run_id&&q.run_id!==run.id)
   throw Error("Configured relay diagnostic identity mismatch.");
 if(apiBindingFor(r,q)&&run.api_request_verified!==true)throw Error("Configured relay API parameters unverified.");
 return {schema_version:2,kind:"configured_ci_diagnostic",request_id:q.request_id,route_id:r.id,target:q.target,project_id:r.project_id,connection_id:r.connection_id,
  ...(r.destination_id===undefined?{}:{report_destination_id:r.destination_id}),
  ...productReceipt(r,q),
  ...(apiBindingFor(r,q)?{api_request_verified:true}:{}),
  recipe_repository:r.recipe_repository,recipe_sha:q.recipe_sha,recipe_branch:q.recipe_branch,requested_source_sha:q.source_sha??null,
  run_id:run.id,status:status(run.status),provider_phase:"ended",data_trust:"untrusted_ci_output",source_sha_verified:false,provenance_verified:false,raw_logs_included:false,read_only_circleci:true};
}
export function buildConfiguredReport(ctx,run,data){
 const {request:q,route:r}=ctx;
 if(!scopeOK(data,r)||data.connection?.id!==r.connection_id||(data.connection?.provider!==undefined&&data.connection.provider!=="circleci")||data.data_trust!=="untrusted_ci_output"||
    data.run?.id!==run.id||data.run?.projectId!==r.project_id||!corroborates(data.run.commitSha,q.recipe_sha)||
    (data.run.branch!==undefined&&data.run.branch!==q.recipe_branch)||data.run.providerPhase!=="ended"||data.run.status!==run.status||
    run.commitSha!==q.recipe_sha||run.branch!==q.recipe_branch||run.providerPhase!=="ended"||!TERMINAL.has(run.status)||
    !Array.isArray(data.workflows)||data.workflows.length>5)throw Error("Configured relay diagnostic identity mismatch.");
 // An explicitly observed recovery can return HTTP 200 yet contain no
 // independently verified workflow. Preserve the existing unavailable-report
 // contract, not an apparently useful partial report with no cause.
 if(data.workflows_status==="unavailable"){
  if(r.mode!=="observed"||data.diagnostics_mode!=="observed"||data.workflows.length!==0||
     data.diagnostics_summary?.incomplete!==true||
     data.workflows_error?.code!=="diagnostics_legacy_workflows_pagination"||
     data.workflows_error?.reason!=="missing_cursor"||
     Object.hasOwn(data,"successful_test_observations")&&
       (!validSuccessfulObservations({...reportIdentity(ctx,run),workflows:[],successful_test_observations:data.successful_test_observations})||
        data.successful_test_observations.records.length!==0||
        data.successful_test_observations.inventory_incomplete!==true))
    throw Error("Configured relay unavailable observation invalid.");
  return {...reportIdentity(ctx,run),diagnostics_status:"unavailable",diagnostics_partial:true,
    diagnostics_error:"diagnostics_legacy_workflows_missing_cursor",workflows:[]};
 }
 let partial=data.diagnostics_summary?.incomplete!==false||data.diagnostics_mode==="observed"||data.workflows_status==="partial"||data.network_budget?.limit_reached===true;
 const wids=new Set(),jids=new Set(),workflows=[];
 for(const w of data.workflows){
  if(!matches(UUID,w?.workflow?.id)||w.workflow.runId!==run.id||wids.has(w.workflow.id)||!Array.isArray(w.failed_jobs)||w.failed_jobs.length>3)throw Error("Configured relay workflow identity mismatch.");
  wids.add(w.workflow.id);const jobs=[];
  if(w.jobs_status==="partial"||w.jobs_status==="unavailable"||w.jobs_truncated!==false||w.failed_jobs_observed!==w.failed_jobs.length||num(w.jobs_inspected)===null)partial=true;
  for(const item of w.failed_jobs){
   const j=item?.job;
   if(!matches(UUID,j?.id)||jids.has(j.id)||j.projectId!==r.project_id||j.runId!==run.id||j.workflowId!==w.workflow.id)throw Error("Configured relay job identity mismatch.");
   jids.add(j.id);
   if(item.diagnostics_status==="unavailable"){
    // The verified job summary is retained; no details or log evidence can
    // be attributed to an unsuccessful detail lookup.
    if(["failed_steps","failed_step_logs","test_summary"].some(key=>Object.hasOwn(item,key)))
      throw Error("Configured relay unavailable job detail contradictory.");
    const code=JOB_DETAIL_CODES.has(item.job_detail_status)?item.job_detail_status:"job_detail_unavailable";
    partial=true;
    jobs.push({id:j.id,status:status(j.status),failed_steps:[],error_codes:[code],logs_inspected:false,logs_status:"unavailable",tests:null});
    continue;
   }
   const steps=[];
   for(const step of Array.isArray(item.failed_steps)?item.failed_steps.slice(0,40):[]){
    if(!Array.isArray(step.actions)){partial=true;continue;}
    if(step.actions.length>20)partial=true;
    for(const action of step.actions.slice(0,20))steps.push({execution:num(step.execution),step:num(action?.stepNumber),exit_code:Number.isInteger(action?.exitCode)&&Math.abs(action.exitCode)<=255?action.exitCode:null});
   }
   if((item.failed_steps?.length??0)>40||steps.length>40||!Array.isArray(item.failed_steps)||steps.some(s=>s.execution===null||s.step===null))partial=true;
   const logs=logCodes(item.failed_step_logs,steps);
   if(!logs.inspected||logs.limited||logs.sourceIncomplete||item.diagnostics_status==="unavailable"||item.failed_step_logs_status!=="available")partial=true;
   const declaredLogsStatus=sourceStatus(item.failed_step_logs_status);
   const logsStatus=logs.sourceIncomplete&&["available","partial"].includes(declaredLogsStatus)?
    (logs.inspected?"partial":"unavailable"):declaredLogsStatus;
   const t=item.test_summary;
   if(t?.count_scope==="observed_records"&&t.incomplete!==false)partial=true;
   jobs.push({id:j.id,status:status(j.status),failed_steps:steps.slice(0,40),error_codes:logs.codes,logs_inspected:logs.inspected,logs_status:logsStatus,
    tests:t?.count_scope==="observed_records"?{total:num(t.total),passed:num(t.passed),failed:num(t.failed),skipped:num(t.skipped),unknown:num(t.unknown),incomplete:t.incomplete!==false}:null});
  }
  workflows.push({id:w.workflow.id,status:status(w.workflow.status),jobs_observed:num(w.jobs_inspected),failed_jobs:jobs});
 }
 if((["failed","failure"].includes(run.status)&&jids.size===0)||(["success","succeeded"].includes(run.status)&&workflows.length===0))partial=true;
 const observations=data.successful_test_observations;
 if(observations?.inventory_incomplete===true)partial=true;
 const summary={...reportIdentity(ctx,run),diagnostics_status:partial?"partial":"available",diagnostics_partial:partial,workflows,
   ...(observations===undefined?{}:{successful_test_observations:observations})};
 if(!validSuccessfulObservations(summary))throw Error("Configured relay successful test observations invalid.");
 if(!validStoredDiagnostic(summary))throw Error("Configured relay generated report invalid.");
 return summary;
}
async function bounded(response,max){
 if(!response.body)throw Error("Configured relay missing response body.");
 const reader=response.body.getReader(),parts=[];let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max)throw Error("Configured relay response limit.");parts.push(value);}
  const all=new Uint8Array(n);let i=0;for(const p of parts){all.set(p,i);i+=p.length;}
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(all));
 }finally{try{await reader.cancel();}catch{}}
}
async function discard(response){try{await response.body?.cancel();}catch{}}
function encode(s){let binary="";const b=bytes(s);for(let i=0;i<b.length;i+=4096)binary+=String.fromCharCode(...b.subarray(i,i+4096));return btoa(binary);}
const gitBlobSha=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
async function readFile(response,path,max){
 const f=await bounded(response,max*2+8192);
 if(!rec(f)||f.type!=="file"||f.path!==path||f.encoding!=="base64"||!matches(SHA,f.sha)||!Number.isSafeInteger(f.size)||f.size<1||f.size>max||typeof f.content!=="string")throw Error("Configured relay invalid file.");
 const s=f.content.replace(/[\r\n]/g,"");
 if(s.length!==4*Math.ceil(f.size/3)||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s))throw Error("Configured relay invalid file.");
 const b=atob(s);if(b.length!==f.size||btoa(b)!==s)throw Error("Configured relay invalid file.");
 const raw=Uint8Array.from(b,c=>c.charCodeAt(0));
 // The contents response claims a Git blob object ID. Independently validate
 // its bytes before using an inbox selection or immutable report receipt. This
 // is object consistency, not a signature or proof of the author/branch.
 if(gitBlobSha(raw)!==f.sha)throw Error("Configured relay invalid file.");
 return new TextDecoder("utf-8",{fatal:true}).decode(raw);
}
// Validate the full bounded metadata schema before treating an immutable inbox
// file as delivered. Never echo untrusted extra fields or claim source provenance.
const safeStatus=x=>typeof x==="string"&&status(x)===x;
const safeSourceStatus=x=>typeof x==="string"&&sourceStatus(x)===x;
const safeNum=x=>x===null||num(x)===x&&typeof x==="number";
const SAFE_CODES=new Set([...FIXED_CODES.values(),...PATTERNS.map(([,code])=>code),...JOB_DETAIL_CODES]);
function validSuccessfulObservations(d){
 if(!Object.hasOwn(d,"successful_test_observations"))return true;
 const o=d.successful_test_observations;
 if(!["success","succeeded"].includes(d.status)||!exact(o,["source","count_scope","coverage","reads_attempted","records","inventory_incomplete"])||
    o.source!=="circleci_jsonl_only"||o.count_scope!=="observed_records"||o.coverage!=="sampled_jobs_only"||
    !Number.isInteger(o.reads_attempted)||o.reads_attempted<0||o.reads_attempted>3||
    typeof o.inventory_incomplete!=="boolean"||!Array.isArray(o.records)||o.records.length>o.reads_attempted)return false;
 const seen=new Set(),workflows=new Map(d.workflows.map(w=>[w.id,w])),failed=new Set(d.workflows.flatMap(w=>w.failed_jobs.map(j=>j.id))),sampledByWorkflow=new Map();
 for(const r of o.records){
  if(!exact(r,["workflow_id","job_id","counts"])||!matches(UUID,r.workflow_id)||!matches(UUID,r.job_id)||seen.has(r.job_id)||!workflows.has(r.workflow_id))return false;
  const w=workflows.get(r.workflow_id);
  if(failed.has(r.job_id))return false;
  const sampled=(sampledByWorkflow.get(r.workflow_id)??0)+1;sampledByWorkflow.set(r.workflow_id,sampled);
  if(w.jobs_observed!==null&&w.failed_jobs.length+sampled>w.jobs_observed)return false;
  seen.add(r.job_id);const c=r.counts;
  if(!exact(c,["total","passed","failed","skipped","unknown"])||!["total","passed","failed","skipped","unknown"].every(k=>Number.isSafeInteger(c[k])&&c[k]>=0&&c[k]<=10000)||c.total===0||c.total!==c.passed+c.failed+c.skipped+c.unknown)return false;
 }
 return true;
}
function validStoredDiagnostic(d){
 const required=["schema_version","kind","request_id","route_id","target","project_id","connection_id","recipe_repository","recipe_sha","recipe_branch","requested_source_sha","run_id","status","provider_phase","data_trust","source_sha_verified","provenance_verified","raw_logs_included","read_only_circleci","diagnostics_status","diagnostics_partial","workflows"];
 const optional=["report_destination_id","requested_product_id","requested_source_repository","requested_source_ref","requested_source_path","product_binding_kind","requested_build_request_id","api_request_verified","diagnostics_error","successful_test_observations"];
 if(!exact(d,required,optional)||!["available","partial","unavailable"].includes(d.diagnostics_status)||
    typeof d.diagnostics_partial!=="boolean"||d.diagnostics_partial!==(d.diagnostics_status!=="available")||
    !Array.isArray(d.workflows)||d.workflows.length>5)return false;
 if(d.diagnostics_status==="unavailable")return d.workflows.length===0&&DIAGNOSTIC_ERRORS.has(d.diagnostics_error)&&!Object.hasOwn(d,"successful_test_observations");
 if(Object.hasOwn(d,"diagnostics_error"))return false;
 if(!d.diagnostics_partial&&d.successful_test_observations?.inventory_incomplete===true)return false;
 const wids=new Set(),jids=new Set();
 for(const w of d.workflows){
  if(!exact(w,["id","status","jobs_observed","failed_jobs"])||!matches(UUID,w.id)||wids.has(w.id)||!safeStatus(w.status)||!safeNum(w.jobs_observed)||!Array.isArray(w.failed_jobs)||w.failed_jobs.length>3)return false;
  wids.add(w.id);
  if(w.jobs_observed===null?!d.diagnostics_partial:w.failed_jobs.length>w.jobs_observed)return false;
  for(const j of w.failed_jobs){
   if(!exact(j,["id","status","failed_steps","error_codes","logs_inspected","logs_status","tests"])||!matches(UUID,j.id)||jids.has(j.id)||!safeStatus(j.status)||!Array.isArray(j.failed_steps)||j.failed_steps.length>40||
      !Array.isArray(j.error_codes)||j.error_codes.length>SAFE_CODES.size||new Set(j.error_codes).size!==j.error_codes.length||j.error_codes.some(c=>!SAFE_CODES.has(c))||typeof j.logs_inspected!=="boolean"||!safeSourceStatus(j.logs_status))return false;
   jids.add(j.id);
   const detailFailure=j.error_codes.some(code=>JOB_DETAIL_CODES.has(code));
   // Fixed detail errors are not log evidence. Any ordinary log-derived code
   // requires inspected content; a complete receipt must not contradict its
   // own source status or hide missing observations.
   if((!d.diagnostics_partial&&(!j.logs_inspected||j.logs_status!=="available"))||
      (["unavailable","not_applicable","empty","none_found"].includes(j.logs_status)&&j.logs_inspected)||
      (!j.logs_inspected&&!detailFailure&&j.error_codes.length>0))return false;
   if(detailFailure&&
      (!d.diagnostics_partial||j.error_codes.length!==1||j.failed_steps.length!==0||
       j.logs_inspected!==false||j.logs_status!=="unavailable"||j.tests!==null))return false;
   const coordinates=new Set();
   for(const step of j.failed_steps){
    if(!exact(step,["execution","step","exit_code"])||!safeNum(step.execution)||!safeNum(step.step)||!(step.exit_code===null||Number.isInteger(step.exit_code)&&Math.abs(step.exit_code)<=255))return false;
    if(step.execution===null||step.step===null){if(!d.diagnostics_partial)return false;continue;}
    const coordinate=step.execution+":"+step.step;if(coordinates.has(coordinate))return false;coordinates.add(coordinate);
   }
   const t=j.tests;
   if(t!==null&&(!exact(t,["total","passed","failed","skipped","unknown","incomplete"])||!["total","passed","failed","skipped","unknown"].every(k=>t[k]!==null&&safeNum(t[k]))||typeof t.incomplete!=="boolean"||t.total!==t.passed+t.failed+t.skipped+t.unknown||t.incomplete&&!d.diagnostics_partial))return false;
  }
 }
 if(!d.diagnostics_partial&&((["failed","failure"].includes(d.status)&&jids.size===0)||(["success","succeeded"].includes(d.status)&&d.workflows.length===0)))return false;
 return validSuccessfulObservations(d);
}
function existingMatches(d,ctx){
 const {request:q,route:r}=ctx;
 return validStoredDiagnostic(d)&&d.schema_version===2&&d.kind==="configured_ci_diagnostic"&&d.request_id===q.request_id&&d.route_id===r.id&&d.target===q.target&&
 d.report_destination_id===r.destination_id&&d.project_id===r.project_id&&d.connection_id===r.connection_id&&d.recipe_repository===r.recipe_repository&&d.recipe_sha===q.recipe_sha&&d.recipe_branch===q.recipe_branch&&
 (apiBindingFor(r,q)?d.api_request_verified===true:!Object.hasOwn(d,'api_request_verified'))&&matchesProductReceipt(d,r,q)&&d.requested_source_sha===(q.source_sha??null)&&matches(UUID,d.run_id)&&(!q.run_id||d.run_id===q.run_id)&&TERMINAL.has(d.status)&&d.provider_phase==="ended"&&
 d.data_trust==="untrusted_ci_output"&&d.source_sha_verified===false&&d.provenance_verified===false&&d.raw_logs_included===false&&d.read_only_circleci===true&&Array.isArray(d.workflows)&&
 (d.diagnostics_status!=="unavailable"||(d.diagnostics_partial===true&&d.workflows.length===0&&DIAGNOSTIC_ERRORS.has(d.diagnostics_error)));
}
// Owner binary admission reuses the active session and the already-published
// exact sealed report. Inbox is selection only; it cannot grant access.
export function ownerArtifactSessionAvailable(policyRaw,grantRaw,origin,now){
 try{
  const policy=parseRelayPolicy(policyRaw),g=parseSealedGrant(grantRaw);
  if(g?.schema_version!==3||g.bridge_origin!==origin||!Number.isFinite(now)||now<Date.parse(g.not_before)||now>=Date.parse(g.expires_at))return false;
  validateSealedSessionPolicy(g,policy);return true;
 }catch{return false;}
}
export async function readActiveOwnerArtifactReport({policyRaw,grantRaw,origin,now,githubToken,signal,fetchImpl=fetch}){
 const deny=()=>{throw Error("owner_artifact_scope_denied");};
 if(!ownerArtifactSessionAvailable(policyRaw,grantRaw,origin,now)||typeof githubToken!=="string"||!githubToken||/[\r\n]/.test(githubToken)||!signal||signal.aborted)deny();
 const policy=parseRelayPolicy(policyRaw),g=parseSealedGrant(grantRaw);
 const call=async(destination,path)=>{
  if(signal.aborted)deny();
  const response=await fetchImpl("https://api.github.com/repos/"+destination.repository+path,{method:"GET",headers:{Authorization:"Bearer "+githubToken,Accept:"application/vnd.github+json","User-Agent":"CI-Bridge","X-GitHub-Api-Version":"2022-11-28"},redirect:"manual",credentials:"omit",cache:"no-store",signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])});
  if(response.status!==200){await discard(response);deny();}return response;
 };
 const checked=async destination=>{
  const d=await bounded(await call(destination,""),65536);
  if(typeof d.full_name!=="string"||d.full_name.toLowerCase()!==destination.repository.toLowerCase()||d.private!==true||d.visibility!=="private"||d.archived!==false||!branch(d.default_branch)||d.default_branch===destination.branch)deny();
  const b=await bounded(await call(destination,"/branches/"+encodeURIComponent(destination.branch)),65536);
  if(b.name!==destination.branch)deny();
 };
 await checked(policy.destination);
 const inbox="ci-reports/relay-request-v2.json",suffix="?ref="+encodeURIComponent(policy.destination.branch);
 const raw=await readFile(await call(policy.destination,"/contents/"+inbox+suffix),inbox,4096);
 const ctx=parseRelayRequest(raw,policy,now),grant=ctx&&selectSealedGrant(g,ctx,policy,now);
 if(!ctx||ctx.request.sealed_session_id!==g.session_id||grant?.schema_version!==2||grant.bridge_origin!==origin)deny();
 if(ctx.route.destination_id!==undefined)await checked(ctx.destination);
 const manifest="ci-reports/v2/"+ctx.route.id+"/"+ctx.request.request_id+".sealed-v2/manifest.json";
 const envelope=JSON.parse(await readFile(await call(ctx.destination,"/contents/"+manifest+"?ref="+encodeURIComponent(ctx.destination.branch)),manifest,100000));
 validateMultipartEnvelope(grant,ctx,envelope);
 if(signal.aborted)deny();
 return {request:ctx.request,route:ctx.route,end:ctx.end,manifest_sha256:envelope.manifest_sha256};
}
export async function runConfiguredRelay({enabled,policyRaw,now,githubToken,fetchImpl=fetch,validateRoute,readRuns,resolveRevision,readDiagnostic,sealedGrantRaw,oneShotScopeRaw,hostReservation,assertHostReservation,hostPriorGithubRequests,hostRestrictProviderRequests,readFullReport,prepareLargeReport,providerRequests,readWholeLog,knownSecrets=[],monotonicNow=()=>performance.now(),onStage=()=>{}}){
 if(enabled!==true)return {status:"disabled"};
 // Trusted local instrumentation only; no request fields or provider strings.
 onStage("clock");
 // Keep the original poll time for run selection; elapsed monotonic time
 // only narrows authorization. A slow provider must not extend an inbox grant.
 const start=monotonicNow();let last=start;
 if(!Number.isFinite(now)||!Number.isFinite(start))throw Error("Configured relay clock invalid.");
 const active=ctx=>{const current=monotonicNow();
  if(!Number.isFinite(current)||current<last)throw Error("Configured relay clock invalid.");
  last=current;return now+(current-start)<ctx.end;
 };
 const expired={status:"outside_window"};
 onStage("policy");
 const policy=parseRelayPolicy(policyRaw);
 // The reserved envelope comes only from the isolated host actor; the
 // ordinary inbox/configured legacy modes cannot select this transport.
 const reserved=hostReservation!==undefined,denyReserved=()=>{throw Error("sealed_enrollment_reservation_inactive");};
 let grant,reservedRequest,gate=async()=>{},githubRequests=0,lastObservedProvider=0;
 const enrolledBudget=()=>{const p=providerRequests();if(!Number.isSafeInteger(p)||p<lastObservedProvider||p>40||githubRequests+p>48)throw Error("sealed_multipart_budget");lastObservedProvider=p;return p;};
 if(reserved){
  const h=hostReservation,k=h?.claim;
  if(sealedGrantRaw!==undefined||oneShotScopeRaw!==undefined||typeof assertHostReservation!=="function"||!Number.isSafeInteger(hostPriorGithubRequests)||hostPriorGithubRequests<0||hostPriorGithubRequests>48||typeof providerRequests!=="function"||typeof hostRestrictProviderRequests!=="function"||
     !exact(h,["status","logical_key","grant","request","claim","reservation_id","claim_sha256"])||h.status!=="reserved"||
     !exact(k,["schema_version","kind","logical_key","enrollment_sha256","lease_id","policy_sha256","request_id","request_sha256","grant_sha256","expires_at"])||
     k.schema_version!==1||k.kind!=="owner_enrolled_report_reservation"||
     ![h.logical_key,h.reservation_id,h.claim_sha256,k.enrollment_sha256,k.lease_id].every(v=>matches(/^[a-f0-9]{64}$/,v))||
     k.logical_key!==h.logical_key||sealedPolicyDigest(k)!==h.claim_sha256||sealedPolicyDigest(h.request)!==k.request_sha256||sealedPolicyDigest(h.grant)!==k.grant_sha256||k.policy_sha256!==sealedPolicyDigest(policy)||h.request?.request_id!==k.request_id||h.request?.expires_at!==k.expires_at)denyReserved();
  grant=parseSealedGrant(JSON.stringify(h.grant));reservedRequest=JSON.stringify(h.request);
  if(grant?.schema_version!==3||!h.request?.sealed_session_id||h.request.sealed_session_id!==grant.session_id)denyReserved();
  const pre=parseRelayRequest(reservedRequest,policy,now);
  if(!pre||!active(pre)||!selectSealedGrant(grant,pre,policy,now))denyReserved();
  // Bind the immutable actual reservation witnessed by host storage. Recheck
  // before stages; an in-flight remote write still requires reconciliation.
  const key=h.logical_key,id=h.reservation_id,digest=h.claim_sha256;githubRequests=hostPriorGithubRequests;
  gate=async()=>{if(!active(pre))denyReserved();enrolledBudget();const checked=await assertHostReservation(key,id,digest);if(!exact(checked,["status"])||checked.status!=="authorized"||!active(pre))denyReserved();enrolledBudget();};
  await gate();
 }else{
  if(assertHostReservation!==undefined||hostPriorGithubRequests!==undefined||hostRestrictProviderRequests!==undefined)denyReserved();
  grant=parseSealedGrant(sealedGrantRaw);
 }
 const guardedProvider=async(fn,...args)=>{
  if(reserved){
   await gate();
   const n=enrolledBudget(),maximum=Math.min(40,48-githubRequests);
   if(n>=maximum)throw Error("sealed_multipart_budget");
   // The trusted host adapter must impose this cumulative maximum BEFORE
   // every actual provider HTTP dispatch inside the callback, including
   // multiple requests. This source checks the explicit receipt and observed
   // count; it cannot itself enforce a remote adapter's hidden dispatches.
   const cap=await hostRestrictProviderRequests(maximum);
   if(!exact(cap,["max_provider_requests"])||cap.max_provider_requests!==maximum||enrolledBudget()>=maximum)throw Error("sealed_multipart_budget");
  }
  const result=await fn(...args);if(reserved)await gate();return result;
 };
 onStage("credentials");
 if(typeof githubToken!=="string"||!githubToken||/[\r\n]/.test(githubToken))throw Error("Configured relay credential invalid.");
 const makeCall=destination=>{
 const base="https://api.github.com/repos/"+destination.repository;
 return async(path,method="GET",body)=>{
  if(reserved&&githubRequests+enrolledBudget()>=48)throw Error("sealed_multipart_budget");
  githubRequests++;
  const response=await fetchImpl(base+path,{method,headers:{Authorization:"Bearer "+githubToken,Accept:"application/vnd.github+json","User-Agent":"CI-Bridge","X-GitHub-Api-Version":"2022-11-28",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"manual",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(path==="/git/blobs"&&method==="POST"?30000:15000)});
  if(response.status>=300&&response.status<400){await discard(response);throw Error("Configured relay redirect refused.");}return response;
 };};
 const checkPrivateRepository=async(destination,call,stage)=>{
 const {repository,branch:ref}=destination;
 onStage(stage);
 const meta=await call("");
 if(!meta.ok){await discard(meta);throw Error("Configured relay destination unavailable.");}
 const d=await bounded(meta,65536);
 if(typeof d.full_name!=="string"||d.full_name.toLowerCase()!==repository.toLowerCase()||d.private!==true||d.visibility!=="private"||d.archived!==false||!branch(d.default_branch)||d.default_branch===ref)throw Error("Configured relay destination refused.");
 };
 const checkedDestination=async(destination)=>{
 const {branch:ref}=destination,call=makeCall(destination);
 await checkPrivateRepository(destination,call,"destination_repository");
 onStage("destination_branch");
 const b=await call("/branches/"+encodeURIComponent(ref));
 if(!b.ok){await discard(b);throw Error("Configured relay branch unavailable.");}
 if((await bounded(b,65536)).name!==ref)throw Error("Configured relay branch mismatch.");
 return call;
 };
 const inboxCall=await checkedDestination(policy.destination);
 const inbox="ci-reports/relay-request-v2.json",inboxSuffix="?ref="+encodeURIComponent(policy.destination.branch);
 onStage("inbox_read");
 let selected;
 if(reserved){
  // The host has atomically reserved this exact provider run. Do not read,
  // replace or depend on the operational inbox; preserve any existing request.
  onStage("inbox_validate");await gate();
  selected={ctx:parseRelayRequest(reservedRequest,policy,now),policy,oneShot:false};
 }else{
  const q=await inboxCall("/contents/"+inbox+inboxSuffix);
  if(q.status===404){await discard(q);return {status:"no_request"};}
  if(!q.ok){await discard(q);throw Error("Configured relay inbox unavailable.");}
  onStage("inbox_validate");
  selected=prepareOneShotRelayRequest(await readFile(q,inbox,4096),policy,grant,oneShotScopeRaw,now);
 }
 const ctx=selected.ctx;
 if(!ctx||!active(ctx))return expired;
 const sealed=selectSealedGrant(grant,ctx,selected.policy,now);
 if(selected.oneShot&&!sealed)throw Error("sealed_one_shot_scope_rejected");
 if(reserved&&sealed?.schema_version!==2)denyReserved();
 if(sealed&&typeof readFullReport!=="function")throw Error("sealed_report_transport_unavailable");
 // This callback must verify the route against the host's provider registry, not the inbox.
 onStage("route_registry");
 if(reserved)await gate();
 await validateRoute(ctx.route);
 if(!active(ctx))return expired;
 // Only the selected, host-authorized report destination is contacted.
 const call=ctx.route.destination_id===undefined?inboxCall:await checkedDestination(ctx.destination);
 if(!active(ctx))return expired;
 const ref=ctx.destination.branch,suffix="?ref="+encodeURIComponent(ref);
 const basePath="ci-reports/v2/"+ctx.route.id+"/"+ctx.request.request_id;
 const path=basePath+".json";
 onStage("report_read");
 const prior=await call("/contents/"+path+suffix);
 if(prior.status===200){
  if(ctx.request.sealed_session_id!==undefined){await discard(prior);throw Error("sealed_session_request_collision");}
  onStage("report_existing_validate");
  if(!existingMatches(JSON.parse(await readFile(prior,path,65536)),ctx))throw Error("Configured relay existing report mismatch.");
  if(!active(ctx))return expired;
  return {status:"already_exists",path,...(ctx.route.destination_id===undefined?{}:{destination_id:ctx.route.destination_id})};
 }
 if(prior.status!==404){await discard(prior);throw Error("Configured relay report path unavailable.");}
 await discard(prior);
 if(!active(ctx))return expired;
 const large=sealed?.schema_version===2;
 const sealedPath=basePath+(large?".sealed-v2/manifest.json":".sealed.json");
 if(sealed){
  const previous=await call("/contents/"+sealedPath+suffix);
  if(previous.status===200){
   const existing=JSON.parse(await readFile(previous,sealedPath,large?65536:540*1024));
   if(large)validateMultipartEnvelope(sealed,ctx,existing);else checkSealedEnvelope(sealed,ctx,existing);
   if(!active(ctx))return expired;return {status:"already_exists",path:sealedPath};
  }
  if(previous.status!==404){await discard(previous);throw Error("sealed_report_path_unavailable");}
  await discard(previous);if(!active(ctx))return expired;
 }
 if(large){
  if(typeof prepareLargeReport!=="function"||typeof providerRequests!=="function"||typeof readWholeLog!=="function")throw Error("sealed_report_transport_unavailable");
  if(reserved)await gate();
  prepareLargeReport();
 }
 onStage("provider_catalog");
 // A host-bound sealed request already identifies one exact provider run. Do
 // not require it to remain in the rolling 30-run list. Still validate scope,
 // creation window and independently resolve its full recipe revision below.
 let exactReport=null,runs;
 if(sealed){
  exactReport=await guardedProvider(readFullReport,ctx.route,"/api/v1/runs/"+sealed.run_id,{});
  if(!scopeOK(exactReport,ctx.route)||exactReport.connection?.id!==ctx.route.connection_id||exactReport.connection?.provider!=="circleci"||exactReport.run?.id!==sealed.run_id||exactReport.run.projectId!==ctx.route.project_id||exactReport.network_budget?.limit_reached===true)throw Error("sealed_run_identity");
  runs={project:exactReport.project,runs:[exactReport.run]};
 }else runs=await guardedProvider(readRuns,ctx.route);
 if(!active(ctx))return expired;
 // Do not start another revision lookup after the window closes.
 const ended=Symbol("relay_window_closed");
 let selection;
 onStage("provider_revision");
 try{selection=await selectConfiguredRun(ctx,now,runs,resolveRevision?async(...args)=>{
  if(!active(ctx))throw ended;return guardedProvider(resolveRevision,...args);
 }:undefined);}catch(error){if(error===ended)return expired;throw error;}
 if(!active(ctx))return expired;
 if(selection.status!=="ready")return selection;
 if(ctx.request.sealed_session_id!==undefined&&selection.run.createdAt!==ctx.request.not_before)throw Error("sealed_session_run_time_mismatch");
 if(sealed){
  onStage("provider_diagnostic");
  const payload=await collectSealedReport(sealed,ctx,selection.run,(path,params)=>path==="/api/v1/runs/"+sealed.run_id&&Object.keys(params).length===0?Promise.resolve(exactReport):guardedProvider(readFullReport,ctx.route,path,params),()=>active(ctx),[githubToken,...knownSecrets],large?{readWholeLog:(j,step,execution,stream)=>guardedProvider(readWholeLog,ctx.route,j,step,execution,stream)}:{});
  if(!active(ctx))return expired;
  onStage("report_validate");
  if(large){
   const remainingRequests=()=>{const n=providerRequests();if(!Number.isSafeInteger(n)||n<0||n>40)throw Error("sealed_multipart_budget");return 48-githubRequests-n;};
   onStage("report_write");
   if(reserved)await gate();
   const publicationCall=reserved?async(path,method="GET",body)=>{if(method!=="GET")await gate();return call(path,method,body);}:call;
   const published=await publishMultipart({g:sealed,ctx,payload,call:publicationCall,active:()=>active(ctx),remainingRequests,includeManifestBlob:reserved,
    verifyDestination:async()=>{if(reserved)await gate();await checkPrivateRepository(ctx.destination,call,"destination_revalidate");if(reserved)await gate();onStage("report_write");}});
   onStage("publication_receipt");
   return {...published,...(ctx.route.destination_id===undefined?{}:{destination_id:ctx.route.destination_id})};
  }
  const envelope=await sealReport(sealed,ctx,payload);
  checkSealedEnvelope(sealed,ctx,envelope);
  if(!active(ctx))return expired;
  await checkPrivateRepository(ctx.destination,call,"destination_revalidate");
  if(!active(ctx))return expired;
  const raw=JSON.stringify(envelope)+"\n";
  const expectedBlob=gitBlobSha(bytes(raw));
  onStage("report_write");
  const created=await call("/contents/"+sealedPath,"PUT",{branch:ref,message:"ci: store encrypted private diagnostic [skip ci]",content:encode(raw)});
  if(created.status!==201){await discard(created);throw Error("sealed_report_creation_unconfirmed");}
  onStage("publication_receipt");
  const receipt=await bounded(created,65536);
  if(receipt.content?.path!==sealedPath||receipt.content?.sha!==expectedBlob||!matches(SHA,receipt.commit?.sha))throw Error("sealed_report_creation_ambiguous");
  return {status:"published",path:sealedPath,commit_sha:receipt.commit.sha,...(ctx.route.destination_id===undefined?{}:{destination_id:ctx.route.destination_id})};
 }
 let diagnostic,report;
 onStage("provider_diagnostic");
 try{diagnostic=await readDiagnostic(ctx.route,selection.run);}
 catch(error){
  if(!(error instanceof ConfiguredDiagnosticUnavailable))throw error;
  report={...reportIdentity(ctx,selection.run),diagnostics_status:"unavailable",diagnostics_error:DIAGNOSTIC_ERRORS.has(error.code)?error.code:"provider_unavailable",diagnostics_partial:true,workflows:[]};
 }
 if(!active(ctx))return expired;
 onStage("report_validate");
 if(!report)report=buildConfiguredReport(ctx,selection.run,diagnostic);
 if(!existingMatches(report,ctx))throw Error("Configured relay generated report invalid.");
 const raw=JSON.stringify(report)+"\n";if(bytes(raw).length>65536)throw Error("Configured relay report limit.");
 const publication={branch:ref,message:"ci: store private diagnostic [skip ci]",content:encode(raw)},expectedBlob=gitBlobSha(bytes(raw));
 // Revalidate the selected repository immediately before dispatch. This
 // narrows the privacy/default-branch drift window, but is not an atomic
 // guarantee of remote commit time or a substitute for repository access policy.
 if(!active(ctx))return expired;
 await checkPrivateRepository(ctx.destination,call,"destination_revalidate");
 if(!active(ctx))return expired;
 onStage("report_write");
 const created=await call("/contents/"+path,"PUT",publication);
 if(created.status!==201){await discard(created);throw Error("Configured relay report creation unconfirmed.");}
 onStage("publication_receipt");
 const receipt=await bounded(created,65536);
 if(receipt.content?.path!==path||receipt.content?.sha!==expectedBlob||!matches(SHA,receipt.commit?.sha))throw Error("Configured relay report creation ambiguous.");
 return {status:"published",path,commit_sha:receipt.commit.sha,...(ctx.route.destination_id===undefined?{}:{destination_id:ctx.route.destination_id})};
}

/** Internal-only boundary for an enrolled recipient. This does not read remote
 * provider data, write the inbox, publish ciphertext or install a host grant.
 * The existing receipt must be independently acquired and the scheduler must
 * still independently revalidate the run. hostEnrollmentRaw/hostCustodyLease
 * come only from protected durable operator state, never the caller or inbox.
 * reserve is a HOST atomic insert-if-absent adapter keyed by logical_key, also
 * checking active enrollment digest/custody/revocation. It must not return
 * reserved for a non-new claim; ambiguity requires external reconciliation.
 */
export async function prepareReservedOwnerEnrollmentRequest({hostEnrollmentRaw,policyRaw,hostCustodyLease,selectionRaw,receiptRaw,clock,reserve}){
 const deny=()=>{throw Error("sealed_enrollment_reservation");};
 if(typeof clock!=="function"||typeof reserve!=="function")deny();
 const now=clock();
 if(!Number.isSafeInteger(now)||now<0)deny();
 const policy=parseRelayPolicy(policyRaw),scope=deriveOwnerRecipeEnrollmentSession({hostEnrollmentRaw,policy,hostCustodyLease,now});
 const q=await prepareSessionRelayRequest(policyRaw,JSON.stringify(scope.grant),selectionRaw,receiptRaw,now);
 const {grant,enrollment_id,enrollment_sha256,lease_id}=scope;
 // Independent of session/custody/consent revision. A renewal must not create
 // a second report for the same stable enrollment/recipient/destination/run.
 const logical_key=ownerEnrollmentLogicalKey({enrollment_id,recipient_sha256:grant.recipient_sha256,bridge_origin:grant.bridge_origin,destination_repository:grant.destination_repository,destination_branch:grant.destination_branch,bindings:grant.bindings},{route_id:q.route_id,recipe_sha:q.recipe_sha,run_id:q.run_id});
 const claim=Object.freeze({schema_version:1,kind:"owner_enrolled_report_reservation",logical_key,enrollment_sha256,lease_id,policy_sha256:grant.policy_sha256,request_id:q.request_id,request_sha256:sealedPolicyDigest(q),grant_sha256:sealedPolicyDigest(grant),expires_at:q.expires_at});
 const expected=sealedPolicyDigest(claim),receipt=await reserve(claim);
 const after=clock();
 if(!Number.isSafeInteger(after)||after<now||after>=Date.parse(q.expires_at))deny();
 const current=deriveOwnerRecipeEnrollmentSession({hostEnrollmentRaw,policy,hostCustodyLease,now:after});
 if(sealedPolicyDigest(current)!==sealedPolicyDigest(scope))deny();
 if(exact(receipt,["status","logical_key"])&&receipt.logical_key===logical_key&&["already_published","reconcile_required"].includes(receipt.status))return {status:receipt.status,logical_key};
 if(!exact(receipt,["status","logical_key","claim_sha256","reservation_id","reserved_at"])||receipt.status!=="reserved"||receipt.logical_key!==logical_key||receipt.claim_sha256!==expected||!matches(/^[a-f0-9]{64}$/,receipt.reservation_id)||typeof receipt.reserved_at!=="string"||!Number.isFinite(Date.parse(receipt.reserved_at))||new Date(Date.parse(receipt.reserved_at)).toISOString()!==receipt.reserved_at||Date.parse(receipt.reserved_at)<now||Date.parse(receipt.reserved_at)>after)deny();
 // No writes occur here. Before actual provider reads/publication a future
 // host integration must re-check the live enrollment, custody, reservation,
 // receipt/expiry, current policy and current route/registry. This foundation
 // does NOT provide storage, an endpoint, automatic renewal or wire access.
 return {status:"reserved",logical_key,grant,request:q,claim,reservation_id:receipt.reservation_id,claim_sha256:expected};
}

 
// Stable exact enrollment report identity, independent of custody or hourly
// session rotation. A caller selection never supplies product/source/origin.
export function ownerEnrollmentLogicalKey(enrollment,selection){
 if(!exact(selection,["route_id","recipe_sha","run_id"])||!matches(ID,selection.route_id)||!matches(SHA,selection.recipe_sha)||!matches(UUID,selection.run_id)||!enrollment?.bindings?.some(b=>b.route_id===selection.route_id&&b.recipe_sha===selection.recipe_sha))throw Error("sealed_enrollment_selection");
 return sealedPolicyDigest(["owner-enrolled-report-v1",enrollment.enrollment_id,enrollment.recipient_sha256,enrollment.bridge_origin,enrollment.destination_repository,enrollment.destination_branch,selection.route_id,selection.recipe_sha,selection.run_id]);
}
