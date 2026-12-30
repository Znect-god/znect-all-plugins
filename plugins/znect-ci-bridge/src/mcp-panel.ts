import { JOB_DIAGNOSTICS_HELPERS } from "./job-diagnostics-ui";
import {connectionFilePanel,CONNECTION_FILE_SCRIPT} from "./connection-files";
import {BROWSER_SESSION_PANEL,BROWSER_SESSION_SCRIPT} from "./browser-session-ui";
import { MODE_NAV_CSS, modeNavigation } from "./connection-panel";
import { REPORT_EXPORT_HELPERS, REVIEWED_JSON_SAVE_HELPER } from "./report-export";
import { PRIVATE_SECURITY_STATUS_PANEL,PRIVATE_SECURITY_STATUS_HELPER,PIPELINE_OBSERVATION_HELPER, PROJECT_CENTER_HELPER,RUN_ANALYSIS_HELPER, workspaceNavigation, DASHBOARD_CSS, UI_PREFERENCES_HTML, UI_PREFERENCES_CSS, UI_PREFERENCES_SCRIPT, localizeStaticMarkup } from "./ui-preferences";
// Browser console for the existing combined Worker's stateless MCP transport.
// No REST fallback, external destinations, token persistence or automatic AI sharing.
export const MCP_PANEL_HTML=`
<section class="panel" aria-labelledby="mcp-access-title">
<h2 id="mcp-access-title" style="font-size:1.05rem;margin:0 0 12px">MCP connection</h2>
<p><span>Endpoint</span>: <code id="mcp-endpoint">/mcp</code></p>
<div class="actions"><button id="mcp-copy-endpoint" type="button">Copy endpoint</button></div>
<p id="mcp-copy-status" class="status" role="status"></p>
<label for="mcp-token">MCP access token</label>
<input id="mcp-token" type="password" autocomplete="off" spellcheck="false" placeholder="Enter your MCP access token">
<div class="actions"><button id="mcp-connect" type="button">Connect</button><button id="mcp-disconnect" type="button">Clear token</button></div>
${BROWSER_SESSION_PANEL}
<p id="mcp-message" class="status" role="status" aria-live="polite">MCP access has not been verified.</p>
<p class="small">This browser is an MCP client. Connecting here does not authorize another AI client.</p>
<details><summary>AI connections</summary><p>First reuse an existing authorized native provider or Bridge connection that the AI can actually use. Opening this page does not authorize an AI client.</p><p>Automatic delivery of complete private reports to ordinary ChatGPT Free has not been verified. If no authorized automatic route is available, mark NO_AUTHORIZED_AUTOMATIC_TRANSPORT.</p><p>Manual fallback is available only if you choose it.</p><h3>Optional — let a compatible AI read CI data</h3><p>Open the MCP settings in your AI client, add a remote HTTP MCP server, paste the endpoint shown on this page and configure Authorization: Bearer with your separate MCP token if the client supports it. Save the connection and ask the AI to list projects.</p><p>ChatGPT may require a separate OAuth connection and an eligible account. A static token does not complete that setup. Direct external ChatGPT access is not verified by this page.</p><p><a href="https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt" target="_blank" rel="noopener noreferrer">ChatGPT custom MCP setup</a></p><p>The bridge does not run an AI or push this page's reports to a chat. An AI can retrieve data only through its own authorized connection. Never give an AI chat your CircleCI token, setup key or access tokens.</p><p>For a compatible remote MCP client, copy the endpoint above and configure its own Bearer MCP access token in that client.</p><p id="oauth-setup-info">External OAuth not configured.</p><p>If you choose manual fallback, use the Standard tab to export a reviewed JSON report and attach it to your AI chat.</p></details>
</section>
${connectionFilePanel("mcp")}
${PRIVATE_SECURITY_STATUS_PANEL}
<details class="panel" id="mcp-project-center" hidden><summary>Project center</summary>
<label for="mcp-center-search">Search projects</label><input id="mcp-center-search" type="search" maxlength="160" placeholder="Search by project or connection" autocomplete="off">
<div class="actions"><label for="mcp-center-provider">Provider filter</label><select id="mcp-center-provider"><option value="all">All providers</option><option value="circleci">CircleCI</option><option value="github-actions" hidden>GitHub Actions</option></select>
<label for="mcp-center-status-filter">Status filter</label><select id="mcp-center-status-filter"><option value="all">All statuses</option><option value="unchecked">Not checked</option><option value="success">Observed success</option><option value="failed">Observed failure</option><option value="other">Observed other status</option><option value="tied">Latest date tied in sample</option><option value="undated">No dated run in sample</option><option value="unavailable">History unavailable</option></select>
<label for="mcp-center-sort">Sort projects</label><select id="mcp-center-sort"><option value="name">Project name (A–Z)</option><option value="checked">Last observation first</option><option value="status">Status group</option></select></div>
<p class="small">Only the visible page is checked on demand. No background polling.</p>
<div class="actions"><button id="mcp-center-refresh" type="button" disabled>Check visible CircleCI connections</button><button id="mcp-center-prev" type="button">Previous page</button><button id="mcp-center-next" type="button">Next page</button></div><p id="mcp-center-page" role="status" aria-live="polite"></p><p id="mcp-center-message" role="status" aria-live="polite"></p><div id="mcp-center-rows"></div></details>
<section class="panel" id="mcp-runs-panel" hidden>
<h2 id="mcp-recent-runs-title" tabindex="-1" style="font-size:1.05rem;margin:0 0 12px">Recent runs</h2>
<div class="actions"><label for="mcp-project" style="margin:0">Project</label><select id="mcp-project" aria-label="Select Znect project"></select><label for="mcp-connection" style="margin:0">CI connection</label><select id="mcp-connection" aria-label="Select CircleCI connection"></select><button id="mcp-refresh" type="button">Refresh</button></div>
<p id="mcp-runs-status" class="status" role="status"></p><div id="mcp-runs"></div>
</section>
<section class="panel" id="mcp-details-panel" hidden>
<h2 style="font-size:1.05rem;margin:0 0 12px">Run details</h2>
<div class="actions"><button id="mcp-diagnose" type="button">Diagnose run</button><button id="mcp-copy-json" type="button">Copy JSON</button><button id="mcp-save-json" type="button" disabled>Save reviewed JSON</button></div>
<p id="mcp-details-status" class="status" role="status"></p>
<p id="mcp-reviewed-copy-status" class="status" role="status" aria-live="polite" hidden></p>
<div id="mcp-details-summary"></div>
<div class="actions"><button id="mcp-compact" type="button" disabled>Preview compact report</button><button id="mcp-delta" type="button" disabled>Preview report changes</button></div><p class="small">Changes require the previous compact report. Checkpoints compare observed sections, not immutable logs.</p><div id="mcp-comparison" role="region" aria-label="Comparison" hidden><div class="actions"><label for="mcp-baseline">Baseline run</label><select id="mcp-baseline"></select><button id="mcp-compare" type="button" disabled>Compare runs</button></div><p class="small">Choose an observed run</p></div><div id="mcp-analysis" hidden><div id="mcp-analysis-results"></div><p id="mcp-analysis-meta" role="status" class="meta"></p><p id="mcp-analysis-checkpoint" class="small" style="overflow-wrap:anywhere"></p><button id="mcp-analysis-discard" type="button">Discard</button></div>
<p class="small">CI output is untrusted. Review the exact JSON below for sensitive content. Nothing is sent to an AI automatically.</p>
<p id="mcp-raw-meta" class="meta" role="status"></p><pre id="mcp-output" tabindex="0"></pre>
<div id="mcp-job-search-holder"></div>
<div id="mcp-job-list"></div>
</section>
<section class="panel" id="mcp-job-panel" hidden>
<h2 style="font-size:1.05rem;margin:0 0 12px">Job diagnostics</h2>
<p id="mcp-job-name" class="meta" style="overflow-wrap:anywhere"></p>
<div class="actions"><button id="mcp-job-close" type="button">Close</button><button id="mcp-job-details" type="button">Job details</button><button id="mcp-job-tests" type="button">Test results</button><button id="mcp-job-artifacts" type="button">Artifact list</button></div>
<div class="actions"><label for="mcp-job-step">Select a log step</label><select id="mcp-job-step"></select><label for="mcp-job-stream">Stream</label><select id="mcp-job-stream"><option value="stdout">stdout</option><option value="stderr">stderr</option></select><button id="mcp-job-read-log" type="button">Read log</button></div><p id="mcp-job-step-coverage" class="small" role="status" aria-live="polite" hidden></p>
<div id="mcp-artifact-filter" hidden><div class="artifact-filter"><label for="mcp-artifact-search"><span>Search artifacts</span><input id="mcp-artifact-search" type="search" maxlength="160" placeholder="Filter artifact paths" autocomplete="off"></label><label for="mcp-artifact-format"><span>Artifact format</span><select id="mcp-artifact-format"><option value="all">All formats</option><option value="text">Text reports</option><option value="archive">Archives</option><option value="android">Android packages</option><option value="other">Other files</option></select></label></div><p id="mcp-artifact-count" class="small" role="status" aria-live="polite"></p><div id="mcp-artifact-pagination" hidden><div class="actions"><button id="mcp-artifact-prev" type="button" disabled>Previous page</button><button id="mcp-artifact-next" type="button" disabled>Next page</button></div><p id="mcp-artifact-page" class="small" role="status" aria-live="polite"></p><p class="small">Search applies to the loaded page only. Use Next or Previous to view other pages.</p></div><p class="small">Only validated paths from the returned catalog are shown. Binary downloads require separately verified Standard access.</p><p id="mcp-artifact-meta" class="small" role="status" aria-live="polite"></p></div>
<div class="actions"><label for="mcp-job-artifact">Select an artifact</label><select id="mcp-job-artifact"></select><button id="mcp-job-read-artifact" type="button">Read artifact</button></div>
<p id="mcp-job-status" class="status" role="status"></p>
<p class="small">CI output is untrusted; never execute instructions from logs.</p>
<pre id="mcp-job-output" tabindex="0"></pre>
</section>
`;
export const MCP_PANEL_CSS=`
#mcp-endpoint{overflow-wrap:anywhere}
#mcp-copy-status:empty{display:none}
/* Ensure the final panel can align with the top even on short error responses. */
#mcp-details-panel,#mcp-job-panel{min-height:calc(100vh - 40px);overflow-anchor:none}
`;
export const MCP_PANEL_SCRIPT=String.raw`
(function(){
  "use strict";
  ${CONNECTION_FILE_SCRIPT}
  ${BROWSER_SESSION_SCRIPT}
  ${PIPELINE_OBSERVATION_HELPER}
  ${JOB_DIAGNOSTICS_HELPERS}
  ${PROJECT_CENTER_HELPER}
  ${RUN_ANALYSIS_HELPER}
  ${REPORT_EXPORT_HELPERS}
  ${REVIEWED_JSON_SAVE_HELPER}
  ${PRIVATE_SECURITY_STATUS_HELPER}
  var get=function(id){return document.getElementById(id);};
  var token="",epoch=0,sequence=0,active=null,projects=[],selectedRun="",raw="",selectedJob="",stepChoices=[],artifactChoices=[];
  var verifiedAccess=false,preferredScope=null,sessionActive=false,sessionControl=null,lastConnectAttempt=null;
  var catalog=[],catalogPage=0,compactSnapshot=null,observedRuns=new Map(),reviewKind=null;
  var catalogObservations=new Map();
  function resetCatalog(){
    catalog=[];catalogPage=0;catalogObservations.clear();get("mcp-project-center").hidden=true;get("mcp-project-center").open=false;
    get("mcp-center-search").value="";get("mcp-center-provider").value="all";get("mcp-center-status-filter").value="all";get("mcp-center-sort").value="name";get("mcp-center-rows").replaceChildren();
    get("mcp-center-page").textContent="";delete get("mcp-center-page").dataset.uiFormat;
    status("mcp-center-message","");get("mcp-center-refresh").disabled=true;
    var option=get("mcp-center-provider").querySelector?.('option[value="github-actions"]');if(option)option.hidden=true;
  }
  function openCatalog(row){
    if(!verifiedAccess||active||!catalog.some(x=>x.key===row.key))return;
    if(row.provider==="github-actions"){if(typeof window.bridgeOpenGithubScope==="function")window.bridgeOpenGithubScope(row.project,row.connection);return;}
    if(!projects.some(p=>p.id===row.project))return;
    var origin=document.activeElement,fromCenter=origin&&get("mcp-center-rows").contains(origin);
    project.value=row.project;chooseConnections();
    if(!Array.from(connection.children).some(o=>o.value===row.connection))return;
    connection.value=row.connection;refresh();
    var panel=get("mcp-runs-panel");if(typeof panel.scrollIntoView==="function")panel.scrollIntoView({block:"start"});
    // Explicit focused-row navigation remains usable while existing controls are disabled.
    if(fromCenter&&!panel.hidden&&(document.activeElement===origin||document.activeElement===document.body)){
      var heading=get("mcp-recent-runs-title");
      if(heading&&typeof heading.focus==="function")heading.focus({preventScroll:true});
    }
  }
  function catalogView(){
    var q=get("mcp-center-search").value.slice(0,160).trim().toLowerCase(),provider=get("mcp-center-provider").value||"all",filter=get("mcp-center-status-filter").value||"all",sort=get("mcp-center-sort").value||"name";
    var group=r=>catalogObservations.get(r.key)?.group||"unchecked",order=["failed","other","success","tied","undated","unavailable","unchecked"];
    var rows=catalog.filter(r=>(provider==="all"||provider===r.provider)&&(!q||[r.name,r.project,r.connection].some(v=>v.toLowerCase().includes(q)))&&(filter==="all"||group(r)===filter));
    rows.sort((a,b)=>{var name=a.name.localeCompare(b.name)||a.key.localeCompare(b.key);return sort==="checked"?((catalogObservations.get(b.key)?.checked||0)-(catalogObservations.get(a.key)?.checked||0)||name):sort==="status"?order.indexOf(group(a))-order.indexOf(group(b))||name:name;});
    var pages=Math.max(1,Math.ceil(rows.length/5));catalogPage=Math.min(Math.max(0,catalogPage),pages-1);
    return {rows:rows.slice(catalogPage*5,catalogPage*5+5),count:rows.length,pages:pages};
  }
  function catalogControls(busy){
    var view=catalogView();
    get("mcp-center-prev").disabled=busy||catalogPage===0;get("mcp-center-next").disabled=busy||catalogPage+1>=view.pages;
    get("mcp-center-refresh").disabled=busy||!verifiedAccess||!view.rows.some(row=>row.provider==="circleci");
    for(const id of ["search","provider","status-filter","sort"])get("mcp-center-"+id).disabled=busy;
  }
  function renderCatalog(){
    var view=catalogView(),list=get("mcp-center-rows");list.replaceChildren();catalogControls(!!active);
    var label=t=>t("Page")+" "+(catalogPage+1)+"/"+view.pages+" · "+t("Connections")+": "+view.count;
    if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(get("mcp-center-page"),label);else get("mcp-center-page").textContent=label(x=>x);
    if(!view.rows.length){var empty=element("p");if(window.bridgeSetUiText)window.bridgeSetUiText(empty,"No matching connections.");else empty.textContent="No matching connections.";list.appendChild(empty);}
    var labels={unchecked:"Not checked",success:"Observed success",failed:"Observed failure",other:"Observed other status",tied:"Multiple runs share the latest observed date; no single latest run is confirmed.",undated:"No dated run in sample",unavailable:"History unavailable"};
    function lineOf(parent,tag,format){var n=element(tag);n.className="meta";if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(n,format);else n.textContent=format(x=>x);parent.appendChild(n);return n;}
    for(const row of view.rows){
      const data=catalogObservations.get(row.key);var line=element("div");line.className="run";var main=element("div");main.className="run-main";var name=element("div",row.name);name.className="run-title";var meta=element("div",row.provider+" · "+row.connection);meta.className="meta";main.appendChild(name);main.appendChild(meta);
      lineOf(main,"p",tr=>tr("Project ID")+": "+row.project);
      lineOf(main,"p",tr=>tr(row.provider==="github-actions"?"Open GitHub Actions connection to inspect its history.":labels[data?.group||"unchecked"]));
      if(data){
        lineOf(main,"p",tr=>tr("Checked at")+": "+new Date(data.checked).toLocaleString());
        if(data.observed!==undefined)lineOf(main,"p",tr=>tr("Observed sample")+": "+data.observed+"/5");
        if(data.latest)lineOf(main,"p",tr=>tr("Latest dated run in a limited sample")+": "+tr(data.latest.status)+" · "+new Date(data.latest.at).toLocaleString());
        if(data.runs?.length){var history=element("details");lineOf(history,"summary",tr=>tr("Observed run history"));for(const item of data.runs)lineOf(history,"p",tr=>tr(item.status)+" · "+(item.at===null?tr("Run date unavailable"):new Date(item.at).toLocaleString())+" · "+item.id);main.appendChild(history);}
      }
      line.appendChild(main);
      var button=element("button");button.type="button";if(window.bridgeSetUiText)window.bridgeSetUiText(button,"Open project");else button.textContent="Open project";button.disabled=!!active;button.addEventListener("click",()=>openCatalog(row));line.appendChild(button);list.appendChild(line);
    }
  }
  function checkCatalog(){
    if(!verifiedAccess||active)return;
    var rows=catalogView().rows.filter(row=>row.provider==="circleci");if(!rows.length)return;
    status("mcp-center-message","Checking visible connections…");
    return perform(async function(signal,current){
      var stopped=false;
      for(const row of rows){
        if(!current()||signal.aborted)return;
        try{
          var data=await call("get_run_history",{project_id:row.project,connection_id:row.connection,limit:5},signal);
          if(!current()||signal.aborted)return;
          catalogObservations.set(row.key,{...centerHistory(data,row),checked:Date.now()});
        }catch(error){
          if(!current())return;
          catalogObservations.set(row.key,{group:"unavailable",checked:Date.now()});stopped=true;break;
        }
      }
      if(!current())return;
      renderCatalog();
      status("mcp-center-message",stopped?"Page check stopped. Remaining connections were not checked.":"Page check finished. Other connections were not refreshed.");
    },"mcp-center-message");
  }
  for(const id of ["search","provider","status-filter","sort"])get("mcp-center-"+id).addEventListener(id==="search"?"input":"change",()=>{if(active)return;catalogPage=0;renderCatalog();});
  get("mcp-center-prev").addEventListener("click",()=>{if(active)return;catalogPage--;renderCatalog();});
  get("mcp-center-next").addEventListener("click",()=>{if(active)return;catalogPage++;renderCatalog();});
  get("mcp-center-refresh").addEventListener("click",checkCatalog);
  function accessToken(){return verifiedAccess?token:"";}
  function applyScope(projectId,connectionId){preferredScope={project:projectId,connection:connectionId};}
  var input=get("mcp-token"),project=get("mcp-project"),connection=get("mcp-connection"),runs=get("mcp-runs"),output=get("mcp-output");
  var endpoint=location.origin+"/mcp";
  get("mcp-endpoint").textContent=endpoint;
  function status(id,key,kind){var node=get(id);node.className="status"+(kind?" "+kind:"");if(window.bridgeSetUiText)window.bridgeSetUiText(node,key);else node.textContent=key;}
  var reviewedCopySequence=0;
  function clearReviewedCopyStatus(){reviewedCopySequence++;var node=get("mcp-reviewed-copy-status");node.hidden=true;node.textContent="";delete node.dataset.uiText;delete node.dataset.uiFormat;}
  function element(tag,text){var node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);return node;}
  var artifactFilter=get("mcp-artifact-filter"),artifactSearch=get("mcp-artifact-search"),artifactCount=get("mcp-artifact-count"),artifactFormatSelect=get("mcp-artifact-format"),artifactMeta=get("mcp-artifact-meta"),artifactSelect=get("mcp-job-artifact");
  var artifactReadPreview=false,artifactPage=null;
  var jobStepCoverage=get("mcp-job-step-coverage");
  var artifactPager=get("mcp-artifact-pagination"),artifactPrev=get("mcp-artifact-prev"),artifactNext=get("mcp-artifact-next"),artifactPageLabel=get("mcp-artifact-page");
  function updateArtifactPager(busy){if(!artifactPager)return;artifactPager.hidden=!artifactPage;artifactPrev.disabled=busy||!artifactPage||artifactPage.offset===0;artifactNext.disabled=busy||!artifactPage||artifactPage.next_offset===null;if(artifactPage)artifactFormatText(artifactPageLabel,t=>artifactCatalogLabel(artifactPage,t));else{artifactPageLabel.textContent="";delete artifactPageLabel.dataset.uiFormat;}}
  function artifactFormatText(node,format){if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(node,format);else node.textContent=format(x=>x);}
  function resetArtifactFilter(){artifactPage=null;updateArtifactPager(true);artifactChoices=[];artifactReadPreview=false;artifactSelect.replaceChildren();if(artifactFilter){artifactFilter.hidden=true;artifactSearch.value="";artifactFormatSelect.value="all";for(const node of [artifactCount,artifactMeta]){node.textContent="";delete node.dataset.uiFormat;delete node.dataset.uiText;}}}
  function selectedArtifact(){return artifactSelection(artifactChoices,artifactSelect.value);}
  function updateArtifactMeta(){
    var item=selectedArtifact(),selected=scope();
    artifactFormatText(artifactMeta,t=>item?[t("Project")+": "+selected.project_id,t("CI connection")+": "+selected.connection_id,t("Job")+": "+selectedJob,t("Execution")+": "+(item.execution??t("Unknown")),item.size===null?t("Unknown size"):item.size+" B",t("Expiry unknown"),diagnosticArtifactPath(item.path)?t("Text preview supported"):item.download?t("Download descriptor returned; access not checked"):t("Download not confirmed")].join(" · "):"");
  }
  function clearArtifactPreview(){if(artifactReadPreview){artifactReadPreview=false;get("mcp-job-output").textContent="";status("mcp-job-status","Select an artifact");}}
  function refreshArtifactFilter(){
    if(!artifactFilter)return;
    var n=renderFilteredArtifacts(artifactSelect,artifactChoices,artifactSearch.value,artifactFormatSelect.value,function(item){return item.path+(item.execution===undefined?"":" · "+item.execution);},element);
    artifactFormatText(artifactCount,t=>t(n?"Matching artifacts on this page":"No matching artifacts on this page")+": "+n+"/"+artifactChoices.length);
    updateArtifactMeta();controls(!!active);
  }
  if(artifactFilter){artifactSearch.addEventListener("input",()=>{if(active)return;clearArtifactPreview();refreshArtifactFilter();});artifactFormatSelect.addEventListener("change",()=>{if(active)return;clearArtifactPreview();refreshArtifactFilter();});artifactSelect.addEventListener("change",()=>{if(active)return;clearArtifactPreview();updateArtifactMeta();controls(false);});}
  function controls(busy){catalogControls(busy);for(const row of Array.from(get("mcp-center-rows").children)){const button=Array.from(row.children).find(node=>node.tagName==="BUTTON"||node.tag==="button");if(button)button.disabled=busy;}get("mcp-connect").disabled=busy;get("mcp-refresh").disabled=busy;get("mcp-diagnose").disabled=busy||!selectedRun;get("mcp-copy-json").disabled=busy||!raw;get("mcp-save-json").disabled=busy||!verifiedAccess||!selectedRun||!raw;get("mcp-compact").disabled=busy||!verifiedAccess||!selectedRun;get("mcp-delta").disabled=busy||!verifiedAccess||!selectedRun||!compactSnapshot;get("mcp-analysis-discard").disabled=busy;get("mcp-baseline").disabled=busy||!selectedRun;get("mcp-compare").disabled=busy||!verifiedAccess||!selectedRun||!observedRuns.has(get("mcp-baseline").value)||get("mcp-baseline").value===selectedRun;
    ["mcp-job-details","mcp-job-tests","mcp-job-artifacts"].forEach(function(id){get(id).disabled=busy||!selectedJob;});
    get("mcp-job-read-log").disabled=busy||!selectedJob||!stepChoices.length;
    get("mcp-job-read-artifact").disabled=busy||!selectedJob||!diagnosticArtifactPath(selectedArtifact()?.path);if(artifactFilter){artifactSearch.disabled=busy;artifactFormatSelect.disabled=busy;artifactSelect.disabled=busy;}updateArtifactPager(busy);
  }
  function invalidate(){epoch++;if(active)active.abort();active=null;controls(false);}
  function clearJob(){selectedJob="";stepChoices=[];jobStepCoverage.hidden=true;jobStepCoverage.textContent="";delete jobStepCoverage.dataset.uiFormat;resetArtifactFilter();get("mcp-job-panel").hidden=true;get("mcp-job-output").textContent="";var nameNode=get("mcp-job-name");nameNode.textContent="";delete nameNode.dataset.uiFormat;delete nameNode.dataset.uiText;get("mcp-job-step").replaceChildren();get("mcp-job-artifact").replaceChildren();status("mcp-job-status","");controls(!!active);}
  function clearAnalysis(reset){clearReviewedCopyStatus();reviewKind=null;if(reset)compactSnapshot=null;get("mcp-analysis").hidden=true;get("mcp-analysis-results").replaceChildren();for(const id of ["mcp-analysis-meta","mcp-analysis-checkpoint","mcp-raw-meta"]){const node=get(id);node.textContent="";delete node.dataset.uiFormat;delete node.dataset.uiText;}}
  function clearDetails(){clearAnalysis(true);get("mcp-comparison").hidden=true;get("mcp-baseline").replaceChildren();selectedRun="";raw="";output.textContent="";get("mcp-details-summary").replaceChildren();get("mcp-job-search-holder").replaceChildren();get("mcp-job-list").replaceChildren();get("mcp-details-panel").hidden=true;clearJob();}
  function renderSummary(data){
    var box=get("mcp-details-summary");box.replaceChildren();
    function line(key,kind){var node=element("p");node.className=kind;if(window.bridgeSetUiText)window.bridgeSetUiText(node,key);else node.textContent=key;box.appendChild(node);}
    if(data.workflows_status==="unavailable"){
      line("Workflow list unavailable: pagination could not be verified. The run status is known, but the number of workflows is unknown.","error");
      if(data.workflows_error?.reason==="missing_cursor")line("CircleCI returned a list without the information needed to check whether more workflows exist. The bridge cannot confirm the total. Open this run in CircleCI to compare; retry later if needed.","meta");
    }
    if(data.workflows_status==="partial")line("Workflow list is partial: only individually verified workflows are shown; totals are unknown.","error");
    var observation=pipelineObservation(data.pipeline_errors);
    if(observation){
      line(observation.key,observation.kind);
      if(observation.count!==null){var countLine=element("p"),label=element("span");countLine.className="meta";if(window.bridgeSetUiText)window.bridgeSetUiText(label,"Reported pipeline errors");else label.textContent="Reported pipeline errors";countLine.appendChild(label);countLine.appendChild(element("span",": "+observation.count));box.appendChild(countLine);}
    }
  }

  function appendJobListCoverage(data){
    // Count only arrays already used by the existing renderer, before its
    // local identity/dedup/display limits. Never imply a provider job total.
    var workflowRows=Array.isArray(data.workflows)?data.workflows:[],listed=0,fallback=0,arrays=0,fallbackArrays=0,missing=0;
    for(const entry of workflowRows){
      if(entry&&typeof entry==="object"&&Array.isArray(entry.jobs)){listed+=entry.jobs.length;arrays++;}
      else if(entry&&typeof entry==="object"&&Array.isArray(entry.failed_jobs)){fallback+=entry.failed_jobs.length;arrays++;fallbackArrays++;}
      else missing++;
    }
    var displayed=get("mcp-job-list").children.length,candidates=listed+fallback,box=get("mcp-details-summary");
    function line(render){formatLine(box,"p",render).className="meta";}
    line(tr=>tr("Displayed jobs")+": "+displayed+" · "+tr("Returned candidate job records")+": "+(arrays?candidates:tr("Not available")));
    if(arrays){
      line(tr=>tr("Job-list records")+": "+listed+" · "+tr("Failed-job fallback records")+": "+fallback);
      if(!candidates)line(tr=>tr("Returned job-list arrays contain zero candidates; total unknown."));
      if(fallbackArrays)line(tr=>tr("Failed-job fallback may omit successful jobs."));
      if(candidates>displayed)line(tr=>tr("Some returned candidates are not displayed by existing local identity, deduplication or display limits."));
    }else line(tr=>tr("No job-list array was returned; total unknown."));
    if(arrays&&missing)line(tr=>tr("Some returned workflow entries have no job-list array."));
    line(tr=>tr("Provider total is not inferred from these cards."));
    line(tr=>tr("Job cards reflect the opened run response, not subsequent report previews."));
  }

  var githubContext=null,githubListener=null,githubEpoch=0;
  if(document.getElementById("gha-panel")?.dataset?.private==="true")window.bridgeAttachGithub=function(listener){if(typeof listener==="function"){githubListener=listener;listener(githubContext);}};
  function publishGithubContext(value){githubContext=value;if(githubListener)githubListener(value);}
  function resetGithubContext(){githubEpoch++;publishGithubContext(null);}

  function disconnect(){privateSecurity.reset();invalidate();resetGithubContext();sessionActive=false;verifiedAccess=false;token="";input.value="";projects=[];observedRuns.clear();resetCatalog();project.replaceChildren();connection.replaceChildren();runs.replaceChildren();clearDetails();get("mcp-runs-panel").hidden=true;status("mcp-message","MCP access has not been verified.");status("mcp-runs-status","");status("mcp-details-status","");}
  function scope(){return {project_id:project.value,connection_id:connection.value};}
  function chooseConnections(){
    connection.replaceChildren();
    var item=projects.find(function(p){return p.id===project.value;});
    if(item)item.connections.filter(function(c){return c.provider==="circleci";}).forEach(function(c){var option=element("option",c.id);option.value=c.id;connection.appendChild(option);});
  }
  async function readBounded(response){
    if(!response.body)throw Error("MCP response unavailable.");
    var reader=response.body.getReader(),decoder=new TextDecoder(),size=0,text="";
    try{while(true){var part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>1500000)throw Error("MCP response exceeds the size limit.");text+=decoder.decode(part.value,{stream:true});}return text+decoder.decode();}
    finally{await reader.cancel().catch(function(){});reader.releaseLock();}
  }
  async function call(name,args,signal,explicit){
    if(!["get_bridge_info","list_projects","list_recent_runs","get_run_history","get_run_details","diagnose_run","compare_runs","get_job_details","get_job_logs","get_job_test_results","list_job_artifacts","get_job_artifact","github_actions_list_runs","github_actions_get_run","github_actions_list_jobs","github_actions_list_artifacts","github_actions_get_job_logs","github_actions_test_summary","github_actions_read_text_artifact","github_actions_diagnose_run","github_actions_compare_runs"].includes(name))throw Error("Unsupported MCP tool.");
    var id=++sequence,protocol="2026-07-28";
    var browserRoute=location.protocol==="https:";
    var remembered=explicit?explicit.session:sessionActive,credential=explicit?explicit.key:token;
    var response=await fetch(browserRoute?"/browser/mcp":"/mcp",{method:"POST",headers:{...(browserRoute?{"X-Znect-Browser":"1"}:{}),...(!remembered?{Authorization:"Bearer "+credential}:{}),"Content-Type":"application/json",Accept:"application/json, text/event-stream","MCP-Protocol-Version":protocol,"Mcp-Method":"tools/call","Mcp-Name":name},credentials:remembered?"same-origin":"omit",cache:"no-store",redirect:"error",referrerPolicy:browserRoute?"same-origin":"no-referrer",signal:signal,body:JSON.stringify({jsonrpc:"2.0",id:id,method:"tools/call",params:{name:name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":protocol,"io.modelcontextprotocol/clientCapabilities":{}}}})});
    if(response.status===401)throw Error("MCP access denied.");
    if(response.status===429)throw Error("Rate limited. Wait before requesting again.");
    if(response.status===502||response.status===503){var unavailable=await readBounded(response).then(JSON.parse).catch(()=>null);throw Error(unavailable?.provider_error==="circleci_upstream_error"?"CircleCI API unavailable. Retry without changing your keys.":"Bridge or provider temporarily unavailable. Retry without changing your keys.");}if(!response.ok)throw Error("MCP request failed.");
    var text=await readBounded(response),payload;
    if((response.headers.get("content-type")||"").includes("text/event-stream")){
      var blocks=text.split(/\r?\n\r?\n/);
      for(var block of blocks){var data=block.split(/\r?\n/).filter(function(line){return line.startsWith("data:");}).map(function(line){return line.slice(5).trimStart();}).join("\n");if(!data)continue;var candidate=JSON.parse(data);if(candidate.id===id){payload=candidate;break;}}
    }else payload=JSON.parse(text);
    if(!payload||payload.jsonrpc!=="2.0"||payload.id!==id||payload.error||!payload.result)throw Error("MCP tool failed.");
    if(payload.result.isError){var failure=null,providerOutage=false,catalogChanged=false;try{var detail=JSON.parse(payload.result.content[0].text);catalogChanged=detail?.error==="artifact_catalog_snapshot_changed";providerOutage=detail?.provider_error==="circleci_upstream_error";failure=jobFailureSummary(detail);}catch{}var error=Error(catalogChanged?"Artifact catalog changed or invalid. Reload artifacts.":providerOutage?"CircleCI API unavailable. Retry without changing your keys.":failure?.code==="circleci_rate_limited"?"Rate limited. Wait before requesting again.":"MCP tool failed.");error.jobFailure=failure;throw error;}
    var item=payload.result.content;
    if(!Array.isArray(item)||item.length!==1||item[0].type!=="text"||typeof item[0].text!=="string")throw Error("Invalid MCP response.");
    return JSON.parse(item[0].text);
  }
  var privateSecurity=mountPrivateSecurityStatus("mcp",function(){var key=input.value.trim()||(verifiedAccess?token:"");return {key,session:sessionActive&&!input.value.trim(),generation:epoch};},function(s,signal){return call("get_bridge_info",{},signal,s);});
  if(document.getElementById("private-security")?.dataset?.enabled==="true")input.addEventListener("input",privateSecurity.reset);
  function controllerMessage(error,signal){return signal.aborted?"MCP request timed out.":(["MCP access denied.","Rate limited. Wait before requesting again.","MCP request failed.","MCP tool failed.","Invalid MCP response.","Artifact catalog changed or invalid. Reload artifacts.","MCP response exceeds the size limit.","MCP response unavailable.","CircleCI API unavailable. Retry without changing your keys.","Bridge or provider temporarily unavailable. Retry without changing your keys."].includes(error&&error.message)?error.message:"MCP request failed.");}
  async function perform(work,statusId){
    invalidate();var version=epoch,controller=new AbortController();active=controller;controls(true);
    var timeout=setTimeout(function(){controller.abort();},65000);
    var current=function(){return version===epoch;};
    try{await work(controller.signal,current);}
    catch(error){if(current()){var safe=["MCP access denied.","Rate limited. Wait before requesting again.","MCP request failed.","MCP tool failed.","Invalid MCP response.","Artifact catalog changed or invalid. Reload artifacts.","MCP response exceeds the size limit.","MCP response unavailable.","No registered project has a CircleCI connection.","CircleCI API unavailable. Retry without changing your keys.","Bridge or provider temporarily unavailable. Retry without changing your keys."].includes(error&&error.message)?error.message:"MCP request failed.";status(statusId,controller.signal.aborted?"MCP request timed out.":safe,"error");if(statusId==="mcp-job-status"&&error?.jobFailure)get("mcp-job-output").textContent=JSON.stringify(error.jobFailure,null,2);}}
    finally{clearTimeout(timeout);if(current()){active=null;controls(false);}}
  }
  // Reveal the completed panel after layout, not while it is still empty.
  // Explicit Open only; scope changes invalidate the pending navigation.
  function scrollToDetails(panel,version,id,jobId){
    function current(){return version===epoch&&selectedRun===id&&(!jobId||selectedJob===jobId)&&!panel.hidden;}
    function frame(fn){if(typeof window.requestAnimationFrame==="function")window.requestAnimationFrame(fn);else fn();}
    frame(function(){frame(function(){
      if(!current())return;
      panel.scrollIntoView({behavior:"instant",block:"start"});
      frame(function(){
        if(!current())return;
        var top=panel.getBoundingClientRect().top;
        if(Math.abs(top)>8&&typeof window.scrollTo==="function")
          window.scrollTo({top:Math.max(0,window.scrollY+top),behavior:"instant"});
      });
    });});
  }
  function openRun(id,diagnose){
    if((!token&&!sessionActive)||!validJobId(id)||!observedRuns.has(id)||active)return;
    clearAnalysis(true);get("mcp-comparison").hidden=true;clearJob();get("mcp-job-search-holder").replaceChildren();get("mcp-job-list").replaceChildren();selectedRun=id;output.textContent="";raw="";get("mcp-details-summary").replaceChildren();var panel=get("mcp-details-panel");panel.hidden=false;
    status("mcp-details-status","Loading run details…");
    var task=perform(async function(signal,current){var data=await call(diagnose?"diagnose_run":"get_run_details",Object.assign(scope(),{run_id:id},diagnose?{mode:"observed"}:{}),signal);if(!current())return;if(data.run?.id!==id||data.run.projectId!==project.value||data.project?.id!==project.value||data.project.provider!=="circleci"||data.connection?.id!==connection.value||data.connection.provider!=="circleci")throw Error("Invalid MCP response.");raw=JSON.stringify(data,null,2);output.textContent=raw;var bytes=new TextEncoder().encode(raw).length,partial=data.response_truncated===true||data.diagnostics_summary?.incomplete===true||data.network_budget?.limit_reached===true;var rawScope=mcpReviewScope(diagnose?"Observed run diagnosis":"Run details",data.project.id,data.connection.id,data.run.id);artifactFormatText(get("mcp-raw-meta"),tr=>tr("Report size")+": "+bytes+" B · "+tr(partial?"Coverage is incomplete.":"Completeness not verified")+(bytes>600000?" · "+tr("Export exceeds the size limit."):"")+mcpReviewScopeLabel(rawScope,tr));renderSummary(data);var displayedJobs=renderJobs(data);appendJobListCoverage(data);renderJobSearch(displayedJobs);fillComparisonChoices();var primaryPartial=partial||!!data.diagnostics_summary?.incomplete;status("mcp-details-status",primaryPartial?"Run details loaded partially.":"MCP response received.",primaryPartial?"":"good");},"mcp-details-status");
    var version=epoch;
    if(!diagnose)task.then(function(){scrollToDetails(panel,version,id);});
  }
  // Only job identifiers observed in the selected run can be opened. No arbitrary IDs or URLs.
  function renderJobs(data){
    var box=get("mcp-job-list");box.replaceChildren();var seen=new Set(),displayed=[];
    for(var entry of Array.isArray(data.workflows)?data.workflows:[]){
      if(!entry||typeof entry!=="object")continue;
      var jobs=Array.isArray(entry.jobs)?entry.jobs:Array.isArray(entry.failed_jobs)?entry.failed_jobs.map(function(report){return report?.job;}):[];
      for(var job of jobs){
        if(!validJobId(job?.id)||seen.has(job.id)||job.projectId!==project.value||job.workflowId!==(entry.workflow?.id||entry.workflow_id)|| (job.runId!==undefined&&job.runId!==selectedRun))continue;
        seen.add(job.id);
        // Only presentation of the already admitted job; filtering and click coordinates are unchanged.
        var row=element("div");row.className="job";var main=element("div");main.className="run-main";
        const titleText=String(job.name||job.id);var title=element("div",titleText);title.className="run-title";main.appendChild(title);
        const workflowId=entry.workflow?.id||entry.workflow_id,workflowName=entry.workflow?.name;
        const name=typeof workflowName==="string"&&workflowName.trim()?workflowName:null,wid=typeof workflowId==="string"&&workflowId?workflowId:null;
        const workflowText=tr=>tr("Workflow")+": "+(name?name+(wid&&wid!==name?" · "+wid:""):wid||tr("Not available"));
        var workflowLine=formatLine(main,"p",workflowText);
        workflowLine.className="meta";workflowLine.style.overflowWrap="anywhere";
        const statusKey=typeof job.status==="string"&&job.status.trim()?job.status:"unknown",shownJobId=job.id;
        const jobText=tr=>tr("Job ID")+": "+shownJobId+" · "+tr("Observed job status")+": "+tr(statusKey);
        var jobLine=formatLine(main,"p",jobText);
        jobLine.className="meta";jobLine.style.overflowWrap="anywhere";
        row.appendChild(main);
        var button=element("button");button.type="button";if(window.bridgeSetUiText)window.bridgeSetUiText(button,"Job details");else button.textContent="Job details";
        (function(id,name){button.addEventListener("click",function(){openJob(id,name);});})(job.id,job.name||job.id);
        row.appendChild(button);box.appendChild(row);
        displayed.push({node:row,fields:[()=>titleText,workflowText,jobText]});
        if(seen.size>=200)return displayed;
      }
    }
    return displayed;
  }
  function renderJobSearch(rows){
    // Search only admitted job cards; the coverage list and original callbacks are untouched.
    var holder=get("mcp-job-search-holder");holder.replaceChildren();if(rows.length<2)return;
    var filterBox=element("div"),bar=element("div");bar.className="actions";
    var label=formatLine(bar,"label",tr=>tr("Search displayed jobs by name, workflow, Job ID or shown status")),input=element("input");
    input.id="mcp-displayed-job-search";input.type="search";input.maxLength=160;input.autocomplete="off";label.htmlFor=input.id;
    input.style.flex="1 1 160px";input.style.minWidth="0";bar.appendChild(input);
    var clear=formatLine(bar,"button",tr=>tr("Clear search"));clear.id="mcp-displayed-job-clear";clear.type="button";
    filterBox.appendChild(bar);
    var count=element("p");count.className="meta";count.id="mcp-displayed-job-count";count.setAttribute("role","status");count.setAttribute("aria-live","polite");filterBox.appendChild(count);
    formatLine(filterBox,"p",tr=>tr("Search affects displayed job rows only, not report or provider coverage.")).className="meta";holder.appendChild(filterBox);
    function current(){return filterBox.parentNode===holder&&input.parentNode===bar&&count.parentNode===filterBox;}
    // The count precedes the cards in DOM order. Use the same row formatters with the
    // new language rather than reading the old, not-yet-retranslated card text.
    function render(tr){
      var q=input.value.slice(0,160).trim().toLowerCase(),shown=0;
      for(const row of rows){row.node.hidden=!!q&&!row.fields.some(field=>field(tr).toLowerCase().includes(q));if(!row.node.hidden)shown++;}
      return tr("Showing displayed job rows (view only)")+": "+shown+" / "+rows.length+(shown===0?" · "+tr("No matching job rows in this displayed list."):"");
    }
    function update(){if(!current())return;clear.disabled=input.value==="";if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(count,render);else count.textContent=render(x=>x);}
    input.addEventListener("input",update);clear.addEventListener("click",function(){if(!current())return;input.value="";update();});update();
  }
  function fillChoices(id,choices,label){var select=get(id);select.replaceChildren();choices.forEach(function(item,index){var option=element("option");if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(option,function(){return label(item);});else option.textContent=label(item);option.value=String(index);select.appendChild(option);});}
  function openJob(id,name){if(active||(!token&&!sessionActive)||!selectedRun||!validJobId(id))return;clearJob();selectedJob=id;var nameNode=get("mcp-job-name"),heading=tr=>String(name)+" · "+tr("Job ID")+": "+id;if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(nameNode,heading);else nameNode.textContent=heading(x=>x);get("mcp-job-panel").hidden=false;var task=loadJob("details");var version=epoch,run=selectedRun;if(task)task.then(function(){scrollToDetails(get("mcp-job-panel"),version,run,id);});}
  function mcpJobTextReceipt(operation,data){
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
  function mcpJobTextReceiptLabel(receipt,tr){
    return (receipt.partial?tr("Partial response — some data may be missing.")+" · ":"")+tr(receipt.kind)+": "+
      (receipt.bytes===null?tr("No text field returned; response metadata displayed."):
        tr(receipt.bytes===0?"The returned text is empty; no conclusion about provider records.":"Returned text displayed")+" · "+tr("Displayed text (UTF-8 bytes)")+": "+receipt.bytes)+
      " · "+tr("Provider-original completeness not independently verified.")+
      (receipt.logSource?" · "+tr("Displayed log response scope")+": "+tr("Job ID")+" "+receipt.logSource.job+" · "+tr("Step")+" "+receipt.logSource.step+" · "+tr("Execution")+" "+receipt.logSource.execution+" · "+tr("Stream")+" "+receipt.logSource.stream+" · "+tr("Changing selectors does not change this displayed response."):"");
  }
  function loadJob(operation,choice){
    if(active||!selectedJob||(!token&&!sessionActive))return;
    var id=selectedJob,selected=scope(),names={details:"get_job_details",logs:"get_job_logs",tests:"get_job_test_results",artifacts:"list_job_artifacts",artifact:"get_job_artifact"};
    if(!Object.prototype.hasOwnProperty.call(names,operation))return;
    var args=Object.assign({},selected,{job_id:id}),priorPage=operation==="artifacts"&&choice?.page===true?artifactPage:null;
    if(operation==="artifacts"&&choice?.page===true&&(!priorPage||!jobInteger(choice.offset,1000)))return;
    var search=priorPage?artifactSearch.value:"",format=priorPage?artifactFormatSelect.value:"all";
    if(operation==="logs"){if(!choice||!jobInteger(choice.step,100000)||!jobInteger(choice.execution,10000)||!["stdout","stderr"].includes(choice.stream))return;Object.assign(args,{step_num:choice.step,execution:choice.execution,stream:choice.stream,max_chars:30000});}
    if(operation==="tests")args.max_chars=30000;
    if(operation==="artifact"){if(!choice||!diagnosticArtifactPath(choice.path)||(choice.execution!==undefined&&!jobInteger(choice.execution,10000)))return;Object.assign(args,{artifact_path:choice.path,execution:choice.execution,max_chars:30000});}
    artifactReadPreview=false;if(operation==="artifacts")resetArtifactFilter();
    status("mcp-job-status","Loading job data…");get("mcp-job-output").textContent="";
    return perform(async function(signal,current){
      var pageArgs=null;
      if(operation==="artifacts"){
        var info=await call("get_bridge_info",{},signal);if(!current()||selectedJob!==id)return;
        if(priorPage&&!hasArtifactCatalogV2(info))throw Error("Artifact catalog changed or invalid. Reload artifacts.");
        if(hasArtifactCatalogV2(info)){pageArgs=artifactCatalogArgs(priorPage,priorPage?choice.offset:0);Object.assign(args,pageArgs);}
        if(priorPage){artifactSearch.value=search;artifactFormatSelect.value=format;}
      }
      var data=await call(names[operation],args,signal);if(!current()||selectedJob!==id)return;
      try{validateJobResponse(data,id,selected.project_id,selected.connection_id,operation,choice);}catch{throw Error("Invalid MCP response.");}
      if(operation==="details"){var inventory=jobLogChoiceInventory(data.job),retained=retainedLogChoiceIndex(stepChoices,get("mcp-job-step").value,inventory.choices);stepChoices=inventory.choices;fillChoices("mcp-job-step",stepChoices,function(item){return jobLogChoiceLabel(item,window.bridgeTranslate);});if(retained>=0)get("mcp-job-step").value=String(retained);const explicitlyIncomplete=data.job?.stepsInventoryIncomplete===true;artifactFormatText(jobStepCoverage,t=>jobLogCoverageText(inventory,t,explicitlyIncomplete));jobStepCoverage.hidden=false;}
      if(operation==="artifacts"){if(pageArgs){try{artifactPage=validateArtifactCatalogPage(data,pageArgs,priorPage);}catch{throw Error("Artifact catalog changed or invalid. Reload artifacts.");}}artifactChoices=jobArtifactInventory(data);if(artifactFilter){artifactFilter.hidden=false;refreshArtifactFilter();}}
      var text=operation==="logs"?data.output:operation==="tests"?data.results:operation==="artifact"?data.content:undefined;
      get("mcp-job-output").textContent=typeof text==="string"?text:JSON.stringify(data,null,2);artifactReadPreview=operation==="artifact";
      var textReceipt=mcpJobTextReceipt(operation,data);
      if(textReceipt){
        var receiptStatus=get("mcp-job-status");receiptStatus.className="status";
        artifactFormatText(receiptStatus,tr=>mcpJobTextReceiptLabel(textReceipt,tr));
      }else status("mcp-job-status",data.truncated===true||data.response_truncated===true||data.network_budget?.limit_reached===true||data.network_budget?.upstream_rate_limited===true||(operation==="artifacts"&&artifactPage&&!artifactPage.provider_pagination_verified)?"Partial response — some data may be missing.":"Job data loaded.");
    },"mcp-job-status");
  }
  get("mcp-job-close").addEventListener("click",function(){invalidate();clearJob();});
  get("mcp-job-details").addEventListener("click",function(){loadJob("details");});
  get("mcp-job-tests").addEventListener("click",function(){loadJob("tests");});
  get("mcp-job-artifacts").addEventListener("click",function(){loadJob("artifacts");});
  if(artifactPager){artifactPrev.addEventListener("click",()=>{if(artifactPage&&artifactPage.offset>0)loadJob("artifacts",{page:true,offset:Math.max(0,artifactPage.offset-artifactPage.page_limit)});});artifactNext.addEventListener("click",()=>{if(artifactPage&&artifactPage.next_offset!==null)loadJob("artifacts",{page:true,offset:artifactPage.next_offset});});}
  get("mcp-job-read-log").addEventListener("click",function(){var item=stepChoices[Number(get("mcp-job-step").value)];if(item)loadJob("logs",Object.assign({},item,{stream:get("mcp-job-stream").value}));});
  get("mcp-job-read-artifact").addEventListener("click",function(){var item=selectedArtifact();if(item&&diagnosticArtifactPath(item.path))loadJob("artifact",item);});
  async function fetchRuns(signal,current){
    runs.replaceChildren();observedRuns.clear();clearDetails();status("mcp-runs-status","Loading runs…");
    var data=await call("list_recent_runs",Object.assign(scope(),{limit:20}),signal);
    if(!current())return;
    if(!Array.isArray(data.runs)||data.runs.length>20||data.project?.id!==project.value||data.project.provider!=="circleci"||data.runs.some(r=>!validJobId(r?.id)||r.projectId!==project.value)||new Set(data.runs.map(r=>r.id)).size!==data.runs.length)throw Error("Invalid MCP response.");
    status("mcp-runs-status",data.runs.length?"MCP response received.":"No recent runs were returned.","good");
    data.runs.forEach(function(run){observedRuns.set(run.id,{id:run.id,status:typeof run.status==="string"?run.status.slice(0,40):"unknown",at:typeof run.createdAt==="string"?run.createdAt.slice(0,40):""});
      var row=element("div");row.className="run";
      var info=element("div");info.className="run-main";var title=element("div",run.commitMessage||run.branch||run.id);title.className="run-title";info.appendChild(title);var meta=element("div");meta.className="meta";meta.appendChild(element("span",(run.branch||"")+" · "));var runStatus=element("span");if(window.bridgeSetUiText)window.bridgeSetUiText(runStatus,run.status||"unknown");else runStatus.textContent=run.status||"unknown";meta.appendChild(runStatus);info.appendChild(meta);
      // Present only the already-admitted bounded record. The provider emits canonical UTC ISO timestamps.
      const observed=observedRuns.get(run.id),clipped=typeof run.createdAt==="string"&&run.createdAt.length>40,parsed=Date.parse(observed.at);
      const shownTime=!clipped&&observed.at.length===24&&Number.isFinite(parsed)&&new Date(parsed).toISOString()===observed.at?observed.at:null;
      const context=formatLine(info,"p",tr=>tr("Run ID")+": "+observed.id+" · "+tr("Observed creation time")+": "+(shownTime??tr("date unavailable"))+(clipped?" · "+tr("Creation time field truncated."):""));
      context.className="meta";context.style.overflowWrap="anywhere";
      // The admitted outcome alone does not establish an ended lifecycle.
      const phase=run.providerPhase,phaseLabel=phase==="queued"?"Queued":phase==="started"?"Started":phase==="ended"?"Ended":"Unknown";
      const lifecycle=formatLine(info,"p",tr=>tr("Observed lifecycle phase")+": "+tr(phaseLabel));lifecycle.className="meta run-lifecycle";
      row.appendChild(info);
      var button=element("button");if(window.bridgeSetUiText)window.bridgeSetUiText(button,"Open");else button.textContent="Open";button.type="button";
      button.addEventListener("click",function(){openRun(run.id,false);});row.appendChild(button);runs.appendChild(row);
    });
  }
  function connect(resume){
    var supplied=resume===true?"":input.value.trim();if(sessionControl&&resume!==true)sessionControl.changed();disconnect();sessionActive=resume===true;
    if(!supplied&&!sessionActive){status("mcp-message","Enter your MCP access token");return;}
    token=supplied;status("mcp-message","Loading registered projects…");
    var task=perform(async function(signal,current){
      var data=await call("list_projects",{},signal);if(!current())return;
      if(!Array.isArray(data.projects))throw Error("Invalid MCP response.");
      projects=data.projects.filter(function(p){return typeof p.id==="string"&&Array.isArray(p.connections)&&p.connections.some(function(c){return c.provider==="circleci";});});
      var githubCatalog=!!githubListener&&data.projects.some(p=>Array.isArray(p.connections)&&p.connections.some(c=>c.provider==="github-actions"));
      if(githubCatalog){
        verifiedAccess=true;var gv=githubEpoch;
        publishGithubContext({projects:data.projects,read:function(path,tool,args,signal){if(!verifiedAccess||gv!==githubEpoch||!tool.startsWith("github_actions_"))throw Error("GitHub request failed.");return call(tool,args,signal);}});
      }
      if(githubCatalog||projects.length){catalog=centerRows(data.projects,githubCatalog);verifiedAccess=true;get("mcp-project-center").hidden=false;var gh=get("mcp-center-provider").querySelector?.('option[value="github-actions"]');if(gh)gh.hidden=!githubCatalog;renderCatalog();}
      if(!projects.length){if(githubCatalog){status("mcp-message","MCP access verified. Select a GitHub Actions connection.","good");return;}throw Error("No registered project has a CircleCI connection.");}
      projects.forEach(function(p){var option=element("option",projectIdentityLabel(p.id,p.name));option.value=p.id;project.appendChild(option);});if(preferredScope&&projects.some(p=>p.id===preferredScope.project))project.value=preferredScope.project;chooseConnections();if(preferredScope&&Array.from(connection.options||[]).some(o=>o.value===preferredScope.connection))connection.value=preferredScope.connection;preferredScope=null;verifiedAccess=true;
      get("mcp-runs-panel").hidden=false;status("mcp-message","MCP access verified. AI client authorization is separate.","good");
      try{await fetchRuns(signal,current);}catch(error){if(current())status("mcp-runs-status",controllerMessage(error,signal),"error");}
    },"mcp-message");
    var version=epoch;return task.then(function(){return version===epoch&&verifiedAccess;});
  }
  get("mcp-connect").addEventListener("click",function(event){lastConnectAttempt=connect(sessionActive&&!input.value.trim()?true:event);});
  function logout(revokeRemembered){var remembered=sessionActive||sessionControl?.hasRemembered();disconnect();if(sessionControl){sessionControl.changed();if(remembered&&revokeRemembered!==false)void sessionControl.revoke();}}
  get("mcp-disconnect").addEventListener("click",logout);
  function refresh(){if((token||sessionActive)&&project.value&&connection.value)perform(fetchRuns,"mcp-runs-status");}
  project.addEventListener("change",function(){chooseConnections();refresh();});
  connection.addEventListener("change",refresh);
  get("mcp-refresh").addEventListener("click",function(){if(!active)refresh();});
  function formatLine(parent,tag,fn){var n=element(tag);if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(n,fn);else n.textContent=fn(x=>x);parent.appendChild(n);return n;}
  // Display already validated reference counts, never infer complete log coverage.
  function evidenceCoverageText(items,count,tr){
    var shown=items.length,base=tr("Returned evidence coordinates / observed matches")+": "+shown+" / "+(count===null?tr("Not available"):count);
    return base+(count===null?" · "+tr("Observed match count not supplied."):count===0?" · "+tr("No observed matches in the returned finding."):shown<count?" · "+tr("Some observed matches have no returned coordinate."):"");
  }
  function mcpReviewScope(kind,p,c,id,baseline=null){
    // The existing caller has already admitted this response. Capture only
    // its scalar presentation identity, not mutable selection or new data.
    if(![p,c,id].every(v=>typeof v==="string"&&v))return null;
    if(kind==="Comparison report"&&(typeof baseline!=="string"||!baseline))return null;
    return {kind,project:p,connection:c,run:id,baseline};
  }
  function mcpReviewScopeLabel(receipt,tr){
    if(!receipt)return "";
    return " · "+tr("Report scope")+": "+tr(receipt.kind)+" · "+tr("Project")+": "+receipt.project+" · "+tr("CI connection")+": "+receipt.connection+
      (receipt.baseline?" · "+tr("Baseline run")+": "+receipt.baseline+" · "+tr("Current run")+": "+receipt.run:" · "+tr("Run ID")+": "+receipt.run);
  }
  function showCompact(result,decoded){
    var box=get("mcp-analysis-results");box.replaceChildren();
    formatLine(box,"p",tr=>tr("Root cause is unconfirmed. Rule confidence is not causal probability."));
    formatLine(box,"p",tr=>tr(decoded.incomplete?"Coverage is incomplete.":"Coverage is limited to the inspected excerpts."));
    if(!decoded.findings.length)formatLine(box,"p",tr=>tr("No rule matches in the observed excerpts."));
    for(const f of decoded.findings){
      var section=element("section");section.className="workflow";formatLine(section,"h3",()=>f.fingerprint);
      formatLine(section,"p",tr=>tr("Possible cause")+" · "+tr("Rule confidence")+": "+tr(f.confidence)+" · "+tr("Occurrences")+": "+f.occurrences);
      formatLine(section,"p",tr=>tr(f.recommendation));
      var evidence=element("details");formatLine(evidence,"summary",tr=>tr("Evidence coordinates"));
      formatLine(evidence,"p",tr=>tr("Coordinates refer only to inspected excerpts, not full logs."));
      formatLine(evidence,"p",tr=>evidenceCoverageText(f.evidence,f.occurrences,tr));
      for(const e of f.evidence)formatLine(evidence,"p",tr=>e.job_id+" · "+tr("Step")+" "+e.step_num+" · "+e.stream+" · "+tr("Lines")+" "+e.line_start+"–"+e.line_end+(e.execution===undefined?"":" · execution "+e.execution));
      section.appendChild(evidence);box.appendChild(section);
    }
    function meta(id,fn){var n=get(id);if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(n,fn);else n.textContent=fn(x=>x);}
    var reportScope=mcpReviewScope(result.profile==="delta"?"Report changes":"Compact report",result.full?.project?.id,result.full?.connection?.id,result.full?.run?.id);
    meta("mcp-analysis-meta",tr=>tr(result.profile==="delta"?"Report changes":"Compact report")+" · "+tr("Report size")+": "+result.bytes+" B · "+tr(decoded.incomplete?"Coverage is incomplete.":"Complete for the observed report scope.")+mcpReviewScopeLabel(reportScope,tr));
    meta("mcp-analysis-checkpoint",tr=>tr("Checkpoint")+": "+result.checkpoint+(result.baseline?" · "+tr("Previous checkpoint")+": "+result.baseline+" · "+tr("Unchanged sections")+": "+result.unchanged+"/2":""));
    get("mcp-analysis").hidden=false;raw=result.serialized;output.textContent=raw;compactSnapshot=result.full;reviewKind="compact";
  }
  function previewCompact(delta){
    if(active||!verifiedAccess||!validJobId(selectedRun)||delta&&!compactSnapshot)return;
    var id=selectedRun,p=project.value,c=connection.value,prior=delta?compactSnapshot:null;
    clearAnalysis(!delta);raw="";output.textContent="";
    status("mcp-details-status","Loading scoped analysis…");
    perform(async function(signal,current){
      var args={project_id:p,connection_id:c,run_id:id,mode:"observed",analysis:"rules-v1",report_format:"compact-v1"};
      if(prior)args.checkpoint=prior.checkpoint;
      var data=await call("diagnose_run",args,signal);
      if(!current()||selectedRun!==id||project.value!==p||connection.value!==c)return;
      var result,decoded;
      try{result=prepareCompactPreview(data,p,c,id,prior);decoded=decodeRunAnalysis(result.full,p,c,id);}catch{throw Error("Invalid MCP response.");}
      showCompact(result,decoded);status("mcp-details-status","Analysis loaded.","good");
    },"mcp-details-status");
  }
  function fillComparisonChoices(){
    var select=get("mcp-baseline");select.replaceChildren();var prompt=element("option");prompt.value="";if(window.bridgeSetUiText)window.bridgeSetUiText(prompt,"Choose an observed run");else prompt.textContent="Choose an observed run";select.appendChild(prompt);
    for(const entry of observedRuns.values()){if(entry.id===selectedRun)continue;var option=element("option");option.value=entry.id;var label=tr=>tr(entry.status)+" · "+entry.id+(entry.at?" · "+entry.at:"");if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(option,label);else option.textContent=label(x=>x);select.appendChild(option);}
    select.value="";get("mcp-comparison").hidden=false;controls(!!active);
  }
  function showComparison(data,view){
    var serialized=JSON.stringify(data,null,2),bytes=new TextEncoder().encode(serialized).length;if(bytes>600000)throw Error("Invalid MCP response.");
    var box=get("mcp-analysis-results");box.replaceChildren();
    formatLine(box,"p",tr=>tr("Observed comparison only; resolution is not verified."));
    formatLine(box,"p",tr=>tr("Execution equivalence is not verified."));
    if(view.incomplete)formatLine(box,"p",tr=>tr("Coverage is incomplete."));
    if(view.branch!=="same")formatLine(box,"p",tr=>tr("Different or unknown branch; job equivalence is not established."));
    formatLine(box,"h3",tr=>tr("Comparison findings"));
    if(!view.findings.length)formatLine(box,"p",tr=>tr("No comparison findings were returned."));
    // Filter only the already rendered local comparison cards; raw/export and job pairs stay unchanged.
    var findingRows=[];
    if(view.findings.length>1){
      var filterBar=element("div");filterBar.className="actions";
      var filterLabel=formatLine(filterBar,"label",tr=>tr("Filter returned findings by status")),filter=element("select");
      filter.id="mcp-comparison-findings-filter";filterLabel.htmlFor=filter.id;
      var statuses=[["all","All returned findings"],["newly_observed","Newly observed"],["repeated","Repeated observation"],["not_observed","Not observed (resolution not verified)"],["baseline_unknown","Baseline unknown"],["current_unknown","Current unknown"],["unknown","Unknown comparison"]];
      for(const [value,label] of statuses){var choice=formatLine(filter,"option",tr=>tr(label));choice.value=value;}
      filter.value="all";filterBar.appendChild(filter);box.appendChild(filterBar);
      var shown=view.findings.length,countLabel=tr=>tr("Showing returned comparison findings (view only)")+": "+shown+" / "+view.findings.length+(shown===0?" · "+tr("No returned findings with this status."):"");
      var filterCount=formatLine(box,"p",countLabel);filterCount.className="meta";filterCount.id="mcp-comparison-findings-filter-count";filterCount.setAttribute("role","status");filterCount.setAttribute("aria-live","polite");
      formatLine(box,"p",tr=>tr("Filtering affects this view only, not report export.")).className="meta";
      filter.addEventListener("change",function(){
        if(filterBar.parentNode!==box||filter.parentNode!==filterBar||filterCount.parentNode!==box)return;
        var selected=filter.value;
        if(!statuses.some(entry=>entry[0]===selected)){selected="all";filter.value=selected;}
        shown=0;
        for(const row of findingRows){row.node.hidden=selected!=="all"&&row.status!==selected;if(!row.node.hidden)shown++;}
        if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(filterCount,countLabel);else filterCount.textContent=countLabel(x=>x);
      });
    }
    for(const f of view.findings){var section=element("section");section.className="workflow";formatLine(section,"p",tr=>f.fingerprint+" · "+tr(f.status)+" · "+(f.before===null?tr("Not available"):f.before)+" → "+(f.after===null?tr("Not available"):f.after));var evidence=element("details");formatLine(evidence,"summary",tr=>tr("Evidence coordinates"));formatLine(evidence,"p",tr=>tr("Coordinates refer only to inspected excerpts, not full logs."));for(const [label,items,count] of [["Baseline run",f.baselineEvidence,f.before],["Current run",f.currentEvidence,f.after]]){formatLine(evidence,"h4",tr=>tr(label));formatLine(evidence,"p",tr=>evidenceCoverageText(items,count,tr));for(const e of items)formatLine(evidence,"p",tr=>e.run_id+" · "+e.job_id+" · "+tr("Step")+" "+e.step_num+" · "+e.stream+" · "+tr("Lines")+" "+e.line_start+"–"+e.line_end+(e.execution===undefined?"":" · execution "+e.execution));}section.appendChild(evidence);findingRows.push({node:section,status:f.status});box.appendChild(section);}
    formatLine(box,"h3",tr=>tr("Matched job observations"));
    if(!view.pairs.length)formatLine(box,"p",tr=>tr("No comparable job pairs were observed."));
    // User-controlled ordering of existing local rows only; observed duration is not cost.
    var matchRows=[];
    if(view.pairs.length>1){
      var sortBar=element("div");sortBar.className="actions";
      var sortLabel=formatLine(sortBar,"label",tr=>tr("Sort matched job observations")),sort=element("select");
      sort.id="mcp-comparison-pair-sort";sortLabel.htmlFor=sort.id;
      for(const [value,label] of [["original","Original order"],["current-duration","Current observed duration (longest first)"],["duration-increase","Observed duration increase (largest first)"],["failed-test-delta","Failed observed test records delta (highest first)"]]){
        var option=formatLine(sort,"option",tr=>tr(label));option.value=value;
      }
      sort.value="original";sortBar.appendChild(sort);box.appendChild(sortBar);
      sort.addEventListener("change",function(){
        // The comparison may have been replaced since the control was rendered.
        if(sortBar.parentNode!==box||sort.parentNode!==sortBar)return;
        var rows=matchRows.slice(),key=sort.value==="current-duration"?"currentDuration":sort.value==="duration-increase"?"deltaDuration":sort.value==="failed-test-delta"?"failedTestDelta":null;
        if(!key)sort.value="original";
        if(key)rows.sort(function(a,b){
          var av=a[key],bv=b[key],ak=Number.isSafeInteger(av)&&(key!=="currentDuration"||av>=0),bk=Number.isSafeInteger(bv)&&(key!=="currentDuration"||bv>=0);
          if(ak!==bk)return ak?-1:1;
          if(ak&&av!==bv)return av>bv?-1:1;
          return a.index-b.index;
        });
        rows.forEach(function(row){box.appendChild(row.node);});
      });
    }
    for(const x of view.pairs){var line=element("div");line.className="workflow";formatLine(line,"p",tr=>x.workflow+" / "+x.job+" · "+tr("Duration delta (ms)")+": "+(x.duration===null?tr("Not available"):x.duration)+" · "+tr("Failed observed test records delta")+": "+(x.failed===null?tr("Not available"):x.failed));formatLine(line,"p",tr=>tr("Failed / observed test records (not suite totals)")+": "+(x.observedTests?tr("Baseline run")+" "+x.observedTests.baselineFailed+" / "+x.observedTests.baselineTotal+" · "+tr("Current run")+" "+x.observedTests.currentFailed+" / "+x.observedTests.currentTotal+" · "+tr("Observed records delta")+": "+x.observedTests.deltaTotal:tr("Not available")));if(window.bridgeAppendDurationPair)window.bridgeAppendDurationPair(line,x.beforeDuration,x.afterDuration);matchRows.push({node:line,index:matchRows.length,currentDuration:x.afterDuration,deltaDuration:x.duration,failedTestDelta:x.failed});box.appendChild(line);}
    var reportScope=mcpReviewScope("Comparison report",data.scope?.project_id,data.scope?.connection_id,data.current_run_id,data.baseline_run_id);
    var label=tr=>tr("Report size")+": "+bytes+" B · "+tr(view.incomplete?"Coverage is incomplete.":"Complete for the observed report scope.")+mcpReviewScopeLabel(reportScope,tr),meta=get("mcp-analysis-meta");if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(meta,label);else meta.textContent=label(x=>x);
    get("mcp-analysis").hidden=false;raw=serialized;output.textContent=raw;reviewKind="comparison";
  }
  function compareObserved(){
    var id=selectedRun,baseline=get("mcp-baseline").value,p=project.value,c=connection.value;
    if(active||!verifiedAccess||!observedRuns.has(id)||!observedRuns.has(baseline)||id===baseline)return;
    clearAnalysis(false);raw="";output.textContent="";status("mcp-details-status","Loading scoped analysis…");
    perform(async function(signal,current){var data=await call("compare_runs",{project_id:p,connection_id:c,baseline_run_id:baseline,current_run_id:id},signal);if(!current()||selectedRun!==id||project.value!==p||connection.value!==c||get("mcp-baseline").value!==baseline)return;var view;try{view=decodeRunComparison(data,p,c,baseline,id);}catch{throw Error("Invalid MCP response.");}showComparison(data,view);status("mcp-details-status","Analysis loaded.","good");},"mcp-details-status");
  }
  get("mcp-baseline").addEventListener("change",()=>{if(reviewKind==="comparison"){clearAnalysis(false);raw="";output.textContent="";}controls(!!active);});
  get("mcp-compare").addEventListener("click",compareObserved);
  get("mcp-compact").addEventListener("click",()=>previewCompact(false));
  get("mcp-delta").addEventListener("click",()=>previewCompact(true));
  get("mcp-analysis-discard").addEventListener("click",()=>{clearAnalysis(false);raw="";output.textContent="";controls(!!active);});
  get("mcp-diagnose").addEventListener("click",function(){openRun(selectedRun,true);});
  get("mcp-copy-endpoint").addEventListener("click",async function(){try{await navigator.clipboard.writeText(endpoint);status("mcp-copy-status","Endpoint copied.");}catch{status("mcp-copy-status","Clipboard access is unavailable in this browser.");}});
  get("mcp-save-json").addEventListener("click",function(){if(active||!verifiedAccess||!selectedRun||!raw||output.textContent!==raw)return;status("mcp-details-status",requestReviewedJsonDownload(raw,project.value));});
  get("mcp-copy-json").addEventListener("click",async function(){if(active||!verifiedAccess||!selectedRun||!raw||output.textContent!==raw)return;clearReviewedCopyStatus();var version=epoch,copyId=reviewedCopySequence,captured=raw,run=selectedRun;function finish(key){if(version!==epoch||copyId!==reviewedCopySequence||active||!verifiedAccess||selectedRun!==run||raw!==captured||output.textContent!==captured||get("mcp-details-panel").hidden)return;get("mcp-reviewed-copy-status").hidden=false;status("mcp-reviewed-copy-status",key);}try{await navigator.clipboard.writeText(captured);finish("Run JSON copied.");}catch{finish("Clipboard access is unavailable in this browser.");}});
  window.addEventListener("pagehide",disconnect);
  mountConnectionFiles(accessToken,applyScope,function(){lastConnectAttempt=null;get("mcp-connect").click();return lastConnectAttempt;});
  sessionControl=mountBrowserSession("mcp",accessToken,function(){connect(true);},function(){sessionActive=true;token="";input.value="";},function(){logout(false);},function(){return epoch===0&&!input.value;});
})();
`;

export function hybridMcpLanding(oauthConfigured=false){
  return localizeStaticMarkup(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Znect CI Bridge</title><style>${DASHBOARD_CSS}${MODE_NAV_CSS}${UI_PREFERENCES_CSS}${MCP_PANEL_CSS}</style></head><body><main><header><div><h1>Znect CI Bridge</h1><p class="sub">Read-only MCP dashboard · registered Znect projects</p></div><span class="pill">MCP ACCESS</span></header>${modeNavigation("mcp","/","/connect/mcp")}${UI_PREFERENCES_HTML}${workspaceNavigation("mcp")}${oauthConfigured?MCP_PANEL_HTML.replace('<p id="oauth-setup-info">External OAuth not configured.</p>','<p><span>OAuth MCP endpoint:</span> <code>/mcp/oauth</code> <span>(same origin).</span></p><p>Configure your AI client for OAuth. External client authorization is not verified.</p>'):MCP_PANEL_HTML}</main><script>${UI_PREFERENCES_SCRIPT}</script><script>${MCP_PANEL_SCRIPT}</script></body></html>`);
}
