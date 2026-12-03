export const BROWSER_SESSION_SCRIPT=String.raw`
function mountBrowserSession(mode,access,begin,activate,clear,isIdle){
 var get=id=>document.getElementById(id),status=get("remember-status"),epoch=0,busy=false,remembered=false;
 var endpoint="/browser/session?mode="+mode;
 var available=typeof location!=="undefined"&&location.protocol==="https:";
 function text(key){if(window.bridgeSetUiText)window.bridgeSetUiText(status,key);else status.textContent=key;}
 function send(method,token){return fetch(endpoint,{method:method,headers:{"X-Znect-Browser":"1",...(token?{Authorization:"Bearer "+token}:{})},credentials:"same-origin",cache:"no-store",redirect:"error",referrerPolicy:"same-origin"});}
 async function revoke(){
  epoch++;
  try{var r=await send("DELETE");if(r.status!==204)throw Error();remembered=false;text("Remembered access revoked.");return true;}
  catch{text("Could not revoke remembered access. Retry or rotate the access token.");return false;}
 }
 if(!available)return {revoke:async()=>false,hasRemembered:()=>false,changed:()=>{epoch++;}};
 get("remember-device-panel").hidden=false;
 get("remember-device").addEventListener("click",async function(){
  if(busy)return;var token=access();if(!token){text("Connect with a valid token first.");return;}
  busy=true;var version=++epoch;
  try{
   var r=await send("POST",token);
   if(r.status!==201)throw Error();
   if(version!==epoch||access()!==token){await revoke();return;}
   remembered=true;activate();text("Device remembered for 7 days.");
  }catch{text("Could not remember this device.");}finally{busy=false;}
 });
 get("forget-device").addEventListener("click",function(){clear();void revoke();});
 // No bearer in storage. The cookie is HttpOnly, and automatic resume only starts on an untouched page.
 var initial=epoch;
 send("GET").then(function(r){if(r.status===200&&epoch===initial){remembered=true;if(isIdle()){begin();text("Remembered device access restored.");}}}).catch(function(){});
 return {revoke,hasRemembered:()=>remembered,changed:()=>{epoch++;}};
}
`;
export const BROWSER_SESSION_PANEL=`<div id="remember-device-panel" hidden><div class="actions"><button type="button" id="remember-device">Remember this device</button><button type="button" id="forget-device">Revoke remembered access</button></div><p class="small">Only on a private device. A server-revocable session expires after 7 days. No access token is stored in browser preferences.</p><p id="remember-status" class="status" role="status" aria-live="polite"></p></div>`;
