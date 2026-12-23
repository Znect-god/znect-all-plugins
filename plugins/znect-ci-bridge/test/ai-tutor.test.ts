import {readFileSync} from "node:fs";
import {describe,expect,it} from "vitest";
import {runInNewContext} from "node:vm";
import {basename,dirname,isAbsolute,join,relative,resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {AI_TUTOR_PANEL,AI_TUTOR_PROMPTS,AI_TUTOR_SCRIPT} from "../src/ai-tutor";
import {publicLanding,publicDashboard} from "../src/public-ui";
import {setupHtml,manageHtml} from "../src/setup-ui";
import {DASHBOARD_HTML} from "../src/ui";
import {hybridMcpLanding} from "../src/mcp-panel";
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

it("prioritizes an already authorized unattended report route on Free and fails closed when absent",()=>{
 const en=AI_TUTOR_PROMPTS.en,ru=AI_TUTOR_PROMPTS.ru;
 for (const prompt of [en,ru]) for(const marker of ["AUTOMATIC_FIRST","NO_AUTHORIZED_AUTOMATIC_TRANSPORT","run-report-client.mjs","CONFIGURED_RELAY.md","raw_logs_included","diagnostics_partial","ci-reports/v2/<route_id>/<request_id>.json","Authorization: Bearer","Retry-After"])expect(prompt).toContain(marker);
 expect(en.indexOf("AUTOMATIC_FIRST")).toBeLessThan(en.indexOf("If the user explicitly chooses manual fallback"));
 expect(ru.indexOf("AUTOMATIC_FIRST")).toBeLessThan(ru.indexOf("Если пользователь явно выбрал ручной резервный путь"));
 expect(en).not.toContain("Use this route first when the chat lacks an authenticated browser/HTTP client");
 expect(ru).not.toContain("в том числе в ChatGPT Free, сначала используй этот маршрут");
});

it("applies automatic-first consistently outside the dedicated Free section and explains partial stream evidence",()=>{
 const en=AI_TUTOR_PROMPTS.en,ru=AI_TUTOR_PROMPTS.ru;
 expect(en).toContain("Use reviewed JSON handoff only if the user explicitly chooses manual fallback");
 expect(en).not.toContain("If neither automatic channel is available, use reviewed JSON handoff");
 expect(en).toContain("A working Web page, a manual attachment, a source fixture or a paid-account test alone does not establish automatic Free-account acceptance");
 expect(ru).toContain("Используй проверенный JSON только при явном выборе пользователем ручного резервного варианта");
 expect(ru).not.toContain("Если автоматического канала нет, предложи проверенный JSON");
 expect(ru).toContain("ручное вложение, имитационные тесты или проверка на платном аккаунте не доказывают приёмку автоматической доставки Free");
 for(const prompt of [en,ru]) for(const marker of ["stdout_status","stderr_status","NO_AUTHORIZED_AUTOMATIC_TRANSPORT"]) expect(prompt).toContain(marker);
});

it("shows automatic-first guidance in actual Web, MCP and public onboarding without claiming Free acceptance",()=>{
 const visible=(html:string)=>html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,"");
 const first="First reuse an existing authorized native provider or Bridge connection that the AI can actually use. Opening this page does not authorize an AI client.";
 const gate="Automatic delivery of complete private reports to ordinary ChatGPT Free has not been verified. If no authorized automatic route is available, mark NO_AUTHORIZED_AUTOMATIC_TRANSPORT.";
 const manual="Manual fallback is available only if you choose it.";
 for(const render of [publicLanding(),publicDashboard("web"),publicDashboard("mcp"),DASHBOARD_HTML,hybridMcpLanding(false),setupHtml(false),setupHtml(true),manageHtml(false),manageHtml(true)]){
  const html=visible(render);
  for(const key of [first,gate,manual]){
   expect(html).toContain('data-ui-text="'+key+'"');
   expect(UI_TRANSLATIONS[key]).toBeTruthy();
  }
  expect(html.indexOf(first)).toBeLessThan(html.indexOf(manual));
  expect(html).not.toContain("Until then, use the JSON report.");
  expect(html).not.toContain("Use the reviewed JSON report instead.");
  expect(html).not.toContain("Use Standard for manual reports, or MCP for compatible direct connections.");
 }
 expect(UI_TRANSLATIONS[gate]).toContain("NO_AUTHORIZED_AUTOMATIC_TRANSPORT");
 expect(visible(publicDashboard("web"))).toContain("Manual fallback — send a reviewed report yourself");
 expect(visible(publicDashboard("mcp"))).toContain("Optional — let a compatible AI read CI data");
 expect(visible(publicLanding())).toContain("This public page does not verify external ChatGPT OAuth authorization.");
});

describe("independent edition shared structured-evidence decoder staging",()=>{
  // Execute the actual copy plan against a bounded recording filesystem. No
  // dependency installation, package publication, or provider call is made.
  const source=readFileSync(new URL("../scripts/stage-edition.mjs",import.meta.url),"utf8")
    .replace(/^import .*$/gm,"").replaceAll("import.meta.url",JSON.stringify("file:///fixture-source/scripts/stage-edition.mjs"));
  function plan(edition:string){
    const copies:string[][]=[];
    runInNewContext(source,{
      cpSync:(a:string,b:string)=>copies.push([a,b]),existsSync:(p:string)=>p.endsWith("/package-lock.json"),mkdirSync:()=>{},rmSync:()=>{},
      readFileSync:()=>"",realpathSync:(x:string)=>x,writeFileSync:()=>{},stageTechnologyDocs:()=>{},
      basename,dirname,isAbsolute,join,relative,resolve,sep,fileURLToPath,URL,
      process:{argv:["node","stage-edition.mjs",edition,"/fixture-output/"+edition]},console:{log:()=>{}}
    });
    return copies;
  }
  it.each(["standard","mcp"])("stages both shared decoder source and declaration exactly once: %s",edition=>{
    const copies=plan(edition);
    for(const file of ["report-json.mjs","report-json.d.mts"]){
      expect(copies.filter(([src,dest])=>src==="/fixture-source/scripts/"+file&&dest==="/fixture-output/"+edition+"/scripts/"+file)).toHaveLength(1);
    }
    expect(copies.some(([src])=>src==="/fixture-source/scripts/observed-log-client.mjs")).toBe(edition==="standard");
  });
  it("carries all dependency-free direct Web client regression suites only in Standard",()=>{
    for(const mode of ["standard","mcp"]){
      const copies=plan(mode);
      for(const file of ["observed-log-client.node.mjs","artifact-client.node.mjs","run-report-client.node.mjs"]){
        expect(copies.filter(([src,dest])=>src==="/fixture-source/test/"+file&&dest==="/fixture-output/"+mode+"/test/"+file)).toHaveLength(mode==="standard"?1:0);
      }
    }
  });
  it("runs the direct Web client suites through the independent Standard check",()=>{
    // The full repository engineering workflow separately invokes the
    // observed-log and artifact clients after constructing its Public bundle.
    const pkg=JSON.parse(readFileSync(new URL("../editions/standard/package.json",import.meta.url),"utf8"));
    expect(pkg.scripts.check).toContain("npm run test:relay");
    const args=pkg.scripts["test:relay"].split(/\s+/);
    for(const file of ["observed-log-client.node.mjs","artifact-client.node.mjs","run-report-client.node.mjs"]){
      expect(args.filter((arg:string)=>arg==="test/"+file)).toHaveLength(1);
    }
  });
  it("verifies shared decoder equality independently from the Standard-only direct client layout",()=>{
    const verifier=readFileSync(new URL("../scripts/verify-product.mjs",import.meta.url),"utf8");
    const start=verifier.indexOf("const clients="),end=verifier.indexOf('for(const path of ["scripts/repair-contribution.mjs"',start);
    expect(start).toBeGreaterThan(-1);expect(end).toBeGreaterThan(start);
    const section=verifier.slice(start,end);
    const files=new Set<string>();
    for(const p of ["scripts/observed-log-client.mjs","scripts/artifact-client.mjs","scripts/observed-run-report.mjs","scripts/run-report-client.mjs","documentation/FULL_RUN_REPORT.md","documentation/E9_5_OBSERVED_LOG_CLIENT.md","documentation/E9_5_ARTIFACT_CLIENT.md","scripts/report-json.mjs"]){
      files.add(p);files.add("standard/"+p);
    }
    files.add("standard/scripts/report-json.d.mts");
    files.add("mcp/scripts/report-json.mjs");files.add("mcp/scripts/report-json.d.mts");
    for(const file of ["observed-log-client.node.mjs","artifact-client.node.mjs","run-report-client.node.mjs"])files.add("standard/test/"+file);
    const check=(inventory:Set<string>,different?:string)=>runInNewContext(section,{
      files:inventory,root:"/fixture-product",join,
      hash:(p:string)=>p===different?"b":"a",fail:(message:string)=>{throw Error(message);}
    });
    expect(()=>check(files)).not.toThrow();
    for(const p of ["mcp/scripts/report-json.mjs","mcp/scripts/report-json.d.mts","standard/scripts/report-json.d.mts"]){
      const missing=new Set(files);missing.delete(p);expect(()=>check(missing)).toThrow("layout mismatch");
      expect(()=>check(files,"/fixture-product/"+p)).toThrow("edition mismatch");
    }
    for(const file of ["observed-log-client.node.mjs","artifact-client.node.mjs","run-report-client.node.mjs"]){
      const missingTest=new Set(files);missingTest.delete("standard/test/"+file);
      expect(()=>check(missingTest)).toThrow("Direct client test layout mismatch");
      const leakedTest=new Set(files);leakedTest.add("mcp/test/"+file);
      expect(()=>check(leakedTest)).toThrow("Direct client test layout mismatch");
    }
    const mixed=new Set(files);mixed.add("mcp/scripts/run-report-client.mjs");
    expect(()=>check(mixed)).toThrow("Direct client layout mismatch");
  });
});

describe("independent edition lock declaration identity",()=>{
  const verifier=readFileSync(new URL("../scripts/verify-product.mjs",import.meta.url),"utf8");
  const marker='  for(const mode of ["standard","mcp"]){\n    for(const notice';
  const start=verifier.indexOf(marker),end=verifier.indexOf('  for(const path of files)if(path.startsWith("standard/editions/mcp/")',start);
  function check(change?:(mode:string,pkg:any,locked:any)=>void){
    expect(start).toBeGreaterThan(-1);expect(end).toBeGreaterThan(start);
    const documents:Record<string,unknown>={};
    for(const mode of ["standard","mcp"]){
      const pkg={name:"fixture-"+mode,version:"2.0.0",dependencies:{alpha:"1.0.0",beta:"2.0.0"},devDependencies:{vitest:"5.1.0"}};
      const locked={version:pkg.version,dependencies:{beta:"2.0.0",alpha:"1.0.0"},devDependencies:{vitest:"5.1.0"},optionalDependencies:{}};
      change?.(mode,pkg,locked);
      documents[mode+"/package.json"]=pkg;
      documents[mode+"/package-lock.json"]={name:pkg.name,version:pkg.version,lockfileVersion:3,packages:{"":locked}};
    }
    runInNewContext(verifier.slice(start,end),{
      root:"/fixture",join,hash:()=>"a",json:(p:string)=>documents[p],
      product:{product_version:"2.0.0",modes:{standard:{path:"standard"},mcp:{path:"mcp"}}},
      fail:(message:string)=>{throw Error(message);}
    });
  }
  it("accepts identical declarations independent of member order and absent empty maps",()=>expect(()=>check()).not.toThrow());
  it.each(["standard","mcp"])("rejects stale pin, added or removed direct declarations in %s",edition=>{
    const mutations=[(p:any,l:any)=>p.devDependencies.vitest="5.0.0",
      (p:any,l:any)=>p.dependencies.gamma="3.0.0",
      (p:any,l:any)=>delete p.dependencies.beta,
      (p:any,l:any)=>l.optionalDependencies.gamma="3.0.0",
      (p:any,l:any)=>p.peerDependencies={gamma:"3.0.0"},
      (p:any,l:any)=>p.devDependencies=null,
      (p:any,l:any)=>l.devDependencies={vitest:5.1},
      (p:any,l:any)=>p.dependencies=[]];
    for(const change of mutations)expect(()=>check((mode,pkg,locked)=>{if(mode===edition)change(pkg,locked);})).toThrow("Runtime lock declaration mismatch");
  });
});

describe("standalone staging leaves only complete outside-source packages",()=>{
  const source=readFileSync(new URL("../scripts/stage-edition.mjs",import.meta.url),"utf8")
    .replace(/^import .*$/gm,"").replaceAll("import.meta.url",JSON.stringify("file:///fixture-source/scripts/stage-edition.mjs"));
  function attempt({output="/fixture-output/standard",lock=true,failCopy=false}: {output?:string;lock?:boolean;failCopy?:boolean}={}){
    const mkdirs:string[]=[],removed:string[]=[],copies:string[]=[];
    let error="";
    try{
      runInNewContext(source,{
        cpSync:(a:string,b:string)=>{copies.push(a);if(failCopy&&a.endsWith("/test/artifact-client.node.mjs"))throw Error("fixture copy failure");},
        existsSync:(p:string)=>lock&&p==="/fixture-source/editions/standard/package-lock.json",
        mkdirSync:(p:string)=>mkdirs.push(p),rmSync:(p:string)=>removed.push(p),
        readFileSync:()=>"",realpathSync:(p:string)=>p,writeFileSync:()=>{},stageTechnologyDocs:()=>{},
        basename,dirname,isAbsolute,join,relative,resolve,sep,fileURLToPath,URL,
        process:{argv:["node","stage-edition.mjs","standard",output]},console:{log:()=>{}}
      });
    }catch(e){error=String(e);}
    return {error,mkdirs,removed,copies};
  }
  it("rejects an internal directory whose name misleadingly begins with two dots",()=>{
    const r=attempt({output:"/fixture-source/..candidate"});
    expect(r.error).toContain("outside the source package");
    expect(r.mkdirs).toEqual([]);expect(r.copies).toEqual([]);expect(r.removed).toEqual([]);
  });
  it("refuses a missing required package lock before touching the destination",()=>{
    const r=attempt({lock:false});
    expect(r.error).toContain("Missing required edition package lock");
    expect(r.mkdirs).toEqual([]);expect(r.copies).toEqual([]);expect(r.removed).toEqual([]);
  });
  it("cleans only its newly created output directory after a late copy failure",()=>{
    const r=attempt({failCopy:true});
    expect(r.error).toContain("fixture copy failure");
    expect(r.mkdirs[0]).toBe("/fixture-output/standard");
    expect(r.copies.length).toBeGreaterThan(10);
    expect(r.removed).toEqual(["/fixture-output/standard"]);
  });
});
