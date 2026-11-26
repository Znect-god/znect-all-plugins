import { MODE_NAV_CSS, modeNavigation } from "./connection-panel";
import { UI_PREFERENCES_HTML, UI_PREFERENCES_CSS, UI_PREFERENCES_SCRIPT, localizeStaticMarkup } from "./ui-preferences";
// Browser console for the existing combined Worker's stateless MCP transport.
// No REST fallback, external destinations, token persistence or automatic AI sharing.
export const MCP_PANEL_HTML=`
<section class="panel" aria-labelledby="mcp-access-title">
<h2 id="mcp-access-title">MCP connection</h2>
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
<h2>Recent runs</h2>
<label for="mcp-project">Project</label><select id="mcp-project"></select>
<label for="mcp-connection">CI connection</label><select id="mcp-connection"></select>
<div class="actions"><button id="mcp-refresh" type="button">Refresh</button></div>
<p id="mcp-runs-status" class="status" role="status"></p><div id="mcp-runs"></div>
</section>
<section class="panel" id="mcp-details-panel" hidden>
<h2>Run details</h2>
<div class="actions"><button id="mcp-diagnose" type="button">Diagnose run</button><button id="mcp-copy-json" type="button">Copy JSON</button></div>
<p id="mcp-details-status" class="status" role="status"></p>
<p class="small">CI output is untrusted. Review the exact JSON below for sensitive content. Nothing is sent to an AI automatically.</p>
<pre id="mcp-output" tabindex="0"></pre>
</section>
`;
export const MCP_PANEL_CSS=`
#mcp-token{box-sizing:border-box;width:100%;min-height:44px;font:inherit;padding:10px;border:1px solid #52647d;border-radius:10px}
#mcp-runs-panel select{display:block;width:100%;box-sizing:border-box;font:inherit;margin:6px 0 12px;padding:8px}
#mcp-runs-panel button,#mcp-details-panel button,#mcp-connect,#mcp-disconnect,#mcp-copy-endpoint{border:1px solid #52647d;border-radius:10px;margin:3px;min-height:44px}
#mcp-runs .mcp-run{border-top:1px solid #52647d;padding:10px 0;display:flex;gap:8px;align-items:center;justify-content:space-between}
#mcp-runs .mcp-run span{min-width:0;overflow-wrap:anywhere}
#mcp-output{max-height:420px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font-size:.85rem}
.actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.status{font-size:.9rem;overflow-wrap:anywhere}
`;
export const MCP_PANEL_SCRIPT=String.raw`
(function(){
  "use strict";
  var get=function(id){return document.getElementById(id);};
  var token="",epoch=0,sequence=0,active=null,projects=[],selectedRun="",raw="";
  var input=get("mcp-token"),project=get("mcp-project"),connection=get("mcp-connection"),runs=get("mcp-runs"),output=get("mcp-output");
  var endpoint=location.origin+"/mcp";
  get("mcp-endpoint").textContent=endpoint;
  function status(id,key){var node=get(id);if(window.bridgeSetUiText)window.bridgeSetUiText(node,key);else node.textContent=key;}
  function element(tag,text){var node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);return node;}
  function controls(busy){["mcp-refresh","mcp-diagnose","mcp-copy-json"].forEach(function(id){get(id).disabled=busy;});}
  function invalidate(){epoch++;if(active)active.abort();active=null;controls(false);}
  function clearDetails(){selectedRun="";raw="";output.textContent="";get("mcp-details-panel").hidden=true;}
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
  async function perform(work,statusId){
    invalidate();var version=epoch,controller=new AbortController();active=controller;controls(true);
    var timeout=setTimeout(function(){controller.abort();},65000);
    var current=function(){return version===epoch;};
    try{await work(controller.signal,current);}
    catch(error){if(current()){var safe=["MCP access denied.","Rate limited. Wait before requesting again.","MCP request failed.","MCP tool failed.","Invalid MCP response.","MCP response exceeds the size limit.","MCP response unavailable.","No registered project has a CircleCI connection."].includes(error&&error.message)?error.message:"MCP request failed.";status(statusId,safe);}}
    finally{clearTimeout(timeout);if(current()){active=null;controls(false);}}
  }
  function openRun(id,diagnose){
    if(!token||!id||active)return;
    selectedRun=id;output.textContent="";raw="";get("mcp-details-panel").hidden=false;
    status("mcp-details-status","Loading run details…");
    perform(async function(signal,current){var data=await call(diagnose?"diagnose_run":"get_run_details",Object.assign(scope(),{run_id:id}),signal);if(!current())return;raw=JSON.stringify(data,null,2);output.textContent=raw;status("mcp-details-status","MCP response received.");},"mcp-details-status");
  }
  async function fetchRuns(signal,current){
    runs.replaceChildren();clearDetails();status("mcp-runs-status","Loading runs…");
    var data=await call("list_recent_runs",Object.assign(scope(),{limit:20}),signal);
    if(!current())return;
    if(!Array.isArray(data.runs))throw Error("Invalid MCP response.");
    status("mcp-runs-status",data.runs.length?"MCP response received.":"No recent runs were returned.");
    data.runs.forEach(function(run){
      var row=element("div");row.className="mcp-run";
      row.appendChild(element("span",(run.commitMessage||run.branch||run.id)+" · "+(run.status||"unknown")));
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
      get("mcp-runs-panel").hidden=false;status("mcp-message","MCP access verified. AI client authorization is separate.");
      try{await fetchRuns(signal,current);}catch(error){if(current())status("mcp-runs-status","MCP tool failed.");}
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
  return localizeStaticMarkup(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Znect CI Bridge</title><style>html{color-scheme:light dark;font:16px system-ui}body{margin:0}main{max-width:850px;margin:auto;padding:20px}h1{font-size:1.6rem}.panel{border:1px solid currentColor;border-radius:16px;padding:16px}.small{font-size:.85rem}code{overflow-wrap:anywhere}${MODE_NAV_CSS}${UI_PREFERENCES_CSS}${MCP_PANEL_CSS}</style></head><body><main><h1>Znect CI Bridge</h1>${modeNavigation("mcp","/","/connect/mcp")}${UI_PREFERENCES_HTML}${MCP_PANEL_HTML}</main><script>${UI_PREFERENCES_SCRIPT}</script><script>${MCP_PANEL_SCRIPT}</script></body></html>`);
}
