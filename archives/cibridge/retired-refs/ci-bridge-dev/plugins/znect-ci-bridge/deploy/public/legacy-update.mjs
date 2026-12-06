// Narrow original Worker update. The public candidate and pilot are never mutated.
// A Durable Object Worker has no Version URL. Verify a pinned 0% deployment before promotion.
import {execFileSync} from "node:child_process";
import {readFileSync,writeFileSync,rmSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import {verifyChecks,githubReader} from "./build.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-dev",worker="znect-ci-bridge";
const original="https://znect-ci-bridge.znect699.workers.dev",candidate="https://znect-ci-bridge-public-candidate.znect699.workers.dev";
export const baseline={deployment:"6ed53a70-93dd-4b43-8f61-3562f4e8ebe8",version:"8b2733d1-f4a7-437b-823a-a599055caaf8"};
export const secretNames=["CIRCLECI_TOKEN","MCP_ACCESS_TOKEN","WEB_ACCESS_TOKEN","ZNECT_PRIVATE_RELAY_ENABLED","ZNECT_PRIVATE_RELAY_GITHUB_TOKEN","ZNECT_PRIVATE_RELAY_PILOT","ZNECT_PROJECT_REGISTRY","ZNECT_RELAY_POLICY"];
const shaPattern=/^[a-f0-9]{40}$/,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const assert=(x,message)=>{if(!x)throw Error(message);};
export function deployment(data){const d=data?.deployments?.[0];assert(uuid.test(d?.id||"")&&d.versions?.length===1&&d.versions[0].percentage===100&&uuid.test(d.versions[0].version_id),"deployment_not_single");return {deployment:d.id,version:d.versions[0].version_id};}
export function fingerprint(version){
 const raw=version?.resources?.bindings;
 const bindings=Array.isArray(raw)?raw:raw&&typeof raw==="object"?Object.entries(raw).map(([name,b])=>({...b,name})):null;
 assert(Array.isArray(bindings)&&bindings.length===secretNames.length+2,"binding_count_changed");
 const seen=new Set(),rows=[];
 for(const b of bindings){
  assert(typeof b?.name==="string"&&!seen.has(b.name),"binding_identity_changed");seen.add(b.name);
  if(secretNames.includes(b.name)){assert(b.type==="secret_text","secret_binding_type_changed");rows.push([b.name,b.type]);}
  else if(b.name==="EVENT_STORE"){assert(b.type==="durable_object_namespace"&&b.class_name==="BuildEventStore"&&/^[a-f0-9]{32}$/i.test(b.namespace_id||"")&&(!b.script_name||b.script_name===worker)&&!b.environment&&!b.dispatch_namespace,"event_namespace_changed");rows.push([b.name,b.type,b.class_name,b.namespace_id]);}
  else if(b.name==="MCP_RATE_LIMITER"){assert(b.type==="ratelimit"&&b.namespace_id==="2026111101"&&b.simple?.limit===60&&b.simple?.period===60&&!b.simple?.mitigation_timeout,"rate_limit_changed");rows.push([b.name,b.type,b.namespace_id,60,60]);}
  else throw Error("unexpected_binding");
 }
 assert(secretNames.every(k=>seen.has(k))&&seen.has("EVENT_STORE")&&seen.has("MCP_RATE_LIMITER"),"binding_missing");
 const rt=version.resources.script_runtime;
 assert(/^2026-11-11(?:T00:00:00(?:\.000)?Z)?$/.test(rt?.compatibility_date||"")&&JSON.stringify(rt.compatibility_flags)===JSON.stringify(["nodejs_compat"])&&rt.migration_tag==="v1","runtime_changed");
 return createHash("sha256").update(JSON.stringify(rows.sort((a,b)=>a[0].localeCompare(b[0])))).digest("hex");
}
export function config(){
 return [
 'name = "znect-ci-bridge"','main = "src/index.ts"','compatibility_date = "2026-11-11"','compatibility_flags = ["nodejs_compat"]','keep_vars = true','',
 '[secrets]','required = '+JSON.stringify(secretNames),'',
 '[[ratelimits]]','name = "MCP_RATE_LIMITER"','namespace_id = "2026111101"','[ratelimits.simple]','limit = 60','period = 60','',
 '[[durable_objects.bindings]]','name = "EVENT_STORE"','class_name = "BuildEventStore"','',
 '[[migrations]]','tag = "v1"','new_sqlite_classes = ["BuildEventStore"]',''
 ].join("\n");
}
export function versionOrigin(id){assert(uuid.test(id),"version_invalid");return "https://"+id.slice(0,8).toLowerCase()+"-znect-ci-bridge.znect699.workers.dev";}
export function allowedOrigin(origin){return origin===original||origin===candidate||/^https:\/\/[a-f0-9]{8}-znect-ci-bridge\.znect699\.workers\.dev$/.test(origin);}
export function requireBaseline(current,expected=baseline){assert(current.deployment===expected.deployment&&current.version===expected.version,"baseline_changed");}
export function requireUnchangedResources(version,baseFingerprint){assert(fingerprint(version)===baseFingerprint,"binding_fingerprint_changed");}
export function cloud(credentials,fetcher=fetch){
 assert(/^[a-f0-9]{32}$/i.test(credentials.account||"")&&typeof credentials.token==="string"&&credentials.token.length>0,"cloud_credentials_missing");
 const base="https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers/scripts/"+worker;
 return async(path,body)=>{
  assert(/^\/(?:deployments(?:\?per_page=1)?|versions(?:\?per_page=1|\/[a-f0-9-]{36})?|schedules|subdomain)$/.test(path)&&(!body||path==="/deployments"),"cloud_path_denied");
  let r;try{r=await fetcher(base+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+credentials.token,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});}catch{throw Error("cloud_network_failure");}
  if(!r.ok){await r.body?.cancel();throw Error("cloud_http_"+r.status);}
  const data=await r.json();assert(data?.success===true&&data.result,"cloud_invalid_response");return data.result;
 };
}
async function policy(get){
 const [s,h]=await Promise.all([get("/schedules"),get("/subdomain")]);
 assert(s.schedules?.length===1&&s.schedules[0].cron==="* * * * *"&&h.enabled===true&&h.previews_enabled===true,"routing_or_cron_changed");
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function active(get){return deployment(await get("/deployments?per_page=1"));}
async function latest(get){const id=(await get("/versions?per_page=1")).items?.[0]?.id;assert(uuid.test(id||""),"latest_version_invalid");return id;}
async function activate(get,expected,next){requireBaseline(await active(get),expected);assert(uuid.test(next),"version_invalid");const r=await get("/deployments",{strategy:"percentage",versions:[{version_id:next,percentage:100}]});assert(uuid.test(r.id||""),"deployment_response_invalid");const a=await active(get);assert(a.deployment===r.id&&a.version===next,"activation_unconfirmed");return a;}
const root=join(dirname(fileURLToPath(import.meta.url)),"../.."),top=join(root,"../..");
function git(args){const {CLOUDFLARE_API_TOKEN:a,CLOUDFLARE_ACCOUNT_ID:b,ZNECT_GITHUB_CI_READ_TOKEN:c,LEGACY_WEB_ACCEPTANCE_TOKEN:d,LEGACY_MCP_ACCEPTANCE_TOKEN:e,...env}=process.env;return execFileSync("git",args,{cwd:top,env,encoding:"utf8",timeout:30000}).trim();}
function current(){const sha=git(["rev-parse","HEAD"]);assert(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_SHA===sha&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===sha+"\trefs/heads/"+branch,"request_stale");return sha;}
function safeCode(e){return e instanceof Error&&/^[a-z0-9_]{1,100}$/.test(e.message)?e.message:"operation_failed";}
export function client(origin,web,mcp,overrideVersion){
 assert(allowedOrigin(origin)&&(!overrideVersion||origin===original&&uuid.test(overrideVersion)),"destination_denied");
 const forbidden=[web,mcp];
 async function call(path,token,body,expected=[200],policyDigest){
  assert(policyDigest===undefined||(!body&&overrideVersion&&path==="/internal/relay-policy-status"&&typeof policyDigest==="string"&&policyDigest.length===64&&/^[a-f0-9]{64}$/.test(policyDigest)),"comparison_denied");
  assert(path.startsWith("/")&&!path.startsWith("//")&&new URL(path,origin).origin===origin,"path_denied");
  const res=await fetch(origin+path,{method:body?"POST":"GET",headers:{Accept:"application/json, text/event-stream",...(overrideVersion?{"Cloudflare-Workers-Version-Overrides":worker+'="'+overrideVersion+'"'}:{}),...(token?{Authorization:"Bearer "+token}:{}),...(policyDigest===undefined?{}:{"x-znect-expected-policy-sha256":policyDigest}),...(body?{"Content-Type":"application/json","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":body.params.name}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(45000)});
  if(!expected.includes(res.status)){await res.body?.cancel();throw Error("bridge_http_"+res.status);}
  if(res.status!==200){await res.body?.cancel();return {http:res.status};}
  const chunks=[];let n=0;for await(const chunk of res.body){n+=chunk.length;assert(n<=1000000,"response_limit");chunks.push(chunk);}
  const raw=Buffer.concat(chunks).toString("utf8");assert(!forbidden.some(s=>raw.includes(s)),"secret_leak");
  if(res.headers.get("content-type")?.includes("text/event-stream")){for(const line of raw.split(/\r?\n/)){if(line.startsWith("data:")){const d=JSON.parse(line.slice(5));if(d.id===1)return d;}}throw Error("mcp_response_missing");}
  return JSON.parse(raw);
 }
 async function rpc(name,args,token=mcp){const d=await call("/mcp",token,{jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}});assert(d.id===1&&!d.error&&!d.result?.isError&&typeof d.result?.content?.[0]?.text==="string","mcp_error");return JSON.parse(d.result.content[0].text);}
 const select=d=>{const p=d.projects?.find(p=>p.id==="znect-build"||p.name?.toLowerCase().replace(/ /g,"-")==="znect-build");const c=p?.connections?.find(x=>x.provider==="circleci");assert(p?.id&&c?.id,"project_missing");return {project_id:p.id,connection_id:c.id};};
 return {call,rpc,select,web,mcp};
}
// Bounded, diverse historical fixtures: no additional CircleCI jobs are launched.
export function selectPreviewRuns(rows){
 const groups=["failed","success"].map(status=>rows.filter(x=>x.status===status&&uuid.test(x.id||"")).slice(0,3));
 assert(groups.every(x=>x.length>0),"run_fixture_missing");
 const out=[];for(let i=0;i<3;i++)for(const g of groups)if(g[i])out.push(g[i]);return out;
}
export function spreadPreviewJobs(groups){
 const out=[],seen=new Set();for(let i=0;i<8;i++)for(const g of groups){const id=g[i];if(uuid.test(id||"")&&!seen.has(id)){seen.add(id);out.push(id);if(out.length===8)return out;}}
 return out;
}
export async function probe(origin,web,mcp,requireArtifacts,reference,overrideVersion,options={}){
 const c=client(origin,web,mcp,overrideVersion),h=await c.call("/health");
 assert(h.status==="ok","health_failed");
 await c.call("/api/v1/projects",null,undefined,[401]);await c.call("/api/v1/projects",mcp,undefined,[401]);
 const wc=await c.call("/api/v1/projects",web),mc=await c.rpc("list_projects",{});
 const w=c.select(wc),m=c.select(mc),catalog=wc.projects.map(p=>p.id).sort().join(",");
 assert(catalog===mc.projects.map(p=>p.id).sort().join(",")&&(!reference||catalog===reference.catalog),"registry_changed");
 const read=(path,params={})=>c.call(path+"?"+new URLSearchParams({...w,...params}),web);
 const rpc=(name,args)=>c.rpc(name,{...m,...args});
 const a=await read("/api/v1/runs",{limit:30}),b=await rpc("list_recent_runs",{limit:30});
 assert(Array.isArray(a.runs)&&a.runs.length>0&&Array.isArray(b.runs),"run_list_missing");
 assert(a.runs.length===b.runs.length&&a.runs.every((x,i)=>x.id===b.runs[i].id&&x.status===b.runs[i].status),"run_parity_failed");
 const report={runs:a.runs.length,empty:0,nonempty:0,downloaded:0,log_chars:0},jobIds=new Set(),jobFixtures=[];
 const expanded=options.expandFixtures===true;
 const candidates=expanded?selectPreviewRuns(options.historyRuns??a.runs):["failed","success"].map(status=>a.runs.find(x=>x.status===status&&uuid.test(x.id||"")));
 const groups=[];
 const observe=()=>{if(typeof options.onEvidence==="function")options.onEvidence({...report});};
 observe();
 for(const run of candidates){
  assert(run,"run_fixture_missing");
  const d=await read("/api/v1/runs/"+run.id),e=await rpc("get_run_details",{run_id:run.id});
  assert(d.run?.id===run.id&&e.run?.id===run.id&&Array.isArray(d.workflows)&&Array.isArray(e.workflows),"run_detail_mismatch");
  if(options.historyRuns)assert(d.run.projectId===w.project_id&&e.run.projectId===m.project_id&&d.run.status===run.status&&e.run.status===run.status,"historical_run_identity_failed");
  assert(d.workflows.map(w=>w.workflow?.id).sort().join(",")===e.workflows.map(w=>w.workflow?.id).sort().join(","),"workflow_parity_failed");
  const group=[];
  if(expanded){
   const identities=x=>x.workflows.flatMap(w=>(w.jobs||[]).map(j=>w.workflow?.id+":"+j.id)).sort().join(",");
   assert(identities(d)===identities(e),"job_parity_failed");
  }
  for(const entry of d.workflows)for(const job of entry.jobs||[])if(uuid.test(job.id||"")&&!jobIds.has(job.id)&&(expanded||jobIds.size<4)){jobIds.add(job.id);group.push(job.id);}
  groups.push(group);
 }
 jobFixtures.push(...(expanded?spreadPreviewJobs(groups):groups.flat()));
 if(expanded){report.fixture_candidates=jobFixtures.length;report.fixtures_read=0;report.export_checked=false;observe();}
 assert(jobFixtures.length>0,"job_fixture_missing");
 if(!requireArtifacts)return {catalog,report,jobFixtures};
 const selectedJobs=options.pinnedJobs??(expanded?jobFixtures:(reference?.jobFixtures||jobFixtures));
 if(options.pinnedJobs)assert(options.pinnedJobs.length<=8&&options.pinnedJobs.length>0&&new Set(options.pinnedJobs).size===options.pinnedJobs.length&&options.pinnedJobs.every(j=>jobFixtures.includes(j)),"historical_job_identity_failed");
 for(const jid of selectedJobs){
  const path="/api/v1/jobs/"+jid;
  const x=await read(path+"/artifacts"),y=await rpc("list_job_artifacts",{job_id:jid});
  assert(x.job_id===jid&&y.job_id===jid&&Array.isArray(x.artifacts)&&Array.isArray(y.artifacts),"artifact_identity_failed");
  assert(x.artifacts.map(a=>a.path).sort().join("\n")===y.artifacts.map(a=>a.path).sort().join("\n"),"artifact_parity_failed");
  assert(![...x.artifacts,...y.artifacts].some(a=>a.url||a.download_url),"artifact_url_exposed");
  if(x.artifacts.length===0)report.empty++;else report.nonempty++;
  if(expanded)report.fixtures_read++;observe();
  const item=x.artifacts.find(x=>typeof x.path==="string"&&/\.(xml|json|jsonl|txt|log)$/i.test(x.path)&&!/(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(x.path));
  if(item&&!report.downloaded){
   const params={artifact_path:item.path,...(Number.isSafeInteger(item.execution)?{execution:item.execution}:{}),max_chars:4000};
   const a=await read(path+"/artifact",params),b=await rpc("get_job_artifact",{job_id:jid,...params});
   assert(typeof a.content==="string"&&a.content.length>0&&a.content===b.content&&a.artifact_path===item.path&&b.artifact_path===item.path,"artifact_content_failed");report.downloaded++;observe();
  }
  if(!report.log_chars){
   const a=await read(path),actions=(a.job?.steps||[]).flatMap(s=>(s.actions||[]).map(x=>({...x,execution:s.execution}))).filter(x=>Number.isSafeInteger(x.stepNumber)&&Number.isSafeInteger(x.execution));
   if(actions.length){const step=actions.find(x=>x.exitCode!==undefined&&x.exitCode!==0)||actions[0],params={step_num:step.stepNumber,execution:step.execution,stream:"stdout",max_chars:4000};
    const l=await read(path+"/logs",params),r=await rpc("get_job_logs",{job_id:jid,...params});assert(typeof l.output==="string"&&l.output===r.output,"log_parity_failed");report.log_chars=l.output.length;observe();}
  }
  if(expanded&&report.empty>0&&report.nonempty>0&&report.downloaded===1&&report.log_chars>0)break;
 }
 assert(report.empty>0&&report.nonempty>0&&report.downloaded===1&&report.log_chars>0,"artifact_or_log_fixture_unavailable");
 const ai=await read("/api/v1/report",{run_limit:10,event_limit:20,after:0});
 assert(ai.service==="znect-ci-bridge"&&ai.read_only===true&&ai.assistant_handoff?.bearer_token_included===false,"report_invalid");
 if(expanded)report.export_checked=true;observe();
 return {catalog,report,jobFixtures};
}

export function requireZeroStage(list,stageId,newVersion){
 const d=list?.deployments?.[0];
 assert(d?.id===stageId&&uuid.test(stageId)&&d.versions?.length===2&&d.versions.some(x=>x.version_id===baseline.version&&x.percentage===100)&&d.versions.some(x=>x.version_id===newVersion&&x.percentage===0),"zero_percent_stage_unconfirmed");
}
async function main(){
 const head=current(),request=JSON.parse(readFileSync(join(top,".github/znect-cloudflare-request.json"),"utf8"));
 const uploaded="7002604c-3354-435b-b4a7-7700ef69b5c1";
 assert(request.operation==="legacy_update"&&request.request_id==="legacy-artifact-zero-percent-20261130"&&request.source_sha==="f4c5af29b3acff735896c6674560b8fecb4126d1","request_invalid");
 git(["merge-base","--is-ancestor",request.source_sha,head]);
 assert(git(["diff","--name-only",request.source_sha,head,"--","plugins/znect-ci-bridge/src","plugins/znect-ci-bridge/package.json","plugins/znect-ci-bridge/package-lock.json","plugins/znect-ci-bridge/tsconfig.json"])==="","verified_runtime_changed");
 const verify=()=>verifyChecks(request.source_sha,githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||""));
 await verify();
 const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
 assert(/^[a-f0-9]{64}$/.test(web||"")&&/^[a-f0-9]{64}$/.test(mcp||"")&&web!==mcp,"acceptance_keys_missing");
 const get=cloud({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN});
 requireBaseline(await active(get));assert(await latest(get)===uploaded,"unexpected_pending_upload");await policy(get);
 const initial=await get("/versions/"+baseline.version),fp=fingerprint(initial),version=await get("/versions/"+uploaded);
 requireUnchangedResources(version,fp);
 assert(version.id===uploaded&&Object.entries(version.annotations||{}).some(([k,v])=>/tag/i.test(k)&&v===request.source_sha),"source_tag_not_verified");
 const before=await probe(original,web,mcp,false);
 // Establish a real distinguishing request: the old version cannot read at least
 // one known artifact list. A successful pinned probe cannot be the old code.
 const old=client(original,web,mcp),scope=old.select(await old.call("/api/v1/projects",web));
 let oldFailure=false;
 for(const jid of before.jobFixtures){
  const r=await old.call("/api/v1/jobs/"+jid+"/artifacts?"+new URLSearchParams(scope),web,undefined,[200,502,503]);
  if(r.http===502||r.http===503){oldFailure=true;break;}
 }
 assert(oldFailure,"old_version_distinguishing_fixture_missing");
 console.log(JSON.stringify({legacy_update_stage:"baseline",active_version:baseline.version,uploaded_version:uploaded,bindings_preserved:true,old_artifact_failure_confirmed:true}));
 let ownDeployment=null,stage=null;
 try{
  current();await verify();requireBaseline(await active(get));assert(await latest(get)===uploaded,"upload_changed");await policy(get);
  const staged=await get("/deployments",{strategy:"percentage",versions:[{version_id:baseline.version,percentage:100},{version_id:uploaded,percentage:0}]});
  assert(uuid.test(staged.id||""),"stage_response_invalid");ownDeployment=staged.id;stage=staged.id;
  requireZeroStage(await get("/deployments?per_page=1"),stage,uploaded);
  console.log(JSON.stringify({legacy_update_stage:"zero_percent",deployment:stage,old_traffic:100,new_traffic:0}));
  await sleep(6000);
  let preview,err;
  for(let i=0;i<3;i++){try{preview=await probe(original,web,mcp,true,before,uploaded);break;}catch(e){err=e;if(i<2)await sleep(8000);}}
  if(!preview)throw err;
  console.log(JSON.stringify({legacy_update_stage:"override_passed",...preview.report}));
  current();await verify();requireZeroStage(await get("/deployments?per_page=1"),stage,uploaded);assert(await latest(get)===uploaded,"upload_changed");requireUnchangedResources(await get("/versions/"+uploaded),fp);await policy(get);
  const promoted=await get("/deployments",{strategy:"percentage",versions:[{version_id:uploaded,percentage:100}]});
  assert(uuid.test(promoted.id||""),"promotion_response_invalid");ownDeployment=promoted.id;
  const activated={deployment:promoted.id,version:uploaded};requireBaseline(await active(get),activated);
  await sleep(6000);
  let live,delegated;
  for(let i=0;i<3;i++){try{live=await probe(original,web,mcp,true,before);delegated=await probe(candidate,web,mcp,true,before);break;}catch(e){err=e;live=undefined;delegated=undefined;if(i<2)await sleep(10000);}}
  if(!live||!delegated)throw err;
  requireBaseline(await active(get),activated);requireUnchangedResources(await get("/versions/"+uploaded),fp);await policy(get);
  console.log(JSON.stringify({legacy_update_stage:"accepted",source_sha:request.source_sha,active_version:uploaded,previous_version:baseline.version,bindings_preserved:true,original:live.report,candidate:delegated.report}));
 }catch(e){
  console.log(JSON.stringify({legacy_update_stage:"failed",code:safeCode(e),uploaded,own_deployment:ownDeployment}));
  if(ownDeployment){
   try{
    const d=(await get("/deployments?per_page=1")).deployments?.[0];
    assert(d?.id===ownDeployment,"deployment_changed_before_rollback");
    const result=await get("/deployments",{strategy:"percentage",versions:[{version_id:baseline.version,percentage:100}]});
    assert(uuid.test(result.id||""),"rollback_response_invalid");requireBaseline(await active(get),{deployment:result.id,version:baseline.version});await policy(get);requireUnchangedResources(await get("/versions/"+baseline.version),fp);
    await sleep(6000);await probe(original,web,mcp,false);console.log(JSON.stringify({legacy_update_stage:"rolled_back",version:baseline.version,read_verified:true}));
   }catch{console.log(JSON.stringify({legacy_update_stage:"rollback_unconfirmed"}));}
  }
  throw Error("legacy_update_not_accepted");
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("LEGACY CONTROL FAILED: "+safeCode(e));process.exitCode=1;});
