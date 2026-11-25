import { describe,it,expect } from "vitest";
import { UI_TRANSLATIONS,UI_PREFERENCES_CSS,localizeStaticMarkup } from "../src/ui-preferences";
import { DASHBOARD_HTML } from "../src/ui";
describe("language and theme UI",()=>{
 it("marks fixed UI text without modifying raw script content",()=>{
  expect(localizeStaticMarkup('<button>Connect</button><option value="x">Summary — no logs</option>')).toContain('data-ui-text="Connect"');
  expect(localizeStaticMarkup('<option value="x">Summary — no logs</option>')).toBe('<option value="x" data-ui-text="Summary — no logs">Summary — no logs</option>');
  expect(UI_TRANSLATIONS["Job diagnostics"]).toBe("Диагностика задания");
  expect(DASHBOARD_HTML).toContain('id="ui-language"');expect(DASHBOARD_HTML).toContain('id="ui-theme"');
  expect(UI_PREFERENCES_CSS).toContain("prefers-reduced-motion");
  expect(DASHBOARD_HTML).toContain("jobOutput.textContent=JSON.stringify(data,null,2)");
 });
});
