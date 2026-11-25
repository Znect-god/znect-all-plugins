import { test } from "node:test";
import assert from "node:assert/strict";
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
