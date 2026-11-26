import { UI_PREFERENCES_HTML,UI_PREFERENCES_CSS,UI_PREFERENCES_SCRIPT,localizeStaticMarkup } from "./ui-preferences";
import { BRIDGE_VERSION, peerOrigin, type BridgeMode, type BridgeTransport } from "./bridge-info";
export const MODE_NAV_CSS=`
.mode-nav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0 16px}
.mode-tab{display:flex;align-items:center;justify-content:center;gap:8px;position:relative;min-height:56px;padding:8px 10px;border:1px solid #52647d;border-radius:10px;color:inherit;text-decoration:none;box-sizing:border-box;font-size:.95rem;font-weight:600}
.mode-tab svg{width:20px;height:20px;flex:none}
.mode-tab[aria-current="page"]{border:2px solid #4e95f1;background:rgba(78,149,241,.13)}
.mode-tab[aria-disabled="true"]{opacity:.55}
.mode-slot{min-width:0}
.mode-slot .mode-tab{touch-action:pan-y pinch-zoom;user-select:none;-webkit-touch-callout:none}
.mode-tab:focus-visible{outline:3px solid #4e95f1;outline-offset:2px}
.mode-tip{position:absolute;inset:3px 6px;display:flex;align-items:center;justify-content:center;text-align:center;color:inherit;font-size:.78rem;line-height:1.2;overflow-wrap:anywhere;pointer-events:none}
.mode-tab[data-hint-open="true"]>svg,.mode-tab[data-hint-open="true"]>.mode-label{visibility:hidden}
.mode-tip[hidden]{display:none!important}
`;
// Local-only interaction. A long press never initiates navigation or network I/O.
export const MODE_HINT_SCRIPT=String.raw`
(function(){
  var nav=document.getElementById("mode-navigation");
  if(!nav)return;
  var tabs=Array.from(nav.querySelectorAll(".mode-tab"));
  var hold=null,timer=null,blocked=null,restoreTimer=null;
  function clearHold(){if(timer!==null)clearTimeout(timer);timer=null;hold=null;}
  function hide(){if(restoreTimer!==null)clearTimeout(restoreTimer);restoreTimer=null;tabs.forEach(function(tab){var tip=document.getElementById(tab.getAttribute("aria-describedby"));if(tip)tip.hidden=true;delete tab.dataset.hintOpen;});}
  function show(tab){hide();var tip=document.getElementById(tab.getAttribute("aria-describedby"));if(tip){tip.hidden=false;tab.dataset.hintOpen="true";}}
  function restoreLater(){if(restoreTimer!==null)clearTimeout(restoreTimer);restoreTimer=setTimeout(hide,5000);}
  function endPointer(event){
    if(!hold||hold.id!==event.pointerId)return;
    var visible=hold.tab.dataset.hintOpen==="true";
    clearHold();
    if(event.type==="pointerup"&&visible)restoreLater();else hide();
  }
  tabs.forEach(function(tab){
    tab.addEventListener("pointerdown",function(event){
      if(event.isPrimary===false||event.button!==0)return;
      clearHold();hide();blocked=null;
      hold={tab:tab,id:event.pointerId,x:event.clientX,y:event.clientY,type:event.pointerType};
      timer=setTimeout(function(){if(hold&&hold.tab===tab){blocked=tab;show(tab);timer=null;}},550);
    });
    tab.addEventListener("pointermove",function(event){
      if(hold&&hold.id===event.pointerId&&Math.hypot(event.clientX-hold.x,event.clientY-hold.y)>10){clearHold();hide();}
    });
    ["pointerup","pointercancel","pointerleave"].forEach(function(type){
      tab.addEventListener(type,endPointer);
    });
    tab.addEventListener("contextmenu",function(event){
      if(blocked===tab||(hold&&hold.tab===tab&&hold.type==="touch")){
        event.preventDefault();
      }
    });
    tab.addEventListener("click",function(event){
      if(blocked===tab){event.preventDefault();blocked=null;return;}
      hide();blocked=null;
    });
    tab.addEventListener("keydown",function(event){
      if(event.key==="F1"||event.key==="?"){event.preventDefault();clearHold();show(tab);}
      if(event.key==="Enter"||event.key===" ")blocked=null;
    });
    tab.addEventListener("keyup",function(event){if(event.key==="F1"||event.key==="?")restoreLater();});
    tab.addEventListener("blur",function(){clearHold();if(restoreTimer===null)hide();});
  });
  document.addEventListener("pointerup",endPointer);
  document.addEventListener("pointercancel",endPointer);
  document.addEventListener("pointerdown",function(event){if(!nav.contains(event.target)){clearHold();hide();blocked=null;}});
  document.addEventListener("keydown",function(event){if(event.key==="Escape"){clearHold();hide();}});
})();
`;
export function modeNavigation(active:BridgeMode,standardHref?:string,mcpHref?:string){
  const icon=(mode:BridgeMode)=>mode==="standard"
    ? '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg>'
    : '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M8 3v5m8-5v5M6 8h12v3a6 6 0 0 1-6 6v4m-6-10h12"/></svg>';
  const tab=(mode:BridgeMode,href?:string)=>{
    const label=mode==="mcp"?"MCP":"Without MCP";
    const body=icon(mode)+'<span class="mode-label">'+label+'</span>';
    const current=active===mode?' aria-current="page"':"";
    const safeHref=href==="/"||href==="/connect/mcp"?href:peerOrigin(href)?peerOrigin(href)+"/":undefined;
    const tipId="mode-tip-"+mode;
    const description=mode==="standard"?"REST API · GitHub · Web":"MCP Server · MCP Clients";
    const described=' aria-label="'+label+'" aria-describedby="'+tipId+'"';
    const content=body+'<span id="'+tipId+'" class="mode-tip" role="tooltip" hidden>'+description+'</span>';
    const link=safeHref?'<a class="mode-tab" href="'+safeHref+'" rel="noreferrer"'+current+described+'>'+content+'</a>':
      '<span class="mode-tab" aria-disabled="true" tabindex="0"'+current+described+'>'+content+'</span>';
    return '<div class="mode-slot">'+link+'</div>';
  };
  return localizeStaticMarkup('<nav id="mode-navigation" class="mode-nav" aria-label="Connection modes">'+tab("standard",standardHref)+tab("mcp",mcpHref)+'</nav><script>'+MODE_HINT_SCRIPT+'</script>');
}
export function hybridMcpLanding(){
  return localizeStaticMarkup(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Znect CI Bridge</title><style>html{color-scheme:light dark;font:16px system-ui}body{margin:0}main{max-width:850px;margin:auto;padding:20px}h1{font-size:1.6rem}.panel{border:1px solid currentColor;border-radius:16px;padding:16px}.small{font-size:.85rem}code{overflow-wrap:anywhere}${MODE_NAV_CSS}${UI_PREFERENCES_CSS}</style></head><body><main><h1>Znect CI Bridge</h1>${modeNavigation("mcp","/","/connect/mcp")}${UI_PREFERENCES_HTML}<section class="panel"><h2>MCP</h2><p><span>Endpoint</span>: <code>/mcp</code> <span>(same origin).</span></p><p>The MCP endpoint uses its own access token in an authorized MCP client. The web access token is not used here.</p><p>MCP client connectivity has not been verified by opening this page.</p><p>Use an authorized MCP client for diagnostics. No tokens are entered on this public page.</p></section></main><script>${UI_PREFERENCES_SCRIPT}</script></body></html>`);
}
export const CONNECTION_PANEL_CSS=MODE_NAV_CSS+`
.bridge-modes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:16px 0}
.bridge-mode{border:1px solid currentColor;border-radius:12px;padding:14px;min-width:0;overflow-wrap:anywhere}
.bridge-mode h3{margin:0 0 8px;font-size:1rem}.bridge-mode p{font-size:.9rem;margin:8px 0}
.bridge-mode a{display:inline-block;margin:8px 0}.bridge-mode button{min-height:44px}.bridge-mode [role=status]{font-size:.85rem}
.bridge-active{border-width:2px}.bridge-label{font-weight:600}
@media(max-width:560px){.bridge-modes{grid-template-columns:1fr}}
`;
const script=String.raw`
(function(){
 var panel=document.getElementById("bridge-connections");
 if(!panel)return;
 var epoch=0;
 var button=document.getElementById("bridge-check");
 var peer=panel.dataset.peer||"";
 var active=panel.dataset.mode;
 function status(id,text){var node=document.getElementById(id);if(window.bridgeSetUiText)window.bridgeSetUiText(node,text);else node.textContent=text;}
 function t(key){return window.bridgeTranslate?window.bridgeTranslate(key):key;}
 async function probe(origin,expected){
   var response=await fetch(origin+"/health",{method:"GET",credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(8000)});
   if(!response.ok)throw new Error("health");
   var data=await response.json();
   if(data.service!=="znect-ci-bridge"||data.active_mode!==expected||data.bridge_status!=="available"||data.permissions!=="read-only")throw new Error("identity");
   return data;
 }
 button.addEventListener("click",async function(){
   var current=++epoch;
   button.disabled=true;
   status("bridge-own-status","Checking…");
   if(peer)status("bridge-peer-status","Checking…");
   try{
     var own=await probe(location.origin,active);
     if(current===epoch)status("bridge-own-status",t("Bridge reachable")+" · "+own.product_version);
   }catch{if(current===epoch)status("bridge-own-status","Bridge not verified");}
   if(peer){
     try{
       var other=await probe(peer,active==="standard"?"mcp":"standard");
       if(current===epoch)status("bridge-peer-status",t("Bridge reachable")+" · "+other.product_version+" · "+t("client not verified"));
     }catch{if(current===epoch)status("bridge-peer-status","Not verified — offline, wrong identity or cross-origin access unavailable");}
   }
   if(current===epoch)button.disabled=false;
 });
})();
`;
export function connectionPanel(mode:BridgeMode,transport:BridgeTransport,configuredPeer?:string){
 const peer=peerOrigin(configuredPeer);
 // Only canonical HTTPS origin generated by URL parser; escape attribute delimiters.
 const safePeer=(peer??"").replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
 const own=mode==="standard"?"Without MCP":"With MCP";
 const other=mode==="standard"?"With MCP":"Without MCP";
 return localizeStaticMarkup(`<section class="panel" id="bridge-connections" data-mode="${mode}" data-peer="${safePeer}" aria-labelledby="bridge-title">
 <h2 id="bridge-title">Connection modes</h2>${modeNavigation(mode,mode==="standard"?"/":safePeer?safePeer+"/":undefined,mode==="mcp"?"/":safePeer?safePeer+"/":undefined)}<p><span>One Znect CI Bridge</span> · <span>version</span> ${BRIDGE_VERSION} · <span>read-only</span></p>
 <div class="bridge-modes"><section class="bridge-mode bridge-active"><h3>${own}</h3><p class="bridge-label"><span>Current mode</span> · ${transport}</p>
 <p id="bridge-own-status" role="status">Page loaded; health not checked</p><p>CircleCI: use an authenticated read probe.</p>
 ${mode==="mcp"?'<p>MCP client: call get_bridge_info, then get_status for your project. This page does not authenticate the AI client.</p><p><span>Endpoint</span>: <code>/mcp</code> <span>(same origin).</span></p>':'<p>Worker REST, webhook history and manual JSON export. MCP is not required.</p>'}</section>
 <section class="bridge-mode"><h3>${other}</h3><p class="bridge-label">Optional independent mode</p>
 <p id="bridge-peer-status" role="status">${peer?"Configured · not checked":"Not configured"}</p>
 ${peer?`<a href="${safePeer}/" rel="noreferrer">Open this mode</a>`:"<p>Ask the operator to configure the counterpart HTTPS origin. Both modes can run separately.</p>"}</section></div>
 <button id="bridge-check" type="button">Check Bridge availability</button>
 <p class="small">Bridge availability, CircleCI access and AI-client authorization are separate checks. No credentials are sent to the other mode.</p>
 </section><script>${script}</script>`);
}
export function connectionCsp(configuredPeer?:string){
 const peer=peerOrigin(configuredPeer);
 return "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'"+(peer?" "+peer:"")+"; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
}
export function mcpLanding(transport:"loopback-http"|"oauth-https",configuredPeer?:string){
 return localizeStaticMarkup(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Znect CI Bridge</title><style>html{color-scheme:light dark;font:16px system-ui}body{margin:0}main{max-width:850px;margin:auto;padding:20px}button{font:inherit;padding:10px}h1{font-size:1.6rem}.panel{border:1px solid currentColor;border-radius:16px;padding:16px}.small{font-size:.85rem}code{overflow-wrap:anywhere}${CONNECTION_PANEL_CSS}${UI_PREFERENCES_CSS}</style></head><body><main><h1>Znect CI Bridge</h1>${UI_PREFERENCES_HTML}${connectionPanel("mcp",transport,configuredPeer)}<p>Use an authorized MCP client for diagnostics. No tokens are entered on this public page.</p></main><script>${UI_PREFERENCES_SCRIPT}</script></body></html>`);
}
