// Owner-authorized read-only probe of one existing failed browser run.
// No raw private run UUID, provider response, logs, credentials or cloud writes.
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {cloud,deployment} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
const REQUEST="native-owner-browser-job-read-20261209-03",PATH=".github/znect-cloudflare-request.json",RUN_HASH="4b2531ffd3e6a041e68a5f7ce0509cabc5d33a60f3d845ec3deca83eba4b53e8";
const scope={project_id:"znect-build",connection_id:"circleci-main"};
const RECIPE="12367e251c03fedf19dfc64c7e14241cdc587425",WORKFLOW="64e8a11e-f128-408b-8f11-ac6fd15133dc",JOB="b0e1d811-9b3e-49b9-b919-06a27c57e510";
const ACTIVE={deployment:"bbf28e1f-5ebd-4109-8ac6-230f69e5feca",version:"ea905d2b-6bf5-4be6-a9cc-085f66432a27"},SOURCE="cefe6dcfb415f72a2e8897909917331d15a4b9ec";
const origin="https://znect-ci-bridge.znect699.workers.dev",repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0";
const need=(v,c)=>{if(!v)throw Error(c);},uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const isRun=v=>typeof v==="string"&&uuid.test(v)&&createHash("sha256").update(v.toLowerCase()).digest("hex")===RUN_HASH;
function guard(){
 const q=JSON.parse(readFileSync(PATH,"utf8"));
 need(Object.keys(q).sort().join(",")==="operation,prepared_sha,request_id"&&q.operation==="owner_exact_diagnostic_read"&&q.request_id===REQUEST&&/^[a-f0-9]{40}$/.test(q.prepared_sha),"request_denied");
 const git=args=>execFileSync("git",args,{env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000}).trim();
 const head=git(["rev-parse","HEAD"]),age=Date.now()/1000-Number(git(["log","-1","--format=%ct"]));
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head&&age>=-30&&age<=1800&&git(["rev-parse","HEAD^"])===q.prepared_sha&&git(["diff","--name-only","HEAD^","HEAD"])===PATH&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"context_denied");
}

function fixedError(status,body){
 const codes=["job_provider_rate_limit","job_detail_identity","job_project_ownership","job_workflow_ownership","job_step_shape","job_execution_shape","job_execution_index","job_execution_steps","job_execution_limit","job_execution_array_entries","job_execution_object_keys","job_execution_outer_type","job_provider_not_found","job_detail_unavailable","job_provider_authentication","job_provider_authorization","job_provider_unavailable","job_provider_failure","job_artifact_legacy_limit","job_artifact_inventory_limit","job_artifact_metadata","diagnostics_run_ownership","diagnostics_run_ownership_limit","diagnostics_run_detail_identity","diagnostics_workflow_ownership","diagnostics_legacy_workflows_pagination","diagnostics_legacy_workflows_missing_cursor","diagnostics_resource_not_found","diagnostics_provider_authentication","diagnostics_provider_authorization","diagnostics_run_pagination","diagnostics_workflows_pagination","diagnostics_processing_pagination","diagnostics_network_budget","diagnostics_run_failed","diagnostics_workflows_failed","diagnostics_processing_failed","circleci_rate_limited"];
 const schema=body?.job_execution_schema;
 const safeSchema=typeof schema==="string"&&schema.length<=512&&/^(?:[a-z_]+=(?:absent|null|array|integer|number|object|string|boolean|other))(?:;[a-z_]+=(?:absent|null|array|integer|number|object|string|boolean|other))*$/.test(schema)?schema:null;
 return {http:status,code:codes.includes(body?.code)?body.code:null,execution_schema:safeSchema,upstream_http:Number.isInteger(body?.upstream_http)&&body.upstream_http>=400&&body.upstream_http<=599?body.upstream_http:null};
}
function projectJobShape(value,expectedJob,expectedWorkflow){
 const d=value?.data;
 if(d?.id!==expectedJob||d.references?.workflow?.id!==expectedWorkflow||typeof d.references?.project?.id!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(d.references.project.id))throw Error("provider_job_identity");
 const a=d.attributes??{},raw=a.parallel_executions,kind=v=>v===undefined?"absent":v===null?"null":Array.isArray(v)?"array":typeof v==="number"?(Number.isSafeInteger(v)?"integer":"number"):typeof v;
 const rows=Array.isArray(raw)&&raw.length===1&&raw[0]&&typeof raw[0]==="object"&&!Array.isArray(raw[0])?raw[0]:null;
 const keys=["index","execution","execution_index","steps","actions","parallelism"];
 return {job_reference_verified:true,parallel_executions_shape:kind(raw),execution_count:Array.isArray(raw)?raw.length:null,singleton_shape:rows?Object.fromEntries(keys.map(k=>[k,kind(rows[k])])):null,parallelism_shape:kind(a.parallelism),parallelism_is_one:a.parallelism===1};
}
function testHelpers(error,shape){
 let n=0;const ck=v=>{if(!v)throw Error("fixture_failed");n++};
 const e=error(502,{code:"job_execution_index",job_execution_schema:"index=absent;steps=array",upstream_http:503,error:"raw private"});
 ck(e.code==="job_execution_index"&&e.execution_schema==="index=absent;steps=array"&&e.upstream_http===503);
 ck(!JSON.stringify(e).includes("raw private"));ck(error(502,{code:"raw token",job_execution_schema:"secret text"}).code===null);ck(error(502,{job_execution_schema:"secret text"}).execution_schema===null);
 const project="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",job="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",workflow="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
 const v={data:{id:job,references:{workflow:{id:workflow},project:{id:project}},attributes:{parallel_executions:[{steps:[]}],secret:"never print"}}};
 const x=shape(v,job,workflow);ck(x.execution_count===1&&x.singleton_shape.index==="absent"&&x.singleton_shape.steps==="array");ck(!JSON.stringify(x).includes("never print")&&!JSON.stringify(x).includes(project));ck(shape({data:{...v.data,attributes:{parallelism:1}}},job,workflow).parallelism_is_one);
 for(const d of [{...v.data,id:project},{...v.data,references:{...v.data.references,workflow:{id:job}}},{...v.data,references:{...v.data.references,project:{id:"bad"}}}]){let reject=false;try{shape({data:d},job,workflow)}catch{reject=true;}ck(reject);}
 return n;
}

let stage="guard";
async function live(){
 guard();
 const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,provider=process.env.CIRCLECI_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{64}$/.test(web??"")&&typeof provider==="string"&&provider.length>0&&web!==provider,"credentials_unavailable");
 const get=cloud({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN});
 const active=async()=>{
  const a=deployment(await get("/deployments?per_page=1"));need(a.deployment===ACTIVE.deployment&&a.version===ACTIVE.version,"owner_allocation_changed");
  const v=await get("/versions/"+ACTIVE.version);need(v.id===ACTIVE.version&&v.annotations?.["workers/tag"]===SOURCE,"owner_source_changed");
 };
 const read=async(url,headers,limit=262144)=>{
  const response=await fetch(url,{method:"GET",headers:{...headers,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(60000)});
  if(response.status===401||response.status===403||response.status===429){await response.body?.cancel();throw Error("http_"+response.status);}
  let n=0;const chunks=[];for await(const chunk of response.body){n+=chunk.length;need(n<=limit,"response_limit");chunks.push(chunk);}
  let value=null;try{value=JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{if(response.ok)throw Error("invalid_json");}
  return {ok:response.ok,status:response.status,value};
 };
 const bridge=async(path,params)=>{need(path==="/api/v1/bridge"||path==="/api/v1/jobs/"+JOB||path.startsWith("/api/v1/diagnostics/")&&isRun(path.slice("/api/v1/diagnostics/".length)),"path_denied");const u=new URL(path,origin);if(params)u.search=new URLSearchParams(params);return read(u,{Authorization:"Bearer "+web});};
 stage="preflight";await active();
 stage="bridge_identity";const info=await bridge("/api/v1/bridge");need(info.ok&&info.value?.service==="znect-ci-bridge"&&info.value.product_version==="2.0.0"&&info.value.active_mode==="standard"&&info.value.client_authentication==="verified_for_this_request","wrong_runtime");
 stage="workflow_identity";const wf=await read("https://circleci.com/api/v2/workflow/"+WORKFLOW,{"Circle-Token":provider});need(wf.ok&&wf.value?.id===WORKFLOW&&isRun(wf.value.pipeline_id),"workflow_identity");
 stage="job_bridge";const j=await bridge("/api/v1/jobs/"+JOB,scope);
 let job;
 if(j.ok){const v=j.value;need(v?.job_id===JOB&&v.project_id===scope.project_id&&v.connection_id===scope.connection_id&&v.read_only===true&&v.response_truncated!==true&&v.job?.id===JOB&&v.job.projectId===scope.project_id&&v.job.workflowId===WORKFLOW,"job_identity");job={http:j.status,verified:true,execution_count:Array.isArray(v.job.steps)?v.job.steps.length:null};}
 else job=fixedError(j.status,j.value);
 stage="job_provider";const raw=await read("https://circleci.com/api/v3/jobs/"+JOB,{Authorization:"Bearer "+provider},1000000);
 const providerShape=raw.ok?{http:raw.status,...projectJobShape(raw.value,JOB,WORKFLOW)}:{http:raw.status};
 stage="observed_diagnostic";const d=await bridge("/api/v1/diagnostics/"+wf.value.pipeline_id,{...scope,mode:"observed"});
 let observed;
 if(d.ok){const v=d.value;need(v?.project?.id===scope.project_id&&v.connection?.id===scope.connection_id&&v.run?.id===wf.value.pipeline_id&&v.run.projectId===scope.project_id&&v.response_truncated!==true&&Array.isArray(v.workflows)&&v.workflows.length<=5,"diagnostic_identity");observed={http:d.status,workflow_count:v.workflows.length,incomplete:v.diagnostics_summary?.incomplete!==false,observed_only:v.diagnostics_mode==="observed"};}
 else observed=fixedError(d.status,d.value);
 stage="postflight";await active();
 console.log("ZNECT_EXACT_JOB_EVIDENCE "+JSON.stringify({job_bridge:job,provider_job_shape:providerShape,observed_diagnostics:observed,owner_2_0_verified:true,workflow_hash_verified:true,provider_writes:0,cloud_writes:0,full_logs_verified:false}));
}
async function main(){
 if(process.argv[2]==="--self-test"){console.log("ZNECT_EXACT_JOB_FIXTURES="+testHelpers(fixedError,projectJobShape));return;}
 if(process.argv[2]==="--guard"){guard();return;}
 need(process.argv.length===2,"argument_denied");await live();
}
main().catch(e=>{console.error("ZNECT_EXACT_JOB_FAILED "+stage+" "+(/^[a-z0-9_]{1,80}$/.test(e?.message??"")?e.message:"read_failed"));process.exitCode=1;});
