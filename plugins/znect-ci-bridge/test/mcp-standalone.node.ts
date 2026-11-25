import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { buildServer } from "../editions/mcp/src/server";
const env={CIRCLECI_TOKEN:"test-circle-secret",MCP_ACCESS_TOKEN:"test-mcp-secret",ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:"forge",name:"Forge",repositories:[{fullName:"Znect-god/znect-forge"}],components:[],connections:[{id:"circle",provider:"circleci",projectSlug:"gh/Znect-god/znect-forge"}]}]})};
const handler=createMcpHandler(()=>buildServer(env));
async function rpc(method:string,params:Record<string,unknown>={}){
  const req=new Request("http://127.0.0.1:8788/mcp",{method:"POST",headers:{"content-type":"application/json",accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":method,...(typeof params.name==="string"?{"Mcp-Name":params.name}:{})},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params:{...params,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}})});
  const response=await handler.fetch(req);
  assert.equal(response.status,200);
  const body=await response.text();
  return JSON.parse(body.split(/\r?\n/).find(x=>x.startsWith("data:"))?.slice(5).trim()??body);
}
test("standalone MCP lists only the six read-only tools and configured projects",async()=>{
  const listed=await rpc("tools/list");
  assert.deepEqual(listed.result.tools.map((x:any)=>x.name).sort(),["diagnose_run","get_report","get_run","get_status","list_projects","list_runs"]);
  assert.ok(listed.result.tools.every((x:any)=>x.annotations?.readOnlyHint===true));
  const result=await rpc("tools/call",{name:"list_projects",arguments:{}});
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
  const headers={Authorization:"Bearer "+machineToken,"Content-Type":"application/json",Accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/list"};
  const body=JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list",params:{_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}});
  assert.equal((await fetch(url,{method:"POST",headers:{...headers,Authorization:"Bearer wrong"},body})).status,401);
  assert.equal((await fetch(url,{method:"POST",headers:{...headers,Origin:"https://untrusted.example"},body})).status,403);
  assert.equal((await fetch(url.replace("/mcp","/other"),{method:"GET",headers})).status,404);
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
  assert.equal(list.result.tools.length,6);
  child.stdin.end();
});
