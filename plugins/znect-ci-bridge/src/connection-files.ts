// Browser-only connection portability; never persist tokens or administrative credentials.
export const CONNECTION_FILE_CORE=String.raw`
function connectionFileCore(){
 var encoder=new TextEncoder(),decoder=new TextDecoder("utf-8",{fatal:true});
 var id=/^[a-z0-9][a-z0-9-]{1,62}$/;
 function exact(o,keys){return !!o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(o,k));}
 function originOk(v){try{var u=new URL(v);return u.origin===v&&u.protocol==="https:"&&!u.username&&!u.password;}catch{return false;}}
 function config(o,origin,mode){
  if(!exact(o,["version","kind","origin","mode","language","theme","project_id","connection_id"])||o.version!==1||o.kind!=="znect-connection"||!originOk(origin)||o.origin!==origin||o.mode!==mode||!["web","mcp"].includes(mode)||!["en","ru"].includes(o.language)||!["auto","light","dark","angelus","daimon","necromantis"].includes(o.theme)||!(o.project_id===""&&o.connection_id===""||id.test(o.project_id)&&id.test(o.connection_id)&&typeof o.project_id==="string"&&typeof o.connection_id==="string"))throw Error("Invalid connection file.");
  return o;
 }
 function tokenOk(v){return typeof v==="string"&&v.length>=1&&v.length<=512&&/^[!-~]+$/.test(v);}
 function passwordOk(v){return typeof v==="string"&&v.length>=12&&v.length<=256;}
 function b64(v){return btoa(String.fromCharCode(...v));}
 function un64(s,n,max=n){if(typeof s!=="string"||s.length>Math.ceil(max/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))throw Error("Invalid access file.");var v=Uint8Array.from(atob(s),c=>c.charCodeAt(0));if(v.length<n||v.length>max||b64(v)!==s)throw Error("Invalid access file.");return v;}
 async function key(password,salt){
  if(!passwordOk(password))throw Error("Use a password of at least 12 characters.");
  var material=await crypto.subtle.importKey("raw",encoder.encode(password),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt:salt,iterations:600000},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 }
 function metadata(origin,mode){return {version:1,kind:"znect-encrypted-access",origin:origin,mode:mode,kdf:"PBKDF2-SHA256-600000",cipher:"AES-256-GCM"};}
 function aad(origin,mode){return encoder.encode(JSON.stringify(metadata(origin,mode)));}
 async function seal(o,token,password,origin,mode){
  config(o,origin,mode);if(!tokenOk(token))throw Error("Connect with a valid token first.");
  var salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  var encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv:iv,additionalData:aad(origin,mode)},await key(password,salt),encoder.encode(JSON.stringify({config:o,token:token})));
  return {...metadata(origin,mode),salt:b64(salt),iv:b64(iv),data:b64(new Uint8Array(encrypted))};
 }
 async function open(o,password,origin,mode){
  var meta=metadata(origin,mode);
  if(!exact(o,[...Object.keys(meta),"salt","iv","data"])||Object.keys(meta).some(k=>o[k]!==meta[k])||!originOk(origin))throw Error("Invalid access file.");
  var salt=un64(o.salt,16),iv=un64(o.iv,12),data=un64(o.data,17,8192);
  var k=await key(password,salt),payload;
  try{payload=JSON.parse(decoder.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:iv,additionalData:aad(origin,mode)},k,data)));}catch{throw Error("Wrong password or damaged access file.");}
  if(!exact(payload,["config","token"])||!tokenOk(payload.token))throw Error("Invalid access file.");
  config(payload.config,origin,mode);return payload;
 }
 return {config,seal,open};
}
`;
export const CONNECTION_FILE_SCRIPT=CONNECTION_FILE_CORE+String.raw`
function mountConnectionFiles(access,applyScope,reconnect){
 if(typeof location==="undefined")return;
 if(location.protocol!=="https:"){document.getElementById("connection-file-panel").hidden=true;return;}
 var core=connectionFileCore(),get=id=>document.getElementById(id);
 var mode=get("connection-file-panel").dataset.mode,prefix=mode==="mcp"?"mcp-":"",origin=location.origin;
 var password=get("connection-file-password"),file=get("connection-file-input"),busy=false;
 function message(key){window.bridgeSetUiText(get("connection-file-status"),key);}
 function current(){return {version:1,kind:"znect-connection",origin:origin,mode:mode,language:get("ui-language").value,theme:get("ui-theme").value,project_id:get(prefix+"project").value||"",connection_id:get(prefix+"connection").value||""};}
 function setPreferences(value){for(var pair of [["ui-language",value.language],["ui-theme",value.theme]]){var node=get(pair[0]);node.value=pair[1];node.dispatchEvent(new Event("change"));}}
 function apply(value){setPreferences(value);applyScope(value.project_id,value.connection_id);}
 function download(value,name){var url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)+"\n"],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 var known=["Invalid connection file.","Invalid access file.","Wrong password or damaged access file.","Use a password of at least 12 characters.","Connect with a valid token first.","Select a JSON file smaller than 16 KB.","Connection busy. Try again.","File operation failed.","Unable to read the selected file. Choose it again.","This file belongs to another bridge address or access mode."];
 function protect(action){return async function(){if(busy)return;busy=true;var pass=password.value;password.value="";try{await action(pass);}catch(e){message(known.includes(e?.message)?e.message:"File operation failed.");}finally{busy=false;}};}
 async function read(){
  var f=file.files?.[0];if(!f||f.size>16384)throw Error("Select a JSON file smaller than 16 KB.");
  var raw;try{raw=typeof f.text==="function"?await f.text():await new Promise(function(resolve,reject){var reader=new FileReader();reader.onload=function(){resolve(reader.result);};reader.onerror=function(){reject(Error("read"));};reader.onabort=function(){reject(Error("read"));};reader.readAsText(f,"UTF-8");});}catch{throw Error("Unable to read the selected file. Choose it again.");}
  var value;try{value=JSON.parse(raw);}catch{throw Error("Invalid connection file.");}
  if(value&&(value.kind==="znect-connection"||value.kind==="znect-encrypted-access")&&(value.origin!==origin||value.mode!==mode))throw Error("This file belongs to another bridge address or access mode.");
  return value;
 }
 get("connection-file-export").addEventListener("click",protect(async()=>{download(core.config(current(),origin,mode),"znect-"+mode+"-connection.json");message("Connection file saved without secrets.");}));
 get("connection-access-export").addEventListener("click",protect(async pass=>{var token=access();if(!token)throw Error("Connect with a valid token first.");var value=await core.seal(current(),token,pass,origin,mode);download(value,"znect-"+mode+"-access.encrypted.json");message("Encrypted access file saved.");}));
 get("connection-access-import").addEventListener("click",protect(async pass=>{
  var data=await read();
  if(data?.kind==="znect-connection"){apply(core.config(data,origin,mode));message("Settings imported without a key. The saved project is selected at the next login.");return;}
  var value=await core.open(data,pass,origin,mode),connect=get(prefix+"connect");
  if(connect.disabled)throw Error("Connection busy. Try again.");
  apply(value.config);
  var choice=get("public-provider-token");
  if(choice)choice.checked=value.token.startsWith("circleci-"+mode+":")||/^[a-f0-9]{40}$/i.test(value.token);
  var input=get(prefix+"token");input.value=value.token;input.dispatchEvent(new Event("input",{bubbles:true}));
  message("Access file unlocked. Checking connection.");
  var verified=await reconnect();
  message(verified===true&&access()===value.token?"Connection restored from encrypted file.":"File unlocked, but access was not verified. See the connection status above.");
 }));
}
`;
export function connectionFilePanel(mode:"web"|"mcp"){return `<section class="panel" id="connection-file-panel" data-mode="${mode}"><details><summary>Saved connections</summary><p class="small">Connection files contain only this address, selected project and preferences. Encrypted access files contain the browser access token for this mode, not the CircleCI or setup key. Keep them private.</p><div class="actions"><button type="button" id="connection-file-export">Export settings only (no token)</button></div><p class="small">To restore access without entering the key again, save an encrypted connection. Its password is required when opening the file.</p><label for="connection-file-password">Access file password</label><input type="password" id="connection-file-password" autocomplete="new-password" placeholder="At least 12 characters"><div class="actions"><button type="button" id="connection-access-export">Save encrypted connection (with key)</button></div><label for="connection-file-input">Connection or encrypted access file</label><input id="connection-file-input" type="file" accept=".json,application/json"><div class="actions"><button type="button" id="connection-access-import">Import file / restore access</button></div><p class="small">To revoke a copied access file, replace the corresponding access token in your Worker settings. A password is required every time the file is opened.</p><p class="status" id="connection-file-status" role="status" aria-live="polite"></p></details></section>`;}
