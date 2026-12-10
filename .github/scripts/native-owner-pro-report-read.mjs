// Read one independently identified historical Pro central run using the
// newly verified owner Web report route. No old grant, publication, dispatch,
// Cloudflare mutation, arbitrary target, or raw output in the workflow logs.
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {cloud,client} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
import {verifyConfiguredRevision} from "../../plugins/znect-ci-bridge/scripts/configured-relay.mjs";
import {collectCircleCiRunReport} from "../../plugins/znect-ci-bridge/scripts/run-report-client.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",path=".github/znect-cloudflare-request.json",marker="native-owner-pro-catalog-inspect-20261210-04";
const source="67a2965885edb5604065209c2aeda8cfc8790c31",version="c5cb7f6f-1db7-47ed-8823-529684b089ac",deployment="2a17a191-8b1d-41bd-84f8-b03e25988b31";
const origin="https://znect-ci-bridge.znect699.workers.dev",projectId="znect-build",connectionId="circleci-main";
const recipe="d4c583bdd7ea5fa9fd32535135bc9ceea2a9ce3b",proSource="96f93dd04a17aeca4d93a1ce912f1df49802e7d2",currentPro="99ef5bfc45b6c97bd3031c321035a60667bf559a";
const workflow="e731f850-91ae-47e3-8229-19a8548ff3c8",job="d4e87273-0076-4759-b52f-ef2aed87e343",uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const need=(v,code)=>{if(!v)throw Error(code);};
const git=args=>execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LC_ALL:"C",GIT_TERMINAL_PROMPT:"0"}}).trim();
function guard(){
 const q=JSON.parse(readFileSync(path,"utf8")),head=git(["rev-parse","HEAD"]),age=Date.now()/1000-Number(git(["log","-1","--format=%ct"]));
 need(Object.keys(q).sort().join(",")==="operation,request_id"&&q.operation==="native_owner_pro_catalog_inspect"&&q.request_id===marker&&process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_ACTOR==="Znect-god"&&process.env.GITHUB_SHA===head&&age>=-30&&age<=1800&&git(["diff","--name-only","HEAD^","HEAD"])===path&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"context_denied");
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
  stage="artifact_provider_shape";
  const v3=await bounded(await fetch("https://circleci.com/api/v3/jobs/"+job+"/artifacts",{method:"GET",headers:{Authorization:"Bearer "+provider,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)}));
  need(Array.isArray(v3.data)&&v3.data.length<=100,"v3_artifact_shape");
  const v2job=await providerRead("jobs/"+job),slug=pipeline.project_slug,number=v2job.job_number;
  need(v2job.id===job&&uuid.test(v2job.project_id??"")&&typeof slug==="string"&&/^(?:gh|github|circleci)\/[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(slug)&&Number.isSafeInteger(number)&&number>0,"legacy_job_identity");
  const encoded=slug.split("/").map(encodeURIComponent).join("/");
  const v2detail=await providerRead("project/"+encoded+"/job/"+number);
  need(v2detail.number===number&&v2detail.project?.slug===slug&&v2detail.latest_workflow?.id===workflow,"legacy_job_scope");
  const v2=await providerRead("project/"+encoded+"/"+number+"/artifacts");
  need(Array.isArray(v2.items)&&v2.items.length<=100,"v2_artifact_shape");
  const a=v3.data.map(r=>r?.attributes),b=v2.items;
  const pathKey=x=>JSON.stringify([x.path,x.execution??x.node_index??null]);
  receipt.artifact_shape={v3_count:a.length,v3_page:Object.hasOwn(v3,"page")?(v3.page?.next===null?"end":v3.page?.next===undefined?"next_omitted":"present"):"omitted",v3_valid_path:a.every(x=>typeof x?.path==="string"&&x.path.length>0),v3_execution:a.every(x=>Number.isSafeInteger(x?.execution)),v3_node_index:a.every(x=>Number.isSafeInteger(x?.node_index)),v3_id:v3.data.every(x=>typeof x?.id==="string"),v2_count:b.length,v2_cursor:v2.next_page_token===null?"end":v2.next_page_token===undefined?"omitted":"present",v2_node_index:b.every(x=>Number.isSafeInteger(x?.node_index)),same_path_set:a.length===b.length&&a.map(x=>x.path).sort().join("\0")===b.map(x=>x.path).sort().join("\0"),same_path_execution_set:a.length===b.length&&a.map(pathKey).sort().join("\0")===b.map(pathKey).sort().join("\0")};
  await active();guard();receipt.complete=true;receipt.diagnostic_only=true;

 }catch(e){receipt.complete=false;receipt.failure_stage=stage;const code=e?.code??e?.message;receipt.failure=/^[a-z0-9_]{1,100}$/.test(code??"")?code:"operation_failed";}
 console.log("NATIVE_PRO_REPORT_RECEIPT "+JSON.stringify(receipt));if(!receipt.complete)process.exitCode=1;
}
main().catch(e=>{console.error("NATIVE_PRO_REPORT_FAILED "+(/^[a-z0-9_]{1,100}$/.test(e?.message??"")?e.message:"context_denied"));process.exitCode=1;});
