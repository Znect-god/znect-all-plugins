// Operator-only bounded, read-only status check. Never print provider payloads or credentials.
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const request=JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8"));
if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REPOSITORY!=="Znect-god/znect-all-plugins"||process.env.GITHUB_REF!=="refs/heads/ci-bridge-dev"||request.operation!=="acceptance"||request.request_id!=="hosted-details-and-export-20261129")throw Error("unauthorized");
const origin="https://znect-ci-bridge-public-candidate.znect699.workers.dev";
const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
const uuid=/^[a-f0-9-]{36}$/i;
if(!/^[a-f0-9]{64}$/.test(web||"")||!/^[a-f0-9]{64}$/.test(mcp||""))throw Error("credentials_not_configured");
async function call(path,token,body){
 const res=await fetch(origin+path,{method:body?"POST":"GET",headers:{Accept:"application/json, text/event-stream",...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":body.params.name}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(60000)});
 if(!res.ok){await res.body?.cancel();throw Error("http_"+res.status);}
 const chunks=[];let n=0;for await(const chunk of res.body){n+=chunk.length;if(n>1000000)throw Error("response_limit");chunks.push(chunk);}
 const raw=Buffer.concat(chunks).toString("utf8");
 if(res.headers.get("content-type")?.includes("text/event-stream")){for(const line of raw.split(/\r?\n/)){if(line.startsWith("data:")){const d=JSON.parse(line.slice(5));if(d.id===1)return d;}}throw Error("mcp_response_missing");}
 return JSON.parse(raw);
}
async function rpc(name,args){const d=await call("/mcp",mcp,{jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}});if(d.error||d.result?.isError||!d.result?.content?.[0]?.text)throw Error("mcp_failed");return JSON.parse(d.result.content[0].text);}
const health=await call("/health");if(health.configured_source_sha!==request.source_sha||health.status!=="ok")throw Error("wrong_runtime");
const select=d=>{const p=d.projects?.find(p=>p.name?.toLowerCase().replace(/ /g,"-")==="znect-build"||p.id==="znect-build");const c=p?.connections?.find(c=>c.provider==="circleci");if(!p?.id||!c?.id)throw Error("project_missing");return {project_id:p.id,connection_id:c.id};};

const checks={}, secrets=[web,mcp,process.env.CIRCLECI_ACCEPTANCE_TOKEN].filter(Boolean);
const assert=(v,code)=>{if(!v)throw Error(code);};
const leak=v=>{const s=JSON.stringify(v);assert(!secrets.some(k=>s.includes(k)),"secret_leak");};
const observedCodes=new Set(["diagnostics_legacy_workflows_pagination","missing_cursor","diagnostics_job_detail","diagnostics_workflow","diagnostics_run","diagnostics_provider"]);
async function probe(name,fn){try{const data=await fn();leak(data);checks[name]={status:"passed",...data};}catch(e){checks[name]={status:"failed",code:/^(?:http_\d+|secret_leak|identity_mismatch|invalid_response|mcp_failed|no_job|no_step|no_artifact|no_run|no_data|export_invalid|export_leak)$/.test(e.message)?e.message:"unexpected_error"};}return checks[name];}
const skip=(name,reason)=>checks[name]={status:"not_run",reason};
const wscope=select(await call("/api/v1/projects",web)),mscope=select(await rpc("list_projects",{}));
const q=new URLSearchParams(wscope).toString();
const read=(path,params={})=>call(path+"?"+new URLSearchParams({...wscope,...params}),web);
const mrpc=(name,args)=>rpc(name,{...mscope,...args});
const list=await read("/api/v1/runs",{limit:30});
assert(Array.isArray(list.runs),"invalid_response");leak(list);
const run=list.runs.find(r=>r.status==="failed"&&uuid.test(r.id||""));
const successful=list.runs.find(r=>r.status==="success"&&uuid.test(r.id||""));
let jobs=[],chosenJob,jobDetail,artifact;
for(const [kind,r] of [["failed",run],["success",successful]]){
 if(!r){skip(kind+"_run","no_run");continue;}
 await probe(kind+"_run",async()=>{
  const a=await read("/api/v1/runs/"+r.id),b=await mrpc("get_run_details",{run_id:r.id});
  for(const x of [a,b]){leak(x);assert(x.run?.id===r.id&&Array.isArray(x.workflows),"identity_mismatch");}
  const j=a.workflows.flatMap(w=>Array.isArray(w.jobs)?w.jobs:[]).filter(j=>uuid.test(j.id||""));
  jobs.push(...j);
  return {workflows:a.workflows.length,jobs:j.length,matching_workflows:a.workflows.map(w=>w.workflow?.id).join(",")===b.workflows.map(w=>w.workflow?.id).join(","),incomplete:a.diagnostics_summary?.incomplete!==false,unknown_total:a.diagnostics_summary?.workflows_total===null};
 });
}
if(run){
 await probe("observed_diagnostics",async()=>{
  const a=await read("/api/v1/diagnostics/"+run.id,{mode:"observed"}),b=await mrpc("diagnose_run",{run_id:run.id,mode:"observed"});
  for(const x of [a,b]){leak(x);assert(x.run?.id===run.id&&Array.isArray(x.workflows),"identity_mismatch");}
  const reports=a.workflows.flatMap(w=>w.failed_jobs||[]);
  jobs.push(...reports.map(x=>x.job).filter(j=>uuid.test(j?.id||"")));
  return {workflows:a.workflows.length,failed_jobs:reports.length,details_available:reports.filter(x=>x.job_detail_status==="available").length,incomplete:a.diagnostics_summary?.incomplete!==false,unknown_total:a.diagnostics_summary?.workflows_total===null,mcp_incomplete:b.diagnostics_summary?.incomplete!==false};
 });
 await probe("strict_diagnostics",async()=>{
  const a=await read("/api/v1/diagnostics/"+run.id);leak(a);
  assert(a.run?.id===run.id,"identity_mismatch");
  return {incomplete:a.diagnostics_summary?.incomplete!==false};
 });
}else{skip("observed_diagnostics","no_run");skip("strict_diagnostics","no_run");}
jobs=[...new Map(jobs.map(j=>[j.id,j])).values()];
for(const candidate of [...jobs.filter(j=>["failed","failure"].includes(j.status)),...jobs].slice(0,3)){
 try{const a=await read("/api/v1/jobs/"+candidate.id);leak(a);if(a.job?.id===candidate.id){chosenJob=candidate;jobDetail=a;break;}}catch{}
}
if(chosenJob){
 const jid=chosenJob.id,route="/api/v1/jobs/"+jid;
 await probe("job_details",async()=>{const b=await mrpc("get_job_details",{job_id:jid});leak(b);assert(b.job?.id===jid,"identity_mismatch");return {steps:(jobDetail.job.steps||[]).reduce((n,s)=>n+(s.actions||[]).length,0),parallel_executions:jobDetail.job.steps?.length||0,matching_status:jobDetail.job.status===b.job.status};});
 const steps=(jobDetail.job.steps||[]).flatMap(s=>(s.actions||[]).map(a=>({...a,execution:s.execution}))).filter(a=>Number.isSafeInteger(a.stepNumber)&&Number.isSafeInteger(a.execution));
 const step=steps.find(s=>s.exitCode!==undefined&&s.exitCode!==0)||steps.find(s=>s.status==="success")||steps[0];
 if(step)await probe("job_logs",async()=>{const p={step_num:step.stepNumber,execution:step.execution,stream:"stdout",max_chars:4000};const a=await read(route+"/logs",p),b=await mrpc("get_job_logs",{job_id:jid,...p});for(const x of [a,b]){leak(x);assert(x.job_id===jid&&typeof x.output==="string","invalid_response");}return {web_chars:a.output.length,mcp_chars:b.output.length,matching:a.output===b.output,truncated:a.truncated===true};});else skip("job_logs","no_step");
 await probe("job_tests",async()=>{const p={max_chars:4000};const a=await read(route+"/tests",p),b=await mrpc("get_job_test_results",{job_id:jid,...p});for(const x of [a,b]){leak(x);assert(x.job_id===jid&&typeof x.results==="string","invalid_response");}return {web_chars:a.results.length,mcp_chars:b.results.length,matching:a.results===b.results,truncated:a.truncated===true};});
 await probe("job_artifacts",async()=>{const a=await read(route+"/artifacts"),b=await mrpc("list_job_artifacts",{job_id:jid});for(const x of [a,b]){leak(x);assert(x.job_id===jid&&Array.isArray(x.artifacts),"invalid_response");}artifact=a.artifacts.find(x=>typeof x.path==="string"&&/\.(?:xml|json|jsonl|txt|log)$/i.test(x.path)&&!/(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(x.path));return {web_count:a.artifacts.length,mcp_count:b.artifacts.length,matching:a.artifacts.map(x=>x.path).sort().join(",")===b.artifacts.map(x=>x.path).sort().join(","),eligible_text_artifact:!!artifact,raw_urls_exposed:a.artifacts.some(x=>x.url||x.download_url)};});
 if(artifact)await probe("artifact_content",async()=>{const p={artifact_path:artifact.path,...(Number.isSafeInteger(artifact.execution)?{execution:artifact.execution}:{}),max_chars:4000};const a=await read(route+"/artifact",p),b=await mrpc("get_job_artifact",{job_id:jid,...p});for(const x of [a,b]){leak(x);assert(x.job_id===jid&&x.artifact_path===artifact.path&&typeof x.content==="string","identity_mismatch");}return {web_chars:a.content.length,mcp_chars:b.content.length,matching:a.content===b.content,truncated:a.truncated===true};});else skip("artifact_content","no_eligible_artifact");
}else for(const name of ["job_details","job_logs","job_tests","job_artifacts","artifact_content"])skip(name,"no_verified_job");
const source=readFileSync("plugins/znect-ci-bridge/src/report-export.ts","utf8");
const first=source.indexOf("String.raw"+String.fromCharCode(96))+11,last=source.lastIndexOf(String.fromCharCode(96));
const helper=runInNewContext(source.slice(first,last)+"\nprepareAssistantExport",{TextEncoder,Date,JSON,Set,Error});
for(const profile of ["summary","diagnostic"])await probe("export_"+profile,async()=>{
 const out=await helper(path=>call(path,web),wscope.project_id,wscope.connection_id,profile,()=>true);
 const data=JSON.parse(out.serialized);leak(data);
 assert(data.export_profile===profile&&data.read_only===true&&data.assistant_handoff?.bearer_token_included===false&&data.project?.id===wscope.project_id,"export_invalid");
 if(profile==="summary")assert(!data.diagnostics&&!data.events&&data.runs.items.every(x=>!x.commitMessage&&!x.branch),"export_invalid");
 return {bytes:Buffer.byteLength(out.serialized),runs:data.runs.items.length,diagnostics:data.diagnostics?.length||0,complete:out.complete,partial:data.completeness?.diagnostics_partial===true};
});
console.log(JSON.stringify({bridge_detail_acceptance:{checks,verified_jobs_discovered:jobs.length}}));
if(Object.values(checks).some(x=>x.code==="secret_leak"))process.exitCode=1;
