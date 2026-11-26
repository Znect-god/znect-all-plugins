import { MODE_NAV_CSS, modeNavigation } from "./connection-panel";
import { PIPELINE_OBSERVATION_HELPER, DASHBOARD_CSS, UI_PREFERENCES_HTML, UI_PREFERENCES_CSS, UI_PREFERENCES_SCRIPT, localizeStaticMarkup } from "./ui-preferences";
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
<p id="mcp-message" class="status" role="status" aria-live="polite">MCP access has not been verified.</p>
<p class="small">This browser is an MCP client. Connecting here does not authorize another AI client.</p>
</section>
<section class="panel" id="mcp-runs-panel" hidden>
<h2 style="font-size:1.05rem;margin:0 0 12px">Recent runs</h2>
<div class="actions"><label for="mcp-project" style="margin:0">Project</label><select id="mcp-project" aria-label="Select Znect project"></select><label for="mcp-connection" style="margin:0">CI connection</label><select id="mcp-connection" aria-label="Select CircleCI connection"></select><button id="mcp-refresh" type="button">Refresh</button></div>
<p id="mcp-runs-status" class="status" role="status"></p><div id="mcp-runs"></div>
</section>
<section class="panel" id="mcp-details-panel" hidden>
<h2 style="font-size:1.05rem;margin:0 0 12px">Run details</h2>
<div class="actions"><button id="mcp-diagnose" type="button">Diagnose run</button><button id="mcp-copy-json" type="button">Copy JSON</button></div>
<p id="mcp-details-status" class="status" role="status"></p>
<div id="mcp-details-summary"></div>
<p class="small">CI output is untrusted. Review the exact JSON below for sensitive content. Nothing is sent to an AI automatically.</p>
<pre id="mcp-output" tabindex="0"></pre>
</section>
`;
export const MCP_PANEL_CSS=`
#mcp-endpoint{overflow-wrap:anywhere}
#mcp-copy-status:empty{display:none}
/* Ensure the final panel can align with the top even on short error responses. */
#mcp-details-panel{min-height:calc(100vh - 40px);overflow-anchor:none}
`;
export const MCP_PANEL_SCRIPT=String.raw`
(function(){
  "use strict";
  ${PIPELINE_OBSERVATION_HELPER}
  var get=function(id){return document.getElementById(id);};
  var token="",epoch=0,sequence=0,active=null,projects=[],selectedRun="",raw="";
  var input=get("mcp-token"),project=get("mcp-project"),connection=get("mcp-connection"),runs=get("mcp-runs"),output=get("mcp-output");
  var endpoint=location.origin+"/mcp";
  get("mcp-endpoint").textContent=endpoint;
  function status(id,key,kind){var node=get(id);node.className="status"+(kind?" "+kind:"");if(window.bridgeSetUiText)window.bridgeSetUiText(node,key);else node.textContent=key;}
  function element(tag,text){var node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);return node;}
  function controls(busy){get("mcp-connect").disabled=busy;get("mcp-refresh").disabled=busy;get("mcp-diagnose").disabled=busy||!selectedRun;get("mcp-copy-json").disabled=busy||!raw;}
  function invalidate(){epoch++;if(active)active.abort();active=null;controls(false);}
  function clearDetails(){selectedRun="";raw="";output.textContent="";get("mcp-details-summary").replaceChildren();get("mcp-details-panel").hidden=true;}
  function renderSummary(data){
    var box=get("mcp-details-summary");box.replaceChildren();
    function line(key,kind){var node=element("p");node.className=kind;if(window.bridgeSetUiText)window.bridgeSetUiText(node,key);else node.textContent=key;box.appendChild(node);}
    if(data.workflows_status==="unavailable")line("Workflow list unavailable: pagination could not be verified. The run status is known, but the number of workflows is unknown.","error");
    var observation=pipelineObservation(data.pipeline_errors);
    if(observation){
      line(observation.key,observation.kind);
      if(observation.count!==null){var countLine=element("p"),label=element("span");countLine.className="meta";if(window.bridgeSetUiText)window.bridgeSetUiText(label,"Reported pipeline errors");else label.textContent="Reported pipeline errors";countLine.appendChild(label);countLine.appendChild(element("span",": "+observation.count));box.appendChild(countLine);}
    }
  }
  function disconnect(){invalidate();token="";input.value="";projects=[];project.replaceChildren();connection.replaceChildren();runs.replaceChildren();clearDetails();get("mcp-runs-panel").hidden=true;status("mcp-message","MCP access has not been verified.");status("mcp-runs-status","");status("mcp-details-status","");}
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
  async function call(name,args,signal){
    if(!["list_projects","list_recent_runs","get_run_details","diagnose_run"].includes(name))throw Error("Unsupported MCP tool.");
    var id=++sequence,protocol="2026-07-28";
    var response=await fetch("/mcp",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json, text/event-stream","MCP-Protocol-Version":protocol,"Mcp-Method":"tools/call","Mcp-Name":name},credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:signal,body:JSON.stringify({jsonrpc:"2.0",id:id,method:"tools/call",params:{name:name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":protocol,"io.modelcontextprotocol/clientCapabilities":{}}}})});
    if(response.status===401)throw Error("MCP access denied.");
    if(response.status===429)throw Error("Rate limited. Wait before requesting again.");
    if(!response.ok)throw Error("MCP request failed.");
    var text=await readBounded(response),payload;
    if((response.headers.get("content-type")||"").includes("text/event-stream")){
      var blocks=text.split(/\r?\n\r?\n/);
      for(var block of blocks){var data=block.split(/\r?\n/).filter(function(line){return line.startsWith("data:");}).map(function(line){return line.slice(5).trimStart();}).join("\n");if(!data)continue;var candidate=JSON.parse(data);if(candidate.id===id){payload=candidate;break;}}
    }else payload=JSON.parse(text);
    if(!payload||payload.jsonrpc!=="2.0"||payload.id!==id||payload.error||!payload.result||payload.result.isError)throw Error("MCP tool failed.");
    var item=payload.result.content;
    if(!Array.isArray(item)||item.length!==1||item[0].type!=="text"||typeof item[0].text!=="string")throw Error("Invalid MCP response.");
    return JSON.parse(item[0].text);
  }
  function controllerMessage(error,signal){return signal.aborted?"MCP request timed out.":(["MCP access denied.","Rate limited. Wait before requesting again.","MCP request failed.","MCP tool failed.","Invalid MCP response.","MCP response exceeds the size limit.","MCP response unavailable."].includes(error&&error.message)?error.message:"MCP request failed.");}
  async function perform(work,statusId){
    invalidate();var version=epoch,controller=new AbortController();active=controller;controls(true);
    var timeout=setTimeout(function(){controller.abort();},65000);
    var current=function(){return version===epoch;};
    try{await work(controller.signal,current);}
    catch(error){if(current()){var safe=["MCP access denied.","Rate limited. Wait before requesting again.","MCP request failed.","MCP tool failed.","Invalid MCP response.","MCP response exceeds the size limit.","MCP response unavailable.","No registered project has a CircleCI connection."].includes(error&&error.message)?error.message:"MCP request failed.";status(statusId,controller.signal.aborted?"MCP request timed out.":safe,"error");}}
    finally{clearTimeout(timeout);if(current()){active=null;controls(false);}}
  }
  // Reveal the completed panel after layout, not while it is still empty.
  // Explicit Open only; scope changes invalidate the pending navigation.
  function scrollToDetails(panel,version,id){
    function current(){return version===epoch&&selectedRun===id&&!panel.hidden;}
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
    if(!token||!id||active)return;
    selectedRun=id;output.textContent="";raw="";get("mcp-details-summary").replaceChildren();var panel=get("mcp-details-panel");panel.hidden=false;
    status("mcp-details-status","Loading run details…");
    var task=perform(async function(signal,current){var data=await call(diagnose?"diagnose_run":"get_run_details",Object.assign(scope(),{run_id:id}),signal);if(!current())return;raw=JSON.stringify(data,null,2);output.textContent=raw;renderSummary(data);status("mcp-details-status",data.diagnostics_summary&&data.diagnostics_summary.incomplete?"Run details loaded partially.":"MCP response received.",data.diagnostics_summary&&data.diagnostics_summary.incomplete?"":"good");},"mcp-details-status");
    var version=epoch;
    if(!diagnose)task.then(function(){scrollToDetails(panel,version,id);});
  }
  async function fetchRuns(signal,current){
    runs.replaceChildren();clearDetails();status("mcp-runs-status","Loading runs…");
    var data=await call("list_recent_runs",Object.assign(scope(),{limit:20}),signal);
    if(!current())return;
    if(!Array.isArray(data.runs))throw Error("Invalid MCP response.");
    status("mcp-runs-status",data.runs.length?"MCP response received.":"No recent runs were returned.","good");
    data.runs.forEach(function(run){
      var row=element("div");row.className="run";
      var info=element("div");info.className="run-main";var title=element("div",run.commitMessage||run.branch||run.id);title.className="run-title";info.appendChild(title);var meta=element("div",(run.branch||"")+" · "+(run.status||"unknown"));meta.className="meta";info.appendChild(meta);row.appendChild(info);
      var button=element("button",window.bridgeTranslate?window.bridgeTranslate("Open"):"Open");button.type="button";
      button.addEventListener("click",function(){openRun(run.id,false);});row.appendChild(button);runs.appendChild(row);
    });
  }
  get("mcp-connect").addEventListener("click",function(){
    var supplied=input.value.trim();disconnect();
    if(!supplied){status("mcp-message","Enter your MCP access token");return;}
    token=supplied;status("mcp-message","Loading registered projects…");
    perform(async function(signal,current){
      var data=await call("list_projects",{},signal);if(!current())return;
      if(!Array.isArray(data.projects))throw Error("Invalid MCP response.");
      projects=data.projects.filter(function(p){return typeof p.id==="string"&&Array.isArray(p.connections)&&p.connections.some(function(c){return c.provider==="circleci";});});
      if(!projects.length)throw Error("No registered project has a CircleCI connection.");
      projects.forEach(function(p){var option=element("option",p.name||p.id);option.value=p.id;project.appendChild(option);});chooseConnections();
      get("mcp-runs-panel").hidden=false;status("mcp-message","MCP access verified. AI client authorization is separate.","good");
      try{await fetchRuns(signal,current);}catch(error){if(current())status("mcp-runs-status",controllerMessage(error,signal),"error");}
    },"mcp-message");
  });
  get("mcp-disconnect").addEventListener("click",disconnect);
  function refresh(){if(token&&project.value&&connection.value)perform(fetchRuns,"mcp-runs-status");}
  project.addEventListener("change",function(){chooseConnections();refresh();});
  connection.addEventListener("change",refresh);
  get("mcp-refresh").addEventListener("click",function(){if(!active)refresh();});
  get("mcp-diagnose").addEventListener("click",function(){openRun(selectedRun,true);});
  get("mcp-copy-endpoint").addEventListener("click",async function(){try{await navigator.clipboard.writeText(endpoint);status("mcp-copy-status","Endpoint copied.");}catch{status("mcp-copy-status","Clipboard access is unavailable in this browser.");}});
  get("mcp-copy-json").addEventListener("click",async function(){if(!raw)return;var version=epoch;try{await navigator.clipboard.writeText(raw);if(version===epoch)status("mcp-details-status","Run JSON copied.");}catch{if(version===epoch)status("mcp-details-status","Clipboard access is unavailable in this browser.");}});
  window.addEventListener("pagehide",disconnect);
})();
`;

export function hybridMcpLanding(){
  return localizeStaticMarkup(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Znect CI Bridge</title><style>${DASHBOARD_CSS}${MODE_NAV_CSS}${UI_PREFERENCES_CSS}${MCP_PANEL_CSS}</style></head><body><main><header><div><h1>Znect CI Bridge</h1><p class="sub">Read-only MCP dashboard · registered Znect projects</p></div><span class="pill">MCP ACCESS</span></header>${modeNavigation("mcp","/","/connect/mcp")}${UI_PREFERENCES_HTML}${MCP_PANEL_HTML}</main><script>${UI_PREFERENCES_SCRIPT}</script><script>${MCP_PANEL_SCRIPT}</script></body></html>`);
}
