import {it,expect} from "vitest";
import {UI_TRANSLATIONS} from "../src/ui-preferences";
import {hybridMcpLanding} from "../src/mcp-panel";
it("localizes MCP connection guidance independently of Standard",()=>{
 for(const [html,keys] of [[hybridMcpLanding(true),["AI connections","OAuth MCP endpoint:"]],[hybridMcpLanding(false),["External OAuth not configured."]]] as const){
  for(const key of keys){expect(html).toContain('data-ui-text="'+key+'"');expect(UI_TRANSLATIONS[key]).toBeTruthy();}
 }
});
