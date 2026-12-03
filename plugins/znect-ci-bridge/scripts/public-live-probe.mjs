// Operator-approved, read-only acceptance of two independent PUBLIC test connections.
// Does not create/revoke keys, trigger builds, deploy, print credentials or provider data.
import {pathToFileURL} from "node:url";
const SHA=/^[a-f0-9]{40}$/,KEY=/^[a-f0-9]{64}(?:\.[a-f0-9]{64})?$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=code=>{throw Error(code);};
const protocol="2026-07-28";
export async function probePublic({origin,expectedSha,expectedVersion="1.0.0",scopes},fetcher=fetch){
 if(!["1.0.0","2.0.0"].includes(expectedVersion))fail("invalid_expected_version");
 let u;try{u=new URL(origin);}catch{fail("invalid_origin");}
 if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash)fail("invalid_origin");
 if(!SHA.test(expectedSha||""))fail("invalid_expected_sha");
 if(!Array.isArray(scopes)||scopes.length!==2||scopes.some(s=>!s||typeof s.name!=="string"||!s.name.trim()||s.name.length>160||!KEY.test(s.web||"")||!KEY.test(s.mcp||""))||scopes[0].name===scopes[1].name||new Set(scopes.flatMap(s=>[s.web,s.mcp])).size!==4)fail("invalid_test_scopes");
 async function request(path,{method="GET",token,expected=200,payload,extra={}}={}){
  let r;try{r=await fetcher(u.origin+path,{method,headers:{Accept:"application/json, text/event-stream",...(token?{Authorization:"Bearer "+token}:{}),...(payload?{"Content-Type":"application/json"}:{}),...extra},...(payload?{body:JSON.stringify(payload)}:{}),redirect:"error",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(20000)});}catch{fail("network_or_tls_failure");}
  if(r.status!==expected){await r.body?.cancel().catch(()=>{});fail("unexpected_http_"+r.status);}
  if(expected===401||expected===404){await r.body?.cancel().catch(()=>{});return null;}
  if(!r.body)fail("missing_response");
  const reader=r.body.getReader(),chunks=[];let n=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>600000){await reader.cancel();fail("response_limit");}chunks.push(value);}}catch(e){if(e?.message==="response_limit")throw e;fail("response_read_failed");}finally{reader.releaseLock();}
  const raw=Buffer.concat(chunks).toString("utf8"),type=r.headers.get("content-type")||"";
  try{
   if(type.includes("text/event-stream")){
    for(const block of raw.split(/\r?\n\r?\n/)){
     const data=block.split(/\r?\n/).filter(x=>x.startsWith("data:")).map(x=>x.slice(5).trimStart()).join("\n");
     if(data){const message=JSON.parse(data);if(message.id===1)return message;}
    }
    fail("invalid_rpc");
   }
   return JSON.parse(raw);
  }catch{fail("invalid_response");}
 }
 async function mcp(token,expected=200){
  const rpc=await request("/mcp",{method:"POST",token,expected,extra:{"MCP-Protocol-Version":protocol,"Mcp-Method":"tools/call","Mcp-Name":"list_projects"},payload:{jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"list_projects",arguments:{},_meta:{"io.modelcontextprotocol/protocolVersion":protocol,"io.modelcontextprotocol/clientCapabilities":{}}}}});
  if(expected!==200)return null;
  if(rpc?.id!==1||rpc.error||rpc.result?.isError||rpc.result?.content?.[0]?.type!=="text")fail("invalid_mcp_result");
  try{return JSON.parse(rpc.result.content[0].text);}catch{fail("invalid_mcp_result");}
 }
 const health=await request("/health");
 if(health?.service!=="znect-ci-bridge-public"||health?.mode!=="isolated-sessions"||health?.status!=="ok"||health?.product_version!==expectedVersion)fail("wrong_runtime");
 if(health.configured_source_sha!==expectedSha)fail("configured_source_mismatch");
 // Never send keys to a different origin or a runtime with a mismatched marker.
 await request("/api/v1/projects",{expected:401});
 await request("/setup",{expected:404});
 const rows=[];
 function exactScope(data,name){
  const projects=data?.projects;
  if(!Array.isArray(projects)||projects.length!==1||projects[0]?.name!==name||projects[0]?.id!=="project-1"||!projects[0]?.connections?.some(c=>c.id==="circleci"&&c.provider==="circleci"))fail("registry_scope_mismatch");
 }
 for(const s of scopes){
  exactScope(await request("/api/v1/projects",{token:s.web}),s.name);
  exactScope(await mcp(s.mcp),s.name);
  await request("/api/v1/projects",{token:s.mcp,expected:401});
  await mcp(s.web,401);
  const runs=await request("/api/v1/runs?project_id=project-1&connection_id=circleci&limit=1",{token:s.web});
  if(runs?.response_truncated===true||!Array.isArray(runs?.runs)||runs.runs.length!==1||!UUID.test(runs.runs[0]?.id||"")||runs.runs[0]?.projectId!=="project-1")fail("existing_scoped_run_required");
  rows.push({run:runs.runs[0].id,web:s.web});
 }
 if(rows[0].run===rows[1].run)fail("duplicate_run_identity");
 for(let i=0;i<2;i++){
  const result=await request("/api/v1/diagnostics/"+rows[1-i].run+"?project_id=project-1&connection_id=circleci&mode=observed",{token:rows[i].web,expected:502});
  if(result?.code!=="diagnostics_run_ownership")fail("cross_scope_denial_not_proven");
 }
 return {edition:"public",product_version:expectedVersion,configured_source_sha:expectedSha,configured_sha_matches:true,deployment_proven:false,independent_connections:2,overlapping_registry_ids:true,web_and_external_mcp_protocol_reads:"passed",existing_scoped_runs:"passed",cross_scope_run_denial:"passed",wrong_mode_denial:"passed",private_setup_denial:"passed",physical_android_verified:false,external_ai_client_verified:false,live_circleci_token_discovery_verified:false,full_log_acceptance:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const scopes=[1,2].map(n=>({name:process.env["PUBLIC_TEST_PROJECT_"+n],web:process.env["PUBLIC_TEST_WEB_"+n],mcp:process.env["PUBLIC_TEST_MCP_"+n]}));
  console.log(JSON.stringify(await probePublic({origin:process.env.PUBLIC_ORIGIN,expectedSha:process.env.EXPECTED_SOURCE_SHA,expectedVersion:process.env.EXPECTED_PRODUCT_VERSION||"1.0.0",scopes}),null,2));
 }catch(e){const code=e instanceof Error?e.message:"probe_failed";console.error("FAIL: "+(/^(?:[a-z_]+|unexpected_http_[0-9]{3})$/.test(code)?code:"probe_failed"));process.exitCode=1;}
}
