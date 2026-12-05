import { runInNewContext } from "node:vm";
import { describe,it,expect } from "vitest";
import { PIPELINE_OBSERVATION_HELPER,UI_TRANSLATIONS,UI_PREFERENCES_CSS,UI_PREFERENCES_SCRIPT,localizeStaticMarkup } from "../src/ui-preferences";
import { DASHBOARD_HTML } from "../src/ui";
import { setupHtml,manageHtml } from "../src/setup-ui";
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
 for(const name of ["angelus","daimon","necromantis"]){theme.value=name;handlers.theme();expect(root.dataset.theme).toBe(name);media.matches=false;handlers.media();expect(root.dataset.theme).toBe(name);}
 theme.value="invalid";handlers.media();expect(root.dataset.theme).toBe("light");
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

it("restores and synchronizes only allowlisted theme preference across same-origin pages",()=>{
 const values=new Map<string,string>([["znect-ci-bridge.theme","dark"]]),events:Record<string,(e:any)=>void>={};
 const theme={value:"auto",addEventListener:(_event:string,fn:()=>void)=>{events.change=fn;}},language={value:"en",addEventListener:()=>{}};
 const root={lang:"en",dataset:{theme:""}};
 const window={matchMedia:()=>({matches:false,addEventListener:()=>{}}),localStorage:{getItem:(k:string)=>values.get(k),setItem:(k:string,v:string)=>values.set(k,v)},addEventListener:(name:string,fn:(e:any)=>void)=>{events[name]=fn;}};
 runInNewContext(UI_PREFERENCES_SCRIPT,{window,navigator:{language:"en"},document:{documentElement:root,getElementById:(id:string)=>id==="ui-language"?language:theme,querySelectorAll:()=>[]}});
 expect(root.dataset.theme).toBe("dark");
 theme.value="light";events.change({});expect(values.get("znect-ci-bridge.theme")).toBe("light");
 values.set("znect-ci-bridge.theme","auto");events.storage({key:"znect-ci-bridge.theme",storageArea:window.localStorage});expect(theme.value).toBe("auto");expect(root.dataset.theme).toBe("light");
 values.set("znect-ci-bridge.theme","dark");events.storage({key:"znect-ci-bridge.theme",storageArea:{}});expect(theme.value).toBe("auto");
 events.storage({key:"znect-ci-bridge.theme",storageArea:window.localStorage});expect(root.dataset.theme).toBe("dark");
 values.delete("znect-ci-bridge.theme");events.storage({key:null,storageArea:window.localStorage});expect(theme.value).toBe("auto");expect(root.dataset.theme).toBe("light");
 values.set("znect-ci-bridge.theme","untrusted");events.storage({key:"znect-ci-bridge.theme",storageArea:window.localStorage});expect(theme.value).toBe("auto");
 for(const name of ["angelus","daimon","necromantis"]){theme.value=name;events.change({});expect(values.get("znect-ci-bridge.theme")).toBe(name);}
 events.storage({key:"znect-ci-bridge.theme",storageArea:window.localStorage});expect(root.dataset.theme).toBe("necromantis");
 values.set("znect-ci-bridge.theme","auto");
 expect([...values.keys()]).toEqual(["znect-ci-bridge.theme"]);
});

it("uses gold accents only in light mode with unchanged blue dark controls",()=>{
 const light=UI_PREFERENCES_CSS.slice(UI_PREFERENCES_CSS.indexOf(':root[data-theme="light"]'),UI_PREFERENCES_CSS.indexOf(':root[data-theme="dark"]'));
 const dark=UI_PREFERENCES_CSS.slice(UI_PREFERENCES_CSS.indexOf(':root[data-theme="dark"]'));
 expect(light).toContain("background:#e9c66c");
 expect(light).toContain('.mode-tab[aria-current="page"]{color:#30240e;border-color:#8c5c00;background:#f2d88c}');
 expect(light).toContain("outline-color:#8c5c00");
 expect(dark).toContain("background:#11141b");
 expect(dark).not.toContain("#e9c66c");
});

it("shares the refined palette and three logical setup sections without changing field IDs",()=>{
 for(const page of [DASHBOARD_HTML,setupHtml(true),manageHtml(true)]){
  expect(page).toContain("Gold is reserved for primary actions");
  expect(page).toContain('id="ui-theme"');
  expect(page).toContain("#f3d993");
 }
 const first=setupHtml(true);
 expect(first.match(/class="setup-group"/g)).toHaveLength(3);
 for(const id of ["setup-admin","setup-projects","setup-circle","setup-web","setup-mcp","setup-complete"])expect(first).toContain('id="'+id+'"');
 expect(manageHtml(true).match(/class="setup-group"/g)).toHaveLength(2);
});
it("checks contrast of light text, controls, navigation, focus and semantic statuses",()=>{
 const luminance=(hex:string)=>hex.match(/../g)!.map(x=>parseInt(x,16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
 for(const [fg,bg,min] of [["30240e","f8efd9",4.5],["30240e","f3dfaa",4.5],["30240e","e9c66c",4.5],["30240e","f3d993",4.5],["30240e","deb65a",4.5],["66502c","fffcf4",4.5],["66502c","f3dfaa",4.5],["795000","f3dfaa",4.5],["a21d2b","fffcf4",4.5],["166534","fffcf4",4.5],["8c5c00","f2d88c",3],["9b7839","fffaf0",3],["795000","e9c66c",3],["30240e","f6edd8",4.5],["59462b","f3dfaa",4.5],["59462b","fffcf4",4.5],["59462b","fffaf0",4.5],["59462b","f6edd8",4.5],["735c3c","f3dfaa",4.5],["735c3c","fffcf4",4.5],["6e542e","f8e6ce",4.5],["5b411b","f3d993",4.5],["5b411b","e9c66c",4.5],["5b411b","deb65a",4.5],["a74d08","e9c66c",3],["795000","e9c66c",3]] as const){
  const values=[luminance(fg),luminance(bg)];
  expect((Math.max(...values)+.05)/(Math.min(...values)+.05)).toBeGreaterThanOrEqual(min);
 }
});

it("marks setup and management text for actual single-language rendering",()=>{
 for(const [html,keys] of [[setupHtml(true),["Initial setup","Setup key","1. Access","Check and connect","Generate"]],[manageHtml(true),["Manage projects","Load configuration","Check and save"]]] as const){
  for(const key of keys){expect(html).toContain('data-ui-text="'+key+'"');expect(UI_TRANSLATIONS[key]).toBeTruthy();}
 }
 expect(setupHtml(true)).not.toContain("Initial setup /");expect(manageHtml(true)).not.toContain("Manage projects /");
});

it("retranslates formatted labels without modifying user-controlled names",()=>{
 const nodes:any[]=[];let change=()=>{};const language={value:"en",addEventListener:(_e:string,fn:()=>void)=>{change=fn;}};
 const theme={value:"auto",addEventListener:()=>{}};
 const node={dataset:{},textContent:""},window:any={matchMedia:()=>({matches:false,addEventListener:()=>{}})};
 nodes.push(node);runInNewContext(UI_PREFERENCES_SCRIPT,{window,navigator:{language:"en"},document:{documentElement:{lang:"en",dataset:{}},getElementById:(id:string)=>id==="ui-language"?language:theme,querySelectorAll:(q:string)=>nodes.filter(n=>q==="[data-ui-format]"?n.dataset.uiFormat:q==="[data-ui-text]"?n.dataset.uiText:false)}});
 window.bridgeSetUiFormat(node,(t:(k:string)=>string)=>t("Run")+" Example project · "+t("failed"));
 expect(node.textContent).toBe("Run Example project · failed");language.value="ru";change();expect(node.textContent).toBe("Сборка Example project · ошибка");
 window.bridgeSetUiText(node,"Connect");language.value="en";change();expect(node.textContent).toBe("Connect");
});

it("renders native collapsible setup steps and accessible in-form navigation",()=>{
 for(const combined of [true,false]){
  const html=setupHtml(combined);
  expect(html).toContain('<details class="setup-group" id="setup-step-access" data-step-owner="setup" open>');
  expect(html).toContain('<details class="setup-group" id="setup-step-projects" data-step-owner="setup">');
  expect(html).toContain('<details class="setup-group" id="setup-step-credentials" data-step-owner="setup">');
  for(const id of ["setup-step-access","setup-step-projects","setup-step-credentials"])expect(html).toContain('data-step-target="'+id+'"');
  expect(html).toContain('data-ui-text="Next"');expect(html).toContain('data-ui-text="Back"');
 }
 expect(manageHtml(true)).toContain('id="manage-step-projects" data-step-owner="manage" open');
 expect(UI_PREFERENCES_CSS).toContain("--step-accent:#c4a7ff");
 expect(UI_PREFERENCES_CSS).toContain("--step-accent:#a74d08");
 expect(UI_TRANSLATIONS.Next).toBe("Далее");expect(UI_TRANSLATIONS.Back).toBe("Назад");
});

it("uses gold step navigation with softer readable light theme typography",()=>{
 expect(UI_PREFERENCES_CSS).toContain(':root[data-theme="light"] .step-nav button{background:#e9c66c;background-image:linear-gradient(180deg,#f3d993,#e9c66c);border-color:#795000;color:#5b411b');
 expect(UI_PREFERENCES_CSS).toContain('color-scheme:light;color:#59462b');
 expect(UI_PREFERENCES_CSS).toContain('.job{color:#735c3c}');
 expect(UI_PREFERENCES_CSS).toContain('color-scheme:dark;color:#e8eaf0');
});

it("explains activation and correct token destinations before the mandatory setup acknowledgment",()=>{
 // Test rendered markup, not the shared bilingual script dictionary.
 const markup=(html:string)=>html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"");
 const both=markup(setupHtml(true)),standard=markup(setupHtml(false));
 expect(both).toContain('id="setup-ack" type="checkbox"');
 expect(both).toContain('id="setup-complete" type="button" disabled');
 expect(both).toContain("MCP tab (/connect/mcp)");
 expect(both).toContain("Clients that require OAuth");
 expect(standard).not.toContain("MCP tab (/connect/mcp)");
 expect(standard).toContain("This edition has no MCP endpoint");
 expect(standard).not.toContain('id="setup-mcp"');
 expect(both).toContain('id="setup-mcp"');
 expect(manageHtml(true)).toContain("Access tokens become active only after successful verification and saving.");
 expect(UI_TRANSLATIONS["I have read the instructions and know where to use the access tokens."]).toBeTruthy();
});


it("resets removed language preference to the device language and ignores another storage area",()=>{
 const values=new Map<string,string>([["znect-ci-bridge.language","en"]]),events:Record<string,(e:any)=>void>={};
 const theme={value:"auto",addEventListener:()=>{}},language={value:"en",addEventListener:()=>{}};
 const root={lang:"en",dataset:{theme:""}};
 const window={matchMedia:()=>({matches:false,addEventListener:()=>{}}),localStorage:{getItem:(k:string)=>values.get(k),setItem:(k:string,v:string)=>values.set(k,v)},addEventListener:(name:string,fn:(e:any)=>void)=>{events[name]=fn;}};
 runInNewContext(UI_PREFERENCES_SCRIPT,{window,navigator:{language:"ru-RU"},document:{documentElement:root,getElementById:(id:string)=>id==="ui-language"?language:theme,querySelectorAll:()=>[]}});
 expect(root.lang).toBe("en");values.clear();events.storage({key:null,storageArea:{}});expect(root.lang).toBe("en");
 events.storage({key:null,storageArea:window.localStorage});expect(root.lang).toBe("ru");
});

it("shares Necromantis across Standard themed routes",()=>{
 for(const page of [DASHBOARD_HTML,setupHtml(true),manageHtml(true),setupHtml(false),manageHtml(false)]){
  for(const name of ["angelus","daimon","necromantis"])expect(page).toContain('<option value="'+name+'">');
  expect(page).toContain('--author-primary:#a3da79');
  expect(page).toContain('--author-secondary:#d5cdb0');
 }
});
it("checks all author theme token pairs and distinct ornaments",()=>{
 const lum=(hex:string)=>hex.match(/../g)!.map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
 for(const theme of ["angelus","daimon","necromantis"]){
  const block=UI_PREFERENCES_CSS.split(':root[data-theme="'+theme+'"]{')[1].split("}")[0];
  const colors=Object.fromEntries([...block.matchAll(/--author-([a-z-]+):#([0-9a-f]{6})/g)].map(m=>[m[1],m[2]]));
  for(const [a,b,min] of [["text","bg",4.5],["text","surface",4.5],["text","raised",4.5],["muted","surface",4.5],["primary","surface",4.5],["secondary","raised",4.5],["border","raised",3],["border","bg",3],["good","surface",4.5],["warn","surface",4.5],["error","surface",4.5],["action-ink","action",4.5]] as const){
   const pair=[lum(colors[a]),lum(colors[b])];expect((Math.max(...pair)+.05)/(Math.min(...pair)+.05)).toBeGreaterThanOrEqual(min);
  }
  expect(UI_PREFERENCES_CSS).toContain(':root[data-theme="'+theme+'"] .panel{background-image:url("data:image/svg+xml,');
 }
 expect(UI_PREFERENCES_CSS).toContain('--author-bg:#090709');
 expect(UI_PREFERENCES_CSS).toContain('--author-bg:#091b15');
 expect(UI_PREFERENCES_CSS).toContain('@media(forced-colors:active)');
});

it("links the Standard workspace to existing sections without introducing MCP requirements",()=>{
 const nav=DASHBOARD_HTML.match(/<nav class="workspace-nav"[^>]*>[\s\S]*?<\/nav>/)?.[0];
 expect(nav).toBeTruthy();
 expect(nav).toContain('data-ui-aria-label="Workspace navigation"');
 for(const id of ["access-title","project-center","details-panel","run-analysis","job-panel"]){
  expect(nav).toContain('href="#'+id+'"');expect(DASHBOARD_HTML).toContain('id="'+id+'"');
 }
 expect(nav).not.toContain('href="/connect/mcp"');
 expect(UI_PREFERENCES_CSS).toContain('main:has(#project-center:not([hidden]))');
 expect(UI_PREFERENCES_CSS).toContain('main:has(#details-panel:not([hidden]) #run-analysis:not([hidden]))');
 expect(UI_PREFERENCES_CSS).toContain('@media(min-width:1280px)');
});
