// Read-only live acceptance of an isolated temporary user session.
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {randomBytes} from "node:crypto";
import {runInNewContext} from "node:vm";
const request=JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8"));
const recovery=request.request_id==="cibridge-1-recovery-final-20261204-171000";
if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REPOSITORY!=="Znect-god/znect-all-plugins"||process.env.GITHUB_REF!=="refs/heads/ci-bridge-2.0"||request.operation!=="acceptance"||(!recovery&&request.request_id!=="hosted-final-session-audit-20261130")||(recovery&&(process.env.GITHUB_RUN_ATTEMPT!=="1"||request.source_sha!=="32b18c7ac1b18e43fbdd69fde8b4be2838c90745")))throw Error("unauthorized");
const origin="https://znect-ci-bridge-public-candidate.znect699.workers.dev",pat=process.env.CIRCLECI_ACCEPTANCE_TOKEN;
const oldWeb=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,oldMcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
if(typeof pat!=="string"||pat.length<8)throw Error("missing_acceptance_pat");
const alias=randomBytes(32).toString("hex"),secretValues=[pat,alias,oldWeb,oldMcp].filter(Boolean);
const checks={},limitations={};let owned=false,web,mcp;
const assert=(x,code="invalid_response")=>{if(!x)throw Error(code);};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const safe=v=>{assert(!secretValues.some(s=>JSON.stringify(v).includes(s)),"secret_leak");return v;};
const code=e=>/^(?:http_\d{3}|invalid_response|identity_mismatch|secret_leak|mcp_error|content_mismatch|export_invalid|no_fixture|cleanup_failed)$/.test(e?.message)?e.message:"probe_failed";
async function call(path,token,options={}){
 const u=new URL(path,origin);assert(u.origin===origin&&path.startsWith("/")&&!path.startsWith("//"));
 const res=await fetch(u,{method:options.method||(options.body?"POST":"GET"),headers:{Accept:"application/json, text/event-stream",...(path==="/mcp"?{}:{Origin:origin}),...(token?{Authorization:"Bearer "+token}:{}),...(options.body?{"Content-Type":"application/json"}:{}),...options.headers},...(options.body?{body:JSON.stringify(options.body)}:{}),redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(60000)});
 const expected=options.expected||[200];
 if(!expected.includes(res.status)){await res.body?.cancel();throw Error("http_"+res.status);}
 if(res.status!==200&&res.status!==201){await res.body?.cancel();return {http:res.status};}
 const chunks=[];let n=0;for await(const c of res.body){n+=c.length;assert(n<=1000000);chunks.push(c);}
 const raw=Buffer.concat(chunks).toString("utf8");
 if(res.headers.get("content-type")?.includes("text/event-stream")){for(const line of raw.split(/\r?\n/)){if(line.startsWith("data:")){const d=JSON.parse(line.slice(5));if(d.id===1)return d;}}throw Error("invalid_response");}
 return JSON.parse(raw);
}
async function rpc(name,args,token=mcp,path="/mcp"){
 const d=await call(path,token,{headers:{"MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":name,...(path==="/browser/mcp"?{"x-znect-browser":"1"}:{})},body:{jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}});
 assert(d.id===1&&!d.error&&!d.result?.isError&&typeof d.result?.content?.[0]?.text==="string","mcp_error");
 return safe(JSON.parse(d.result.content[0].text));
}
async function probe(name,fn){try{checks[name]={status:"passed",...safe(await fn())};}catch(e){checks[name]={status:"failed",code:code(e)};}return checks[name];}
try{
 const health=await call("/health");assert(health.status==="ok"&&health.configured_source_sha===request.source_sha&&health.legacy_backend==="available");
 const session=await call("/public/session",null,{expected:[201],body:{circleToken:pat,projects:[{name:"CI Bridge acceptance",repository:"https://github.com/Znect-god/znect-build",circleProject:"gh/Znect-god/znect-build"}],remember:false,manualWebToken:alias}});
 owned=true;web=session.webToken;mcp=session.mcpToken;assert(typeof web==="string"&&typeof mcp==="string"&&web!==mcp);
 secretValues.push(web,mcp);
 const p=safe(await call("/api/v1/projects",web)),m=await rpc("list_projects",{}),b=await rpc("list_projects",{},mcp,"/browser/mcp");
 assert(p.projects?.length===1&&m.projects?.length===1&&b.projects?.length===1&&p.projects[0].name==="CI Bridge acceptance"&&m.projects[0].id===p.projects[0].id&&b.projects[0].id===p.projects[0].id);
 const project=p.projects[0],scope={project_id:project.id,connection_id:project.connections[0].id};
 const read=(path,params={})=>call(path+"?"+new URLSearchParams({...scope,...params}),web).then(safe);
 const mrpc=(name,args)=>rpc(name,{...scope,...args});
 checks.session_identity={status:"passed"};
 await probe("anonymous_wrong_mode",async()=>{await call("/api/v1/projects",null,{expected:[401]});await call("/api/v1/projects",mcp,{expected:[401]});return {};});
 await probe("cross_scope_denied",async()=>{const r=await call("/api/v1/runs?project_id=other-project&connection_id=circleci&limit=1",web,{expected:[400,404,502]});assert(r.http!==200);return {};});
 const rows=(await read("/api/v1/runs",{limit:30})).runs;
 const mRows=(await mrpc("list_recent_runs",{limit:30})).runs;
 assert(rows.length>0&&rows.length===mRows.length&&rows.every((r,i)=>r.id===mRows[i].id&&r.status===mRows[i].status),"identity_mismatch");
 checks.run_parity={status:"passed",count:rows.length};
 const jobs=new Map();let failing;
 for(const status of ["failed","success"]){
  const run=rows.find(x=>x.status===status&&uuid.test(x.id));if(!run)continue;
  if(status==="failed")failing=run;
  await probe(status+"_run_details",async()=>{
   const a=await read("/api/v1/runs/"+run.id),b=await mrpc("get_run_details",{run_id:run.id});
   assert(a.run?.id===run.id&&b.run?.id===run.id&&Array.isArray(a.workflows)&&Array.isArray(b.workflows),"identity_mismatch");
   const ids=x=>x.workflows.map(w=>w.workflow?.id).sort().join(",");
   assert(ids(a)===ids(b),"identity_mismatch");
   if(a.workflows_status==="partial"||a.workflows_status==="unavailable")assert(a.diagnostics_summary?.incomplete===true&&a.diagnostics_summary?.workflows_total===null);
   for(const w of a.workflows)for(const j of w.jobs||[])if(uuid.test(j.id))jobs.set(j.id,j);
   return {workflows:a.workflows.length,incomplete:a.diagnostics_summary?.incomplete!==false};
  });
 }
 if(failing)await probe("observed_diagnostics",async()=>{
  const a=await read("/api/v1/diagnostics/"+failing.id,{mode:"observed"}),b=await mrpc("diagnose_run",{run_id:failing.id,mode:"observed"});
  assert(a.run?.id===failing.id&&b.run?.id===failing.id,"identity_mismatch");
  assert(a.diagnostics_summary?.incomplete===b.diagnostics_summary?.incomplete);
  limitations.workflow_completeness=a.diagnostics_summary?.incomplete===true?"provider_pagination_unconfirmed":"complete";
  return {incomplete:a.diagnostics_summary?.incomplete===true};
 });
 const available=[...jobs.values()].slice(0,4);let logged=false,downloaded=false;
 for(const job of available){
  const path="/api/v1/jobs/"+job.id;
  const name="job_"+(available.indexOf(job)+1);
  await probe(name+"_artifacts",async()=>{
   const a=await read(path+"/artifacts"),b=await mrpc("list_job_artifacts",{job_id:job.id});
   assert(a.job_id===job.id&&b.job_id===job.id&&Array.isArray(a.artifacts)&&Array.isArray(b.artifacts),"identity_mismatch");
   assert(a.artifacts.map(x=>x.path).sort().join("\n")===b.artifacts.map(x=>x.path).sort().join("\n"),"identity_mismatch");
   assert(![...a.artifacts,...b.artifacts].some(x=>x.url||x.download_url),"secret_leak");
   const item=a.artifacts.find(x=>typeof x.path==="string"&&/\.(xml|json|jsonl|txt|log)$/i.test(x.path)&&!/(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(x.path));
   if(item&&!downloaded){
    const params={artifact_path:item.path,...(Number.isSafeInteger(item.execution)?{execution:item.execution}:{}),max_chars:4000};
    const x=await read(path+"/artifact",params),y=await mrpc("get_job_artifact",{job_id:job.id,...params});
    assert(typeof x.content==="string"&&x.content.length>0&&x.content===y.content&&x.artifact_path===item.path&&y.artifact_path===item.path,"content_mismatch");
    downloaded=true;checks.artifact_content={status:"passed",chars:x.content.length};
   }
   return {count:a.artifacts.length};
  });
  if(!logged)await probe(name+"_logs_and_tests",async()=>{
   const x=await read(path),y=await mrpc("get_job_details",{job_id:job.id});assert(x.job?.id===job.id&&y.job?.id===job.id,"identity_mismatch");
   const actions=(x.job.steps||[]).flatMap(s=>(s.actions||[]).map(a=>({...a,execution:s.execution}))).filter(a=>Number.isSafeInteger(a.stepNumber)&&Number.isSafeInteger(a.execution));
   if(!actions.length)return {steps:0};
   const a=actions.find(a=>a.exitCode!==undefined&&a.exitCode!==0)||actions[0];
   const params={step_num:a.stepNumber,execution:a.execution,stream:"stdout",max_chars:4000};
   const l=await read(path+"/logs",params),r=await mrpc("get_job_logs",{job_id:job.id,...params});
   assert(typeof l.output==="string"&&l.output===r.output,"content_mismatch");
   const t=await read(path+"/tests",{max_chars:4000}),mt=await mrpc("get_job_test_results",{job_id:job.id,max_chars:4000});
   assert(typeof t.results==="string"&&t.results===mt.results,"content_mismatch");
   logged=true;return {steps:actions.length,log_chars:l.output.length,test_chars:t.results.length};
  });
 }
 assert(logged&&downloaded,"no_fixture");
 await probe("unsafe_artifact_path_denied",async()=>{await call("/api/v1/jobs/"+available[0].id+"/artifact?"+new URLSearchParams({...scope,artifact_path:"../credentials.txt"}),web,{expected:[400]});return {};});
 // Recovery must test the actual deployed 1.0 browser export helper, not the
 // developing 2.0 implementation. Exact immutable source is pinned above.
 const source=recovery?execFileSync("git",["show","32b18c7ac1b18e43fbdd69fde8b4be2838c90745:plugins/znect-ci-bridge/src/report-export.ts"],{encoding:"utf8",maxBuffer:65536}):readFileSync("plugins/znect-ci-bridge/src/report-export.ts","utf8");
 const first=source.indexOf("String.raw"+String.fromCharCode(96))+11,last=source.lastIndexOf(String.fromCharCode(96));
 const helper=runInNewContext(source.slice(first,last)+"\nprepareAssistantExport",{TextEncoder,Date,JSON,Set,Error});
 for(const profile of ["summary","diagnostic"])await probe("export_"+profile,async()=>{
  const out=await helper(path=>call(path,web).then(safe),scope.project_id,scope.connection_id,profile,()=>true),data=safe(JSON.parse(out.serialized));
  assert(data.export_profile===profile&&data.read_only===true&&data.assistant_handoff?.bearer_token_included===false,"export_invalid");
  if(profile==="diagnostic"&&data.completeness?.diagnostics_partial===true)assert(out.complete===false,"export_invalid");
  return {bytes:Buffer.byteLength(out.serialized),complete:out.complete,partial:data.completeness?.diagnostics_partial===true};
 });
 if(oldWeb&&oldMcp){
  const catalog=await call("/api/v1/projects",oldWeb),p=catalog.projects?.find(x=>x.id==="znect-build"||x.name?.toLowerCase().replace(/ /g,"-")==="znect-build");
  const oldScope=p?{project_id:p.id,connection_id:p.connections.find(x=>x.provider==="circleci")?.id}:null;
  if(oldScope?.connection_id){
   const j=available.find(x=>x.status==="failed");
   if(j)try{await call("/api/v1/jobs/"+j.id+"/artifacts?"+new URLSearchParams(oldScope),oldWeb);limitations.legacy_artifacts="available";}catch(e){limitations.legacy_artifacts=code(e);}
  }
 }
}catch(e){checks.session_acceptance={status:"failed",code:code(e)};}
finally{
 if(owned){
  try{await call("/public/session",alias,{method:"DELETE",expected:[204,401]});await call("/api/v1/projects",alias,{expected:[401]});if(web)await call("/api/v1/projects",web,{expected:[401]});checks.cleanup={status:"passed"};}
  catch(e){checks.cleanup={status:"failed",code:"cleanup_failed"};}
 }
}
console.log(JSON.stringify({final_session_audit:{checks,limitations}}));
if(!checks.cleanup||Object.values(checks).some(x=>x.status!=="passed"))process.exitCode=1;
