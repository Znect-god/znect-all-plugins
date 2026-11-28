import {DASHBOARD_CSS,UI_PREFERENCES_CSS,UI_PREFERENCES_HTML,UI_PREFERENCES_SCRIPT,localizeStaticMarkup} from "./ui-preferences";
import {DASHBOARD_HTML} from "./ui";
import {hybridMcpLanding} from "./mcp-panel";
import {MODE_NAV_CSS,modeNavigation} from "./connection-panel";
import {AI_TUTOR_PANEL,AI_TUTOR_SCRIPT} from "./ai-tutor";

// Public-only navigation; never place capabilities in URLs or localStorage.
const NAV_CSS=".public-mode-links{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0}.public-mode-links a,.mode-tab{display:flex;align-items:center;justify-content:center;min-height:44px;padding:8px;box-sizing:border-box;border:2px solid #fb923c!important;border-radius:12px;color:#fed7aa!important;background:#3a261c;text-decoration:none;font-weight:700;text-align:center}.public-mode-links a:hover,.mode-tab:hover{background:#53331e}.public-mode-links a:focus-visible,.mode-tab:focus-visible{outline:3px solid #fdba74;outline-offset:3px}.mode-tab[aria-current=\"page\"]{background:#9a3412;color:#fff!important}:root[data-theme=\"light\"] .public-mode-links a,:root[data-theme=\"light\"] .mode-tab{border-color:#b45309!important;background:#fff2d6;color:#78350f!important}:root[data-theme=\"light\"] .mode-tab[aria-current=\"page\"]{background:#f5ce79}@media(max-width:340px){.public-mode-links{grid-template-columns:1fr}}";
const NAV='<nav class="public-mode-links"><a href="/connect/web">Web access</a><a href="/connect/mcp">MCP access</a></nav>';
export const PUBLIC_TAB_SESSION_SCRIPT="(function(){\n\"use strict\";\nconst name=\"znect-ci-bridge.public-tab.v1\",pattern=/^[a-f0-9]{64}[.][a-f0-9]{64}$/;\nfunction clear(){try{sessionStorage.removeItem(name);}catch{}}\nfunction valid(s){return !!s&&typeof s.webToken===\"string\"&&typeof s.mcpToken===\"string\"&&pattern.test(s.webToken)&&pattern.test(s.mcpToken)&&s.webToken!==s.mcpToken&&s.webToken.split(\".\")[0]===s.mcpToken.split(\".\")[0]&&typeof s.expiresAt===\"string\"&&Date.parse(s.expiresAt)>Date.now()&&Date.parse(s.expiresAt)<=Date.now()+7*86400000;}\nfunction read(){try{const s=JSON.parse(sessionStorage.getItem(name)||\"null\");if(valid(s))return s;}catch{}clear();return null;}\nfunction save(s){if(!valid(s))return false;try{sessionStorage.setItem(name,JSON.stringify({webToken:s.webToken,mcpToken:s.mcpToken,expiresAt:s.expiresAt}));return true;}catch{return false;}}\nwindow.znectPublicTab={read,save,clear};\n})();";
const DASHBOARD_TAB_SCRIPT="(function(){\n\"use strict\";\nconst mode=location.pathname===\"/connect/mcp\"?\"mcp\":\"web\",get=id=>document.getElementById(id);\nconst input=get(mode===\"mcp\"?\"mcp-token\":\"token\"),connect=get(mode===\"mcp\"?\"mcp-connect\":\"connect\"),disconnect=get(mode===\"mcp\"?\"mcp-disconnect\":\"disconnect\"),status=get(\"public-tab-status\");\nlet tracked=false;\nfunction show(){const s=window.znectPublicTab.read();if(!s){if(tracked){tracked=false;disconnect.click();}status.textContent=\"\";return;}if(!tracked){status.textContent=\"\";return;}const left=Math.max(0,Math.ceil((Date.parse(s.expiresAt)-Date.now())/1000));const time=Math.floor(left/3600)+\":\"+String(Math.floor(left%3600/60)).padStart(2,\"0\")+\":\"+String(left%60).padStart(2,\"0\");status.textContent=(document.documentElement.lang===\"ru\"?\"Сессия: осталось \":\"Session remaining: \")+time;}\nfunction restore(){const s=window.znectPublicTab.read();if(s){tracked=true;input.value=mode===\"mcp\"?s.mcpToken:s.webToken;connect.click();}show();}\ndisconnect.addEventListener(\"click\",()=>{window.znectPublicTab.clear();tracked=false;status.textContent=\"\";});\nconnect.addEventListener(\"click\",()=>{const s=window.znectPublicTab.read();if(s&&input.value.trim()!==(mode===\"mcp\"?s.mcpToken:s.webToken)){tracked=false;status.textContent=\"\";}},true);\nwindow.addEventListener(\"pageshow\",e=>{if(e.persisted)restore();});\nsetInterval(show,1000);restore();\n})();";
const KEY_DIAGNOSTIC_SCRIPT=String.raw`
(function(){
 const mcp=location.pathname==="/connect/mcp",get=id=>document.getElementById(id),input=get(mcp?"mcp-token":"token"),button=get(mcp?"mcp-connect":"connect"),out=get("public-key-diagnostic");
 if(!input||!button||!out)return;
 function report(value){
  const key=value.trim(),shape=/^[a-f0-9]{64}(?:[.][a-f0-9]{64})?$/.test(key),s=window.znectPublicTab.read(),ru=document.documentElement.lang==="ru";
  let detail=ru?(shape?"формат корректен":"неверный формат"):(shape?"valid format":"invalid format");
  if(s&&key===(mcp?s.webToken:s.mcpToken))detail=ru?"ключ другого режима":"key belongs to the other mode";
  else if(s&&key===(mcp?s.mcpToken:s.webToken))detail=ru?"совпадает с ключом текущей сессии":"matches current session key";
  out.textContent=(ru?"Введено: ":"Entered: ")+key.length+(ru?" символов · ":" characters · ")+detail;
 }
 input.addEventListener("input",()=>report(input.value));
 button.addEventListener("click",()=>report(input.value),true);
 get(mcp?"mcp-disconnect":"disconnect").addEventListener("click",()=>{out.textContent="";});
})();
`;
const notice='<section class="panel"><p>Enter your registered Web or MCP key directly. A saved independent connection does not require an active temporary session. No webhooks or browser-cookie login.</p><p id="public-tab-status" aria-live="off"></p><p id="public-key-diagnostic" role="status"></p><p><a href="/">Public session</a></p></section>';
// Reuse existing panels, but never start the private browser-cookie flow.
export function publicDashboard(mode:"web"|"mcp"):string{
 let html=mode==="web"?DASHBOARD_HTML.replace("</style>",MODE_NAV_CSS+"</style>").replace("</header>","</header>"+modeNavigation("standard","/","/connect/mcp").replace('href="/"','href="/connect/web"')):hybridMcpLanding(false).replace('href="/"','href="/connect/web"');
 html=html.replace("</style>",NAV_CSS+"</style>").replace("</header>","</header>"+notice)
  .replace(/^[^\n]*sessionControl=mountBrowserSession\([^\n]*$/m,"")
  .replaceAll("Your web token stays in this tab\'s memory and is not saved to browser storage.","Your session keys are kept in this browser tab until expiry or clearing.")
  .replace("runsPanel.hidden=false;eventsPanel.hidden=false;","runsPanel.hidden=false;eventsPanel.hidden=true;")
  .replaceAll('credentials:sessionActive?"same-origin":"omit"','credentials:"same-origin"');
 // Public MCP keys have a strict format. Keep the masked field available for retry;
 // the private dashboard's deliberately ephemeral credential flow is unchanged.
 if(mode==="mcp")html=html
  .replace('id="mcp-token" type="password" autocomplete="off"','id="mcp-token" type="password" autocomplete="off" autocapitalize="none" translate="no"')
  .replace('token=supplied;status("mcp-message","Loading registered projects…");','input.value=supplied;if(!/^[a-f0-9]{64}(?:[.][a-f0-9]{64})?$/.test(supplied)){status("mcp-message","Enter an existing registered MCP key (64 characters) or an automatic session key (129 characters).","error");return;}token=supplied;status("mcp-message","Loading registered projects…");')
  .replaceAll('"MCP access denied."','"MCP key is invalid or expired. Use the MCP key, not the Web key."')
  .replace('if(response.status===401)throw Error("MCP key is invalid or expired. Use the MCP key, not the Web key.");','if(response.status===401){var failure=await response.json().catch(()=>null);throw Error(failure?.error==="bridge_key_not_registered_or_expired"?"This key is not registered on this server or its temporary registration expired. Restore independent access on the personal session page.":"MCP key is invalid or expired. Use the MCP key, not the Web key.");}')
  .replaceAll('"MCP key is invalid or expired. Use the MCP key, not the Web key.","Rate limited.','"MCP key is invalid or expired. Use the MCP key, not the Web key.","This key is not registered on this server or its temporary registration expired. Restore independent access on the personal session page.","Rate limited.')
  .replace('if(response.status===429)throw Error("Rate limited. Wait before requesting again.");','if(response.status===403)throw Error("MCP access forbidden (HTTP 403). Check site access.");if(response.status===503)throw Error("MCP service unavailable (HTTP 503).");if(response.status===429)throw Error("Rate limited. Wait before requesting again.");')
  .replaceAll('"MCP request failed.","MCP tool failed."','"MCP request failed.","MCP access forbidden (HTTP 403). Check site access.","MCP service unavailable (HTTP 503).","MCP tool failed."');
 if(mode==="web")html=html
  .replace('if(response.status===401)throw new Error("Access denied. Check the Bridge token.");','if(response.status===401)return response.json().catch(()=>null).then(function(data){throw new Error(data?.error==="bridge_key_not_registered_or_expired"?"This key is not registered on this server or its temporary registration expired. Restore independent access on the personal session page.":"Access denied. Check the Bridge token.");});')
  .replace('["Access denied. Check the Bridge token.",','["Access denied. Check the Bridge token.","This key is not registered on this server or its temporary registration expired. Restore independent access on the personal session page.",')
  .replace('sessionActive=false;verifiedAccess=false;token="";tokenInput.value="";setMessage(errorKey(error),"error");','sessionActive=false;verifiedAccess=false;token="";setMessage(errorKey(error),"error");')
  .replace('id="token" type="password" autocomplete="off"','id="token" type="password" autocomplete="off" autocapitalize="none" translate="no"').replace('if(!token&&!sessionActive){setMessage("Enter the Bridge access token.","error");return;}','if(!token&&!sessionActive){setMessage("Enter the Bridge access token.","error");return;}if(!/^[a-f0-9]{64}(?:[.][a-f0-9]{64})?$/.test(token)){setMessage("Enter an existing registered Web key (64 characters) or an automatic session key (129 characters).","error");return;}');
 return localizeStaticMarkup(html.replace("</main>",AI_TUTOR_PANEL+"</main>").replace("</body>","<script>"+PUBLIC_TAB_SESSION_SCRIPT+"</script><script>"+KEY_DIAGNOSTIC_SCRIPT+"</script><script>"+DASHBOARD_TAB_SCRIPT+"</script><script>"+AI_TUTOR_SCRIPT+"</script></body>"));
}
const SCRIPT=String.raw`
(function(){
 "use strict";
 const get=id=>document.getElementById(id),t=key=>window.bridgeTranslate(key);
 const status=get("public-status"),rows=get("public-rows"),orgs=get("public-orgs"),results=get("public-results");
 let busy=false,issued=null,activeStatus=null;
 const keyPattern=/^[a-f0-9]{64}[.][a-f0-9]{64}$/;
 function say(key){window.bridgeSetUiText(status,key);if(activeStatus){window.bridgeSetUiText(activeStatus,key);activeStatus.hidden=false;}}
 function field(name,value){const label=document.createElement("label"),span=document.createElement("span"),input=document.createElement("input");window.bridgeSetUiText(span,name);input.value=value||"";input.autocomplete="off";input.spellcheck=false;label.append(span,input);return label;}
 function row(p){if(rows.children.length>=10)return;const box=document.createElement("fieldset");p=p||{};for(const [name,value] of [["Project name",p.name],["GitHub URL",p.repository],["CircleCI URL or project slug",p.circleProject]])box.append(field(name,value));const remove=document.createElement("button");remove.type="button";window.bridgeSetUiText(remove,"Remove");remove.onclick=()=>{if(!busy)box.remove();};box.append(remove);rows.append(box);}
 function projectRows(){return [...rows.children].map(box=>{const [name,repository,circleProject]=[...box.querySelectorAll("input")].map(x=>x.value.trim());return {name,repository,circleProject};}).filter(x=>x.name||x.repository||x.circleProject);}
 async function call(path,method,payload,token){const response=await fetch(path,{method,headers:{...(payload?{"content-type":"application/json"}:{}),...(token?{Authorization:"Bearer "+token}:{})},body:payload?JSON.stringify(payload):undefined,credentials:"same-origin",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(60000)});if(!response.ok){const error=Error("request");error.status=response.status;throw error;}return response.status===204?null:response.json();}
 async function work(fn,resultId){if(busy)return;busy=true;activeStatus=resultId?get(resultId):null;say("Checking access…");const controls=[...get("public-form").querySelectorAll("button,input,select"),get("public-delete"),get("public-revoke"),get("public-revoke-key"),get("public-saved-delete-web"),get("public-saved-delete-mcp"),get("public-saved-delete-key"),get("public-recover-consent"),get("public-recover-both"),get("public-recover-web"),get("public-recover-mcp"),get("public-recover-web-key"),get("public-recover-mcp-key"),...["web","mcp"].flatMap(mode=>["generate","copy","verify"].map(action=>get("public-recover-"+mode+"-"+action)))].filter(Boolean);const previous=controls.map(n=>n.disabled);for(const node of controls)node.disabled=true;try{await fn();}catch(error){say(error.status===429?"Public request limit reached. Retry later.":error.status===401?"The key is invalid, expired or not registered on this server.":error.status===409?"This key already has a saved connection or an active session. Delete the old connection or session before registering it again.":error.status===400?"Invalid configuration. Check your selected projects and credentials.":error.status===422?"CircleCI access could not be verified. Check your token and selected projects.":"Request failed. Check your token and project details or retry later.");}finally{busy=false;activeStatus=null;controls.forEach((node,i)=>node.disabled=previous[i]);}}
 get("public-circle").addEventListener("input",()=>{orgs.replaceChildren();results.replaceChildren();});
 orgs.addEventListener("change",()=>results.replaceChildren());
 get("public-add").onclick=()=>row();
 get("public-org-find").onclick=()=>work(async()=>{orgs.replaceChildren();results.replaceChildren();const data=await call("/public/discover","POST",{circleToken:get("public-circle").value});for(const org of data.organizations||[]){const o=document.createElement("option");o.value=org.id;o.textContent=org.name;orgs.append(o);}say(orgs.options.length?"Choose an organization":"No organizations found. Try the manual project fields.");});
 get("public-project-find").onclick=()=>work(async()=>{if(!orgs.value)throw Error();results.replaceChildren();const data=await call("/public/discover","POST",{circleToken:get("public-circle").value,orgId:orgs.value});for(const p of data.projects||[]){const wrap=document.createElement("div"),name=document.createElement("span"),add=document.createElement("button");name.textContent=p.name;add.type="button";window.bridgeSetUiText(add,"+ Project");add.onclick=()=>{if(busy)return;if(!p.circleProject||!p.repository){say("Project cannot be added automatically. Enter the GitHub URL and CircleCI project slug manually.");return;}if(projectRows().some(x=>x.circleProject===p.circleProject)||rows.children.length>=10)return;const empty=[...rows.children].find(box=>[...box.querySelectorAll("input")].every(x=>!x.value.trim()));if(empty)empty.remove();row(p);say("Project added");};wrap.append(name,add);results.append(wrap);}say(results.children.length?"Select the projects you want, or enter them manually. Up to 10 projects per session.":"No projects found. Try the manual project fields.");});
 async function verifySaved(mode,accessToken){
  const confirmed=await call("/public/connection/"+mode+"/verify","POST",null,accessToken);
  if(confirmed?.saved!==true||confirmed.mode!==mode||confirmed.retention!=="until_deleted"||!Number.isInteger(confirmed.projects)||confirmed.projects<1)throw Error("verification");
 }
 // Existing keys are accepted verbatim, not regenerated or tied to browser storage.
 async function registerExisting(mode,accessToken,credentials,sourceToken){
  let already=false;
  try{
   const data=await call("/public/connection/"+mode,"POST",{...credentials,accessToken,retain:true},sourceToken);
   if(data.saved!==true||data.mode!==mode)throw Error("verification");
  }catch(error){
   if(error.status!==409)throw error;
   // A previous request may have committed even if the response was lost.
   // Confirm the existing record using the supplied key; never overwrite it.
   try{await verifySaved(mode,accessToken);}catch{throw error;}
   already=true;
  }
  if(!already)await verifySaved(mode,accessToken);
  return already;
 }
 const savedMessage=(mode,already)=>already?"Key is already saved and verified. Its existing project configuration has not been changed.":mode==="web"?"Web connection saved. You can now sign in using only your Web key.":"MCP connection saved. You can now sign in using only your MCP key.";
 function resultMessage(id,key){const node=get(id);window.bridgeSetUiText(node,key);node.hidden=false;}
 async function savePair(kind){
  const recovery=kind==="recover",prefix="public-"+kind+"-",current=recovery?(issued||window.znectPublicTab.read()):null;
  if(!get(recovery?"public-recover-consent":"public-retain").checked){say("Confirm encrypted storage until you delete the saved connection.");return;}
  if(recovery&&(!current||Date.parse(current.expiresAt)<=Date.now())){say("Session key unavailable or expired. Create a new session.");return;}
  const keys=["web","mcp"].map(mode=>get(recovery?prefix+mode+"-key":"public-manual-"+mode).value.trim());
  if(!keys.every(key=>/^[a-f0-9]{64}$/.test(key))){say("Enter both existing 64-character Bridge keys or generate them here.");return;}
  if(keys[0]===keys[1]){say("Use different keys for Web and MCP.");return;}
  const circleToken=recovery?null:get("public-circle").value.trim(),projects=recovery?null:projectRows();
  if(!recovery&&(!circleToken||keys.includes(circleToken)||!projects.length||projects.some(x=>!x.name||!x.repository||!x.circleProject))){say("Enter the CircleCI API token and select valid projects before saving keys.");return;}
  const credentials=recovery?{}:{circleToken,projects};
  let successes=0;
  for(const [index,mode] of ["web","mcp"].entries()){
   const id=prefix+mode+"-status";
   try{const already=await registerExisting(mode,keys[index],credentials,current?.webToken);resultMessage(id,savedMessage(mode,already));successes++;}
   catch(error){resultMessage(id,error.status===409?"This key has a conflicting temporary registration. It was not overwritten.":error.status===422?"CircleCI access could not be verified. Check your token and selected projects.":error.status===429?"Public request limit reached. Retry later.":"Key registration or confirmation failed. The existing key was not replaced.");}
  }
  say(successes===2?"Both keys are registered and verified. Open Web or MCP access.":successes===1?"One key verified. Check the other result and retry it separately.":"Neither key could be verified. Check both results.");
 }
 get("public-save-both").onclick=()=>work(()=>savePair("save"),"public-save-both-status");
 get("public-recover-both").onclick=()=>work(()=>savePair("recover"),"public-recover-both-status");
 for(const mode of ["web","mcp"]){
  for(const kind of ["save","recover"]){
   const prefix="public-"+kind+"-"+mode,input=get(kind==="save"?"public-manual-"+mode:prefix+"-key"),result=get(prefix+"-status");
   const other=get(kind==="save"?"public-manual-"+(mode==="web"?"mcp":"web"):"public-recover-"+(mode==="web"?"mcp":"web")+"-key");
   const feedback=key=>{window.bridgeSetUiText(result,key);result.hidden=false;};
   input.addEventListener("input",()=>{result.hidden=true;});
   get(prefix+"-generate").onclick=()=>{
    if(busy)return;
    if(input.value&& !window.confirm(t("Replace the key in this field? Existing saved connections are not deleted.")))return;
    if(!globalThis.crypto?.getRandomValues){feedback("Secure key generation is unavailable in this browser.");return;}
    input.value=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,"0")).join("");
    feedback("Key generated locally. Save it to activate access.");
   };
   get(prefix+"-copy").onclick=async()=>{
    if(busy)return;const value=input.value.trim();
    if(!/^[a-f0-9]{64}$/.test(value)){feedback("Enter your existing 64-character Bridge key.");return;}
    try{await navigator.clipboard.writeText(value);feedback("64-character key copied. Keep it in a safe place.");}
    catch{input.focus();input.select();input.setSelectionRange(0,value.length);feedback("Clipboard unavailable. Copy the entire selected 64-character key.");}
   };
   get(prefix+"-verify").onclick=()=>work(async()=>{
    const value=input.value.trim();if(!/^[a-f0-9]{64}(?:[.][a-f0-9]{64})?$/.test(value)){say("Enter an existing access key (64 or 129 characters).");return;}
    let checked;try{checked=await call("/public/connection/"+mode+"/check","POST",null,value);}catch(error){if(error.status===401){say("No active registration for this key in this mode on this server.");return;}throw error;}
    if(checked?.registered!==true||checked.mode!==mode)throw Error("verification");
    if(checked.retention==="until_deleted")say("Independent key verified on this server.");
    else if(checked.retention==="temporary")say("Temporary key is registered. It is not a permanent saved connection.");
    else throw Error("verification");
   },prefix+"-status");
   get(prefix).addEventListener("click",event=>{if(input.value.trim()&&input.value.trim()===other.value.trim()){event.stopImmediatePropagation();feedback("Use different keys for Web and MCP.");}},true);
  }
  get("public-recover-"+mode).onclick=()=>work(async()=>{
   const current=issued||window.znectPublicTab.read(),accessToken=get("public-recover-"+mode+"-key").value.trim();
   if(!current||Date.parse(current.expiresAt)<=Date.now()){say("Session key unavailable or expired. Create a new session.");return;}
   if(!get("public-recover-consent").checked){say("Confirm encrypted storage until you delete the saved connection.");return;}
   if(!/^[a-f0-9]{64}$/.test(accessToken)){say("Enter your existing 64-character Bridge key.");return;}
   const already=await registerExisting(mode,accessToken,{},current.webToken);
   say(savedMessage(mode,already));
  },"public-recover-"+mode+"-status");
  get("public-save-"+mode).onclick=()=>work(async()=>{
   if(!get("public-retain").checked){say("Confirm encrypted storage until you delete the saved connection.");return;}
   const projects=projectRows(),circleToken=get("public-circle").value.trim(),accessToken=get("public-manual-"+mode).value.trim();
   if(!projects.length||projects.some(x=>!x.name||!x.repository||!x.circleProject)){say("Select at least one valid project.");return;}
   if(!circleToken||!/^[a-f0-9]{64}$/.test(accessToken)||accessToken===circleToken){say("Enter your CircleCI API token for initial setup and your existing 64-character Bridge key.");return;}
   const already=await registerExisting(mode,accessToken,{circleToken,projects});
   say(savedMessage(mode,already));
  },"public-save-"+mode+"-status");
  get("public-saved-delete-"+mode).onclick=()=>work(async()=>{
   const token=get("public-saved-delete-key").value.trim();if(!/^[a-f0-9]{64}$/.test(token)){say("Enter your existing 64-character Bridge key.");return;}
   await call("/public/connection/"+mode,"DELETE",null,token);get("public-saved-delete-key").value="";
   say(mode==="web"?"Saved Web connection deleted.":"Saved MCP connection deleted.");
  });
 }
 get("public-create").onclick=()=>work(async()=>{const projects=projectRows();if(!projects.length||projects.some(x=>!x.name||!x.repository||!x.circleProject)){say("Select at least one valid project.");return;}const data=await call("/public/session","POST",{circleToken:get("public-circle").value,projects,remember:get("public-long").checked});if(!/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(data.webToken)||!/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(data.mcpToken)||!Number.isFinite(Date.parse(data.expiresAt)))throw Error();const retained=window.znectPublicTab.save(data);renderSession(data);get("public-circle").value="";for(const mode of ["web","mcp"]){get("public-recover-"+mode+"-key").value=get("public-manual-"+mode).value;get("public-manual-"+mode).value="";}say(retained?"Your session is ready":"Browser tab storage unavailable. Copy both keys before continuing.");});
 for(const mode of ["web","mcp"])get("copy-"+mode).onclick=async()=>{const data=issued||window.znectPublicTab.read(),key=data&&(mode==="mcp"?data.mcpToken:data.webToken);if(!data||Date.parse(data.expiresAt)<=Date.now()||!keyPattern.test(key||"")){say("Session key unavailable or expired. Create a new session.");return;}const field=get("public-"+mode);field.value=key;try{await navigator.clipboard.writeText(key);say(mode==="mcp"?"MCP key copied (129 characters).":"Web key copied (129 characters).");if(typeof navigator.clipboard.readText==="function"&&navigator.permissions?.query){try{const permission=await navigator.permissions.query({name:"clipboard-read"});if(permission.state==="granted"){const copied=await navigator.clipboard.readText();say(copied===key?"Clipboard verified: full key matches.":"Clipboard mismatch. Copy the full key again.");}}catch{/* Optional read-back must never block copying. */}}}catch{field.focus();field.select();field.setSelectionRange(0,key.length);say("Clipboard unavailable. Copy the entire selected key (129 characters).");}};
 function renderSession(data){issued={webToken:data.webToken,mcpToken:data.mcpToken,expiresAt:data.expiresAt};get("public-web").value=data.webToken;get("public-mcp").value=data.mcpToken;get("public-expiry").dataset.expires=data.expiresAt;get("public-expiry").textContent=new Date(data.expiresAt).toLocaleString();get("public-form").hidden=true;get("public-created").hidden=false;}
 function restore(){const data=window.znectPublicTab.read();if(data)renderSession(data);else if(!get("public-created").hidden&&!get("public-web").value){get("public-created").hidden=true;get("public-form").hidden=false;}}
 async function revoke(token){if(!token)throw Error();await call("/public/session","DELETE",null,token);window.znectPublicTab.clear();issued=null;for(const id of ["public-web","public-mcp","public-revoke-key"])get(id).value="";get("public-created").hidden=true;get("public-form").hidden=false;say("Session deleted. Both keys are revoked for future requests.");}
 get("public-delete").onclick=()=>work(()=>revoke(get("public-web").value));
 get("public-revoke").onclick=()=>work(()=>revoke(get("public-revoke-key").value));
 window.addEventListener("pagehide",()=>{issued=null;for(const id of ["public-circle","public-manual-web","public-manual-mcp","public-web","public-mcp","public-revoke-key","public-saved-delete-key","public-recover-web-key","public-recover-mcp-key"])get(id).value="";});
 row();restore();window.addEventListener("pageshow",event=>{if(event.persisted)restore();});
 setInterval(()=>{if(!get("public-created").hidden&&Date.parse(get("public-expiry").dataset.expires||"")<=Date.now()){window.znectPublicTab.clear();issued=null;for(const id of ["public-web","public-mcp"])get(id).value="";restore();}},1000);
})();
`;
export function publicLanding():string{return localizeStaticMarkup(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Znect CI Bridge — Public session</title><style>${DASHBOARD_CSS}${UI_PREFERENCES_CSS}${NAV_CSS}main{max-width:680px}fieldset{min-width:0;margin:8px 0;padding:12px;border:1px solid #64748b;border-radius:12px}fieldset input{width:100%;box-sizing:border-box}.public-key-settings{margin:12px 0}.public-key-settings:not([open])>:not(summary){display:none!important}.public-key-settings>summary{cursor:pointer;font-size:.875rem;font-weight:600;overflow-wrap:anywhere}#public-results>div{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:6px 0}#public-results span{overflow-wrap:anywhere;min-width:0}</style></head><body><main><header><h1>Znect CI Bridge</h1></header>${UI_PREFERENCES_HTML}<section class="panel"><h2>Create your private connection</h2><p>No account required. Use only your own CircleCI projects. Choose an automatic temporary session or save an independent Web or MCP connection. If already configured, open the desired mode and enter only its Bridge key.</p><div id="public-form"><p>Get a Personal API Token in CircleCI User Settings and paste it here.</p><p><a href="https://app.circleci.com/" target="_blank" rel="noopener noreferrer">Open CircleCI</a></p><label for="public-circle">CircleCI API token</label><input id="public-circle" type="password" autocomplete="off" spellcheck="false"><div class="actions"><button id="public-org-find" type="button">Find organizations</button><select id="public-orgs" aria-label="Choose an organization"></select><button id="public-project-find" type="button">Find projects</button></div><div id="public-results"></div><p>Select the projects you want, or enter them manually. Up to 10 projects per session.</p><div id="public-rows"></div><button id="public-add" type="button">+ Project</button><p><label class="token-ack"><input id="public-long" type="checkbox" autocomplete="off"><span>Keep access for 7 days instead of 1 hour</span></label></p><p>Automatic sessions are temporary. Closing the page does not immediately delete them.</p>${NAV}<details id="public-access-keys" class="public-key-settings"><summary>Create and save access tokens</summary><p>Generate new keys here, or check an existing key without entering the CircleCI API token. Checking does not create or change a connection. Save independent 64-character keys with verified CircleCI access. Copy saved keys before leaving. Never enter private Worker secrets here.</p><label for="public-manual-web">Web access key</label><input id="public-manual-web" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" translate="no"><div class="actions"><button id="public-save-web-generate" type="button">Generate key</button><button id="public-save-web-copy" type="button">Copy key</button><button id="public-save-web-verify" type="button">Check existing key</button></div><label for="public-manual-mcp">MCP access key</label><input id="public-manual-mcp" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" translate="no"><div class="actions"><button id="public-save-mcp-generate" type="button">Generate key</button><button id="public-save-mcp-copy" type="button">Copy key</button><button id="public-save-mcp-verify" type="button">Check existing key</button></div><p><label class="token-ack"><input id="public-retain" type="checkbox" autocomplete="off"><span>I agree to store my CircleCI API token and selected projects encrypted on this server until I delete the saved connection.</span></label></p><div class="actions"><button id="public-save-web" type="button">Save independent Web connection</button><button id="public-save-mcp" type="button">Save independent MCP connection</button></div><p id="public-save-web-status" role="status" hidden></p><p id="public-save-mcp-status" role="status" hidden></p><button id="public-save-both" type="button">Save both access keys</button><p id="public-save-both-status" role="status" hidden></p></details><p>Or use only the API token to open both modes temporarily. Existing key fields are ignored by this action.</p><button id="public-create" type="button">Connect both modes with API token</button></div><div id="public-created" hidden><h3>Your session is ready</h3><p>Both modes connect automatically. This temporary session does not create, change or delete any saved independent Web or MCP connection.</p><p><span>Expires</span>: <span id="public-expiry"></span></p><label for="public-web">Web key — paste into Standard</label><input id="public-web" type="password" readonly autocomplete="off" translate="no"><button id="copy-web" type="button">Copy Web key</button><label for="public-mcp">MCP key — paste into MCP or a compatible AI client</label><input id="public-mcp" type="password" readonly autocomplete="off" translate="no"><button id="copy-mcp" type="button">Copy MCP key</button>${NAV}<p>Direct ChatGPT OAuth is not yet available in this public mode. Use the reviewed JSON report instead.</p><button id="public-delete" type="button">Delete session and revoke both keys</button><details><summary>Restore independent access using this session</summary><p>Generate new keys or enter existing keys using the configured projects, without entering the CircleCI API token again. Checking an existing key does not modify it. Save and copy each key before leaving. Saved connections remain active after this temporary session ends.</p><label for="public-recover-web-key">Web access key</label><input id="public-recover-web-key" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" translate="no"><div class="actions"><button id="public-recover-web-generate" type="button">Generate key</button><button id="public-recover-web-copy" type="button">Copy key</button><button id="public-recover-web-verify" type="button">Check existing key</button></div><label for="public-recover-mcp-key">MCP access key</label><input id="public-recover-mcp-key" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" translate="no"><div class="actions"><button id="public-recover-mcp-generate" type="button">Generate key</button><button id="public-recover-mcp-copy" type="button">Copy key</button><button id="public-recover-mcp-verify" type="button">Check existing key</button></div><p><label class="token-ack"><input id="public-recover-consent" type="checkbox" autocomplete="off"><span>I agree to store my CircleCI API token and selected projects encrypted on this server until I delete the saved connection.</span></label></p><div class="actions"><button id="public-recover-web" type="button">Save independent Web connection</button><button id="public-recover-mcp" type="button">Save independent MCP connection</button></div><p id="public-recover-web-status" role="status" hidden></p><p id="public-recover-mcp-status" role="status" hidden></p><button id="public-recover-both" type="button">Save both access keys</button><p id="public-recover-both-status" role="status" hidden></p></details></div><details><summary>Revoke an existing session</summary><p>Paste its web key to delete the saved session.</p><input id="public-revoke-key" type="password" autocomplete="off" aria-label="Web access token"><button id="public-revoke" type="button">Delete session</button></details><details><summary>Delete a saved independent connection</summary><p>Enter its own Web or MCP key and select the corresponding mode. Deleting one saved connection does not delete the other.</p><input id="public-saved-delete-key" type="password" autocomplete="off" aria-label="Existing Bridge key"><div class="actions"><button id="public-saved-delete-web" type="button">Delete saved Web connection</button><button id="public-saved-delete-mcp" type="button">Delete saved MCP connection</button></div></details><p id="public-status" role="status" aria-live="polite"></p></section>${AI_TUTOR_PANEL}</main><script>${UI_PREFERENCES_SCRIPT}</script><script>${PUBLIC_TAB_SESSION_SCRIPT}</script><script>${SCRIPT}</script><script>${AI_TUTOR_SCRIPT}</script></body></html>`);}
