import { describe, expect, it } from "vitest";
import { DASHBOARD_HTML } from "../src/ui";
import { UI_TRANSLATIONS } from "../src/ui-preferences";

describe("browser dashboard security", () => {
  it("never calls a truncated diagnostic export complete",()=>{
    expect(DASHBOARD_HTML).toContain("data.response_truncated===true");
    expect(DASHBOARD_HTML).toContain("report.completeness.export_complete=complete&&returned===failed.length&&!partial");
  });
  it("renders untrusted API values only as text nodes", () => {
    expect(DASHBOARD_HTML).toContain("node.textContent=String(text)");
    expect(DASHBOARD_HTML).toContain("rawBox.textContent=JSON.stringify(data,null,2)");
    for (const sink of ["innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "eval(", "new Function"]) {
      expect(DASHBOARD_HTML).not.toContain(sink);
    }
  });

  it("does not persist the web token in browser storage or URL state", () => {
    expect(DASHBOARD_HTML).toContain('var token=""');
    expect(DASHBOARD_HTML).toContain('window.localStorage.setItem(themeKey,theme.value)');
    expect(DASHBOARD_HTML).not.toContain("localStorage.setItem(themeKey,token");
    for (const storageOrUrl of ["sessionStorage", "location.search", "location.hash"]) {
      expect(DASHBOARD_HTML).not.toContain(storageOrUrl);
    }
    expect(DASHBOARD_HTML).toContain("tokenInput.value");
    expect(DASHBOARD_HTML).toContain("tokenInput.value=\"\"");
  });

  it("loads registered projects and scopes dashboard reads to the selected project", () => {
    expect(DASHBOARD_HTML).toContain('id="project"');
    expect(DASHBOARD_HTML).toContain('request("/api/v1/projects")');
    expect(DASHBOARD_HTML).toContain('function scopeQuery(){return "project_id="+encodeURIComponent(currentProject)+"&connection_id="+encodeURIComponent(currentConnection);}');
    expect(DASHBOARD_HTML).not.toContain('request("/api/v1/status?"+scopeQuery())');
    expect(DASHBOARD_HTML).toContain('request("/api/v1/runs?limit=20&"+scopeQuery())');
    expect(DASHBOARD_HTML).toContain("run.commitMessage||run.branch||run.commitSha||run.id");
    expect(DASHBOARD_HTML).toContain('workflow.name||workflow.id?element("h3","",workflow.name||workflow.id):uiElement("h3","","Workflow")');
    expect(DASHBOARD_HTML).toContain('encodeURIComponent(run.id)+"?"+scope');
  });

  it("shows webhook event correlation results for the selected project and connection", () => {
    expect(DASHBOARD_HTML).toContain('id="events-panel"');
    expect(DASHBOARD_HTML).toContain('id="refresh-events"');
    expect(DASHBOARD_HTML).toContain('request("/api/v1/event-correlations?event_limit=20&run_limit=20&"+scopeQuery())');
    expect(DASHBOARD_HTML).toContain('entry.status==="candidate"?t("Candidate")');
    expect(DASHBOARD_HTML).toContain('entry.reason==="missing_revision"?"Webhook event has no commit revision.":"No recent run met the correlation criteria."');
    expect(DASHBOARD_HTML).toContain('eventsBox.replaceChildren(uiElement("p","status error",errorKey(error)))');
  });
  it("exports a bounded ChatGPT-ready report and only follows validated run UUIDs", () => {
    expect(DASHBOARD_HTML).toContain('id="export-report"');
    expect(DASHBOARD_HTML).toContain('read("/api/v1/report?run_limit=10&event_limit=20&after=0&"+scope)');
    expect(DASHBOARD_HTML).toContain('failed.slice(0,3)');
    expect(DASHBOARD_HTML).toContain('read("/api/v1/diagnostics/"+encodeURIComponent(run.id)+"?"+scope+"&mode=observed"+(profile==="intelligent"?"&analysis=rules-v1":""))');
    expect(DASHBOARD_HTML).toContain('report.completeness.diagnostics_included');
    expect(DASHBOARD_HTML).toContain('report.completeness.diagnostics_limited=failed.length>3');
    expect(DASHBOARD_HTML).toContain('exportPreview.textContent=result.serialized');
    expect(DASHBOARD_HTML).toContain('addEventListener("click",saveReviewedReport)');
    expect(DASHBOARD_HTML).toContain('value="summary"');
    expect(DASHBOARD_HTML).toContain('blob.size>600000');
    expect(DASHBOARD_HTML).toContain('new Blob([serialized],{type:"application/json"})');
    expect(DASHBOARD_HTML).toContain('URL.createObjectURL(blob)');
    expect(DASHBOARD_HTML).toContain('link.download="znect-ci-report-"');
    expect(DASHBOARD_HTML).toContain('requestReviewedJsonDownload(report.serialized,report.project)');
    expect(DASHBOARD_HTML).toContain('exportPreview.textContent!==report.serialized');
    expect(DASHBOARD_HTML).toContain('if(handedOff)discardExport()');
    expect(DASHBOARD_HTML).toContain('Browser download requested. Check the browser download manager; completion is not confirmed.');

    expect(DASHBOARD_HTML).toContain('eventsRequestId++;exportRequestId++');
    expect(DASHBOARD_HTML).not.toContain('window.open(item.endpoint)');
  });

  it("sends the token only in an authenticated same-origin GET without ambient credentials", () => {
    expect(DASHBOARD_HTML).toContain('method:"GET"');
    expect(DASHBOARD_HTML).toContain('Authorization:"Bearer "+token');
    expect(DASHBOARD_HTML).toContain('credentials:sessionActive?"same-origin":"omit"');
    expect(DASHBOARD_HTML).toContain('fetch(sessionActive?"/browser"+path:path');
    expect(DASHBOARD_HTML).toContain('redirect:"error"');
    expect(DASHBOARD_HTML).toContain('referrerPolicy:"no-referrer"');
    expect(DASHBOARD_HTML).toContain('cache:"no-store"');
  });
});

it("explains missing provider cursor without claiming a zero workflow count",()=>{
 expect(DASHBOARD_HTML).toContain('if(reason==="missing_cursor")');
 expect(DASHBOARD_HTML).toContain("CircleCI returned a list without the information needed to check whether more workflows exist. The bridge cannot confirm the total. Open this run in CircleCI to compare; retry later if needed.");
 expect(DASHBOARD_HTML).toContain("diagnostics_legacy_workflows_pagination: ");
});

it("describes byte-transfer verification and browser handoff without claiming provider or file completeness",()=>{
 const intro="Contains observed job log text, test results and artifact inventory. It does not prove complete provider-original logs or binary contents. Review report identity and coverage before sharing.",status="Report bytes verified. Browser download requested; completion is not confirmed. Review report identity and coverage before sharing.";
 expect(DASHBOARD_HTML).toContain(intro);
 expect(DASHBOARD_HTML).toContain(status);
 expect(DASHBOARD_HTML).not.toContain("Verified report passed to browser downloads. Review the file before sharing.");
 expect(UI_TRANSLATIONS[intro]).toBe("Содержит наблюдаемый текст журналов заданий, результаты тестов и каталог артефактов. Это не доказательство полноты исходных журналов провайдера или содержимого бинарных файлов. Проверьте идентичность и охват отчёта перед передачей.");
 expect(UI_TRANSLATIONS[status]).toBe("Байты отчёта проверены. Загрузка браузером запрошена; завершение не подтверждено. Проверьте идентичность и охват отчёта перед передачей.");
});
