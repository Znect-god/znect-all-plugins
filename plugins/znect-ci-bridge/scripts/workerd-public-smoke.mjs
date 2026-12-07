// Actual bundled public Worker, local workerd + SQLite Durable Objects.
// No production calls, real credentials or deployments.
import assert from "node:assert/strict";
import {resolve,dirname} from "node:path";
import {readFileSync} from "node:fs";
import {createHash,generateKeyPairSync,sign} from "node:crypto";
import {deflateRawSync} from "node:zlib";
import miniflare from "miniflare";
import {browserAcceptance} from "./browser-acceptance.mjs";
import {probePublic} from "./public-live-probe.mjs";
import {assertPublicStorageWireCompatibility} from "./public-storage-wire-fixture.mjs";
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const FixtureResponse=miniflare.Response??globalThis.Response;
const bundle=process.argv[2];assert.ok(bundle,"Specify public Worker bundle");
const origin="https://public.example",oauthClient="https://client.example/oauth-client",oauthRedirect="https://client.example/callback",oauthResource=origin+"/mcp/oauth";
const signedClient="https://client.example/signed-client",signedKeys=generateKeyPairSync("ec",{namedCurve:"P-256"}),signedJwk={...signedKeys.publicKey.export({format:"jwk"}),kid:"fixture-signing",alg:"ES256",use:"sig"};
const uuid=n=>"123e4567-e89b-42d3-a456-"+String(n).padStart(12,"0");
const projects=["alpha","beta"].map((name,i)=>({name,secret:"fixture-circle-"+name,manualWeb:(i===0?"c":"e").repeat(64),manualMcp:(i===0?"d":"f").repeat(64),slug:"gh/Example/"+name,project:uuid(100+i),run:uuid(200+i)}));
const unexpected=[],calls=[];
const githubProjects=["alpha","beta"].map((name,i)=>({name,repository:"Example/gha-"+name,repositoryId:501+i,run:601+i,job:701+i,artifact:801+i,token:"github_pat_fixture_"+name+"_readonly"}));
const githubCalls=[];
function fixtureZip(){
 const name=Buffer.from("TEST-unit.xml"),plain=Buffer.from('<testsuite><testcase name="private-name"/><testcase name="failed"><failure/></testcase></testsuite>'),body=deflateRawSync(plain);
 let crc=0xffffffff;for(const b of plain){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}crc=(crc^0xffffffff)>>>0;
 const local=Buffer.alloc(30+name.length+body.length),central=Buffer.alloc(46+name.length),eocd=Buffer.alloc(22);
 local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt16LE(8,8);local.writeUInt32LE(crc,14);local.writeUInt32LE(body.length,18);local.writeUInt32LE(plain.length,22);local.writeUInt16LE(name.length,26);name.copy(local,30);body.copy(local,30+name.length);
 central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(0x314,4);central.writeUInt16LE(20,6);central.writeUInt16LE(0x800,8);central.writeUInt16LE(8,10);central.writeUInt32LE(crc,16);central.writeUInt32LE(body.length,20);central.writeUInt32LE(plain.length,24);central.writeUInt16LE(name.length,28);central.writeUInt32LE(0x81a40000,38);name.copy(central,46);
 eocd.writeUInt32LE(0x06054b50,0);eocd.writeUInt16LE(1,8);eocd.writeUInt16LE(1,10);eocd.writeUInt32LE(central.length,12);eocd.writeUInt32LE(local.length,16);
 return Buffer.concat([local,central,eocd]);
}
const githubZip=fixtureZip(),githubDigest="sha256:"+createHash("sha256").update(githubZip).digest("hex"),githubStorage="https://productionresultssa1.blob.core.windows.net";
const githubRun=p=>({id:p.run,run_attempt:2,workflow_id:5,repository:{id:p.repositoryId,full_name:p.repository},status:"completed",conclusion:"failure",head_branch:"main"});
const githubJob=p=>({id:p.job,run_id:p.run,run_attempt:2,name:"Unit tests",started_at:"2026-01-01T00:00:00Z",completed_at:p.baseline?"2026-01-01T00:00:01Z":"2026-01-01T00:00:02Z",status:"completed",conclusion:"failure",steps:[{number:1,name:"Unit tests",status:"completed",conclusion:"failure"}]});
const githubBaseline=p=>({...p,run:p.run+1000,job:p.job+1000,baseline:true});
const githubArtifact=p=>({id:p.artifact,name:"test-results",workflow_run:{id:p.run,repository_id:p.repositoryId},size_in_bytes:githubZip.length,expired:false,digest:githubDigest});

const smallBytes=new Uint8Array([0,255,1,128,42,19]),largeSize=9*1024*1024,block=new Uint8Array(64*1024);
for(let i=0;i<block.length;i++)block[i]=(i*17+31)&255;
const largeHash=()=>{const h=createHash("sha256");for(let i=0;i<largeSize;i+=block.length)h.update(block);return h.digest("hex");};
const workflowId=p=>p===projects[0]?uuid(301):uuid(302),jobId=p=>p===projects[0]?uuid(401):uuid(402);
const runResource=p=>({id:p.run,references:{project:{id:p.project},event:{attributes:{vcs:{branch:"main",revision:"a".repeat(40)}}}},attributes:{phase:"ended",current_outcome:"success",created_at:"2026-11-27T12:00:00Z"}});
let binaryBrowserActive=false,binaryLeaseActive=false;
const leaseBytes=Uint8Array.from({length:128*1024},(_,i)=>(i*31+(i>>>8))&255),leasePath="build/lease-fixture.apk",leaseTag='"lease-fixture-v1"';
let leaseGate=null,leaseProviderCancels=0;

function out(status,value){return new FixtureResponse(JSON.stringify(value),{status,headers:{"content-type":"application/json"}});}
async function outboundService(request){
 const u=new URL(request.url);
 if(u.href===oauthClient&&request.method==="GET")return out(200,{client_id:oauthClient,client_name:"Fixture MCP",redirect_uris:[oauthRedirect],grant_types:["authorization_code","refresh_token"],response_types:["code"],token_endpoint_auth_method:"none"});
 if(u.href===signedClient&&request.method==="GET")return out(200,{client_id:signedClient,client_name:"Fixture MCP",redirect_uris:[oauthRedirect],grant_types:["authorization_code","refresh_token"],response_types:["code"],token_endpoint_auth_method:"private_key_jwt",token_endpoint_auth_signing_alg:"ES256",jwks:{keys:[signedJwk]}});
 if(u.origin==="https://api.github.com"){
  const p=githubProjects.find(p=>request.headers.get("authorization")==="Bearer "+p.token);
  if(!p||request.method!=="GET"||!u.pathname.startsWith("/repos/"+p.repository)){unexpected.push("unexpected GitHub authorization or scope");return out(403,{});}
  const path=u.pathname.slice(("/repos/"+p.repository).length);githubCalls.push({provider:p.name,path});
  if(path==="")return out(200,{id:p.repositoryId,full_name:p.repository});
  if(path==="/actions/runs"){
   const rows=[githubRun(p),...(binaryBrowserActive?[githubRun(githubBaseline(p))]:[])],perPage=Number(u.searchParams.get("per_page")||20),page=Number(u.searchParams.get("page")||1);
   if(!Number.isSafeInteger(perPage)||perPage<1||perPage>100||!Number.isSafeInteger(page)||page<1){unexpected.push("invalid fixture pagination");return out(400,{});}
   return out(200,{total_count:rows.length,workflow_runs:rows.slice((page-1)*perPage,page*perPage)});
  }
  if(binaryBrowserActive){const b=githubBaseline(p);
   if(path==="/actions/runs/"+b.run||path==="/actions/runs/"+b.run+"/attempts/2")return out(200,githubRun(b));
   if(path==="/actions/runs/"+b.run+"/attempts/2/jobs")return out(200,{total_count:1,jobs:[githubJob(b)]});
   if(path==="/actions/jobs/"+b.job)return out(200,githubJob(b));
   if(path==="/actions/jobs/"+b.job+"/logs")return new FixtureResponse(null,{status:302,headers:{location:githubStorage+"/"+p.name+"/job.txt?sig=fixture-signed-log"}});
  }
  if(path==="/actions/runs/"+p.run||path==="/actions/runs/"+p.run+"/attempts/2")return out(200,githubRun(p));
  if(path==="/actions/runs/"+p.run+"/attempts/2/jobs")return out(200,{total_count:1,jobs:[githubJob(p)]});
  if(path==="/actions/runs/"+p.run+"/artifacts")return out(200,{total_count:1,artifacts:[githubArtifact(p)]});
  if(path==="/actions/jobs/"+p.job)return out(200,githubJob(p));
  if(path==="/actions/artifacts/"+p.artifact)return out(200,githubArtifact(p));
  if(path==="/actions/jobs/"+p.job+"/logs")return new FixtureResponse(null,{status:302,headers:{location:githubStorage+"/"+p.name+"/job.txt?sig=fixture-signed-log"}});
  if(path==="/actions/artifacts/"+p.artifact+"/zip")return new FixtureResponse(null,{status:302,headers:{location:githubStorage+"/"+p.name+"/report.zip?sig=fixture-signed-artifact"}});
  if(/^\/actions\/runs\/[0-9]+(?:\/attempts\/[0-9]+)?$/.test(path))return out(404,{});
  unexpected.push("unexpected GitHub fixture path");return out(403,{});
 }
 if(u.origin===githubStorage){
  const p=githubProjects.find(p=>u.pathname.startsWith("/"+p.name+"/"));
  if(!p||request.method!=="GET"||request.headers.has("authorization")||request.headers.has("cookie")||request.headers.has("circle-token")){unexpected.push("unsafe GitHub storage request");return out(403,{});}
  githubCalls.push({provider:p.name,path:u.pathname});
  if(u.pathname==="/"+p.name+"/job.txt"&&u.search==="?sig=fixture-signed-log"){
   const chunks=["error: fixture "+p.name+"\n"+p.token.slice(0,12),p.token.slice(12)+"\nAssertionError\nwarning: complete\n"];
   return new FixtureResponse(new ReadableStream({start(c){for(const x of chunks)c.enqueue(new TextEncoder().encode(x));c.close();}}),{headers:{"content-type":"text/plain"}});
  }
  if(u.pathname==="/"+p.name+"/report.zip"&&u.search==="?sig=fixture-signed-artifact")return new FixtureResponse(new Uint8Array(githubZip),{headers:{"content-type":"application/zip","content-length":String(githubZip.length)}});
  unexpected.push("unexpected GitHub storage path");return out(403,{});
 }
 if(binaryBrowserActive&&u.origin==="https://fixture.s3.amazonaws.com"&&request.method==="GET"&&!request.headers.has("authorization")&&!request.headers.has("circle-token")&&!u.search){
  if(u.pathname==="/small.bin")return new FixtureResponse(smallBytes,{headers:{"content-length":String(smallBytes.length),"content-type":"application/octet-stream"}});
  if(binaryLeaseActive&&u.pathname==="/lease.apk"){
   const headers={"accept-ranges":"bytes",etag:leaseTag},range=request.headers.get("range");
   if(range){const m=/^bytes=([1-9][0-9]*)-$/.exec(range),offset=Number(m?.[1]);if(!Number.isSafeInteger(offset)||offset>=leaseBytes.length)return out(416,{});return new FixtureResponse(leaseBytes.slice(offset),{status:206,headers:{...headers,"content-length":String(leaseBytes.length-offset),"content-range":"bytes "+offset+"-"+(leaseBytes.length-1)+"/"+leaseBytes.length}});}
   assert(leaseGate,"missing local lease fixture gate");const gate=leaseGate;let sent=false,cancelled=false;
   return new FixtureResponse(new ReadableStream({async pull(c){if(!sent){sent=true;c.enqueue(leaseBytes.slice(0,64*1024));return;}await gate.promise;if(!cancelled){c.enqueue(leaseBytes.slice(64*1024));c.close();}},cancel(){cancelled=true;leaseProviderCancels++;gate.release();}},{highWaterMark:0}),{headers:{...headers,"content-length":String(leaseBytes.length)}});
  }
  if(u.pathname==="/large.apk"){let n=0;return new FixtureResponse(new ReadableStream({pull(c){if(n===largeSize){c.close();return;}n+=block.length;c.enqueue(block.slice());}},{highWaterMark:0}),{headers:{"content-length":String(largeSize)}});}
 }
 if(binaryBrowserActive&&u.origin==="https://circleci.com"&&request.method==="GET"&&u.pathname==="/api/v2/pipeline/"+projects[0].run&&request.headers.get("circle-token")===projects[0].secret)return out(200,{id:projects[0].run,project_slug:projects[0].slug,vcs:{branch:"main",revision:"a".repeat(40)}});
 const owner=projects.find(p=>request.headers.get("authorization")==="Bearer "+p.secret);
 if(u.origin!=="https://circleci.com"||request.method!=="GET"||!owner){unexpected.push("unexpected provider request");return out(403,{});}
 calls.push({owner:owner.name,path:u.pathname});
 if(u.pathname==="/api/v3/orgs")return out(200,{data:[{id:uuid(20),attributes:{name:"Example",slug:"gh/Example"}}],page:{next:null}});
 if(u.pathname==="/api/v3/projects"&&u.searchParams.get("filter[org_id]")===uuid(20))return out(200,{data:[{id:owner.project,attributes:{slug:owner.slug,name:owner.name}}],page:{next:null}});
 if(u.pathname==="/api/v3/projects"&&u.searchParams.get("filter[slug]")===owner.slug)return out(200,{data:[{id:owner.project,attributes:{slug:owner.slug}}]});
 if(u.pathname==="/api/v3/runs"&&u.searchParams.get("filter[project_id]")===owner.project)return out(200,{data:[{id:owner.run,references:{project:{id:owner.project},event:{attributes:{vcs:{branch:"main",revision:"a".repeat(40)}}}},attributes:{phase:"ended",current_outcome:"success",created_at:"2026-11-27T12:00:00Z"}}],page:{next:null}});
 if(binaryBrowserActive&&owner===projects[0]){
  const wf=workflowId(owner),job=jobId(owner);
  if(u.pathname==="/api/v3/runs/"+owner.run)return out(200,{data:runResource(owner)});
  if(u.pathname==="/api/v3/workflows"&&u.searchParams.get("filter[run_id]")===owner.run)return out(200,{data:[{id:wf,references:{run:{id:owner.run}},attributes:{name:"verify",phase:"ended",current_outcome:"success"}}],page:{next:null}});
  const jobResource={id:job,references:{project:{id:owner.project},workflow:{id:wf}},attributes:{name:"verify",phase:"completed",outcome:"success"}};
  if(u.pathname==="/api/v3/jobs"&&u.searchParams.get("filter[workflow_id]")===wf)return out(200,{data:[jobResource]});
  if(u.pathname==="/api/v3/jobs/"+job)return out(200,{data:jobResource});
  if(u.pathname==="/api/v3/jobs/"+job+"/artifacts")return out(200,{data:[{attributes:{path:"build/public-fixture.bin",size:smallBytes.length,execution:0,url:"https://fixture.s3.amazonaws.com/small.bin"}},{attributes:{path:"build/public-large-fixture.apk",size:largeSize,execution:0,url:"https://fixture.s3.amazonaws.com/large.apk"}},...(binaryLeaseActive?[{attributes:{path:leasePath,size:leaseBytes.length,execution:0,url:"https://fixture.s3.amazonaws.com/lease.apk"}}]:[])],page:{next:null}});
 }
 unexpected.push("unexpected scoped provider path");return out(403,{});
}
const options={modules:[{type:"ESModule",path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat","enable_request_signal","global_fetch_strictly_public"],...(process.env.ZNECT_TEST_OAUTH_DO==="1"?{}:{kvNamespaces:["OAUTH_KV"]}),bindings:{...(process.env.ZNECT_TEST_OAUTH_DO==="1"?{PUBLIC_OAUTH_STORAGE:"durable-object"}:{}),PUBLIC_OAUTH_ENABLED:"true",PUBLIC_OAUTH_ORIGIN:origin,PUBLIC_OAUTH_CLIENT_IDS:JSON.stringify([oauthClient,signedClient]),PUBLIC_ARTIFACT_DOWNLOADS:"true",PUBLIC_GITHUB_ACTIONS_ENABLED:"true",PUBLIC_GITHUB_ACTIONS_MCP_ENABLED:"true",PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED:"true",PUBLIC_GITHUB_ACTIONS_BINARY_DOWNLOADS:"true",PUBLIC_SESSION_KEY:"a".repeat(64),ZNECT_PUBLIC_SOURCE_SHA:"b".repeat(40)},outboundService,cf:false,
 durableObjects:{PUBLIC_SESSION_STORE:{className:"PublicSessionStore",useSQLite:true},PUBLIC_QUOTA_STORE:{className:"PublicQuotaStore",useSQLite:true}},
 ratelimits:{PUBLIC_ADMISSION_LIMITER:{namespace_id:"1234567",simple:{limit:60,period:60}},PUBLIC_READ_LIMITER:{namespace_id:"1234568",simple:{limit:60,period:60}}}};
const mf=new Miniflare(convertV4MiniflareOptions(options));
try{
 // Reserved documentation IPs identify separate simulated users only. Keep the
 // real 60/minute limiter and all existing security assertions unchanged.
 const directIP=token=>token?.includes(":")&&!token.startsWith("gha-")&&!token.startsWith("circleci-")?{"cf-connecting-ip":"192.0.2.91"}:token?.startsWith("gha-saved-web:")?{"cf-connecting-ip":"192.0.2.64"}:token?.startsWith("gha-saved-mcp:")?{"cf-connecting-ip":"192.0.2.65"}:token?.startsWith("gha-web:")?{"cf-connecting-ip":"192.0.2.61"}:token?.startsWith("gha-mcp:")?{"cf-connecting-ip":"192.0.2.62"}:token?.startsWith("circleci-")?{"cf-connecting-ip":token.endsWith(projects[0].secret)?"192.0.2.51":"192.0.2.52"}:{};
 const call=(path,{method="GET",token,payload,site=origin,marker=false}={})=>mf.dispatchFetch(origin+path,{method,headers:{...directIP(token),origin:site,...(marker?{"x-znect-browser":"1"}:{}),...(token?{authorization:"Bearer "+token}:{}),...(payload?{"content-type":"application/json"}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
 assert.equal((await call("/health")).status,200);
 for(const path of ["/","/connect/web","/connect/mcp"]){const page=await call(path);assert.equal(page.status,200);assert.ok((await page.text()).includes('id="ai-tutor-panel"'));}
 const create=async(p)=>{const response=await call("/public/session",{method:"POST",payload:{circleToken:p.secret,manualWebToken:p.manualWeb,manualMcpToken:p.manualMcp,projects:[{name:p.name,repository:"https://github.com/Example/"+p.name,circleProject:p.slug}]}});assert.equal(response.status,201,await response.clone().text());return response.json();};
 // Exercise the real MCP handler with only the copied MCP key, no Web key or tab state.
 const mcpCall=(token,name,args={},browser=true,oauth=false)=>mf.dispatchFetch(origin+(oauth?"/mcp/oauth":browser?"/browser/mcp":"/mcp"),{method:"POST",headers:{...directIP(token),...(browser?{origin,"x-znect-browser":"1"}:{}),authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":name},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}})});
 async function mcpData(response){const text=await response.text();assert.equal(response.status,200,text);let rpc;if((response.headers.get("content-type")||"").includes("text/event-stream")){for(const block of text.split(/\r?\n\r?\n/)){const data=block.split(/\r?\n/).filter(x=>x.startsWith("data:")).map(x=>x.slice(5).trimStart()).join("\n");if(data){const item=JSON.parse(data);if(item.id===1){rpc=item;break;}}}}else rpc=JSON.parse(text);assert.ok(rpc&&!rpc.error&&!rpc.result?.isError,JSON.stringify(rpc));assert.equal(rpc.result.content[0].type,"text");return JSON.parse(rpc.result.content[0].text);}
 // Real Worker/SQLite acceptance for independent GitHub Web and MCP sessions.
 const ghCreate=async(p,mode)=>{
  const response=await mf.dispatchFetch(origin+"/public/github-actions/"+(mode==="mcp"?"mcp/":"")+"session",{method:"POST",headers:{origin,"cf-connecting-ip":"192.0.2.63","content-type":"application/json"},body:JSON.stringify({repository:p.repository,repositoryId:p.repositoryId,token:p.token})});
  assert.equal(response.status,201,JSON.stringify({result:await response.clone().json().catch(()=>({error:"non_json"})),provider_calls:githubCalls.length,fixture_rejections:unexpected.length}));return response.json();
 };
 const ghScope="?project_id=project-1&connection_id=github-actions";
 const ghRuns="/api/v1/github-actions/runs";
 const ghSessions=[];
 for(const p of githubProjects)ghSessions.push({p,web:(await ghCreate(p,"web")).webToken,mcp:(await ghCreate(p,"mcp")).mcpToken});
 const ghNs=await mf.getDurableObjectNamespace("PUBLIC_SESSION_STORE");
 for(const {p,web,mcp} of ghSessions){
  const catalog=await call("/api/v1/projects",{token:web});assert.equal(catalog.status,200,await catalog.clone().text());
  assert.equal((await catalog.json()).projects[0].name,p.repository);
  const runs=await call(ghRuns+ghScope+"&limit=1",{token:web});assert.equal(runs.status,200,await runs.clone().text());
  assert.equal((await runs.json()).result.items[0].id,"gha-run:"+p.run+":2");
  const jobs=await call(ghRuns+"/gha-run:"+p.run+":2/jobs"+ghScope,{token:web});assert.equal(jobs.status,200,await jobs.clone().text());assert.equal((await jobs.json()).result.items[0].id,"gha-job:"+p.run+":2:"+p.job);
  const log=await call("/api/v1/github-actions/jobs/gha-job:"+p.run+":2:"+p.job+"/logs"+ghScope+"&log_version=2&view=tail",{token:web});
  assert.equal(log.status,200,await log.clone().text());const logData=await log.json();assert.match(logData.result.output,new RegExp("error: fixture "+p.name));assert.ok(!JSON.stringify(logData).includes(p.token));
  const summary=await call("/api/v1/github-actions/artifacts/gha-artifact:"+p.run+":"+p.artifact+"/test-summary"+ghScope,{token:web});
  assert.equal(summary.status,200,await summary.clone().text());const result=(await summary.json()).result;assert.equal(result.archive_sha256_verified,true);assert.equal(result.summary.total,2);assert.equal(result.summary.failed,1);assert.equal(result.attempt,null);assert.ok(!JSON.stringify(result).includes("private-name"));
  for(const browser of [true,false]){
   const value=await mcpData(await mcpCall(mcp,"github_actions_list_runs",{project_id:"project-1",connection_id:"github-actions",limit:1},browser));
   assert.equal(value.result.items[0].id,"gha-run:"+p.run+":2");assert.equal((await mcpCall(web,"github_actions_list_runs",{project_id:"project-1",connection_id:"github-actions"},browser)).status,401);
  }
  assert.equal((await call(ghRuns+ghScope,{token:mcp})).status,401);
  const binaryPath="/api/v1/github-actions/artifacts/gha-artifact:"+p.run+":"+p.artifact+"/download"+ghScope;
  assert.equal((await call(binaryPath,{token:mcp})).status,401);
  const binary=await call(binaryPath,{token:web});assert.equal(binary.status,200,await (binary.status===200?Promise.resolve(""):binary.clone().text()));
  assert.equal(binary.headers.get("accept-ranges"),"none");assert.equal(binary.headers.get("etag"),null);
  const actual=new Uint8Array(await binary.arrayBuffer());assert.deepEqual(actual,new Uint8Array(githubZip));
  const diagnostic=await call(ghRuns+"/gha-run:"+p.run+":2/diagnostics"+ghScope,{token:web});assert.equal(diagnostic.status,200,await diagnostic.clone().text());const observed=(await diagnostic.json()).result;assert.equal(observed.intelligent_diagnostics.root_cause_status,"unconfirmed");assert.equal(observed.intelligent_diagnostics.findings[0].category,"test");assert.equal(observed.intelligent_diagnostics.evidence[0].step_num,null);assert.equal(observed.intelligent_diagnostics.evidence[0].stream,"combined");
  const select={provider:"github-actions",project_id:"project-1",connection_id:"github-actions",artifact_id:"gha-artifact:"+p.run+":"+p.artifact};
  const issued=await call("/artifact-transfer/ticket",{method:"POST",token:web,payload:select});
  assert.equal(issued.status,201,await issued.clone().text());const grant=await issued.json();
  const redeem=()=>mf.dispatchFetch(origin+"/artifact-transfer/redeem",{method:"POST",headers:{origin,"sec-fetch-site":"same-origin","content-type":"application/x-www-form-urlencoded","cf-connecting-ip":"192.0.2.61"},body:"ticket="+grant.ticket});
  const native=await redeem();assert.equal(native.status,200,await (native.status===200?Promise.resolve(""):native.clone().text()));assert.deepEqual(new Uint8Array(await native.arrayBuffer()),new Uint8Array(githubZip));
  assert.equal((await redeem()).status,409);
  for(const token of [web,mcp]){
   const saved=await ghNs.get(ghNs.idFromName(token.slice(8).split(".")[0])).fetch("https://public-session/session");assert.equal(saved.status,200);
   const ciphertext=await saved.text();assert.ok(!ciphertext.includes(token)&&!ciphertext.includes(p.token));
  }
 }
 const [ghA,ghB]=ghSessions;
 const beforeSecurityCalls=githubCalls.length;
 const identity=await mcpData(await mcpCall(ghA.mcp,"get_bridge_info",{},false));
 assert.equal(identity.provider,"github-actions");assert.equal(identity.client_authentication,"verified_for_this_request");assert.equal(identity.ai_client_connection,"not_checked");assert.equal(identity.provider_connectivity,"not_checked");
 const security=await call("/public/security/mcp",{token:ghA.mcp});assert.equal(security.status,200);const metadata=await security.json();assert.equal(metadata.provider,"github-actions");assert.equal(metadata.retention,"temporary");assert.equal(metadata.external_client_connection,"not_checked");
 assert.equal((await call("/public/security/mcp",{token:ghA.web})).status,401);
 assert.equal(githubCalls.length,beforeSecurityCalls);
 const cross=await call(ghRuns+"/gha-run:"+ghB.p.run+":2"+ghScope,{token:ghA.web});assert.notEqual(cross.status,200);
 assert.equal((await call("/public/github-actions/mcp/session",{method:"DELETE",token:ghA.web})).status,401);
 assert.equal((await call("/public/github-actions/session",{method:"DELETE",token:ghA.web})).status,204);
 assert.equal((await call(ghRuns+ghScope,{token:ghA.web})).status,401);
 assert.equal((await call("/public/security/web",{token:ghA.web})).status,401);
 await mcpData(await mcpCall(ghA.mcp,"github_actions_list_runs",{project_id:"project-1",connection_id:"github-actions"}));
 assert.equal((await call("/public/github-actions/mcp/session",{method:"DELETE",token:ghA.mcp})).status,204);
 assert.equal((await mcpCall(ghA.mcp,"github_actions_list_runs",{project_id:"project-1",connection_id:"github-actions"})).status,401);
 assert.equal((await call(ghRuns+ghScope,{token:ghB.web})).status,200);
 const saveGh=async(p,mode)=>{
  const response=await mf.dispatchFetch(origin+"/public/github-actions/"+mode+"/connection",{method:"POST",headers:{origin,"cf-connecting-ip":"192.0.2.63","content-type":"application/json"},body:JSON.stringify({repository:p.repository,repositoryId:p.repositoryId,token:p.token,retain:true})});
  assert.equal(response.status,201,await response.clone().text());const data=await response.json();assert.equal(data.retention,"until_deleted");return data;
 };
 const savedWeb=(await saveGh(ghA.p,"web")).webToken,savedMcp=(await saveGh(ghA.p,"mcp")).mcpToken;
 const savedCatalog=await call("/api/v1/projects",{token:savedWeb});assert.equal(savedCatalog.status,200,await savedCatalog.clone().text());assert.equal((await savedCatalog.json()).projects[0].name,ghA.p.repository);
 await mcpData(await mcpCall(savedMcp,"github_actions_list_runs",{project_id:"project-1",connection_id:"github-actions",limit:1}));
 for(const token of [savedWeb,savedMcp]){
  const stored=await ghNs.get(ghNs.idFromName(token.split(":")[1].split(".")[0])).fetch("https://public-session/connection");assert.equal(stored.status,200);const ciphertext=await stored.text();assert.ok(!ciphertext.includes(token)&&!ciphertext.includes(ghA.p.token));
 }
 assert.equal((await call("/public/github-actions/session",{method:"DELETE",token:savedWeb})).status,401);
 assert.equal((await call("/public/github-actions/web/connection",{method:"DELETE",token:savedWeb})).status,204);
 assert.equal((await call("/api/v1/projects",{token:savedWeb})).status,401);
 await mcpData(await mcpCall(savedMcp,"github_actions_list_runs",{project_id:"project-1",connection_id:"github-actions",limit:1}));
 assert.equal((await call("/public/github-actions/mcp/connection",{method:"DELETE",token:savedMcp})).status,204);
 assert.equal((await mcpCall(savedMcp,"github_actions_list_runs",{project_id:"project-1",connection_id:"github-actions"})).status,401);
 assert.equal((await call("/public/security/mcp",{token:savedMcp})).status,401);
 console.log(JSON.stringify({e5_github_public_workerd:true,saved_connections:true,public_binary_exact:true,github_native_post_exact:true,sqlite:true,web_and_mcp_separate:true,scoped_repos:2,redacted_combined_log:true,deflated_zip_summary:true,mode_mismatch_denied:true,revocation:true,cross_repository_denied:true,provider_fixture_calls:githubCalls.length,external_network:false}));
 // Direct provider tokens must work before any Bridge session or key exists.
 for(const [own,other] of [[projects[0],projects[1]],[projects[1],projects[0]]]){
  const web="circleci-web:"+own.secret,mcp="circleci-mcp:"+own.secret;
  const response=await call("/api/v1/projects",{token:web});assert.equal(response.status,200,await response.clone().text());
  const data=await response.json();assert.equal(data.authentication,"circleci_direct");assert.equal(data.catalog_complete,true);
  assert.deepEqual(data.projects.map(p=>[p.id,p.name]),[["cc-"+own.project,own.name]]);
  const runs=await call("/api/v1/runs?project_id=cc-"+own.project+"&connection_id=circleci&limit=1",{token:web});assert.equal(runs.status,200,await runs.clone().text());assert.equal((await runs.json()).runs[0].id,own.run);
  assert.notEqual((await call("/api/v1/runs?project_id=cc-"+other.project+"&connection_id=circleci&limit=1",{token:web})).status,200);
  assert.equal((await call("/api/v1/projects",{token:mcp})).status,401);
  for(const browser of [true,false]){
   const list=await mcpData(await mcpCall(mcp,"list_projects",{},browser));assert.equal(list.authentication,"circleci_direct");assert.equal(list.projects[0].id,"cc-"+own.project);
   const scoped=await mcpData(await mcpCall(mcp,"list_recent_runs",{project_id:"cc-"+own.project,connection_id:"circleci",limit:1},browser));assert.equal(scoped.runs[0].id,own.run);
   assert.equal((await mcpCall(web,"list_projects",{},browser)).status,401);
  }
 }
 const [a,b]=await Promise.all(projects.map(create));
 assert.notEqual(a.webToken,b.webToken);
 for(const [keys,own,other] of [[a,projects[0],projects[1]],[b,projects[1],projects[0]]]){
  const list=await call("/api/v1/projects",{token:keys.webToken});assert.equal(list.status,200);const data=await list.json();assert.equal(data.projects.length,1);assert.equal(data.projects[0].id,"project-1");assert.equal(data.projects[0].name,own.name);assert.ok(!JSON.stringify(data).includes(other.name));
  const runs=await call("/api/v1/runs?project_id=project-1&connection_id=circleci&limit=1",{token:keys.webToken});assert.equal(runs.status,200,await runs.clone().text());assert.equal((await runs.json()).runs[0].id,own.run);
  assert.equal((await call("/api/v1/projects",{token:keys.mcpToken})).status,401);
  const manualWeb=await call("/api/v1/projects",{token:own.manualWeb});assert.equal(manualWeb.status,200);assert.equal((await manualWeb.json()).projects[0].name,own.name);
  assert.equal((await call("/api/v1/projects",{token:own.manualMcp})).status,401);
  for(const browser of [true,false]){
   const mcp=await mcpData(await mcpCall(keys.mcpToken,"list_projects",{},browser));assert.equal(mcp.projects.length,1);assert.equal(mcp.projects[0].name,own.name);assert.ok(!JSON.stringify(mcp).includes(other.name));
   assert.equal((await mcpCall(keys.webToken,"list_projects",{},browser)).status,401);
   const manualMcp=await mcpData(await mcpCall(own.manualMcp,"list_projects",{},browser));assert.equal(manualMcp.projects[0].name,own.name);
   assert.equal((await mcpCall(own.manualWeb,"list_projects",{},browser)).status,401);
  }
  assert.equal((await call("/browser/mcp",{method:"POST",token:keys.mcpToken,site:"https://foreign.example",marker:true,payload:{}})).status,403);
 }
 // Real OAuth library, synthetic client metadata and real Workerd/KV/DO.
 const oauthFetch=(path,init={})=>mf.dispatchFetch(origin+path,{...init,headers:{"cf-connecting-ip":"192.0.2.90",...(init.headers||{})}});
 const resourceMeta=await oauthFetch("/.well-known/oauth-protected-resource/mcp/oauth");
 assert.equal(resourceMeta.status,200);assert.equal((await resourceMeta.json()).resource,oauthResource);
 const serverMeta=await oauthFetch("/.well-known/oauth-authorization-server");assert.equal(serverMeta.status,200);
 const discovery=await serverMeta.json();assert.equal(discovery.issuer,origin);assert.equal(discovery.token_endpoint,origin+"/oauth/token");
 assert.equal((await oauthFetch("/mcp/oauth")).status,401);
 const verifier="fixture-code-verifier-"+"v".repeat(48),challenge=createHash("sha256").update(verifier).digest("base64url");
 const authQuery=client=>new URLSearchParams({response_type:"code",client_id:client,redirect_uri:oauthRedirect,resource:oauthResource,scope:"ci:read offline_access",state:"fixture-state",code_challenge:challenge,code_challenge_method:"S256"});
 async function consent(key,expectStatus=302,client=oauthClient){
  const page=await oauthFetch("/oauth/authorize?"+authQuery(client));assert.equal(page.status,200,await page.clone().text());
  const html=await page.text(),handle=/name="handle" value="([^"]+)"/.exec(html)?.[1],cookie=page.headers.get("set-cookie")?.split(";")[0];
  assert.ok(handle&&cookie);assert.ok(html.includes("Fixture MCP")&&!html.includes(key));
  const body=new URLSearchParams({handle,decision:"approve",bridge_key:key});
  const post=()=>oauthFetch("/oauth/authorize",{method:"POST",redirect:"manual",headers:{origin,cookie,"content-type":"application/x-www-form-urlencoded"},body});
  const r=await post();assert.equal(r.status,expectStatus,await r.clone().text());
  if(expectStatus!==302)return null;
  const to=new URL(r.headers.get("location"));assert.equal(to.origin,"https://client.example");assert.equal(to.searchParams.get("state"),"fixture-state");assert.equal(to.searchParams.get("iss"),origin);assert.ok(to.searchParams.get("code"));
  assert.notEqual((await post()).status,302);
  return to.searchParams.get("code");
 }
 const exchange=async(code,verifierValue=verifier)=>oauthFetch("/oauth/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"authorization_code",code,client_id:oauthClient,redirect_uri:oauthRedirect,code_verifier:verifierValue,resource:oauthResource})});
 const beforeOAuthIO=calls.length+githubCalls.length;
 assert.equal((await oauthFetch("/oauth/authorize?"+authQuery("https://foreign.example/client"))).status,400);
 await consent(a.webToken,401);await consent("circleci-mcp:"+projects[0].secret,401);
 const codeA=await consent(a.mcpToken),codeB=await consent(projects[1].manualMcp);
 const tokenA=await exchange(codeA),tokenB=await exchange(codeB);assert.equal(tokenA.status,200);assert.equal(tokenB.status,200);
 const grantA=await tokenA.json(),grantB=await tokenB.json();assert.ok(grantA.access_token&&grantB.access_token&&grantA.refresh_token);
 for(const [grant,p] of [[grantA,projects[0]],[grantB,projects[1]]]){
  const catalog=await mcpData(await mcpCall(grant.access_token,"list_projects",{},false,true));assert.equal(catalog.projects.length,1);assert.equal(catalog.projects[0].name,p.name);
  const identity=await mcpData(await mcpCall(grant.access_token,"get_bridge_info",{},false,true));assert.equal(identity.transport,"oauth-https");
  assert.equal((await mcpCall(grant.access_token,"list_projects",{},false)).status,401);
  assert.equal((await call("/api/v1/projects",{token:grant.access_token})).status,401);
 }
 // Replaying a real consumed code revokes its entire grant (RFC 6749 10.5).
 // Use a separate grant so the parent-revocation test below still exercises a valid token.
 const replayCode=await consent(a.mcpToken),replayExchange=await exchange(replayCode);assert.equal(replayExchange.status,200);
 const replayGrant=await replayExchange.json();assert.equal((await mcpData(await mcpCall(replayGrant.access_token,"list_projects",{},false,true))).projects[0].name,"alpha");
 assert.equal((await exchange(replayCode)).status,400);
 assert.equal((await mcpCall(replayGrant.access_token,"list_projects",{},false,true)).status,401);
 assert.equal((await mcpData(await mcpCall(grantA.access_token,"list_projects",{},false,true))).projects[0].name,"alpha");
 assert.equal(calls.length+githubCalls.length,beforeOAuthIO);
 // Complete the local OAuth matrix without external CI or credentials.
 const refresh=async(grant)=>oauthFetch("/oauth/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"refresh_token",client_id:oauthClient,refresh_token:grant.refresh_token,resource:oauthResource})});
 const freshB=await refresh(grantB);assert.equal(freshB.status,200);const refreshedB=await freshB.json();assert.ok(refreshedB.access_token);assert.equal((await mcpData(await mcpCall(refreshedB.access_token,"list_projects",{},false,true))).projects[0].name,"beta");
 // PKCE failure must not grant access. Use a disposable authorization code.
 const wrongCode=await consent(b.mcpToken);assert.equal((await exchange(wrongCode,"x".repeat(64))).status,400);
 // Both GitHub provider and persistent CircleCI saved-connection branches.
 const ghCode=await consent(ghB.mcp),ghExchange=await exchange(ghCode);assert.equal(ghExchange.status,200);const ghGrant=await ghExchange.json();
 const ghCatalog=await mcpData(await mcpCall(ghGrant.access_token,"list_projects",{},false,true));assert.equal(ghCatalog.projects[0].name,ghB.p.repository);
 const ghRun=await mcpData(await mcpCall(ghGrant.access_token,"github_actions_list_runs",{project_id:"project-1",connection_id:"github-actions",limit:1},false,true));assert.equal(ghRun.result.items[0].id,"gha-run:"+ghB.p.run+":2");
 assert.equal((await call("/public/github-actions/mcp/session",{method:"DELETE",token:ghB.mcp})).status,204);
 const deniedGh=await mcpCall(ghGrant.access_token,"list_projects",{},false,true);assert.equal(deniedGh.status,401);assert.match(deniedGh.headers.get("www-authenticate")||"",/invalid_token/);
 assert.equal((await refresh(ghGrant)).status,400);
 const savedKey="7".repeat(64),savePayload={circleToken:projects[0].secret,projects:[{name:"alpha",repository:"https://github.com/Example/alpha",circleProject:projects[0].slug}],accessToken:savedKey,retain:true};
 const register=()=>call("/public/connection/mcp",{method:"POST",payload:savePayload});
 assert.equal((await register()).status,201);
 const savedCode=await consent(savedKey),savedExchange=await exchange(savedCode);assert.equal(savedExchange.status,200);const savedGrant=await savedExchange.json();
 assert.equal((await mcpData(await mcpCall(savedGrant.access_token,"list_projects",{},false,true))).projects[0].name,"alpha");
 assert.equal((await call("/public/connection/mcp",{method:"DELETE",token:savedKey})).status,204);
 assert.equal((await register()).status,201);
 assert.equal((await mcpCall(savedKey,"list_projects",{},false)).status,200);
 assert.equal((await mcpCall(savedGrant.access_token,"list_projects",{},false,true)).status,401);
 assert.equal((await refresh(savedGrant)).status,400);
 assert.equal((await call("/public/connection/mcp",{method:"DELETE",token:savedKey})).status,204);
 // A simultaneous code exchange may return one success or revoke the grant,
 // but can never issue two successful token responses.
 const concurrentCode=await consent(b.mcpToken);
 const exchanges=await Promise.all([exchange(concurrentCode),exchange(concurrentCode)]);
 assert.equal(exchanges.filter(r=>r.status===200).length,1);assert.equal(exchanges.filter(r=>r.status===400).length,1);
 for(const r of exchanges)await r.body?.cancel();
 console.log(JSON.stringify({e6_oauth_extended_workerd:true,refresh:true,wrong_pkce_denied:true,github:true,saved_generation_denial:true,concurrent_code_single_issue:true,external_client_verified:false}));
 // Actual private_key_jwt CIMD client, with no explicit client_id field.
 const signedCode=await consent(b.mcpToken,302,signedClient);
 const jwt=(jti,key=signedKeys.privateKey)=>{
  const now=Math.floor(Date.now()/1000),enc=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
  const input=enc({alg:"ES256",kid:"fixture-signing",typ:"JWT"})+"."+enc({iss:signedClient,sub:signedClient,aud:origin,iat:now,exp:now+120,jti});
  return input+"."+sign("sha256",Buffer.from(input),{key,dsaEncoding:"ieee-p1363"}).toString("base64url");
 };
 const signedExchange=assertion=>oauthFetch("/oauth/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"authorization_code",code:signedCode,redirect_uri:oauthRedirect,code_verifier:verifier,resource:oauthResource,client_assertion_type:"urn:ietf:params:oauth:client-assertion-type:jwt-bearer",client_assertion:assertion})});
 const foreignKey=generateKeyPairSync("ec",{namedCurve:"P-256"}).privateKey;
 const invalidSignature=await signedExchange(jwt("bad-signature",foreignKey));assert.ok([400,401].includes(invalidSignature.status));await invalidSignature.body?.cancel();
 const signedResponse=await signedExchange(jwt("fixture-valid-signature"));assert.equal(signedResponse.status,200);const signedGrant=await signedResponse.json();
 assert.equal((await mcpData(await mcpCall(signedGrant.access_token,"list_projects",{},false,true))).projects[0].name,"beta");
 console.log(JSON.stringify({e6_cimd_signed_client:true,storage:process.env.ZNECT_TEST_OAUTH_DO==="1"?"durable-object":"kv",implicit_client_id:true,invalid_signature_denied:true,stable_issuer_callback:true,external_client_verified:false}));
 if(process.env.ZNECT_TEST_OAUTH_DO==="1"){
  // A separate internal fixture object, never reachable through the Worker.
  const quota=await mf.getDurableObjectNamespace("PUBLIC_QUOTA_STORE"),store=quota.get(quota.idFromName("oauth-storage-contract-fixture"));
  const invoke=q=>store.fetch("https://public-quota/oauth-storage-v1",{method:"POST",body:JSON.stringify(q)});
  const put=(key,value,options={})=>invoke({op:"put",key,value,options});
  assert.equal((await put("fixture:a","one",{expirationTtl:120,metadata:{tag:"a"}})).status,200);
  assert.equal((await put("fixture:b","two",{expirationTtl:120})).status,200);
  const first=await (await invoke({op:"list",prefix:"fixture:",limit:1})).json();assert.deepEqual(first.keys.map(k=>k.name),["fixture:a"]);assert.deepEqual(first.keys[0].metadata,{tag:"a"});assert.equal(first.list_complete,false);
  const second=await (await invoke({op:"list",prefix:"fixture:",limit:1,cursor:first.cursor})).json();assert.deepEqual(second.keys.map(k=>k.name),["fixture:b"]);assert.equal(second.list_complete,true);
  assert.equal((await put("fixture:expired","value",{expiration:Math.floor(Date.now()/1000)-1})).status,400);
  assert.equal((await put("fixture:long","value",{expirationTtl:86400*9})).status,400);
  assert.equal((await put("fixture:large","x".repeat(65537))).status,400);
  assert.equal((await invoke({op:"get",key:"fixture:a"})).status,200);assert.equal((await invoke({op:"delete",key:"fixture:a"})).status,200);assert.equal((await (await invoke({op:"get",key:"fixture:a"})).json()).value,null);
  assert.equal((await put("fixture:ttl","short",{expirationTtl:1})).status,200);
  await new Promise(resolve=>setTimeout(resolve,1300));
  assert.equal((await (await invoke({op:"get",key:"fixture:ttl"})).json()).value,null);
  assert.equal((await (await invoke({op:"list",prefix:"fixture:ttl"})).json()).keys.length,0);
  assert.equal((await mf.dispatchFetch(origin+"/oauth-storage-v1",{method:"POST",body:'{"op":"list"}'})).status,404);
  console.log(JSON.stringify({e6_oauth_do_storage_contract:true,ttl:true,pagination:true,metadata:true,bounds:true,internal_only:true}));
 }
 const expectedVersion=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8")).version;
 const beforeCircleSecurity=calls.length;
 const circleIdentity=await mcpData(await mcpCall(a.mcpToken,"get_bridge_info",{},false));
 assert.equal(circleIdentity.client_authentication,"verified_for_this_request");assert.equal(circleIdentity.provider_connectivity,"not_checked");assert.equal(circleIdentity.ai_client_connection,"not_checked");assert.equal(circleIdentity.transport,"bearer-https");
 const circleSecurity=await call("/public/security/web",{token:a.webToken});assert.equal(circleSecurity.status,200);assert.equal((await circleSecurity.json()).revocation_scope,"paired_session");
 assert.equal((await call("/public/security/web",{token:a.mcpToken})).status,401);assert.equal(calls.length,beforeCircleSecurity);
 console.log(JSON.stringify({e6_local_workerd_security:true,github_and_circleci:true,mode_isolation:true,provider_probe_not_implied:true,external_client_verified:false,zero_provider_calls_for_status:true}));
 const proof=await probePublic({origin,expectedSha:"b".repeat(40),expectedVersion,scopes:[{name:"alpha",web:a.webToken,mcp:a.mcpToken},{name:"beta",web:b.webToken,mcp:b.mcpToken}]},(url,init)=>mf.dispatchFetch(url,init));
 assert.equal(proof.cross_scope_run_denial,"passed");assert.equal(proof.deployment_proven,false);
 const raceKey="8".repeat(64),racePayload={circleToken:projects[0].secret,projects:[{name:"alpha",repository:"https://github.com/Example/alpha",circleProject:projects[0].slug}],accessToken:raceKey,retain:true};
 const race=await Promise.all(["web","mcp"].map(mode=>call("/public/connection/"+mode,{method:"POST",payload:racePayload})));
 assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
 const raceMode=race[0].status===201?"web":"mcp";
 assert.equal((await call("/public/connection/"+raceMode,{method:"DELETE",token:raceKey})).status,204);
 const ns=await mf.getDurableObjectNamespace("PUBLIC_SESSION_STORE");
 const stored=await ns.get(ns.idFromName(a.webToken.split(".")[0])).fetch("https://public-session/session");
 assert.equal(stored.status,200);const ciphertext=await stored.text();assert.ok(!ciphertext.includes(a.webToken)&&!ciphertext.includes(projects[0].secret));
 assert.equal((await call("/public/session",{method:"DELETE",token:a.webToken})).status,204);
 assert.equal((await call("/api/v1/projects",{token:a.webToken})).status,401);
 assert.equal((await mcpCall(a.mcpToken,"list_projects")).status,401);
 assert.equal((await mcpCall(grantA.access_token,"list_projects",{},false,true)).status,401);
 assert.equal((await oauthFetch("/oauth/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"refresh_token",client_id:oauthClient,refresh_token:grantA.refresh_token,resource:oauthResource})})).status,400);
 assert.equal((await mcpData(await mcpCall(refreshedB.access_token,"list_projects",{},false,true))).projects[0].name,"beta");
 console.log(JSON.stringify({e6_public_oauth_workerd:true,library:"1.4.0",pkce:true,explicit_consent:true,parent_revocation:true,code_replay_revokes_grant:true,independent_clients:true,external_client_verified:false}));
 assert.equal((await call("/api/v1/projects",{token:projects[0].manualWeb})).status,401);
 assert.equal((await mcpCall(projects[0].manualMcp,"list_projects")).status,401);
 assert.equal((await call("/api/v1/projects",{token:b.webToken})).status,200);
 assert.equal((await call("/setup/manage",{token:b.webToken})).status,404);
 if(process.env.CIBRIDGE_PUBLIC_BROWSER_ACCEPTANCE==="1"){
  // Local actual Worker/SQLite/FixedLengthStream causal check; fixture data only.
  binaryBrowserActive=true;binaryLeaseActive=true;
  const owner=projects[0],local=(path,{method="GET",token,payload,headers={},signal}={})=>mf.dispatchFetch(origin+path,{method,headers:{origin,"cf-connecting-ip":"192.0.2.92",...(token?{authorization:"Bearer "+token}:{}),...(payload?{"content-type":"application/json"}:{}),...headers},...(payload?{body:JSON.stringify(payload)}:{}),...(signal?{signal}:{})});
  const pause=ms=>new Promise(r=>setTimeout(r,ms)),metrics={stage:"session",native_bytes:0,prefix_bytes:0,resume_status:null,owner_busy_status:null,provider_cancel_observed:false,external_network:false};
  const fixedStatus=async(r,expected)=>{if(r.status!==expected){if(r.status===429){const retry=r.headers.get("retry-after");metrics.retry_after_seconds=retry&&/^\d{1,8}$/.test(retry)?Number(retry):null;}metrics.failed_http=r.status;await r.body?.cancel();throw Error("lease_fixture_http_"+r.status);}return r;};
  let web,reader,deadline,interrupted;
  try{
   const created=await fixedStatus(await local("/public/session",{method:"POST",payload:{circleToken:owner.secret,projects:[{name:owner.name,repository:"https://github.com/Example/"+owner.name,circleProject:owner.slug}]}}),201);web=(await created.json()).webToken;
   const scope={project_id:"project-1",connection_id:"circleci",job_id:jobId(owner),execution:0};
   metrics.stage="native_complete";
   const issued=await fixedStatus(await local("/artifact-transfer/ticket",{method:"POST",token:web,payload:{...scope,artifact_path:"build/public-fixture.bin"}}),201);
   const ticket=(await issued.json()).ticket;
   const native=await fixedStatus(await mf.dispatchFetch(origin+"/artifact-transfer/redeem",{method:"POST",headers:{origin,"cf-connecting-ip":"192.0.2.92","content-type":"application/x-www-form-urlencoded"},body:"ticket="+ticket}),200);
   assert.deepEqual(new Uint8Array(await native.arrayBuffer()),smallBytes);metrics.native_bytes=smallBytes.length;
   await pause(1500);
   let release;const promise=new Promise(r=>{release=r;});leaseGate={promise,released:false,release(){this.released=true;release();}};deadline=setTimeout(()=>leaseGate?.release(),10000);
   interrupted=new AbortController();
   const route="/api/v1/jobs/"+scope.job_id+"/artifact-download?"+new URLSearchParams({project_id:scope.project_id,connection_id:scope.connection_id,execution:"0",artifact_path:leasePath});
   metrics.stage="rest_prefix";
   const initial=await fixedStatus(await local(route,{token:web,signal:interrupted.signal}),200);
   const tag=initial.headers.get("etag");assert.match(tag||"",/^"zb1-[a-f0-9]{64}"$/);assert.equal(initial.headers.get("accept-ranges"),"bytes");
   reader=initial.body.getReader();const first=await reader.read();assert(!first.done&&first.value.byteLength>0&&first.value.byteLength<=64*1024);
   const prefix=first.value.slice();metrics.prefix_bytes=prefix.byteLength;
   metrics.stage="owner_busy";assert(!leaseGate.released,"paced fixture completed before concurrency check");
   const busy=await local(route,{token:web});metrics.owner_busy_status=busy.status;await fixedStatus(busy,429);await busy.body?.cancel();
   assert(!leaseGate.released,"paced fixture deadline reached before cancellation");
   metrics.stage="cancel";
   await reader.cancel();interrupted.abort();reader.releaseLock();reader=null;clearTimeout(deadline);leaseGate.release();
   await pause(1500);metrics.provider_cancel_observed=leaseProviderCancels>0;
   metrics.stage="resume";
   const resumed=await local(route,{token:web,headers:{Range:"bytes="+prefix.byteLength+"-","If-Range":tag}});metrics.resume_status=resumed.status;await fixedStatus(resumed,206);
   assert.equal(resumed.headers.get("etag"),tag);assert.equal(resumed.headers.get("content-range"),"bytes "+prefix.byteLength+"-"+(leaseBytes.length-1)+"/"+leaseBytes.length);
   const suffix=new Uint8Array(await resumed.arrayBuffer());assert.equal(prefix.byteLength+suffix.byteLength,leaseBytes.length);
   const actual=createHash("sha256").update(prefix).update(suffix).digest("hex");assert.equal(actual,createHash("sha256").update(leaseBytes).digest("hex"));
   metrics.stage="complete";metrics.exact_sha256=true;
  }finally{
   clearTimeout(deadline);leaseGate?.release();if(reader){try{await reader.cancel();reader.releaseLock();}catch{}}
   interrupted?.abort();binaryLeaseActive=false;leaseGate=null;
   if(web){const revoke=await local("/public/session",{method:"DELETE",token:web});metrics.session_revoked=revoke.status===204;await revoke.body?.cancel();assert(metrics.session_revoked);}
   console.log(JSON.stringify({e9_local_binary_lease_resume:metrics}));
  }
  await browserAcceptance(mf,{edition:"public",publicCase:{...projects[0],github:{...githubProjects[0],baseline:githubBaseline(githubProjects[0]).run,zipSize:githubZip.length,zipHash:githubDigest.slice(7)},browserWeb:"1".repeat(64),browserMcp:"2".repeat(64),directWeb:projects[0].secret,directMcp:projects[1].secret,directWebProject:projects[0].project,directMcpProject:projects[1].project},binaryFixture:{filename:"public-fixture.bin",bytes:[...smallBytes],largeFilename:"public-large-fixture.apk",largeSize,largeHash:largeHash()}});
  binaryBrowserActive=false;
 }
 console.log(JSON.stringify({public_storage_wire_compatibility:await assertPublicStorageWireCompatibility(mf,{origin,projects,providerCalls:calls})}));
 assert.deepEqual(unexpected,[]);
 console.log(JSON.stringify({workerd:true,sqlite_durable_objects:true,isolated_sessions:2,overlapping_registry_ids:true,scoped_runs:true,independent_mcp_bearer:true,registered_manual_keys:true,encrypted_storage:true,revocation:true,foreign_origin_denied:true,private_setup_denied:true,operator_probe_fixture:true,direct_web_and_mcp_without_registration:true,direct_scoped_runs:true,provider_fixture_calls:calls.length,external_network:false,live_verified:false}));
}finally{await mf.dispose();}
