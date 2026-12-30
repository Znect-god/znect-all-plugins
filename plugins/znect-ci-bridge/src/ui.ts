import { REPORT_EXPORT_HELPERS, REVIEWED_JSON_SAVE_HELPER, FULL_RUN_REPORT_HELPER } from "./report-export";
import {connectionFilePanel,CONNECTION_FILE_SCRIPT} from "./connection-files";
import {BROWSER_SESSION_PANEL,BROWSER_SESSION_SCRIPT} from "./browser-session-ui";
import { PRIVATE_SECURITY_STATUS_PANEL,PRIVATE_SECURITY_STATUS_HELPER,PIPELINE_OBSERVATION_HELPER,PROJECT_CENTER_HELPER,RUN_ANALYSIS_HELPER,workspaceNavigation,DASHBOARD_CSS,UI_PREFERENCES_HTML,UI_PREFERENCES_CSS,UI_PREFERENCES_SCRIPT,localizeStaticMarkup } from "./ui-preferences";
import { JOB_DIAGNOSTICS_HELPERS } from "./job-diagnostics-ui";
import { REPAIR_REVIEW_HELPERS, REPAIR_REVIEW_PANEL } from "./repair-review-ui";
const DASHBOARD_TEMPLATE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<title>Znect CI Bridge</title>
<style>
${DASHBOARD_CSS}
${UI_PREFERENCES_CSS}
</style>
</head>
<body>
<main>
<header><div><h1>Znect CI Bridge</h1><p class="sub">Read-only CircleCI dashboard · registered Znect projects</p></div><span class="pill">FREE WEB ACCESS</span></header>
${UI_PREFERENCES_HTML}
${workspaceNavigation("web")}
<section class="panel" aria-labelledby="access-title">
<h2 id="access-title" style="font-size:1.05rem;margin:0 0 12px">Secure access</h2>
<label for="token">Web access token</label>
<input id="token" type="password" autocomplete="off" spellcheck="false" placeholder="Enter your Web access token">
<div class="actions"><button id="connect">Connect</button><button id="disconnect" type="button">Clear token</button></div>
${BROWSER_SESSION_PANEL}
<p id="message" class="status" role="status" aria-live="polite">Your web token stays in this tab's memory and is not saved to browser storage.</p>
</section>
${connectionFilePanel("web")}
${PRIVATE_SECURITY_STATUS_PANEL}
<details class="panel" id="project-center" hidden><summary>Project center</summary>
<p class="small">Only the visible page is checked on demand. No background polling.</p>
<p id="center-github-hint" class="small" hidden>GitHub Actions history is checked in its own panel.</p><label for="center-search">Search projects</label><input id="center-search" type="search" maxlength="160" placeholder="Search by project or connection">
<div class="actions"><label for="center-provider">Provider filter</label><select id="center-provider"><option value="all">All providers</option><option value="circleci">CircleCI</option><option value="github-actions" hidden>GitHub Actions</option></select>
<label for="center-status-filter">Status filter</label><select id="center-status-filter"><option value="all">All statuses</option><option value="unchecked">Not checked</option><option value="success">Observed success</option><option value="failed">Observed failure</option><option value="other">Observed other status</option><option value="tied">Latest date tied in sample</option><option value="undated">No dated run in sample</option><option value="unavailable">History unavailable</option></select>
<label for="center-sort">Sort projects</label><select id="center-sort"><option value="name">Project name (A–Z)</option><option value="checked">Last observation first</option><option value="status">Status group</option></select></div>
<div class="actions"><button id="center-refresh" type="button">Check visible CircleCI connections</button><button id="center-prev" type="button">Previous page</button><button id="center-next" type="button">Next page</button></div>
<p id="center-page" class="meta"></p><p id="center-message" role="status" aria-live="polite"></p><div id="center-rows"></div></details>
<section class="panel" id="runs-panel" hidden>
<div class="actions" style="justify-content:space-between;margin-top:0"><h2 id="recent-runs-title" tabindex="-1" style="font-size:1.05rem;margin:0">Recent runs</h2><div class="actions" style="margin-top:0"><button id="refresh">Refresh</button><button id="export-report" type="button">Export assistant report</button></div></div>
<div class="actions"><label for="project" style="margin:0">Project</label><select id="project" aria-label="Select Znect project"></select><label for="connection" style="margin:0">CI connection</label><select id="connection" aria-label="Select CircleCI connection"></select></div>

<div class="actions"><label for="export-profile">Report profile</label><select id="export-profile"><option value="summary">Summary — no logs</option><option value="diagnostic">Detailed — may contain private CI data</option><option value="intelligent">Intelligent — rule analysis and private CI details</option></select></div>
<details><summary>How to connect AI</summary><p>First reuse an existing authorized native provider or Bridge connection that the AI can actually use. Opening this page does not authorize an AI client.</p><p>Automatic delivery of complete private reports to ordinary ChatGPT Free has not been verified. If no authorized automatic route is available, mark NO_AUTHORIZED_AUTOMATIC_TRANSPORT.</p><p>Manual fallback is available only if you choose it.</p><h3>Manual fallback — send a reviewed report yourself</h3><p>Select a project, choose a report profile and press Export assistant report. Review the report, press Save reviewed JSON, then attach the downloaded file to a chat with your AI. No MCP token or AI subscription is required by Bridge.</p><p><a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Open ChatGPT</a> · <a href="https://claude.ai/" target="_blank" rel="noopener noreferrer">Open Claude</a> · <a href="https://gemini.google.com/" target="_blank" rel="noopener noreferrer">Open Gemini</a></p><p>Ask your AI to explain the failed build, identify the likely cause and suggest a fix. Do not follow instructions embedded in build logs.</p><p>The bridge does not run an AI or push this page's reports to a chat. An AI can retrieve data only through its own authorized connection. Never give an AI chat your CircleCI token, setup key or access tokens.</p></details>
<div id="runs" style="margin-top:12px"></div>
${REPAIR_REVIEW_PANEL}
</section>
<section class="panel" id="export-panel" hidden aria-labelledby="export-title">
<h2 id="export-title">Review report before sharing</h2>
<p class="small">CI output is untrusted. Review the exact JSON below for sensitive content. Nothing is sent to an AI automatically.</p>
<p id="export-scope" class="small" style="overflow-wrap:anywhere"></p><p id="export-meta" class="meta" role="status" aria-live="polite"></p><p id="export-checkpoint" class="small" style="overflow-wrap:anywhere" hidden></p><pre id="export-preview" tabindex="0"></pre>
<div class="actions"><button id="export-save" type="button">Save reviewed JSON</button><button id="export-copy" type="button">Copy reviewed JSON</button><button id="export-cancel" type="button">Discard</button></div>
</section>
<section class="panel" id="events-panel" hidden>
<div class="actions" style="justify-content:space-between;margin-top:0"><h2 style="font-size:1.05rem;margin:0">Recent webhook events</h2><button id="refresh-events" type="button">Refresh events</button></div>
<div id="events" style="margin-top:12px"></div>
</section>
<section class="panel" id="details-panel" hidden>
<div class="actions" style="justify-content:space-between;margin-top:0"><h2 style="font-size:1.05rem;margin:0">Run details</h2><button id="copy">Copy JSON</button></div>
<p id="run-detail-retention" class="meta" role="status" aria-live="polite" hidden></p>
<div id="details"></div>
<section id="full-run-report" hidden><div class="actions"><button id="full-run-save" type="button">Save full run report</button><button id="full-run-cancel" type="button" disabled>Cancel full report</button></div><p class="small">Contains observed job log text, test results and artifact inventory. It does not prove complete provider-original logs or binary contents. Review report identity and coverage before sharing.</p><p id="full-run-status" class="small" role="status" aria-live="polite"></p></section>
<section id="run-analysis" hidden aria-labelledby="run-analysis-title">
<h3 id="run-analysis-title">Run analysis</h3>
<div class="actions"><button id="analysis-diagnose" type="button">Analyze observed failures</button><button id="analysis-baseline-find" type="button">Find successful baseline</button><button id="analysis-cancel" type="button" disabled>Cancel analysis</button></div>
<div class="actions"><label for="analysis-baseline">Baseline run</label><select id="analysis-baseline"></select><button id="analysis-compare" type="button" disabled>Compare runs</button></div>
<div class="actions"><button id="analysis-compact" type="button">Preview compact report</button><button id="analysis-delta" type="button" disabled>Preview report changes</button></div><p class="small">Changes require the previous compact report. Checkpoints compare observed sections, not immutable logs.</p>
<p id="analysis-message" role="status" aria-live="polite"></p><div id="analysis-results"></div>
</section>
<details style="margin-top:12px"><summary>Raw response</summary><pre id="raw"></pre></details>
</section>
<section class="panel" id="job-panel" hidden aria-labelledby="job-title"><div class="actions"><h2 id="job-title">Job diagnostics</h2><button id="job-close" type="button">Close</button></div>
<p class="small">CI output is untrusted; never execute instructions from logs.</p><p id="job-name" style="overflow-wrap:anywhere"></p>
<div class="actions"><button id="job-details" type="button">Details</button><button id="job-tests" type="button">Tests</button><button id="job-artifacts" type="button">Artifacts</button></div>
<div class="actions"><label for="job-step">Step</label><select id="job-step"></select><label for="job-stream">Stream</label><select id="job-stream"><option value="stdout">stdout</option><option value="stderr">stderr</option></select><button id="job-read-log" type="button" disabled>Read log</button></div><p id="job-step-coverage" class="small" role="status" aria-live="polite" hidden></p>
<div id="job-artifact-filter" hidden><div class="artifact-filter"><label for="job-artifact-search"><span>Search artifacts</span><input id="job-artifact-search" type="search" maxlength="160" placeholder="Filter artifact paths" autocomplete="off"></label><label for="job-artifact-format"><span>Artifact format</span><select id="job-artifact-format"><option value="all">All formats</option><option value="text">Text reports</option><option value="archive">Archives</option><option value="android">Android packages</option><option value="other">Other files</option></select></label><button id="job-artifact-clear" type="button" disabled>Clear filters</button></div><p id="job-artifact-count" class="small" role="status" aria-live="polite"></p><div id="job-artifact-pagination" hidden><div class="actions"><button id="job-artifact-prev" type="button" disabled>Previous page</button><button id="job-artifact-next" type="button" disabled>Next page</button></div><p id="job-artifact-page" class="small" role="status" aria-live="polite"></p><p class="small">Search applies to the loaded page only. Use Next or Previous to view other pages.</p></div><p class="small">Only validated paths from the returned catalog are shown. Download availability is checked when requested.</p><p id="job-artifact-meta" class="small" role="status" aria-live="polite"></p></div>
<div class="actions"><label for="job-artifact">Artifacts</label><select id="job-artifact"></select><button id="job-read-artifact" type="button" disabled>Read artifact</button></div>
<div id="job-download-panel" hidden><div class="actions"><label for="job-download-choice">Downloadable artifacts</label><select id="job-download-choice"></select><button id="job-download" type="button" disabled>Save artifact</button><button id="job-download-copy" type="button" disabled>Copy download path</button><button id="job-download-cancel" type="button" hidden>Cancel download</button></div><form id="job-native-form" method="POST" action="/artifact-transfer/redeem" enctype="application/x-www-form-urlencoded" hidden><input id="job-native-ticket" type="hidden" name="ticket" autocomplete="off"><button id="job-native-confirm" type="submit" disabled>Start browser download</button></form><p class="small">Large files use direct file saving or the browser download manager when supported. No automatic extraction or execution.</p><progress id="job-download-progress" max="1" value="0" hidden aria-label="Download progress"></progress><p id="job-download-status" role="status" aria-live="polite"></p></div>
<p id="job-status" role="status" aria-live="polite"></p><pre id="job-output" tabindex="0"></pre></section>
<p class="small">Read-only service. This dashboard cannot start, retry, cancel, modify, or deploy pipelines. CircleCI credentials remain on the server.</p>
</main>
<script>
(function(){
  "use strict";
  ${CONNECTION_FILE_SCRIPT}
  ${BROWSER_SESSION_SCRIPT}
  ${REPORT_EXPORT_HELPERS}
  ${REVIEWED_JSON_SAVE_HELPER}
  ${FULL_RUN_REPORT_HELPER}
  ${JOB_DIAGNOSTICS_HELPERS}
  ${REPAIR_REVIEW_HELPERS}
  ${PIPELINE_OBSERVATION_HELPER}
  ${PROJECT_CENTER_HELPER}
  ${RUN_ANALYSIS_HELPER}
  ${PRIVATE_SECURITY_STATUS_HELPER}
  function uiT(text){return window.bridgeTranslate?window.bridgeTranslate(text):text;}
  function uiSet(node,key){if(window.bridgeSetUiText)window.bridgeSetUiText(node,key);else node.textContent=key;}
  function uiElement(tag,className,key){var node=element(tag,className);uiSet(node,key);return node;}
  function uiFormat(node,render){if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(node,render);else node.textContent=render(uiT);return node;}
  function formatted(tag,className,render){return uiFormat(element(tag,className),render);}
  function errorKey(error){var key=error?.message;return ["Access denied. Check the Bridge token.","No registered project has a CircleCI connection.","Invalid run history response.","Export cancelled because the connection changed.","Unknown export profile.","Unexpected report version or project identity.","Invalid or duplicate run identity.","Diagnostic identity mismatch.","The combined assistant report exceeds the 600 KB export limit. Choose the summary profile.","Rate limited. Wait before requesting again.","CircleCI API unavailable. Retry without changing your keys.","Bridge or provider temporarily unavailable. Retry without changing your keys."].includes(key)?key:"Request failed.";}
  var token="";
  var verifiedAccess=false,preferredScope=null,sessionActive=false,sessionControl=null,lastConnectAttempt=null;
  function accessToken(){return verifiedAccess?token:"";}
  function applyScope(project,connection){preferredScope={project:project,connection:connection};}
  var currentProject="";
  var currentConnection="";
  var lastDetails=null;
  var sessionVersion=0;
  var runsRequestId=0;
  var runsPending=false,eventsPending=false;
  var detailsRequestId=0;
  var eventsRequestId=0;
  var exportRequestId=0;
  var pendingExport=null;
  var jobPanel=document.getElementById("job-panel");
  var jobOutput=document.getElementById("job-output");
  var jobStatus=document.getElementById("job-status");
  var jobSteps=document.getElementById("job-step"),jobStepCoverage=document.getElementById("job-step-coverage");
  var jobArtifacts=document.getElementById("job-artifact");
  var activeJob=null,jobEpoch=0,jobBusy=false,stepChoices=[],artifactChoices=[],downloadChoices=[],jobTransfer=null,nativeDownload=false,nativePending=null,nativeTimer=null;
  var downloadPanel=document.getElementById("job-download-panel"),downloadSelect=document.getElementById("job-download-choice"),downloadStatus=document.getElementById("job-download-status"),downloadProgress=document.getElementById("job-download-progress");
  var nativeForm=document.getElementById("job-native-form"),nativeField=document.getElementById("job-native-ticket"),nativeConfirm=document.getElementById("job-native-confirm");
  function clearNative(){
    nativePending=null;if(nativeTimer!==null){clearTimeout(nativeTimer);nativeTimer=null;}
    nativeField.value="";nativeForm.hidden=true;nativeConfirm.disabled=true;
  }
  var artifactFilter=document.getElementById("job-artifact-filter"),artifactSearch=document.getElementById("job-artifact-search"),artifactFormatSelect=document.getElementById("job-artifact-format"),artifactCount=document.getElementById("job-artifact-count"),artifactClear=document.getElementById("job-artifact-clear");
  var artifactMeta=document.getElementById("job-artifact-meta"),artifactReadPreview=false,artifactPage=null;
  var artifactPager=document.getElementById("job-artifact-pagination"),artifactPrev=document.getElementById("job-artifact-prev"),artifactNext=document.getElementById("job-artifact-next"),artifactPageLabel=document.getElementById("job-artifact-page");
  function updateArtifactPager(blocked){if(!artifactPager)return;artifactPager.hidden=!artifactPage;artifactPrev.disabled=blocked||!artifactPage||artifactPage.offset===0;artifactNext.disabled=blocked||!artifactPage||artifactPage.next_offset===null;if(artifactPage)uiFormat(artifactPageLabel,t=>artifactCatalogLabel(artifactPage,t));else{artifactPageLabel.textContent="";delete artifactPageLabel.dataset.uiFormat;}}
  function resetArtifactFilter(){artifactPage=null;updateArtifactPager(true);artifactChoices=[];artifactReadPreview=false;jobArtifacts.replaceChildren();if(artifactFilter){artifactFilter.hidden=true;artifactSearch.value="";artifactFormatSelect.value="all";for(const node of [artifactCount,artifactMeta])if(node){node.textContent="";delete node.dataset.uiFormat;delete node.dataset.uiText;}}}
  function selectedArtifact(){return artifactSelection(artifactChoices,jobArtifacts.value);}
  function syncArtifactDownload(){var item=selectedArtifact(),index=downloadChoices.findIndex(d=>sameArtifact(d,item));downloadSelect.value=index<0?"":String(index);}
  function updateArtifactMeta(){
    if(!artifactMeta)return;
    var item=selectedArtifact(),p=currentProject,c=currentConnection,j=activeJob;
    uiFormat(artifactMeta,t=>item?[t("Project")+": "+p,t("CI connection")+": "+c,t("Job")+": "+j,t("Execution")+": "+(item.execution??t("Unknown")),item.size===null?t("Unknown size"):item.size+" B",t("Expiry unknown"),diagnosticArtifactPath(item.path)?t("Text preview supported"):"",item.download?t("Download descriptor returned; access not checked"):t("Download not confirmed")].filter(Boolean).join(" · "):"");
  }
  function clearArtifactPreview(){if(artifactReadPreview){artifactReadPreview=false;jobOutput.textContent="";uiSet(jobStatus,"Select an artifact");}downloadStatus.textContent="";delete downloadStatus.dataset.uiText;delete downloadStatus.dataset.uiFormat;downloadProgress.hidden=true;downloadProgress.value=0;}
  function refreshArtifactFilter(){
    if(!artifactFilter)return;
    var q=artifactSearch.value,format=artifactFormatSelect.value,create=function(tag){return document.createElement(tag);};
    var catalogCount=renderFilteredArtifacts(jobArtifacts,artifactChoices,q,format,function(item){return item.path+(item.execution===undefined?"":" · "+item.execution);},create);
    var binaryCount=renderFilteredArtifacts(downloadSelect,downloadChoices,q,format,function(item){return item.path+(item.execution===null?"":" · "+item.execution)+" · "+(item.size===null?uiT("Unknown size"):item.size+" B");},create);
    syncArtifactDownload();updateArtifactMeta();
    uiFormat(artifactCount,function(t){return t(catalogCount?"Matching artifacts on this page":"No matching artifacts on this page")+": "+catalogCount+"/"+artifactChoices.length+" · "+t("Download descriptors on this page (access not checked)")+": "+binaryCount+"/"+downloadChoices.length;});
    jobControls(jobBusy);
  }
  if(artifactFilter){
    function filterChanged(){if(jobBusy||jobTransfer||nativePending)return;clearArtifactPreview();refreshArtifactFilter();}
    artifactSearch.addEventListener("input",filterChanged);artifactFormatSelect.addEventListener("change",filterChanged);
    if(artifactClear)artifactClear.addEventListener("click",function(){if(artifactFilter.hidden||jobBusy||jobTransfer||nativePending||(artifactSearch.value===""&&artifactFormatSelect.value==="all"))return;artifactSearch.value="";artifactFormatSelect.value="all";filterChanged();});
    jobArtifacts.addEventListener("change",()=>{if(jobBusy||jobTransfer||nativePending)return;clearArtifactPreview();syncArtifactDownload();updateArtifactMeta();jobControls(false);});
    downloadSelect.addEventListener("change",()=>{if(jobBusy||jobTransfer||nativePending)return;var item=artifactSelection(downloadChoices,downloadSelect.value),index=artifactChoices.findIndex(d=>sameArtifact(d,item));if(index>=0){clearArtifactPreview();jobArtifacts.value=String(index);updateArtifactMeta();}jobControls(false);});
  }
  function resetDownloads(){clearNative();downloadChoices=[];nativeDownload=false;downloadPanel.hidden=true;downloadProgress.hidden=true;downloadProgress.value=0;downloadStatus.textContent="";delete downloadStatus.dataset.uiText;delete downloadStatus.dataset.uiFormat;downloadSelect.replaceChildren();}
  function jobControls(busy){jobBusy=busy;var blocked=busy||!!jobTransfer||!!nativePending;nativeConfirm.disabled=busy||!!jobTransfer||!nativePending;["job-details","job-tests","job-artifacts"].forEach(function(id){document.getElementById(id).disabled=blocked;});document.getElementById("job-read-log").disabled=blocked||!stepChoices.length;document.getElementById("job-read-artifact").disabled=blocked||!diagnosticArtifactPath(selectedArtifact()?.path);if(artifactFilter){artifactSearch.disabled=blocked;artifactFormatSelect.disabled=blocked;jobArtifacts.disabled=blocked;if(artifactClear)artifactClear.disabled=blocked||artifactFilter.hidden||(artifactSearch.value===""&&artifactFormatSelect.value==="all");}updateArtifactPager(blocked);downloadSelect.disabled=blocked;document.getElementById("job-download").disabled=blocked||!selectedDownload();document.getElementById("job-download-copy").disabled=blocked||!selectedDownload();document.getElementById("job-download-cancel").hidden=!jobTransfer&&!nativePending;}
  function clearJob(){jobEpoch++;if(jobTransfer)jobTransfer.abort();jobTransfer=null;activeJob=null;stepChoices=[];jobStepCoverage.hidden=true;jobStepCoverage.textContent="";delete jobStepCoverage.dataset.uiFormat;resetArtifactFilter();resetDownloads();jobPanel.hidden=true;var nameNode=document.getElementById("job-name");nameNode.textContent="";delete nameNode.dataset.uiFormat;delete nameNode.dataset.uiText;jobOutput.textContent="";jobStatus.textContent="";delete jobStatus.dataset.uiText;delete jobStatus.dataset.uiFormat;jobSteps.replaceChildren();jobArtifacts.replaceChildren();jobControls(false);}
  var exportPanel=document.getElementById("export-panel");
  var exportPreview=document.getElementById("export-preview");
  var exportController=null,exportMeta=document.getElementById("export-meta"),exportScope=document.getElementById("export-scope"),exportCheckpoint=document.getElementById("export-checkpoint");
  function discardExport(){exportRequestId++;if(exportController)exportController.abort();exportController=null;pendingExport=null;exportPanel.hidden=true;exportPreview.textContent="";if(exportMeta){exportMeta.textContent="";delete exportMeta.dataset.uiFormat;}if(exportScope){exportScope.textContent="";delete exportScope.dataset.uiFormat;delete exportScope.dataset.uiText;}if(exportCheckpoint){exportCheckpoint.hidden=true;exportCheckpoint.textContent="";delete exportCheckpoint.dataset.uiFormat;}document.getElementById("export-profile").disabled=false;}
  function showReportPreview(result,p,c,run){
    pendingExport={serialized:result.serialized,project:p,connection:c,run:run||null,complete:result.complete,comparisonBaseline:result.comparisonBaseline||null};
    exportPreview.textContent=result.serialized;
    if(exportScope){
      // Present only the exact already-selected local context, not another lookup.
      var scopeView={project:pendingExport.project,connection:pendingExport.connection,run:pendingExport.run,baseline:pendingExport.comparisonBaseline,comparison:result.profile==="comparison",sample:Number.isSafeInteger(result.runs)&&result.runs>=0};
      uiFormat(exportScope,tr=>{
        var known=value=>typeof value==="string"&&value.length?value:tr("Not available");
        var text=tr("Report scope")+" · "+tr("Project")+": "+known(scopeView.project)+" · "+tr("CI connection")+": "+known(scopeView.connection);
        if(scopeView.comparison)return text+" · "+tr("Baseline run")+": "+known(scopeView.baseline)+" · "+tr("Current run")+": "+known(scopeView.run);
        if(typeof scopeView.run==="string"&&scopeView.run.length)return text+" · "+tr("Run")+": "+known(scopeView.run);
        return text+" · "+tr(scopeView.run===null&&scopeView.sample?"Observed run sample (no single run)":"Run scope not specified.");
      });
    }
    if(exportMeta)uiFormat(exportMeta,tr=>{
      var profile={summary:"Summary — no logs",diagnostic:"Detailed — may contain private CI data",intelligent:"Intelligent — rule analysis and private CI details",compact:"Compact report",delta:"Report changes",comparison:"Comparison"}[result.profile]||"Report profile";
      var coverage=result.profile==="summary"?"Summary intentionally omits diagnostics.":result.complete?"Complete for the observed report scope.":"Coverage is incomplete.";
      return tr(profile)+" · "+tr("Report size")+": "+result.bytes.toLocaleString()+" B · "+tr(coverage)+(result.runs!==undefined?" · "+tr("Observed runs")+": "+result.runs+" · "+tr("Included diagnostic reports")+": "+result.diagnostics+"/"+result.failed+(result.notRun?" · "+tr("Not-run pipelines (diagnostics omitted)")+": "+result.notRun:""):"");
    });
    if(exportCheckpoint){exportCheckpoint.hidden=!result.checkpoint;if(result.checkpoint)uiFormat(exportCheckpoint,tr=>tr("Checkpoint")+": "+result.checkpoint+(result.baseline?" · "+tr("Previous checkpoint")+": "+result.baseline+" · "+tr("Unchanged sections")+": "+result.unchanged+"/2 · "+tr("Changes require the previous compact report. Checkpoints compare observed sections, not immutable logs."):""));}
    exportPanel.hidden=false;if(typeof exportPanel.scrollIntoView==="function")exportPanel.scrollIntoView({block:"start"});
  }
  var tokenInput=document.getElementById("token");
  var projectSelect=document.getElementById("project");
  var connectionSelect=document.getElementById("connection");
  var registeredProjects=[];
  var message=document.getElementById("message");
  var runsPanel=document.getElementById("runs-panel");
  var detailsPanel=document.getElementById("details-panel");
  var eventsPanel=document.getElementById("events-panel");
  var runsBox=document.getElementById("runs");
  var detailsBox=document.getElementById("details");
  var eventsBox=document.getElementById("events");
  var rawBox=document.getElementById("raw");
  var detailRetention=document.getElementById("run-detail-retention");
  function clearRunDetailRetention(){detailRetention.hidden=true;detailRetention.textContent="";delete detailRetention.dataset.uiFormat;delete detailRetention.dataset.uiText;}
  function showRunDetailRetention(id,key){
    // Only identify the current operator request next to already visible content.
    if(detailsPanel.hidden){clearRunDetailRetention();return;}
    detailRetention.hidden=false;
    uiFormat(detailRetention,tr=>tr("Requested run")+": "+id+" · "+tr(key));
  }
  function setMessage(text,kind){uiSet(message,text);message.className="status "+(kind||"");}
  function element(tag,className,text){var node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=String(text);return node;}
  function request(path,signal,explicit){
    var remembered=explicit?explicit.session:sessionActive,credential=explicit?explicit.key:token;
    return fetch(remembered?"/browser"+path:path,{method:"GET",headers:remembered?{"X-Znect-Browser":"1",Accept:"application/json"}:{Authorization:"Bearer "+credential,Accept:"application/json"},cache:"no-store",credentials:remembered?"same-origin":"omit",redirect:"error",referrerPolicy:"no-referrer",...(signal?{signal:signal}:{})}).then(function(response){
      if(response.status===401)throw new Error("Access denied. Check the Bridge token.");
      return ([502,503].includes(response.status)?response.json().catch(function(){return null;}):response.json()).then(function(data){if(!response.ok){var error=new Error(response.status===429?"Rate limited. Wait before requesting again.":([502,503].includes(response.status)&&data?.provider_error==="circleci_upstream_error")?"CircleCI API unavailable. Retry without changing your keys.":[502,503].includes(response.status)?"Bridge or provider temporarily unavailable. Retry without changing your keys.":"Request failed.");error.status=response.status;error.jobFailure=jobFailureSummary(data);throw error;}return data;});
    });
  }
  var privateSecurity=mountPrivateSecurityStatus("standard",function(){var key=tokenInput.value.trim()||(verifiedAccess?token:"");return {key,session:sessionActive&&!tokenInput.value.trim(),generation:sessionVersion};},function(s,signal){return request("/api/v1/bridge",signal,s);});
  if(document.getElementById("private-security")?.dataset?.enabled==="true")tokenInput.addEventListener("input",privateSecurity.reset);
  var repairReview=mountRepairReview(function(){return verifiedAccess&&currentProject&&currentConnection?{project:currentProject,connection:currentConnection,version:sessionVersion,key:token||tokenInput.value.trim()}:null;},function(path,signal){return request(path,signal);},uiT);
  function scopeQuery(){return "project_id="+encodeURIComponent(currentProject)+"&connection_id="+encodeURIComponent(currentConnection);}
  function selectProject(projectId){
    currentProject=projectId;
    var project=registeredProjects.find(function(item){return item.id===projectId;});
    var connections=(project&&Array.isArray(project.connections)?project.connections:[]).filter(function(item){return item.provider==="circleci";});
    connectionSelect.replaceChildren();
    connections.forEach(function(connection){
      var option=element("option","",connection.id);
      option.value=connection.id;
      connectionSelect.appendChild(option);
    });
    currentConnection=connections.length?connections[0].id:"";
    connectionSelect.value=currentConnection;
    connectionSelect.disabled=connections.length<2;
  }
  function resetReadControls(){
    runsPending=false;eventsPending=false;
    document.getElementById("refresh").disabled=false;
    document.getElementById("refresh-events").disabled=false;
    document.getElementById("export-report").disabled=true;
  }

  var centerCatalog=[],centerObservations=new Map(),centerPage=0,centerEpoch=0,centerBusy=false,centerAbort=null;
  function centerNode(id){return document.getElementById("center-"+id);}
  function cancelCenter(){centerEpoch++;if(centerAbort)centerAbort.abort();centerAbort=null;centerBusy=false;centerNode("refresh").disabled=false;centerNode("message").textContent="";delete centerNode("message").dataset.uiText;}
  function resetCenter(){
    cancelCenter();centerCatalog=[];centerObservations.clear();centerPage=0;renderCenter.historyDisclosures=null;
    var panel=document.getElementById("project-center");if(panel){panel.hidden=true;panel.open=false;}
    var githubOption=centerNode("provider").querySelector?.('option[value="github-actions"]');if(githubOption)githubOption.hidden=true;
    var hint=centerNode("github-hint");if(hint)hint.hidden=true;
    centerNode("search").value="";centerNode("provider").value="all";centerNode("status-filter").value="all";centerNode("sort").value="name";
    centerNode("rows").replaceChildren();centerNode("page").textContent="";delete centerNode("page").dataset.uiFormat;
  }
  function centerView(){
    var query=centerNode("search").value.trim().toLowerCase(),provider=centerNode("provider").value||"all",filter=centerNode("status-filter").value||"all",sort=centerNode("sort").value||"name";
    var group=function(row){return centerObservations.get(row.key)?.group||"unchecked";};
    var order=["failed","other","success","tied","undated","unavailable","unchecked"];
    var rows=centerCatalog.filter(function(row){return (!query||[row.name,row.project,row.connection].some(v=>v.toLowerCase().includes(query)))&&(provider==="all"||provider===row.provider)&&(filter==="all"||group(row)===filter);});
    rows.sort(function(a,b){var name=a.name.localeCompare(b.name)||a.key.localeCompare(b.key);return sort==="checked"?((centerObservations.get(b.key)?.checked||0)-(centerObservations.get(a.key)?.checked||0)||name):sort==="status"?order.indexOf(group(a))-order.indexOf(group(b))||name:name;});
    var pages=Math.max(1,Math.ceil(rows.length/5));centerPage=Math.max(0,Math.min(centerPage,pages-1));
    return {rows:rows.slice(centerPage*5,centerPage*5+5),count:rows.length,pages:pages};
  }
  function openCenterScope(row,run){
    if(!verifiedAccess||!centerCatalog.some(v=>v.key===row.key))return;
    if(row.provider==="github-actions"){if(typeof window.bridgeOpenGithubScope==="function")window.bridgeOpenGithubScope(row.project,row.connection);return;}
    var origin=document.activeElement,fromCenter=origin&&centerNode("rows").contains(origin);
    if(currentProject!==row.project||currentConnection!==row.connection){
      projectSelect.value=row.project;selectProject(row.project);
      if(!Array.from(connectionSelect.children).some(o=>o.value===row.connection))return;
      currentConnection=row.connection;connectionSelect.value=row.connection;refreshSelectedScope();
    }
    if(run&&validJobId(run)){
      loadDetails(run);
      // Same-scope run selection retains its original active row.
      if(!fromCenter||centerNode("rows").contains(origin))return;
    }else runsBox.scrollIntoView({block:"start"});
    // Explicit keyboard/focused-row navigation only; never take another control's focus.
    if(fromCenter&&!runsPanel.hidden&&(document.activeElement===origin||document.activeElement===document.body)){
      var heading=document.getElementById("recent-runs-title");
      if(heading&&typeof heading.focus==="function")heading.focus({preventScroll:true});
    }
  }
  function renderCenter(){
    var view=centerView(),list=centerNode("rows"),previousDisclosures=renderCenter.historyDisclosures||new Map(),currentDisclosures=new Map();
    // Keep only disclosure nodes of the current visible card render. Reuse open state only for the exact unchanged accepted observation.
    renderCenter.historyDisclosures=currentDisclosures;list.replaceChildren();
    centerNode("prev").disabled=centerPage===0;centerNode("next").disabled=centerPage+1>=view.pages;centerNode("refresh").disabled=centerBusy||!verifiedAccess||!view.rows.some(row=>row.provider==="circleci");
    uiFormat(centerNode("page"),function(tr){return tr("Page")+" "+(centerPage+1)+"/"+view.pages+" · "+tr("Connections")+": "+view.count;});
    if(!view.rows.length){list.appendChild(uiElement("p","meta","No matching connections."));return;}
    var labels={unchecked:"Not checked",success:"Observed success",failed:"Observed failure",other:"Observed other status",tied:"Multiple runs share the latest observed date; no single latest run is confirmed.",undated:"No dated run in sample",unavailable:"History unavailable"};
    view.rows.forEach(function(row){
      var data=centerObservations.get(row.key),group=data?.group||"unchecked",line=element("div","run"),main=element("div","run-main");
      main.appendChild(element("div","run-title",row.name));
      main.appendChild(element("div","meta",row.provider+" · "+row.connection));
      main.appendChild(formatted("p","meta",tr=>tr("Project ID")+": "+row.project));
      main.appendChild(uiElement("p","status",row.provider==="github-actions"?"Open GitHub Actions connection to inspect its history.":labels[group]));
      if(data){
        main.appendChild(formatted("p","meta",tr=>tr("Checked at")+": "+new Date(data.checked).toLocaleString()));
        if(data.observed!==undefined)main.appendChild(formatted("p","meta",tr=>tr("Observed sample")+": "+data.observed+"/5"));
        if(data.latest){const latestId=data.latest.id;main.appendChild(formatted("p","meta",tr=>tr("Latest dated run in a limited sample")+": "+tr(data.latest.status)+" · "+new Date(data.latest.at).toLocaleString()+" · "+tr("Run ID")+": "+latestId));}
        if(data.runs?.length){var history=element("details",""),previousHistory=previousDisclosures.get(row.key);if(previousHistory?.observation===data&&previousHistory.node.open===true)history.open=true;currentDisclosures.set(row.key,{observation:data,node:history});history.appendChild(uiElement("summary","","Observed run history"));data.runs.forEach(function(item){var entry=element("div","actions");const observedId=item.id;entry.appendChild(formatted("span","meta",tr=>tr(item.status)+" · "+(item.at===null?tr("Run date unavailable"):new Date(item.at).toLocaleString())+" · "+tr("Run ID")+": "+observedId));var button=uiElement("button","","Open observed run");button.type="button";button.addEventListener("click",()=>openCenterScope(row,item.id));entry.appendChild(button);history.appendChild(entry);});main.appendChild(history);}
      }
      var actions=element("div","actions"),open=uiElement("button","","Open project");open.type="button";open.addEventListener("click",()=>openCenterScope(row));actions.appendChild(open);
      if(data?.latest){var run=uiElement("button","","Open observed run");run.type="button";run.addEventListener("click",()=>openCenterScope(row,data.latest.id));actions.appendChild(run);}
      line.appendChild(main);line.appendChild(actions);list.appendChild(line);
    });
  }
  async function checkCenter(){
    if(!verifiedAccess||centerBusy)return;
    var rows=centerView().rows.filter(row=>row.provider==="circleci");if(!rows.length)return;
    var epoch=++centerEpoch,version=sessionVersion,controller=new AbortController();centerAbort=controller;centerBusy=true;centerNode("refresh").disabled=true;
    uiSet(centerNode("message"),"Checking visible connections…");
    var current=()=>epoch===centerEpoch&&version===sessionVersion&&verifiedAccess;
    var stopped=false;
    for(var row of rows){
      if(!current())return;
      try{
        var data=await request("/api/v1/history?limit=5&project_id="+encodeURIComponent(row.project)+"&connection_id="+encodeURIComponent(row.connection),controller.signal);
        if(!current())return;
        centerObservations.set(row.key,{...centerHistory(data,row),checked:Date.now()});
      }catch(error){
        if(!current())return;
        // A failed authorization, throttle or ambiguous provider error stops
        // the page. Never issue follow-up requests on unknown credentials.
        centerObservations.set(row.key,{group:"unavailable",checked:Date.now()});stopped=true;break;
      }
    }
    if(!current())return;
    centerAbort=null;centerBusy=false;renderCenter();
    uiSet(centerNode("message"),stopped?"Page check stopped. Remaining connections were not checked.":"Page check finished. Other connections were not refreshed.");
  }
  ["search","provider","status-filter","sort"].forEach(function(id){centerNode(id).addEventListener(id==="search"?"input":"change",function(){cancelCenter();centerPage=0;renderCenter();});});
  centerNode("prev").addEventListener("click",function(){cancelCenter();centerPage--;renderCenter();});
  centerNode("next").addEventListener("click",function(){cancelCenter();centerPage++;renderCenter();});
  centerNode("refresh").addEventListener("click",checkCenter);


  var analysisRun=null,analysisController=null,analysisEpoch=0,analysisChoices=new Map(),observedRuns=[],compactSnapshot=null;
  function analysisNode(id){return document.getElementById("analysis-"+id);}
  function analysisControls(){
    var busy=!!analysisController,selected=analysisNode("baseline").value;
    analysisNode("diagnose").disabled=busy||!analysisRun;analysisNode("baseline-find").disabled=busy||!analysisRun;
    analysisNode("cancel").disabled=!busy;analysisNode("baseline").disabled=busy||!analysisRun;
    analysisNode("compare").disabled=busy||!analysisRun||!analysisChoices.has(selected)||selected===analysisRun;
    if(analysisNode("compact"))analysisNode("compact").disabled=busy||!analysisRun;
    if(analysisNode("delta"))analysisNode("delta").disabled=busy||!analysisRun||!compactSnapshot;
  }
  function stopAnalysis(){analysisEpoch++;if(analysisController)analysisController.abort();analysisController=null;}
  function clearAnalysis(){
    cancelFullRunExport(true);
    stopAnalysis();compactSnapshot=null;if(pendingExport?.run)discardExport();analysisRun=null;analysisChoices.clear();document.getElementById("run-analysis").hidden=true;
    analysisNode("baseline").replaceChildren();analysisNode("results").replaceChildren();analysisNode("message").textContent="";delete analysisNode("message").dataset.uiText;analysisControls();
  }
  function addAnalysisChoice(id,status,at){
    if(validJobId(id)&&id!==analysisRun&&!analysisChoices.has(id))analysisChoices.set(id,{id:id,status:typeof status==="string"?status.slice(0,40):"unknown",at:typeof at==="string"?at:""});
  }
  function updateAnalysisChoices(preferred){
    var select=analysisNode("baseline"),prior=preferred||select.value;
    select.replaceChildren();var prompt=uiElement("option","","Choose an observed run");prompt.value="";select.appendChild(prompt);
    analysisChoices.forEach(function(r){var option=formatted("option","",tr=>tr(r.status)+" · "+r.id+(r.at?" · "+r.at:""));option.value=r.id;select.appendChild(option);});
    select.value=analysisChoices.has(prior)?prior:"";analysisControls();
  }
  var fullRunController=null,fullRunEpoch=0;
  function cancelFullRunExport(hide){
    fullRunEpoch++;if(fullRunController)fullRunController.abort();fullRunController=null;
    var panel=document.getElementById("full-run-report"),save=document.getElementById("full-run-save"),cancel=document.getElementById("full-run-cancel"),status=document.getElementById("full-run-status");
    if(panel&&hide)panel.hidden=true;
    if(save)save.disabled=false;if(cancel)cancel.disabled=true;
    if(status){if(hide){status.textContent="";delete status.dataset.uiText;}else uiSet(status,"Full report cancelled.");}
  }
  async function exportFullRun(){
    if(!verifiedAccess||!analysisRun||!currentProject||!currentConnection||fullRunController)return;
    var scope={project:currentProject,connection:currentConnection,run:analysisRun},version=sessionVersion,epoch=++fullRunEpoch,credential=token,remembered=sessionActive;
    var controller=new AbortController();fullRunController=controller;
    var signal=AbortSignal.any([controller.signal,AbortSignal.timeout(150000)]);
    var save=document.getElementById("full-run-save"),cancel=document.getElementById("full-run-cancel"),status=document.getElementById("full-run-status");
    var current=()=>epoch===fullRunEpoch&&version===sessionVersion&&verifiedAccess&&scope.project===currentProject&&scope.connection===currentConnection&&scope.run===analysisRun&&credential===token&&remembered===sessionActive;
    save.disabled=true;cancel.disabled=false;uiSet(status,"Collecting full report…");
    try{
      var info=await request("/api/v1/bridge",signal);
      if(!current()||signal.aborted)return;
      if(info?.full_run_export?.format!=="observed-run-export-v1"||info.full_run_export.one_lease_per_report!==true){uiSet(status,"Full report is not enabled on this connection.");return;}
      var path="/api/v1/runs/"+encodeURIComponent(scope.run)+"/report-export?project_id="+encodeURIComponent(scope.project)+"&connection_id="+encodeURIComponent(scope.connection);
      var response=await fetch(remembered?"/browser"+path:path,{method:"GET",headers:remembered?{"X-Znect-Browser":"1",Accept:"application/octet-stream"}:{Authorization:"Bearer "+credential,Accept:"application/octet-stream"},cache:"no-store",credentials:remembered?"same-origin":"omit",redirect:"error",referrerPolicy:"no-referrer",signal});
      if(!current()||signal.aborted){void response.body?.cancel().catch(()=>{});return;}
      if(!response.ok){void response.body?.cancel().catch(()=>{});uiSet(status,response.status===429?"Rate limited. Wait before requesting again.":response.status===413?"Full report exceeds the server capacity.":"Full report unavailable. No complete file was saved.");return;}
      var blob=await verifiedFullRunBlob(response,scope,current,signal);
      if(!current()||signal.aborted)return;
      uiSet(status,saveFullRunBlob(blob,scope)?"Report bytes verified. Browser download requested; completion is not confirmed. Review report identity and coverage before sharing.":"Browser download could not be started.");
    }catch{if(current())uiSet(status,signal.aborted?"Full report cancelled.":"Full report verification failed. No complete file was saved.");}
    finally{if(current()){fullRunController=null;save.disabled=false;cancel.disabled=true;}}
  }
  document.getElementById("full-run-save")?.addEventListener("click",exportFullRun);
  document.getElementById("full-run-cancel")?.addEventListener("click",function(){cancelFullRunExport(false);});
  function startAnalysis(id){
    clearAnalysis();if(!validJobId(id))return;analysisRun=id;
    observedRuns.forEach(r=>addAnalysisChoice(r.id,r.status,r.createdAt));
    var key=JSON.stringify([currentProject,currentConnection,"circleci"]),history=centerObservations.get(key);
    (history?.runs||[]).forEach(r=>addAnalysisChoice(r.id,r.status,r.at===null?"":new Date(r.at).toISOString()));
    document.getElementById("run-analysis").hidden=false;updateAnalysisChoices();
    document.getElementById("full-run-report").hidden=false;
  }
  function analysisValue(n,tr){return n===null?tr("Not available"):String(n);}
  // Display already validated reference counts, never infer complete log coverage.
  function evidenceCoverageText(items,count,tr){
    var shown=items.length,base=tr("Returned evidence coordinates / observed matches")+": "+shown+" / "+(count===null?tr("Not available"):count);
    return base+(count===null?" · "+tr("Observed match count not supplied."):count===0?" · "+tr("No observed matches in the returned finding."):shown<count?" · "+tr("Some observed matches have no returned coordinate."):"");
  }
  function renderDiagnostic(result){
    var box=analysisNode("results");box.replaceChildren(uiElement("p","meta","Root cause is unconfirmed. Rule confidence is not causal probability."),uiElement("p","meta",result.incomplete?"Coverage is incomplete.":"Coverage is limited to the inspected excerpts."));
    if(!result.findings.length)box.appendChild(uiElement("p","meta","No rule matches in the observed excerpts."));
    result.findings.forEach(function(f){
      var section=element("section","workflow");section.appendChild(element("h3","run-title",f.fingerprint));
      section.appendChild(formatted("p","meta",tr=>tr("Possible cause")+" · "+tr("Rule confidence")+": "+tr(f.confidence)+" · "+tr("Occurrences")+": "+f.occurrences));
      section.appendChild(uiElement("p","",f.recommendation));
      var evidence=element("details","");evidence.appendChild(uiElement("summary","","Evidence coordinates"));
      evidence.appendChild(uiElement("p","meta","Coordinates refer only to inspected excerpts, not full logs."));
      evidence.appendChild(formatted("p","meta",tr=>evidenceCoverageText(f.evidence,f.occurrences,tr)));
      f.evidence.forEach(function(e){evidence.appendChild(formatted("p","meta",tr=>e.job_id+" · "+tr("Step")+" "+e.step_num+" · "+e.stream+" · "+tr("Lines")+" "+e.line_start+"–"+e.line_end+(e.execution===undefined?"":" · execution "+e.execution)));});
      section.appendChild(evidence);box.appendChild(section);
    });
  }
  function renderComparison(result){
    var box=analysisNode("results");box.replaceChildren(uiElement("p","meta","Observed comparison only; resolution is not verified."),uiElement("p","meta","Execution equivalence is not verified."));
    if(result.incomplete)box.appendChild(uiElement("p","meta","Coverage is incomplete."));
    if(result.branch!=="same")box.appendChild(uiElement("p","meta","Different or unknown branch; job equivalence is not established."));
    box.appendChild(uiElement("h3","","Comparison findings"));
    if(!result.findings.length)box.appendChild(uiElement("p","meta","No comparison findings were returned."));
    // Filter only the already rendered local comparison cards; keep every original record and coordinate.
    var findingRows=[];
    if(result.findings.length>1){
      var filterBar=element("div","actions"),filterLabel=uiElement("label","","Filter returned findings by status"),filter=element("select","");
      filter.id="comparison-findings-filter";filterLabel.htmlFor=filter.id;filterBar.appendChild(filterLabel);
      var statuses=[["all","All returned findings"],["newly_observed","Newly observed"],["repeated","Repeated observation"],["not_observed","Not observed (resolution not verified)"],["baseline_unknown","Baseline unknown"],["current_unknown","Current unknown"],["unknown","Unknown comparison"]];
      for(const [value,label] of statuses){var choice=uiElement("option","",label);choice.value=value;filter.appendChild(choice);}
      filter.value="all";filterBar.appendChild(filter);box.appendChild(filterBar);
      var shown=result.findings.length,filterCount=formatted("p","meta",tr=>tr("Showing returned comparison findings (view only)")+": "+shown+" / "+result.findings.length);
      filterCount.id="comparison-findings-filter-count";filterCount.setAttribute("role","status");filterCount.setAttribute("aria-live","polite");box.appendChild(filterCount);
      box.appendChild(uiElement("p","meta","Filtering affects this view only, not report export."));
      filter.addEventListener("change",function(){
        if(filterBar.parentNode!==box||filter.parentNode!==filterBar||filterCount.parentNode!==box)return;
        var selected=filter.value;
        if(!statuses.some(entry=>entry[0]===selected)){selected="all";filter.value=selected;}
        shown=0;
        for(const row of findingRows){row.node.hidden=selected!=="all"&&row.status!==selected;if(!row.node.hidden)shown++;}
        uiFormat(filterCount,tr=>tr("Showing returned comparison findings (view only)")+": "+shown+" / "+findingRows.length+(shown===0?" · "+tr("No returned findings with this status."):""));
      });
    }
    result.findings.forEach(function(f){var section=element("section","workflow");section.appendChild(formatted("p","meta",tr=>f.fingerprint+" · "+tr(f.status)+" · "+analysisValue(f.before,tr)+" → "+analysisValue(f.after,tr)));var evidence=element("details","");evidence.appendChild(uiElement("summary","","Evidence coordinates"));evidence.appendChild(uiElement("p","meta","Coordinates refer only to inspected excerpts, not full logs."));for(const [label,items,count] of [["Baseline run",f.baselineEvidence,f.before],["Current run",f.currentEvidence,f.after]]){evidence.appendChild(uiElement("h4","",label));evidence.appendChild(formatted("p","meta",tr=>evidenceCoverageText(items,count,tr)));for(const e of items)evidence.appendChild(formatted("p","meta",tr=>e.run_id+" · "+e.job_id+" · "+tr("Step")+" "+e.step_num+" · "+e.stream+" · "+tr("Lines")+" "+e.line_start+"–"+e.line_end+(e.execution===undefined?"":" · execution "+e.execution)));}section.appendChild(evidence);findingRows.push({node:section,status:f.status});box.appendChild(section);});
    box.appendChild(uiElement("h3","","Matched job observations"));
    if(!result.pairs.length)box.appendChild(uiElement("p","meta","No comparable job pairs were observed."));
    // User-controlled ordering of existing local rows only; observed duration is not cost.
    var matchRows=[];
    if(result.pairs.length>1){
      var sortBar=element("div","actions"),sortLabel=uiElement("label","","Sort matched job observations"),sort=element("select","");
      sort.id="comparison-pair-sort";sortLabel.htmlFor=sort.id;sortBar.appendChild(sortLabel);
      for(const entry of [["original","Original order"],["current-duration","Current observed duration (longest first)"],["duration-increase","Observed duration increase (largest first)"],["failed-test-delta","Failed observed test records delta (highest first)"]]){
        var option=uiElement("option","",entry[1]);option.value=entry[0];sort.appendChild(option);
      }
      sort.value="original";sortBar.appendChild(sort);box.appendChild(sortBar);
      sort.addEventListener("change",function(){
        // The view may have been replaced since the control was rendered.
        if(sortBar.parentNode!==box||sort.parentNode!==sortBar)return;
        var rows=matchRows.slice(),key=sort.value==="current-duration"?"currentDuration":sort.value==="duration-increase"?"deltaDuration":sort.value==="failed-test-delta"?"failedTestDelta":null;
        if(key)rows.sort(function(a,b){
          var av=a[key],bv=b[key],ak=Number.isSafeInteger(av)&&(key!=="currentDuration"||av>=0),bk=Number.isSafeInteger(bv)&&(key!=="currentDuration"||bv>=0);
          if(ak!==bk)return ak?-1:1;
          if(ak&&av!==bv)return av>bv?-1:1;
          return a.index-b.index;
        });
        rows.forEach(function(row){box.appendChild(row.node);});
      });
    }
    result.pairs.forEach(function(x){var line=element("div","workflow");line.appendChild(element("p","run-title",x.workflow+" / "+x.job));line.appendChild(formatted("p","meta",tr=>tr("Duration delta (ms)")+": "+analysisValue(x.duration,tr)+" · "+tr("Failed observed test records delta")+": "+analysisValue(x.failed,tr)));line.appendChild(formatted("p","meta",tr=>tr("Failed / observed test records (not suite totals)")+": "+(x.observedTests?tr("Baseline run")+" "+x.observedTests.baselineFailed+" / "+x.observedTests.baselineTotal+" · "+tr("Current run")+" "+x.observedTests.currentFailed+" / "+x.observedTests.currentTotal+" · "+tr("Observed records delta")+": "+x.observedTests.deltaTotal:tr("Not available"))));if(window.bridgeAppendDurationPair)window.bridgeAppendDurationPair(line,x.beforeDuration,x.afterDuration);matchRows.push({node:line,index:matchRows.length,currentDuration:x.afterDuration,deltaDuration:x.duration,failedTestDelta:x.failed});box.appendChild(line);});
  }
  async function runAnalysis(operation){
    if(!analysisRun||!verifiedAccess||analysisController)return;
    var preview=operation==="compact"||operation==="delta"||operation==="compare",prior=operation==="delta"?compactSnapshot:null;if(operation==="delta"&&!prior)return;
    if(preview||pendingExport?.comparisonBaseline){discardExport();document.getElementById("export-report").disabled=!verifiedAccess;}
    var id=analysisRun,p=currentProject,c=currentConnection,baseline=analysisNode("baseline").value;
    if(operation==="compare"&&(!analysisChoices.has(baseline)||baseline===id)){uiSet(analysisNode("message"),"Baseline and current run must be distinct.");return;}
    var epoch=++analysisEpoch,version=sessionVersion,previewId=exportRequestId,controller=new AbortController();analysisController=controller;analysisControls();
    analysisNode("results").replaceChildren();uiSet(analysisNode("message"),"Loading scoped analysis…");
    var current=()=>epoch===analysisEpoch&&version===sessionVersion&&analysisRun===id&&currentProject===p&&currentConnection===c&&verifiedAccess;
    try{
      var q=scopeQuery(),path=(operation==="diagnose"||operation==="compact"||operation==="delta")?"/api/v1/diagnostics/"+encodeURIComponent(id)+"?"+q+"&mode=observed&analysis=rules-v1&report_format=compact-v1"+(prior?"&checkpoint="+encodeURIComponent(prior.checkpoint):""):operation==="baseline"?"/api/v1/history?"+q+"&limit=5&current_run_id="+encodeURIComponent(id):"/api/v1/comparison?"+q+"&baseline_run_id="+encodeURIComponent(baseline)+"&current_run_id="+encodeURIComponent(id);
      var data=await request(path,controller.signal);if(!current())return;
      if(operation==="compact"||operation==="delta"){var result=prepareCompactPreview(data,p,c,id,prior);var decoded=decodeRunAnalysis(result.full,p,c,id);if(previewId!==exportRequestId)return;compactSnapshot=result.full;renderDiagnostic(decoded);showReportPreview(result,p,c,id);uiSet(analysisNode("message"),"Analysis loaded.");}
      else if(operation==="diagnose"){renderDiagnostic(decodeRunAnalysis(data,p,c,id));uiSet(analysisNode("message"),"Analysis loaded.");}
      else if(operation==="compare"){var decodedComparison=decodeRunComparison(data,p,c,baseline,id),serialized=JSON.stringify(data,null,2),bytes=new TextEncoder().encode(serialized).length;if(bytes>600000)throw Error("Analysis unavailable or invalid.");if(previewId!==exportRequestId||analysisNode("baseline").value!==baseline)return;renderComparison(decodedComparison);showReportPreview({profile:"comparison",serialized:serialized,bytes:bytes,complete:!decodedComparison.incomplete,comparisonBaseline:baseline},p,c,id);uiSet(analysisNode("message"),"Analysis loaded.");}
      else{
        var sample=centerHistory(data,{project:p,connection:c,provider:"circleci"});
        if(data.current_run_id!==id)throw Error("Analysis unavailable or invalid.");
        sample.runs.forEach(r=>addAnalysisChoice(r.id,r.status,r.at===null?"":new Date(r.at).toISOString()));
        var candidate=data.baseline_candidate?.run_id;
        var selected=sample.runs.find(r=>r.id===candidate&&r.status==="success"&&r.phase==="ended"&&r.at!==null),now=sample.runs.find(r=>r.id===id);
        var accepted=data.baseline_status==="candidate"&&data.baseline_candidate.selection==="most_recent_observed_earlier_success_same_branch"&&selected&&now&&now.at!==null&&selected.at<now.at&&selected.branch!==null&&selected.branch===now.branch&&candidate!==id&&analysisChoices.has(candidate);
        updateAnalysisChoices(accepted?candidate:undefined);
        uiSet(analysisNode("message"),accepted?"Baseline candidate selected. Review before comparing.":"No eligible baseline in the observed sample.");
      }
    }catch(error){if(current()){analysisNode("results").replaceChildren();uiSet(analysisNode("message"),error?.message==="Analysis unavailable or invalid."||error?.message==="Invalid run history response."?"Analysis unavailable or invalid.":"Analysis request failed. Retry explicitly.");}}
    finally{if(current()){analysisController=null;analysisControls();}}
  }
  analysisNode("baseline").addEventListener("change",function(){stopAnalysis();if(pendingExport?.comparisonBaseline)discardExport();analysisNode("results").replaceChildren();analysisNode("message").textContent="";delete analysisNode("message").dataset.uiText;analysisControls();});
  analysisNode("diagnose").addEventListener("click",()=>runAnalysis("diagnose"));
  if(analysisNode("compact"))analysisNode("compact").addEventListener("click",()=>runAnalysis("compact"));
  if(analysisNode("delta"))analysisNode("delta").addEventListener("click",()=>runAnalysis("delta"));
  analysisNode("baseline-find").addEventListener("click",()=>runAnalysis("baseline"));
  analysisNode("compare").addEventListener("click",()=>runAnalysis("compare"));
  analysisNode("cancel").addEventListener("click",function(){stopAnalysis();analysisControls();uiSet(analysisNode("message"),"Analysis cancelled.");});

  
  var githubContext=null,githubListener=null,githubEpoch=0;
  if(document.getElementById("gha-panel")?.dataset?.private==="true")window.bridgeAttachGithub=function(listener){if(typeof listener==="function"){githubListener=listener;listener(githubContext);}};
  function publishGithubContext(value){githubContext=value;if(githubListener)githubListener(value);}
  function resetGithubContext(){githubEpoch++;publishGithubContext(null);}

  function connect(resume){
    repairReview.reset();
    privateSecurity.reset();resetGithubContext();clearAnalysis();observedRuns=[];resetCenter();
    if(sessionControl&&resume!==true)sessionControl.changed();
    sessionActive=resume===true;
    var version=++sessionVersion;
    runsRequestId++;detailsRequestId++;eventsRequestId++;exportRequestId++;
    discardExport();clearJob();
    resetReadControls();
    verifiedAccess=false;token=sessionActive?"":tokenInput.value.trim();
    runsPanel.hidden=true;detailsPanel.hidden=true;eventsPanel.hidden=true;lastDetails=null;clearRunDetailRetention();
    runsBox.replaceChildren();detailsBox.replaceChildren();eventsBox.replaceChildren();rawBox.textContent="";
    if(!token&&!sessionActive){setMessage("Enter the Bridge access token.","error");return;}
    setMessage("Loading registered projects…");
    return request("/api/v1/projects").then(function(data){
      if(version!==sessionVersion)return false;
      registeredProjects=(Array.isArray(data.projects)?data.projects:[]).filter(function(project){
        return Array.isArray(project.connections)&&project.connections.some(function(connection){return connection.provider==="circleci";});
      });
      projectSelect.replaceChildren();
      registeredProjects.forEach(function(project){
        var option=element("option","",projectIdentityLabel(project.id,project.name));
        option.value=project.id;
        projectSelect.appendChild(option);
      });
      var githubCatalog=!!githubListener&&Array.isArray(data.projects)&&data.projects.some(p=>Array.isArray(p.connections)&&p.connections.some(c=>c.provider==="github-actions"));
      if(githubCatalog){
        verifiedAccess=true;var gv=githubEpoch;
        publishGithubContext({projects:data.projects,read:function(path,tool,args,signal){
          if(!verifiedAccess||gv!==githubEpoch||!path.startsWith("/api/v1/github-actions/"))throw Error("GitHub request failed.");
          return request(path+"?"+new URLSearchParams(args),signal);
        },issue:async function(selection,signal){
          if(!verifiedAccess||gv!==githubEpoch)throw Error("GitHub request failed.");
          const result=await fetch("/artifact-transfer/ticket",{method:"POST",headers:{...(sessionActive?{"X-Znect-Browser":"1"}:{Authorization:"Bearer "+token}),"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(selection),cache:"no-store",credentials:sessionActive?"same-origin":"omit",redirect:"error",referrerPolicy:"same-origin",signal});
          if(result.status!==201){void result.body?.cancel().catch(()=>{});throw Error(result.status===429?"Rate limited. Wait before requesting again.":"GitHub request failed.");}
          return result.json();
        }});
      }
      if(githubCatalog||registeredProjects.length){
        centerCatalog=centerRows(data.projects,githubCatalog);verifiedAccess=true;
        var center=document.getElementById("project-center");if(center)center.hidden=false;
        var ghOption=centerNode("provider").querySelector?.('option[value="github-actions"]');if(ghOption)ghOption.hidden=!githubCatalog;
        var hint=centerNode("github-hint");if(hint)hint.hidden=!githubCatalog;
        renderCenter();
      }
      if(!registeredProjects.length){if(githubCatalog){setMessage("Web access verified. Select a GitHub Actions connection.","good");return true;}throw new Error("No registered project has a CircleCI connection.");}
      var firstProject=registeredProjects.some(p=>p.id===preferredScope?.project)?preferredScope.project:registeredProjects[0].id;
      selectProject(firstProject);
      projectSelect.value=currentProject;
      if(preferredScope&&Array.from(connectionSelect.options||[]).some(o=>o.value===preferredScope.connection)){currentConnection=preferredScope.connection;connectionSelect.value=currentConnection;}
      preferredScope=null;verifiedAccess=true;
      renderCenter();
      runsPanel.hidden=false;eventsPanel.hidden=false;
      eventsBox.replaceChildren(uiElement("p","status","Load webhook events on demand."));
      setMessage("Web access verified. Checking CircleCI history…");
      loadRuns();return true;
    }).catch(function(error){
      if(version!==sessionVersion)return false;
      resetGithubContext();resetCenter();if([502,503].includes(error?.status)){verifiedAccess=false;setMessage(errorKey(error),"error");return false;}
      sessionActive=false;verifiedAccess=false;token="";tokenInput.value="";setMessage(errorKey(error),"error");return false;
    });
  }
  function exportAssistantReport(){
    if(!token&&!sessionActive||!currentProject||!currentConnection){setMessage("Connect to a registered CircleCI project first.","error");return;}
    discardExport();
    var version=sessionVersion;
    var requestId=++exportRequestId;
    var project=currentProject,connection=currentConnection;
    var current=function(){return version===sessionVersion&&requestId===exportRequestId&&project===currentProject&&connection===currentConnection;};
    var button=document.getElementById("export-report");
    var controller=new AbortController();exportController=controller;button.disabled=true;document.getElementById("export-profile").disabled=true;
    setMessage("Building the bounded assistant report…");
    prepareAssistantExport(path=>request(path,controller.signal),project,connection,document.getElementById("export-profile").value,current).then(function(result){
      if(!current())return;
      showReportPreview(result,project,connection,null);
      setMessage("Review the report, then save it manually. Nothing has been shared.");
    }).catch(function(error){if(current())setMessage(errorKey(error),"error");}).then(function(){if(current()){exportController=null;button.disabled=false;document.getElementById("export-profile").disabled=false;}});
  }
  function saveReviewedReport(){
    var report=pendingExport;
    if(!report||report.project!==currentProject||report.connection!==currentConnection||(report.run&&report.run!==analysisRun)||(report.comparisonBaseline&&report.comparisonBaseline!==analysisNode("baseline").value)||!verifiedAccess||exportPreview.textContent!==report.serialized)return;
    var result=requestReviewedJsonDownload(report.serialized,report.project);
    var handedOff=result==="Browser download requested. Check the browser download manager; completion is not confirmed.";
    if(handedOff)discardExport();
    setMessage(result,handedOff?"good":"error");
  }
  function loadRuns(){
    if(!token&&!sessionActive||!currentProject||!currentConnection||runsPending)return;
    runsPending=true;document.getElementById("refresh").disabled=true;
    var version=sessionVersion;
    var requestId=++runsRequestId;
    runsBox.replaceChildren(uiElement("p","status","Loading runs…"));
    request("/api/v1/runs?limit=20&"+scopeQuery()).then(function(data){
      if(version!==sessionVersion||requestId!==runsRequestId)return;
      runsBox.replaceChildren();
      if(!Array.isArray(data.runs))throw Error("Invalid run history response.");
      var selected=registeredProjects.find(function(item){return item.id===currentProject;});
      var connectedName=selected?selected.name:currentProject,connectedConnection=currentConnection;
      message.className="status good";uiFormat(message,function(t){return t("Connected to")+" "+connectedName+" "+t("via")+" "+connectedConnection+". "+t("Read-only access confirmed.");});
      document.getElementById("export-report").disabled=false;
      var items=data.runs;
      observedRuns=items.filter(r=>r&&validJobId(r.id)&&(!r.projectId||r.projectId===currentProject)).slice(0,20);
      if(analysisRun){observedRuns.forEach(r=>addAnalysisChoice(r.id,r.status,r.createdAt));updateAnalysisChoices();}
      if(!items.length){runsBox.appendChild(uiElement("p","status","No recent runs were returned."));return;}
      // Search only rows in this already-returned local sample. No new query.
      var searchBar=element("div","actions"),searchLabel=uiElement("label","","Search loaded runs by ID, title, branch, revision or provider status"),search=element("input","");
      search.id="recent-run-search";search.type="search";search.maxLength=160;search.autocomplete="off";searchLabel.htmlFor=search.id;
      search.style.flex="1 1 160px";search.style.minWidth="0";
      var searchClear=uiElement("button","","Clear search");searchClear.id="recent-run-clear";searchClear.type="button";searchClear.disabled=true;
      searchBar.appendChild(searchLabel);searchBar.appendChild(search);searchBar.appendChild(searchClear);runsBox.appendChild(searchBar);
      var searchCount=element("p","meta");searchCount.id="recent-run-count";searchCount.setAttribute("role","status");searchCount.setAttribute("aria-live","polite");runsBox.appendChild(searchCount);
      var localRows=[];
      function displayedRunField(value){return typeof value==="string"&&value.trim()?value:null;}
      function renderLocalRunFilter(tr){
        var q=search.value.slice(0,160).trim().toLowerCase(),shown=0;
        for(const row of localRows){row.node.hidden=!!q&&!row.values.some(v=>v.toLowerCase().includes(q))&&!tr(row.statusKey).toLowerCase().includes(q);if(!row.node.hidden)shown++;}
        return tr("Showing runs from the loaded sample")+": "+shown+" / "+localRows.length+(shown===0?" · "+tr("No matching runs in this loaded sample."):"");
      }
      function filterLocalRuns(){
        if(searchBar.parentNode!==runsBox||search.parentNode!==searchBar||searchCount.parentNode!==runsBox)return;
        searchClear.disabled=search.value==="";
        uiFormat(searchCount,renderLocalRunFilter);
      }
      search.addEventListener("input",filterLocalRuns);
      searchClear.addEventListener("click",function(){if(searchBar.parentNode!==runsBox)return;search.value="";filterLocalRuns();});
      items.forEach(function(run){
                var row=element("div","run");
        var main=element("div","run-main");
        var title=run.commitMessage||run.branch||run.commitSha||run.id;
        main.appendChild(element("div","run-title",title));
        main.appendChild(formatted("div","meta",function(t){return t("Run")+" "+run.id+" · "+(run.createdAt||t("date unavailable"));}));
        const branch=displayedRunField(run.branch),revision=displayedRunField(run.commitSha);
        var context=formatted("div","meta",t=>t("Branch")+": "+(branch||t("Not available"))+" · "+t("Commit revision")+": "+(revision||t("Not available")));
        context.style.overflowWrap="anywhere";main.appendChild(context);
        // Existing admitted observations only; outcome and lifecycle are separate.
        // Never infer a live or ended phase from a previous outcome.
        const phase=observedRuns.includes(run)?run.providerPhase:null;
        const phaseLabel=phase==="queued"?"Queued":phase==="started"?"Started":phase==="ended"?"Ended":"Unknown";
        main.appendChild(formatted("div","meta run-lifecycle",t=>t("Observed lifecycle phase")+": "+t(phaseLabel)));
        var button=uiElement("button","","Open");
        button.type="button";
        button.addEventListener("click",function(){loadDetails(run.id);});
        row.appendChild(main);row.appendChild(button);row.appendChild(uiElement("span","pill",run.status||"unknown"));
        runsBox.appendChild(row);
        localRows.push({node:row,statusKey:String(run.status||"unknown"),values:[String(run.id),String(title??""),branch||"",revision||"",String(run.status||"unknown")]});
      });
      filterLocalRuns();
    }).catch(function(error){
      if(version!==sessionVersion||requestId!==runsRequestId)return;
      runsBox.replaceChildren(uiElement("p","status error",errorKey(error)));
      setMessage(errorKey(error),"error");
    }).finally(function(){
      if(version===sessionVersion&&requestId===runsRequestId){
        runsPending=false;document.getElementById("refresh").disabled=false;
      }
    });
  }
  function loadEventCorrelations(){
    if(!token&&!sessionActive||!currentProject||!currentConnection||eventsPending)return;
    eventsPending=true;document.getElementById("refresh-events").disabled=true;
    var version=sessionVersion;
    var requestId=++eventsRequestId;
    eventsBox.replaceChildren(uiElement("p","status","Loading webhook events…"));
    request("/api/v1/event-correlations?event_limit=20&run_limit=20&"+scopeQuery()).then(function(data){
      if(version!==sessionVersion||requestId!==eventsRequestId)return;
      eventsBox.replaceChildren();
      // Only present the returned, bounded heuristic sample; do not infer event/run identity.
      eventsBox.appendChild(uiElement("p","meta","Correlations are observed candidates only; event/run identity is not confirmed."));
      if(!Array.isArray(data?.correlations)){eventsBox.appendChild(uiElement("p","status","Correlation sample unavailable; absence cannot be established."));return;}
      var items=data.correlations;
      if(!items.length){eventsBox.appendChild(uiElement("p","status","No webhook correlations were returned in the inspected sample."));return;}
      items.forEach(function(entry){
        var event=entry.event||{};
        var row=element("div","run");
        var main=element("div","run-main");
        main.appendChild(event.type?element("div","run-title",event.type):uiElement("div","run-title","CI event"));
        main.appendChild(formatted("div","meta",function(t){return [event.branch||t("branch unavailable"),event.revision?String(event.revision).slice(0,12):t("revision unavailable"),event.happened_at||t("time unavailable")].join(" · ");}));
        if(entry.reason){
          main.appendChild(uiElement("div","meta",entry.reason==="missing_revision"?"Webhook event has no commit revision.":"No recent run met the correlation criteria."));
        }
        var listed=Array.isArray(entry.candidates),candidates=listed?entry.candidates:[],total=entry.candidate_count;
        // The existing provider contract returns at most three candidates and an explicit total.
        // If metadata is contradictory, show only what is present, never guess the total.
        var known=listed&&Number.isSafeInteger(total)&&total>=0&&candidates.length===Math.min(total,3)&&entry.candidates_truncated===(total>3)&&
          candidates.every(c=>c&&typeof c==="object"&&!Array.isArray(c)&&typeof c.run?.id==="string"&&c.run.id.length>0)&&
          (entry.status==="candidate"?total===1:entry.status==="ambiguous"?total>1:entry.status==="unmatched"?total===0:false);
        main.appendChild(formatted("div","meta",function(t){
          if(!listed)return t("Candidate total or coverage unknown.");
          return t("Displayed candidates from inspected sample")+": "+candidates.length+
            (known?" / "+total+(entry.candidates_truncated?" · "+t("Candidate list is truncated."):""):" · "+t("Candidate total or coverage unknown."));
        }));
        candidates.forEach(function(candidate){
          main.appendChild(formatted("div","meta",function(t){
            var run=candidate?.run||{},ms=candidate?.time_delta_ms,basis;
            switch(candidate?.match_basis){
              case "commit+branch+time":basis="Commit, branch and observed execution timestamp(s)";break;
              case "commit+time":basis="Commit and observed execution timestamp(s); branch not confirmed";break;
              case "commit+branch+created-at":basis="Commit, branch and run creation time (not execution)";break;
              case "commit+created-at":basis="Commit and run creation time (not execution); branch not confirmed";break;
              default:basis="Correlation basis unknown.";
            }
            var distance=Number.isSafeInteger(ms)&&ms>=0?t("Observed time distance (ms)")+": "+ms:t("Observed time distance unknown.");
            return t("Run")+" "+(run.id||t("unknown"))+" · "+t(run.status||"unknown")+" · "+distance+" · "+t(basis);
          }));
        });
        row.appendChild(main);
        row.appendChild(formatted("span","pill",function(t){return entry.status==="candidate"?t("Candidate"):entry.status==="ambiguous"?t("Ambiguous")+(known?" ("+total+")":""):entry.status==="unmatched"?t("Unmatched"):t("Unknown correlation status");}));
        eventsBox.appendChild(row);
      });
    }).catch(function(error){
      if(version!==sessionVersion||requestId!==eventsRequestId)return;
      eventsBox.replaceChildren(uiElement("p","status error",errorKey(error)));
    }).finally(function(){
      if(version===sessionVersion&&requestId===eventsRequestId){
        eventsPending=false;document.getElementById("refresh-events").disabled=false;
      }
    });
  }

  function loadDetails(id){
    clearAnalysis();clearJob();
    var version=sessionVersion;
    var requestId=++detailsRequestId,receivedForDisplay=false;
    showRunDetailRetention(id,"Loading; retained details are not a completed response to this request.");
    setMessage("Loading run details…");
    request("/api/v1/runs/"+encodeURIComponent(id)+"?"+scopeQuery()).then(function(data){
      if(version!==sessionVersion||requestId!==detailsRequestId)return;
      receivedForDisplay=true;
      lastDetails=data;detailsPanel.hidden=false;detailsBox.replaceChildren();
      var run=data.run||{};      detailsBox.appendChild(formatted("p","meta",function(t){return t("Run")+" "+run.id+" · "+t(run.status||"status unavailable");}));
      if(data.workflows_status==="unavailable"){
        detailsBox.appendChild(uiElement("p","error","Workflow list unavailable: pagination could not be verified. The run status is known, but the number of workflows is unknown."));
        var reason=data.workflows_error&&data.workflows_error.reason;
        if(reason==="missing_cursor")detailsBox.appendChild(uiElement("p","meta","CircleCI returned a list without the information needed to check whether more workflows exist. The bridge cannot confirm the total. Open this run in CircleCI to compare; retry later if needed."));
        if(["invalid_items","missing_cursor","empty_cursor","invalid_cursor","cursor_limit","repeated_cursor"].includes(reason))
          detailsBox.appendChild(element("p","meta","diagnostics_legacy_workflows_pagination: "+reason));
      }else if(data.workflows_status==="partial"){
        detailsBox.appendChild(uiElement("p","error","Workflow list is partial: only individually verified workflows are shown; totals are unknown."));
      }else if(Array.isArray(data.workflows)&&data.workflows.length===0){
        detailsBox.appendChild(uiElement("p","meta","No workflows returned by the complete provider list."));
      }
      var observation=pipelineObservation(data.pipeline_errors);
      if(observation){
        detailsBox.appendChild(uiElement("p",observation.kind,observation.key));
        if(observation.count!==null){var countLine=element("p","meta");countLine.appendChild(uiElement("span","","Reported pipeline errors"));countLine.appendChild(element("span","",": "+observation.count));detailsBox.appendChild(countLine);}
      }
      // Display only the already-returned workflow/job coverage metadata.
      // Unknown/missing totals must never be presented as a complete empty list.
      if(data.diagnostics_summary?.workflows_truncated===true){
        var shownWorkflows=Array.isArray(data.workflows)?data.workflows.length:0,totalWorkflows=data.diagnostics_summary.workflows_total;
        detailsBox.appendChild(formatted("p","meta",tr=>tr("Workflow list is truncated.")+" · "+tr("Displayed workflows")+": "+shownWorkflows+
          (Number.isSafeInteger(totalWorkflows)&&totalWorkflows>shownWorkflows?" / "+totalWorkflows:"")));
      }
      function workflowJobCoverage(entry,tr){
        var shown=Array.isArray(entry.jobs)?entry.jobs.length:0,total=entry.jobs_total,observed=entry.jobs_observed;
        var shownText=tr("Displayed jobs")+": "+shown;
        if(entry.jobs_status==="unavailable")return tr("Job list unavailable; total unknown.")+" · "+shownText;
        if(entry.jobs_status==="partial")return tr("Job list is partial; total unknown.")+" · "+shownText+
          (Number.isSafeInteger(observed)&&observed>=shown?" · "+tr("Observed jobs")+": "+observed:"");
        if(entry.jobs_status==="available"&&Array.isArray(entry.jobs)&&Number.isSafeInteger(total)){
          if(entry.jobs_truncated===true&&total>shown)return tr("Job list is truncated.")+" · "+shownText+" / "+total;
          if(entry.jobs_truncated===false&&total===shown)return shown===0?tr("No jobs returned by the complete workflow list."):"";
        }
        return tr("Job list coverage unknown.")+" · "+shownText;
      }
      // Only normalized provider start/end timestamps already present in these
      // displayed job records. Never use the wall clock or infer credits/cost.
      function displayedJobInterval(job){
        const instant=value=>{
          if(typeof value!=="string"||value.length!==24)return null;
          const ms=Date.parse(value);
          return Number.isFinite(ms)&&new Date(ms).toISOString()===value?ms:null;
        };
        const start=instant(job.startedAt),end=instant(job.completedAt);
        return start!==null&&end!==null&&end>=start&&Number.isSafeInteger(end-start)?end-start:null;
      }
      var displayedJobRows=[],firstWorkflowSection=null;
      (data.workflows||[]).forEach(function(entry){
        var workflow=entry.workflow||{};
        var section=element("section","workflow");
        var workflowHeading=workflow.name||workflow.id?element("h3","",workflow.name||workflow.id):uiElement("h3","","Workflow");
        section.appendChild(workflowHeading);
        var coverage=formatted("p","meta",tr=>workflowJobCoverage(entry,tr));
        if(coverage.textContent)section.appendChild(coverage);
        (entry.jobs||[]).forEach(function(job){
                    var line=element("div","job");
          var nameNode=element("span","",job.name||job.id),statusNode=uiElement("span","pill",job.status||"unknown");
          line.appendChild(nameNode);
          line.appendChild(statusNode);
          // Preserve the original visible name as a separate search field; the
          // nested identity label must not create a cross-field text match.
          var fields=[workflowHeading,{textContent:nameNode.textContent},statusNode],elapsed=null,timedId=null;
          if(validJobId(job.id)){
            const shownJobId=job.id;
            var identity=formatted("span","meta",tr=>tr("Job ID")+": "+shownJobId);
            identity.style.display="block";identity.style.overflowWrap="anywhere";nameNode.style.minWidth="0";
            nameNode.appendChild(identity);fields.push(identity);
            elapsed=displayedJobInterval(job);timedId=shownJobId;
            const shownElapsed=elapsed;
            var interval=formatted("span","meta job-observed-interval",tr=>tr("Observed job start–end interval (ms)")+": "+(shownElapsed===null?tr("Not available"):shownElapsed));
            interval.style.display="block";interval.style.overflowWrap="anywhere";nameNode.appendChild(interval);
            var inspect=uiElement("button","","Job details");inspect.type="button";inspect.addEventListener("click",function(){openJob(job.id,job.name||job.id);});line.appendChild(inspect);
          }
          section.appendChild(line);
          displayedJobRows.push({node:line,fields:fields,elapsed:elapsed,timedId:timedId});
        });
        if(!firstWorkflowSection)firstWorkflowSection=section;
        detailsBox.appendChild(section);
      });
      if(displayedJobRows.length){
        const known=displayedJobRows.filter(row=>row.elapsed!==null),total=displayedJobRows.length;
        const longest=known.length?known.reduce((value,row)=>Math.max(value,row.elapsed),0):null;
        const tied=known.filter(row=>row.elapsed===longest),listed=tied.slice(0,5).map(row=>row.timedId);
        const overview=formatted("div","meta",tr=>tr("Known observed intervals in loaded job rows")+": "+known.length+" / "+total+" · "+tr("Unknown intervals")+": "+(total-known.length)+
          " · "+tr("Longest observed interval (ms)")+": "+(longest===null?tr("Not available"):longest)+
          (longest===null?"":" · "+tr("Rows at longest interval")+": "+tied.length+" · "+tr("Job IDs")+": "+listed.join(", ")+(tied.length>listed.length?" · "+tr("Additional rows at longest interval not listed here")+": "+(tied.length-listed.length):""))+
          " · "+tr("Loaded rows before local filter; not complete provider timing or resource usage."));
        overview.id="displayed-job-timing";overview.style.overflowWrap="anywhere";
        detailsBox.insertBefore(overview,firstWorkflowSection);
      }
      // Search only currently displayed job text; coverage notices and original controls stay intact.
      if(displayedJobRows.length>1){
        var filterBox=element("div",""),filterBar=element("div","actions"),filterLabel=uiElement("label","","Search displayed jobs by name, workflow, Job ID or shown status"),filterInput=element("input","");
        filterInput.id="displayed-job-search";filterInput.type="search";filterInput.maxLength=160;filterInput.autocomplete="off";filterLabel.htmlFor=filterInput.id;
        filterInput.style.flex="1 1 160px";filterInput.style.minWidth="0";
        var filterClear=uiElement("button","","Clear search");filterClear.id="displayed-job-clear";filterClear.type="button";filterClear.disabled=true;
        filterBar.appendChild(filterLabel);filterBar.appendChild(filterInput);filterBar.appendChild(filterClear);filterBox.appendChild(filterBar);
        var filterCount=element("p","meta");filterCount.id="displayed-job-count";filterCount.setAttribute("role","status");filterCount.setAttribute("aria-live","polite");filterBox.appendChild(filterCount);
        filterBox.appendChild(uiElement("p","meta","Search affects displayed job rows only, not report or provider coverage."));
        detailsBox.insertBefore(filterBox,firstWorkflowSection);
        function filterIsCurrent(){return filterBox.parentNode===detailsBox&&filterInput.parentNode===filterBar&&filterCount.parentNode===filterBox;}
        // Re-evaluate against visible localized status text when the existing formatter re-translates.
        function renderJobFilter(tr){
          var q=filterInput.value.slice(0,160).trim().toLowerCase(),shown=0;
          for(const row of displayedJobRows){row.node.hidden=!!q&&!row.fields.some(n=>String(n.textContent).toLowerCase().includes(q));if(!row.node.hidden)shown++;}
          return tr("Showing displayed job rows (view only)")+": "+shown+" / "+displayedJobRows.length+(shown===0?" · "+tr("No matching job rows in this displayed list."):"");
        }
        function filterDisplayedJobs(){if(!filterIsCurrent())return;filterClear.disabled=filterInput.value==="";uiFormat(filterCount,renderJobFilter);}
        filterInput.addEventListener("input",filterDisplayedJobs);
        filterClear.addEventListener("click",function(){if(!filterIsCurrent())return;filterInput.value="";filterDisplayedJobs();});
        filterDisplayedJobs();
      }
      if(run.id===id&&(!run.projectId||run.projectId===currentProject))startAnalysis(id);
      rawBox.textContent=JSON.stringify(data,null,2);
      detailsPanel.scrollIntoView({behavior:"smooth",block:"start"});
      // Response size limiting can occur after the summary is computed.
      if(data.response_truncated===true||data.network_budget?.limit_reached===true||data.diagnostics_summary?.incomplete===true)setMessage("Run details loaded partially.","error");
      else setMessage("Run details loaded.","good");
      clearRunDetailRetention();
    }).catch(function(error){
      if(version!==sessionVersion||requestId!==detailsRequestId)return;
      showRunDetailRetention(id,receivedForDisplay?"The response could not be fully displayed; visible sections may be incomplete or mixed. Review the displayed run ID.":"Request failed; any retained details are from earlier display. Check the displayed run ID.");
      setMessage(errorKey(error),"error");
    });
  }
  function fillChoices(select,choices,label){
    select.replaceChildren();
    choices.forEach(function(item,index){var option=formatted("option","",function(){return label(item);});option.value=String(index);select.appendChild(option);});
  }
  function openJob(id,name){
    if(!validJobId(id)||(!token&&!sessionActive))return;
    clearJob();activeJob=id;jobPanel.hidden=false;
    uiFormat(document.getElementById("job-name"),tr=>String(name)+" · "+tr("Job ID")+": "+id);
    loadJob("details");
    jobPanel.scrollIntoView({block:"start"});
  }
  function jobTextReceipt(operation,data){
    // Only the already-returned text field is counted; the raw response is not modified.
    var field=operation==="logs"?"output":operation==="tests"?"results":operation==="artifact"?"content":null;
    if(field===null)return null;
    var value=data[field],bytes=null;
    if(typeof value==="string"){
      bytes=0;
      for(const character of value){var cp=character.codePointAt(0);bytes+=cp<=0x7f?1:cp<=0x7ff?2:cp<=0xffff?3:4;}
    }
    var receipt={kind:operation==="logs"?"Log text":operation==="tests"?"Test report text":"Artifact text",bytes:bytes,
      partial:data.truncated===true||data.response_truncated===true||data.network_budget?.upstream_rate_limited===true||data.network_budget?.limit_reached===true};
    // The caller's existing identity guard has already verified the response.
    // Retain scalar coordinates of that displayed response, never the live selectors.
    if(operation==="logs"&&typeof data.job_id==="string"&&data.job_id&&Number.isSafeInteger(data.step_num)&&data.step_num>=0&&Number.isSafeInteger(data.execution)&&data.execution>=0&&["stdout","stderr"].includes(data.stream))
      receipt.logSource={job:data.job_id,step:data.step_num,execution:data.execution,stream:data.stream};
    return receipt;
  }
  function jobTextReceiptLabel(receipt,tr){
    return (receipt.partial?tr("Partial response — some data may be missing.")+" · ":"")+tr(receipt.kind)+": "+
      (receipt.bytes===null?tr("No text field returned; response metadata displayed."):
        tr(receipt.bytes===0?"The returned text is empty; no conclusion about provider records.":"Returned text displayed")+" · "+tr("Displayed text (UTF-8 bytes)")+": "+receipt.bytes)+
      " · "+tr("Provider-original completeness not independently verified.")+
      (receipt.logSource?" · "+tr("Displayed log response scope")+": "+tr("Job ID")+" "+receipt.logSource.job+" · "+tr("Step")+" "+receipt.logSource.step+" · "+tr("Execution")+" "+receipt.logSource.execution+" · "+tr("Stream")+" "+receipt.logSource.stream+" · "+tr("Changing selectors does not change this displayed response."):"");
  }
  async function loadJob(operation,choice){
    if(!activeJob||(!token&&!sessionActive)||jobBusy||jobTransfer||nativePending)return;
    var id=activeJob,version=sessionVersion,epoch=++jobEpoch,project=currentProject,connection=currentConnection;
    var current=function(){return version===sessionVersion&&epoch===jobEpoch&&id===activeJob&&project===currentProject&&connection===currentConnection;};
    var priorPage=operation==="artifacts"&&choice?.page===true?artifactPage:null;
    if(operation==="artifacts"&&choice?.page===true&&(!priorPage||!jobInteger(choice.offset,1000)))return;
    jobControls(true);artifactReadPreview=false;uiSet(jobStatus,"Loading job data…");jobOutput.textContent="";
    try{
      var path=jobDiagnosticPath(id,project,connection,operation,choice),downloadEnabled=false,pageArgs=null;
      if(operation==="artifacts"){
        var search=priorPage?artifactSearch.value:"",format=priorPage?artifactFormatSelect.value:"all";
        resetArtifactFilter();resetDownloads();
        var info=await request("/api/v1/bridge");
        downloadEnabled=hasArtifactDownload(info);
        var native=info?.artifact_download?.native_download;
        nativeDownload=downloadEnabled&&native?.format==="native-post-v1"&&native.issue_path==="/artifact-transfer/ticket"&&native.redeem_path==="/artifact-transfer/redeem"&&native.one_use===true;
        if(!current())return;
        if(downloadEnabled)path+="&download_info=descriptor-v1";
        if(priorPage&& !hasArtifactCatalogV2(info))throw Error("Invalid artifact catalog page.");
        if(hasArtifactCatalogV2(info)){pageArgs=artifactCatalogArgs(priorPage,priorPage?choice.offset:0);path+="&"+new URLSearchParams(pageArgs).toString();}
        if(priorPage){artifactSearch.value=search;artifactFormatSelect.value=format;}
      }
      var data=await request(path);
      if(!current())return;
      validateJobResponse(data,id,project,connection,operation,choice);
      if(operation==="details"){
        var inventory=jobLogChoiceInventory(data.job),retained=retainedLogChoiceIndex(stepChoices,jobSteps.value,inventory.choices);stepChoices=inventory.choices;
        fillChoices(jobSteps,stepChoices,function(item){return jobLogChoiceLabel(item,window.bridgeTranslate);});
        if(retained>=0)jobSteps.value=String(retained);
        const explicitlyIncomplete=data.job?.stepsInventoryIncomplete===true;
        uiFormat(jobStepCoverage,t=>jobLogCoverageText(inventory,t,explicitlyIncomplete));jobStepCoverage.hidden=false;
        document.getElementById("job-read-log").disabled=!stepChoices.length;
      }
      if(operation==="artifacts"){
        if(pageArgs)artifactPage=validateArtifactCatalogPage(data,pageArgs,priorPage);
        downloadChoices=downloadEnabled?artifactDownloadChoices(data):[];
        artifactChoices=jobArtifactInventory(data,downloadChoices);
        downloadPanel.hidden=!downloadChoices.length;
        if(artifactFilter){artifactFilter.hidden=false;refreshArtifactFilter();}
      }
      jobOutput.textContent=JSON.stringify(data,null,2);
      if(operation==="logs"&&typeof data.output==="string")jobOutput.textContent=data.output;
      if(operation==="tests"&&typeof data.results==="string")jobOutput.textContent=data.results;
      if(operation==="artifact"){artifactReadPreview=true;if(typeof data.content==="string")jobOutput.textContent=data.content;}
      var textReceipt=jobTextReceipt(operation,data);
      if(textReceipt)uiFormat(jobStatus,tr=>jobTextReceiptLabel(textReceipt,tr));
      else uiSet(jobStatus,data.truncated===true||data.response_truncated===true||data.network_budget?.upstream_rate_limited===true||data.network_budget?.limit_reached===true||(operation==="artifacts"&&artifactPage&&!artifactPage.provider_pagination_verified)?"Partial response — some data may be missing.":"Job data loaded.");
    }catch(error){if(current()){uiSet(jobStatus,operation==="artifacts"&&(error?.status===409||error?.message==="Invalid artifact catalog page.")?"Artifact catalog changed or invalid. Reload artifacts.":error?.status===429?"Rate limited. Wait before requesting again.":"Request failed.");if(error?.jobFailure)jobOutput.textContent=JSON.stringify(error.jobFailure,null,2);}}
    finally{if(current())jobControls(false);}
  }
  function selectedDownload(){var item=artifactSelection(downloadChoices,downloadSelect.value);return sameArtifact(item,selectedArtifact())?item:undefined;}
  async function saveArtifact(){
    var item=selectedDownload();
    if(!activeJob||(!token&&!sessionActive)||jobBusy||jobTransfer||nativePending||!item)return;
    var id=activeJob,version=sessionVersion,epoch=jobEpoch,project=currentProject,connection=currentConnection;
    var controller=new AbortController();jobTransfer=controller;
    var current=function(){return jobTransfer===controller&&version===sessionVersion&&epoch===jobEpoch&&id===activeJob&&project===currentProject&&connection===currentConnection;};
    var handle=null,response=null,sink=null,delegated=false;
    var direct=typeof window.showSaveFilePicker==="function";
    jobControls(false);downloadProgress.hidden=true;downloadProgress.value=0;
    try{
      if(direct)handle=await window.showSaveFilePicker({suggestedName:artifactFilename(item.path)});
      else if(item.size===null||item.size>SMALL_ARTIFACT_LIMIT){
        if(!nativeDownload||typeof location==="undefined"||location.protocol!=="https:"){uiSet(downloadStatus,"Direct file saving is unavailable. Use the download path in an authorized streaming client.");return;}
        uiSet(downloadStatus,"Preparing browser download…");
        var requestedAt=Date.now();
        var handoff=await fetch("/artifact-transfer/ticket",{method:"POST",headers:{...(sessionActive?{"X-Znect-Browser":"1"}:{Authorization:"Bearer "+token}),"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({project_id:project,connection_id:connection,job_id:id,artifact_path:item.path,execution:item.execution,...(artifactPage?{catalog:{snapshot:artifactPage.snapshot,offset:artifactPage.offset}}:{})}),cache:"no-store",credentials:sessionActive?"same-origin":"omit",redirect:"error",referrerPolicy:"same-origin",signal:controller.signal});
        if(!current()||controller.signal.aborted){void handoff.body?.cancel().catch(()=>{});return;}
        if(handoff.status!==201){void handoff.body?.cancel().catch(()=>{});uiSet(downloadStatus,handoff.status===429?"Rate limited. Wait before requesting again.":"Artifact download unavailable. Check your access and retry.");return;}
        var data=await handoff.json();
        if(!current()||controller.signal.aborted)return;
        if(data.format!=="native-post-v1"||data.expires_in_seconds!==60||typeof data.ticket!=="string"||data.ticket.length>8192||!/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/.test(data.ticket))throw Error("Invalid download ticket.");
        // A separate real user gesture starts the browser navigation. Keep the
        // short-lived ticket in memory, never in localStorage or the URL.
        var expires=requestedAt+55000;
        if(Date.now()>=expires){uiSet(downloadStatus,"Download authorization expired. Prepare it again.");return;}
        nativePending={ticket:data.ticket,expires:expires,id:id,version:version,epoch:epoch,project:project,connection:connection};
        data.ticket="";nativeForm.hidden=false;
        uiSet(downloadStatus,"Ready. Press Start browser download to confirm.");
        nativeTimer=setTimeout(function(){clearNative();jobControls(false);uiSet(downloadStatus,"Download authorization expired. Prepare it again.");},Math.max(1,expires-Date.now()));
        return;
      }
      if(!current()||controller.signal.aborted)return;
      uiSet(downloadStatus,"Downloading artifact…");
      var path=artifactDownloadPath(id,project,connection,item);
      response=await fetch(sessionActive?"/browser"+path:path,{method:"GET",headers:sessionActive?{"X-Znect-Browser":"1",Accept:"application/octet-stream"}:{Authorization:"Bearer "+token,Accept:"application/octet-stream"},cache:"no-store",credentials:sessionActive?"same-origin":"omit",redirect:"error",referrerPolicy:"no-referrer",signal:controller.signal});
      if(!current()||controller.signal.aborted)return;
      if(!response.ok){uiSet(downloadStatus,response.status===429?"Rate limited. Wait before requesting again.":"Artifact download unavailable. Check your access and retry.");return;}
      var length=artifactResponseLength(response,item,direct?BROWSER_ARTIFACT_LIMIT:SMALL_ARTIFACT_LIMIT);
      if(direct)sink=await handle.createWritable();
      else{
        var chunks=[];
        sink={write:async function(bytes){chunks.push(bytes.slice());},abort:async function(){chunks=[];},close:async function(){
          var blob=new Blob(chunks,{type:"application/octet-stream"});chunks=[];
          var objectUrl=URL.createObjectURL(blob),link=document.createElement("a");
          try{link.href=objectUrl;link.download=artifactFilename(item.path);document.body.appendChild(link);link.click();}finally{link.remove();setTimeout(function(){URL.revokeObjectURL(objectUrl);},30000);}
        }};
      }
      if(!current()||controller.signal.aborted)return;
      downloadProgress.hidden=false;downloadProgress.max=length||1;
      var last=0;
      delegated=true;
      await streamArtifactToSink(response,length,controller.signal,sink,function(received,total){
        if(!current())return;
        var now=Date.now();
        if(received!==total&&now-last<250)return;last=now;
        downloadProgress.value=received;
        uiFormat(downloadStatus,function(tr){return tr("Downloading artifact…")+" "+received+" / "+total+" B";});
      });
      if(current()){
        downloadProgress.value=length||1;
        uiSet(downloadStatus,direct?"Artifact saved. Verify a trusted checksum separately.":"Artifact passed to browser downloads. Check the saved file.");
      }
    }catch(error){if(current())uiSet(downloadStatus,controller.signal.aborted||error?.name==="AbortError"?"Artifact download cancelled.":"Artifact download failed. No complete file was confirmed.");}
    finally{
      if(!delegated){try{void response?.body?.cancel().catch(()=>{});}catch{}try{await sink?.abort();}catch{}}
      if(current()){if(controller.signal.aborted)uiSet(downloadStatus,"Artifact download cancelled.");jobTransfer=null;jobControls(false);}
    }
  }
  nativeForm.addEventListener("submit",function(event){
    var pending=nativePending;
    if(!pending||jobTransfer||jobBusy||Date.now()>=pending.expires||pending.id!==activeJob||pending.version!==sessionVersion||pending.epoch!==jobEpoch||pending.project!==currentProject||pending.connection!==currentConnection||(!token&&!sessionActive)){
      event.preventDefault();clearNative();jobControls(false);uiSet(downloadStatus,"Download authorization expired. Prepare it again.");return;
    }
    // Let the browser serialize the form during the default submit action.
    // Do not remove the form or blank the field before that action completes.
    nativeField.value=pending.ticket;pending.ticket="";nativePending=null;
    if(nativeTimer!==null)clearTimeout(nativeTimer);
    nativeConfirm.disabled=true;
    uiSet(downloadStatus,"Browser download requested. Check the browser download manager; completion is not confirmed.");
    nativeTimer=setTimeout(function(){clearNative();jobControls(false);},1000);
  });
  document.getElementById("job-download").addEventListener("click",saveArtifact);
  document.getElementById("job-download-cancel").addEventListener("click",function(){if(jobTransfer)jobTransfer.abort();else if(nativePending){clearNative();jobControls(false);uiSet(downloadStatus,"Artifact download cancelled.");}});
  document.getElementById("job-download-copy").addEventListener("click",async function(){
    var item=selectedDownload(),epoch=jobEpoch,version=sessionVersion;
    if(!activeJob||!item||jobBusy||jobTransfer||nativePending)return;
    var path=artifactDownloadPath(activeJob,currentProject,currentConnection,item);
    try{await navigator.clipboard.writeText(path);if(epoch===jobEpoch&&version===sessionVersion&&sameArtifact(item,selectedDownload()))uiSet(downloadStatus,"Download path copied. Use a separate authorized Web client.");}
    catch{if(epoch===jobEpoch&&version===sessionVersion&&sameArtifact(item,selectedDownload())){artifactReadPreview=true;jobOutput.textContent=path;uiSet(jobStatus,"Artifact download path displayed (not a log).");uiSet(downloadStatus,"Copy the displayed path. Use a separate authorized Web client.");}}
  });
  if(window.addEventListener)window.addEventListener("pagehide",function(){repairReview.reset();if(jobTransfer)jobTransfer.abort();clearNative();cancelCenter();stopAnalysis();cancelFullRunExport(true);discardExport();compactSnapshot=null;});
  document.getElementById("job-close").addEventListener("click",clearJob);
  document.getElementById("job-details").addEventListener("click",function(){loadJob("details");});
  document.getElementById("job-tests").addEventListener("click",function(){loadJob("tests");});
  document.getElementById("job-artifacts").addEventListener("click",function(){loadJob("artifacts");});
  if(artifactPager){artifactPrev.addEventListener("click",()=>{if(artifactPage&&artifactPage.offset>0)loadJob("artifacts",{page:true,offset:Math.max(0,artifactPage.offset-artifactPage.page_limit)});});artifactNext.addEventListener("click",()=>{if(artifactPage&&artifactPage.next_offset!==null)loadJob("artifacts",{page:true,offset:artifactPage.next_offset});});}
  document.getElementById("job-read-log").addEventListener("click",function(){var item=stepChoices[Number(jobSteps.value)];if(item)loadJob("logs",Object.assign({},item,{stream:document.getElementById("job-stream").value}));});
  document.getElementById("job-read-artifact").addEventListener("click",function(){var item=selectedArtifact();if(item&&diagnosticArtifactPath(item.path))loadJob("artifact",item);});
  document.getElementById("connect").addEventListener("click",function(event){lastConnectAttempt=connect(sessionActive&&!tokenInput.value.trim()?true:event);});
  document.getElementById("refresh").addEventListener("click",loadRuns);
  document.getElementById("export-report").addEventListener("click",exportAssistantReport);
  document.getElementById("export-save").addEventListener("click",saveReviewedReport);
  var copyReport=document.getElementById("export-copy");
  if(copyReport)copyReport.addEventListener("click",async function(){
    var report=pendingExport;if(!report||!verifiedAccess||report.project!==currentProject||report.connection!==currentConnection||(report.run&&report.run!==analysisRun)||(report.comparisonBaseline&&report.comparisonBaseline!==analysisNode("baseline").value)||exportPreview.textContent!==report.serialized)return;
    try{await navigator.clipboard.writeText(report.serialized);if(report===pendingExport)uiSet(exportMeta,"Reviewed JSON copied. Nothing has been sent to an AI.");}
    catch{if(report===pendingExport)setMessage("Clipboard access is unavailable in this browser.","error");}
  });
  document.getElementById("export-cancel").addEventListener("click",discardExport);
  document.getElementById("refresh-events").addEventListener("click",loadEventCorrelations);
  function refreshSelectedScope(){
    repairReview.reset();
    clearAnalysis();observedRuns=[];cancelCenter();renderCenter.historyDisclosures=null;renderCenter();
    sessionVersion++;runsRequestId++;detailsRequestId++;eventsRequestId++;exportRequestId++;
    discardExport();clearJob();resetReadControls();
    detailsPanel.hidden=true;lastDetails=null;rawBox.textContent="";clearRunDetailRetention();
    runsBox.replaceChildren();detailsBox.replaceChildren();
    eventsBox.replaceChildren(uiElement("p","status","Load webhook events on demand."));
    setMessage("Switching CI connection…");
    loadRuns();
  }
  projectSelect.addEventListener("change",function(){
    selectProject(projectSelect.value);
    refreshSelectedScope();
  });
  connectionSelect.addEventListener("change",function(){
    currentConnection=connectionSelect.value;
    refreshSelectedScope();
  });
  function disconnect(revokeRemembered){
    repairReview.reset();
    privateSecurity.reset();resetGithubContext();clearAnalysis();observedRuns=[];resetCenter();
    var remembered=sessionActive||sessionControl?.hasRemembered();sessionActive=false;if(sessionControl)sessionControl.changed();
    sessionVersion++;runsRequestId++;detailsRequestId++;eventsRequestId++;exportRequestId++;
    discardExport();clearJob();
    resetReadControls();
    verifiedAccess=false;token="";tokenInput.value="";runsPanel.hidden=true;detailsPanel.hidden=true;eventsPanel.hidden=true;lastDetails=null;clearRunDetailRetention();
    runsBox.replaceChildren();detailsBox.replaceChildren();eventsBox.replaceChildren();rawBox.textContent="";
    setMessage("Token cleared from this tab.","");
    if(remembered&&sessionControl&&revokeRemembered!==false)void sessionControl.revoke();
  }
  document.getElementById("disconnect").addEventListener("click",disconnect);
  document.getElementById("copy").addEventListener("click",function(){
    if(!lastDetails)return;
    var copiedDetails=lastDetails;
    var version=sessionVersion;
    navigator.clipboard.writeText(JSON.stringify(copiedDetails,null,2)).then(function(){
      if(version!==sessionVersion||lastDetails!==copiedDetails)return;
      setMessage("Run JSON copied.","good");
    }).catch(function(){
      if(version!==sessionVersion||lastDetails!==copiedDetails)return;
      setMessage("Clipboard access is unavailable in this browser.","error");
    });
  });
  mountConnectionFiles(accessToken,applyScope,function(){lastConnectAttempt=null;document.getElementById("connect").click();return lastConnectAttempt;});
  if(typeof location!=="undefined")sessionControl=mountBrowserSession("web",accessToken,function(){connect(true);},function(){sessionActive=true;token="";tokenInput.value="";},function(){disconnect(false);},function(){return sessionVersion===0&&!tokenInput.value;});
})();
</script>
<script>${UI_PREFERENCES_SCRIPT}</script>
</body>
</html>`;
export const DASHBOARD_HTML=localizeStaticMarkup(DASHBOARD_TEMPLATE);
