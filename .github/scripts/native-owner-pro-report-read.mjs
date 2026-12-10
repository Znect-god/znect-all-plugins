// Read one independently identified historical Pro central run using the
// newly verified owner Web report route. No old grant, publication, dispatch,
// Cloudflare mutation, arbitrary target, or raw output in the workflow logs.
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {cloud,client} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
import {verifyConfiguredRevision} from "../../plugins/znect-ci-bridge/scripts/configured-relay.mjs";
import {collectCircleCiRunReport} from "../../plugins/znect-ci-bridge/scripts/run-report-client.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",path=".github/znect-cloudflare-request.json",marker="native-owner-pro-report-diagnose-20261210-03";
const source="67a2965885edb5604065209c2aeda8cfc8790c31",version="c5cb7f6f-1db7-47ed-8823-529684b089ac",deployment="2a17a191-8b1d-41bd-84f8-b03e25988b31";
const origin="https://znect-ci-bridge.znect699.workers.dev",projectId="znect-build",connectionId="circleci-main";
const recipe="d4c583bdd7ea5fa9fd32535135bc9ceea2a9ce3b",proSource="96f93dd04a17aeca4d93a1ce912f1df49802e7d2",currentPro="99ef5bfc45b6c97bd3031c321035a60667bf559a";
const workflow="e731f850-91ae-47e3-8229-19a8548ff3c8",job="d4e87273-0076-4759-b52f-ef2aed87e343",uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const need=(v,code)=>{if(!v)throw Error(code);};
const git=args=>execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LC_ALL:"C",GIT_TERMINAL_PROMPT:"0"}}).trim();
function guard(){
 const q=JSON.parse(readFileSync(path,"utf8")),head=git(["rev-parse","HEAD"]),age=Date.now()/1000-Number(git(["log","-1","--format=%ct"]));
 need(Object.keys(q).sort().join(",")==="operation,request_id"&&q.operation==="native_owner_pro_report_diagnose"&&q.request_id===marker&&process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_ACTOR==="Znect-god"&&process.env.GITHUB_SHA===head&&age>=-30&&age<=1800&&git(["diff","--name-only","HEAD^","HEAD"])===path&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"context_denied");
 need(git(["diff","--name-only",source,head,"--","plugins/znect-ci-bridge/src","plugins/znect-ci-bridge/scripts","plugins/znect-ci-bridge/deploy","plugins/znect-ci-bridge/package.json","plugins/znect-ci-bridge/package-lock.json"])==="","runtime_source_changed");
}
const bounded=async(r,max=1048576)=>{if(!r.ok){const status=r.status;await r.body?.cancel();throw Error("provider_http_"+status);}let n=0;const chunks=[];for await(const b of r.body){n+=b.length;need(n<=max,"response_limit");chunks.push(b);}return JSON.parse(Buffer.concat(chunks).toString("utf8"));};
async function main(){
 guard();
 const receipt={product:"znect-pro",source:proSource,current_candidate:currentPro,recipe,workflow,job,report_verified:false,current_candidate_verified:false,cloud_writes:0,provider_dispatches:0,raw_report_exported:false,private_publication:false};
 let stage="baseline";
 try{
  const get=cloud({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN});
  const active=async()=>{const d=(await get("/deployments?per_page=1")).deployments?.[0];need(d?.id===deployment&&d.versions?.length===1&&d.versions[0].version_id===version&&d.versions[0].percentage===100,"owner_allocation_changed");};
  await active();
  const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN,provider=process.env.CIRCLECI_ACCEPTANCE_TOKEN;
  need(/^[a-f0-9]{64}$/.test(web??"")&&/^[a-f0-9]{64}$/.test(mcp??"")&&web!==mcp&&!!provider,"credentials_unavailable");
  const c=client(origin,web,mcp),info=await c.call("/api/v1/bridge",web);
  need(info.product_version==="2.0.0"&&info.full_run_export?.format==="observed-run-export-v1"&&info.full_run_export.one_lease_per_report===true&&!info.artifact_download,"report_capability");
  stage="provider_identity";
  const providerRead=async p=>bounded(await fetch("https://circleci.com/api/v2/"+p,{method:"GET",headers:{"Circle-Token":provider,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)}),262144);
  const w=await providerRead("workflow/"+workflow);need(w.id===workflow&&uuid.test(w.pipeline_id??"")&&w.name==="pro-product-one-shot"&&w.status==="success","workflow_identity");
  const j=await providerRead("workflow/"+workflow+"/job");
  // The v2 response independently corroborates the exact job; the v3
  // report inventory must independently prove enumeration and completion.
  // An omitted v2 cursor is not treated as proof of end-of-pagination.
  receipt.v2_job_shape={items:Array.isArray(j.items),count:Array.isArray(j.items)?j.items.length:null,cursor:j.next_page_token===null?"end":j.next_page_token===undefined?"omitted":"present",id_match:j.items?.[0]?.id===job,name_match:j.items?.[0]?.name==="pro-product-acceptance",status_success:j.items?.[0]?.status==="success"};
  need(Array.isArray(j.items)&&j.items.length===1,"v2_job_count");
  need(j.next_page_token===null||j.next_page_token===undefined,"v2_job_cursor_present");
  need(j.items[0].id===job,"v2_job_id");
  need(j.items[0].name==="pro-product-acceptance","v2_job_name");
  need(j.items[0].status==="success","v2_job_status");
  const runId=w.pipeline_id,qs=new URLSearchParams({project_id:projectId,connection_id:connectionId}),runPath="/api/v1/runs/"+runId;
  const detail=await c.call(runPath+"?"+qs,web),pipeline=await providerRead("pipeline/"+runId),values=await providerRead("pipeline/"+runId+"/values");
  need(detail.project?.id===projectId&&detail.connection?.id===connectionId&&detail.run?.id===runId&&detail.run.branch==="main"&&detail.run.providerPhase==="ended"&&["success","succeeded"].includes(detail.run.status)&&Array.isArray(detail.workflows)&&detail.workflows.length===1&&detail.workflows[0].workflow?.id===workflow&&detail.workflows[0].jobs?.length===1&&detail.workflows[0].jobs[0].id===job,"bridge_inventory");
  need(verifyConfiguredRevision({run:detail.run,pipeline,values,route:{project_id:projectId,recipe_repository:"Znect-god/znect-build"},projectSlug:w.project_slug??pipeline.project_slug})===recipe,"recipe_identity");
  receipt.independent_revision_verified=true;receipt.run_id=runId;
  stage="explicit_range_diagnosis";
  // Different documented, already-authorized read-only range protocol; not a
  // retry of the failed full-export route or an authorization fallback.
  // Emit only endpoint classifications and completeness flags, no raw data.
  const scope={provider:"circleci",projectId,connectionId,runId};
  let requests=0,last=null;receipt.range_diagnostics=[];
  const report=await collectCircleCiRunReport({origin,scope,token:web,transport:"range",deadlineMs:120000,maxRequests:40,maxPages:16,fetcher:async(url,options)=>{
   const u=new URL(url),p=u.pathname;
   need(u.origin===origin&&options.method==="GET"&&options.redirect==="error"&&u.searchParams.get("project_id")===projectId&&u.searchParams.get("connection_id")===connectionId&&(p===runPath||p==="/api/v1/jobs/"+job||["logs","tests","artifacts"].some(x=>p==="/api/v1/jobs/"+job+"/"+x)),"report_path_denied");
   const op=p===runPath?"run":p.split("/").length===5?"job":p.split("/").at(-1);
   const r=await fetch(url,options);last={operation:op,http:r.status};receipt.range_diagnostics.push(last);requests++;
   if(r.ok&&["run","job","tests","artifacts"].includes(op)){
    // Read only a bounded clone for structured diagnostic flags. No content.
    let n=0;const chunks=[];for await(const b of r.clone().body){n+=b.length;if(n>524288)throw Error("metadata_limit");chunks.push(b);}
    const v=JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if(op==="run")Object.assign(last,{incomplete:v.diagnostics_summary?.incomplete,workflows:v.diagnostics_summary?.workflows_total,jobs_unavailable:v.diagnostics_summary?.jobs_unavailable});
    if(op==="job")Object.assign(last,{executions:v.job?.steps?.length??null,actions:v.job?.steps?.reduce((a,e)=>a+(e.actions?.length??0),0)??null});
    if(op==="tests")Object.assign(last,{format:["jsonl","junit","json"].includes(v.format)?v.format:"other",truncated:v.truncated===true});
    if(op==="artifacts"){const a=v.artifact_catalog;Object.assign(last,{catalog_present:!!a,pagination_verified:a?.provider_pagination_verified===true,observed_total:a?.observed_total??null,source_rows:a?.source_observed_rows??null,excluded_rows:a?.excluded_rows??null,end_observed:a?.coverage==="provider_pagination_end_observed"});}
   }
   return r;
  }});
  const wire={bytes:Buffer.byteLength(JSON.stringify(report)),sha256:createHash("sha256").update(JSON.stringify(report)).digest("hex")};
  receipt.transport="explicit_authorized_range";
  need(report.jobs.length===1&&report.jobs[0].id===job&&report.jobs[0].workflowId===workflow&&["success","succeeded"].includes(report.run_status),"report_identity");
  const logs=report.jobs.flatMap(j=>j.actions.flatMap(a=>a.streams));
  need(logs.length===report.coverage.actions_observed*2&&logs.length===report.coverage.streams_read,"coverage_mismatch");
  await active();guard();
  Object.assign(receipt,{report_verified:true,complete:true,wire_bytes:wire.bytes,wire_sha256:wire.sha256,jobs:1,actions:report.coverage.actions_observed,streams:logs.length,log_bytes:logs.reduce((n,x)=>n+Buffer.byteLength(x.text),0),artifact_entries:report.jobs[0].artifacts.observed_count,provider_requests:report.provider_requests,provider_full_log_verified:false,artifact_contents_verified:false});
 }catch(e){receipt.complete=false;receipt.failure_stage=stage;const code=e?.code??e?.message;receipt.failure=/^[a-z0-9_]{1,100}$/.test(code??"")?code:"operation_failed";}
 console.log("NATIVE_PRO_REPORT_RECEIPT "+JSON.stringify(receipt));if(!receipt.complete)process.exitCode=1;
}
main().catch(e=>{console.error("NATIVE_PRO_REPORT_FAILED "+(/^[a-z0-9_]{1,100}$/.test(e?.message??"")?e.message:"context_denied"));process.exitCode=1;});
