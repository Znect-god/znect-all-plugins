import {describe,it,expect} from "vitest";
import {runInNewContext} from "node:vm";
import {publicDashboard,publicLanding} from "../src/public-ui";
class Node {
 constructor(tag="div"){this.tag=tag;this.value="";this.children=[];this.handlers={};this.hidden=false;this.disabled=false;this.textContent="";this.className="";this.dataset={mode:"mcp"};}
 addEventListener(type,fn){(this.handlers[type]??=[]).push(fn);}
 replaceChildren(...items){this.children=items;if(this.tag==="select")this.value=items[0]?.value??"";}
 appendChild(node){this.children.push(node);if(this.tag==="select"&&this.children.length===1)this.value=node.value;return node;}
 click(){if(!this.disabled)for(const f of this.handlers.click??[])f();}
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
describe("public manual MCP connection",()=>{
 it("copies separately named keys",()=>{
  const html=publicLanding();
  expect(html).toContain("Copy Web key");expect(html).toContain("Copy MCP key");
 });
 it("accepts independent MCP key, preserves masked input for retry and never substitutes Web access",async()=>{
  const html=publicDashboard("mcp"),script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes("function connect(resume)"));
  expect(script).toBeTruthy();
  const nodes={},get=id=>nodes[id]??=new Node(["mcp-project","mcp-connection","mcp-job-step","mcp-job-artifact"].includes(id)?"select":"div");
  const calls=[],key="a".repeat(64)+"."+"b".repeat(64);
  let rejected=false;
  const fetcher=async(path,init)=>{const body=JSON.parse(init.body);calls.push({path,init,body});if(rejected)return new Response(null,{status:401});const data=body.params.name==="list_projects"?{projects:[{id:"project-1",name:"Example",connections:[{id:"circleci",provider:"circleci"}]}]}:{runs:[]};return Response.json({jsonrpc:"2.0",id:body.id,result:{content:[{type:"text",text:JSON.stringify(data)}]}});};
  runInNewContext(script,{document:{getElementById:get,createElement:tag=>new Node(tag)},window:{addEventListener(){}},location:{origin:"https://bridge.example",protocol:"https:"},navigator:{},fetch:fetcher,AbortController,TextEncoder,TextDecoder,setTimeout,clearTimeout});
  get("mcp-token").value="incomplete";get("mcp-connect").click();await settle();
  expect(calls).toHaveLength(0);expect(get("mcp-message").textContent).toContain("129 characters");
  get("mcp-token").value=key;get("mcp-connect").click();await settle();
  expect(calls.map(x=>x.body.params.name)).toEqual(["list_projects","list_recent_runs"]);
  expect(calls.every(x=>x.path==="/browser/mcp"&&new Headers(x.init.headers).get("authorization")==="Bearer "+key&&x.init.credentials==="same-origin")).toBe(true);
  expect(get("mcp-message").textContent).toContain("MCP access verified.");
  expect(get("mcp-token").value).toBe(key);
  get("mcp-connect").click();await settle();expect(calls).toHaveLength(4);
  rejected=true;get("mcp-connect").click();await settle();expect(get("mcp-message").textContent).toContain("invalid or expired");expect(get("mcp-token").value).toBe(key);
  get("mcp-disconnect").click();expect(get("mcp-token").value).toBe("");
  rejected=false;const old="d".repeat(64);get("mcp-token").value=old;get("mcp-connect").click();await settle();expect(calls.slice(-2).every(x=>new Headers(x.init.headers).get("authorization")==="Bearer "+old)).toBe(true);expect(get("mcp-message").textContent).toContain("MCP access verified.");
  const provider="e".repeat(40);get("mcp-token").value=provider;get("mcp-connect").click();await settle();expect(calls.slice(-2).every(x=>new Headers(x.init.headers).get("authorization")==="Bearer circleci-mcp:"+provider)).toBe(true);
  get("mcp-token").value="circleci-mcp:"+provider;get("mcp-connect").click();await settle();expect(calls.slice(-2).every(x=>new Headers(x.init.headers).get("authorization")==="Bearer circleci-mcp:"+provider)).toBe(true);
  get("public-provider-token").checked=true;get("mcp-token").value=old;get("mcp-connect").click();await settle();expect(calls.slice(-2).every(x=>new Headers(x.init.headers).get("authorization")==="Bearer circleci-mcp:"+old)).toBe(true);
 });
});