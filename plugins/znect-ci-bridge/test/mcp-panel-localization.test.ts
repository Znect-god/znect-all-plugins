import {it,expect} from "vitest";
import {UI_TRANSLATIONS} from "../src/ui-preferences";
import {hybridMcpLanding} from "../src/mcp-panel";
it("localizes MCP connection guidance independently of Standard",()=>{
 for(const [html,keys] of [[hybridMcpLanding(true),["AI connections","OAuth MCP endpoint:"]],[hybridMcpLanding(false),["External OAuth not configured."]]] as const){
  for(const key of keys){expect(html).toContain('data-ui-text="'+key+'"');expect(UI_TRANSLATIONS[key]).toBeTruthy();}
 }
});

it("shows localized direct AI setup and unverified OAuth guidance",()=>{
 const html=hybridMcpLanding(false).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"");
 for(const key of ["Option B — let a compatible AI read CI data","ChatGPT custom MCP setup","ChatGPT may require a separate OAuth connection and an eligible account. A static token does not complete that setup. Direct ChatGPT access has not been verified yet. Until then, use the JSON report."]){
  expect(html).toContain('data-ui-text="'+key+'"');expect(UI_TRANSLATIONS[key]).toBeTruthy();
 }
 expect(html).toContain("https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt");
});

it("explains a missing provider cursor in the MCP console",()=>{
 expect(hybridMcpLanding(false)).toContain('data.workflows_error?.reason==="missing_cursor"');
 expect(UI_TRANSLATIONS["CircleCI returned a list without the information needed to check whether more workflows exist. The bridge cannot confirm the total. Open this run in CircleCI to compare; retry later if needed."]).toBeTruthy();
});
