// Actual bundled public Worker, local workerd + SQLite Durable Objects.
// No production calls, real credentials or deployments.
import assert from "node:assert/strict";
import {resolve,dirname} from "node:path";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import miniflare from "miniflare";
import {browserAcceptance} from "./browser-acceptance.mjs";
import {probePublic} from "./public-live-probe.mjs";
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const FixtureResponse=miniflare.Response??globalThis.Response;
const bundle=process.argv[2];assert.ok(bundle,"Specify public Worker bundle");
const origin="https://public.example";
const uuid=n=>"123e4567-e89b-42d3-a456-"+String(n).padStart(12,"0");
const projects=["alpha","beta"].map((name,i)=>({name,secret:"fixture-circle-"+name,manualWeb:(i===0?"c":"e").repeat(64),manualMcp:(i===0?"d":"f").repeat(64),slug:"gh/Example/"+name,project:uuid(100+i),run:uuid(200+i)}));
const unexpected=[],calls=[];
const smallBytes=new Uint8Array([0,255,1,128,42,19]),largeSize=9*1024*1024,block=new Uint8Array(64*1024);
for(let i=0;i<block.length;i++)block[i]=(i*17+31)&255;
const largeHash=()=>{const h=createHash("sha256");for(let i=0;i<largeSize;i+=block.length)h.update(block);return h.digest("hex");};
const workflowId=p=>p===projects[0]?uuid(301):uuid(302),jobId=p=>p===projects[0]?uuid(401):uuid(402);
const runResource=p=>({id:p.run,references:{project:{id:p.project},event:{attributes:{vcs:{branch:"main",revision:"a".repeat(40)}}}},attributes:{phase:"ended",current_outcome:"success",created_at:"2026-11-27T12:00:00Z"}});
let binaryBrowserActive=false;

function out(status,value){return new FixtureResponse(JSON.stringify(value),{status,headers:{"content-type":"application/json"}});}
async function outboundService(request){
 const u=new URL(request.url);
 if(binaryBrowserActive&&u.origin==="https://fixture.s3.amazonaws.com"&&request.method==="GET"&&!request.headers.has("authorization")&&!request.headers.has("circle-token")&&!u.search){
  if(u.pathname==="/small.bin")return new FixtureResponse(smallBytes,{headers:{"content-length":String(smallBytes.length),"content-type":"application/octet-stream"}});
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
  if(u.pathname==="/api/v3/jobs/"+job+"/artifacts")return out(200,{data:[{attributes:{path:"build/public-fixture.bin",size:smallBytes.length,execution:0,url:"https://fixture.s3.amazonaws.com/small.bin"}},{attributes:{path:"build/public-large-fixture.apk",size:largeSize,execution:0,url:"https://fixture.s3.amazonaws.com/large.apk"}}]});
 }
 unexpected.push("unexpected scoped provider path");return out(403,{});
}
const options={modules:[{type:"ESModule",path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat","enable_request_signal"],bindings:{PUBLIC_ARTIFACT_DOWNLOADS:"true",PUBLIC_SESSION_KEY:"a".repeat(64),ZNECT_PUBLIC_SOURCE_SHA:"b".repeat(40)},outboundService,cf:false,
 durableObjects:{PUBLIC_SESSION_STORE:{className:"PublicSessionStore",useSQLite:true},PUBLIC_QUOTA_STORE:{className:"PublicQuotaStore",useSQLite:true}},
 ratelimits:{PUBLIC_ADMISSION_LIMITER:{namespace_id:"1234567",simple:{limit:60,period:60}},PUBLIC_READ_LIMITER:{namespace_id:"1234568",simple:{limit:60,period:60}}}};
const mf=new Miniflare(convertV4MiniflareOptions(options));
try{
 // Reserved documentation IPs identify separate simulated users only. Keep the
 // real 60/minute limiter and all existing security assertions unchanged.
 const directIP=token=>token?.startsWith("circleci-")?{"cf-connecting-ip":token.endsWith(projects[0].secret)?"192.0.2.51":"192.0.2.52"}:{};
 const call=(path,{method="GET",token,payload,site=origin,marker=false}={})=>mf.dispatchFetch(origin+path,{method,headers:{...directIP(token),origin:site,...(marker?{"x-znect-browser":"1"}:{}),...(token?{authorization:"Bearer "+token}:{}),...(payload?{"content-type":"application/json"}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
 assert.equal((await call("/health")).status,200);
 for(const path of ["/","/connect/web","/connect/mcp"]){const page=await call(path);assert.equal(page.status,200);assert.ok((await page.text()).includes('id="ai-tutor-panel"'));}
 const create=async(p)=>{const response=await call("/public/session",{method:"POST",payload:{circleToken:p.secret,manualWebToken:p.manualWeb,manualMcpToken:p.manualMcp,projects:[{name:p.name,repository:"https://github.com/Example/"+p.name,circleProject:p.slug}]}});assert.equal(response.status,201,await response.clone().text());return response.json();};
 // Exercise the real MCP handler with only the copied MCP key, no Web key or tab state.
 const mcpCall=(token,name,args={},browser=true)=>mf.dispatchFetch(origin+(browser?"/browser/mcp":"/mcp"),{method:"POST",headers:{...directIP(token),...(browser?{origin,"x-znect-browser":"1"}:{}),authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":name},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}})});
 async function mcpData(response){const text=await response.text();assert.equal(response.status,200,text);let rpc;if((response.headers.get("content-type")||"").includes("text/event-stream")){for(const block of text.split(/\r?\n\r?\n/)){const data=block.split(/\r?\n/).filter(x=>x.startsWith("data:")).map(x=>x.slice(5).trimStart()).join("\n");if(data){const item=JSON.parse(data);if(item.id===1){rpc=item;break;}}}}else rpc=JSON.parse(text);assert.ok(rpc&&!rpc.error&&!rpc.result?.isError,JSON.stringify(rpc));assert.equal(rpc.result.content[0].type,"text");return JSON.parse(rpc.result.content[0].text);}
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
 const expectedVersion=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8")).version;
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
 assert.equal((await call("/api/v1/projects",{token:projects[0].manualWeb})).status,401);
 assert.equal((await mcpCall(projects[0].manualMcp,"list_projects")).status,401);
 assert.equal((await call("/api/v1/projects",{token:b.webToken})).status,200);
 assert.equal((await call("/setup/manage",{token:b.webToken})).status,404);
 if(process.env.CIBRIDGE_PUBLIC_BROWSER_ACCEPTANCE==="1"){
  binaryBrowserActive=true;
  await browserAcceptance(mf,{edition:"public",publicCase:{...projects[0],browserWeb:"1".repeat(64),browserMcp:"2".repeat(64),directWeb:projects[0].secret,directMcp:projects[1].secret,directWebProject:projects[0].project,directMcpProject:projects[1].project},binaryFixture:{filename:"public-fixture.bin",bytes:[...smallBytes],largeFilename:"public-large-fixture.apk",largeSize,largeHash:largeHash()}});
  binaryBrowserActive=false;
 }
 assert.deepEqual(unexpected,[]);
 console.log(JSON.stringify({workerd:true,sqlite_durable_objects:true,isolated_sessions:2,overlapping_registry_ids:true,scoped_runs:true,independent_mcp_bearer:true,registered_manual_keys:true,encrypted_storage:true,revocation:true,foreign_origin_denied:true,private_setup_denied:true,operator_probe_fixture:true,direct_web_and_mcp_without_registration:true,direct_scoped_runs:true,provider_fixture_calls:calls.length,external_network:false,live_verified:false}));
}finally{await mf.dispose();}
