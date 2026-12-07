import {describe,it,expect} from "vitest";
import {runInNewContext} from "node:vm";
import {publicLanding,publicDashboard,PUBLIC_TAB_SESSION_SCRIPT} from "../src/public-ui";
const name="znect-ci-bridge.public-tab.v1";
function storage(){const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};}
function session(){return {webToken:"a".repeat(64)+"."+"b".repeat(64),mcpToken:"a".repeat(64)+"."+"c".repeat(64),expiresAt:new Date(Date.now()+3600000).toISOString()};}
function setup(store){const context={window:{},sessionStorage:store};runInNewContext(PUBLIC_TAB_SESSION_SCRIPT,context);return context;}
function node(){const listeners={};return {value:"",textContent:"",clicks:0,addEventListener(k,f){(listeners[k]??=[]).push(f);},click(){this.clicks++;for(const f of listeners.click??[])f();}};}
describe("public tab navigation",()=>{
 it("retains only scoped capabilities across same-tab page transitions",()=>{
  const store=storage(),s=session(),first=setup(store).window.znectPublicTab;
  expect(first.save({...s,circleToken:"must-not-be-saved"})).toBe(true);
  expect(store.getItem(name)).not.toContain("circleToken");
  expect(setup(store).window.znectPublicTab.read()).toEqual(s);
  expect(setup(storage()).window.znectPublicTab.read()).toBeNull();
  first.clear();expect(first.read()).toBeNull();
 });
 it("rejects expired, malformed, mismatched and identical capabilities",()=>{
  const store=storage(),api=setup(store).window.znectPublicTab,s=session();
  expect(api.save({...s,expiresAt:new Date(Date.now()-1000).toISOString()})).toBe(false);
  expect(api.save({...s,mcpToken:"wrong"})).toBe(false);
  expect(api.save({...s,mcpToken:s.webToken})).toBe(false);
  expect(api.save({...s,mcpToken:"d".repeat(64)+"."+"c".repeat(64)})).toBe(false);
  store.setItem(name,JSON.stringify({...s,expiresAt:new Date(Date.now()-1000).toISOString()}));
  expect(api.read()).toBeNull();expect(store.getItem(name)).toBeNull();
 });
 it("falls back safely when the browser blocks storage",()=>{
  const denied=()=>{throw Error("blocked");};
  const api=setup({getItem:denied,setItem:denied,removeItem:denied}).window.znectPublicTab;
  expect(api.save(session())).toBe(false);expect(api.read()).toBeNull();
 });
 it("renders framed same-tab links and restores the matching key in both dashboards",()=>{
  const landing=publicLanding();
  expect(landing).toContain('class="public-mode-links"');
  expect(landing).toContain("border:2px solid #fb923c");
  expect(landing).not.toMatch(/href="\/connect\/(?:web|mcp)" target="_blank"/);
  for(const mode of ["web","mcp"]){
   const store=storage(),s=session(),context=setup(store);
   context.window.znectPublicTab.save(s);
   const html=publicDashboard(mode);
   expect(html).toContain(".mode-tab");
   expect(html).toContain("public-tab-status");
   const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes("function restore()")&&x.includes("znectPublicTab")&&x.includes("public-tab-status"));
   expect(script).toBeTruthy();
   const input=node(),connect=node(),disconnect=node(),status=node(),prefix=mode==="mcp"?"mcp-":"";
   const nodes={[prefix+"token"]:input,[prefix+"connect"]:connect,[prefix+"disconnect"]:disconnect,"public-tab-status":status};
   Object.assign(context,{location:{pathname:"/connect/"+mode},document:{getElementById:id=>nodes[id],documentElement:{lang:"ru"}},setInterval:()=>0});
   context.window.addEventListener=()=>{};
   runInNewContext(script,context);
   expect(input.value).toBe(mode==="web"?s.webToken:s.mcpToken);expect(connect.clicks).toBe(1);
   expect(status.textContent).toContain("Сессия");
   disconnect.click();expect(context.window.znectPublicTab.read()).toBeNull();
  }
 });
});
 it("offers voluntary support without payment scripts or credential data in all public modes",()=>{for(const html of [publicLanding(),publicDashboard("web"),publicDashboard("mcp")]){const footer=html.match(/<footer id="public-author-support"[\s\S]*?<\/footer>/)?.[0];expect(footer).toBeTruthy();expect(footer).toContain("Support the author");expect(footer).toContain("entirely voluntary");expect(footer).toContain('rel="noopener noreferrer"');expect(footer).toContain('referrerpolicy="no-referrer"');expect(footer).not.toMatch(/<script|<input|<form|Authorization|token=/i);}});
