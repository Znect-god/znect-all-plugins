import {readFileSync} from "node:fs";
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


describe("universal 2.0 AI instructions",()=>{
 it("copies both complete canonical languages and excludes maintainer-only settings",()=>{
  const read=(path:string)=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
  const guide=AI_TUTOR_PROMPTS.en+"\n\n---\n\n"+AI_TUTOR_PROMPTS.ru+"\n";
  expect(read("documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md")).toBe(guide);
  expect(read("README_FOR_AI.md")).toBe(guide);
  expect(read("templates/znect-ai/README_FOR_AI.md").endsWith(guide)).toBe(true);
  const plugin=JSON.parse(read("plugin.json"));
  expect(plugin.ai_instructions).toMatchObject({version:"2.0.0",path:"README_FOR_AI.md",user_owned_ci:true,requires_author_infrastructure:false,read_only_bridge:true});
  expect(plugin.ci_execution_policy.authoritative_executor).not.toContain("Znect Build");
  for(const prompt of Object.values(AI_TUTOR_PROMPTS)){
   for(const marker of ["Cibridge 2.0","AGENTS.md","list_projects","check_connection","get_status","list_recent_runs","list_runs","get_run_details","get_run","get_job_logs","get_job_test_results","get_job_artifact","project_id/connection_id","/api/v1/projects","/pipeline/run","request_id","exact-subject","API-only","OAuth","/mcp/oauth","/connect/web","/connect/mcp","prepare-relay-request.mjs","build_request_id","DNS","401/403","429","Delete session","PASS","FAIL","NOT RUN"]) expect(prompt).toContain(marker);
   for(const marker of ["Znect-god/","znect699.workers.dev","Znect Build","Znect AI Core","ci-bridge-dev","znect-build/connection_id","ci-bridge-2.0"]) expect(prompt).not.toContain(marker);
  }
  expect(AI_TUTOR_PROMPTS.en.indexOf("Discover the user's capabilities")).toBeLessThan(AI_TUTOR_PROMPTS.en.indexOf("INITIAL SETUP ONLY"));
  expect(AI_TUTOR_PROMPTS.ru.indexOf("Сначала самостоятельно обнаружь")).toBeLessThan(AI_TUTOR_PROMPTS.ru.indexOf("ТОЛЬКО ДЛЯ ПЕРВИЧНОЙ НАСТРОЙКИ"));
  expect(AI_TUTOR_PROMPTS.en).toContain("Manual handoff is not an automatic connection");
  expect(AI_TUTOR_PROMPTS.ru).toContain("Не называй ручной перенос автоматическим подключением");
 });
});

it("teaches explicit scope, fallback and atomic evidence reconstruction in both languages",()=>{
 for(const prompt of Object.values(AI_TUTOR_PROMPTS))for(const marker of ["report_format=compact-v1","analysis=rules-v1","delivery=full","delivery=delta","unchanged_sections","evidence_ids","checkpoint","400/409","network_budget"])expect(prompt).toContain(marker);
});

it("teaches separate Web authority and safe binary continuation in both languages",()=>{
 for(const prompt of Object.values(AI_TUTOR_PROMPTS))for(const marker of ["descriptor-v1","artifact_transfer.candidates","availability=not_checked","/api/v1/jobs/{job_id}/artifact-download","opaque-binary-v1","If-Range","Content-Range","409 restart_required","SHA-256","Base64"])expect(prompt).toContain(marker);
});


it("teaches E6 exact connection security and actual external-client checks in each language",()=>{
 for(const prompt of Object.values(AI_TUTOR_PROMPTS))for(const marker of ["get_bridge_info","/api/v1/bridge","/public/security/web","/public/security/mcp","github_actions_list_runs","github_actions_get_job_logs","Work","401/403","MCP_REMOTE_ACCEPTANCE.md"])expect(prompt).toContain(marker);
});

it("distinguishes the future E9.5 full-evidence automation gate from actual verified capabilities",()=>{
 expect(AI_TUTOR_PROMPTS.en).toContain("Full evidence automation — 2.0 release target, not a current capability claim");
 expect(AI_TUTOR_PROMPTS.ru).toContain("Полная автоматизация получения данных — цель выпуска 2.0, а не утверждение о текущих возможностях");
 for(const prompt of Object.values(AI_TUTOR_PROMPTS)){expect(prompt).toContain("E9.5");expect(prompt).toContain("E10");expect(prompt).toContain("E9_RESEARCH_AND_ACCELERATION.md");}
});

it("keeps optional public OAuth separate from static MCP and does not promise live external-client acceptance",()=>{
 for(const prompt of Object.values(AI_TUTOR_PROMPTS))for(const marker of ["CIMD","PKCE S256","/mcp/oauth","MCP_REMOTE_ACCEPTANCE.md","PAT"])expect(prompt).toContain(marker);
 expect(AI_TUTOR_PROMPTS.en).not.toContain("Public mode has no OAuth.");
 expect(AI_TUTOR_PROMPTS.ru).not.toContain("Публичный режим не поддерживает OAuth.");
 expect(AI_TUTOR_PROMPTS.en).toContain("It is disabled by default; static /mcp remains separate.");
 expect(AI_TUTOR_PROMPTS.ru).toContain("По умолчанию он отключён; статический /mcp остаётся отдельным.");
 expect(AI_TUTOR_PROMPTS.en).toContain("do not establish external-client OAuth acceptance");
 expect(AI_TUTOR_PROMPTS.ru).toContain("не подтверждают внешнюю OAuth-авторизацию");
});


it("keeps repair contributions optional and separate from user CI authority in both languages",()=>{
 for(const prompt of Object.values(AI_TUTOR_PROMPTS)){
  expect(prompt).toContain("SHARED_REPAIR_CONTRIBUTION.md");
  expect(prompt).toContain("Node 22+");
  expect(prompt).toContain("Web/MCP/CI/GitHub");
 }
 expect(AI_TUTOR_PROMPTS.en).toContain("No automatic submission or public enrollment");
 expect(AI_TUTOR_PROMPTS.ru).toContain("нет автоматической отправки или публичной регистрации");
 expect(AI_TUTOR_PROMPTS.en).toContain("A quarantine receipt is not verified admission");
 expect(AI_TUTOR_PROMPTS.ru).toContain("Квитанция карантина не означает принятие проверенного знания");
});


it("checks existing authorized provider tools before new infrastructure",()=>{
 for(const prompt of Object.values(AI_TUTOR_PROMPTS))for(const marker of ["GitHub Actions","ZIP/APK/PNG","SHA-256","CircleCI","observed-log client","partial/unavailable","BLOCKED","Work"])expect(prompt).toContain(marker);
 expect(AI_TUTOR_PROMPTS.en.indexOf("Transport selection: check existing native provider tools first")).toBeLessThan(AI_TUTOR_PROMPTS.en.indexOf("INITIAL SETUP ONLY"));
 expect(AI_TUTOR_PROMPTS.ru.indexOf("Выбор транспорта: сначала проверь")).toBeLessThan(AI_TUTOR_PROMPTS.ru.indexOf("ТОЛЬКО ДЛЯ ПЕРВИЧНОЙ НАСТРОЙКИ"));
});


it("explains ordinary ChatGPT Free manual Web handoff without MCP or private URL access in both languages",()=>{
 for(const prompt of Object.values(AI_TUTOR_PROMPTS)){
  for(const marker of ["ChatGPT Free","Copy reviewed JSON","Save reviewed JSON","GitHub Actions","https://help.openai.com/en/articles/9275245-chatgpt-free-tier-faq","https://help.openai.com/en/articles/8555545-uploading-files-audio-and-videos-to-chatgpt"])expect(prompt).toContain(marker);
 }
 expect(AI_TUTOR_PROMPTS.en).toContain("without network tools or a supported authorized input channel it requires user copy/upload");
 expect(AI_TUTOR_PROMPTS.ru).toContain("без сетевого инструмента или совместимого разрешённого канала требуется копирование/вложение пользователем");
});
