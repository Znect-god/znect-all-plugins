import { runInNewContext } from "node:vm";
import { describe,it,expect } from "vitest";
import { UI_TRANSLATIONS,UI_PREFERENCES_CSS,UI_PREFERENCES_SCRIPT,localizeStaticMarkup } from "../src/ui-preferences";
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
