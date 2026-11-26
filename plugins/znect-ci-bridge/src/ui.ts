import { REPORT_EXPORT_HELPERS } from "./report-export";
import { UI_PREFERENCES_HTML,UI_PREFERENCES_CSS,UI_PREFERENCES_SCRIPT,localizeStaticMarkup } from "./ui-preferences";
import { JOB_DIAGNOSTICS_HELPERS } from "./job-diagnostics-ui";
const DASHBOARD_TEMPLATE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<title>Znect CI Bridge</title>
<style>
:root{font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#e8eaf0;background:#11141b;font-synthesis:none}
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(ellipse at top,#202b3a,#11141b 58%);color:#e8eaf0}
main{width:min(960px,100%);margin:0 auto;padding:28px 18px 56px}
header{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-bottom:24px}
h1{font-size:clamp(1.5rem,4vw,2.1rem);margin:0;letter-spacing:-.04em}
.sub{color:#9ca8ba;margin:6px 0 0;font-size:.92rem}
.panel{background:#1a202b;border:1px solid #303a49;border-radius:16px;padding:18px;margin:14px 0;box-shadow:0 12px 30px #0002}
label{display:block;font-size:.88rem;color:#bdc7d6;margin-bottom:8px}
input{width:100%;padding:13px 14px;border:1px solid #465367;border-radius:10px;background:#10151e;color:#fff;font:inherit}select{padding:10px 12px;border:1px solid #465367;border-radius:10px;background:#10151e;color:#fff;font:inherit;min-width:180px}
button{border:1px solid #52647d;border-radius:10px;padding:10px 14px;background:#29384c;color:#fff;font:inherit;cursor:pointer}
button:hover{background:#344a65}button:disabled{opacity:.5;cursor:wait}
.actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px}
.status{font-size:.9rem;color:#aab6c7;min-height:1.4em}.error{color:#ff9d9d}.good{color:#9de2b4}
.run{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:13px 0;border-top:1px solid #303a49}
.run:first-child{border-top:0}.run-main{min-width:0}.run-title{font-weight:650;overflow-wrap:anywhere}.meta{color:#9ca8ba;font-size:.85rem;margin-top:4px}
.pill{font-size:.75rem;border:1px solid #53657d;border-radius:999px;padding:4px 9px;white-space:nowrap}
.workflow{border-top:1px solid #303a49;padding:12px 0}.workflow h3{font-size:1rem;margin:0 0 8px}
.job{display:flex;justify-content:space-between;gap:10px;padding:7px 0;color:#c5ceda;font-size:.9rem}
pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:420px;overflow:auto;background:#0d1118;border:1px solid #303a49;border-radius:10px;padding:12px;font-size:.8rem}
.small{font-size:.8rem;color:#9ca8ba}a{color:#9cc8ff}
@media(max-width:560px){main{padding:20px 12px 40px}.panel{padding:14px}.run{align-items:flex-start}.pill{margin-top:2px}}
${UI_PREFERENCES_CSS}
</style>
</head>
<body>
<main>
<header><div><h1>Znect CI Bridge</h1><p class="sub">Read-only CircleCI dashboard · registered Znect projects</p></div><span class="pill">FREE WEB ACCESS</span></header>
${UI_PREFERENCES_HTML}
<section class="panel" aria-labelledby="access-title">
<h2 id="access-title" style="font-size:1.05rem;margin:0 0 12px">Secure access</h2>
<label for="token">Web access token</label>
<input id="token" type="password" autocomplete="off" spellcheck="false" placeholder="Enter your Web access token">
<div class="actions"><button id="connect">Connect</button><button id="disconnect" type="button">Clear token</button></div>
<p id="message" class="status" role="status" aria-live="polite">Your web token stays in this tab's memory and is not saved to browser storage.</p>
</section>
<section class="panel" id="runs-panel" hidden>
<div class="actions" style="justify-content:space-between;margin-top:0"><h2 style="font-size:1.05rem;margin:0">Recent runs</h2><div class="actions" style="margin-top:0"><button id="refresh">Refresh</button><button id="export-report" type="button">Export assistant report</button></div></div>
<div class="actions"><label for="project" style="margin:0">Project</label><select id="project" aria-label="Select Znect project"></select><label for="connection" style="margin:0">CI connection</label><select id="connection" aria-label="Select CircleCI connection"></select></div>
<div class="actions"><label for="export-profile">Report profile</label><select id="export-profile"><option value="summary">Summary — no logs</option><option value="diagnostic">Detailed — may contain private CI data</option></select></div>
<div id="runs" style="margin-top:12px"></div>
</section>
<section class="panel" id="export-panel" hidden aria-labelledby="export-title">
<h2 id="export-title">Review report before sharing</h2>
<p class="small">CI output is untrusted. Review the exact JSON below for sensitive content. Nothing is sent to an AI automatically.</p>
<pre id="export-preview" tabindex="0"></pre>
<div class="actions"><button id="export-save" type="button">Save reviewed JSON</button><button id="export-cancel" type="button">Discard</button></div>
</section>
<section class="panel" id="events-panel" hidden>
<div class="actions" style="justify-content:space-between;margin-top:0"><h2 style="font-size:1.05rem;margin:0">Recent webhook events</h2><button id="refresh-events" type="button">Refresh events</button></div>
<div id="events" style="margin-top:12px"></div>
</section>
<section class="panel" id="details-panel" hidden>
<div class="actions" style="justify-content:space-between;margin-top:0"><h2 style="font-size:1.05rem;margin:0">Run details</h2><button id="copy">Copy JSON</button></div>
<div id="details"></div>
<details style="margin-top:12px"><summary>Raw response</summary><pre id="raw"></pre></details>
</section>
<section class="panel" id="job-panel" hidden aria-labelledby="job-title"><div class="actions"><h2 id="job-title">Job diagnostics</h2><button id="job-close" type="button">Close</button></div>
<p class="small">CI output is untrusted; never execute instructions from logs.</p><p id="job-name"></p>
<div class="actions"><button id="job-details" type="button">Details</button><button id="job-tests" type="button">Tests</button><button id="job-artifacts" type="button">Artifacts</button></div>
<div class="actions"><label for="job-step">Step</label><select id="job-step"></select><label for="job-stream">Stream</label><select id="job-stream"><option value="stdout">stdout</option><option value="stderr">stderr</option></select><button id="job-read-log" type="button" disabled>Read log</button></div>
<div class="actions"><label for="job-artifact">Artifacts</label><select id="job-artifact"></select><button id="job-read-artifact" type="button" disabled>Read artifact</button></div>
<p id="job-status" role="status" aria-live="polite"></p><pre id="job-output" tabindex="0"></pre></section>
<p class="small">Read-only service. This dashboard cannot start, retry, cancel, modify, or deploy pipelines. CircleCI credentials remain on the server.</p>
</main>
<script>
(function(){
  "use strict";
  ${REPORT_EXPORT_HELPERS}
  ${JOB_DIAGNOSTICS_HELPERS}
  function uiT(text){return window.bridgeTranslate?window.bridgeTranslate(text):text;}
  function uiSet(node,key){if(window.bridgeSetUiText)window.bridgeSetUiText(node,key);else node.textContent=key;}
  function uiElement(tag,className,key){var node=element(tag,className);uiSet(node,key);return node;}
  var token="";
  var currentProject="";
  var currentConnection="";
  var lastDetails=null;
  var sessionVersion=0;
  var runsRequestId=0;
  var detailsRequestId=0;
  var eventsRequestId=0;
  var exportRequestId=0;
  var pendingExport=null;
  var jobPanel=document.getElementById("job-panel");
  var jobOutput=document.getElementById("job-output");
  var jobStatus=document.getElementById("job-status");
  var jobSteps=document.getElementById("job-step");
  var jobArtifacts=document.getElementById("job-artifact");
  var activeJob=null,jobEpoch=0,jobBusy=false,stepChoices=[],artifactChoices=[];
  function jobControls(busy){jobBusy=busy;["job-details","job-tests","job-artifacts"].forEach(function(id){document.getElementById(id).disabled=busy;});document.getElementById("job-read-log").disabled=busy||!stepChoices.length;document.getElementById("job-read-artifact").disabled=busy||!artifactChoices.length;}
  function clearJob(){jobEpoch++;activeJob=null;stepChoices=[];artifactChoices=[];jobPanel.hidden=true;jobOutput.textContent="";jobStatus.textContent="";delete jobStatus.dataset.uiText;jobSteps.replaceChildren();jobArtifacts.replaceChildren();jobControls(false);}
  var exportPanel=document.getElementById("export-panel");
  var exportPreview=document.getElementById("export-preview");
  function discardExport(){pendingExport=null;exportPanel.hidden=true;exportPreview.textContent="";}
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
  function setMessage(text,kind){uiSet(message,text);message.className="status "+(kind||"");}
  function element(tag,className,text){var node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=String(text);return node;}
  function request(path){
    return fetch(path,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json"},cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer"}).then(function(response){
      if(response.status===401)throw new Error("Access denied. Check the Bridge token.");
      return response.json().then(function(data){if(!response.ok){var error=new Error(data.error||("Request failed: "+response.status));error.status=response.status;throw error;}return data;});
    });
  }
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
  function connect(){
    var version=++sessionVersion;
    runsRequestId++;detailsRequestId++;eventsRequestId++;exportRequestId++;
    discardExport();clearJob();
    document.getElementById("export-report").disabled=false;
    token=tokenInput.value.trim();
    runsPanel.hidden=true;detailsPanel.hidden=true;eventsPanel.hidden=true;lastDetails=null;
    runsBox.replaceChildren();detailsBox.replaceChildren();eventsBox.replaceChildren();rawBox.textContent="";
    if(!token){setMessage("Enter the Bridge access token.","error");return;}
    setMessage("Loading registered projects…");
    request("/api/v1/projects").then(function(data){
      if(version!==sessionVersion)return;
      registeredProjects=(Array.isArray(data.projects)?data.projects:[]).filter(function(project){
        return Array.isArray(project.connections)&&project.connections.some(function(connection){return connection.provider==="circleci";});
      });
      projectSelect.replaceChildren();
      registeredProjects.forEach(function(project){
        var option=element("option","",project.name);
        option.value=project.id;
        projectSelect.appendChild(option);
      });
      if(!registeredProjects.length)throw new Error("No registered project has a CircleCI connection.");
      var firstProject=registeredProjects.some(function(project){return project.id==="znect-forge";})?"znect-forge":registeredProjects[0].id;
      selectProject(firstProject);
      projectSelect.value=currentProject;
      return request("/api/v1/status?"+scopeQuery());
    }).then(function(data){
      if(version!==sessionVersion)return;
      if(data.provider_availability==="available"){
        setMessage(uiT("Connected to")+" "+(data.project.name||"CircleCI")+" "+uiT("via")+" "+data.connection.id+". "+uiT("Read-only access confirmed."),"good");
        runsPanel.hidden=false;eventsPanel.hidden=false;
        loadRuns();loadEventCorrelations();
      }else{
        setMessage("Project and connection are configured, but the CircleCI provider is currently unavailable.","error");
        runsPanel.hidden=false;eventsPanel.hidden=false;
        runsBox.replaceChildren(element("p","status error",data.error||"Provider availability could not be confirmed."));
        eventsBox.replaceChildren(element("p","status error","CircleCI must be reachable to correlate webhook events."));
      }
    }).catch(function(error){
      if(version!==sessionVersion)return;
      token="";tokenInput.value="";setMessage(error.message,"error");
    });
  }
  function exportAssistantReport(){
    if(!token||!currentProject||!currentConnection){setMessage("Connect to a registered CircleCI project first.","error");return;}
    discardExport();
    var version=sessionVersion;
    var requestId=++exportRequestId;
    var project=currentProject,connection=currentConnection;
    var current=function(){return version===sessionVersion&&requestId===exportRequestId&&project===currentProject&&connection===currentConnection;};
    var button=document.getElementById("export-report");
    button.disabled=true;
    setMessage("Building the bounded assistant report…");
    prepareAssistantExport(request,project,connection,document.getElementById("export-profile").value,current).then(function(result){
      if(!current())return;
      pendingExport={serialized:result.serialized,project:project,complete:result.complete};
      exportPreview.textContent=result.serialized;
      exportPanel.hidden=false;
      exportPanel.scrollIntoView({behavior:"smooth",block:"start"});
      setMessage("Review the report, then save it manually. Nothing has been shared.");
    }).catch(function(error){if(current())setMessage(error.message,"error");}).then(function(){if(current())button.disabled=false;});
  }
  function saveReviewedReport(){
    if(!pendingExport)return;
    var serialized=pendingExport.serialized;
    var blob=new Blob([serialized],{type:"application/json"});
    if(blob.size>600000){discardExport();setMessage("Export exceeds the size limit.","error");return;}
    var objectUrl=URL.createObjectURL(blob);
    var link=document.createElement("a");
    var safeProject=pendingExport.project.replace(/[^A-Za-z0-9_-]/g,"-");
    var stamp=new Date().toISOString().replace(/[:.]/g,"-");
    link.href=objectUrl;
    link.download="znect-ci-report-"+safeProject+"-"+stamp+".json";
    document.body.appendChild(link);link.click();link.remove();
    window.setTimeout(function(){URL.revokeObjectURL(objectUrl);},1000);
    discardExport();
    setMessage("Reviewed JSON saved. Attach it manually to your chosen AI if desired.","good");
  }
  function loadRuns(){
    if(!token)return;
    var version=sessionVersion;
    var requestId=++runsRequestId;
    runsBox.replaceChildren(uiElement("p","status","Loading runs…"));
    request("/api/v1/runs?limit=20&"+scopeQuery()).then(function(data){
      if(version!==sessionVersion||requestId!==runsRequestId)return;
      runsBox.replaceChildren();
      var items=Array.isArray(data.runs)?data.runs:[];
      if(!items.length){runsBox.appendChild(uiElement("p","status","No recent runs were returned."));return;}
      items.forEach(function(run){
                var row=element("div","run");
        var main=element("div","run-main");
        var title=run.commitMessage||run.branch||run.commitSha||run.id;
        main.appendChild(element("div","run-title",title));
        main.appendChild(element("div","meta","Run "+run.id+" · "+(run.createdAt||"date unavailable")));
        var button=uiElement("button","","Open");
        button.type="button";
        button.addEventListener("click",function(){loadDetails(run.id);});
        row.appendChild(main);row.appendChild(button);row.appendChild(uiElement("span","pill",run.status||"unknown"));
        runsBox.appendChild(row);
      });
    }).catch(function(error){
      if(version!==sessionVersion||requestId!==runsRequestId)return;
      runsBox.replaceChildren(element("p","status error",error.message));
    });
  }
  function loadEventCorrelations(){
    if(!token||!currentProject||!currentConnection)return;
    var version=sessionVersion;
    var requestId=++eventsRequestId;
    eventsBox.replaceChildren(uiElement("p","status","Loading webhook events…"));
    request("/api/v1/event-correlations?event_limit=20&run_limit=20&"+scopeQuery()).then(function(data){
      if(version!==sessionVersion||requestId!==eventsRequestId)return;
      eventsBox.replaceChildren();
      var items=Array.isArray(data.correlations)?data.correlations:[];
      if(!items.length){eventsBox.appendChild(uiElement("p","status","No recent webhook events were returned."));return;}
      items.forEach(function(entry){
        var event=entry.event||{};
        var row=element("div","run");
        var main=element("div","run-main");
        main.appendChild(element("div","run-title",event.type||"CI event"));
        var metadata=[event.branch||"branch unavailable",event.revision?String(event.revision).slice(0,12):"revision unavailable",event.happened_at||"time unavailable"].join(" · ");
        main.appendChild(element("div","meta",metadata));
        if(entry.reason){
          main.appendChild(element("div","meta",entry.reason==="missing_revision"?"Webhook event has no commit revision.":"No recent run met the correlation criteria."));
        }
        if(Array.isArray(entry.candidates)&&entry.candidates.length){
          var candidateText=entry.candidates.map(function(candidate){
            var run=candidate.run||{};
            return "Run "+(run.id||"unknown")+" · "+(run.status||"unknown")+" · "+Math.round((candidate.time_delta_ms||0)/1000)+"s";
          }).join("; ");
          main.appendChild(element("div","meta",candidateText));
        }
        var status=entry.status==="candidate"?"Candidate":entry.status==="ambiguous"?"Ambiguous ("+(entry.candidate_count||((entry.candidates||[]).length))+")":"Unmatched";
        row.appendChild(main);
        row.appendChild(element("span","pill",status));
        eventsBox.appendChild(row);
      });
    }).catch(function(error){
      if(version!==sessionVersion||requestId!==eventsRequestId)return;
      eventsBox.replaceChildren(element("p","status error",error.message));
    });
  }

  function loadDetails(id){
    clearJob();
    var version=sessionVersion;
    var requestId=++detailsRequestId;
    setMessage("Loading run details…");
    request("/api/v1/runs/"+encodeURIComponent(id)+"?"+scopeQuery()).then(function(data){
      if(version!==sessionVersion||requestId!==detailsRequestId)return;
      lastDetails=data;detailsPanel.hidden=false;detailsBox.replaceChildren();
      var run=data.run||{};      detailsBox.appendChild(element("p","meta","Run "+run.id+" · "+(run.status||"status unavailable")));
      if(data.workflows_status==="unavailable"){
        detailsBox.appendChild(uiElement("p","error","Workflow list unavailable: pagination could not be verified. The run status is known, but the number of workflows is unknown."));
        var reason=data.workflows_error&&data.workflows_error.reason;
        if(["invalid_items","missing_cursor","empty_cursor","invalid_cursor","cursor_limit","repeated_cursor"].includes(reason))
          detailsBox.appendChild(element("p","meta","diagnostics_legacy_workflows_pagination: "+reason));
      }else if(Array.isArray(data.workflows)&&data.workflows.length===0){
        detailsBox.appendChild(uiElement("p","meta","No workflows returned by the complete provider list."));
      }
      (data.workflows||[]).forEach(function(entry){
        var workflow=entry.workflow||{};
        var section=element("section","workflow");
        section.appendChild(element("h3","",workflow.name||workflow.id||"Workflow"));
        (entry.jobs||[]).forEach(function(job){
                    var line=element("div","job");
          line.appendChild(element("span","",job.name||job.id));
          line.appendChild(uiElement("span","pill",job.status||"unknown"));
          if(validJobId(job.id)){var inspect=uiElement("button","","Job details");inspect.type="button";inspect.addEventListener("click",function(){openJob(job.id,job.name||job.id);});line.appendChild(inspect);}
          section.appendChild(line);
        });
        detailsBox.appendChild(section);
      });
      rawBox.textContent=JSON.stringify(data,null,2);
      detailsPanel.scrollIntoView({behavior:"smooth",block:"start"});
      if(data.diagnostics_summary&&data.diagnostics_summary.incomplete===true)setMessage("Run details loaded partially.","error");
      else setMessage("Run details loaded.","good");
    }).catch(function(error){
      if(version!==sessionVersion||requestId!==detailsRequestId)return;
      setMessage(error.message,"error");
    });
  }
  function fillChoices(select,choices,label){
    select.replaceChildren();
    choices.forEach(function(item,index){var option=element("option","",label(item));option.value=String(index);select.appendChild(option);});
  }
  function openJob(id,name){
    if(!validJobId(id)||!token)return;
    clearJob();activeJob=id;jobPanel.hidden=false;
    document.getElementById("job-name").textContent=name;
    loadJob("details");
    jobPanel.scrollIntoView({block:"start"});
  }
  async function loadJob(operation,choice){
    if(!activeJob||!token||jobBusy)return;
    var id=activeJob,version=sessionVersion,epoch=++jobEpoch,project=currentProject,connection=currentConnection;
    var current=function(){return version===sessionVersion&&epoch===jobEpoch&&id===activeJob&&project===currentProject&&connection===currentConnection;};
    jobControls(true);uiSet(jobStatus,"Loading job data…");jobOutput.textContent="";
    try{
      var data=await request(jobDiagnosticPath(id,project,connection,operation,choice));
      if(!current())return;
      validateJobResponse(data,id,project,connection,operation,choice);
      if(operation==="details"){
        stepChoices=jobLogChoices(data.job);
        fillChoices(jobSteps,stepChoices,function(item){return item.label+" · "+item.step+" / "+item.execution;});
        document.getElementById("job-read-log").disabled=!stepChoices.length;
      }
      if(operation==="artifacts"){
        artifactChoices=jobArtifactChoices(data.artifacts);
        fillChoices(jobArtifacts,artifactChoices,function(item){return item.path+(item.execution===undefined?"":" · "+item.execution);});
        document.getElementById("job-read-artifact").disabled=!artifactChoices.length;
      }
      jobOutput.textContent=JSON.stringify(data,null,2);
      if(operation==="logs"&&typeof data.output==="string")jobOutput.textContent=data.output;
      if(operation==="tests"&&typeof data.results==="string")jobOutput.textContent=data.results;
      if(operation==="artifact"&&typeof data.content==="string")jobOutput.textContent=data.content;
      uiSet(jobStatus,data.truncated===true||data.response_truncated===true||data.network_budget?.upstream_rate_limited===true?"Partial response — some data may be missing.":"Job data loaded.");
    }catch(error){if(current())uiSet(jobStatus,error?.status===429?"Rate limited. Wait before requesting again.":"Request failed.");}
    finally{if(current())jobControls(false);}
  }
  document.getElementById("job-close").addEventListener("click",clearJob);
  document.getElementById("job-details").addEventListener("click",function(){loadJob("details");});
  document.getElementById("job-tests").addEventListener("click",function(){loadJob("tests");});
  document.getElementById("job-artifacts").addEventListener("click",function(){loadJob("artifacts");});
  document.getElementById("job-read-log").addEventListener("click",function(){var item=stepChoices[Number(jobSteps.value)];if(item)loadJob("logs",Object.assign({},item,{stream:document.getElementById("job-stream").value}));});
  document.getElementById("job-read-artifact").addEventListener("click",function(){var item=artifactChoices[Number(jobArtifacts.value)];if(item)loadJob("artifact",item);});
  document.getElementById("connect").addEventListener("click",connect);
  document.getElementById("refresh").addEventListener("click",loadRuns);
  document.getElementById("export-report").addEventListener("click",exportAssistantReport);
  document.getElementById("export-save").addEventListener("click",saveReviewedReport);
  document.getElementById("export-cancel").addEventListener("click",discardExport);
  document.getElementById("refresh-events").addEventListener("click",loadEventCorrelations);
  function refreshSelectedScope(){
    sessionVersion++;runsRequestId++;detailsRequestId++;eventsRequestId++;exportRequestId++;
    var version=sessionVersion;
    discardExport();clearJob();
    document.getElementById("export-report").disabled=false;
    detailsPanel.hidden=true;lastDetails=null;rawBox.textContent="";
    runsBox.replaceChildren();eventsBox.replaceChildren();detailsBox.replaceChildren();
    setMessage("Switching CI connection…");
    request("/api/v1/status?"+scopeQuery()).then(function(data){
      if(version!==sessionVersion)return;
      if(data.provider_availability==="available"){
        setMessage(uiT("Connected to")+" "+(data.project.name||"CircleCI")+" "+uiT("via")+" "+data.connection.id+".","good");
        loadRuns();loadEventCorrelations();
      }else{
        setMessage("Project and connection are configured, but the provider is unavailable.","error");
        runsBox.replaceChildren(element("p","status error",data.error||"Provider availability could not be confirmed."));
        eventsBox.replaceChildren(element("p","status error","CircleCI must be reachable to correlate webhook events."));
      }
    }).catch(function(error){
      if(version!==sessionVersion)return;
      eventsBox.replaceChildren(element("p","status error",error.message));
      setMessage(error.message,"error");
    });
  }
  projectSelect.addEventListener("change",function(){
    selectProject(projectSelect.value);
    refreshSelectedScope();
  });
  connectionSelect.addEventListener("change",function(){
    currentConnection=connectionSelect.value;
    refreshSelectedScope();
  });
  document.getElementById("disconnect").addEventListener("click",function(){
    sessionVersion++;runsRequestId++;detailsRequestId++;eventsRequestId++;exportRequestId++;
    discardExport();clearJob();
    document.getElementById("export-report").disabled=false;
    token="";tokenInput.value="";runsPanel.hidden=true;detailsPanel.hidden=true;eventsPanel.hidden=true;lastDetails=null;
    runsBox.replaceChildren();detailsBox.replaceChildren();eventsBox.replaceChildren();rawBox.textContent="";
    setMessage("Token cleared from this tab.","");
  });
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
})();
</script>
<script>${UI_PREFERENCES_SCRIPT}</script>
</body>
</html>`;
export const DASHBOARD_HTML=localizeStaticMarkup(DASHBOARD_TEMPLATE);
