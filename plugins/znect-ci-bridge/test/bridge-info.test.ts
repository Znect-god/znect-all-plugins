import { describe,it,expect } from "vitest";
import { runInNewContext } from "node:vm";
import { MODE_HINT_SCRIPT } from "../src/connection-panel";
import { bridgeInfo,bridgeHealth,healthCors,peerOrigin } from "../src/bridge-info";
import { connectionPanel,connectionCsp } from "../src/connection-panel";
import { PRIVATE_SECURITY_STATUS_HELPER,PRIVATE_SECURITY_STATUS_PANEL,enablePrivateSecurityStatus } from "../src/ui-preferences";
describe("one product / two independent modes",()=>{
 it("distinguishes health, request authentication, provider and client state",()=>{
   const a=bridgeHealth("standard","worker-rest"),b=bridgeInfo("mcp","oauth-https",true);
   expect(a.service).toBe(b.service);expect(a.product_version).toBe(b.product_version);
   expect(a.connection_modes).toEqual(["standard","mcp"]);
   expect(a).toMatchObject({active_mode:"standard",worker_required:true,mcp_enabled:false,client_authentication:"not_checked",provider_connectivity:"not_checked",ai_client_connection:"not_checked"});
   expect(b).toMatchObject({active_mode:"mcp",worker_required:false,mcp_enabled:true,client_authentication:"verified_for_this_request",provider_connectivity:"not_checked",ai_client_connection:"not_checked"});
   expect(bridgeInfo("mcp","stdio",true).client_authentication).toBe("local_process_trust");
   expect(bridgeInfo("mcp","bearer-https",true)).toMatchObject({transport:"bearer-https",client_authentication:"verified_for_this_request",provider_connectivity:"not_checked",ai_client_connection:"not_checked"});
   expect(a).not.toHaveProperty("diagnostic_protocol");
   expect(b).toMatchObject({diagnostic_protocol:{analysis:["rules-v1"],report_formats:["compact-v1"],checkpoint:"client_comparison_hint_v1",log_view_versions:[1,2],provider_connectivity_implied:false}});
 });
 it("only permits explicitly configured clean HTTPS origins for public health",()=>{
   for(const bad of ["http://bridge.example","https://user:pass@bridge.example","https://bridge.example/mcp","https://bridge.example/?token=x","javascript:alert(1)","https://evil.example;script-src","https://bad_name.example"])expect(peerOrigin(bad)).toBeUndefined();
   expect(healthCors("https://mcp.example","https://mcp.example/")).toEqual({"Access-Control-Allow-Origin":"https://mcp.example","Vary":"Origin"});
   expect(healthCors("https://other.example","https://mcp.example")).toEqual({});
   expect(connectionCsp("https://mcp.example")).toContain("connect-src 'self' https://mcp.example");
   expect(connectionPanel("standard","worker-rest","https://mcp.example")).toContain('href="https://mcp.example/"');
   expect(connectionPanel("standard","worker-rest","javascript:alert(1)")).not.toContain("javascript:alert");
   expect(connectionPanel("mcp","oauth-https")).toContain('credentials:"omit"');
 });
});

describe("compact mode navigation",()=>{
  it("renders two real navigation links with icons to the left of the labels",async()=>{
    const {modeNavigation}=await import("../src/connection-panel");
    const html=modeNavigation("standard","/","/connect/mcp");
    expect(html).toContain('href="/" rel="noreferrer" aria-current="page"');
    expect(html).toContain('href="/connect/mcp"');
    expect(html).toMatch(/<a[^>]*aria-describedby="mode-tip-standard"[^>]*>[\s\S]*?<span id="mode-tip-standard"[^>]*>REST API · GitHub · Web<\/span><\/a>/);
    expect(html).toMatch(/<a[^>]*aria-describedby="mode-tip-mcp"[^>]*>[\s\S]*?<span id="mode-tip-mcp"[^>]*>MCP Server · MCP Clients<\/span><\/a>/);
    expect(html).toMatch(/<svg[^>]*>[\s\S]*?<\/svg><span[^>]*>Without MCP<\/span>/);
    expect(html).toMatch(/<svg[^>]*>[\s\S]*?<\/svg><span[^>]*>MCP<\/span>/);
    expect(modeNavigation("standard","/")).toContain('aria-disabled="true"');
    expect(modeNavigation("standard","/","javascript:alert(1)")).not.toContain("javascript:alert");

  });
});

describe("long press on mode navigation",()=>{
  it("shows descriptions inside the held tab, restores after five seconds and suppresses navigation",()=>{
    type Handler=(e:any)=>void;
    class Node {
      hidden=true;
      dataset:Record<string,string>={};
      handlers:Record<string,Handler[]>={};
      constructor(readonly id:string){}
      addEventListener(name:string,fn:Handler){(this.handlers[name]??=[]).push(fn);}
      getAttribute(name:string){return name==="aria-describedby"?"tip-"+this.id:null;}
      fire(name:string,data:Record<string,unknown>={}){
        const e={type:name,pointerId:1,button:0,isPrimary:true,pointerType:"touch",clientX:5,clientY:5,detail:1,prevented:false,...data,preventDefault(){this.prevented=true;}};
        for(const handler of this.handlers[name]??[])handler(e);
        return e;
      }
    }
    const a=new Node("standard"),b=new Node("mcp"),ta=new Node("tip-standard"),tb=new Node("tip-mcp");
    const document=new Node("document");
    const nav={querySelectorAll:()=>[a,b],contains:(target:unknown)=>target===a||target===b};
    Object.assign(document,{getElementById:(id:string)=>({"mode-navigation":nav,"tip-standard":ta,"tip-mcp":tb})[id as "mode-navigation"|"tip-standard"|"tip-mcp"]});
    let now=0,next=0;
    const timers=new Map<number,{at:number;fn:()=>void}>();
    const advance=(ms:number)=>{now+=ms;for(const [id,timer] of timers){if(timer.at<=now){timers.delete(id);timer.fn();}}};
    runInNewContext(MODE_HINT_SCRIPT,{document,setTimeout:(fn:()=>void,ms:number)=>{timers.set(++next,{at:now+ms,fn});return next;},clearTimeout:(id:number)=>timers.delete(id)});
    a.fire("pointerdown");advance(549);expect(ta.hidden).toBe(true);
    advance(1);expect(ta.hidden).toBe(false);expect(a.dataset.hintOpen).toBe("true");
    expect(a.fire("contextmenu").prevented).toBe(true);
    a.fire("pointerup");expect(ta.hidden).toBe(false);
    expect(a.fire("click",{detail:0}).prevented).toBe(true);expect(ta.hidden).toBe(false);
    advance(4999);expect(ta.hidden).toBe(false);advance(1);expect(ta.hidden).toBe(true);expect(a.dataset.hintOpen).toBeUndefined();
    expect(a.fire("click").prevented).toBe(false);
    b.fire("pointerdown");advance(100);b.fire("pointerup");expect(b.fire("click").prevented).toBe(false);expect(ta.hidden).toBe(true);
    b.fire("pointerdown");b.fire("pointermove",{clientY:30});advance(600);expect(tb.hidden).toBe(true);
    b.fire("pointerdown");b.fire("pointercancel");advance(600);expect(tb.hidden).toBe(true);
    b.fire("pointerdown");advance(550);expect(tb.hidden).toBe(false);
    document.fire("pointerdown",{target:{}});expect(tb.hidden).toBe(true);
    b.fire("pointerdown");advance(550);expect(tb.hidden).toBe(false);
    document.fire("pointerup");expect(tb.hidden).toBe(false);
    expect(b.fire("click").prevented).toBe(true);advance(5000);expect(tb.hidden).toBe(true);expect(b.dataset.hintOpen).toBeUndefined();
    b.fire("pointerdown");advance(550);b.fire("pointercancel");expect(tb.hidden).toBe(true);
    b.fire("keydown",{key:"F1"});expect(tb.hidden).toBe(false);
    b.fire("keyup",{key:"F1"});expect(tb.hidden).toBe(false);advance(5000);expect(tb.hidden).toBe(true);
    b.fire("keydown",{key:"?"});expect(tb.hidden).toBe(false);
    document.fire("keydown",{key:"Escape"});expect(tb.hidden).toBe(true);
    expect(timers.size).toBe(0);
  });
});

// A single product version must be reflected in the common runtime metadata.
it("advertises the selected 2.0.0 product version",()=>{expect(bridgeInfo("standard","worker-rest").product_version).toBe("2.0.0");expect(bridgeInfo("mcp","stdio").product_version).toBe("2.0.0");});

describe("E6 private status UI boundary",()=>{
 it("is opt-in only for private templates, never changes public pages or sends a request automatically",()=>{
  expect(PRIVATE_SECURITY_STATUS_PANEL).toContain('data-enabled="false" hidden');
  expect(enablePrivateSecurityStatus(PRIVATE_SECURITY_STATUS_PANEL)).toContain('data-enabled="true"');
  const inactive=runInNewContext(PRIVATE_SECURITY_STATUS_HELPER+';mountPrivateSecurityStatus("standard",()=>{throw Error("unexpected");},()=>{throw Error("unexpected");})',{document:{getElementById:()=>({dataset:{enabled:"false"}})}});
  expect(()=>inactive.reset()).not.toThrow();
 });
 it("shows only verified request authorization, suppresses stale credential and does not infer provider/client access",async()=>{
  const nodes=new Map<string,any>(),get=(id:string)=>{if(!nodes.has(id))nodes.set(id,{dataset:{enabled:"true"},hidden:true,disabled:false,textContent:"",addEventListener(_type:string,handler:()=>void){this.click=handler;}});return nodes.get(id);};
  const context={key:"fixture",session:false,generation:1};let calls=0,finish!:(value:unknown)=>void;
  const read=()=>{calls++;return new Promise(resolve=>{finish=resolve;});};
  const control=runInNewContext(PRIVATE_SECURITY_STATUS_HELPER+';mountPrivateSecurityStatus("standard",context,read)',{document:{getElementById:get},window:{},context:()=>({...context}),read,AbortController,setTimeout,clearTimeout});
  expect(calls).toBe(0);
  const first=get("private-security-check").click();context.key="different";finish(bridgeInfo("standard","worker-rest",true));await first;
  expect(get("private-security-result").hidden).toBe(true);
  control.reset();const second=get("private-security-check").click();finish(bridgeInfo("standard","worker-rest",true));await second;
  expect(get("private-security-message").textContent).toBe("Bridge authorization verified for this request.");
  expect(get("private-security-result").textContent).toBe("Provider and external AI client not checked.");
  const third=get("private-security-check").click();finish({...bridgeInfo("standard","worker-rest",true),ai_client_connection:"verified"});await third;
  expect(get("private-security-result").hidden).toBe(true);expect(get("private-security-message").textContent).toBe("Bridge authorization not verified.");
 });
});
