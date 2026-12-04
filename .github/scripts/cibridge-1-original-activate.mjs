// Exact 1.0 original candidate preview and activation, rollback on failure.
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {cloud,fingerprint,deployment} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
const old="7002604c-3354-435b-b4a7-7700ef69b5c1",next="459327a0-7e85-4be2-9d71-3a3726cbb199",oldDeployment="b8802d0e-4142-4830-95e8-e1fd5908a6e1";
const oldSource="f4c5af29b3acff735896c6674560b8fecb4126d1",source="ae2f6f0a9cbbef3b6bfecf8254539b43756d84aa";
const fp="733c3a9b8261c764fa1aa3e9012281ee580a36a14abfdb225927750250ec111e",digest="8ed7e457342e3ec63518e1482a381be265380ff9f91f62b7204cbdcf7124d4f8";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",origin="https://znect-ci-bridge.znect699.workers.dev",publicOrigin="https://znect-ci-bridge-public-candidate.znect699.workers.dev";
const req={operation:"preview-activate-original-1.0-health-corrected",version:next,source_sha:source,validation_run:47301312992,inspection_run:47303258971,digest_run:47304174444};
const need=(ok,code)=>{if(!ok)throw Error(code);},uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,hash=x=>createHash("sha256").update(x).digest("hex");
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function current(){
 const env={PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"};
 const git=args=>execFileSync("git",args,{env,encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&head===process.env.GITHUB_SHA&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"request_stale");
 need(git(["diff","--name-only","HEAD^","HEAD"])===".github/cibridge-1-maintenance-check.json","request_diff_invalid");
 need(JSON.stringify(JSON.parse(readFileSync(".github/cibridge-1-maintenance-check.json","utf8")))===JSON.stringify(req),"request_mismatch");
}
function checkAlloc(list,id,mode){
 const d=list?.deployments?.[0],v=d?.versions;need(uuid.test(d?.id||"")&&(!id||d.id===id)&&Array.isArray(v),"allocation_unknown");
 const wanted=mode==="old"?[[old,100]]:mode==="stage"?[[old,100],[next,0]]:[[next,100]];
 need(v.length===wanted.length&&wanted.every(([version,percentage])=>v.filter(x=>x.version_id===version&&x.percentage===percentage).length===1),"allocation_changed");
 return d.id;
}
function candidateMeta(v,stage){
 need(v.id===next&&v.annotations?.["workers/tag"]===source,"candidate_identity");
 const rt=v.resources?.script_runtime;
 need(rt?.migration_tag==="v1"||(!stage&&rt?.migration_tag==null),"migration_unconfirmed");
 // Only the documented inactive-version null tag is normalized for comparison.
 const adjusted={...v,resources:{...v.resources,script_runtime:{...rt,migration_tag:"v1"}}};
 need(fingerprint(adjusted)===fp,"candidate_binding_changed");
}
const get=()=>cloud({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN});
async function resources(read,stage){
 const [a,b,s,h,l]=await Promise.all([read("/versions/"+old),read("/versions/"+next),read("/schedules"),read("/subdomain"),read("/versions?per_page=1")]);
 need(a.id===old&&a.annotations?.["workers/tag"]===oldSource&&fingerprint(a)===fp,"old_resources_changed");candidateMeta(b,stage);
 need(s.schedules?.length===1&&s.schedules[0].cron==="* * * * *"&&h.enabled===true&&h.previews_enabled===true&&l.items?.[0]?.id===next,"routing_changed");
}
async function request(host,path,token,override,expected=200,payload=null){
 need([origin,publicOrigin].includes(host)&&/^\/(?:health|mcp|api\/v1\/(?:projects|runs(?:\/[a-f0-9-]{36})?|jobs\/[a-f0-9-]{36}(?:\/logs)?))?(?:\?.*)?$/.test(path)&&new URL(path,host).origin===host,"request_path_denied");
 need(!override||host===origin&&override===next,"override_denied");
 let r;try{r=await fetch(host+path,{method:payload?"POST":"GET",headers:{Accept:"application/json, text/event-stream",...(token?{Authorization:"Bearer "+token}:{}),...(override?{"Cloudflare-Workers-Version-Overrides":'znect-ci-bridge="'+next+'"'}:{}),...(payload?{"content-type":"application/json","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":payload.params.name}:{})},...(payload?{body:JSON.stringify(payload)}:{}),redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(60000)});}catch{throw Error("transport_failed");}
 if(r.status!==expected){await r.body?.cancel().catch(()=>{});throw Error("http_"+r.status);}
 if(expected!==200){await r.body?.cancel().catch(()=>{});return null;}
 let n=0;const chunks=[];for await(const part of r.body){n+=part.length;need(n<=1024*1024,"response_limit");chunks.push(part);}
 const raw=Buffer.concat(chunks).toString("utf8");need(![process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,process.env.LEGACY_MCP_ACCEPTANCE_TOKEN].filter(Boolean).some(x=>raw.includes(x)),"secret_leak");
 if(r.headers.get("content-type")?.includes("text/event-stream")){for(const line of raw.split(/\r?\n/)){if(line.startsWith("data:")){const d=JSON.parse(line.slice(5));if(d.id===1)return d;}}throw Error("mcp_response_missing");}
 return JSON.parse(raw);
}
const scope={project_id:"znect-build",connection_id:"circleci-main"};
const withScope=(path,more={})=>path+"?"+new URLSearchParams({...scope,...more});
const jobHash="4d2577f0de036f7f78ce2e9edb9f62d67c61d81ff06852266f6a2e0d62a6872c",workflowHash="9a1fdf54a98da9fb750ec7597fb4a15ae44646eef7b1cbe67671fd5c4610d729",recipeHash="197e78cfc4131ab8e626cda01a8df4f2e1876dbcbe6c3bcc64186780007eb35c";
async function fixture(web){
 const cat=await request(origin,"/api/v1/projects",web);
 need(cat.projects?.filter(p=>p.id===scope.project_id&&p.connections?.some(c=>c.id===scope.connection_id&&c.provider==="circleci")).length===1,"scope_denied");
 const rows=await request(origin,withScope("/api/v1/runs",{limit:30}),web);
 need(Array.isArray(rows.runs)&&rows.runs.length<=30,"run_list_invalid");
 const candidates=rows.runs.filter(r=>uuid.test(r.id||"")&&(hash(String(r.commitSha||"").toLowerCase())===recipeHash||Date.parse(r.createdAt)>=Date.parse("2026-12-03T22:44:00Z")&&Date.parse(r.createdAt)<=Date.parse("2026-12-03T23:00:00Z")));
 need(candidates.length>0&&candidates.length<=5,"historical_fixture_unavailable");
 const found=new Set();
 for(const r of candidates){
  const d=await request(origin,withScope("/api/v1/runs/"+r.id),web);
  need(d.run?.id===r.id&&Array.isArray(d.workflows),"run_identity");
  for(const w of d.workflows)for(const j of w.jobs??[])if(uuid.test(j.id||"")&&hash(j.id.toLowerCase())===jobHash&&(!w.workflow?.id||hash(w.workflow.id.toLowerCase())===workflowHash))found.add(j.id);
 }
 need(found.size===1,"historical_job_unavailable");
 const id=[...found][0],d=await request(origin,withScope("/api/v1/jobs/"+id),web);
 need(d.job_id===id&&d.project_id===scope.project_id&&d.connection_id===scope.connection_id&&d.job?.id===id&&hash(String(d.job.workflowId||"").toLowerCase())===workflowHash&&d.read_only===true&&d.job.steps?.some(s=>s.execution===0&&s.actions?.some(a=>a.stepNumber===104)),"historical_job_identity");
 return id;
}
function validateLog(v,id,advanced){
 need(v?.job_id===id&&v.project_id===scope.project_id&&v.connection_id===scope.connection_id&&v.read_only===true&&v.step_num===104&&v.execution===0&&v.stream==="stdout"&&typeof v.output==="string","log_identity");
 if(!advanced){need(v.log_view_version===undefined&&v.output.length<=40000&&v.truncated===true,"baseline_not_legacy");return {legacy:true,chars:v.output.length};}
 const m=v.diagnostic_matches?.timeout;
 need(v.log_view_version===1&&v.view==="scan"&&v.source_byte_cap===7*1024*1024&&v.coverage==="provider_response_eof"&&v.source_truncated===false&&v.provider_full_log_verified===false&&v.observed_end_reached===true&&Number.isSafeInteger(v.observed_lines)&&v.observed_lines>1000&&Number.isSafeInteger(v.observed_utf16_units)&&v.observed_utf16_units>40000&&m&&Number.isSafeInteger(m.last_line)&&m.last_line>0&&m.last_line<=v.observed_lines&&typeof m.last_excerpt==="string"&&/context deadline exceeded|deadline exceeded|timed out|timeout/i.test(m.last_excerpt)&&v.output.length<=30000,"large_live_log_unconfirmed");
 return {observed_lines:v.observed_lines,observed_chars:v.observed_utf16_units,timeout_last_line:m.last_line,summary_bytes:Buffer.byteLength(JSON.stringify(v)),coverage:v.coverage,provider_full_log_verified:false};
}
async function scan(host,id,web,override,advanced){return validateLog(await request(host,withScope("/api/v1/jobs/"+id+"/logs",{step_num:104,execution:0,stream:"stdout",max_chars:40000,view:"scan"}),web,override),id,advanced);}
async function auth(host,web,mcp,override){
 const h=await request(host,"/health",null,override);
 need(h.status==="ok"&&(host===origin?h.service==="znect-ci-bridge"&&h.mode==="read-only":h.product_version==="1.0.0"&&h.service==="znect-ci-bridge-public"&&h.legacy_backend==="available"),"health_invalid");
 await request(host,"/api/v1/projects",null,override,401);await request(host,"/api/v1/projects",mcp,override,401);
 const w=await request(host,"/api/v1/projects",web,override),rpc=await request(host,"/mcp",mcp,override,200,{jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"list_projects",arguments:{},_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}});
 need(!rpc.error&&!rpc.result?.isError&&rpc.result?.content?.[0]?.type==="text","mcp_invalid");
 const m=JSON.parse(rpc.result.content[0].text);
 need(w.projects?.some(p=>p.id===scope.project_id)&&JSON.stringify(w.projects.map(p=>p.id).sort())===JSON.stringify(m.projects?.map(p=>p.id).sort()),"catalog_parity");
}
async function deploy(read,expected,from,to){
 await checkAlloc(await read("/deployments?per_page=1"),expected,from);
 const versions=to==="stage"?[{version_id:old,percentage:100},{version_id:next,percentage:0}]:[{version_id:to==="old"?old:next,percentage:100}];
 const d=await read("/deployments",{strategy:"percentage",versions});
 need(uuid.test(d.id||""),"deployment_response_invalid");
 checkAlloc(await read("/deployments?per_page=1"),d.id,to);return d.id;
}
async function main(){
 current();const read=get(),web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{64}$/.test(web||"")&&/^[a-f0-9]{64}$/.test(mcp||"")&&web!==mcp,"acceptance_keys_missing");
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
 need(/^[a-f0-9]{32}$/i.test(account||"")&&typeof token==="string"&&token.length>0,"credentials_missing");
 const exact=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/workers/znect-ci-bridge/versions/"+next+"?include=modules",{headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(30000)});
 need(exact.ok,"module_read_failed");const chunks=[];let bytes=0;
 for await(const part of exact.body){bytes+=part.length;need(bytes<=32*1024*1024,"module_response_limit");chunks.push(part);}
 const envelope=JSON.parse(Buffer.concat(chunks).toString("utf8")),v=envelope.result;
 need(envelope.success===true&&v?.id===next&&v.annotations?.["workers/tag"]===source&&v.modules?.length===1&&v.modules[0].name==="index.js"&&typeof v.modules[0].content_base64==="string"&&hash(Buffer.from(v.modules[0].content_base64,"base64"))===digest,"uploaded_module_digest_changed");
 console.log(JSON.stringify({exact_original_bundle_digest_verified:true,sha256:digest}));
 checkAlloc(await read("/deployments?per_page=1"),oldDeployment,"old");await resources(read,false);
 await auth(origin,web,mcp);const id=await fixture(web);const before=await scan(origin,id,web,undefined,false);
 console.log(JSON.stringify({original_baseline:before}));
 let state="old",owned=oldDeployment,done=false;
 try{
  current();await resources(read,false);
  // Only 0% staging, with the old version at 100%, before any activation.
  owned=await deploy(read,owned,"old","stage");state="stage";
  await pause(7000);await resources(read,true);
  await auth(origin,web,mcp,next);const preview=await scan(origin,id,web,next,true);
  checkAlloc(await read("/deployments?per_page=1"),owned,"stage");
  console.log(JSON.stringify({original_preview:preview,deployment:owned,zero_traffic:true}));
  // A normal request must still be served by the legacy version during preview.
  await scan(origin,id,web,undefined,false);
  current();await resources(read,true);
  owned=await deploy(read,owned,"stage","new");state="new";
  await pause(7000);await resources(read,true);
  await auth(origin,web,mcp);const live=await scan(origin,id,web,undefined,true);
  await auth(publicOrigin,web,mcp);const throughPublic=await scan(publicOrigin,id,web,undefined,true);
  checkAlloc(await read("/deployments?per_page=1"),owned,"new");
  console.log(JSON.stringify({original_1_0_activated:true,active_deployment:owned,active_version:next,source_sha:source,live,legacy_public_route:throughPublic,public_worker_updated:false}));
  done=true;
 }finally{
  if(!done&&state!=="old"){
   try{const restored=await deploy(read,owned,state,"old");await pause(7000);await resources(read,true);await auth(origin,web,mcp);await scan(origin,id,web,undefined,false);console.log(JSON.stringify({original_rollback_verified:true,deployment:restored}));}
   catch{console.log(JSON.stringify({original_rollback_verified:false,manual_inspection_required:true}));}
  }
 }
}
try{await main();}catch(e){console.error("ORIGINAL MAINTENANCE STOPPED: "+(/^[a-z0-9_]{1,120}$/.test(e?.message||"")?e.message:"operation_failed_inspect_before_retry"));process.exitCode=1;}
