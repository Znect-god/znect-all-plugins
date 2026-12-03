import {describe,expect,it} from "vitest";
import {runInNewContext} from "node:vm";
import {AI_TUTOR_PANEL,AI_TUTOR_PROMPTS,AI_TUTOR_SCRIPT} from "../src/ai-tutor";
import {publicLanding,publicDashboard} from "../src/public-ui";
import {UI_TRANSLATIONS} from "../src/ui-preferences";
function fixture(lang="ru",fail=false){
 const ids=["ai-tutor-copy","ai-tutor-show","ai-tutor-text","ai-tutor-status","ui-language"];
 const nodes=Object.fromEntries(ids.map(id=>[id,{hidden:true,value:"",textContent:"",handlers:{} as Record<string,()=>unknown>,addEventListener(event:string,fn:()=>unknown){this.handlers[event]=fn;},focus(){},select(){}}]));
 const copied:string[]=[];const document={documentElement:{lang},getElementById:(id:string)=>nodes[id]??(()=>{throw Error("unexpected access to "+id);})()};
 runInNewContext(AI_TUTOR_SCRIPT,{document,window:{bridgeSetUiText(node:any,key:string){node.textContent=key;}},navigator:{clipboard:{writeText:async(value:string)=>{if(fail)throw Error();copied.push(value);}}}});
 return {nodes,copied,document};
}
describe("static AI tutor footer",()=>{
 it("copies the exact localized static prompt without reading secrets",async()=>{
  for(const lang of ["en","ru"] as const){
   const f=fixture(lang);await f.nodes["ai-tutor-copy"].handlers.click();
   expect(f.copied).toEqual([AI_TUTOR_PROMPTS[lang]]);
   expect(f.nodes["ai-tutor-text"].hidden).toBe(true);
   expect(f.nodes["ai-tutor-status"].textContent).toContain("copied");
  }
 });
 it("provides selectable text when clipboard is denied, and updates the preview language",async()=>{
  const f=fixture("ru",true);await f.nodes["ai-tutor-copy"].handlers.click();
  expect(f.copied).toEqual([]);expect(f.nodes["ai-tutor-text"].hidden).toBe(false);expect(f.nodes["ai-tutor-text"].value).toBe(AI_TUTOR_PROMPTS.ru);
  f.document.documentElement.lang="en";f.nodes["ui-language"].handlers.change();
  expect(f.nodes["ai-tutor-text"].value).toBe(AI_TUTOR_PROMPTS.en);
 });
 it("appears exactly once at the bottom of each public page and is translated",()=>{
  for(const html of [publicLanding(),publicDashboard("web"),publicDashboard("mcp")]){
   expect(html.match(/id="ai-tutor-panel"/g)).toHaveLength(1);
   expect(html).toContain('data-ui-text="Copy instructions for AI"');
   expect(html.indexOf('id="ai-tutor-panel"')).toBeLessThan(html.indexOf("</main>"));
  }
  expect(UI_TRANSLATIONS["Copy instructions for AI"]).toBeTruthy();
  expect(AI_TUTOR_PANEL).toContain("No keys, projects or logs");
  for(const text of Object.values(AI_TUTOR_PROMPTS)){
   expect(text).toContain("https://app.circleci.com/");
   expect(text).toContain("/connect/web");expect(text).toContain("/connect/mcp");expect(text).toContain("list_projects");expect(text).toContain("OAuth");
  }
  expect(AI_TUTOR_SCRIPT).not.toContain("fetch(");expect(AI_TUTOR_SCRIPT).not.toContain("localStorage");expect(AI_TUTOR_SCRIPT).not.toContain("location.");
 });
});

describe("autonomous developer workflow",()=>{
 it("copies persistent authorized dispatch and Cibridge diagnostics in both languages",()=>{
  for(const prompt of Object.values(AI_TUTOR_PROMPTS)){
   for(const marker of ["AGENTS.md","list_projects","check_connection","project_id/connection_id","/pipeline/run","request_id","get_job_logs","get_job_artifact","exact-subject","API-only"]) expect(prompt).toContain(marker);
  }
  expect(AI_TUTOR_PROMPTS.ru).toContain("в каждой актуальной дорожной карте");
  expect(AI_TUTOR_PROMPTS.en).toContain("every active roadmap");
 });
});
