// Isolated 2.0 hosted Web/REST acceptance; no MCP, production keys or build dispatch.
import {readFileSync} from "node:fs";
import {randomBytes,createHash} from "node:crypto";
import assert from "node:assert/strict";
const ORIGIN="https://znect-ci-bridge-public-e6-oauth-staging.znect699.workers.dev";
const SOURCE="119c2385223c85b5b866958783eeb95d63e6caba";
const ID="e6-web-staging-diagnostic-fixed-20261205";
const DISCOVERY_ID="e8-staging-discovery-20261205-091700";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KEY=/^[0-9a-f]{64}$/;
const SESSION=/^[0-9a-f]{64}\.[0-9a-f]{64}$/;
const NAME="E6 isolated Web acceptance";
const check=(x,code)=>{if(!x)throw Error(code);};
const safeCode=e=>/^(?:http_[1-5]\d\d|wrong_runtime|missing_pat|invalid_request|invalid_response|response_limit|scope_mismatch|session_invalid|secret_leak|identity_mismatch|no_evidence|cleanup_failed|network_failure)$/.test(e?.message)?e.message:"probe_failed";
const hashId=v=>createHash("sha256").update(v.toLowerCase()).digest("hex");
const status=v=>["failed","success","succeeded","started","running","queued","canceled","cancelled","ended","not_run","blocked","on_hold","error"].includes(v)?v:"unknown";
const signatures=[
 ["timeout",/context deadline exceeded|timed out|No output has been received/i],
 ["disk",/No space left on device|DISK_SPACE_INSUFFICIENT/i],
 ["memory",/out of memory|oom-kill|killed signal terminated program/i],
 ["network",/Temporary failure resolving|Could not resolve host|Connection refused/i],
 ["permission",/Permission denied|Operation not permitted/i],
 ["integrity",/(?:hash|digest|checksum|sha256)[^\n]*mismatch|LOCK_MISMATCH/i],
 ["link",/undefined reference|undefined symbol|cannot find -l/i],
 ["include",/fatal error:.*(?:file not found|No such file)|cannot find package/i],
 ["gradle",/BUILD FAILED|FAILURE: Build failed|Could not resolve all files/i],
 ["compile",/fatal error:|ninja: build stopped|make(?:\[\d+\])?: \*\*\*/i]
];
function hypotheses(value){return signatures.filter(([,re])=>re.test(value)).map(([k])=>k);}
function logProjection(x){
 const result={chars:x.output.length,truncated:x.truncated===true,coverage:["provider_response_eof","bounded_provider_prefix"].includes(x.coverage)?x.coverage:"unverified",provider_full_log_verified:false,signatures:hypotheses(x.output),signature_scope:"returned_output_only"};
 // Copy only fixed fields; arbitrary excerpts, identifiers and error strings never leave the runner.
 const int=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
 if(int(x.observed_utf16_units,x.output.length,32*1024*1024)&&int(x.observed_lines,0,x.observed_utf16_units)){
  result.observed_chars=x.observed_utf16_units;result.observed_lines=x.observed_lines;
  if(x.diagnostic_matches&&typeof x.diagnostic_matches==="object"&&!Array.isArray(x.diagnostic_matches)){
   const out={};
   for(const kind of ["timeout","error","warning"]){
    const m=x.diagnostic_matches[kind];
    if(m&&int(m.count,1,x.observed_lines)&&int(m.first_line,1,x.observed_lines)&&int(m.last_line,m.first_line,x.observed_lines)&&m.count<=m.last_line-m.first_line+1){
     out[kind]={matching_lines:m.count,first_line:m.first_line,last_line:m.last_line};
     if(typeof m.last_excerpt==="string"&&m.last_excerpt.length<=320){result.signatures=[...new Set([...result.signatures,...hypotheses(m.last_excerpt)])].sort();result.signature_scope="returned_output_and_scan_excerpt";}
    }
   }
   if(Object.keys(out).length)result.scan_matches=out;
  }
 }
 return result;
}
function artifactProjection(type,x){
 const r={type,chars:x.content.length,truncated:x.truncated===true,signatures:hypotheses(x.content)};
 if(!r.truncated&&type==="exit-code.txt"&&/^\d{1,3}$/.test(x.content.trim())&&Number(x.content.trim())<=255)r.exit_code=Number(x.content.trim());
 if(!r.truncated&&type==="phase.txt"&&["image","transfer","prepare","native","package","complete"].includes(x.content.trim()))r.phase=x.content.trim();
 if(!r.truncated&&type==="diagnostics.json"){try{const d=JSON.parse(x.content);if(Number.isInteger(d.returncode)&&Math.abs(d.returncode)<=255)r.exit_code=d.returncode;}catch{}}
 return r;
}
function requestShape(q){
 check(q&&Object.keys(q).sort().join(",")==="operation,request_id,source_sha"&&q.source_sha===SOURCE&&
 ((q.operation==="web_staging_acceptance"&&q.request_id===ID)||(q.operation==="web_staging_discovery"&&q.request_id===DISCOVERY_ID)),"invalid_request");
 return q;
}
// Fresh anonymous discovery only. No credentials, registration, session, upload or mutation.
async function discovery(fetcher=fetch){
 const checks={},statuses={};let stage="health";
 const get=async(path,expected)=>{
  const response=await fetcher(ORIGIN+path,{method:"GET",headers:{Accept:"application/json"},redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(15000)});
  statuses[stage]=response.status;
  check(response.status===expected,"http_"+response.status);
  if(expected===401){
   const challenge=response.headers.get("www-authenticate")||"";
   await response.body?.cancel();
   return challenge;
  }
  const chunks=[];let n=0;for await(const c of response.body){n+=c.length;check(n<=65536,"response_limit");chunks.push(c);}
  try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("invalid_response");}
 };
 try{
  const h=await get("/health",200);
  check(h.status==="ok"&&h.product_version==="2.0.0"&&h.configured_source_sha===SOURCE&&h.legacy_backend==="not_configured","wrong_runtime");checks.health=true;
  stage="issuer";const a=await get("/.well-known/oauth-authorization-server",200);
  check(a.issuer===ORIGIN&&a.authorization_endpoint===ORIGIN+"/oauth/authorize"&&a.token_endpoint===ORIGIN+"/oauth/token"&&a.authorization_response_iss_parameter_supported===true&&a.code_challenge_methods_supported?.includes("S256"),"identity_mismatch");checks.issuer=true;
  stage="resource";const r=await get("/.well-known/oauth-protected-resource/mcp/oauth",200);
  check(r.resource===ORIGIN+"/mcp/oauth"&&Array.isArray(r.authorization_servers)&&r.authorization_servers.length===1&&r.authorization_servers[0]===ORIGIN&&r.scopes_supported?.includes("ci:read"),"identity_mismatch");checks.resource=true;
  stage="mcp_denial";const c=await get("/mcp/oauth",401);
  check(/^Bearer\b/i.test(c)&&c.includes(ORIGIN+"/.well-known/oauth-protected-resource/mcp/oauth"),"identity_mismatch");checks.mcp_denial=true;
  stage="web_denial";await get("/api/v1/projects",401);checks.web_denial=true;
  return {request_id:DISCOVERY_ID,source_sha:SOURCE,scope:"anonymous_hosted_discovery_only",checks,statuses,complete:true,mutated:false};
 }catch(e){return {request_id:DISCOVERY_ID,source_sha:SOURCE,scope:"anonymous_hosted_discovery_only",checks,statuses,complete:false,mutated:false,failure:{stage,code:safeCode(e)}};}
}
function client(fetcher=fetch){
 return async(path,{token,method="GET",body,expected=[200]}={})=>{
  check(path.startsWith("/")&&!path.startsWith("//")&&new URL(path,ORIGIN).origin===ORIGIN,"invalid_request");
  let r;try{r=await fetcher(ORIGIN+path,{method,headers:{Origin:ORIGIN,Accept:"application/json",...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(60000)});}catch{throw Error("network_failure");}
  if(!expected.includes(r.status)){await r.body?.cancel().catch(()=>{});throw Error("http_"+r.status);}
  if(r.status!==200&&r.status!==201){await r.body?.cancel().catch(()=>{});return {http:r.status};}
  const chunks=[];let n=0;for await(const c of r.body){n+=c.length;check(n<=1000000,"response_limit");chunks.push(c);}
  try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("invalid_response");}
 };
}
async function acceptance({pat,call,alias=randomBytes(32).toString("hex")}){
 const report={receipt_version:2,request_id:ID,source_sha:SOURCE,transport:"web-rest",executor:"protected-github-actions",direct_chat_http:false,checks:{},evidence:{},cleanup:"not_needed",complete:false};
 const pass=(k)=>{report.checks[k]=true;};
 let possible=false,web,mcp,stage="health";
 const secrets=[pat,alias].filter(Boolean);
 const safe=v=>{check(!secrets.some(s=>JSON.stringify(v).includes(s)),"secret_leak");return v;};
 try{
  const h=await call("/health");check(h?.service==="znect-ci-bridge-public"&&h.status==="ok"&&h.configured_source_sha===SOURCE&&h.legacy_backend==="not_configured","wrong_runtime");pass(stage);
  check(typeof pat==="string"&&/^[!-~]{8,512}$/.test(pat)&&KEY.test(alias),"missing_pat");
  stage="anonymous_denied";await call("/api/v1/projects",{expected:[401]});pass(stage);
  stage="session";possible=true;
  let s;try{s=await call("/public/session",{method:"POST",expected:[201],body:{circleToken:pat,projects:[{name:NAME,repository:"https://github.com/Znect-god/znect-build",circleProject:"gh/Znect-god/znect-build"}],remember:false,manualWebToken:alias}});}catch(e){if(e.message==="http_409")possible=false;throw e;}
  web=s?.webToken;mcp=s?.mcpToken;check(SESSION.test(web||"")&&SESSION.test(mcp||"")&&web!==mcp&&Date.parse(s.expiresAt)>Date.now(),"session_invalid");secrets.push(web,mcp);pass(stage);
  stage="scope";const p=safe(await call("/api/v1/projects",{token:web}));const project=p.projects?.[0],conn=project?.connections?.[0];
  check(p.projects?.length===1&&project.name===NAME&&project.connections?.length===1&&conn.provider==="circleci"&&/^[a-zA-Z0-9_-]{1,128}$/.test(project.id||"")&&/^[a-zA-Z0-9_-]{1,128}$/.test(conn.id||""),"scope_mismatch");pass(stage);
  const scope={project_id:project.id,connection_id:conn.id};
  const read=(path,params={})=>call(path+"?"+new URLSearchParams({...scope,...params}),{token:web}).then(safe);
  stage="wrong_mode";await call("/api/v1/projects",{token:mcp,expected:[401]});pass(stage);
  stage="foreign_scope";const denied=await call("/api/v1/runs?"+new URLSearchParams({...scope,project_id:"e6-foreign-scope",limit:"1"}),{token:web,expected:[404]});check(denied.http===404,"scope_mismatch");report.evidence.foreign_scope_http=denied.http;pass(stage);
  stage="runs";const list=await read("/api/v1/runs",{limit:30});check(Array.isArray(list.runs)&&list.runs.length<=30&&list.runs.length>0,"no_evidence");report.evidence.run_count=list.runs.length;pass(stage);
  const candidates=list.runs.filter(r=>UUID.test(r?.id||"")&&["failed","success","succeeded"].includes(r.status)).sort((a,b)=>Number(b.status==="failed")-Number(a.status==="failed")).slice(0,3);
  const jobs=new Map();stage="run_details";
  for(const r of candidates){
   const d=await read("/api/v1/runs/"+r.id);check(d?.run?.id===r.id&&Array.isArray(d.workflows),"identity_mismatch");
   for(const w of d.workflows)for(const j of w.jobs||[])if(UUID.test(j?.id||"")&&UUID.test(w?.workflow?.id||""))jobs.set(j.id,{workflow:w.workflow.id,run:r.id,run_status:status(r.status)});
   if(jobs.size===0&&r.status==="failed"){
    const observed=await read("/api/v1/diagnostics/"+r.id,{mode:"observed"});check(observed?.run?.id===r.id,"identity_mismatch");
    for(const w of observed.workflows||[])for(const e of w.failed_jobs||[])if(UUID.test(e?.job?.id||"")&&UUID.test(w?.workflow?.id||""))jobs.set(e.job.id,{workflow:w.workflow.id,run:r.id,run_status:status(r.status)});
   }
   if(jobs.size>=4)break;
  }
  check(jobs.size>0,"no_evidence");pass(stage);
  report.evidence.logs=[];report.evidence.artifacts=[];
  for(const [id,identity] of [...jobs].slice(0,4)){
   const wid=identity.workflow,refs={run_sha256:hashId(identity.run),workflow_sha256:hashId(wid),job_sha256:hashId(id),run_status:identity.run_status};
   const path="/api/v1/jobs/"+id;stage="job_identity";const d=await read(path);
   check(d.job_id===id&&d.job?.id===id&&d.job?.workflowId===wid&&d.project_id===scope.project_id&&d.connection_id===scope.connection_id&&d.read_only===true,"identity_mismatch");
   if(!report.evidence.logs.some(x=>x.chars>0)){
    stage="logs";const actions=(d.job.steps||[]).flatMap(s=>(s.actions||[]).map(a=>({...a,execution:s.execution}))).filter(a=>Number.isSafeInteger(a.stepNumber)&&a.stepNumber>=0&&Number.isSafeInteger(a.execution)&&a.execution>=0);
    const a=actions.find(a=>a.status==="failed"||Number.isInteger(a.exitCode)&&a.exitCode!==0)||actions[0];
    if(a)for(const stream of ["stdout","stderr"]){
     try{const x=await read(path+"/logs",{step_num:a.stepNumber,execution:a.execution,stream,max_chars:40000,view:"scan"});
      check(x.job_id===id&&x.project_id===scope.project_id&&x.connection_id===scope.connection_id&&x.step_num===a.stepNumber&&x.execution===a.execution&&x.stream===stream&&typeof x.output==="string"&&x.output.length<=40000,"identity_mismatch");
      report.evidence.logs.push({...refs,job_status:status(d.job.status),step:a.stepNumber,execution:a.execution,exit_code:Number.isInteger(a.exitCode)&&Math.abs(a.exitCode)<=255?a.exitCode:null,stream,...logProjection(x)});
     }catch(e){if(e.message==="http_429"||e.message==="secret_leak"||e.message==="identity_mismatch")throw e;report.evidence.log_error=safeCode(e);}
    }
   }
   if(!report.evidence.artifacts.some(x=>x.chars>0)){
    stage="artifacts";const x=await read(path+"/artifacts");check(x.job_id===id&&x.project_id===scope.project_id&&x.connection_id===scope.connection_id&&Array.isArray(x.artifacts),"identity_mismatch");
    const allowed=["diagnostics.json","assistant-summary.json","phase.txt","exit-code.txt","build.log"];
    const rows=x.artifacts.filter(a=>typeof a.path==="string"&&a.path.length<=512&&allowed.includes(a.path.split("/").pop())&&!a.path.split("/").some(y=>!y||y==="."||y==="..")&&!/\\|[\u0000-\u001f\u007f]|(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(a.path));
    const row=allowed.map(n=>rows.find(a=>a.path.split("/").pop()===n)).find(Boolean);
    if(row){const params={artifact_path:row.path,max_chars:40000,...(Number.isSafeInteger(row.execution)&&row.execution>=0?{execution:row.execution}:{})};const v=await read(path+"/artifact",params);
     check(v.job_id===id&&v.project_id===scope.project_id&&v.connection_id===scope.connection_id&&v.artifact_path===row.path&&(params.execution===undefined||v.execution===params.execution)&&typeof v.content==="string"&&v.content.length<=40000,"identity_mismatch");
     report.evidence.artifacts.push({...refs,...artifactProjection(row.path.split("/").pop(),v)});
    }
   }
   if(report.evidence.logs.some(x=>x.chars>0)&&report.evidence.artifacts.some(x=>x.chars>0))break;
  }
  stage="evidence";check(report.evidence.logs.some(x=>x.chars>0)&&report.evidence.artifacts.some(x=>x.chars>0),"no_evidence");pass(stage);
  stage="repeat_authenticated_read";const again=safe(await call("/api/v1/projects",{token:alias}));check(again.projects?.length===1&&again.projects[0].id===scope.project_id&&again.projects[0].connections?.[0]?.id===scope.connection_id,"scope_mismatch");pass(stage);
 }catch(e){report.failure={stage,code:safeCode(e)};}
 finally{
  if(possible){try{await call("/public/session",{method:"DELETE",token:alias,expected:[204,401]});await call("/api/v1/projects",{token:alias,expected:[401]});if(web)await call("/api/v1/projects",{token:web,expected:[401]});report.cleanup="confirmed";}catch{report.cleanup="unconfirmed";}}
 }
 report.complete=!report.failure&&report.cleanup==="confirmed";return report;
}
async function selfTest(){
 const a="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",b="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",c="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
 const alias="a".repeat(64),web="b".repeat(64)+"."+"c".repeat(64),mcp="d".repeat(64)+"."+"e".repeat(64),pat="TEST_PAT_NOT_PRINTED";
 const q={operation:"web_staging_acceptance",request_id:ID,source_sha:SOURCE};requestShape(q);assert.throws(()=>requestShape({...q,source_sha:"0".repeat(40)}));assert.throws(()=>requestShape({...q,extra:true}));
 const catalog={projects:[{id:"project-1",name:NAME,connections:[{id:"circleci",provider:"circleci"}]}]},base={job_id:c,project_id:"project-1",connection_id:"circleci",read_only:true};
 const fixture=()=>{let revoked=false;return async(path,o={})=>{const u=new URL(path,ORIGIN),p=u.pathname;
 if(p==="/health")return {service:"znect-ci-bridge-public",status:"ok",configured_source_sha:SOURCE,legacy_backend:"not_configured"};
 if(p==="/public/session"&&o.method==="POST")return {webToken:web,mcpToken:mcp,expiresAt:new Date(Date.now()+3600000).toISOString()};
 if(p==="/public/session"&&o.method==="DELETE"){revoked=true;return {http:204};}
 if(p==="/api/v1/projects"){if(!o.token||o.token===mcp||revoked)return {http:401};return catalog;}
 if(u.searchParams.get("project_id")==="e6-foreign-scope")return {http:404};
 if(p==="/api/v1/runs")return {runs:[{id:a,status:"failed"}]};
 if(p==="/api/v1/runs/"+a)return {run:{id:a},workflows:[{workflow:{id:b},jobs:[{id:c}]}]};
 if(p==="/api/v1/jobs/"+c)return {...base,job:{id:c,workflowId:b,steps:[{execution:0,actions:[{stepNumber:2,status:"failed"}]}]}};
 if(p.endsWith("/logs"))return {...base,step_num:2,execution:0,stream:u.searchParams.get("stream"),output:"context deadline exceeded private fixture",coverage:"provider_response_eof"};
 if(p.endsWith("/artifacts"))return {...base,artifacts:[{path:"report/diagnostics.json",execution:0}]};
 if(p.endsWith("/artifact"))return {...base,artifact_path:"report/diagnostics.json",execution:0,content:"private artifact"};
 throw Error("invalid_request");};};
 const r=await acceptance({pat,alias,call:fixture()});assert(r.complete&&r.cleanup==="confirmed"&&r.evidence.logs.length===2&&r.evidence.artifacts.length===1);assert(!JSON.stringify(r).includes(pat)&&!JSON.stringify(r).includes("private fixture")&&!JSON.stringify(r).includes(alias)&&!JSON.stringify(r).includes(c));assert(r.evidence.logs[0].signatures.includes("timeout")&&r.evidence.logs[0].job_sha256===hashId(c)&&r.evidence.artifacts[0].job_sha256===hashId(c)&&r.evidence.foreign_scope_http===404);assert.equal(artifactProjection("exit-code.txt",{content:"1\n",truncated:false}).exit_code,1);assert.equal(artifactProjection("exit-code.txt",{content:"1",truncated:true}).exit_code,undefined);await assert.rejects(()=>client(async()=>new Response("{}",{status:200}))("/api/v1/projects",{expected:[401]}),/http_200/);
 let calls=0;const bad=await acceptance({pat,alias,call:async()=>{calls++;return {status:"ok",configured_source_sha:"wrong"};}});assert(calls===1&&bad.failure.code==="wrong_runtime"&&bad.cleanup==="not_needed");
 const f=fixture();const fail=await acceptance({pat,alias,call:async(p,o)=>p.includes("/logs")?{job_id:"foreign"}:f(p,o)});assert(!fail.complete&&fail.cleanup==="confirmed"&&fail.failure.code==="identity_mismatch");
 const dq={operation:"web_staging_discovery",request_id:DISCOVERY_ID,source_sha:SOURCE};assert.equal(requestShape(dq),dq);assert.throws(()=>requestShape({...dq,request_id:ID}));assert.throws(()=>requestShape({...dq,source_sha:"0".repeat(40)}));
 const discoveryFixture=async(url,o)=>{
  assert.equal(o.method,"GET");assert.equal(o.credentials,"omit");assert(!Object.keys(o.headers).some(k=>k.toLowerCase()==="authorization"));
  const p=new URL(url).pathname;
  const body=p==="/health"?{status:"ok",product_version:"2.0.0",configured_source_sha:SOURCE,legacy_backend:"not_configured"}:p==="/.well-known/oauth-authorization-server"?{issuer:ORIGIN,authorization_endpoint:ORIGIN+"/oauth/authorize",token_endpoint:ORIGIN+"/oauth/token",authorization_response_iss_parameter_supported:true,code_challenge_methods_supported:["S256"]}:p==="/.well-known/oauth-protected-resource/mcp/oauth"?{resource:ORIGIN+"/mcp/oauth",authorization_servers:[ORIGIN],scopes_supported:["ci:read"]}:null;
  return body?new Response(JSON.stringify(body),{status:200}):new Response(null,{status:401,headers:{"www-authenticate":'Bearer resource_metadata="'+ORIGIN+'/.well-known/oauth-protected-resource/mcp/oauth"'}});
 };
 assert((await discovery(discoveryFixture)).complete);
 const deniedProbe=await discovery(async(u,o)=>u.endsWith("/mcp/oauth")&&!u.includes(".well-known")?new Response("{}",{status:200}):discoveryFixture(u,o));assert(!deniedProbe.complete&&deniedProbe.failure.stage==="mcp_denial");
 console.log("E6 staging Web fixtures + E8 anonymous discovery fixtures PASS");
}
try{
 if(process.argv[2]==="--self-test")await selfTest();
 else{
  check(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1","invalid_request");
  const q=requestShape(JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8")));
  if(q.operation==="web_staging_discovery"){
   const r=await discovery();console.log("E8_STAGING_DISCOVERY_RECEIPT "+JSON.stringify(r));if(!r.complete)process.exitCode=1;
  }else{
   const r=await acceptance({pat:process.env.CIRCLECI_ACCEPTANCE_TOKEN,call:client()});
   console.log("E6_WEB_STAGING_RECEIPT "+JSON.stringify(r));if(!r.complete)process.exitCode=1;
  }
 }
}catch(e){console.error("E6_WEB_STAGING_FAILED "+safeCode(e));process.exitCode=1;}
