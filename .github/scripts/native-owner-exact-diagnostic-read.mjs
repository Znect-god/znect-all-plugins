// Owner-authorized read-only probe of one existing failed browser run.
// No raw private run UUID, provider response, logs, credentials or cloud writes.
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {cloud,deployment} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
const REQUEST="native-owner-browser-diagnostic-read-20261209-01",PATH=".github/znect-cloudflare-request.json",RUN_HASH="4b2531ffd3e6a041e68a5f7ce0509cabc5d33a60f3d845ec3deca83eba4b53e8";
const scope={project_id:"znect-build",connection_id:"circleci-main"};
const RECIPE="12367e251c03fedf19dfc64c7e14241cdc587425",WORKFLOW="64e8a11e-f128-408b-8f11-ac6fd15133dc",JOB="b0e1d811-9b3e-49b9-b919-06a27c57e510";
const ACTIVE={deployment:"bbf28e1f-5ebd-4109-8ac6-230f69e5feca",version:"ea905d2b-6bf5-4be6-a9cc-085f66432a27"},SOURCE="cefe6dcfb415f72a2e8897909917331d15a4b9ec";
const origin="https://znect-ci-bridge.znect699.workers.dev",repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0";
const need=(v,c)=>{if(!v)throw Error(c);},uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const isRun=v=>typeof v==="string"&&uuid.test(v)&&createHash("sha256").update(v.toLowerCase()).digest("hex")===RUN_HASH;
function classifyRun(detail,runId,recipe,scope,knownWorkflow){
 const need=(v,c)=>{if(!v)throw Error(c);};
 const a=detail?.run,revision=a?.commitSha;
 need(detail?.project?.id===scope.project_id&&detail.project.provider==="circleci"&&detail?.connection?.id===scope.connection_id&&detail.connection.provider==="circleci"&&detail.response_truncated!==true&&a?.id===runId&&a.projectId===scope.project_id&&a.branch==="main"&&a.providerPhase==="ended"&&["failed","failure"].includes(a.status),"run_identity");
 need(revision===undefined||typeof revision==="string"&&/^[a-f0-9]{7,40}$/.test(revision)&&recipe.startsWith(revision),"recipe_identity");
 need(Array.isArray(detail.workflows)&&detail.workflows.length<=10&&detail.diagnostics_summary&&typeof detail.diagnostics_summary.incomplete==="boolean","response_shape");
 const known=detail.workflows.filter(w=>w?.workflow?.id===knownWorkflow&&w.workflow.runId===runId);
 need(known.length<=1,"workflow_ambiguous");
 const types=["invalid_items","missing_cursor","empty_cursor","invalid_cursor","cursor_limit","repeated_cursor"];
 const err=detail.workflows_error;
 if(err!==undefined)need(err?.code==="diagnostics_legacy_workflows_pagination"&&types.includes(err.reason)&&detail.diagnostics_summary.incomplete===true&&["partial","unavailable"].includes(detail.workflows_status)&&(detail.workflows_status==="unavailable")===(detail.workflows.length===0),"pagination_shape");
 return {provider_status:"failed",exact_run_verified:true,revision_full:revision===recipe,workflow_count_observed:detail.workflows.length,known_workflow_observed:known.length===1,workflow_inventory_incomplete:detail.diagnostics_summary.incomplete,diagnostic_reason:err?.reason??null,full_logs_verified:false,acceptance_verified:false};
}
function fixtureTest(classify){
 const runId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",workflow="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",recipe="a".repeat(40),scope={project_id:"test-build",connection_id:"test-connection"};
 const row={project:{id:scope.project_id,provider:"circleci"},connection:{id:scope.connection_id,provider:"circleci"},run:{id:runId,projectId:scope.project_id,branch:"main",providerPhase:"ended",status:"failed",commitSha:recipe},workflows:[],workflows_status:"unavailable",workflows_error:{code:"diagnostics_legacy_workflows_pagination",reason:"missing_cursor"},diagnostics_summary:{incomplete:true}};
 let n=0;const check=x=>{if(!x)throw Error("fixture_failed");n++;};
 for(const reason of ["invalid_items","missing_cursor","empty_cursor","invalid_cursor","cursor_limit","repeated_cursor"])check(classify({...row,workflows_error:{...row.workflows_error,reason}},runId,recipe,scope,workflow).diagnostic_reason===reason);
 const mutations=[{project:{...row.project,id:"foreign"}},{connection:{...row.connection,id:"foreign"}},{run:{...row.run,id:workflow}},{run:{...row.run,commitSha:"b".repeat(40)}},{workflows_error:{...row.workflows_error,reason:"untrusted command"}},{diagnostics_summary:{incomplete:false}},{workflows:[{workflow:{id:workflow,runId}}]},{response_truncated:true}];
 for(const m of mutations){let rejected=false;try{classify({...row,...m},runId,recipe,scope,workflow);}catch{rejected=true;}check(rejected);}
 const observed={...row,workflows_status:"partial",workflows:[{workflow:{id:workflow,runId}}]};const out=classify(observed,runId,recipe,scope,workflow);check(out.known_workflow_observed&&out.workflow_inventory_incomplete&&!out.full_logs_verified&&!out.acceptance_verified);
 check(!JSON.stringify(out).includes(runId));return n;
}

function guard(){
 const q=JSON.parse(readFileSync(PATH,"utf8"));
 need(Object.keys(q).sort().join(",")==="operation,prepared_sha,request_id"&&q.operation==="owner_exact_diagnostic_read"&&q.request_id===REQUEST&&/^[a-f0-9]{40}$/.test(q.prepared_sha),"request_denied");
 const git=args=>execFileSync("git",args,{env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000}).trim();
 const head=git(["rev-parse","HEAD"]),age=Date.now()/1000-Number(git(["log","-1","--format=%ct"]));
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head&&age>=-30&&age<=1800&&git(["rev-parse","HEAD^"])===q.prepared_sha&&git(["diff","--name-only","HEAD^","HEAD"])===PATH&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"context_denied");
}
async function live(){
 guard();
 const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN;need(/^[a-f0-9]{64}$/.test(web??""),"credentials_unavailable");
 const get=cloud({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN});
 const active=async()=>{
  const a=deployment(await get("/deployments?per_page=1"));
  need(a.deployment===ACTIVE.deployment&&a.version===ACTIVE.version,"owner_allocation_changed");
  const v=await get("/versions/"+ACTIVE.version);need(v.id===ACTIVE.version&&v.annotations?.["workers/tag"]===SOURCE,"owner_source_changed");
 };
 const read=async(p,q)=>{
  need(["/api/v1/bridge","/api/v1/runs","/api/v1/jobs/"+JOB].includes(p)||p.startsWith("/api/v1/runs/")&&isRun(p.slice('/api/v1/runs/'.length)),"path_denied");
  const u=new URL(p,origin);if(q)u.search=new URLSearchParams(q);
  const r=await fetch(u,{method:"GET",headers:{Authorization:"Bearer "+web,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(60000)});
  if(!r.ok){await r.body?.cancel();throw Error("http_"+r.status);}
  const chunks=[];let n=0;for await(const chunk of r.body){n+=chunk.length;need(n<=262144,"response_limit");chunks.push(chunk);}
  try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("invalid_json");}
 };
 await active();
 const info=await read("/api/v1/bridge");need(info?.service==="znect-ci-bridge"&&info.product_version==="2.0.0"&&info.active_mode==="standard"&&info.client_authentication==="verified_for_this_request","wrong_runtime");
 const rows=await read("/api/v1/runs",{...scope,limit:"30"});
 need(rows?.project?.id===scope.project_id&&rows.project.provider==="circleci"&&rows.response_truncated!==true&&Array.isArray(rows.runs)&&rows.runs.length<=30,"catalog_invalid");
 const hits=rows.runs.filter(r=>isRun(r?.id));need(hits.length===1,"exact_run_not_in_catalog");
 const run=hits[0];need(run.projectId===scope.project_id&&run.branch==="main"&&run.providerPhase==="ended"&&["failed","failure"].includes(run.status),"catalog_identity");
 const detail=await read("/api/v1/runs/"+run.id,scope),result=classifyRun(detail,run.id,RECIPE,scope,WORKFLOW);
 let job_status="unavailable";
 try{
  const j=await read("/api/v1/jobs/"+JOB,scope);
  need(j?.job_id===JOB&&j.project_id===scope.project_id&&j.connection_id===scope.connection_id&&j.read_only===true&&j.response_truncated!==true&&j.job?.id===JOB&&j.job.projectId===scope.project_id&&j.job.workflowId===WORKFLOW,"job_identity");
  job_status=["failed","failure","success","succeeded","canceled","cancelled","not_run"].includes(j.job.status)?j.job.status:"unknown";
 }catch(e){if(!/^http_(404|422|500|502|503|504)$/.test(e?.message??""))throw e;job_status="unavailable";}
 await active();
 console.log("ZNECT_EXACT_DIAGNOSTIC_READ "+JSON.stringify({...result,known_job_status:job_status,owner_2_0_verified:true,cloud_writes:0,provider_writes:0}));
}
async function main(){if(process.argv[2]==="--self-test"){console.log("ZNECT_EXACT_DIAGNOSTIC_FIXTURES="+fixtureTest(classifyRun));return;}if(process.argv[2]==="--guard"){guard();return;}need(process.argv.length===2,"argument_denied");await live();}
main().catch(e=>{console.error("ZNECT_EXACT_DIAGNOSTIC_FAILED "+(/^[a-z0-9_]{1,80}$/.test(e?.message??"")?e.message:"read_failed"));process.exitCode=1;});
