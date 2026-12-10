// Read-only acceptance preflight for the existing approved owner scope.
// No logs, raw IDs, credentials, policy contents, grants, dispatch or cloud writes.
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {cloud,client} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
import {derive} from "../../plugins/znect-ci-bridge/scripts/native-owner-policy-preflight.mjs";
import {sealedPolicyDigest,parseSealedGrant} from "../../plugins/znect-ci-bridge/scripts/sealed-relay.mjs";
import {verifyConfiguredRevision} from "../../plugins/znect-ci-bridge/scripts/configured-relay.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",path=".github/znect-cloudflare-request.json",marker="native-owner-session-preflight-20261210-03";
const version="6132df59-c4b5-4e2b-8aef-253569e1039d",deployment="6fcf576b-5c32-46b0-b461-beec0a27a5da",source="2f99d447da96204eefb2bda9eb4903f9b1b2203f",origin="https://znect-ci-bridge.znect699.workers.dev";
const consumed="93910297-a58e-4cbe-aebe-1bcc39b172a6";
const need=(v,code)=>{if(!v)throw Error(code);};
const git=args=>execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LC_ALL:"C",GIT_TERMINAL_PROMPT:"0"}}).trim();
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,terminal=new Set(["success","succeeded","failed","failure","canceled","cancelled","not_run"]);
function guard(){
 const q=JSON.parse(readFileSync(path,"utf8")),head=git(["rev-parse","HEAD"]),age=Date.now()/1000-Number(git(["log","-1","--format=%ct"]));
 need(Object.keys(q).sort().join(",")==="operation,request_id"&&q.operation==="native_owner_session_preflight"&&q.request_id===marker&&process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_ACTOR==="Znect-god"&&process.env.GITHUB_SHA===head&&age>=-30&&age<=1200&&git(["diff","--name-only","HEAD^","HEAD"])===path&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"context_denied");
}
async function provider(id,suffix=""){
 need(uuid.test(id)&&["","/values"].includes(suffix),"provider_path_denied");
 const res=await fetch("https://circleci.com/api/v2/pipeline/"+id+suffix,{method:"GET",headers:{Accept:"application/json","Circle-Token":process.env.CIRCLECI_ACCEPTANCE_TOKEN},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
 if(!res.ok){await res.body?.cancel();throw Error("provider_http_"+res.status);}
 let n=0;const chunks=[];for await(const b of res.body){n+=b.length;need(n<=262144,"provider_metadata_limit");chunks.push(b);}return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
async function main(){
 guard();
 const credentials={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},get=cloud(credentials);
 const active=async()=>{const d=(await get("/deployments?per_page=1")).deployments?.[0];need(d?.id===deployment&&d.versions?.length===1&&d.versions[0].version_id===version&&d.versions[0].percentage===100,"owner_changed");};
 await active();const latest=(await get("/versions?per_page=1")).items?.[0]?.id;need(uuid.test(latest??""),"latest_version_invalid");const v=await get("/versions/"+version);need(v.id===version&&v.annotations?.["workers/tag"]===source,"owner_source_changed");
 const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{64}$/.test(web??"")&&/^[a-f0-9]{64}$/.test(mcp??"")&&web!==mcp&&!!process.env.CIRCLECI_ACCEPTANCE_TOKEN,"credentials_unavailable");
 const policy=derive(process.env.ZNECT_CIBRIDGE_POLICY_CANDIDATE),route=policy.routes.find(r=>r.id==="central-main");
 need(route?.mode==="strict"&&route.recipe_bindings?.length===1&&policy.destination.repository==="Znect-god/znect-build"&&policy.destination.branch==="ci-reports","policy_scope");
 const pin=route.recipe_bindings[0],c=client(origin,web,mcp);
 const status=await c.call("/internal/relay-policy-status",web);
 need(status.policy_state==="valid"&&status.route_count===policy.routes.length&&status.registered_route_count===policy.routes.length,"policy_runtime_shape");
 // Compare exact policy only using the existing authenticated comparison route.
 const comparison=await fetch(origin+"/internal/relay-policy-status",{method:"GET",headers:{Authorization:"Bearer "+web,Accept:"application/json","x-znect-expected-policy-sha256":sealedPolicyDigest(policy)},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
 need(comparison.status===200,"policy_comparison_unavailable");const cmp=await comparison.json();need(cmp.policy_matches===true,"policy_digest_mismatch");
 const info=await c.call("/api/v1/bridge",web);
 need(info.service==="znect-ci-bridge"&&info.active_mode==="standard"&&info.client_authentication==="verified_for_this_request"&&info.permissions==="read-only","web_identity");
 const query=new URLSearchParams({project_id:route.project_id,connection_id:route.connection_id});
 const scoped=await c.call("/api/v1/status?"+query,web);
 need(scoped.project?.id===route.project_id&&scoped.connection?.id===route.connection_id&&scoped.provider==="circleci"&&scoped.connected===true&&scoped.permissions==="read-only","connection_scope");
 const list=await c.call("/api/v1/runs?"+query+"&limit=30",web);
 // v2.0 run list has project but no connection field. It is selection
 // metadata only; the exact run and its provider revision are read separately.
 need(list.project?.id===route.project_id&&list.project?.provider==="circleci"&&Array.isArray(list.runs)&&list.runs.length<=30&&list.response_truncated!==true,"catalog_scope");
 const now=Date.now(),out={active_version:version,active_deployment:deployment,latest_version:latest,approved_exact_recipe_pins:1,approved_products:new Set(route.recipe_bindings.map(p=>p.product.id)).size,observed_recent_runs:list.runs.length,unidentified_revision:0,eligible_fresh_runs:0,consumed_runs_skipped:0,exact_revision_checks:0,nonterminal_or_outside_window:0,independent_revision_failures:0,matching_run_with_multiple_jobs:0,matching_run_with_observed_artifacts:0,artifact_web_capability:info.artifact_download?.format==="opaque-binary-v1",provider_dispatches:0,cloud_writes:0,complete_run_discovery:false};
 const candidates=[];
 for(const r of list.runs){
  if(!uuid.test(r?.id??"")||r.projectId!==route.project_id||r.branch!==route.branches[0])continue;
  if(r.id===consumed){out.consumed_runs_skipped++;continue;}
  const t=Date.parse(r.createdAt);if(!Number.isFinite(t)||t>now||now-t>=86400000||r.providerPhase!=="ended"||!terminal.has(r.status)){out.nonterminal_or_outside_window++;continue;}
  if(typeof r.commitSha!=="string"||!/^[a-f0-9]{7,40}$/i.test(r.commitSha)){out.unidentified_revision++;continue;}
  if(pin.recipe_sha.startsWith(r.commitSha.toLowerCase()))candidates.push(r);
 }
 need(candidates.length<=3,"too_many_exact_candidates");
 for(const r of candidates){
  out.exact_revision_checks++;
  try{
   const p=await provider(r.id),values=await provider(r.id,"/values");
   const sha=verifyConfiguredRevision({run:r,pipeline:p,values,route,projectSlug:p.project_slug});
   if(sha!==pin.recipe_sha){out.independent_revision_failures++;continue;}
  }catch{out.independent_revision_failures++;continue;}
  out.eligible_fresh_runs++;
  // Only fully matched recipe runs can have their job inventory inspected.
  const detail=await c.call("/api/v1/runs/"+r.id+"?"+new URLSearchParams({project_id:route.project_id,connection_id:route.connection_id}),web);
  need(detail.project?.id===route.project_id&&detail.connection?.id===route.connection_id&&detail.run?.id===r.id&&Array.isArray(detail.workflows),"run_scope");
  const jobs=detail.workflows.flatMap(w=>Array.isArray(w.jobs)?w.jobs:[]);
  if(jobs.length>1)out.matching_run_with_multiple_jobs++;
  let found=false;
  for(const job of jobs.slice(0,4)){
   need(uuid.test(job.id)&&job.projectId===route.project_id&&job.runId===r.id,"job_scope");
   const a=await c.call("/api/v1/jobs/"+job.id+"/artifacts?"+new URLSearchParams({project_id:route.project_id,connection_id:route.connection_id,catalog_version:"2",catalog_limit:"40",catalog_offset:"0"}),web);
   need(a.job_id===job.id&&a.project_id===route.project_id&&a.connection_id===route.connection_id&&Array.isArray(a.artifacts),"artifact_scope");
   if(a.artifacts.length>0){found=true;break;}
  }
  if(found)out.matching_run_with_observed_artifacts++;
 }
 await active();guard();console.log("OWNER_SESSION_PREFLIGHT "+JSON.stringify(out));
}
main().catch(e=>{console.error("OWNER_SESSION_PREFLIGHT_FAILED "+(/^[a-z0-9_]{1,80}$/.test(e?.message??"")?e.message:"preflight_failed"));process.exitCode=2;});
