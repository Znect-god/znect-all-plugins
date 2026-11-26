import { describe,it,expect } from "vitest";
import { bridgeInfo,bridgeHealth,healthCors,peerOrigin } from "../src/bridge-info";
import { connectionPanel,connectionCsp } from "../src/connection-panel";
describe("one product / two independent modes",()=>{
 it("distinguishes health, request authentication, provider and client state",()=>{
   const a=bridgeHealth("standard","worker-rest"),b=bridgeInfo("mcp","oauth-https",true);
   expect(a.service).toBe(b.service);expect(a.product_version).toBe(b.product_version);
   expect(a.connection_modes).toEqual(["standard","mcp"]);
   expect(a).toMatchObject({active_mode:"standard",worker_required:true,mcp_enabled:false,client_authentication:"not_checked",provider_connectivity:"not_checked",ai_client_connection:"not_checked"});
   expect(b).toMatchObject({active_mode:"mcp",worker_required:false,mcp_enabled:true,client_authentication:"verified_for_this_request",provider_connectivity:"not_checked",ai_client_connection:"not_checked"});
   expect(bridgeInfo("mcp","stdio",true).client_authentication).toBe("local_process_trust");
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
    const {modeNavigation,hybridMcpLanding}=await import("../src/connection-panel");
    const html=modeNavigation("standard","/","/connect/mcp");
    expect(html).toContain('href="/" rel="noreferrer" aria-current="page"');
    expect(html).toContain('href="/connect/mcp"');
    expect(html).toMatch(/<svg[^>]*>[\s\S]*?<\/svg><span[^>]*>Without MCP<\/span>/);
    expect(html).toMatch(/<svg[^>]*>[\s\S]*?<\/svg><span[^>]*>MCP<\/span>/);
    expect(modeNavigation("standard","/")).toContain('aria-disabled="true"');
    expect(modeNavigation("standard","/","javascript:alert(1)")).not.toContain("javascript:alert");
    const mcp=hybridMcpLanding();
    expect(mcp).toContain('href="/connect/mcp" rel="noreferrer" aria-current="page"');
    expect(mcp).toContain("<code>/mcp</code>");
    expect(mcp).not.toContain('id="token"');
    expect(mcp).not.toContain("Authorization:");
  });
});
