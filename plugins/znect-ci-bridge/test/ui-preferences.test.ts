import { runInNewContext } from "node:vm";
import { describe,it,expect } from "vitest";
import { PIPELINE_OBSERVATION_HELPER,UI_TRANSLATIONS,UI_PREFERENCES_CSS,UI_PREFERENCES_SCRIPT,localizeStaticMarkup } from "../src/ui-preferences";
import { DASHBOARD_HTML } from "../src/ui";
describe("language and theme UI",()=>{
 it("marks fixed UI text without modifying raw script content",()=>{
  expect(localizeStaticMarkup('<button>Connect</button><option value="x">Summary — no logs</option>')).toContain('data-ui-text="Connect"');
  expect(localizeStaticMarkup('<option value="x">Summary — no logs</option>')).toBe('<option value="x" data-ui-text="Summary — no logs">Summary — no logs</option>');
  const fixed='<script>const html="<button>Connect</button>";</script><style>/* >Connect< */</style><select><option data-ui-text="System">System</option></select>';
  expect(localizeStaticMarkup(fixed)).toBe(fixed);
  expect(localizeStaticMarkup(localizeStaticMarkup('<button aria-label="Connect">Connect</button>'))).toBe(localizeStaticMarkup('<button aria-label="Connect">Connect</button>'));
  expect(UI_TRANSLATIONS["Job diagnostics"]).toBe("Диагностика задания");
  expect(DASHBOARD_HTML).toContain('id="ui-language"');expect(DASHBOARD_HTML).toContain('id="ui-theme"');
  expect(UI_PREFERENCES_CSS).toContain("prefers-reduced-motion");
  expect(DASHBOARD_HTML).toContain("jobOutput.textContent=JSON.stringify(data,null,2)");
 });
});

it("executes language and system-theme controls without storing credentials",()=>{
 const handlers:Record<string,()=>void>={};
 const language={value:"en",addEventListener:(_event:string,fn:()=>void)=>{handlers.language=fn;}};
 const theme={value:"auto",addEventListener:(_event:string,fn:()=>void)=>{handlers.theme=fn;}};
 const root={lang:"en",dataset:{theme:""}};
 const label={dataset:{uiText:"Connect"},textContent:""};
 const dynamic={dataset:{uiText:""},textContent:""};
 const media={matches:false,addEventListener:(_event:string,fn:()=>void)=>{handlers.media=fn;}};
 const window={matchMedia:()=>media} as any;
 runInNewContext(UI_PREFERENCES_SCRIPT,{window,navigator:{language:"ru-RU"},document:{documentElement:root,
   getElementById:(id:string)=>id==="ui-language"?language:theme,
   querySelectorAll:(q:string)=>q==="[data-ui-text]"?[label,dynamic]:[]}});
 expect(root.lang).toBe("ru");expect(root.dataset.theme).toBe("light");expect(label.textContent).toBe("Подключиться");
 window.bridgeSetUiText(dynamic,"Loading job data…");expect(dynamic.textContent).toBe("Загрузка данных задания…");
 language.value="en";handlers.language();expect(label.textContent).toBe("Connect");expect(dynamic.textContent).toBe("Loading job data…");
 media.matches=true;handlers.media();expect(root.dataset.theme).toBe("dark");
 theme.value="light";handlers.theme();expect(root.dataset.theme).toBe("light");
});

it("renders only known observation codes and bounded numeric counts",()=>{
  const observe=runInNewContext(PIPELINE_OBSERVATION_HELPER+"\npipelineObservation");
  expect(observe({status:"config_error_observed",error_count:1,message:"untrusted"})).toEqual({key:"CircleCI reported a configuration error. Exact cause is not available.",kind:"error",count:1});
  expect(observe({status:"metadata_missing",error_count:1}).count).toBeNull();
  expect(observe({status:"pipeline_error_observed",error_count:"1"}).count).toBeNull();
  expect(observe({status:"no_errors_reported",error_count:0}).count).toBe(0);
  expect(observe({status:"untrusted"})).toBeNull();
  expect(UI_TRANSLATIONS["Refresh events"]).toBe("Обновить события");
  expect(DASHBOARD_HTML).toContain('data-ui-text="Refresh events"');
});

it("preserves explicit theme across pages, system changes and same-origin tabs",()=>{
 const stored=new Map<string,string>();
 const writes:Array<[string,string]>=[];
 const storage={getItem:(key:string)=>stored.get(key)??null,setItem:(key:string,value:string)=>{writes.push([key,value]);stored.set(key,value);}};
 function page(systemDark:boolean,blocked=false){
   const handlers:Record<string,(event?:any)=>void>={};
   const language={value:"en",addEventListener:(_event:string,fn:()=>void)=>{handlers.language=fn;}};
   const theme={value:"auto",addEventListener:(_event:string,fn:()=>void)=>{handlers.theme=fn;}};
   const root={lang:"en",dataset:{theme:""}};
   const media={matches:systemDark,addEventListener:(_event:string,fn:()=>void)=>{handlers.media=fn;}};
   const window={matchMedia:()=>media,addEventListener:(event:string,fn:(event:any)=>void)=>{handlers[event]=fn;},
     get localStorage(){if(blocked)throw Error("storage denied");return storage;}};
   runInNewContext(UI_PREFERENCES_SCRIPT,{window,navigator:{language:"en"},document:{documentElement:root,
      getElementById:(id:string)=>id==="ui-language"?language:theme,querySelectorAll:()=>[]}});
   return {handlers,theme,root,media};
 }
 const first=page(false);expect(first.root.dataset.theme).toBe("light");
 first.theme.value="dark";first.handlers.theme();
 const second=page(false);expect(second.theme.value).toBe("dark");expect(second.root.dataset.theme).toBe("dark");
 second.handlers.media();expect(second.root.dataset.theme).toBe("dark");
 first.theme.value="light";first.handlers.theme();
 second.handlers.storage({key:"unrelated",storageArea:storage});expect(second.root.dataset.theme).toBe("dark");
 second.handlers.storage({key:"znect-ci-bridge.ui.theme.v1",storageArea:storage});expect(second.root.dataset.theme).toBe("light");
 first.theme.value="auto";first.handlers.theme();
 const third=page(true);expect(third.root.dataset.theme).toBe("dark");
 third.media.matches=false;third.handlers.media();expect(third.root.dataset.theme).toBe("light");
 expect(writes).toEqual([["znect-ci-bridge.ui.theme.v1","dark"],["znect-ci-bridge.ui.theme.v1","light"],["znect-ci-bridge.ui.theme.v1","auto"]]);
 stored.set("znect-ci-bridge.ui.theme.v1","unexpected");expect(page(false).theme.value).toBe("auto");
 const unavailable=page(false,true);unavailable.theme.value="dark";unavailable.handlers.theme();expect(unavailable.root.dataset.theme).toBe("dark");
});
