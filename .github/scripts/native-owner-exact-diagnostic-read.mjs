// Owner-authorized read-only probe of one existing failed browser run.
// No raw private run UUID, provider response, logs, credentials or cloud writes.
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {cloud,deployment} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
const REQUEST="native-owner-browser-log-read-20261209-04",PATH=".github/znect-cloudflare-request.json",RUN_HASH="4b2531ffd3e6a041e68a5f7ce0509cabc5d33a60f3d845ec3deca83eba4b53e8";
const scope={project_id:"znect-build",connection_id:"circleci-main"};
const RECIPE="12367e251c03fedf19dfc64c7e14241cdc587425",WORKFLOW="64e8a11e-f128-408b-8f11-ac6fd15133dc",JOB="b0e1d811-9b3e-49b9-b919-06a27c57e510";
const ACTIVE={deployment:"bbf28e1f-5ebd-4109-8ac6-230f69e5feca",version:"ea905d2b-6bf5-4be6-a9cc-085f66432a27"},SOURCE="cefe6dcfb415f72a2e8897909917331d15a4b9ec";
const origin="https://znect-ci-bridge.znect699.workers.dev",repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0";
const need=(v,c)=>{if(!v)throw Error(c);},uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const isRun=v=>typeof v==="string"&&uuid.test(v)&&createHash("sha256").update(v.toLowerCase()).digest("hex")===RUN_HASH;
import {collectObservedLog,ObservedLogError} from "../../plugins/znect-ci-bridge/scripts/observed-log-client.mjs";
function guard(){
 const q=JSON.parse(readFileSync(PATH,"utf8"));
 need(Object.keys(q).sort().join(",")==="operation,prepared_sha,request_id"&&q.operation==="owner_exact_diagnostic_read"&&q.request_id===REQUEST&&/^[a-f0-9]{40}$/.test(q.prepared_sha),"request_denied");
 const git=args=>execFileSync("git",args,{env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000}).trim();
 const head=git(["rev-parse","HEAD"]),age=Date.now()/1000-Number(git(["log","-1","--format=%ct"]));
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head&&age>=-30&&age<=1800&&git(["rev-parse","HEAD^"])===q.prepared_sha&&git(["diff","--name-only","HEAD^","HEAD"])===PATH&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"context_denied");
}


function failedActions(job){
 if(!job||!Array.isArray(job.steps)||job.steps.length>128)throw Error("job_steps_invalid");
 const rows=[],ids=new Set();let observed=0;
 for(const step of job.steps){
  if(!Number.isSafeInteger(step.execution)||step.execution<0||step.execution>10000||!Array.isArray(step.actions)||step.actions.length>500)throw Error("job_steps_invalid");
  for(const a of step.actions){
   if(!Number.isSafeInteger(a.stepNumber)||a.stepNumber<0||a.stepNumber>100000)throw Error("job_steps_invalid");
   const key=step.execution+":"+a.stepNumber;if(ids.has(key))throw Error("job_steps_duplicate");ids.add(key);
   if(a.isInsignificant!==true&&(a.status==="failed"||a.outcome==="failed")){
    observed++;
    if(rows.length<3)rows.push({execution:step.execution,step:a.stepNumber,exit_code:Number.isSafeInteger(a.exitCode)&&Math.abs(a.exitCode)<=255?a.exitCode:null});
   }
  }
 }
 return {rows,observed,incomplete:observed>rows.length};
}
function classifyText(content){
 const markers=["dependency_preparation","dependency_preparation_evidence_missing","dependency_preparation_unit_failed","dependency_preparation_ambiguous","systemd_unavailable","execution_gate","sandboxed_entrypoint"];
 const prep=["working_directory","state_directory","python_unavailable","venv_create","venv_python","pip_unavailable","pip_install","chromium_install"];
 const lines=content.split(/\r?\n/);
 const hits=markers.filter(x=>lines.some(l=>l.trim()==="ZNECT_BROWSER_VM_REJECTED="+x));
 const prepHits=prep.filter(x=>lines.some(l=>l.trim()==="ZNECT_BROWSER_PREP_REJECTED="+x));
 return {vm_rejection_markers:hits,prep_rejection_markers:prepHits,dependency_pass:lines.some(l=>l.trim()==="ZNECT_BROWSER_VM_DEPENDENCIES=PASS"),sandbox_pass:lines.some(l=>l.trim()==="ZNECT_BROWSER_VM_SANDBOXED_ENTRYPOINT=PASS")};
}
function testHelpers(actions,classify){
 let n=0;const ck=v=>{if(!v)throw Error("fixture_failed");n++};
 const job={steps:[{execution:0,actions:[{stepNumber:1,status:"success"},{stepNumber:2,outcome:"failed",exitCode:2},{stepNumber:3,status:"failed",isInsignificant:true}]}]};
 const r=actions(job);ck(r.observed===1&&r.rows[0].step===2&&r.rows[0].exit_code===2&&!r.incomplete);
 const many=actions({steps:[{execution:0,actions:[1,2,3,4].map(stepNumber=>({stepNumber,status:"failed"}))}]});ck(many.rows.length===3&&many.incomplete);
 for(const bad of [{steps:[{execution:0,actions:[{stepNumber:2},{stepNumber:2}]}]},{steps:[{execution:-1,actions:[]}]},{steps:[{execution:0,actions:[{stepNumber:"2"}]}]}]){let reject=false;try{actions(bad)}catch{reject=true;}ck(reject);}
 const c=classify("private raw text\nZNECT_BROWSER_VM_REJECTED=dependency_preparation\nZNECT_BROWSER_PREP_REJECTED=pip_install\n");
 ck(c.vm_rejection_markers.length===1&&c.vm_rejection_markers[0]==="dependency_preparation");ck(c.prep_rejection_markers[0]==="pip_install");
 ck(!JSON.stringify(c).includes("private raw text"));ck(classify("printf ZNECT_BROWSER_VM_REJECTED=dependency_preparation").vm_rejection_markers.length===0);ck(classify("ZNECT_BROWSER_VM_DEPENDENCIES=PASS").dependency_pass);
 return n;
}

let stage="guard";
async function live(){
 guard();
 const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{64}$/.test(web??""),"credentials_unavailable");
 const get=cloud({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN});
 const active=async()=>{
  const a=deployment(await get("/deployments?per_page=1"));need(a.deployment===ACTIVE.deployment&&a.version===ACTIVE.version,"owner_allocation_changed");
  const v=await get("/versions/"+ACTIVE.version);need(v.id===ACTIVE.version&&v.annotations?.["workers/tag"]===SOURCE,"owner_source_changed");
 };
 const read=async(path,params)=>{
  need(path==="/api/v1/bridge"||path==="/api/v1/jobs/"+JOB,"path_denied");
  const url=new URL(path,origin);if(params)url.search=new URLSearchParams(params);
  const r=await fetch(url,{method:"GET",headers:{Authorization:"Bearer "+web,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(60000)});
  if(!r.ok){await r.body?.cancel();throw Error("http_"+r.status);}
  let n=0;const chunks=[];for await(const chunk of r.body){n+=chunk.length;need(n<=262144,"response_limit");chunks.push(chunk);}
  try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("invalid_json");}
 };
 stage="preflight";await active();
 stage="bridge_identity";const info=await read("/api/v1/bridge");need(info?.service==="znect-ci-bridge"&&info.product_version==="2.0.0"&&info.active_mode==="standard"&&info.client_authentication==="verified_for_this_request","wrong_runtime");
 stage="job_identity";const j=await read("/api/v1/jobs/"+JOB,scope);
 need(j?.job_id===JOB&&j.project_id===scope.project_id&&j.connection_id===scope.connection_id&&j.read_only===true&&j.response_truncated!==true&&j.job?.id===JOB&&j.job.projectId===scope.project_id&&j.job.workflowId===WORKFLOW&&["failed","failure"].includes(j.job.status),"job_identity");
 const actions=failedActions(j.job),results=[];let stop=false;
 stage="collect_observed_logs";
 for(const action of actions.rows){
  for(const stream of ["stdout","stderr"]){
   if(stop)break;
   let chunks=[],projection=null;
   const sink={write(t){chunks.push(t);},commit(){projection=classifyText(chunks.join(""));chunks=[];},abort(){chunks=[];projection=null;}};
   try{
    const receipt=await collectObservedLog({origin,scope:{provider:"circleci",projectId:scope.project_id,connectionId:scope.connection_id,jobId:JOB,step:action.step,execution:action.execution,stream},token:web,sink,maxChars:30000,maxPages:4,maxSourceBytes:128*1024*1024,deadlineMs:45000,allowPrefix:false});
    need(projection!==null&&receipt.complete_observed_view===true&&receipt.provider_full_log_verified===false,"collector_receipt");
    results.push({...action,stream,receipt,markers:projection});
   }catch(e){
    const code=e instanceof ObservedLogError&&/^[a-z_]{1,80}$/.test(e.code)?e.code:"collector_failed";
    results.push({...action,stream,error:code});
    if(["rate_limited","access_denied","credential_echo","credential_in_target","snapshot_integrity_failed"].includes(code))stop=true;
   }
  }
  if(stop)break;
 }
 stage="postflight";await active();
 console.log("ZNECT_EXACT_LOG_EVIDENCE "+JSON.stringify({failed_actions_observed:actions.observed,failed_actions_truncated:actions.incomplete,streams:results,all_selected_streams_observed:!actions.incomplete&&actions.observed>0&&results.length===actions.observed*2&&results.every(r=>r.receipt?.complete_observed_view===true),provider_full_log_verified:false,cloud_writes:0,provider_writes:0}));
}
async function main(){
 if(process.argv[2]==="--self-test"){console.log("ZNECT_EXACT_LOG_FIXTURES="+testHelpers(failedActions,classifyText));return;}
 if(process.argv[2]==="--guard"){guard();return;}
 need(process.argv.length===2,"argument_denied");await live();
}
main().catch(e=>{console.error("ZNECT_EXACT_LOG_FAILED "+stage+" "+(/^[a-z0-9_]{1,80}$/.test(e?.message??"")?e.message:"read_failed"));process.exitCode=1;});
