// One-shot read-only historical provider witness. No dispatch, Cloudflare
// writes, fresh grant, or token lookup other than the existing acceptance input.
import {resolveCircleCiProject,getCircleCiRun,assertCircleCiRunOwnership,getCircleCiWorkflowForRun,getCircleCiJob,assertCircleCiJobOwnership,getVerifiedCircleCiJobNumber} from "../../plugins/znect-ci-bridge/src/circleci-v3";
import {NetworkBudget} from "../../plugins/znect-ci-bridge/src/network-budget";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";

const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",path=".github/znect-cloudflare-request.json";
const source="1abc5662c26b470da2ce2f3e95e15884fe1d7634",request_id="vector-historical-number-20261214-02";
const scope={projectId:"znect-build",connectionId:"circleci-main"};
const pin={run:"281b629b-005d-4fbb-a632-39f4911adb12",workflow:"932bfb8e-6e98-4b78-8612-d25bd976f080",job:"025bd1ae-69e6-4aac-9155-8b4e0126d185",
 recipe:"704b50b2dc04cab94d23b4411fbb018999ed307b",slug:"gh/Znect-god/znect-build",workflowName:"pro-product-one-shot",jobName:"pro-product-acceptance"};
const need=(v:unknown,code:string)=>{if(!v)throw Error(code);};
const git=(args:string[])=>execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LC_ALL:"C",GIT_TERMINAL_PROMPT:"0"}}).trim();
function guard(){
 const q=JSON.parse(readFileSync(path,"utf8")),head=git(["rev-parse","HEAD"]),now=Date.now();
 need(q&&Object.keys(q).sort().join(",")==="expires_at,operation,prepared_sha,request_id,source_sha"&&q.operation==="native_vector_historical_identity"&&q.request_id===request_id&&q.source_sha===source&&/^[a-f0-9]{40}$/.test(q.prepared_sha)&&Number.isFinite(Date.parse(q.expires_at))&&Date.parse(q.expires_at)>now&&Date.parse(q.expires_at)-now<=30*60000,"request_denied");
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_ACTOR==="Znect-god"&&process.env.GITHUB_SHA===head&&git(["rev-parse","HEAD^"])===q.prepared_sha&&git(["diff","--name-only","HEAD^","HEAD"])===path&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"context_denied");
 need(git(["diff","--name-only",source,head,"--","plugins/znect-ci-bridge/src","plugins/znect-ci-bridge/package.json","plugins/znect-ci-bridge/package-lock.json"])==="","candidate_source_changed");
 return head;
}
async function main(){
 const head=guard(),token=process.env.CIRCLECI_ACCEPTANCE_TOKEN;
 need(typeof token==="string"&&token.length>0,"existing_provider_credential_unavailable");
 const budget=new NetworkBudget();
 let stage="project";
 try{
  // Exact historical subcomponent witness ONLY. Production full adapter and
  // its 400-run ownership collection bound remain unchanged.
  const project=await resolveCircleCiProject(token!,pin.slug,budget);
  stage="exact_run";const run=await getCircleCiRun(token!,pin.run,budget);assertCircleCiRunOwnership(run,project.id);
  stage="exact_workflow";const workflow=await getCircleCiWorkflowForRun(token!,pin.workflow,pin.run,budget);
  stage="exact_job";const job=await getCircleCiJob(token!,pin.job,budget);assertCircleCiJobOwnership(job,project.id,pin.workflow);
  stage="candidate_number";const buildNumber=await getVerifiedCircleCiJobNumber(token!,pin.job,{projectId:project.id,projectSlug:pin.slug,workflowId:pin.workflow},budget);
  const event=run.references?.event as any,vcs=event?.attributes?.vcs;
  const identity=run.id===pin.run&&workflow.id===pin.workflow&&job.id===pin.job&&Number.isSafeInteger(buildNumber)&&buildNumber>0;
  const revision=vcs?.revision===pin.recipe&&vcs?.branch==="main";
  const jobNames=workflow.attributes?.name===pin.workflowName&&job.attributes?.name===pin.jobName;
  const jobStatus=job.attributes?.outcome??job.attributes?.current_outcome??job.attributes?.status??job.attributes?.phase;
  const terminal=run.attributes?.phase==="ended"&&job.attributes?.phase==="ended"&&["success","succeeded"].includes(String(jobStatus));
  // Independently corroborate the number via the existing v2 workflow/job
  // endpoint used during prior acceptance of this exact historical run.
  stage="independent_workflow_number";
  const response=await fetch("https://circleci.com/api/v2/workflow/"+pin.workflow+"/job",{method:"GET",headers:{"Circle-Token":token!,Accept:"application/json"},redirect:"error",cache:"no-store",signal:budget.begin(AbortSignal.timeout(20000))});
  if(!response.ok){await response.body?.cancel();throw Error("provider_read_failed");}
  const chunks:Uint8Array[]=[];let size=0;
  for await(const b of response.body as any){size+=b.length;need(size<=262144,"provider_response_limit");budget.consumeBytes(b.length);chunks.push(b);}
  const row=JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const match=Array.isArray(row.items)?row.items.filter((x:any)=>x.id===pin.job):[];
  const independent=match.length===1&&match[0].job_number===buildNumber&&match[0].name===pin.jobName&&match[0].status==="success";
  const b=budget.snapshot(),complete=identity&&revision&&jobNames&&terminal&&independent&&!b.limit_reached&&!b.upstream_rate_limited;
  need(guard()===head,"context_changed");
  console.log("VECTOR_HISTORICAL_IDENTITY "+JSON.stringify({candidate_source:source,full_adapter_verified:false,subcomponent_only:true,identity_match:identity,revision_match:revision,names_match:jobNames,terminal_match:terminal,independent_number_match:independent,build_number:identity&&independent?buildNumber:null,requests:b.requests_used,provider_dispatches:0,cloud_writes:0,claim_eligible:false,live_worker_verified:false,complete}));
  if(!complete)process.exitCode=1;
 }catch(e){const b=budget.snapshot();console.log("VECTOR_HISTORICAL_IDENTITY_BLOCKED "+JSON.stringify({stage,requests:b.requests_used,rate_limited:b.upstream_rate_limited,limit_reached:b.limit_reached,provider_dispatches:0,cloud_writes:0,complete:false}));process.exitCode=1;}
}
main().catch(()=>{console.error("VECTOR_HISTORICAL_IDENTITY_CONTEXT_DENIED");process.exitCode=1;});
