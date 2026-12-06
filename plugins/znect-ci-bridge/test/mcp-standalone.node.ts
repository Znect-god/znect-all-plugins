import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { buildServer } from "../editions/mcp/src/server";
const env={CIRCLECI_TOKEN:"test-circle-secret",MCP_ACCESS_TOKEN:"test-mcp-secret",ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:"forge",name:"Forge",repositories:[{fullName:"Znect-god/znect-forge"}],components:[],connections:[{id:"circle",provider:"circleci",projectSlug:"gh/Znect-god/znect-forge"}]}]})};
const handler=createMcpHandler(()=>buildServer(env));
async function rpc(method:string,params:Record<string,unknown>={},activeHandler=handler){
  const req=new Request("http://127.0.0.1:8788/mcp",{method:"POST",headers:{"content-type":"application/json",accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":method,...(typeof params.name==="string"?{"Mcp-Name":params.name}:{})},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params:{...params,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}})});
  const response=await activeHandler.fetch(req);
  assert.equal(response.status,200);
  const body=await response.text();
  return JSON.parse(body.split(/\r?\n/).find(x=>x.startsWith("data:"))?.slice(5).trim()??body);
}
test("standalone MCP lists only the fourteen read-only tools and configured projects",async()=>{
  const listed=await rpc("tools/list");
  assert.deepEqual(listed.result.tools.map((x:any)=>x.name).sort(),["compare_runs","diagnose_run","get_bridge_info","get_job_artifact","get_job_details","get_job_logs","get_job_test_results","get_report","get_run","get_run_history","get_status","list_job_artifacts","list_projects","list_runs"]);
  assert.ok(listed.result.tools.every((x:any)=>x.annotations?.readOnlyHint===true));
  const info=await rpc("tools/call",{name:"get_bridge_info",arguments:{}});
  assert.equal(info.result.structuredContent.active_mode,"mcp");assert.equal(info.result.structuredContent.provider_connectivity,"not_checked");assert.equal(info.result.structuredContent.client_authentication,"local_process_trust");
  const result=await rpc("tools/call",{name:"list_projects",arguments:{}});
  assert.deepEqual(result.result.structuredContent,JSON.parse(result.result.content[0].text));
  const output=JSON.stringify(result);
  assert.match(output,/forge/);
  assert.doesNotMatch(output,/test-circle-secret|test-mcp-secret/);
});
test("unregistered project cannot cause an outbound request",async()=>{
  const original=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async()=>{calls++;throw new Error("unexpected outbound request");};
  try{
    const result=await rpc("tools/call",{name:"list_runs",arguments:{project_id:"unknown"}});
    assert.equal(result.result.isError,true);
    assert.equal(calls,0);
  }finally{globalThis.fetch=original;}
});

test("MCP forwards granular job logs through the common read-only API with redaction",async()=>{
  const original=globalThis.fetch;
  const pid="123e4567-e89b-42d3-a456-426614174000";
  const jid="123e4567-e89b-42d3-a456-426614174003";
  const wid="123e4567-e89b-42d3-a456-426614174002";
  const requests:string[]=[];
  globalThis.fetch=async(input,init)=>{
    const url=new URL(String(input));
    assert.equal(init?.method,"GET");
    requests.push(url.pathname);
    if(url.pathname==="/api/v3/projects")return Response.json({data:[{id:pid,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
    if(url.pathname==="/api/v3/jobs/"+jid)return Response.json({data:{id:jid,references:{project:{id:pid},workflow:{id:wid}},attributes:{name:"unit-tests",outcome:"failed"}}});
    if(url.pathname==="/api/v3/jobs/"+jid+"/stderr"){
      assert.equal(url.searchParams.get("filter[execution]"),"1");
      assert.equal(url.searchParams.get("filter[step_num]"),"2");
      return new Response("failure test-circle-secret");
    }
    throw new Error("unexpected fetch");
  };
  try{
    const result=await rpc("tools/call",{name:"get_job_logs",arguments:{project_id:"forge",job_id:jid,step_num:2,execution:1,stream:"stderr"}});
    assert.equal(result.result.isError??false,false);
    const data=JSON.parse(result.result.content[0].text);
    assert.deepEqual(result.result.structuredContent,data);
    assert.equal(data.output,"failure [REDACTED]");
    assert.equal(data.data_trust,"untrusted_ci_output");
    assert.equal(requests.length,3);
    const streamed=await rpc("tools/call",{name:"get_job_logs",arguments:{project_id:"forge",job_id:jid,step_num:2,execution:1,stream:"stderr",view:"range",log_version:2,max_chars:256}});
    assert.equal(streamed.result.isError??false,false);
    const v2=JSON.parse(streamed.result.content[0].text);
    assert.deepEqual(streamed.result.structuredContent,v2);
    assert.equal(v2.log_view_version,2);
    assert.equal(v2.source_byte_cap,25*1024*1024);
    assert.equal(v2.output,data.output);
    assert.equal(requests.length,6);
    const refused=await rpc("tools/call",{name:"get_job_artifact",arguments:{project_id:"forge",job_id:jid,artifact_path:"app-debug.apk"}});
    assert.equal(refused.result.isError,true);
    assert.equal(requests.length,6);
  }finally{globalThis.fetch=original;}
});
const machineToken="local-machine-test-token-0123456789abcdef";
const childEnv={...process.env,...env,MCP_ACCESS_TOKEN:machineToken,PORT:"0"};
async function withDeadline<T>(promise:Promise<T>, ms=7000):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([promise,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error("Transport test deadline exceeded")),ms);})]);}
  finally{if(timer)clearTimeout(timer);}
}
test("actual Node HTTP process binds loopback, authenticates and serves tools", {timeout:15000},async t=>{
  const child=spawn(process.execPath,["--import","tsx","editions/mcp/src/http.ts"],{env:childEnv,stdio:["ignore","pipe","pipe"]});
  t.after(()=>{child.kill();});
  const stderr=createInterface({input:child.stderr});
  const url=await withDeadline((async()=>{
    for await(const line of stderr){
      const match=/http:\/\/127\.0\.0\.1:\d+\/mcp/.exec(line);
      if(match)return match[0];
    }
    throw new Error("HTTP process ended without readiness");
  })());
  const health=await fetch(url.replace("/mcp","/health"));assert.equal(health.status,200);assert.equal((await health.json()).transport,"loopback-http");
  const landing=await fetch(url.replace("/mcp","/"));assert.equal(landing.status,200);assert.match(await landing.text(),/Connection modes/);
  const headers={Authorization:"Bearer "+machineToken,"Content-Type":"application/json",Accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/list"};
  const body=JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list",params:{_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}});
  assert.equal((await fetch(url,{method:"POST",headers:{...headers,Authorization:"Bearer wrong"},body})).status,401);
  assert.equal((await fetch(url,{method:"POST",headers:{...headers,Origin:"https://untrusted.example"},body})).status,403);
  assert.equal((await fetch(url.replace("/mcp","/other"),{method:"GET",headers})).status,404);
  assert.equal((await fetch(url,{method:"POST",headers:{...headers,"Content-Type":"text/plain"},body})).status,415);
  assert.equal((await fetch(url,{method:"POST",headers,body:"x".repeat(65537)})).status,413);
  assert.equal((await fetch(url,{method:"PUT",headers,body})).status,405);
  const response=await fetch(url,{method:"POST",headers,body});
  assert.equal(response.status,200);
  const raw=await response.text();
  assert.match(raw,/list_projects/);
  assert.doesNotMatch(raw,/test-circle-secret|local-machine-test-token/);
});
test("actual Node stdio process initializes and lists tools without HTTP", {timeout:15000},async t=>{
  const child=spawn(process.execPath,["--import","tsx","editions/mcp/src/stdio.ts"],{env:childEnv,stdio:["pipe","pipe","pipe"]});
  t.after(()=>{child.kill();});
  const stdout=createInterface({input:child.stdout});
  const iterator=stdout[Symbol.asyncIterator]();
  const send=(data:unknown)=>child.stdin.write(JSON.stringify(data)+"\n");
  async function response(id:number){
    return withDeadline((async()=>{
      for(;;){const next=await iterator.next();if(next.done)throw new Error("stdio process closed before response");const msg=JSON.parse(next.value);if(msg.id===id)return msg;}
    })());
  }
  send({jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:"2025-11-25",capabilities:{},clientInfo:{name:"znect-ci-test",version:"0.1.0"}}});
  const initial=await response(1);
  assert.equal(initial.result.serverInfo.name,"znect-ci-bridge-mcp");
  send({jsonrpc:"2.0",method:"notifications/initialized"});
  send({jsonrpc:"2.0",id:2,method:"tools/list",params:{}});
  const list=await response(2);
  assert.equal(list.result.tools.length,14);
  child.stdin.end();
});

test("independent MCP compact and delta preserve identical structured/text output and fresh authorization",async()=>{
 const original=globalThis.fetch,pid="123e4567-e89b-42d3-a456-426614174000",rid="123e4567-e89b-42d3-a456-426614174001";
 let calls=0;
 globalThis.fetch=async(input,init)=>{
  calls++;assert.equal(init?.method,"GET");const u=new URL(String(input));
  if(u.pathname==="/api/v3/projects")return Response.json({data:[{id:pid,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
  if(u.pathname==="/api/v3/runs")return Response.json({data:[{id:rid,references:{project:{id:pid}}}],page:{next:null}});
  if(u.pathname==="/api/v3/runs/"+rid)return Response.json({data:{id:rid,references:{project:{id:pid}},attributes:{current_outcome:"success",phase:"ended"}}});
  if(u.pathname==="/api/v3/workflows")return Response.json({data:[],page:{next:null}});
  throw Error("unexpected provider path");
 };
 try{
  const args={project_id:"forge",connection_id:"circle",run_id:rid,analysis:"rules-v1",report_format:"compact-v1"};
  const first=await rpc("tools/call",{name:"diagnose_run",arguments:args});
  assert.equal(first.result.isError??false,false);
  const a=JSON.parse(first.result.content[0].text);assert.deepEqual(first.result.structuredContent,a);
  assert.equal(a.delivery,"full");assert.ok(a.intelligent_diagnostics);assert.ok(a.checkpoint);
  const perRead=calls;assert.ok(perRead>0);
  const next=await rpc("tools/call",{name:"diagnose_run",arguments:{...args,checkpoint:a.checkpoint}});
  assert.equal(next.result.isError??false,false);
  const b=JSON.parse(next.result.content[0].text);assert.deepEqual(next.result.structuredContent,b);
  assert.equal(b.delivery,"delta");assert.deepEqual(b.unchanged_sections,["diagnostics_summary","intelligent_diagnostics"]);
  assert.equal(b.checkpoint,a.checkpoint);assert.equal(calls,2*perRead);
  const bad=await rpc("tools/call",{name:"diagnose_run",arguments:{...args,mode:"observed",checkpoint:a.checkpoint}});
  assert.equal(bad.result.isError,true);assert.equal(calls,2*perRead);
 }finally{globalThis.fetch=original;}
});


test("standalone MCP returns a binary descriptor without HTTP download authority or bytes",async()=>{
 const original=globalThis.fetch,pid="123e4567-e89b-42d3-a456-426614174000",jid="123e4567-e89b-42d3-a456-426614174003",wid="123e4567-e89b-42d3-a456-426614174002";
 let requests=0;
 globalThis.fetch=async input=>{
  requests++;const u=new URL(String(input));
  if(u.pathname==="/api/v3/projects")return Response.json({data:[{id:pid,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
  if(u.pathname==="/api/v3/jobs/"+jid)return Response.json({data:{id:jid,references:{project:{id:pid},workflow:{id:wid}},attributes:{name:"build",outcome:"success"}}});
  if(u.pathname==="/api/v3/jobs/"+jid+"/artifacts")return Response.json({data:[{attributes:{path:"build/app.apk",execution:0,size:104857600,url:"https://fixture.s3.amazonaws.com/private?signature=secret"}}]});
  throw Error("unexpected byte retrieval");
 };
 try{
  const args={project_id:"forge",connection_id:"circle",job_id:jid,download_info:"descriptor-v1"};
  const result=await rpc("tools/call",{name:"list_job_artifacts",arguments:args});
  assert.equal(result.result.isError??false,false);
  const data=result.result.structuredContent;
  assert.deepEqual(data,JSON.parse(result.result.content[0].text));
  assert.equal(data.artifact_transfer.availability,"not_checked");assert.equal(data.artifact_transfer.requires_separately_verified_web_access,true);
  assert.deepEqual(data.artifact_transfer.candidates,[{artifact_path:"build/app.apk",execution:0,size_bytes:104857600}]);
  assert.doesNotMatch(JSON.stringify(result),/signature=secret|test-circle-secret|test-mcp-secret/);
  assert.equal(requests,3);
  const {connection_id,...missing}=args;
  const rejected=await rpc("tools/call",{name:"list_job_artifacts",arguments:missing});
  assert.equal(rejected.result.isError,true);assert.equal(requests,3);
 }finally{globalThis.fetch=original;}
});

test("GitHub-only independent MCP exposes only read tools, never CircleCI or binary",async()=>{
 const token="github_pat_fixture_read_only",ghEnv={CIRCLECI_TOKEN:"",MCP_ACCESS_TOKEN:"mcp-fixture-0123456789abcdef01234567",ZNECT_GITHUB_ACTIONS_ENABLED:"true",ZNECT_GITHUB_ACTIONS_CREDENTIALS:JSON.stringify({version:1,connections:[{projectId:"forge",connectionId:"github-ci",token}]}),ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:"forge",name:"Forge",repositories:[{fullName:"Example/Forge"}],connections:[{id:"github-ci",provider:"github-actions",repository:"Example/Forge",repositoryId:123}]}]})};
 const ghHandler=createMcpHandler(()=>buildServer(ghEnv));
 const listed=await rpc("tools/list",{},ghHandler);
 assert.deepEqual(listed.result.tools.map((x:any)=>x.name).sort(),["get_bridge_info","github_actions_compare_runs","github_actions_diagnose_run","github_actions_get_job_logs","github_actions_get_run","github_actions_list_artifacts","github_actions_list_jobs","github_actions_list_runs","github_actions_read_text_artifact","github_actions_test_summary","list_projects"]);
 assert.ok(listed.result.tools.every((x:any)=>x.annotations?.readOnlyHint===true));
 const saved=globalThis.fetch;let calls=0;
 globalThis.fetch=async(input,init)=>{
  calls++;const url=new URL(String(input));assert.equal(url.origin,"https://api.github.com");assert.equal(init?.method,"GET");assert.equal(new Headers(init?.headers).get("authorization"),"Bearer "+token);
  return Response.json(url.pathname.endsWith("/actions/runs")?{total_count:0,workflow_runs:[]}:{id:123,full_name:"Example/Forge"});
 };
 try{
  const rejected=await rpc("tools/call",{name:"github_actions_list_runs",arguments:{project_id:"foreign",connection_id:"github-ci"}},ghHandler);
  assert.equal(rejected.result.isError,true);assert.equal(calls,0);
  const result=await rpc("tools/call",{name:"github_actions_list_runs",arguments:{project_id:"forge",connection_id:"github-ci",limit:1}},ghHandler);
  assert.equal(result.result.isError??false,false);assert.equal(calls,2);
  assert.deepEqual(result.result.structuredContent,JSON.parse(result.result.content[0].text));
  assert.equal(result.result.structuredContent.provider,"github-actions");assert.ok(!JSON.stringify(result).includes(token));
 }finally{globalThis.fetch=saved;}
});

test("independent MCP catalog v2 pages high-cardinality metadata, requires scoped snapshot and detects drift",async()=>{
 const original=globalThis.fetch,pid="123e4567-e89b-42d3-a456-426614174000",jid="123e4567-e89b-42d3-a456-426614174003",wid="123e4567-e89b-42d3-a456-426614174002";
 let requests=0,count=121;
 globalThis.fetch=async input=>{
  requests++;const u=new URL(String(input));assert.equal(u.origin,"https://circleci.com");
  if(u.pathname==="/api/v3/projects")return Response.json({data:[{id:pid,attributes:{slug:"gh/Znect-god/znect-forge"}}]});
  if(u.pathname==="/api/v3/jobs/"+jid)return Response.json({data:{id:jid,references:{project:{id:pid},workflow:{id:wid}},attributes:{name:"build",outcome:"success"}}});
  if(u.pathname==="/api/v3/jobs/"+jid+"/artifacts")return Response.json({data:Array.from({length:count},(_,i)=>({id:"row-"+i,attributes:{path:"build/"+String(i).padStart(4,"0")+".zip",execution:0,url:"https://fixture.s3.amazonaws.com/private?signature=secret"}})),page:{next:null}});
  throw Error("unexpected provider fetch");
 };
 try{
  const args={project_id:"forge",connection_id:"circle",job_id:jid,download_info:"descriptor-v1",catalog_version:2,catalog_limit:40};
  const get=async(extra:Record<string,unknown>={})=>(await rpc("tools/call",{name:"list_job_artifacts",arguments:{...args,...extra}})).result;
  const bad=await get({catalog_offset:40});assert.equal(bad.isError,true);assert.equal(requests,0);
  const a=await get();assert.equal(a.isError??false,false);const first=a.structuredContent;
  assert.deepEqual(first,JSON.parse(a.content[0].text));assert.equal(first.artifacts.length,40);assert.equal(first.artifact_catalog.observed_total,121);assert.equal(first.artifact_catalog.next_offset,40);
  assert.equal(first.artifact_transfer.raw_binary_in_mcp,false);assert.doesNotMatch(JSON.stringify(a),/signature=secret/);
  const b=await get({catalog_offset:40,catalog_snapshot:first.artifact_catalog.snapshot});assert.equal(b.isError??false,false);assert.equal(b.structuredContent.artifact_catalog.offset,40);
  assert.notEqual(b.structuredContent.artifacts[0].path,first.artifacts[0].path);
  count=122;const c=await get({catalog_offset:40,catalog_snapshot:first.artifact_catalog.snapshot});assert.equal(c.isError,true);assert.equal(c.structuredContent.error,"artifact_catalog_snapshot_changed");
 }finally{globalThis.fetch=original;}
});
