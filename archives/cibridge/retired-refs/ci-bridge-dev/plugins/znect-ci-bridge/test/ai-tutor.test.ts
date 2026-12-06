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


describe("user-owned connection discovery",()=>{
 it("checks existing routes before onboarding without author-specific infrastructure",()=>{
  const en=AI_TUTOR_PROMPTS.en,ru=AI_TUTOR_PROMPTS.ru;
  for(const prompt of [en,ru]){
   expect(prompt).not.toContain("Znect-god/");
   expect(prompt).not.toContain("znect699.workers.dev");
   expect(prompt).toContain("DNS");expect(prompt).toContain("CI/runner/relay");
   expect(prompt).toContain("401/403");expect(prompt).toContain("429");
   expect(prompt).toContain("project_id/connection_id");expect(prompt).toContain("exact-subject");
  }
  expect(en.indexOf("Discover the user's capabilities")).toBeLessThan(en.indexOf("INITIAL SETUP ONLY"));
  expect(ru.indexOf("Сначала самостоятельно обнаружь")).toBeLessThan(ru.indexOf("ТОЛЬКО ДЛЯ ПЕРВИЧНОЙ НАСТРОЙКИ"));
  expect(en).toContain("manual handoff is not an automatic connection");
  expect(ru).toContain("не называй ручной перенос автоматическим подключением");
  expect(en).toContain("only if none is available");expect(ru).toContain("только если его нет");
  expect(en).not.toContain("Start by asking which step I am on");
  expect(ru).not.toContain("Начни с вопроса, на каком этапе");
 });
});
