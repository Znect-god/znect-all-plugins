import {describe,it,expect} from "vitest";
import {runInNewContext} from "node:vm";
import {publicLanding} from "../src/public-ui";
const key=(a,b)=>a.repeat(64)+"."+b.repeat(64);
function fixture({fail=false}={}){
 const data={webToken:key("a","b"),mcpToken:key("a","c"),expiresAt:new Date(Date.now()+3600000).toISOString()};
 const nodes={},writes=[],listeners={};
 function node(){return {value:"",children:[],dataset:{},hidden:false,disabled:false,textContent:"",append(...items){this.children.push(...items);},addEventListener(){},querySelector(){return null;},focus(){},select(){},setSelectionRange(start,end){this.range=[start,end];}};}
 const get=id=>nodes[id]??=node();
 const html=publicLanding(),script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes("function renderSession(data)"));
 expect(script).toBeTruthy();
 // This VM fixture isolates clipboard/session behavior; the real DOM project-row helpers are exercised by Chromium acceptance.
 const window={bridgeTranslate:k=>k,bridgeSetUiText:(n,k)=>n.textContent=k,bridgeRefreshProjectRows(){},znectPublicTab:{read:()=>data,clear(){}},addEventListener:(event,fn)=>listeners[event]=fn};
 runInNewContext(script,{window,document:{getElementById:get,createElement:node},navigator:{clipboard:{writeText:async value=>{if(fail)throw Error("denied");writes.push(value);}}},setInterval:()=>0});
 return {get,data,writes,listeners};
}
describe("public clipboard integrity",()=>{
 it("copies both complete keys despite mutated form fields and reports only length",async()=>{
  const {get,data,writes}=fixture();
  get("public-web").value=data.webToken.split(".")[0];get("public-mcp").value=data.mcpToken.split(".")[1];
  await get("copy-web").onclick();await get("copy-mcp").onclick();
  expect(writes).toEqual([data.webToken,data.mcpToken]);expect(writes.every(x=>x.length===129)).toBe(true);
  expect(get("public-status").textContent).toBe("MCP key copied (129 characters).");
 });
 it("selects the entire complete key if clipboard access is denied",async()=>{
  const {get,data,writes}=fixture({fail:true});
  get("public-mcp").value="c".repeat(64);await get("copy-mcp").onclick();
  expect(writes).toEqual([]);expect(get("public-mcp").value).toBe(data.mcpToken);
  expect(get("public-mcp").range).toEqual([0,129]);
  expect(get("public-status").textContent).toContain("entire selected key");
 });
 it("clears issued data on pagehide and restores full values on back navigation",async()=>{
  const {get,data,writes,listeners}=fixture();
  listeners.pagehide();expect(get("public-mcp").value).toBe("");
  listeners.pageshow({persisted:true});await get("copy-mcp").onclick();
  expect(writes).toEqual([data.mcpToken]);
 });
});