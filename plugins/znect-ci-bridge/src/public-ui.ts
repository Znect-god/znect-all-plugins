import {githubActionsPanel,GITHUB_ACTIONS_UI_CSS,GITHUB_ACTIONS_UI_SCRIPT} from "./github-actions-ui";
import {DASHBOARD_CSS,UI_PREFERENCES_CSS,UI_PREFERENCES_HTML,UI_PREFERENCES_SCRIPT,localizeStaticMarkup} from "./ui-preferences";
import {DASHBOARD_HTML} from "./ui";
import {hybridMcpLanding} from "./mcp-panel";
import {MODE_NAV_CSS,modeNavigation} from "./connection-panel";
import {AI_TUTOR_PANEL,AI_TUTOR_SCRIPT} from "./ai-tutor";

import {AUTHOR_SUPPORT,AUTHOR_SUPPORT_CSS} from "./author-support";

// Public-only navigation; never place capabilities in URLs or localStorage.
const NAV_CSS=".public-provider-choice{display:flex;align-items:flex-start;gap:10px;cursor:pointer}.public-provider-choice input[type=checkbox]{flex:0 0 22px;width:22px;min-width:22px;height:22px;min-height:22px;margin:3px 0 0;accent-color:#4e95f1}.public-provider-choice span{min-width:0}.public-api-link{display:block;text-align:center;padding:10px;margin:8px 0;font-weight:600}.public-api-link:focus-visible{outline:2px solid currentColor}.public-mode-links a[aria-current=page]{font-weight:700;text-decoration:underline}.public-mode-links{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0}.public-mode-links a,.mode-tab{display:flex;align-items:center;justify-content:center;min-height:44px;padding:8px;box-sizing:border-box;border:2px solid #fb923c!important;border-radius:12px;color:#fed7aa!important;background:#3a261c;text-decoration:none;font-weight:700;text-align:center}.public-mode-links a:hover,.mode-tab:hover{background:#53331e}.public-mode-links a:focus-visible,.mode-tab:focus-visible{outline:3px solid #fdba74;outline-offset:3px}.mode-tab[aria-current=\"page\"]{background:#9a3412;color:#fff!important}:root[data-theme=\"light\"] .public-mode-links a,:root[data-theme=\"light\"] .mode-tab{border-color:#b45309!important;background:#fff2d6;color:#78350f!important}:root[data-theme=\"light\"] .mode-tab[aria-current=\"page\"]{background:#f5ce79}@media(max-width:340px){.public-mode-links{grid-template-columns:1fr}}";
const NAV='<nav class="public-mode-links"><a href="/connect/web">Web access</a><a href="/connect/mcp">MCP access</a></nav>';
export const PUBLIC_TAB_SESSION_SCRIPT="(function(){\n\"use strict\";\nconst name=\"znect-ci-bridge.public-tab.v1\",pattern=/^[a-f0-9]{64}[.][a-f0-9]{64}$/;\nfunction clear(){try{sessionStorage.removeItem(name);}catch{}}\nfunction valid(s){return !!s&&typeof s.webToken===\"string\"&&typeof s.mcpToken===\"string\"&&pattern.test(s.webToken)&&pattern.test(s.mcpToken)&&s.webToken!==s.mcpToken&&s.webToken.split(\".\")[0]===s.mcpToken.split(\".\")[0]&&typeof s.expiresAt===\"string\"&&Date.parse(s.expiresAt)>Date.now()&&Date.parse(s.expiresAt)<=Date.now()+7*86400000;}\nfunction read(){try{const s=JSON.parse(sessionStorage.getItem(name)||\"null\");if(valid(s))return s;}catch{}clear();return null;}\nfunction save(s){if(!valid(s))return false;try{sessionStorage.setItem(name,JSON.stringify({webToken:s.webToken,mcpToken:s.mcpToken,expiresAt:s.expiresAt}));return true;}catch{return false;}}\nwindow.znectPublicTab={read,save,clear};\n})();";
const DASHBOARD_TAB_SCRIPT="(function(){\n\"use strict\";\nconst mode=location.pathname===\"/connect/mcp\"?\"mcp\":\"web\",get=id=>document.getElementById(id);\nconst input=get(mode===\"mcp\"?\"mcp-token\":\"token\"),connect=get(mode===\"mcp\"?\"mcp-connect\":\"connect\"),disconnect=get(mode===\"mcp\"?\"mcp-disconnect\":\"disconnect\"),status=get(\"public-tab-status\");\nlet trackedToken=null,manualSelected=false;\nfunction pairKey(s){return s?(mode===\"mcp\"?s.mcpToken:s.webToken):null;}\nfunction show(){const s=window.znectPublicTab.read();if(trackedToken&&pairKey(s)!==trackedToken){trackedToken=null;disconnect.click();}if(!s||!trackedToken){status.textContent=\"\";return;}const left=Math.max(0,Math.ceil((Date.parse(s.expiresAt)-Date.now())/1000));const time=Math.floor(left/3600)+\":\"+String(Math.floor(left%3600/60)).padStart(2,\"0\")+\":\"+String(left%60).padStart(2,\"0\");status.textContent=(document.documentElement.lang===\"ru\"?\"Сессия: осталось \":\"Session remaining: \")+time;}\nfunction restore(){if(manualSelected){show();return;}const s=window.znectPublicTab.read();if(s){trackedToken=pairKey(s);input.value=trackedToken;const choice=get(\"public-provider-token\");if(choice)choice.checked=false;connect.click();}show();}\ndisconnect.addEventListener(\"click\",()=>{const s=window.znectPublicTab.read();if(trackedToken&&pairKey(s)===trackedToken)window.znectPublicTab.clear();trackedToken=null;manualSelected=true;status.textContent=\"\";});\nconnect.addEventListener(\"click\",()=>{const s=window.znectPublicTab.read(),key=pairKey(s),choice=get(\"public-provider-token\");trackedToken=key&&input.value.trim()===key&&!choice?.checked?key:null;manualSelected=!trackedToken;if(!trackedToken)status.textContent=\"\";},true);\nwindow.addEventListener(\"pageshow\",e=>{if(e.persisted)restore();});\nsetInterval(show,1000);restore();\n})();";
const KEY_DIAGNOSTIC_SCRIPT=String.raw`
(function(){
 const mcp=location.pathname==="/connect/mcp",get=id=>document.getElementById(id),input=get(mcp?"mcp-token":"token"),button=get(mcp?"mcp-connect":"connect"),out=get("public-key-diagnostic");
 if(!input||!button||!out)return;
 function report(value){
  const key=value.trim(),shape=/^[a-f0-9]{64}(?:[.][a-f0-9]{64})?$/.test(key)||/^[!-~]{20,512}$/.test(key),s=window.znectPublicTab.read(),ru=document.documentElement.lang==="ru";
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
const directChoice='<p><label class="public-provider-choice"><input id="public-provider-token" type="checkbox" autocomplete="off"><span>Treat the entered value as a CircleCI token (including 64-character tokens)</span></label></p><p id="public-catalog-status" role="status" hidden></p>';
const notice='<section class="panel"><p>Paste a personal CircleCI API token for direct access without registration, or use a saved Bridge key. CircleCI personal tokens can have write permissions; this Bridge only reads CI data. Do not enter GitHub or Worker secrets in these CircleCI fields.</p><p id="public-tab-status" aria-live="off"></p><p id="public-key-diagnostic" role="status"></p><p>Use the CircleCI API token on the main page to create separate saved Web and MCP keys, or sign in with an existing key. This hosted bridge also accepts the original Znect Bridge keys. Keys from other installations must be registered with your own CircleCI access. A successful key login does not guarantee that CircleCI project data is available.</p><a class="public-api-link" href="/#public-access-keys">API — connect or restore existing keys</a></section>';
// E6 local status: no provider calls, no extra key field or storage.
const PUBLIC_SECURITY_PANEL="<details class=\"panel\" id=\"public-security\" data-mode=\"MODE\"><summary>Security center</summary><p>Check only the key entered in this tab. The provider and external AI client require separate checks.</p><label for=\"security-provider\">Connection provider</label><select id=\"security-provider\"><option value=\"circleci\">CircleCI</option>GITHUB</select><div class=\"actions\"><button type=\"button\" id=\"security-check\">Check connection security</button><button type=\"button\" id=\"security-revoke\" disabled>Revoke verified connection</button></div><p id=\"security-message\" role=\"status\" aria-live=\"polite\"></p><p id=\"security-result\" hidden></p><p id=\"security-warning\" hidden></p><label id=\"security-confirm-label\" hidden><input id=\"security-confirm\" type=\"checkbox\" autocomplete=\"off\"><span>I confirm revocation of this verified connection.</span></label><p class=\"small\">Only saved keys and temporary sessions on this server can be checked here. Direct provider tokens and legacy keys are not managed here.</p><a href=\"/#public-access-keys\">Manage or restore keys</a></details>";
export const PUBLIC_SECURITY_SCRIPT=String.raw`
(function(){
 "use strict";
 const get=id=>document.getElementById(id),root=get("public-security");
 if(!root)return;
 const mode=root.dataset.mode,provider=get("security-provider"),check=get("security-check"),revoke=get("security-revoke"),confirm=get("security-confirm"),label=get("security-confirm-label"),message=get("security-message"),result=get("security-result"),warning=get("security-warning");
 const circle=get(mode==="mcp"?"mcp-token":"token"),github=get("gha-key"),direct=get("public-provider-token");
 const say=(node,key)=>window.bridgeSetUiText?window.bridgeSetUiText(node,key):node.textContent=key;
 const format=(node,render)=>window.bridgeSetUiFormat?window.bridgeSetUiFormat(node,render):node.textContent=render(x=>x);
 let epoch=0,controller=null,verified=null,verifiedKey="";
 function controls(){
  check.disabled=!!controller;
  const permitted=!!verified&&!(verified.provider==="circleci"&&verified.retention==="temporary"&&mode==="mcp");
  label.hidden=!permitted;
  revoke.disabled=!permitted||!!controller||!confirm.checked;
 }
 function reset(){
  epoch++;if(controller)controller.abort();controller=null;verified=null;verifiedKey="";confirm.checked=false;
  result.hidden=true;warning.hidden=true;say(message,"Security status not checked");controls();
 }
 function selected(){
  const p=provider.value,node=p==="github-actions"?github:circle;
  if(!node||p!=="github-actions"&&p!=="circleci")return null;
  const key=node.value.trim();
  if(p==="circleci"){
   if(direct?.checked||!/^[a-f0-9]{64}(?:\.[a-f0-9]{64})?$/.test(key))return null;
  }else if(!new RegExp("^gha-(?:saved-)?"+mode+":[a-f0-9]{64}\\.[a-f0-9]{64}$").test(key))return null;
  return {provider:p,key,node};
 }
 const route="/public/security/"+mode;
 function request(path,method,key,signal){return fetch(path,{method,headers:{Authorization:"Bearer "+key,Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",referrerPolicy:"no-referrer",signal});}
 async function bounded(response){
  if(!response.body||!/application\/json/i.test(response.headers.get("content-type")||""))throw Error("response");
  const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let size=0,text="";
  try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>8192){await reader.cancel();throw Error("limit");}text+=decoder.decode(part.value,{stream:true});}return JSON.parse(text+decoder.decode());}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 }
 function validate(x,p){
  if(!x||x.schema!=="public-security-v1"||x.service!=="znect-ci-bridge-public"||x.mode!==mode||x.provider!==p||x.permissions!=="read-only"||x.bridge_authentication!=="verified_for_this_request"||x.provider_connectivity!=="not_checked"||x.external_client_connection!=="not_checked"||x.provider_expiry_verified!==false)return false;
  const saved=x.retention==="until_deleted";
  if(!saved&&(x.retention!=="temporary"||typeof x.expires_at!=="string"||!Number.isFinite(Date.parse(x.expires_at))||Date.parse(x.expires_at)<=Date.now())||saved&&x.expires_at!==null)return false;
  if(x.revocation_scope!==(p==="circleci"&&!saved?"paired_session":"this_connection"))return false;
  const q=x.quota_policy;
  return q?.scope==="shared_public_service"&&q.window==="utc_day"&&q.remaining==="not_disclosed"&&["setup","read","manual"].every(k=>Number.isSafeInteger(q.daily_limits?.[k])&&q.daily_limits[k]>0)&&["dailyStarts","dailyBytes","perOwnerDailyStarts","perOwnerDailyBytes","concurrent","perOwnerConcurrent"].every(k=>Number.isSafeInteger(q.artifact_limits?.[k])&&q.artifact_limits[k]>0);
 }
 function errorKey(status){return status===401?"Key is invalid, expired or not managed here.":status===429?"Security check rate limited.":status===404?"Connection feature is disabled or unavailable.":"Security status could not be verified.";}
 function render(x){
  result.hidden=false;format(result,t=>t("Bridge authorization verified for this request.")+" "+t("Provider and external AI client not checked.")+" "+(x.retention==="until_deleted"?t("Saved until deleted; provider expiry is not verified."):t("Temporary session expires (UTC):")+" "+x.expires_at)+" "+t("Shared daily read limit:")+" "+x.quota_policy.daily_limits.read+" · "+t("Shared daily artifact byte limit:")+" "+x.quota_policy.artifact_limits.dailyBytes+" · "+t("Remaining quota not disclosed."));
  warning.hidden=false;say(warning,x.revocation_scope==="paired_session"?(mode==="mcp"?"Use the paired Web key to revoke this temporary session.":"Revoking this temporary session also revokes its paired MCP key."):"Only this connection will be revoked.");
 }
 function still(s,n){const now=selected();return n===epoch&&now?.provider===s.provider&&now?.key===s.key;}
 check.onclick=async()=>{
  reset();const s=selected();if(!s){say(message,"Enter a managed Bridge key for this mode, not a provider token.");return;}
  const n=epoch,c=controller=new AbortController(),timer=setTimeout(()=>c.abort(),15000);controls();say(message,"Checking security status…");
  try{
   const r=await request(route,"GET",s.key,c.signal);
   if(!still(s,n)){await r.body?.cancel();return;}
   if(r.status!==200){await r.body?.cancel();if(still(s,n))say(message,errorKey(r.status));return;}
   const x=await bounded(r);if(!still(s,n))return;if(!validate(x,s.provider))throw Error("identity");
   verified=x;verifiedKey=s.key;render(x);say(message,"Security status checked");
  }catch{if(still(s,n))say(message,"Security status could not be verified.");}
  finally{clearTimeout(timer);if(n===epoch){controller=null;controls();}}
 };
 confirm.onchange=controls;
 revoke.onclick=async()=>{
  if(!verified||controller||!confirm.checked)return;
  const s=selected(),x=verified;if(!s||s.key!==verifiedKey||s.provider!==x.provider){reset();return;}if(x.provider==="circleci"&&x.retention==="temporary"&&mode==="mcp")return;
  const n=epoch,c=controller=new AbortController(),timer=setTimeout(()=>c.abort(),20000);verified=null;verifiedKey="";confirm.checked=false;controls();result.hidden=true;warning.hidden=true;say(message,"Revoking connection…");
  const path=x.provider==="github-actions"?(x.retention==="until_deleted"?"/public/github-actions/"+mode+"/connection":"/public/github-actions/"+(mode==="mcp"?"mcp/":"")+"session"):(x.retention==="until_deleted"?"/public/connection/"+mode:"/public/session");
  let deleted=false;
  try{
   const r=await request(path,"DELETE",s.key,c.signal);deleted=r.status===204;await r.body?.cancel();
   if(!still(s,n))return;
   if(!deleted){say(message,"Revocation not confirmed. Check the connection again.");return;}
   const post=await request(route,"GET",s.key,c.signal);let denied=false;
   if(post.status===401){const data=await bounded(post);denied=data?.error==="session_invalid_or_expired"||data?.error==="bridge_key_not_registered_or_expired";}else await post.body?.cancel();
   if(!still(s,n))return;
   // Clear only the same active field; never clear another key entered meanwhile.
   const disconnect=get(s.provider==="github-actions"?"gha-disconnect":mode==="mcp"?"mcp-disconnect":"disconnect");
   if(disconnect)disconnect.click();else s.node.value="";
   say(message,denied?"Revocation confirmed; the old key is denied.":"Deletion acknowledged; follow-up denial not verified.");
  }catch{if(still(s,n))say(message,deleted?"Deletion acknowledged; follow-up denial not verified.":"Revocation not confirmed. Check the connection again.");}
  finally{clearTimeout(timer);if(n===epoch){controller=null;controls();}}
 };
 for(const node of [circle,github,direct,provider].filter(Boolean)){node.addEventListener("input",reset);node.addEventListener("change",reset);}
 for(const id of ["connect","disconnect","mcp-connect","mcp-disconnect","gha-connect","gha-disconnect","gha-create","gha-revoke"]){get(id)?.addEventListener("click",reset,true);}
 window.addEventListener("pagehide",reset);
 reset();
})();`;
// Reuse existing panels, but never start the private browser-cookie flow.
export function publicDashboard(mode:"web"|"mcp",github?:{saved:boolean;binary?:boolean}):string{
 let html=mode==="web"?DASHBOARD_HTML.replace("</style>",MODE_NAV_CSS+"</style>").replace("</header>","</header>"+modeNavigation("standard","/","/connect/mcp").replace('href="/"','href="/connect/web"')):hybridMcpLanding(false).replace('href="/"','href="/connect/web"');
 html=html.replace("</style>",NAV_CSS+AUTHOR_SUPPORT_CSS+"</style>").replace("</header>","</header>"+notice)
  .replace(/^[^\n]*sessionControl=mountBrowserSession\([^\n]*$/m,"")
  .replaceAll("Your web token stays in this tab\'s memory and is not saved to browser storage.","Your session keys are kept in this browser tab until expiry or clearing.")
  .replace("runsPanel.hidden=false;eventsPanel.hidden=false;","runsPanel.hidden=false;eventsPanel.hidden=true;")
  .replaceAll('credentials:sessionActive?"same-origin":"omit"','credentials:"same-origin"')
  .replaceAll('credentials:remembered?"same-origin":"omit"','credentials:"same-origin"');
 // Public MCP keys have a strict format. Keep the masked field available for retry;
 // the private dashboard's deliberately ephemeral credential flow is unchanged.
 if(mode==="mcp")html=html
  .replace(/<label for="mcp-token"[^>]*>[^<]*<\/label>/,directChoice+'<label for="mcp-token">MCP access token or CircleCI API token</label>')
  .replace('id="mcp-token" type="password" autocomplete="off"','id="mcp-token" type="password" autocomplete="off" autocapitalize="none" translate="no"')
  .replace('function disconnect(){privateSecurity.reset();invalidate();','function disconnect(){privateSecurity.reset();var n=get("public-catalog-status");if(n){n.hidden=true;n.textContent="";}invalidate();')
  .replace('token=supplied;status("mcp-message","Loading registered projects…");','input.value=supplied;var prefixed=supplied.startsWith("circleci-mcp:");var direct=prefixed||!!get("public-provider-token")?.checked||/^[a-f0-9]{40}$/i.test(supplied);if(!direct&&!/^[a-f0-9]{64}(?:[.][a-f0-9]{64})?$/.test(supplied)){status("mcp-message","Enter an existing registered MCP key (64 characters) or an automatic session key (129 characters).","error");return;}token=direct?(prefixed?supplied:"circleci-mcp:"+supplied):supplied;status("mcp-message","Loading registered projects…");')
  .replaceAll('"MCP access denied."','"MCP key is invalid or expired. Use the MCP key, not the Web key."')
  .replace('if(response.status===401)throw Error("MCP key is invalid or expired. Use the MCP key, not the Web key.");','if(response.status===401){var failure=await response.json().catch(()=>null);throw Error(failure?.error==="circleci_token_invalid"?(failure.stage==="projects"?"CircleCI rejected project catalog access (401).":"CircleCI rejected organization catalog access (401). Check that this is a personal CircleCI API token, not a Bridge key."):failure?.error==="bridge_key_not_registered_or_expired"?"This key is not registered on this server or its temporary registration expired. Restore independent access on the personal session page.":"MCP key is invalid or expired. Use the MCP key, not the Web key.");}')
  .replaceAll('"MCP key is invalid or expired. Use the MCP key, not the Web key.","Rate limited.','"MCP key is invalid or expired. Use the MCP key, not the Web key.","CircleCI rejected the API token (401)","CircleCI rejected project catalog access (401).","CircleCI rejected organization catalog access (401). Check that this is a personal CircleCI API token, not a Bridge key.","This key is not registered on this server or its temporary registration expired. Restore independent access on the personal session page.","Rate limited.')
  .replace('if(response.status===429)throw Error("Rate limited. Wait before requesting again.");','if(response.status===403||response.status===503){var f=await readBounded(response).then(JSON.parse).catch(()=>null);throw Error(response.status===503&&f?.provider_error==="circleci_upstream_error"?"CircleCI API unavailable. Retry without changing your keys.":f?.error==="circleci_access_denied"?"CircleCI denied access (403)":f?.error==="circleci_catalog_unavailable"||f?.error==="circleci_catalog_incomplete"||f?.error==="circleci_identity_unavailable"?"CircleCI project catalog unavailable.":response.status===403?"MCP access forbidden (HTTP 403). Check site access.":"Bridge or provider temporarily unavailable. Retry without changing your keys.");}if(response.status===429)throw Error("Rate limited. Wait before requesting again.");')
  .replace('status("mcp-message","MCP access verified. AI client authorization is separate.","good");','var catalogNotice=get("public-catalog-status");if(catalogNotice){catalogNotice.hidden=data.catalog_complete!==false;catalogNotice.textContent=data.catalog_complete===false?"Connected. Project catalog is partial.":"";if(data.catalog_complete===false&&window.bridgeSetUiText)window.bridgeSetUiText(catalogNotice,"Connected. Project catalog is partial.");}status("mcp-message","MCP access verified. AI client authorization is separate.","good");')
  .replaceAll('"MCP request failed.","MCP tool failed."','"MCP request failed.","MCP access forbidden (HTTP 403). Check site access.","MCP service unavailable (HTTP 503).","CircleCI denied access (403)","CircleCI project catalog unavailable.","MCP tool failed."');
 if(mode==="web")html=html
  .replace(/<label for="token"[^>]*>[^<]*<\/label>/,directChoice+'<label for="token">Web access token or CircleCI API token</label>')
  .replace('verifiedAccess=false;token=sessionActive?""','var n=document.getElementById("public-catalog-status");if(n){n.hidden=true;n.textContent="";}verifiedAccess=false;token=sessionActive?""')
  .replace('verifiedAccess=false;token="";tokenInput.value="";runsPanel.hidden','var n=document.getElementById("public-catalog-status");if(n){n.hidden=true;n.textContent="";}verifiedAccess=false;token="";tokenInput.value="";runsPanel.hidden')
  .replace('setMessage("Web access verified. Checking CircleCI history…");','var catalogNotice=document.getElementById("public-catalog-status");if(catalogNotice){catalogNotice.hidden=data.catalog_complete!==false;catalogNotice.textContent=data.catalog_complete===false?"Connected. Project catalog is partial.":"";if(data.catalog_complete===false&&window.bridgeSetUiText)window.bridgeSetUiText(catalogNotice,"Connected. Project catalog is partial.");}setMessage("Web access verified. Checking CircleCI history…");')
  .replace('if(response.status===401)throw new Error("Access denied. Check the Bridge token.");','if(response.status===401)return response.json().catch(()=>null).then(function(data){throw new Error(data?.error==="circleci_token_invalid"?(data.stage==="projects"?"CircleCI rejected project catalog access (401).":"CircleCI rejected organization catalog access (401). Check that this is a personal CircleCI API token, not a Bridge key."):data?.error==="bridge_key_not_registered_or_expired"?"This key is not registered on this server or its temporary registration expired. Restore independent access on the personal session page.":"Access denied. Check the Bridge token.");});')
  .replace('["Access denied. Check the Bridge token.",','["Access denied. Check the Bridge token.","CircleCI rejected the API token (401)","CircleCI rejected project catalog access (401).","CircleCI rejected organization catalog access (401). Check that this is a personal CircleCI API token, not a Bridge key.","This key is not registered on this server or its temporary registration expired. Restore independent access on the personal session page.",')
  .replace('sessionActive=false;verifiedAccess=false;token="";tokenInput.value="";setMessage(errorKey(error),"error");','sessionActive=false;verifiedAccess=false;token="";setMessage(errorKey(error),"error");')
  .replace('id="token" type="password" autocomplete="off"','id="token" type="password" autocomplete="off" autocapitalize="none" translate="no"').replace('if(!token&&!sessionActive){setMessage("Enter the Bridge access token.","error");return;}','if(!token&&!sessionActive){setMessage("Enter the Bridge access token.","error");return;}var prefixed=token.startsWith("circleci-web:");var direct=prefixed||!!document.getElementById("public-provider-token")?.checked||/^[a-f0-9]{40}$/i.test(token);if(direct){if(!prefixed)token="circleci-web:"+token;}else if(!/^[a-f0-9]{64}(?:[.][a-f0-9]{64})?$/.test(token)){setMessage("Enter an existing registered Web key (64 characters) or an automatic session key (129 characters).","error");return;}');
 html=html.replaceAll("Connection files contain only this address, selected project and preferences. Encrypted access files contain the browser access token for this mode, not the CircleCI or setup key. Keep them private.","Configuration files contain no credentials. Encrypted access files can contain your full CircleCI personal token in direct mode or a Bridge access key in saved mode. Keep them private; never share them with an AI chat.").replaceAll("To revoke a copied access file, replace the corresponding access token in your Worker settings. A password is required every time the file is opened.","For direct access, revoke the token in CircleCI. For a saved Bridge connection, delete that connection on the personal session page. A password is required every time the encrypted file is opened.").replaceAll("For a compatible remote MCP client, copy the endpoint above and configure its own Bearer MCP access token in that client.","For direct CircleCI access in a compatible external MCP client, use Bearer circleci-mcp: followed immediately by your personal CircleCI token. Saved Bridge keys remain supported.").replaceAll("Web access token</label>","Web access token or CircleCI API token</label>").replaceAll("MCP access token</label>","MCP access token or CircleCI API token</label>");
 if(github)html=html.replace("</style>",GITHUB_ACTIONS_UI_CSS+"</style>").replace("</header>","</header>"+githubActionsPanel(mode,github.saved,github.binary===true)).replace("</body>","<script>"+GITHUB_ACTIONS_UI_SCRIPT+"</script></body>");
 html=html.replace("</main>",PUBLIC_SECURITY_PANEL.replace("MODE",mode).replace("GITHUB",github?'<option value="github-actions">GitHub Actions</option>':'')+"</main>").replace("</body>","<script>"+PUBLIC_SECURITY_SCRIPT+"</script></body>");
 return localizeStaticMarkup(html.replace("</main>",AI_TUTOR_PANEL+AUTHOR_SUPPORT+"</main>").replace("</body>","<script>"+PUBLIC_TAB_SESSION_SCRIPT+"</script><script>"+KEY_DIAGNOSTIC_SCRIPT+"</script><script>"+DASHBOARD_TAB_SCRIPT+"</script><script>"+AI_TUTOR_SCRIPT+"</script></body>"));
}
const SCRIPT=String.raw`
(function(){
 "use strict";
 const get=id=>document.getElementById(id),t=key=>window.bridgeTranslate(key);
 const status=get("public-status"),rows=get("public-rows"),orgs=get("public-orgs"),results=get("public-results");
 let busy=false,issued=null,activeStatus=null,discoveryRevision=0,found=[];
 const keyPattern=/^[a-f0-9]{64}[.][a-f0-9]{64}$/;
 function say(key){window.bridgeSetUiText(status,key);if(activeStatus){window.bridgeSetUiText(activeStatus,key);activeStatus.hidden=false;}}
 function verificationIssue(detail){
  if(!detail||!Number.isSafeInteger(detail.project_number)||detail.project_number<1||detail.project_number>10||!["project","runs"].includes(detail.stage))return null;
  const keys={circleci_token_invalid:"CircleCI rejected the API token (401)",circleci_access_denied:"CircleCI denied access (403)",circleci_not_found:"CircleCI resource not found (404)",circleci_request_rejected:"CircleCI rejected the request (400)",circleci_upstream_error:"CircleCI API unavailable. Retry without changing your keys.",rate_limited:"Rate limited",circleci_pagination_invalid:"CircleCI run pagination could not be verified",circleci_identity_invalid:"CircleCI project or run identity could not be verified",circleci_verification_failed:"CircleCI access not verified"};
  const key=Object.prototype.hasOwnProperty.call(keys,detail.error)?keys[detail.error]:"CircleCI access not verified";
  return {number:detail.project_number,stage:detail.stage==="project"?"Project verification":"Build access verification",key};
 }
 function showIssue(node,issue){window.bridgeSetUiFormat(node,t=>t("Project number")+" "+issue.number+" · "+t(issue.stage)+": "+t(issue.key));node.hidden=false;}
 function sayIssue(issue){showIssue(status,issue);if(activeStatus)showIssue(activeStatus,issue);}

 function field(name,value){const label=document.createElement("label"),span=document.createElement("span"),input=document.createElement("input");window.bridgeSetUiText(span,name);input.value=value||"";input.autocomplete="off";input.spellcheck=false;label.append(span,input);return label;}
 function row(p){if(rows.children.length>=10)return;const box=document.createElement("fieldset");p=p||{};for(const [name,value] of [["Project name",p.name],["GitHub URL",p.repository],["CircleCI URL or project slug",p.circleProject]])box.append(field(name,value));const remove=document.createElement("button");remove.type="button";window.bridgeSetUiText(remove,"Remove");remove.onclick=()=>{if(!busy)window.bridgeRemoveProjectRow(rows,box,get("public-add"));};box.append(remove);rows.append(box);window.bridgeRefreshProjectRows(rows);return box;}
 function projectRows(){return [...rows.children].map(box=>{const [name,repository,circleProject]=[...box.querySelectorAll("input")].map(x=>x.value.trim());return {name,repository,circleProject};}).filter(x=>x.name||x.repository||x.circleProject);}
 async function call(path,method,payload,token){const response=await fetch(path,{method,headers:{...(payload?{"content-type":"application/json"}:{}),...(token?{Authorization:"Bearer "+token}:{})},body:payload?JSON.stringify(payload):undefined,credentials:"same-origin",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(60000)});if(!response.ok){const error=Error("request");error.status=response.status;if(path==="/public/discover"){const detail=await response.json().catch(()=>null);const codes={circleci_token_invalid:"CircleCI rejected the API token (401)",circleci_access_denied:"CircleCI denied access (403)",circleci_request_rejected:"CircleCI rejected the request (400)",circleci_not_found:"CircleCI resource not found (404)",circleci_catalog_invalid:"Unexpected CircleCI catalog format",circleci_org_not_visible:"Organization is not visible to this token",circleci_upstream_error:"CircleCI API unavailable",circleci_discovery_failed:"CircleCI discovery failed",invalid_discovery:"Invalid discovery settings"};if(detail&&Object.prototype.hasOwnProperty.call(codes,detail.error))error.discoveryMessage=codes[detail.error];}else if(response.status===422||response.status===429){error.issue=verificationIssue(await response.json().catch(()=>null));}throw error;}return response.status===204?null:response.json();}
 async function work(fn,resultId){if(busy)return;busy=true;activeStatus=resultId?get(resultId):null;say("Checking access…");const controls=[...get("public-form").querySelectorAll("button,input,select"),get("public-delete"),get("public-revoke"),get("public-revoke-key"),get("public-saved-delete-web"),get("public-saved-delete-mcp"),get("public-saved-delete-key"),get("public-recover-consent"),get("public-recover-both"),get("public-recover-web"),get("public-recover-mcp"),get("public-recover-web-key"),get("public-recover-mcp-key"),...["web","mcp"].flatMap(mode=>["generate","copy","verify"].map(action=>get("public-recover-"+mode+"-"+action)))].filter(Boolean);const previous=controls.map(n=>n.disabled);for(const node of controls)node.disabled=true;try{await fn();}catch(error){if(error.issue)sayIssue(error.issue);else say(error.discoveryMessage|| (error.status===429?"Public request limit reached. Retry later.":error.status===401?"The key is invalid, expired or not registered on this server.":error.status===409?"This key already has a saved connection or an active session. Delete the old connection or session before registering it again.":error.status===400?"Invalid configuration. Check your selected projects and credentials.":error.status===422?"CircleCI access could not be verified. Check your token and selected projects.":"Request failed. Check your token and project details or retry later."));}finally{busy=false;activeStatus=null;controls.forEach((node,i)=>node.disabled=previous[i]);discoveryControls();}}
 const append=get("public-project-append"),organization=get("public-organization"),projectName=get("public-project-name");
 function discoveryControls(){get("public-project-find").disabled=busy||!orgs.value;append.disabled=busy||!results.querySelector("input:checked:not(:disabled)");}
 function clearResults(){found=[];results.replaceChildren();discoveryControls();}
 function invalidateDiscovery(){discoveryRevision++;orgs.replaceChildren();clearResults();get("public-discovery-status").hidden=true;}
 for(const node of [get("public-circle"),organization])node.addEventListener("input",invalidateDiscovery);
 for(const node of [orgs,projectName])node.addEventListener(node===orgs?"change":"input",()=>{discoveryRevision++;clearResults();});
 get("public-add").onclick=()=>{if(!busy)window.bridgeFocusProjectRow(row());};
 function discoveryContext(){return {revision:discoveryRevision,token:get("public-circle").value.trim(),organization:organization.value.trim(),orgId:orgs.value,name:projectName.value.trim()};}
 function unchanged(c){const n=discoveryContext();return Object.keys(c).every(k=>c[k]===n[k]);}
 async function discover(c,projects){const data=await call("/public/discover","POST",{circleToken:c.token,organization:c.organization,...(projects?{orgId:c.orgId,name:c.name}:{})});if(!unchanged(c)){const e=Error("stale discovery");e.discoveryMessage="Discovery settings changed. Search again.";throw e;}if(!data||!Array.isArray(data.organizations)||!Array.isArray(data.projects)||typeof data.complete!=="boolean")throw Error("invalid discovery response");return data;}
 get("public-org-find").onclick=()=>work(async()=>{invalidateDiscovery();const data=await discover(discoveryContext(),false);for(const org of data.organizations){const o=document.createElement("option");o.value=org.id;o.textContent=org.name+(org.slug?" · "+org.slug:"");orgs.append(o);}say(!orgs.options.length?"CircleCI returned no organizations visible to this token. Check the organization on the CircleCI home page.":!data.complete?"Partial list. Refine the project search.":"Choose an organization");},"public-discovery-status");
 get("public-project-find").onclick=()=>work(async()=>{if(!orgs.value)return;clearResults();const data=await discover(discoveryContext(),true);found=data.projects;for(const p of found){const label=document.createElement("label"),check=document.createElement("input"),name=document.createElement("span");check.type="checkbox";check.dataset.project=p.id;check.disabled=!p.circleProject;name.textContent=p.name;label.append(check,name);if(!p.circleProject||!p.repository){const note=document.createElement("span");window.bridgeSetUiText(note,!p.circleProject?" — project identity could not be verified":" — enter GitHub URL after selection");label.append(note);}check.addEventListener("change",discoveryControls);results.append(label);}say(!found.length?(projectName.value.trim()?"No projects match this name or are visible to the token. Clear the name filter and search again.":data.complete?"CircleCI returned no projects for this organization. The token was accepted, but project access is not confirmed. Open CircleCI from its home page and copy the exact project slug from Project Settings.":"No projects were returned within the catalog search limits. Clear the name filter or enter the exact project slug from CircleCI Project Settings."):!data.complete?"Partial list. Refine the project search.":"Select projects to add.");},"public-discovery-status");
 append.onclick=()=>{if(busy)return;const chosen=new Set([...results.querySelectorAll("input:checked:not(:disabled)")].map(x=>x.dataset.project));const canonical=value=>{const s=value.trim();return /^(?:gh|github)\//.test(s)?s.replace(/^github\//,"gh/").toLowerCase():s;};const existing=new Set(projectRows().map(p=>canonical(p.circleProject)));const additions=[];for(const p of found){if(!chosen.has(p.id)||!p.circleProject||existing.has(canonical(p.circleProject)))continue;existing.add(canonical(p.circleProject));additions.push(p);}const empty=[...rows.children].filter(box=>[...box.querySelectorAll("input")].every(x=>!x.value.trim()));if(additions.length>10-rows.children.length+empty.length){say("Add at most 10 projects per verification.");return;}if(!additions.length){say("No new projects selected.");return;}for(const box of empty)box.remove();let first;for(const p of additions){const box=row(p);if(!first)first=box;}clearResults();say("Projects added to form. Review and verify before saving.");window.bridgeFocusProjectRow(first);};
 discoveryControls();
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
  let successes=0,limited=false;
  for(const [index,mode] of ["web","mcp"].entries()){
   const id=prefix+mode+"-status";
   if(limited){resultMessage(id,"Not attempted because a request was rate limited. Retry separately later.");continue;}
   try{const already=await registerExisting(mode,keys[index],credentials,current?.webToken);resultMessage(id,savedMessage(mode,already));successes++;}
   catch(error){if(error.issue)showIssue(get(id),error.issue);else resultMessage(id,error.status===409?"This key has a conflicting temporary registration. It was not overwritten.":error.status===422?"CircleCI access could not be verified. Check your token and selected projects.":error.status===429?"Public request limit reached. Retry later.":"Key registration or confirmation failed. The existing key was not replaced.");if(error.status===429)limited=true;}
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
 get("public-create").onclick=()=>work(async()=>{const projects=projectRows();if(!projects.length||projects.some(x=>!x.name||!x.repository||!x.circleProject)){say("Select at least one valid project.");return;}const data=await call("/public/session","POST",{circleToken:get("public-circle").value.trim(),projects,remember:get("public-long").checked});if(!/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(data.webToken)||!/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(data.mcpToken)||!Number.isFinite(Date.parse(data.expiresAt)))throw Error();const retained=window.znectPublicTab.save(data);renderSession(data);get("public-circle").value="";for(const mode of ["web","mcp"]){get("public-recover-"+mode+"-key").value=get("public-manual-"+mode).value;get("public-manual-"+mode).value="";}say(retained?"Your session is ready":"Browser tab storage unavailable. Copy both keys before continuing.");});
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
export function publicLanding(github?:{mcp:boolean}):string{return localizeStaticMarkup(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Znect CI Bridge — Public session</title><style>${DASHBOARD_CSS}${UI_PREFERENCES_CSS}${NAV_CSS}${AUTHOR_SUPPORT_CSS}main{max-width:680px}fieldset{min-width:0;margin:8px 0;padding:12px;border:1px solid #64748b;border-radius:12px}fieldset input{width:100%;box-sizing:border-box}.public-key-settings{margin:12px 0}.public-key-settings:not([open])>:not(summary){display:none!important}.public-key-settings>summary{cursor:pointer;font-size:.875rem;font-weight:600;overflow-wrap:anywhere}#public-results{max-height:380px;overflow:auto}#public-results label{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-height:44px;margin:4px 0;cursor:pointer}#public-results input[type=checkbox]{width:22px;min-width:22px;height:22px;min-height:22px;margin:0;accent-color:#4e95f1}#public-results span{overflow-wrap:anywhere;min-width:0}:root[data-theme="light"] #public-results input[type=checkbox]{accent-color:#8c5c00}</style></head><body><main><header><h1>Znect CI Bridge</h1></header>${UI_PREFERENCES_HTML}${github?'<section class="panel"><h2>GitHub Actions</h2><p>Connect GitHub Actions independently in the corresponding access mode.</p><nav class="public-mode-links"><a href="/connect/web">Web access</a>'+(github.mcp?'<a href="/connect/mcp">MCP access</a>':"")+'</nav></section>':""}<section class="panel"><h2>Create your private connection</h2><p>No account required. Use only your own CircleCI projects. Choose an automatic temporary session or save an independent Web or MCP connection. If already configured, open the desired mode and enter only its Bridge key.</p><div id="public-form"><p>Get a Personal API Token in CircleCI User Settings and paste it here.</p><p><a href="https://app.circleci.com/" target="_blank" rel="noopener noreferrer">Open CircleCI</a></p><label for="public-circle">CircleCI API token</label><input id="public-circle" type="password" autocomplete="off" spellcheck="false"><label for="public-organization">Organization or Pipelines URL (optional)</label><input id="public-organization" autocomplete="off" spellcheck="false"><div class="actions"><button id="public-org-find" type="button">Find organizations</button><select id="public-orgs" aria-label="Choose an organization"></select></div><label for="public-project-name">Filter project name (optional)</label><input id="public-project-name" autocomplete="off"><button id="public-project-find" type="button" disabled>Find projects</button><p id="public-discovery-status" role="status" hidden></p><div id="public-results"></div><button id="public-project-append" type="button" disabled>Add selected projects</button><p>Select the projects you want, or enter them manually. Up to 10 projects per session.</p><p>For manual entry, copy the exact CircleCI project slug from Project Settings. GitHub OAuth uses gh/owner/repository; GitHub App uses an opaque circleci/organization/project slug. Do not construct opaque identifiers from repository names.</p><div id="public-rows"></div><button id="public-add" type="button">+ Project</button><p><label class="token-ack"><input id="public-long" type="checkbox" autocomplete="off"><span>Keep access for 7 days instead of 1 hour</span></label></p><p>Automatic sessions are temporary. Closing the page does not immediately delete them.</p>${NAV}<details id="public-access-keys" class="public-key-settings"><summary>Create and save access tokens</summary><p>Generate new keys here, or check an existing key without entering the CircleCI API token. Checking does not create or change a connection. Save independent 64-character keys with verified CircleCI access. Copy saved keys before leaving. Never enter private Worker secrets here.</p><label for="public-manual-web">Web access key</label><input id="public-manual-web" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" translate="no"><div class="actions"><button id="public-save-web-generate" type="button">Generate key</button><button id="public-save-web-copy" type="button">Copy key</button><button id="public-save-web-verify" type="button">Check existing key</button></div><label for="public-manual-mcp">MCP access key</label><input id="public-manual-mcp" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" translate="no"><div class="actions"><button id="public-save-mcp-generate" type="button">Generate key</button><button id="public-save-mcp-copy" type="button">Copy key</button><button id="public-save-mcp-verify" type="button">Check existing key</button></div><p><label class="token-ack"><input id="public-retain" type="checkbox" autocomplete="off"><span>I agree to store my CircleCI API token and selected projects encrypted on this server until I delete the saved connection.</span></label></p><div class="actions"><button id="public-save-web" type="button">Save independent Web connection</button><button id="public-save-mcp" type="button">Save independent MCP connection</button></div><p id="public-save-web-status" role="status" hidden></p><p id="public-save-mcp-status" role="status" hidden></p><button id="public-save-both" type="button">Save both access keys</button><p id="public-save-both-status" role="status" hidden></p></details><p>Or use only the API token to open both modes temporarily. Existing key fields are ignored by this action.</p><button id="public-create" type="button">Connect both modes with API token</button></div><div id="public-created" hidden><h3>Your session is ready</h3><p>Both modes connect automatically. This temporary session does not create, change or delete any saved independent Web or MCP connection.</p><p><span>Expires</span>: <span id="public-expiry"></span></p><label for="public-web">Web key — paste into Standard</label><input id="public-web" type="password" readonly autocomplete="off" translate="no"><button id="copy-web" type="button">Copy Web key</button><label for="public-mcp">MCP key — paste into MCP or a compatible AI client</label><input id="public-mcp" type="password" readonly autocomplete="off" translate="no"><button id="copy-mcp" type="button">Copy MCP key</button>${NAV}<p>This public page does not verify external ChatGPT OAuth authorization. Check the actual advertised capabilities and your client's authorized connection.</p><button id="public-delete" type="button">Delete session and revoke both keys</button><details><summary>Restore independent access using this session</summary><p>Generate new keys or enter existing keys using the configured projects, without entering the CircleCI API token again. Checking an existing key does not modify it. Save and copy each key before leaving. Saved connections remain active after this temporary session ends.</p><label for="public-recover-web-key">Web access key</label><input id="public-recover-web-key" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" translate="no"><div class="actions"><button id="public-recover-web-generate" type="button">Generate key</button><button id="public-recover-web-copy" type="button">Copy key</button><button id="public-recover-web-verify" type="button">Check existing key</button></div><label for="public-recover-mcp-key">MCP access key</label><input id="public-recover-mcp-key" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" translate="no"><div class="actions"><button id="public-recover-mcp-generate" type="button">Generate key</button><button id="public-recover-mcp-copy" type="button">Copy key</button><button id="public-recover-mcp-verify" type="button">Check existing key</button></div><p><label class="token-ack"><input id="public-recover-consent" type="checkbox" autocomplete="off"><span>I agree to store my CircleCI API token and selected projects encrypted on this server until I delete the saved connection.</span></label></p><div class="actions"><button id="public-recover-web" type="button">Save independent Web connection</button><button id="public-recover-mcp" type="button">Save independent MCP connection</button></div><p id="public-recover-web-status" role="status" hidden></p><p id="public-recover-mcp-status" role="status" hidden></p><button id="public-recover-both" type="button">Save both access keys</button><p id="public-recover-both-status" role="status" hidden></p></details></div><details><summary>Revoke an existing session</summary><p>Paste its web key to delete the saved session.</p><input id="public-revoke-key" type="password" autocomplete="off" aria-label="Web access token"><button id="public-revoke" type="button">Delete session</button></details><details><summary>Delete a saved independent connection</summary><p>Enter its own Web or MCP key and select the corresponding mode. Deleting one saved connection does not delete the other.</p><input id="public-saved-delete-key" type="password" autocomplete="off" aria-label="Existing Bridge key"><div class="actions"><button id="public-saved-delete-web" type="button">Delete saved Web connection</button><button id="public-saved-delete-mcp" type="button">Delete saved MCP connection</button></div></details><p id="public-status" role="status" aria-live="polite"></p></section>${AI_TUTOR_PANEL}${AUTHOR_SUPPORT}</main><script>${UI_PREFERENCES_SCRIPT}</script><script>${PUBLIC_TAB_SESSION_SCRIPT}</script><script>${SCRIPT}</script><script>${AI_TUTOR_SCRIPT}</script></body></html>`);}
