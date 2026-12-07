// Read-only current public native 2.0 observed log acceptance, no provider PAT or writes.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync,mkdtempSync,rmSync,statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {collectObservedLog,privateFileSink} from "../../plugins/znect-ci-bridge/scripts/observed-log-client.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",path=".github/znect-cloudflare-request.json";
const source="41eaae218266f994867aa947437d132e7a9634ee",origin="https://znect-ci-bridge-public-candidate.znect699.workers.dev";
const fixed={operation:"native_log_audit",request_id:"native-public-log-20261207-01",source_sha:source,public_version:"85085097-6be5-4b83-879b-da18f76e1039",public_deployment:"741c6ebd-bb77-4e0f-b3da-b6835e56f5af"};
const need=(x,c)=>{if(!x)throw Error(c);};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hex=/^[a-f0-9]{64}$/;
const sha=/^[a-f0-9]{40}$/;
const hash=x=>createHash("sha256").update(x).digest("hex");
function parse(q){need(q&&Object.keys(q).length===Object.keys(fixed).length+1&&Object.entries(fixed).every(([k,v])=>q[k]===v)&&sha.test(q.prepared_sha||""),"grant_denied");return q;}
function git(args){return execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"}}).trim();}
function guard(){
 const h=git(["rev-parse","HEAD"]),q=parse(JSON.parse(readFileSync(path,"utf8"))),age=Date.now()-Number(git(["show","-s","--format=%ct",h]))*1000;
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===h&&age>=0&&age<25*60000,"context_or_expired");
 need(git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===h+"\trefs/heads/"+branch&&git(["rev-parse","HEAD^"])===q.prepared_sha&&git(["diff","--name-only",h+"^",h])===path&&git(["status","--porcelain","--untracked-files=no"])==="","stale_request");
 git(["merge-base","--is-ancestor",source,h]);need(git(["diff","--name-only",source,h,"--","plugins/znect-ci-bridge"]).split("\n").filter(Boolean).every(x=>/^plugins\/znect-ci-bridge\/(?:documentation|research)\//.test(x)),"accepted_source_changed");
 need(git(["rev-parse",source+":plugins/znect-ci-bridge/scripts/observed-log-client.mjs"])==="f222403c033e351a66a422fcf80079e783d8db0f","client_source_mismatch");
}
const identity=(x,mode)=>need(x?.service==="znect-ci-bridge"&&x.product_version==="2.0.0"&&x.active_mode===mode&&x.client_authentication==="verified_for_this_request"&&x.permissions==="read-only"&&x.diagnostic_protocol?.log_view_versions?.includes(2),"identity_mismatch");
const health=x=>need(x?.service==="znect-ci-bridge-public"&&x.status==="ok"&&x.product_version==="2.0.0"&&x.configured_source_sha===source&&x.legacy_backend==="available","wrong_public_runtime");
function scopeOf(c){const p=c?.projects?.filter(x=>x.id==="znect-build");need(p?.length===1,"scope_missing");const a=p[0].connections?.filter(x=>x.provider==="circleci");need(a?.length===1&&/^[a-z0-9][a-z0-9-]{1,62}$/.test(a[0].id),"scope_ambiguous");return {project_id:"znect-build",connection_id:a[0].id};}
const canon=x=>Array.isArray(x)?x.map(canon):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
const equal=(a,b)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));
function parity(a,b,job,args){
 for(const x of [a,b])need(x?.job_id===job&&x.project_id===args.project_id&&x.connection_id===args.connection_id&&x.step_num===Number(args.step_num)&&x.execution===Number(args.execution)&&x.stream===args.stream&&x.read_only===true&&x.log_view_version===2&&x.view==="range"&&hex.test(x.snapshot||"")&&x.provider_full_log_verified===false&&typeof x.output==="string"&&x.offset===Number(args.offset),"range_identity");
 const fields=["job_id","project_id","connection_id","step_num","execution","stream","log_view_version","view","coordinate_space","normalization","snapshot","source_truncated","coverage","source_bytes_read","observed_utf16_units","observed_lines","effective_max_chars","offset","end_offset","next_offset","observed_end_reached","truncated","output"];
 need(fields.every(k=>equal(a[k],b[k])),"range_transport_mismatch");
}
const rpcBody=(name,args)=>({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}});
const tools=new Set(["get_bridge_info","list_projects","list_recent_runs","get_run_details","get_job_details","get_job_logs"]);
const routes=/^\/(?:health|api\/v1\/(?:bridge|projects|runs(?:\/[a-f0-9-]{36})?|jobs\/[a-f0-9-]{36}(?:\/logs)?))$/;
async function execute(){
 guard();const w=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,m=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
 need(hex.test(w||"")&&hex.test(m||"")&&w!==m,"credentials_unavailable");
 const deadline=Date.now()+240000;let calls=0,phase="health",dir;
 const report={request_id:fixed.request_id,source_sha:source,checks:[],complete:false,provider_full_log_verified:false,physical_device_verified:false,cloud_writes:0,provider_pat_supplied:false};
 const pass=x=>report.checks.push(x);
 async function request(p,args={},key,body,expected=200){
  need(++calls<=65&&Date.now()<deadline,"request_budget");
  need(body?p==="/mcp"&&tools.has(body.params.name):routes.test(p),"route_denied");
  const u=new URL(p,origin);for(const [k,v] of Object.entries(args))u.searchParams.set(k,String(v));need(u.origin===origin,"origin_denied");
  const r=await fetch(u,{method:body?"POST":"GET",headers:{Origin:origin,Accept:"application/json, text/event-stream",...(key?{Authorization:"Bearer "+key}:{}),...(body?{"Content-Type":"application/json","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":body.params.name}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(Math.max(1,Math.min(30000,deadline-Date.now())))});
  if(r.status!==expected){await r.body?.cancel();throw Error("http_"+r.status);}
  if(expected!==200){await r.body?.cancel();return null;}
  let size=0;const chunks=[];for await(const c of r.body){size+=c.length;need(size<=500000,"response_limit");chunks.push(c);}
  const raw=Buffer.concat(chunks).toString("utf8");need(!raw.includes(w)&&!raw.includes(m),"credential_echo");
  let d;if(r.headers.get("content-type")?.includes("text/event-stream")){for(const l of raw.split(/\r?\n/))if(l.startsWith("data:")){const x=JSON.parse(l.slice(5));if(x.id===1){d=x;break;}}}else d=JSON.parse(raw);
  if(body){need(d?.id===1&&!d.error&&!d.result?.isError&&typeof d.result?.content?.[0]?.text==="string","mcp_error");return JSON.parse(d.result.content[0].text);}
  return d;
 }
 const read=(p,a={})=>request(p,a,w),rpc=(n,a={})=>request("/mcp",{},m,rpcBody(n,a));
 try{
  health(await request("/health"));pass("native_public_health");
  phase="auth";identity(await read("/api/v1/bridge"),"standard");identity(await rpc("get_bridge_info"),"mcp");
  await request("/api/v1/bridge",{},m,undefined,401);await request("/mcp",{},w,rpcBody("get_bridge_info",{}),401);pass("independent_existing_keys");
  phase="scope";const sc=scopeOf(await read("/api/v1/projects"));need(equal(sc,scopeOf(await rpc("list_projects"))),"scope_mismatch");pass("paired_build_scope");
  phase="select";const runs=await read("/api/v1/runs",{...sc,limit:30});need(Array.isArray(runs?.runs)&&runs.runs.length<=30,"runs_shape");
  let selected;const jobs=new Set();let probes=0;
  for(const status of ["failed","success"]){
   const run=runs.runs.find(x=>x.status===status&&uuid.test(x.id));if(!run)continue;
   const d=await read("/api/v1/runs/"+run.id,sc);need(d?.run?.id===run.id&&Array.isArray(d.workflows),"run_identity");
   for(const wf of d.workflows)for(const j of wf.jobs||[]){
    if(selected||jobs.size>=4||!uuid.test(j.id)||jobs.has(j.id))continue;jobs.add(j.id);
    const jd=await read("/api/v1/jobs/"+j.id,sc);need(jd?.job_id===j.id&&jd.job?.id===j.id,"job_identity");
    const steps=(jd.job.steps||[]).flatMap(s=>(s.actions||[]).map(t=>({step:t.stepNumber,execution:s.execution,exitCode:t.exitCode}))).filter(x=>Number.isSafeInteger(x.step)&&x.step>=0&&Number.isSafeInteger(x.execution)&&x.execution>=0).sort((a,b)=>Number(b.exitCode!==undefined&&b.exitCode!==0)-Number(a.exitCode!==undefined&&a.exitCode!==0));
    for(const st of steps.slice(0,2)){if(probes>=8)break;probes++;const a={...sc,step_num:st.step,execution:st.execution,stream:"stdout",log_version:2,view:"range",offset:0,max_chars:4096};
     const p=await read("/api/v1/jobs/"+j.id+"/logs",a);
     need(p?.job_id===j.id&&p.log_view_version===2&&p.provider_full_log_verified===false&&Number.isSafeInteger(p.observed_utf16_units),"probe_shape");
     if(!p.source_truncated&&p.observed_utf16_units>4096&&p.observed_utf16_units<=200000){selected={job:j.id,st,first:p};break;}
    }
   }
   if(selected)break;
  }
  report.selection_probes=probes;need(selected,"eligible_long_log_not_found");pass("eligible_observed_log");
  phase="collection";const {job,st,first}=selected;const maxChars=Math.max(4096,Math.ceil(first.observed_utf16_units/8)+128);need(maxChars<=30000,"page_budget");
  dir=mkdtempSync(join(tmpdir(),"znect-native-log-"));const output=join(dir,"observed.txt");let paired=0;const digest=createHash("sha256");
  const receipt=await collectObservedLog({origin,scope:{provider:"circleci",projectId:sc.project_id,connectionId:sc.connection_id,jobId:job,step:st.step,execution:st.execution,stream:"stdout"},token:w,sink:privateFileSink(output),maxChars,maxPages:9,maxSourceBytes:225*1024*1024,deadlineMs:Math.min(180000,deadline-Date.now()),allowPrefix:false,fetcher:async(url,options)=>{
   const u=new URL(url);need(u.origin===origin&&u.pathname==="/api/v1/jobs/"+job+"/logs"&&options.method==="GET"&&options.headers.Authorization==="Bearer "+w,"collector_target");
   need(++calls<=65,"request_budget");const response=await fetch(url,options);if(response.status!==200)return response;
   const clone=response.clone();let n=0;const chunks=[];for await(const c of clone.body){n+=c.length;need(n<=85000,"page_response_limit");chunks.push(c);}
   const raw=Buffer.concat(chunks).toString("utf8");need(!raw.includes(w)&&!raw.includes(m),"credential_echo");const a=JSON.parse(raw),args=Object.fromEntries(u.searchParams);
   const rpcArgs={...args,job_id:job,step_num:Number(args.step_num),execution:Number(args.execution),log_version:2,offset:Number(args.offset),max_chars:Number(args.max_chars)};
   const b=await rpc("get_job_logs",rpcArgs);parity(a,b,job,args);need(a.snapshot===first.snapshot,"selection_snapshot_changed");digest.update(a.output);paired++;return response;
  }});
  const data=readFileSync(output);need((statSync(output).mode&0o777)===0o600&&hash(data)===digest.digest("hex")&&receipt.pages===paired&&paired>=2&&receipt.observed_utf16_units===first.observed_utf16_units&&receipt.coverage==="provider_response_eof"&&receipt.complete_observed_view===true,"file_integrity");
  report.observed={pages:paired,utf16_units:receipt.observed_utf16_units,utf8_bytes:data.length,lines:receipt.observed_lines,source_bytes_read_sum:receipt.source_bytes_read_sum,coverage:receipt.coverage,content_sha256:hash(data),snapshot:receipt.snapshot,private_file_mode:"0600",full_provider_log_verified:false};pass("shipping_collector_paired_pages_and_private_file");
  phase="final";health(await request("/health"));pass("final_native_public_health");report.complete=true;
 }catch(e){report.failure={phase,code:/^[a-z0-9_]{1,80}$/.test(e?.message||"")?e.message:"operation_failed"};process.exitCode=1;}
 finally{if(dir){rmSync(dir,{recursive:true,force:true});report.private_file_cleanup=true;}report.calls=calls;console.log("NATIVE_PUBLIC_LOG_AUDIT "+JSON.stringify(report));}
}
function selfTest(){
 const q={...fixed,prepared_sha:"a".repeat(40)};assert.equal(parse(q),q);assert.throws(()=>parse({...q,extra:1}));assert.throws(()=>parse({...q,source_sha:"b".repeat(40)}));
 const sc={project_id:"znect-build",connection_id:"build-circleci"},job="123e4567-e89b-42d3-a456-426614174003",args={...sc,step_num:1,execution:0,stream:"stdout",offset:0},p={...args,job_id:job,read_only:true,log_view_version:2,view:"range",snapshot:"a".repeat(64),provider_full_log_verified:false,output:"test"};
 parity(p,p,job,args);for(const v of [{output:"other"},{snapshot:"b".repeat(64)},{project_id:"other"},{provider_full_log_verified:true},{offset:1}])assert.throws(()=>parity(p,{...p,...v},job,args));
 assert.throws(()=>scopeOf({projects:[]}));assert.throws(()=>health({status:"ok",product_version:"1.0.0"}));
 console.log("NATIVE_PUBLIC_LOG_FIXTURES 11/11 PASS");
}
try{if(process.argv[2]==="--self-test")selfTest();else if(process.argv[2]==="--validate-request")guard();else if(process.argv[2]==="--execute")await execute();else throw Error("argument_denied");}catch(e){console.error("NATIVE_PUBLIC_LOG_FAILED "+(/^[a-z0-9_]{1,80}$/.test(e?.message||"")?e.message:"operation_failed"));process.exitCode=1;}
