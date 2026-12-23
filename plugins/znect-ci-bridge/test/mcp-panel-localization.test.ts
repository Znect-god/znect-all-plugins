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
 for(const key of ["Optional — let a compatible AI read CI data","ChatGPT custom MCP setup","ChatGPT may require a separate OAuth connection and an eligible account. A static token does not complete that setup. Direct external ChatGPT access is not verified by this page."]){
  expect(html).toContain('data-ui-text="'+key+'"');expect(UI_TRANSLATIONS[key]).toBeTruthy();
 }
 expect(html).toContain("https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt");
});

it("explains a missing provider cursor in the MCP console",()=>{
 expect(hybridMcpLanding(false)).toContain('data.workflows_error?.reason==="missing_cursor"');
 expect(UI_TRANSLATIONS["CircleCI returned a list without the information needed to check whether more workflows exist. The bridge cannot confirm the total. Open this run in CircleCI to compare; retry later if needed."]).toBeTruthy();
});

it("localizes observed-versus-displayed log step picker coverage",()=>{
 expect(UI_TRANSLATIONS["Displayed log steps / observed"]).toBe("Показано шагов журнала / наблюдалось");
 expect(UI_TRANSLATIONS["Other observed steps not shown"]).toBe("Другие наблюдаемые шаги не показаны");
});
