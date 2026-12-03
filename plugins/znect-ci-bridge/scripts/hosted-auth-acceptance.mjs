// Explicit operator acceptance on the hosted candidate, never on a user-supplied host.
// CircleCI requests are read-only through Bridge. Test keys are random and cleaned up.
import {randomBytes} from "node:crypto";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
const candidate="https://znect-ci-bridge-public-candidate.znect699.workers.dev",original="https://znect-ci-bridge.znect699.workers.dev";
const key=/^[a-f0-9]{64}$/,session=/^[a-f0-9]{64}\.[a-f0-9]{64}$/,sha=/^[a-f0-9]{40}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const protocol="2026-07-28";
const codes=new Set(["circleci_token_invalid","circleci_access_denied","circleci_request_rejected","circleci_not_found","circleci_catalog_invalid","circleci_org_not_visible","circleci_upstream_error","circleci_discovery_failed","circleci_catalog_unavailable","circleci_catalog_incomplete","circleci_verification_failed","circleci_identity_invalid","circleci_pagination_invalid","circleci_access_not_verified","bridge_key_not_registered_or_expired","session_invalid_or_expired","rate_limited","public_daily_quota_exhausted","legacy_bridge_unavailable","invalid_configuration","invalid_discovery","manual_key_already_registered"]);
class AcceptanceError extends Error{constructor(code,status=null,detail=null){super(code);this.code=code;this.status=status;this.detail=detail;}}
const requireThat=(value,code)=>{if(!value)throw new AcceptanceError(code);};
const fresh=()=>randomBytes(32).toString("hex");
async function bounded(r){
 if(!r.body)return null;
 const chunks=[],reader=r.body.getReader();let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>1000000){await reader.cancel();throw new AcceptanceError("response_limit");}chunks.push(value);}}
 finally{reader.releaseLock();}
 const raw=Buffer.concat(chunks).toString("utf8");
 if(!raw)return null;
 try{if((r.headers.get("content-type")||"").includes("text/event-stream")){for(const block of raw.split(/\r?\n\r?\n/)){const data=block.split(/\r?\n/).filter(x=>x.startsWith("data:")).map(x=>x.slice(5).trimStart()).join("\n");if(data){const message=JSON.parse(data);if(message.id===1)return message;}}return null;}return JSON.parse(raw);}catch{return null;}
}
export async function hostedAuthAcceptance({expectedSha,expectedVersion,overrideVersion,pat,legacyWeb,legacyMcp},fetcher=fetch){
 requireThat(sha.test(expectedSha||""),"invalid_source_sha");
 requireThat(expectedVersion===undefined||["1.0.0","2.0.0"].includes(expectedVersion),"invalid_product_version");
 requireThat(overrideVersion===undefined||(uuid.test(overrideVersion)&&expectedVersion==="2.0.0"),"invalid_preview_version");
 const report={source_sha:expectedSha,checks:{},cleanup:{},live_complete:false};
 const result=async(name,fn)=>{try{const data=await fn();report.checks[name]={status:"passed"};return data===undefined?true:data;}catch(e){report.checks[name]={status:"failed",code:e instanceof AcceptanceError?e.code:"unexpected_error",...(e instanceof AcceptanceError&&e.status!==null?{http:e.status}:{}),...(e instanceof AcceptanceError&&e.detail?{provider:e.detail}:{})};return null;}};
 const skip=(name,code)=>{report.checks[name]={status:"not_run",code};};
 async function request(origin,path,{method="GET",token,payload,expected=[200],extra={}}={}){
  requireThat([candidate,original].includes(origin)&&path.startsWith("/")&&!path.startsWith("//")&&new URL(path,origin).origin===origin,"invalid_destination");
  let r;try{r=await fetcher(origin+path,{method,headers:{...(path==="/mcp"?{}:{Origin:origin}),Accept:"application/json, text/event-stream",...(token?{Authorization:"Bearer "+token}:{}),...(payload?{"content-type":"application/json"}:{}),...extra,...(overrideVersion&&origin===candidate?{"Cloudflare-Workers-Version-Overrides":'znect-ci-bridge-public-candidate="'+overrideVersion+'"'}:{})},...(payload?{body:JSON.stringify(payload)}:{}),redirect:"error",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(60000)});}catch{throw new AcceptanceError("network_failure");}
  if(!expected.includes(r.status)){
   let data=null;try{data=await bounded(r);}catch{}
   const detail=data&&codes.has(data.error)?{code:data.error,...(["organizations","projects","project","runs"].includes(data.stage)?{stage:data.stage}:{}),...(Number.isInteger(data.upstream_status)?{upstream_http:data.upstream_status}:{}),...(Number.isInteger(data.project_number)?{project_number:data.project_number}:{})}:null;
   throw new AcceptanceError("unexpected_http",r.status,detail);
  }
  if(r.status===204||r.status===401||r.status===404){await r.body?.cancel().catch(()=>{});return null;}
  return await bounded(r);
 }
 const req=(path,opts)=>request(candidate,path,opts);
 const rpc=async(origin,token,name="list_projects",args={},browser=false,expected=[200])=>{
  const data=await request(origin,browser?"/browser/mcp":"/mcp",{method:"POST",token,expected,extra:{...(browser?{"x-znect-browser":"1"}:{}),"MCP-Protocol-Version":protocol,"Mcp-Method":"tools/call","Mcp-Name":name},payload:{jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":protocol,"io.modelcontextprotocol/clientCapabilities":{}}}}});
  if(expected[0]===401)return null;
  requireThat(data?.id===1&&!data.error&&!data.result?.isError&&data.result?.content?.[0]?.type==="text","invalid_mcp_result");
  try{return JSON.parse(data.result.content[0].text);}catch{throw new AcceptanceError("invalid_mcp_payload");}
 };
 const assertProjects=(data,name)=>{requireThat(Array.isArray(data?.projects)&&data.projects.length>0&&(!name||data.projects.some(p=>p.name===name)),"project_missing");};
 const health=await result("candidate_health",async()=>{const r=await req("/health");requireThat(r?.service==="znect-ci-bridge-public"&&r.status==="ok"&&r.configured_source_sha===expectedSha&&(expectedVersion===undefined||r.product_version===expectedVersion),"wrong_runtime");return r;});
 if(!health)return report; // never send any secret to an unverified revision
 await result("anonymous_denied",async()=>{await req("/api/v1/projects",{expected:[401]});await req("/setup",{expected:[404]});});
 const havePat=typeof pat==="string"&&/^[!-~]{8,512}$/.test(pat);
 let chosen=null;
 if(havePat){
  const orgs=await result("api_organizations",async()=>{const d=await req("/public/discover",{method:"POST",payload:{circleToken:pat}});requireThat(Array.isArray(d?.organizations),"invalid_org_catalog");const org=d.organizations.find(o=>o?.name?.toLowerCase()==="znect-god"||o?.slug?.toLowerCase()==="gh/znect-god");requireThat(uuid.test(org?.id||""),"test_organization_missing");return org;});
  if(orgs)chosen=await result("api_projects",async()=>{const d=await req("/public/discover",{method:"POST",payload:{circleToken:pat,orgId:orgs.id,name:"znect-build"}});requireThat(Array.isArray(d?.projects),"invalid_project_catalog");const p=d.projects.find(p=>p?.name?.toLowerCase()==="znect-build"&&uuid.test(p.id||"")&&/^https:\/\/github\.com\/znect-god\/znect-build$/i.test(p.repository||"")&&typeof p.circleProject==="string"&&p.circleProject.length>0);requireThat(p,"test_project_missing");return {name:p.name,repository:p.repository,circleProject:p.circleProject};});
  else skip("api_projects","organization_required");
  await result("direct_web",async()=>{assertProjects(await req("/api/v1/projects",{token:"circleci-web:"+pat}));});
  await result("direct_mcp",async()=>{assertProjects(await rpc(candidate,"circleci-mcp:"+pat));});
 }else for(const name of ["api_organizations","api_projects","direct_web","direct_mcp"])skip(name,"acceptance_pat_not_configured");
 // Manual entry is an independent product path, not proof that discovery worked.
 if(havePat&&!chosen){
  report.manual_project_fallback_used=true;
  chosen={name:"znect-build",repository:"https://github.com/Znect-god/znect-build",circleProject:"gh/Znect-god/znect-build"};
 }
 const testName="CI Bridge acceptance";
 const tempAlias=fresh(),web=fresh(),mcp=fresh(),recovered=fresh();let temp=null;
 const cleanup=[];
 const register=async(mode,accessToken,credentials,sourceToken)=>{
  const path="/public/connection/"+mode;
  // A 409 must never lead to deletion of an existing record, even on a collision.
  const item={path,token:accessToken,possible:true};
  cleanup.push(item);
  try{const r=await req(path,{method:"POST",token:sourceToken,payload:{...credentials,accessToken,retain:true},expected:[201]});requireThat(r?.saved===true&&r.mode===mode&&r.retention==="until_deleted","save_not_confirmed");}
  catch(e){if(e instanceof AcceptanceError&&e.status===409)item.possible=false;throw e;}
  const verified=await req(path+"/verify",{method:"POST",token:accessToken});requireThat(verified?.saved===true&&verified.mode===mode&&verified.retention==="until_deleted"&&verified.projects===1,"saved_key_not_verified");
 };
 const revoke=async(item)=>{if(!item.possible)return "not_owned";try{await req(item.path,{method:"DELETE",token:item.token,expected:[204,401]});const check=item.path==="/public/session"?"/api/v1/projects":item.path+"/check";await req(check,{method:item.path==="/public/session"?"GET":"POST",token:item.token,expected:[401]});item.possible=false;return "confirmed";}catch{return "unconfirmed";}};
 try{
  if(chosen){
   const credentials={circleToken:pat,projects:[{...chosen,name:testName}]};
   const tempItem={path:"/public/session",token:tempAlias,possible:true};cleanup.push(tempItem);
   temp=await result("api_session",async()=>{
    let r;try{r=await req("/public/session",{method:"POST",payload:{...credentials,remember:false,manualWebToken:tempAlias},expected:[201]});}catch(e){if(e instanceof AcceptanceError&&e.status===409)tempItem.possible=false;throw e;}
    requireThat(session.test(r?.webToken||"")&&session.test(r?.mcpToken||"")&&r.webToken!==r.mcpToken&&Date.parse(r.expiresAt)>Date.now(),"session_not_confirmed");
    return r;
   });
   if(temp){
    await result("session_web",async()=>{assertProjects(await req("/api/v1/projects",{token:temp.webToken}),testName);});
    await result("session_mcp",async()=>{assertProjects(await rpc(candidate,temp.mcpToken),testName);assertProjects(await rpc(candidate,temp.mcpToken,"list_projects",{},true),testName);});
   }else{skip("session_web","session_required");skip("session_mcp","session_required");}
   const ws=await result("save_web",()=>register("web",web,credentials));
   const ms=await result("save_mcp",()=>register("mcp",mcp,credentials));
   const rs=temp?await result("save_from_session",()=>register("web",recovered,{},temp.webToken)):null;
   if(!temp)skip("save_from_session","session_required");
   if(temp){report.cleanup.temporary=await revoke(tempItem);requireThat(report.cleanup.temporary==="confirmed","temporary_cleanup_failed");}
   if(ws&&ms){
    await result("saved_web_login",async()=>{assertProjects(await req("/api/v1/projects",{token:web}),testName);const runs=await req("/api/v1/runs?project_id=project-1&connection_id=circleci&limit=1",{token:web});requireThat(Array.isArray(runs?.runs),"run_read_failed");});
    await result("saved_mcp_login",async()=>{assertProjects(await rpc(candidate,mcp),testName);assertProjects(await rpc(candidate,mcp,"list_projects",{},true),testName);const runs=await rpc(candidate,mcp,"list_recent_runs",{project_id:"project-1",connection_id:"circleci",limit:1});requireThat(Array.isArray(runs?.runs),"run_read_failed");});
    await result("wrong_mode_denied",async()=>{await req("/api/v1/projects",{token:mcp,expected:[401]});await rpc(candidate,web,"list_projects",{},false,[401]);});
   }else for(const name of ["saved_web_login","saved_mcp_login","wrong_mode_denied"])skip(name,"saved_pair_required");
   if(rs)await result("recovered_key_after_session_deleted",async()=>{assertProjects(await req("/api/v1/projects",{token:recovered}),testName);});else skip("recovered_key_after_session_deleted","recovery_required");
  }else for(const name of ["api_session","session_web","session_mcp","save_web","save_mcp","save_from_session","saved_web_login","saved_mcp_login","wrong_mode_denied","recovered_key_after_session_deleted"])skip(name,"discovered_test_project_required");
 }catch(e){report.checks.acceptance_sequence={status:"failed",code:e instanceof AcceptanceError?e.code:"unexpected_error"};}
 finally{for(const [i,item] of cleanup.entries())if(item.possible)report.cleanup["test_key_"+i]=await revoke(item);}
 // Original keys are only used when explicitly installed as acceptance secrets.
 // They are never saved, overwritten or revoked by this test.
 if(key.test(legacyWeb||"")&&key.test(legacyMcp||"")&&legacyWeb!==legacyMcp){
  await result("original_web_key",async()=>{assertProjects(await request(original,"/api/v1/projects",{token:legacyWeb}));});
  await result("original_mcp_key",async()=>{assertProjects(await rpc(original,legacyMcp));});
  await result("legacy_web_on_candidate",async()=>{assertProjects(await req("/api/v1/projects",{token:legacyWeb}));});
  await result("legacy_mcp_on_candidate",async()=>{assertProjects(await rpc(candidate,legacyMcp));assertProjects(await rpc(candidate,legacyMcp,"list_projects",{},true));});
 }else for(const name of ["original_web_key","original_mcp_key","legacy_web_on_candidate","legacy_mcp_on_candidate"])skip(name,"original_key_pair_not_configured");
 report.live_complete=Object.values(report.checks).every(c=>c.status==="passed")&&Object.values(report.cleanup).every(c=>c==="confirmed"||c==="not_owned");
 return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const request=JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8"));
  requireThat(request.operation==="acceptance"&&process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0","unauthorized_acceptance");
  const report=await hostedAuthAcceptance({expectedSha:request.source_sha,pat:process.env.CIRCLECI_ACCEPTANCE_TOKEN,legacyWeb:process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,legacyMcp:process.env.LEGACY_MCP_ACCEPTANCE_TOKEN});
  console.log(JSON.stringify(report));
  if(!report.live_complete)process.exitCode=1;
 }catch(e){console.error("Acceptance failed: "+(e instanceof AcceptanceError?e.code:"unexpected_error"));process.exitCode=1;}
}
